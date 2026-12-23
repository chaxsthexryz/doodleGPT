import { nextBlockId } from '../data/templates'
import type { DrawingBlock, FreehandBlock, HandwritingBlock, ImageBlock, LetterBlock, PaperTemplate } from '../types/letter'
import { PAGE_BREAK, syncBlocksFromText, type LetterStyle } from './letterText'
import { regroupCopies } from './canvasOverlays'
import { pageAt, pageTop, paginate, type Pagination } from './paginate'

export interface PageSnapshot {
  paragraphs: Array<{ text: string; blankLinesBefore?: number }>
  overlays: Array<HandwritingBlock | DrawingBlock | FreehandBlock | ImageBlock>
}

const clampPage = (k: number, count: number) => Math.max(0, Math.min(count - 1, k))

/** Captures every page's paragraphs and page-relative overlays (floating text notes, doodles, freehand strokes). */
export function snapshotPages(blocks: LetterBlock[], pages: Pagination, template: PaperTemplate): PageSnapshot[] {
  // Hidden writing has no place in `pages`: lay it out as if shown, so each paragraph stays on its own page.
  if (blocks.some((b) => b.hidden && b.kind === 'handwriting' && !b.floating)) {
    pages = paginate(blocks.map((b) => (b.kind === 'handwriting' ? { ...b, hidden: undefined } : b)), template, pages.pageCount)
  }
  const count = Math.max(1, pages.pageCount)
  const snaps: PageSnapshot[] = Array.from({ length: count }, () => ({ paragraphs: [], overlays: [] }))

  for (const b of blocks) {
    if (b.kind === 'handwriting' && !b.floating) {
      const box = pages.blocks[b.id]?.boxes[0]
      const k = clampPage(box ? pageAt(box.y, template) : 0, count)
      snaps[k].paragraphs.push({ text: b.text, blankLinesBefore: b.blankLinesBefore })
    } else if (b.kind === 'handwriting' && b.floating) {
      const k = clampPage(pageAt(b.y + 40, template), count)
      snaps[k].overlays.push({ ...b, y: b.y - pageTop(k, template) })
    } else if (b.kind === 'drawing' || b.kind === 'image') {
      const k = clampPage(pageAt(b.y + b.height / 2, template), count)
      snaps[k].overlays.push({ ...b, y: b.y - pageTop(k, template) })
    } else if (b.kind === 'freehand') {
      const byPage = new Map<number, number[][]>()
      for (const st of b.strokes) {
        if (st.length < 2) continue
        const k = clampPage(pageAt(st[1], template), count)
        const top = pageTop(k, template)
        const shifted = st.map((v, i) => (i % 2 ? v - top : v))
        const list = byPage.get(k)
        if (list) list.push(shifted)
        else byPage.set(k, [shifted])
      }
      let sliceIdx = 0
      for (const [k, strokes] of byPage) {
        snaps[k].overlays.push({ ...b, id: sliceIdx === 0 ? b.id : nextBlockId('free'), strokes })
        sliceIdx += 1
      }
    }
  }

  return snaps
}

/** Deep-clones a page snapshot with fresh block IDs for duplicate / copy-paste operations. */
export function clonePageSnapshot(snap: PageSnapshot): PageSnapshot {
  const overlays = regroupCopies(snap.overlays as Array<PageSnapshot['overlays'][number] & { groupId?: string }>).map((b): HandwritingBlock | DrawingBlock | FreehandBlock | ImageBlock => {
    if (b.kind === 'handwriting') {
      return {
        ...b,
        id: nextBlockId('note'),
        items: b.items.map((it) => ({ ...it })),
      }
    }
    if (b.kind === 'drawing') {
      return {
        ...b,
        id: nextBlockId('draw'),
        points: b.points ? new Float32Array(b.points) : null,
        candidates: b.candidates.map((c) => ({ ...c, points: c.points ? new Float32Array(c.points) : null })),
      }
    }
    if (b.kind === 'image') {
      return {
        ...b,
        id: nextBlockId('img'),
      }
    }
    return {
      ...b,
      id: nextBlockId('free'),
      strokes: b.strokes.map((st) => [...st]),
    }
  })
  return {
    paragraphs: snap.paragraphs.map((p) => ({ ...p })),
    overlays,
  }
}

/** Reconstructs letter text and sheet-positioned blocks from an ordered list of page snapshots. */
export function rebuildFromPages(
  snapshots: PageSnapshot[],
  prevBlocks: LetterBlock[],
  template: PaperTemplate,
  style: LetterStyle
): { text: string; blocks: LetterBlock[]; minPages: number; stale: HandwritingBlock[]; removed: string[] } {
  const safeSnaps = snapshots.length ? snapshots : [{ paragraphs: [], overlays: [] }]
  let lastTextPage = -1
  for (let k = safeSnaps.length - 1; k >= 0; k--) {
    if (safeSnaps[k].paragraphs.some((p) => p.text.trim())) {
      lastTextPage = k
      break
    }
  }

  const joinPageParas = (paras: Array<{ text: string; blankLinesBefore?: number }>, firstOnPage: boolean) => {
    let chunk = ''
    paras.forEach((p, idx) => {
      const blanks = p.blankLinesBefore ?? (idx === 0 && firstOnPage ? 0 : 1)
      if (chunk) chunk += '\n'.repeat(1 + blanks)
      else if (blanks > 0) chunk += '\n'.repeat(blanks)
      chunk += p.text
    })
    return chunk
  }

  const nextText =
    lastTextPage >= 0
      ? safeSnaps
          .slice(0, lastTextPage + 1)
          .map((s) => joinPageParas(s.paragraphs, true))
          .join(`\n\n${PAGE_BREAK}\n\n`)
      : ''

  const prevById = new Map(prevBlocks.map((b) => [b.id, b]))
  const res = syncBlocksFromText(nextText, prevBlocks, style)
  const staleIds = new Set(res.stale.map((b) => b.id))

  const flowingBlocks: LetterBlock[] = res.blocks
    .filter((b): b is HandwritingBlock => b.kind === 'handwriting' && !b.floating)
    .map((b) => {
      const live = prevById.get(b.id)
      if (!live || staleIds.has(b.id) || live.kind !== 'handwriting') return b
      return {
        ...live,
        role: b.role,
        text: b.text,
        blankLinesBefore: b.blankLinesBefore,
        pageBreakBefore: b.pageBreakBefore,
        pageBreakCount: b.pageBreakCount,
      }
    })

  const remappedOverlays: LetterBlock[] = []
  safeSnaps.forEach((snap, k) => {
    const top = pageTop(k, template)
    for (const ov of snap.overlays) {
      if (ov.kind === 'freehand') {
        remappedOverlays.push({
          ...ov,
          strokes: ov.strokes.map((st) => st.map((v, i) => (i % 2 ? v + top : v))),
        })
      } else {
        remappedOverlays.push({ ...ov, y: ov.y + top })
      }
    }
  })

  return {
    text: nextText,
    blocks: [...flowingBlocks, ...remappedOverlays],
    minPages: Math.max(1, safeSnaps.length),
    stale: res.stale,
    removed: res.removed,
  }
}
