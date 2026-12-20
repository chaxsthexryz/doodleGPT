import type { StrokePolyline } from './strokeLayout'

function strokeArcLength(pts: StrokePolyline): number {
  let arc = 0
  for (let i = 1; i < pts.length; i++) {
    arc += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
  }
  return arc
}

function rdpSimplify(pts: StrokePolyline, tol: number): StrokePolyline {
  if (pts.length <= 2 || tol <= 0) return pts
  const keep = new Uint8Array(pts.length)
  keep[0] = 1
  keep[pts.length - 1] = 1
  const stack: Array<[number, number]> = [[0, pts.length - 1]]

  while (stack.length > 0) {
    const [i, j] = stack.pop()!
    const ax = pts[i][0]
    const ay = pts[i][1]
    const dx = pts[j][0] - ax
    const dy = pts[j][1] - ay
    const lenSq = dx * dx + dy * dy
    let maxDist = tol
    let bestIdx = -1

    for (let k = i + 1; k < j; k++) {
      const px = pts[k][0] - ax
      const py = pts[k][1] - ay
      const t = lenSq > 1e-12 ? Math.max(0, Math.min(1, (px * dx + py * dy) / lenSq)) : 0
      const ex = px - t * dx
      const ey = py - t * dy
      const d = Math.hypot(ex, ey)
      if (d > maxDist) {
        maxDist = d
        bestIdx = k
      }
    }

    if (bestIdx >= 0) {
      keep[bestIdx] = 1
      if (bestIdx - i > 1) stack.push([i, bestIdx])
      if (j - bestIdx > 1) stack.push([bestIdx, j])
    }
  }

  const out: StrokePolyline = []
  for (let i = 0; i < pts.length; i++) {
    if (keep[i]) out.push(pts[i])
  }
  return out
}

/**
 * Clean up generated doodle polylines while preserving open single-line SVG paths:
 * 1) Drops zero-length dust specks (keeping intentional dots/eyes)
 * 2) Trims sharp reversed hairline hooks at stroke entry/exit
 * 3) Applies corner-preserving 1-pass smoothing + light RDP simplification
 * 4) Snaps nearly-closed circular/loop strokes shut cleanly
 */
export function polishDrawingStrokes(strokes: StrokePolyline[]): StrokePolyline[] {
  if (!strokes.length) return strokes

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const pts of strokes) {
    for (const [x, y] of pts) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  const span = Math.max(maxX - minX, maxY - minY, 1e-4)

  const cleaned: StrokePolyline[] = []
  for (const rawPts of strokes) {
    if (!rawPts.length) continue
    let pts: StrokePolyline = rawPts.map(([x, y]) => [x, y])
    const arc = strokeArcLength(pts)

    // 1) Drop truly degenerate dust only (preserve eyes/dots/accents with >=3 pts or >=0.35% span)
    if (pts.length <= 2 && arc < 0.0035 * span) continue

    // 2) Trim hairline entry/exit fish-hooks that reverse sharply over a tiny length
    if (pts.length >= 4) {
      const len0 = Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1])
      const len1 = Math.hypot(pts[2][0] - pts[1][0], pts[2][1] - pts[1][1])
      if (len0 > 1e-9 && len1 > 1e-9 && len0 < 0.025 * span) {
        const dot =
          (pts[1][0] - pts[0][0]) * (pts[2][0] - pts[1][0]) +
          (pts[1][1] - pts[0][1]) * (pts[2][1] - pts[1][1])
        if (dot / (len0 * len1) < -0.55) {
          pts = pts.slice(1)
        }
      }
    }

    if (pts.length >= 4) {
      const n = pts.length
      const lenLast = Math.hypot(pts[n - 1][0] - pts[n - 2][0], pts[n - 1][1] - pts[n - 2][1])
      const lenPrev = Math.hypot(pts[n - 2][0] - pts[n - 3][0], pts[n - 2][1] - pts[n - 3][1])
      if (lenLast > 1e-9 && lenPrev > 1e-9 && lenLast < 0.025 * span) {
        const dot =
          (pts[n - 1][0] - pts[n - 2][0]) * (pts[n - 2][0] - pts[n - 3][0]) +
          (pts[n - 1][1] - pts[n - 2][1]) * (pts[n - 2][1] - pts[n - 3][1])
        if (dot / (lenLast * lenPrev) < -0.55) {
          pts = pts.slice(0, n - 1)
        }
      }
    }

    // 3) Corner-preserving 1-pass smoothing + light RDP simplification
    if (pts.length >= 4) {
      const smoothed: StrokePolyline = [pts[0]]
      for (let i = 1; i < pts.length - 1; i++) {
        const ax = pts[i][0] - pts[i - 1][0]
        const ay = pts[i][1] - pts[i - 1][1]
        const bx = pts[i + 1][0] - pts[i][0]
        const by = pts[i + 1][1] - pts[i][1]
        const la = Math.hypot(ax, ay)
        const lb = Math.hypot(bx, by)
        let cosAngle = 1
        if (la > 1e-9 && lb > 1e-9) {
          cosAngle = (ax * bx + ay * by) / (la * lb)
        }
        if (cosAngle < 0.35) {
          smoothed.push(pts[i])
        } else {
          smoothed.push([
            0.22 * pts[i - 1][0] + 0.56 * pts[i][0] + 0.22 * pts[i + 1][0],
            0.22 * pts[i - 1][1] + 0.56 * pts[i][1] + 0.22 * pts[i + 1][1],
          ])
        }
      }
      smoothed.push(pts[pts.length - 1])
      pts = rdpSimplify(smoothed, 0.0035 * span)
    }

    // 4) Snap nearly-closed loops shut cleanly
    if (pts.length >= 8) {
      const first = pts[0]
      const last = pts[pts.length - 1]
      const gap = Math.hypot(last[0] - first[0], last[1] - first[1])
      const finalArc = strokeArcLength(pts)
      if (gap > 1e-6 && gap < 0.055 * span && finalArc > 7 * gap) {
        const mx = (first[0] + last[0]) * 0.5
        const my = (first[1] + last[1]) * 0.5
        pts[0] = [mx, my]
        pts[pts.length - 1] = [mx, my]
      }
    }

    if (pts.length > 0) cleaned.push(pts)
  }

  return cleaned
}
