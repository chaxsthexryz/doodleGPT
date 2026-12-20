/// <reference lib="webworker" />
/// <reference types="vite/client" />
// Runs the MODNet person matte (Xenova/modnet, quantized ONNX) off the main thread so the line tracer can
// drop the background. Same loading pattern as lineArt.worker.ts. ONNX Runtime is imported lazily so the
// pure pre/post-processing helpers below can be checked in Node (see subject.check.ts).
import type { InferenceSession } from 'onnxruntime-web'

const CACHE_NAME = 'tackii-models-v1'

export type SubjectWorkerIn =
  | { type: 'init'; url: string }
  | { type: 'run'; id: number; width: number; height: number; rgba: Uint8ClampedArray }

export type SubjectWorkerOut =
  | { type: 'progress'; got: number; total: number }
  | { type: 'ready' }
  | { type: 'unavailable'; message: string }
  | { type: 'error'; message: string }
  | { type: 'result'; id: number; width: number; height: number; data: Uint8ClampedArray }
  | { type: 'run-error'; id: number; message: string }

/** Bilinear resample of a single-channel `sw x sh` plane to `dw x dh` (pixel centres aligned). */
export function resample(src: Float32Array, sw: number, sh: number, dw: number, dh: number): Float32Array {
  const out = new Float32Array(dw * dh)
  const fx = sw / dw
  const fy = sh / dh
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
 * MODNet input size (its preprocessor_config): shortest edge 512, both sides rounded to multiples of 32.
 * The long side is capped at 2048 so an extreme panorama can't blow up memory.
 */
export function subjectInputSize(w: number, h: number): { width: number; height: number } {
  let scale = 512 / Math.min(w, h)
  if (Math.max(w, h) * scale > 2048) scale = 2048 / Math.max(w, h)
  const round = (v: number) => Math.max(32, Math.round((v * scale) / 32) * 32)
  return { width: round(w), height: round(h) }
}

/** RGBA bytes -> RGB float32 NCHW at MODNet size, normalized (x/255 - 0.5) / 0.5 into [-1, 1]. */
export function toSubjectInput(rgba: Uint8ClampedArray, w: number, h: number): { data: Float32Array; width: number; height: number } {
  const { width: tw, height: th } = subjectInputSize(w, h)
  const data = new Float32Array(3 * tw * th)
  const plane = new Float32Array(w * h)
  for (let c = 0; c < 3; c++) {
    for (let i = 0; i < w * h; i++) plane[i] = rgba[i * 4 + c] / 255
    const r = resample(plane, w, h, tw, th)
    for (let i = 0; i < r.length; i++) data[c * tw * th + i] = (r[i] - 0.5) / 0.5
  }
  return { data, width: tw, height: th }
}

/** Matte output (channel 0 of `ow x oh`, [0,1] with 1 = subject) -> 0..255 mask bytes at `w x h`. */
export function fromSubjectOutput(out: Float32Array, ow: number, oh: number, w: number, h: number): Uint8ClampedArray {
  const sampled = resample(out.subarray(0, ow * oh), ow, oh, w, h)
  const bytes = new Uint8ClampedArray(w * h)
  for (let i = 0; i < sampled.length; i++) bytes[i] = Math.round(sampled[i] * 255) // clamps to 0..255
  return bytes
}

class Unavailable extends Error {}

let session: InferenceSession | null = null
let ort: typeof import('onnxruntime-web/wasm') | null = null
let queue: Promise<void> = Promise.resolve()

const post = (msg: SubjectWorkerOut, transfer: Transferable[] = []) => self.postMessage(msg, transfer)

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
    throw new Unavailable('The background model could not be downloaded right now.')
  }
  // Dev servers answer unknown paths with index.html (200), so treat HTML as missing too.
  if (!res.ok || (res.headers.get('content-type') || '').includes('text/html')) {
    throw new Unavailable('The background model is not available right now.')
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
      throw new Unavailable('The background model download was interrupted.')
    }
    if (step.done) break
    chunks.push(step.value)
    got += step.value.length
    // ~200 updates max so the UI isn't flooded.
    if (got - lastPost >= (total || 7_000_000) / 200) {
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
      post({ type: 'error', message: 'Background removal could not start in this browser.' })
      console.warn('[subject] init failed', err)
    }
  }
}

async function run(msg: Extract<SubjectWorkerIn, { type: 'run' }>): Promise<void> {
  try {
    if (!session || !ort) throw new Error('Background removal is not ready.')
    const input = toSubjectInput(msg.rgba, msg.width, msg.height)
    const tensor = new ort.Tensor('float32', input.data, [1, 3, input.height, input.width])
    const results = await session.run({ [session.inputNames[0]]: tensor })
    const out = results[session.outputNames[0]]
    const dims = out.dims
    const data = fromSubjectOutput(out.data as Float32Array, dims[dims.length - 1], dims[dims.length - 2], msg.width, msg.height)
    tensor.dispose()
    out.dispose()
    post({ type: 'result', id: msg.id, width: msg.width, height: msg.height, data }, [data.buffer])
  } catch (err) {
    console.warn('[subject] run failed', err)
    post({ type: 'run-error', id: msg.id, message: 'Could not find the person in this photo.' })
  }
}

self.onmessage = (event: MessageEvent<SubjectWorkerIn>) => {
  const msg = event.data
  // One model call at a time; the wasm backend is single-threaded anyway.
  if (msg.type === 'init') queue = queue.then(() => init(msg.url))
  else if (msg.type === 'run') queue = queue.then(() => run(msg))
}
