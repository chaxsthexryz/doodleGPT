/** Symbols the handwriting model never learned to draw (its "&" comes out as "8", "x" or "1"). These are fixed pen strokes instead. */

type Pt = [number, number]

// x to the right, y up: 0 is the baseline, 1 the height of the hand's capitals. Curves run through every point.
const O = (cx: number, cy: number, rx: number, ry: number): Pt[] =>
  Array.from({ length: 9 }, (_, i) => [cx + rx * Math.sin((i * Math.PI) / 4), cy + ry * Math.cos((i * Math.PI) / 4)])

const GLYPHS: Record<string, Pt[][]> = {
  '&': [[[0.74, 0], [0.5, 0.33], [0.26, 0.66], [0.22, 0.86], [0.36, 1], [0.5, 0.87], [0.44, 0.68], [0.16, 0.42], [0.04, 0.2], [0.14, 0.02], [0.36, 0.01], [0.58, 0.18], [0.72, 0.42]]],
  $: [
    [[0.52, 0.8], [0.32, 0.92], [0.1, 0.8], [0.12, 0.6], [0.32, 0.49], [0.52, 0.37], [0.52, 0.17], [0.3, 0.05], [0.04, 0.18]],
    [[0.34, 1.1], [0.29, -0.12]],
  ],
  '@': [
    [[0.66, 0.6], [0.5, 0.7], [0.34, 0.56], [0.32, 0.36], [0.44, 0.24], [0.58, 0.34], [0.66, 0.6], [0.66, 0.34], [0.76, 0.24], [0.92, 0.4], [0.92, 0.66], [0.74, 0.9], [0.46, 0.93], [0.16, 0.74], [0.05, 0.42], [0.16, 0.1], [0.44, -0.05], [0.76, 0.03]],
  ],
  '#': [
    [[0.3, 0.92], [0.2, 0.02]],
    [[0.58, 0.94], [0.48, 0.04]],
    [[0.06, 0.62], [0.74, 0.66]],
    [[0.02, 0.29], [0.7, 0.33]],
  ],
  '%': [O(0.18, 0.76, 0.14, 0.17), [[0.7, 0.96], [0.12, 0]], O(0.64, 0.19, 0.14, 0.17)],
  '*': [
    [[0.22, 0.95], [0.22, 0.55]],
    [[0.04, 0.86], [0.4, 0.64]],
    [[0.4, 0.87], [0.04, 0.63]],
  ],
  _: [[[0, -0.06], [0.6, -0.05]]],
}

/** Matches one symbol that is drawn here rather than by the model. */
export const GLYPH = /[&$@#%*_]/

/** Pen points (x, y, down) for a symbol, `cap` units tall, leaning like the hand, with organic seeded hand variation. */
export function glyphPoints(ch: string, cap: number, slant: number, rng: () => number): number[] {
  const out: number[] = []
  const localCap = cap * (0.94 + 0.12 * rng())
  const localSlant = slant + (rng() - 0.5) * 0.12
  for (const s of GLYPHS[ch]) {
    const q = s.map(([x, y]): Pt => [x + 0.064 * (rng() - 0.5), y + 0.064 * (rng() - 0.5)])
    const put = (x: number, y: number, down: number) => out.push(localCap * (x + localSlant * y), -localCap * y, down)
    for (let i = 0; i < q.length - 1; i++) {
      const [a, b, c, d] = [q[Math.max(0, i - 1)], q[i], q[i + 1], q[Math.min(q.length - 1, i + 2)]]
      const wobX = (rng() - 0.5) * 0.022
      const wobY = (rng() - 0.5) * 0.022
      // Catmull-Rom, about as densely sampled as the model's own strokes, with tiny mid-stroke hand wobble.
      const n = Math.max(2, Math.round((localCap * Math.hypot(c[0] - b[0], c[1] - b[1])) / 0.02))
      for (let k = i ? 1 : 0; k <= n; k++) {
        const t = k / n
        const at = (j: 0 | 1) =>
          0.5 * (2 * b[j] + (c[j] - a[j]) * t + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * t * t + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * t ** 3)
        const sCurve = Math.sin(t * Math.PI)
        put(at(0) + wobX * sCurve, at(1) + wobY * sCurve, 1)
      }
    }
    out.push(out[out.length - 3], out[out.length - 2], 0)
  }
  return out
}
