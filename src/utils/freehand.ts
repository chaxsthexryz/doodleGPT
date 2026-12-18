import { nextBlockId } from '../data/templates'
import type { FreehandBlock, LetterBlock, PenType } from '../types/letter'

/** Base width for freehand strokes; penLook() scales it per pen type, so restyling a block keeps proportions. */
export const FREEHAND_WIDTH = 2.2

/** Live input filter: drop a point closer than `minDist` to the last kept one. */
export function pushIfFar(flat: number[], x: number, y: number, minDist = 1.5): boolean {
  const n = flat.length
  if (n >= 2 && (flat[n - 2] - x) ** 2 + (flat[n - 1] - y) ** 2 < minDist * minDist) return false
  flat.push(x, y)
  return true
}

/** Ramer–Douglas–Peucker on flat x,y pairs; keeps endpoints and any point farther than `epsilon` from the chord. */
export function simplifyStroke(flat: number[], epsilon = 0.6): number[] {
  const n = flat.length / 2
  if (n <= 2) return flat.slice()
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack: Array<[number, number]> = [[0, n - 1]]
  while (stack.length) {
    const [a, b] = stack.pop()!
    const ax = flat[2 * a], ay = flat[2 * a + 1]
    const dx = flat[2 * b] - ax, dy = flat[2 * b + 1] - ay
    const len = Math.hypot(dx, dy)
    let best = -1
    let bestDist = epsilon
    for (let i = a + 1; i < b; i++) {
      const px = flat[2 * i] - ax, py = flat[2 * i + 1] - ay
      const dist = len ? Math.abs(px * dy - py * dx) / len : Math.hypot(px, py)
      if (dist > bestDist) {
        bestDist = dist
        best = i
      }
    }
    if (best >= 0) {
      keep[best] = 1
      stack.push([a, best], [best, b])
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(flat[2 * i], flat[2 * i + 1])
  return out
}

/** Appends a stroke to the top freehand block when ink and pen match, else starts a new block. */
export function addFreehandStroke(
  blocks: LetterBlock[],
  points: number[],
  inkColor: string,
  penType: PenType
): LetterBlock[] {
  if (points.length < 4) return blocks
  const last = blocks[blocks.length - 1]
  if (last?.kind === 'freehand' && !last.hidden && last.inkColor === inkColor && last.penType === penType) {
    return [...blocks.slice(0, -1), { ...last, strokes: [...last.strokes, points] }]
  }
  const block: FreehandBlock = {
    id: nextBlockId('pen'),
    kind: 'freehand',
    strokes: [points],
    inkColor,
    penType,
    strokeWidth: FREEHAND_WIDTH,
  }
  return [...blocks, block]
}

/** Removes every visible freehand stroke with a point within `radius` of (x, y); drops emptied blocks. */
export function eraseFreehandAt(blocks: LetterBlock[], x: number, y: number, radius: number): LetterBlock[] {
  const r2 = radius * radius
  // Distance from (x, y) to each segment, so fast sparse strokes still get hit.
  const hit = (st: number[]) => {
    for (let i = 0; i + 1 < st.length; i += 2) {
      const ax = st[i]
      const ay = st[i + 1]
      const bx = i + 3 < st.length ? st[i + 2] : ax
      const by = i + 3 < st.length ? st[i + 3] : ay
      const len2 = (bx - ax) ** 2 + (by - ay) ** 2
      const t = len2 ? Math.max(0, Math.min(1, ((x - ax) * (bx - ax) + (y - ay) * (by - ay)) / len2)) : 0
      if ((ax + t * (bx - ax) - x) ** 2 + (ay + t * (by - ay) - y) ** 2 <= r2) return true
    }
    return false
  }
  let changed = false
  const next: LetterBlock[] = []
  for (const b of blocks) {
    if (b.kind !== 'freehand' || b.hidden) {
      next.push(b)
      continue
    }
    const kept = b.strokes.filter((st) => !hit(st))
    if (kept.length === b.strokes.length) next.push(b)
    else {
      changed = true
      if (kept.length) next.push({ ...b, strokes: kept })
    }
  }
  return changed ? next : blocks
}
