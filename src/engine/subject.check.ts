// Self-check for the background (MODNet) pre/post-processing and the no-subject fallback. No model needed. Run (Node 18+):
//   npx esbuild src/engine/subject.check.ts --bundle --platform=node --format=esm --external:onnxruntime-web/* --log-level=warning --outfile=node_modules/.cache/subject-check.mjs && node node_modules/.cache/subject-check.mjs
import type { SubjectMask } from '../types/lineArt'
import { isUsableSubject } from './subjectClient'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`subject.check failed: ${msg}`)
}
const near = (a: number, b: number, eps = 1e-5) => Math.abs(a - b) <= eps

// The worker module assigns self.onmessage at load; give Node something to assign to.
;(globalThis as { self?: unknown }).self ??= globalThis
const { resample, subjectInputSize, toSubjectInput, fromSubjectOutput } = await import('./subject.worker')

// Input size: shortest edge 512, multiples of 32, long side capped.
{
  const a = subjectInputSize(512, 384)
  assert(a.height === 512 && a.width === 672, `landscape ${a.width}x${a.height}`) // 682.7 rounds to 672
  const b = subjectInputSize(300, 300)
  assert(b.width === 512 && b.height === 512, 'small square upscales to 512')
  const c = subjectInputSize(512, 1)
  assert(c.width <= 2048 && c.width % 32 === 0 && c.height === 32, `panorama capped ${c.width}x${c.height}`)
  const d = subjectInputSize(384, 512)
  assert(d.width === 512 && d.height % 32 === 0, 'portrait')
}

// resample: identity is exact; a flat plane stays flat at any size.
{
  const src = Float32Array.from({ length: 12 }, (_, i) => i / 11)
  assert(resample(src, 4, 3, 4, 3).every((v, i) => near(v, src[i])), 'identity resample')
  assert(resample(new Float32Array(6).fill(0.25), 3, 2, 7, 5).every((v) => near(v, 0.25)), 'flat resample')
}

// toSubjectInput: NCHW, normalized to [-1, 1], channels in order.
{
  const w = 8
  const h = 6
  const rgba = new Uint8ClampedArray(w * h * 4)
  for (let i = 0; i < w * h; i++) rgba.set([255, 0, 51, 255], i * 4)
  const { data, width, height } = toSubjectInput(rgba, w, h)
  const plane = width * height
  assert(height === 512 && width === 672 && data.length === 3 * plane, `size ${width}x${height}`)
  assert(near(data[0], 1) && near(data[plane - 1], 1), 'R = 255 -> 1')
  assert(near(data[plane], -1), 'G = 0 -> -1')
  assert(near(data[2 * plane + 123], 51 / 255 / 0.5 - 1), 'B = 51 -> -0.6')
}

// fromSubjectOutput: channel 0 only, resized back to photo size, clamped 0..255.
{
  const ow = 4
  const oh = 4
  const out = new Float32Array(ow * oh * 2).fill(0.5) // second channel must be ignored
  for (let y = 0; y < oh; y++) for (let x = 0; x < ow; x++) out[y * ow + x] = x < 2 ? 0 : 1
  out[0] = -0.2
  out[3] = 1.4
  const bytes = fromSubjectOutput(out, ow, oh, 4, 4)
  assert(bytes.length === 16 && bytes[0] === 0 && bytes[3] === 255 && bytes[5] === 0 && bytes[6] === 255, 'same size copy, clamped')
  const big = fromSubjectOutput(out, ow, oh, 8, 2)
  assert(big.length === 16 && big[0] === 0 && big[7] === 255, 'resized to photo size')
}

// Round trip: a fake "model" that keeps red (subject = red pixels) gives the right mask at photo size.
{
  const w = 40
  const h = 30
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (x >= 10 && x < 30) rgba.set([255, 0, 0, 255], (y * w + x) * 4)
  const input = toSubjectInput(rgba, w, h)
  const plane = input.width * input.height
  const matte = new Float32Array(plane)
  for (let i = 0; i < plane; i++) matte[i] = input.data[plane + i] < 0 ? 1 : 0 // green low = red pixel
  const mask = fromSubjectOutput(matte, input.width, input.height, w, h)
  assert(mask[5 * w + 20] === 255 && mask[5 * w + 2] === 0 && mask[5 * w + 37] === 0, 'round trip mask')
}

// Fallback rule.
function maskOf(w: number, h: number, fill: (x: number, y: number) => number): SubjectMask {
  const data = new Uint8ClampedArray(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data[y * w + x] = fill(x, y)
  return { width: w, height: h, data }
}
{
  const W = 100
  const person = maskOf(W, W, (x, y) => ((x - 50) ** 2 / 400 + (y - 60) ** 2 / 1200 < 1 ? 255 : 0))
  assert(isUsableSubject(person), 'clear person is used')
  assert(!isUsableSubject(maskOf(W, W, () => 0)), 'empty mask falls back')
  assert(!isUsableSubject(maskOf(W, W, (x, y) => (x < 2 && y < 2 ? 255 : 0))), 'under 4% falls back')
  assert(!isUsableSubject(maskOf(W, W, (x) => (x < 96 ? 255 : 0))), 'over 92% falls back')
  // Speckle: 25% coverage but every solid blob is one pixel.
  assert(!isUsableSubject(maskOf(W, W, (x, y) => (x % 2 === 0 && y % 2 === 0 ? 255 : 0))), 'speckle falls back')
  // Soft haze (all ~40%): coverage passes but nothing is solid.
  assert(!isUsableSubject(maskOf(W, W, () => 100)), 'haze falls back')
  assert(!isUsableSubject({ width: 0, height: 0, data: new Uint8ClampedArray(0) }), 'zero size')
  const t = performance.now()
  const big = maskOf(512, 512, (x, y) => ((x - 256) ** 2 + (y - 300) ** 2 < 150 ** 2 ? 255 : 0))
  assert(isUsableSubject(big), '512 person')
  console.log(`isUsableSubject 512x512: ${(performance.now() - t).toFixed(1)} ms (incl. building the mask)`)
}

console.log('subject.check: all passed')
