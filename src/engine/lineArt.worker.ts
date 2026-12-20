/// <reference lib="webworker" />
/// <reference types="vite/client" />
// Runs the "Detailed" photo-to-line-art model (Informative Drawings, ONNX) off the main thread.
// ONNX Runtime is imported lazily so the pure pre/post-processing helpers below can be unit tested in Node
// (see lineArt.check.ts).
import type { InferenceSession } from 'onnxruntime-web'

const CACHE_NAME = 'tackii-models-v1'

export type LineArtWorkerIn =
  | { type: 'init'; url: string }
  | { type: 'run'; id: number; width: number; height: number; rgba: Uint8ClampedArray }

export type LineArtWorkerOut =
  | { type: 'progress'; got: number; total: number }
  | { type: 'ready' }
  | { type: 'unavailable'; message: string }
  | { type: 'error'; message: string }
  | { type: 'result'; id: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: 'run-error'; id: number; message: string }

/**
 * Bilinear-resample the top-left `regionW x regionH` area of a single-channel `sw x sh` plane to `dw x dh`.
 * When region and destination sizes match, this is an exact copy (pixel centres line up).
 */
export function resamplePlane(
  src: Float32Array,
  sw: number,
  sh: number,
  regionW: number,
  regionH: number,
  dw: number,
  dh: number
): Float32Array {
  const out = new Float32Array(dw * dh)
  const fx = regionW / dw
  const fy = regionH / dh
  for (let y = 0; y < dh; y++) {
    const sy = Math.min(Math.max((y + 0.5) * fy - 0.5, 0), sh - 1)
    const y0 = Math.floor(sy)
    const y1 = Math.min(y0 + 1, sh - 1)
    const ty = sy - y0
    for (let x = 0; x < dw; x++) {
      const sx = Math.min(Math.max((x + 0.5) * fx - 0.5, 0), sw - 1)
      const x0 = Math.floor(sx)
      const x1 = Math.min(x0 + 1, sw - 1)
      const tx = sx - x0
      const top = src[y0 * sw + x0] * (1 - tx) + src[y0 * sw + x1] * tx
      const bot = src[y1 * sw + x0] * (1 - tx) + src[y1 * sw + x1] * tx
      out[y * dw + x] = top * (1 - ty) + bot * ty
    }
  }
  return out
}

/**
 * RGBA bytes -> RGB float32 NCHW in [0, 1] (no mean/std normalization, as Informative Drawings expects).
 * With `fixed` the image is resized to exactly that size; otherwise it is padded right/bottom with white
 * up to a multiple of `multiple`.
 */
export function toModelInput(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  fixed: { width: number; height: number } | null,
  multiple = 8
): { data: Float32Array; width: number; height: number } {
  const planes = [0, 1, 2].map((c) => {
    const p = new Float32Array(w * h)
    for (let i = 0; i < w * h; i++) p[i] = rgba[i * 4 + c] / 255
    return p
  })
  if (fixed) {
    const { width: tw, height: th } = fixed
    const data = new Float32Array(3 * tw * th)
    planes.forEach((p, c) => data.set(resamplePlane(p, w, h, w, h, tw, th), c * tw * th))
    return { data, width: tw, height: th }
  }
  const tw = Math.ceil(w / multiple) * multiple
  const th = Math.ceil(h / multiple) * multiple
  const data = new Float32Array(3 * tw * th).fill(1)
  planes.forEach((p, c) => {
    for (let y = 0; y < h; y++) data.set(p.subarray(y * w, y * w + w), c * tw * th + y * tw)
  })
  return { data, width: tw, height: th }
}

/**
 * Model output (channel 0 of `ow x oh`, ~[0,1] with 1 = paper) -> 0..255 bytes at `w x h`.
 * `inW x inH` is the size that was fed in; `resized` says whether the input was resized (fixed dims) or padded.
 */
export function fromModelOutput(
  out: Float32Array,
  ow: number,
  oh: number,
  inW: number,
  inH: number,
  w: number,
  h: number,
  resized: boolean
): Uint8ClampedArray {
  const plane = out.subarray(0, ow * oh)
  let min = Infinity
  for (let i = 0; i < plane.length; i++) if (plane[i] < min) min = plane[i]
  // Region of the output that holds the photo: all of it when resized, the unpadded part when padded.
  const regionW = resized ? ow : (ow * w) / inW
  const regionH = resized ? oh : (oh * h) / inH
  const sampled = resamplePlane(plane, ow, oh, regionW, regionH, w, h)
  const bytes = new Uint8ClampedArray(w * h)
  const tanh = min < -0.5 // output is in [-1, 1]
  for (let i = 0; i < sampled.length; i++) {
    const v = tanh ? (sampled[i] + 1) / 2 : sampled[i]
    bytes[i] = Math.round(v * 255) // Uint8ClampedArray clamps to 0..255
  }
  return bytes
}

/** Positive numeric H and W from a model input shape like [1, 3, 512, 512], else null (dynamic). */
export function fixedDims(shape: ReadonlyArray<number | string> | undefined): { width: number; height: number } | null {
  if (!shape || shape.length !== 4) return null
  const [, , h, w] = shape
  return typeof h === 'number' && typeof w === 'number' && h > 0 && w > 0 ? { width: w, height: h } : null
}

class Unavailable extends Error {}

let session: InferenceSession | null = null
let ort: typeof import('onnxruntime-web/wasm') | null = null
let queue: Promise<void> = Promise.resolve()

const post = (msg: LineArtWorkerOut, transfer: Transferable[] = []) => self.postMessage(msg, transfer)

async function fetchModel(url: string, cache: Cache | null): Promise<Uint8Array<ArrayBuffer>> {
  const hit = cache ? await cache.match(url).catch(() => undefined) : undefined
  if (hit) {
    const buf = new Uint8Array(await hit.arrayBuffer())
    post({ type: 'progress', got: buf.byteLength, total: buf.byteLength })
    return buf
  }
  let res: Response
  try {
    res = await fetch(url)
  } catch {
    throw new Unavailable('The detailed model could not be downloaded right now.')
  }
  // Dev servers answer unknown paths with index.html (200), so treat HTML as missing too.
  if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
    throw new Unavailable('The detailed model is not available yet.')
  }
  const total = Number(res.headers.get('content-length')) || 0
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer())
    post({ type: 'progress', got: buf.byteLength, total: buf.byteLength })
    return buf
  }
  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let got = 0
  let lastPost = 0
  for (;;) {
    let step: ReadableStreamReadResult<Uint8Array>
    try {
      step = await reader.read()
    } catch {
      throw new Unavailable('The detailed model download was interrupted.')
    }
    if (step.done) break
    chunks.push(step.value)
    got += step.value.length
    // ~200 updates max so the UI isn't flooded.
    if (got - lastPost >= (total || 4_000_000) / 200) {
      lastPost = got
      post({ type: 'progress', got, total })
    }
  }
  post({ type: 'progress', got, total: total || got })
  const bytes = new Uint8Array(got)
  let offset = 0
  for (const c of chunks) {
    bytes.set(c, offset)
    offset += c.length
  }
  return bytes
}

async function init(url: string): Promise<void> {
  const absUrl = new URL(url, self.location.href).href
  // `caches` only exists in secure contexts.
  const cache = typeof caches === 'undefined' ? null : await caches.open(CACHE_NAME).catch(() => null)
  try {
    const [bytes, ortMod, wasmMod] = await Promise.all([
      fetchModel(absUrl, cache),
      import('onnxruntime-web/wasm'),
      import('onnxruntime-web/ort-wasm-simd-threaded.wasm?url'),
    ])
    ort = ortMod
    // No COOP/COEP on the site (it would break ads), so a single thread and no proxy worker.
    ort.env.wasm.numThreads = 1
    ort.env.wasm.proxy = false
    ort.env.wasm.wasmPaths = { wasm: new URL(wasmMod.default, self.location.href).href }
    session = await ort.InferenceSession.create(bytes, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' })
    // Cache only after the model actually loaded, so a broken download is never kept.
    if (cache) {
      const cached = await cache.match(absUrl).catch(() => undefined)
      if (!cached) cache.put(absUrl, new Response(bytes)).catch(() => {})
    }
    post({ type: 'ready' })
  } catch (err) {
    if (err instanceof Unavailable) {
      post({ type: 'unavailable', message: err.message })
    } else {
      cache?.delete(absUrl).catch(() => {})
      post({ type: 'error', message: 'Detailed mode could not start in this browser.' })
      console.warn('[line-art] init failed', err)
    }
  }
}

async function run(msg: Extract<LineArtWorkerIn, { type: 'run' }>): Promise<void> {
  try {
    if (!session || !ort) throw new Error('Detailed mode is not ready.')
    const inputName = session.inputNames[0]
    const meta = session.inputMetadata.find((m) => m.name === inputName)
    const fixed = fixedDims(meta && meta.isTensor ? meta.shape : undefined)
    const input = toModelInput(msg.rgba, msg.width, msg.height, fixed)
    const tensor = new ort.Tensor('float32', input.data, [1, 3, input.height, input.width])
    const results = await session.run({ [inputName]: tensor })
    const out = results[session.outputNames[0]]
    const dims = out.dims
    const data = fromModelOutput(
      out.data as Float32Array,
      dims[dims.length - 1],
      dims[dims.length - 2],
      input.width,
      input.height,
      msg.width,
      msg.height,
      fixed !== null
    )
    tensor.dispose()
    out.dispose()
    post({ type: 'result', id: msg.id, width: msg.width, height: msg.height, data }, [data.buffer])
  } catch (err) {
    console.warn('[line-art] run failed', err)
    post({ type: 'run-error', id: msg.id, message: 'The detailed drawing failed. Try Quick mode.' })
  }
}

self.onmessage = (event: MessageEvent<LineArtWorkerIn>) => {
  const msg = event.data
  // One model call at a time; the wasm backend is single-threaded anyway.
  if (msg.type === 'init') queue = queue.then(() => init(msg.url))
  else if (msg.type === 'run') queue = queue.then(() => run(msg))
}
