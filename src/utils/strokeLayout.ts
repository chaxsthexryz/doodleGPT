import { spans } from '../engine/drawEngine'
import type { WordItem } from '../types/letter'
import { polishDrawingStrokes } from './strokeCleanup'

export const LINE_HEIGHT_UNITS = 0.55
export const SPACE_UNITS = 0.16
const TOP_OFFSET_UNITS = 0.36

export type StrokePolyline = Array<[number, number]>

/** Counts leading horizontal indentation on a typed line (`\t` = 4 spaces). */
export function leadingIndentSpaces(line: string): number {
  let count = 0
  for (let i = 0; i < line.length; i++) {
    if (line[i] === ' ') count += 1
    else if (line[i] === '\t') count += 4
    else break
  }
  return count
}

/** Freehand strokes are stored flat ([x0,y0,x1,y1,…]); this pairs them up. */
export function flatToPolyline(flat: number[]): StrokePolyline {
  const out: StrokePolyline = []
  for (let i = 0; i + 1 < flat.length; i += 2) out.push([flat[i], flat[i + 1]])
  return out
}

export interface LayoutResult {
  strokes: StrokePolyline[]
  height: number
  totalPoints: number
  /** Handwriting only: line index of each stroke (parallel to `strokes`), and how many lines there are. */
  lines?: number[]
  lineCount?: number
  /** Handwriting only: line index of each word. */
  wordLines?: number[]
}

export function layoutHandwritingBlock(
  items: WordItem[],
  widthPx: number,
  scale: number,
  lineIndents?: number[]
): LayoutResult {
  const safeScale = Math.max(24, scale)
  const widthUnits = Math.max(1.2, widthPx / safeScale)
  const indentFor = (hl: number) => Math.min(widthUnits * 0.85, (lineIndents?.[hl] ?? 0) * SPACE_UNITS)
  const strokes: StrokePolyline[] = []
  const lines: number[] = []
  const wordLines: number[] = []
  let hardLine = 0
  let x = indentFor(0)
  let line = 0
  let isLineStart = true
  let totalPoints = 0

  for (const item of items) {
    if (item.kind === 'newline') {
      hardLine += 1
      line += 1
      x = indentFor(hardLine)
      isLineStart = true
      continue
    }
    const p = item.points
    if (!p.length) {
      wordLines.push(line) // a word the pen cannot write still has its place
      continue
    }
    let lo = Infinity
    let hi = -Infinity
    for (let i = 0; i < p.length; i += 3) {
      if (p[i] < lo) lo = p[i]
      if (p[i] > hi) hi = p[i]
    }
    const wordWidth = hi - lo
    if (isLineStart && x > 0 && x + wordWidth > widthUnits) {
      // Heavy leading indentation on a short line stays right-bounded instead of wrapping to column 0.
      x = Math.max(0, widthUnits - wordWidth)
    } else if (!isLineStart && x + wordWidth > widthUnits) {
      x = 0
      line += 1
    }
    wordLines.push(line)
    const dx = x - lo
    const dy = TOP_OFFSET_UNITS + line * LINE_HEIGHT_UNITS

    for (const [a, b] of spans(p)) {
      const poly: StrokePolyline = []
      for (let i = a; i < b; i++) {
        poly.push([(p[3 * i] + dx) * safeScale, (p[3 * i + 1] + dy) * safeScale])
      }
      if (poly.length) {
        strokes.push(poly)
        lines.push(line)
        totalPoints += poly.length
      }
    }
    x += wordWidth + SPACE_UNITS
    isLineStart = false
  }

  const minHeight = Math.max(52, (TOP_OFFSET_UNITS + (line + 0.55) * LINE_HEIGHT_UNITS) * safeScale)
  return { strokes, height: minHeight, totalPoints, lines, lineCount: items.length ? line + 1 : 0, wordLines }
}

export function layoutDrawingBlock(
  points: Float32Array | null,
  widthPx: number,
  heightPx: number,
  polish = true
): LayoutResult {
  if (!points || !points.length) {
    return { strokes: [], height: heightPx, totalPoints: 0 }
  }
  const viewSize = 1.24 // [-0.62, 0.62]
  const size = Math.min(widthPx, heightPx)
  const offsetX = (widthPx - size) / 2
  const offsetY = (heightPx - size) / 2
  let strokes: StrokePolyline[] = []
  let totalPoints = 0

  for (const [a, b] of spans(points)) {
    const poly: StrokePolyline = []
    for (let i = a; i < b; i++) {
      const nx = (points[3 * i] + 0.62) / viewSize
      const ny = (points[3 * i + 1] + 0.62) / viewSize
      poly.push([offsetX + nx * size, offsetY + ny * size])
    }
    if (poly.length) {
      strokes.push(poly)
      totalPoints += poly.length
    }
  }
  if (polish && strokes.length > 0) {
    strokes = polishDrawingStrokes(strokes)
    totalPoints = strokes.reduce((acc, poly) => acc + poly.length, 0)
  }
  return { strokes, height: heightPx, totalPoints }
}

export function polylineToSvgPath(points: StrokePolyline): string {
  if (!points.length) return ''
  const head = `M${points[0][0].toFixed(3)} ${points[0][1].toFixed(3)}`
  if (points.length === 1) return `${head} l0.001 0`
  const rest = points
    .slice(1)
    .map(([x, y]) => `L${x.toFixed(3)} ${y.toFixed(3)}`)
    .join(' ')
  return `${head} ${rest}`
}

export function polylineToCalligraphicPath(points: StrokePolyline, baseWidth: number): string {
  if (!points.length) return ''
  const clean: StrokePolyline = [points[0]]
  for (let i = 1; i < points.length; i++) {
    const dx = points[i][0] - clean[clean.length - 1][0]
    const dy = points[i][1] - clean[clean.length - 1][1]
    if (dx * dx + dy * dy > 1e-4) clean.push(points[i])
  }
  const n = clean.length
  const r0 = Math.max(0.35, baseWidth * 0.52)
  if (n === 1) {
    const [cx, cy] = clean[0]
    const r = (r0 * 1.05).toFixed(2)
    const d = (r0 * 2.1).toFixed(2)
    return `M${cx.toFixed(2)} ${cy.toFixed(2)} m-${r} 0 a${r} ${r} 0 1 0 ${d} 0 a${r} ${r} 0 1 0 -${d} 0`
  }

  const nx = new Float64Array(n)
  const ny = new Float64Array(n)
  const rawHw = new Float64Array(n)

  for (let i = 0; i < n; i++) {
    const pPrev = clean[Math.max(0, i - 1)]
    const pNext = clean[Math.min(n - 1, i + 1)]
    const dx = pNext[0] - pPrev[0]
    const dy = pNext[1] - pPrev[1]
    const len = Math.hypot(dx, dy) || 1
    const tx = dx / len
    const ty = dy / len
    nx[i] = -ty
    ny[i] = tx

    // Downstrokes (ty > 0) deposit slightly richer ink; upstrokes lift slightly thinner
    const dirMod = 1 + 0.27 * ty
    const taper =
      i === 0 || i === n - 1 ? 0.62 : i === 1 || i === n - 2 ? 0.86 : 1.0
    rawHw[i] = r0 * dirMod * taper
  }

  const hw = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const a = rawHw[Math.max(0, i - 1)]
    const b = rawHw[i]
    const c = rawHw[Math.min(n - 1, i + 1)]
    hw[i] = 0.25 * a + 0.5 * b + 0.25 * c
  }

  const left: string[] = new Array(n)
  const right: string[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const lx = clean[i][0] + nx[i] * hw[i]
    const ly = clean[i][1] + ny[i] * hw[i]
    const rx = clean[i][0] - nx[i] * hw[i]
    const ry = clean[i][1] - ny[i] * hw[i]
    left[i] = `${i === 0 ? 'M' : 'L'}${lx.toFixed(2)} ${ly.toFixed(2)}`
    right[n - 1 - i] = `L${rx.toFixed(2)} ${ry.toFixed(2)}`
  }
  return `${left.join(' ')} ${right.join(' ')} Z`
}

export function sliceStrokesForProgress(
  strokes: StrokePolyline[],
  revealedPoints: number,
  nibStyle: 'fountain' | 'monoline' = 'monoline',
  baseWidth = 1.6
): { paths: string[]; penTip: [number, number] | null; totalPoints: number } {
  const encode = (pts: StrokePolyline) =>
    nibStyle === 'fountain' ? polylineToCalligraphicPath(pts, baseWidth) : polylineToSvgPath(pts)

  let totalPoints = 0
  for (const s of strokes) totalPoints += s.length

  if (revealedPoints >= totalPoints) {
    return {
      paths: strokes.map(encode),
      penTip: null,
      totalPoints,
    }
  }

  let remaining = Math.max(0, Math.floor(revealedPoints))
  const paths: string[] = []
  let penTip: [number, number] | null = null

  for (const s of strokes) {
    if (remaining <= 0) break
    if (remaining >= s.length) {
      paths.push(encode(s))
      remaining -= s.length
      if (remaining === 0 && s.length > 0) {
        penTip = s[s.length - 1]
      }
    } else {
      const partial = s.slice(0, remaining)
      paths.push(encode(partial))
      penTip = partial[partial.length - 1] ?? null
      remaining = 0
    }
  }

  return { paths, penTip, totalPoints }
}
