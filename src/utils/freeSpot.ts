export interface Box {
  x: number
  y: number
  w: number
  h: number
}

const overlap = (a: Box, b: Box) =>
  Math.max(0, Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x)) * Math.max(0, Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y))

/** Spot for a new w × h item inside `area`: the one covering the least of `taken`, and among equals the closest to the middle. */
export function findFreeSpot(w: number, h: number, area: Box, taken: Box[], step = 20): { x: number; y: number } {
  const maxX = Math.max(area.x, area.x + area.w - w)
  const maxY = Math.max(area.y, area.y + area.h - h)
  const cx = Math.max(area.x, area.x + (area.w - w) / 2)
  const cy = Math.max(area.y, area.y + (area.h - h) / 2)
  let best = { x: cx, y: cy, covered: Infinity, dist: 0 }
  // Steps run outward from the middle, so an empty page gives the exact centre.
  const axis = (mid: number, min: number, max: number) => {
    const out = [min, max]
    for (let v = mid; v >= min; v -= step) out.push(v)
    for (let v = mid + step; v <= max; v += step) out.push(v)
    return out
  }
  for (const y of axis(cy, area.y, maxY)) {
    for (const x of axis(cx, area.x, maxX)) {
      const covered = taken.reduce((sum, t) => sum + overlap({ x, y, w, h }, t), 0)
      const dist = Math.hypot(x - cx, y - cy)
      if (covered < best.covered || (covered === best.covered && dist < best.dist)) best = { x, y, covered, dist }
    }
  }
  return { x: Math.round(best.x), y: Math.round(best.y) }
}
