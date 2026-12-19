import type { HandwritingBlock, LetterBlock, PaperTemplate } from '../types/letter'
import { LINE_HEIGHT_UNITS, SPACE_UNITS, layoutHandwritingBlock, leadingIndentSpaces, type StrokePolyline } from './strokeLayout'

/*
 * Multi-page layout. Pages stack vertically in one "tall sheet": page k spans
 * y ∈ [k*(H+PAGE_GAP), k*(H+PAGE_GAP)+H]. Handwriting flows line by line through the pages;
 * doodles and freehand strokes keep their own x,y in the same tall coordinates.
 */

export const PAGE_GAP = 64

/** Same constant as strokeLayout (word coords sit this far below a line's top). */
const TOP_OFFSET_UNITS = 0.36
/** Rough width of one handwritten character, in units of scale; only used before a block is written. */
const CHAR_UNITS = 0.2

export interface PageMargins {
  top: number
  bottom: number
  left: number
  right: number
}

/** Writing area of one page; keeps clear of each template's frame, ruling margin and postcard address side. */
export function pageMargins(t: PaperTemplate, scale = 62): PageMargins {
  switch (t.id) {
    case 'lined-notebook': {
      // Line tops chosen so the ink sits on the ruling (first rule at 78, then every lineSpacing).
      const ls = t.lineSpacing ?? 34
      return { top: Math.round(78 + ls - TOP_OFFSET_UNITS * scale - 4), bottom: 40, left: (t.marginX ?? 88) + 22, right: 48 }
    }
    case 'postcard-airmail':
      return { top: 64, bottom: 56, left: 62, right: t.width - 510 }
    case 'vintage-parchment':
      return { top: 88, bottom: 130, left: 96, right: 96 }
    case 'cream-cotton':
      return { top: 84, bottom: 130, left: 92, right: 92 }
    default:
      return { top: 80, bottom: 110, left: 88, right: 88 }
  }
}

export const pageStride = (t: PaperTemplate) => t.height + PAGE_GAP
export const pageTop = (k: number, t: PaperTemplate) => k * pageStride(t)
/** Height of the tall sheet holding `n` pages. */
export const sheetHeight = (n: number, t: PaperTemplate) => n * t.height + Math.max(0, n - 1) * PAGE_GAP
/** Page under tall-sheet y (a gap counts as the page above it). */
export const pageAt = (y: number, t: PaperTemplate) => Math.max(0, Math.floor(y / pageStride(t)))

/** Keeps a box of height h inside one page (the one its centre is on, at most `pageCount-1`). */
export function clampToPage(y: number, h: number, t: PaperTemplate, pageCount: number, pad = 16): number {
  const k = Math.min(pageCount - 1, pageAt(y + h / 2, t))
  const top = pageTop(k, t)
  return Math.round(Math.max(top + pad, Math.min(top + t.height - Math.min(h, t.height - 2 * pad) - pad, y)))
}

export interface PaginatedBlock {
  /** Strokes in tall-sheet coordinates. */
  strokes: StrokePolyline[]
  totalPoints: number
  /** One box per page the block touches, tall coordinates (click target). */
  boxes: Array<{ x: number; y: number; w: number; h: number }>
}

/** One written (or reserved) line, page-relative, for page thumbnails. */
export interface PageLine {
  page: number
  x: number
  y: number
  w: number
}

export interface Pagination {
  pageCount: number
  blocks: Record<string, PaginatedBlock>
  lines: PageLine[]
}

function estimateLines(b: HandwritingBlock, width: number): number[] {
  const charW = CHAR_UNITS * b.scale
  const spaceW = SPACE_UNITS * b.scale
  const out: number[] = []
  for (const hard of b.text.split('\n')) {
    const indentPx = Math.min(width * 0.85, leadingIndentSpaces(hard) * spaceW)
    const wordsW = hard.trim().length * charW
    if (!wordsW) continue
    let avail = Math.max(charW * 4, width - indentPx)
    if (wordsW <= avail) {
      out.push(indentPx + wordsW)
    } else {
      out.push(width)
      let left = wordsW - avail
      while (left > width) {
        out.push(width)
        left -= width
      }
      out.push(Math.max(charW * 4, left))
    }
  }
  return out
}

/**
 * Flows the handwriting blocks cleanly through pages 1-to-1 with typed Enters and leading indentation.
 * Pure and deterministic.
 */
export function paginate(blocks: LetterBlock[], t: PaperTemplate, minPages = 1): Pagination {
  const result: Pagination = { pageCount: 1, blocks: {}, lines: [] }
  let page = 0
  let y: number | null = null // cursor inside the page; null = nothing placed yet
  let lastPage = -1

  for (const b of blocks) {
    if (b.kind !== 'handwriting' || b.floating || b.hidden) continue
    const m = pageMargins(t, b.scale)
    const width = t.width - m.left - m.right
    const LH = LINE_HEIGHT_UNITS * b.scale
    const ls = t.lineSpacing
    const pitch = ls ? ls * Math.max(1, Math.round(LH / ls)) : LH
    const indents = b.text.split('\n').map(leadingIndentSpaces)

    const layout = layoutHandwritingBlock(b.items, width, b.scale, indents)
    const strokeLines = layout.lines ?? []
    const est = b.status === 'done' || b.status === 'error' ? [] : estimateLines(b, width)
    const lineCount = Math.max(layout.lineCount ?? 0, est.length)
    if (!lineCount) {
      result.blocks[b.id] = { strokes: [], totalPoints: 0, boxes: [] }
      continue
    }

    // Measured width of each written line (for page thumbnails).
    const lineW = new Array<number>(lineCount).fill(0)
    const lineMin = new Array<number>(lineCount).fill(Infinity)
    layout.strokes.forEach((s, i) => {
      const L = strokeLines[i]
      for (const [px] of s) {
        if (px > lineW[L]) lineW[L] = px
        if (px < lineMin[L]) lineMin[L] = px
      }
    })

    const breaks = b.pageBreakCount ?? (b.pageBreakBefore ? 1 : 0)
    if (breaks > 0) {
      page += breaks
      y = null
    }
    const blanks = b.blankLinesBefore ?? (y === null ? 0 : 1)
    y = y === null ? m.top : y
    for (let k = 0; k < blanks; k++) {
      if (y + pitch > t.height - m.bottom && y > m.top) {
        page += 1
        y = m.top
      } else {
        y += pitch
      }
    }

    const lineTop: number[] = []
    const lineDx: number[] = []
    for (let L = 0; L < lineCount; L++) {
      if (y + pitch > t.height - m.bottom && y > m.top) {
        page += 1
        y = m.top
      }
      const written = lineW[L] > 0
      const w = written ? lineW[L] - Math.min(0, lineMin[L]) : (est[L] ?? 0)
      const dx = m.left
      lineTop[L] = pageTop(page, t) + y
      lineDx[L] = dx
      if (w > 0) result.lines.push({ page, x: dx, y, w: Math.min(w, width) })
      y += pitch
      lastPage = page
    }

    const shiftY = pitch - LH // sit lines on the bottom of their pitch (the ruling, on lined paper)
    const strokes = layout.strokes.map((s, i) => {
      const L = strokeLines[i]
      const dy = lineTop[L] - L * LH + shiftY
      return s.map(([px, py]) => [px + lineDx[L], py + dy] as [number, number])
    })

    const boxes: PaginatedBlock['boxes'] = []
    for (let L = 0; L < lineCount; L++) {
      const prev = boxes[boxes.length - 1]
      if (prev && Math.abs(prev.y + prev.h - lineTop[L]) < 1) prev.h += pitch
      else boxes.push({ x: m.left, y: lineTop[L], w: width, h: pitch })
    }
    result.blocks[b.id] = { strokes, totalPoints: layout.totalPoints, boxes }
  }

  let maxPage = lastPage
  for (const b of blocks) {
    if (b.hidden) continue
    if (b.kind === 'drawing' || b.kind === 'image') maxPage = Math.max(maxPage, pageAt(b.y + b.height / 2, t))
    else if (b.kind === 'handwriting' && b.floating) maxPage = Math.max(maxPage, pageAt(b.y + 40, t))
    else if (b.kind === 'freehand') {
      for (const st of b.strokes) for (let i = 1; i < st.length; i += 2) maxPage = Math.max(maxPage, pageAt(st[i], t))
    }
  }
  result.pageCount = Math.max(1, minPages, maxPage + 1)
  return result
}
