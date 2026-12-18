import type { PenType } from '../types/letter'
import { polylineToCalligraphicPath, type StrokePolyline } from './strokeLayout'

/** SVG filter ids defined once in LetterCanvas <defs>; exports clone the live SVG so they travel along. */
export const PEN_FILTER_IDS = { crayon: 'drawgpt-pen-crayon', pencil: 'drawgpt-pen-pencil' } as const

/** Block pen look: explicit penType wins, else legacy nibStyle (monoline → gel, otherwise fountain). */
export function resolvePenType(block: { penType?: PenType; nibStyle?: 'fountain' | 'monoline' }): PenType {
  return block.penType ?? (block.nibStyle === 'monoline' ? 'gel' : 'fountain')
}

export interface PenLook {
  /** true = paint the path as a filled outline (fountain); false = stroke it. */
  filled: boolean
  color: string
  /** Stroke width for stroked pens; base nib width for the fountain outline. */
  width: number
  opacity: number
  /** Id from PEN_FILTER_IDS, or null when the pen has no texture filter. */
  filterId: string | null
}

const GRAPHITE = '#7c7c80'

/** Mixes two #rrggbb colors; non-hex input is returned unchanged. */
export function mixHex(a: string, b: string, t: number): string {
  const re = /^#([0-9a-f]{6})$/i
  const ma = re.exec(a)
  const mb = re.exec(b)
  if (!ma || !mb) return a
  const na = parseInt(ma[1], 16)
  const nb = parseInt(mb[1], 16)
  let out = 0
  for (const shift of [16, 8, 0]) {
    const ca = (na >> shift) & 255
    const cb = (nb >> shift) & 255
    out |= Math.round(ca + (cb - ca) * t) << shift
  }
  return `#${out.toString(16).padStart(6, '0')}`
}

export function penLook(penType: PenType, width: number, ink: string): PenLook {
  switch (penType) {
    case 'fountain':
      return { filled: true, color: ink, width, opacity: 1, filterId: null }
    case 'crayon':
      return { filled: false, color: ink, width: width * 1.45, opacity: 0.85, filterId: PEN_FILTER_IDS.crayon }
    case 'pencil':
      return { filled: false, color: mixHex(ink, GRAPHITE, 0.35), width: width * 0.7, opacity: 0.8, filterId: PEN_FILTER_IDS.pencil }
    default:
      return { filled: false, color: ink, width, opacity: 1, filterId: null }
  }
}

/** SVG attributes for the <g> that holds one block's strokes (screen and SVG/PNG/PDF exports). */
export function penGroupAttrs(look: PenLook) {
  return {
    fill: look.filled ? look.color : 'none',
    stroke: look.filled ? 'none' : look.color,
    strokeWidth: look.filled ? 0 : look.width,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    opacity: look.opacity < 1 ? look.opacity : undefined,
    filter: look.filterId ? `url(#${look.filterId})` : undefined,
  }
}

// Deterministic per-point noise in [-1, 1]: stable across animation frames and re-renders.
function noise(stroke: number, i: number, axis: number): number {
  const s = Math.sin(stroke * 127.1 + i * 311.7 + axis * 74.7) * 43758.5453
  return (s - Math.floor(s)) * 2 - 1
}

const JITTER: Record<PenType, number> = { gel: 0, fountain: 0, crayon: 0.55, pencil: 0.18 }

const f = (n: number) => n.toFixed(2)

/**
 * One stroke as an SVG path `d` for the given pen. Fountain keeps the variable-width filled
 * outline; the stroked pens get midpoint-quadratic smoothing and (crayon/pencil) a tiny jitter.
 * `strokeIndex` seeds the jitter so a partially revealed stroke keeps its shape as it grows.
 */
export function penStrokePath(points: StrokePolyline, penType: PenType, width: number, strokeIndex = 0): string {
  if (!points.length) return ''
  if (penType === 'fountain') return polylineToCalligraphicPath(points, width)
  const amp = JITTER[penType]
  const pts: StrokePolyline = amp
    ? points.map(([x, y], i) => [x + noise(strokeIndex, i, 0) * amp, y + noise(strokeIndex, i, 1) * amp])
    : points
  const [x0, y0] = pts[0]
  // A lone point still needs a non-zero box: round caps then paint a dot and filters get a region.
  if (pts.length === 1) return `M${f(x0)} ${f(y0)} l0.01 0.01`
  let d = `M${f(x0)} ${f(y0)}`
  for (let i = 1; i < pts.length - 1; i++) {
    const [x, y] = pts[i]
    const [nx, ny] = pts[i + 1]
    d += ` Q${f(x)} ${f(y)} ${f((x + nx) / 2)} ${f((y + ny) / 2)}`
  }
  const [xl, yl] = pts[pts.length - 1]
  return `${d} L${f(xl)} ${f(yl)}`
}

/** Progressive reveal: encodes the first `revealed` points across strokes and reports the pen tip. */
export function slicePenStrokes(
  strokes: StrokePolyline[],
  revealed: number,
  penType: PenType,
  width: number
): { paths: string[]; penTip: [number, number] | null } {
  const paths: string[] = []
  let remaining = Math.max(0, Math.floor(revealed))
  let penTip: [number, number] | null = null
  let total = 0
  for (const s of strokes) total += s.length
  const done = remaining >= total
  for (let i = 0; i < strokes.length && remaining > 0; i++) {
    const s = strokes[i]
    const part = remaining >= s.length ? s : s.slice(0, remaining)
    remaining -= part.length
    if (!part.length) continue
    paths.push(penStrokePath(part, penType, width, i))
    if (!done && remaining === 0) penTip = part[part.length - 1]
  }
  return { paths, penTip }
}
