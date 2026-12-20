// Self-check for the line-art model's pre/post-processing (no model or browser needed). Run (Node 18+):
//   npx esbuild src/engine/lineArt.check.ts --bundle --platform=node --format=esm --external:onnxruntime-web/* --log-level=warning --outfile=node_modules/.cache/lineart-check.mjs && node node_modules/.cache/lineart-check.mjs
import { fitSize } from '../utils/imageInput'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`lineArt.check failed: ${msg}`)
}
const near = (a: number, b: number, eps = 1e-5) => Math.abs(a - b) <= eps

// The worker module assigns self.onmessage at load; give Node something to assign to.
;(globalThis as { self?: unknown }).self ??= globalThis
const { resamplePlane, toModelInput, fromModelOutput, fixedDims } = await import('./lineArt.worker')

// RGBA test photo: w x h, white with one dark pixel per row at x = row.
function photo(w: number, h: number): Uint8ClampedArray {
  const rgba = new Uint8ClampedArray(w * h * 4).fill(255)
  for (let y = 0; y < h; y++) {
    const i = (y * w + (y % w)) * 4
    rgba[i] = 0
    rgba[i + 1] = 51
    rgba[i + 2] = 102
  }
  return rgba
}

// A fake "model": paper stays 1, ink is the mean of RGB. Channel-0 output of the same size.
function fakeModel(data: Float32Array, w: number, h: number): Float32Array {
  const out = new Float32Array(w * h)
  for (let i = 0; i < w * h; i++) out[i] = (data[i] + data[w * h + i] + data[2 * w * h + i]) / 3
  return out
}

// resamplePlane: same size is an exact copy.
{
  const src = Float32Array.from({ length: 12 }, (_, i) => i / 11)
  const out = resamplePlane(src, 4, 3, 4, 3, 4, 3)
  assert(out.every((v, i) => near(v, src[i])), 'identity resample')
}

// toModelInput, dynamic dims: pad 5x3 to 8x8 with white, NCHW, [0,1].
{
  const { data, width, height } = toModelInput(photo(5, 3), 5, 3, null)
  assert(width === 8 && height === 8 && data.length === 3 * 64, 'padded to multiple of 8')
  assert(near(data[0 * 64 + 0], 0) && near(data[1 * 64 + 0], 0.2) && near(data[2 * 64 + 0], 0.4), 'channels at (0,0)')
  assert(near(data[0 * 64 + 1 * 8 + 1], 0), 'dark pixel at (1,1) in R plane')
  assert(near(data[0 * 64 + 1 * 8 + 2], 1), 'white pixel stays 1')
  assert(near(data[0 * 64 + 0 * 8 + 6], 1) && near(data[2 * 64 + 7 * 8 + 7], 1), 'padding is white')
}

// toModelInput, fixed dims: resized, a flat colour stays flat.
{
  const rgba = new Uint8ClampedArray(4 * 2 * 4)
  for (let i = 0; i < rgba.length; i += 4) rgba.set([255, 0, 51, 255], i)
  const { data, width, height } = toModelInput(rgba, 4, 2, { width: 8, height: 4 })
  assert(width === 8 && height === 4 && data.length === 96, 'fixed size')
  assert(data.slice(0, 32).every((v) => near(v, 1)) && data.slice(32, 64).every((v) => near(v, 0)), 'flat planes')
  assert(data.slice(64).every((v) => near(v, 0.2)), 'flat B plane')
}

// Round trip through the fake model gives back luminance at source size, both modes.
for (const fixed of [null, { width: 16, height: 16 }]) {
  const w = 6
  const h = 5
  const input = toModelInput(photo(w, h), w, h, fixed)
  const out = fakeModel(input.data, input.width, input.height)
  const bytes = fromModelOutput(out, input.width, input.height, input.width, input.height, w, h, fixed !== null)
  assert(bytes.length === w * h, 'output is source size')
  if (!fixed) {
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) assert(bytes[y * w + x] === (x === y % w ? 51 : 255), `crop exact at ${x},${y}`)
  } else {
    // Upscale+downscale blurs a little, but ink pixels stay darkest and paper stays light.
    assert(bytes[0] < 150 && bytes[5] > 200, 'resized round trip keeps ink and paper')
  }
}

// [-1, 1] outputs are remapped; [0, 1] outputs are not.
{
  const tanh = fromModelOutput(new Float32Array([-1, 0, 1, 1]), 2, 2, 2, 2, 2, 2, false)
  assert(tanh[0] === 0 && tanh[1] === 128 && tanh[2] === 255, 'tanh remap')
  const sig = fromModelOutput(new Float32Array([0, 0.5, 1, 1.2]), 2, 2, 2, 2, 2, 2, false)
  assert(sig[0] === 0 && sig[1] === 128 && sig[3] === 255, 'sigmoid scale + clamp')
  // Extra channels after channel 0 are ignored.
  const multi = fromModelOutput(new Float32Array([1, 1, 1, 1, 0, 0, 0, 0]), 2, 2, 2, 2, 2, 2, false)
  assert(multi.every((v) => v === 255), 'channel 0 only')
}

assert(fixedDims([1, 3, 512, 384])?.width === 384, 'fixed dims')
assert(fixedDims([1, 3, 'h', 'w']) === null && fixedDims([1, 3, -1, -1]) === null && fixedDims(undefined) === null, 'dynamic dims')

assert(fitSize(4032, 3024, 512).width === 512 && fitSize(4032, 3024, 512).height === 384, 'fit landscape')
assert(fitSize(300, 200, 512).width === 300, 'no upscale')
assert(fitSize(10000, 3, 512).height === 1, 'min 1px')

console.log('lineArt.check: all passed')
