import { SAMPLES_PER_SECOND } from '../vendor/wet-ink/hand/pen-motion.js'
import { planSeconds } from './penMoves'

/** The way of the pen over a picture, in shares of the picture. `pen` is how wide it uncovers, as a share of the width. */
export interface Trace {
  x: ArrayLike<number>
  y: ArrayLike<number>
  /** 0 where the pen touches. */
  height: ArrayLike<number>
  pen: number
  /** At the pen's own pace, before Speed. */
  seconds: number
}

/** Follows the real pen of a handwritten box or a doodle. Its picture fits the ink with `pad` pixels around it. */
export function penTrace(plan: any, nib: number, width: number, height: number, pad = 6): Trace {
  const count = Math.min(plan.x.length, Math.round(planSeconds(plan) * SAMPLES_PER_SECOND) + 1)
  let [left, right, bottom, top] = [Infinity, -Infinity, Infinity, -Infinity]
  for (let i = 0; i < count; i++) {
    if (plan.height[i] !== 0) continue
    left = Math.min(left, plan.x[i])
    right = Math.max(right, plan.x[i])
    bottom = Math.min(bottom, plan.y[i])
    top = Math.max(top, plan.y[i])
  }
  const share = (from: number, span: number, size: number) => (v: number) => (pad + ((v - from + nib / 2) / (span + nib)) * (size - pad * 2)) / size
  const u = share(left, right - left, width)
  const v = share(0, top - bottom, height)
  return {
    x: Float32Array.from({ length: count }, (_, i) => u(plan.x[i])),
    y: Float32Array.from({ length: count }, (_, i) => v(top - plan.y[i])),
    height: plan.height,
    // Wide enough for the ink that spreads past the nib.
    pen: (nib * 2 + 0.8) / (right - left + nib),
    seconds: planSeconds(plan),
  }
}

/** Words in a normal font have no pen, so they are uncovered line by line from left to right. `pad` is the room above and below them. */
export function fontTrace(text: string, width: number, height: number, pad = 20): Trace {
  const lines = text.split('\n')
  const steps = 60
  const lineHeight = (height - pad * 2) / lines.length
  const at = (f: (line: number, share: number) => number) =>
    Float32Array.from({ length: lines.length * steps }, (_, i) => f(Math.floor(i / steps), (i % steps) / (steps - 1)))
  return {
    x: at((_, share) => share),
    y: at((line) => (pad + (line + 0.5) * lineHeight) / height),
    // The first point of a line is where the pen comes down again.
    height: at((_, share) => (share ? 0 : 1)),
    pen: lineHeight / width,
    seconds: Math.max(0.8, text.length * 0.14),
  }
}

const random = (a: number, b: number) => {
  const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453
  return v - Math.floor(v)
}

/** Eight times a second everything drawn is bent a hair differently, like a cartoon drawn by hand. */
export const BEATS_PER_SECOND = 8

/** How far a point moves in one beat, on a page whose long side is `edge`. Never more than 2.6 px at 1920. */
export function bend(beat: number, edge: number) {
  const unit = edge / 1920
  const [a, b, c, d] = [1, 2, 3, 4].map((k) => random(beat, k) * Math.PI * 2)
  return {
    x: (y: number) => 2.6 * unit * (0.6 * Math.sin((y / unit) * 0.021 + a) + 0.4 * Math.sin((y / unit) * 0.037 + b)),
    y: (x: number) => 2.6 * unit * (0.6 * Math.sin((x / unit) * 0.019 + c) + 0.4 * Math.sin((x / unit) * 0.033 + d)),
  }
}

/** Draws `from` onto `ctx` bent: sideways strip by strip, then up and down strip by strip. `spare` is a canvas to work on. */
export function drawBent(ctx: CanvasRenderingContext2D, from: HTMLCanvasElement, spare: HTMLCanvasElement, beat: number) {
  const { width: w, height: h } = from
  if (spare.width !== w || spare.height !== h) [spare.width, spare.height] = [w, h]
  const mid = spare.getContext('2d')!
  const by = bend(beat, Math.max(w, h))
  const strip = Math.max(2, Math.round(Math.max(w, h) / 320))
  mid.clearRect(0, 0, w, h)
  for (let y = 0; y < h; y += strip) {
    const size = Math.min(strip, h - y)
    mid.drawImage(from, 0, y, w, size, by.x(y), y, w, size)
  }
  for (let x = 0; x < w; x += strip) {
    const size = Math.min(strip, w - x)
    ctx.drawImage(spare, x, 0, size, h, x, by.y(x), size, h)
  }
}
