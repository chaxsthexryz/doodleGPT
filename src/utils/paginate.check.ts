// Self-check for pagination and the text → blocks sync. Run (no extra deps, Node 18+):
//   npx esbuild src/utils/paginate.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/paginate-check.mjs && node node_modules/.cache/paginate-check.mjs
import { PAPER_TEMPLATES } from '../data/templates'
import type { DrawingBlock, HandwritingBlock, LetterBlock, WordItem } from '../types/letter'
import { PAGE_GAP, clampToPage, pageTop, paginate } from './paginate'
import { inferRoles, paragraphRange, syncBlocksFromText, textFromBlocks, type LetterStyle } from './letterText'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`paginate.check failed: ${msg}`)
}

const tpl = PAPER_TEMPLATES['clean-white']
const style: LetterStyle = { writer: 'sam', scale: 62, temperature: 0.15, inkColor: '#22358C', penType: 'gel', strokeWidth: 1.55 }

// A fake written word: one pen-down stroke 0.6 units wide with a small ascender and descender.
const word = (): WordItem => ({
  kind: 'word',
  points: new Float32Array([0, -0.2, 1, 0.2, 0.05, 1, 0.4, -0.1, 1, 0.6, 0.08, 1]),
})
const hw = (id: string, words: number, extra: Partial<HandwritingBlock> = {}): HandwritingBlock => ({
  id,
  kind: 'handwriting',
  role: 'paragraph',
  x: 0,
  y: 0,
  width: 0,
  text: 'x',
  writer: 'sam',
  temperature: 0.15,
  scale: 62,
  inkColor: '#000000',
  strokeWidth: 1.5,
  seed: 1,
  items: Array.from({ length: words }, word),
  status: 'done',
  ...extra,
})

// 1. Short letter: one page, every stroke inside page 0.
const one = paginate([hw('a', 10)], tpl)
assert(one.pageCount === 1, `short letter is 1 page (got ${one.pageCount})`)

// 2. Long letter overflows: lines move to the next page and nothing lands in a gap or past a page.
const long = [hw('a', 400), hw('b', 300)]
const p = paginate(long, tpl)
assert(p.pageCount >= 3, `700 words span 3+ pages (got ${p.pageCount})`)
for (const id of ['a', 'b']) {
  for (const s of p.blocks[id].strokes) {
    for (const [x, y] of s) {
      const k = Math.floor(y / (tpl.height + PAGE_GAP))
      const inPage = y >= pageTop(k, tpl) && y <= pageTop(k, tpl) + tpl.height
      assert(inPage, `point y=${y.toFixed(1)} of block ${id} lands in a gap`)
      assert(x >= 0 && x <= tpl.width, `point x=${x.toFixed(1)} stays on the sheet`)
    }
  }
}
assert(p.blocks.a.boxes.length >= 2, 'a block spanning pages reports one box per page')
const pagesWithLines = new Set(p.lines.map((l) => l.page))
assert(pagesWithLines.size === p.pageCount, 'every page has lines')

// 3. Deterministic.
assert(JSON.stringify(paginate(long, tpl)) === JSON.stringify(p), 'same input, same layout')

// 4. Page break starts the next paragraph on a new page; a doodle on page 3 adds pages.
const br = paginate([hw('a', 5), hw('b', 5, { pageBreakBefore: true })], tpl)
assert(br.pageCount === 2, `page break makes 2 pages (got ${br.pageCount})`)
assert(br.blocks.b.boxes[0].y > pageTop(1, tpl), 'block after a break starts on page 2')
const doodle = { id: 'd', kind: 'drawing', x: 100, y: pageTop(2, tpl) + 100, width: 200, height: 200 } as DrawingBlock
assert(paginate([hw('a', 5), doodle], tpl).pageCount === 3, 'doodle on page 3 keeps 3 pages')
const cy = clampToPage(pageTop(1, tpl) - 30, 200, tpl, 3)
assert(cy >= pageTop(1, tpl) && cy + 200 <= pageTop(1, tpl) + tpl.height, 'clampToPage moves a box straddling the gap onto the page its centre is on')

// 5. Unwritten blocks reserve estimated lines, so the page count is known before the pen finishes.
const pending = paginate([hw('a', 0, { status: 'queued', text: 'word '.repeat(900) })], tpl)
assert(pending.pageCount >= 2, `long queued text already counts its pages (got ${pending.pageCount})`)

// 6. Text sync: roles, unchanged paragraphs keep their block, changed ones are regenerated.
assert(
  inferRoles(['December 12, 2026', 'Dear Clara,', 'Body text.', 'With love,\nSam']).join() === 'date,greeting,paragraph,signature',
  'roles: date, greeting, paragraph, signature'
)
const s1 = syncBlocksFromText('Dear Clara,\n\nFirst para.\n\nWith love,\nSam', [], style)
assert(s1.stale.length === 3 && s1.removed.length === 0, 'first sync creates 3 blocks')
const written = s1.blocks.map((b) => (b.kind === 'handwriting' ? { ...b, status: 'done' as const, items: [word()] } : b))
const withDoodle: LetterBlock[] = [...written, doodle]
const s2 = syncBlocksFromText('Dear Clara,\n\nFirst para, edited.\n\n---\n\nNew page.\n\nWith love,\nSam', withDoodle, style)
const h2 = s2.blocks.filter((b): b is HandwritingBlock => b.kind === 'handwriting')
assert(h2.length === 4, `4 paragraphs (got ${h2.length})`)
assert(h2[0] === written[0], 'unchanged greeting keeps the same block object')
assert(h2[3].id === written[2].id && h2[3].items.length === 1, 'unchanged signature keeps its strokes')
assert(s2.stale.length === 2 && s2.stale.every((b) => b.items.length === 0), 'edited + new paragraph are stale')
assert(h2[2].pageBreakBefore === true, '--- marks a page break on the next paragraph')
assert(s2.blocks[s2.blocks.length - 1] === doodle, 'doodles are kept, after the handwriting')
const s3 = syncBlocksFromText('Dear Clara,', s2.blocks, style)
assert(s3.removed.length === 3 && s3.stale.length === 0, 'deleted paragraphs are removed')
assert(textFromBlocks(s2.blocks) === 'Dear Clara,\n\nFirst para, edited.\n\n---\n\nNew page.\n\nWith love,\nSam', 'text round trip')
const r = paragraphRange('Dear Clara,\n\n---\n\nNew page.', 1)
assert(r?.text === 'New page.' && r.start === 18, 'paragraphRange skips page breaks')

console.log('paginate.check: all assertions passed')
