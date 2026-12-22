// Self-check for drafts, spawning and page copies. Run:
//   npx esbuild src/utils/letterState.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/letter-check.mjs && node node_modules/.cache/letter-check.mjs
import { PAPER_TEMPLATES, createDoodleBlock } from '../data/templates'
import type { LetterBlock } from '../types/letter'
import { readLetterDraft, type EditorState } from './editorState'
import { findFreeSpot } from './freeSpot'
import { syncBlocksFromText } from './letterText'
import { rebuildFromPages, snapshotPages } from './pageOps'
import { paginate } from './paginate'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`letterState.check failed: ${msg}`)
}

const style = { writer: 'sam', scale: 62, temperature: 0.1, inkColor: '#000000', penType: 'gel' as const, strokeWidth: 1.5 }
const tpl = PAPER_TEMPLATES['lined-notebook']
const doodle = createDoodleBlock(100, 100, 'a cat', '#000000', 200)
const flow = syncBlocksFromText('One\n\n---\n\nTwo', [], style).blocks

// Drafts
const state: EditorState = {
  text: 'One', blocks: [...flow, doodle], minPages: 1, letterOffset: { x: 0, y: 0 }, hand: { writer: 'sam', scale: 62, temperature: 0.1 },
  penType: 'gel', inkColor: '#000000', strokeWidth: 1.5, templateId: 'lined-notebook', customPaper: null, showWaxSeal: false, showStamp: false,
}
assert(readLetterDraft({ state, title: 'Hi' })?.title === 'Hi', 'a good draft loads')
const broken: unknown[] = [
  null, 7, {}, { state: null }, { state: { ...state, blocks: 'x' } }, { state: { ...state, templateId: 'toString' } },
  { state: { ...state, letterOffset: undefined } }, { state: { ...state, blocks: [{ id: 'a', kind: 'drawing', x: 1 }] } },
  { state: { ...state, blocks: [{ ...flow[0], items: [{ kind: 'word' }] }] } },
]
broken.forEach((b, i) => assert(readLetterDraft(b) === null, `broken draft ${i} is refused`))

// Spawning
const area = { x: 16, y: 16, w: 768, h: 1000 }
const mid = findFreeSpot(200, 200, area, [])
assert(mid.x === 300 && mid.y === 416, `empty page: centre (${mid.x}, ${mid.y})`)
const taken = [{ ...mid, w: 200, h: 200 }]
for (let i = 0; i < 6; i++) {
  const s = findFreeSpot(200, 200, area, taken)
  assert(!taken.some((t) => s.x < t.x + t.w && t.x < s.x + 200 && s.y < t.y + t.h && t.y < s.y + 200), `item ${i + 2} is clear of the others`)
  taken.push({ ...s, w: 200, h: 200 })
}

// Page copies keep hidden items, and hidden writing stays on its own page
const hidden: LetterBlock[] = [...flow.map((b) => ({ ...b, hidden: true })), { ...doodle, hidden: true }]
const snaps = snapshotPages(hidden, paginate(hidden, tpl), tpl)
assert(snaps.length === 2 && snaps[1].paragraphs[0]?.text === 'Two', 'hidden page 2 text stays on page 2')
const back = rebuildFromPages(snaps, hidden, tpl, style)
assert(back.blocks.length === 3 && back.blocks.every((b) => b.hidden), 'hidden blocks survive a page change, still hidden')

// Typing keeps an item that was sent behind the letter behind it
assert(syncBlocksFromText('One!', [doodle, ...flow], style).blocks[0].id === doodle.id, 'layer order survives typing')

console.log('letterState.check: all assertions passed')
