import type { LineArtStatus, LineImage } from '../types/lineArt'
import type { LineArtWorkerIn, LineArtWorkerOut } from './lineArt.worker'

// Same model host logic as engineClient.ts.
const MODEL_BASE = (
  import.meta.env.VITE_MODEL_BASE_URL ||
  (import.meta.env.PROD ? 'https://models.tackii.com' : '/models')
).replace(/\/+$/, '')
const MODEL_URL: string = import.meta.env.VITE_LINE_ART_MODEL_URL || `${MODEL_BASE}/line-art.onnx?v=1`

let status: LineArtStatus = { state: 'idle' }
const listeners = new Set<(s: LineArtStatus) => void>()
let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, { resolve: (img: LineImage) => void; reject: (e: Error) => void }>()
let readyWaiters: Array<{ resolve: () => void; reject: (e: Error) => void }> = []

function setStatus(next: LineArtStatus): void {
  status = next
  listeners.forEach((cb) => cb(status))
  if (next.state === 'ready' || next.state === 'unavailable' || next.state === 'error') {
    const waiters = readyWaiters
    readyWaiters = []
    const err = new Error(next.message || 'Detailed mode is not available.')
    waiters.forEach((w) => (next.state === 'ready' ? w.resolve() : w.reject(err)))
  }
}

function stop(state: 'unavailable' | 'error', message: string): void {
  worker?.terminate()
  // A missing file or dropped connection can clear up later: let the next preloadLineArt() try again.
  if (state === 'unavailable') worker = null
  const err = new Error(message)
  pending.forEach((p) => p.reject(err))
  pending.clear()
  setStatus({ state, message })
}

function handle(msg: LineArtWorkerOut): void {
  switch (msg.type) {
    case 'progress':
      setStatus({ state: 'downloading', progress: msg.total ? Math.min(1, msg.got / msg.total) : undefined })
      return
    case 'ready':
      setStatus({ state: 'ready' })
      return
    case 'unavailable':
    case 'error':
      stop(msg.type, msg.message)
      return
    case 'result':
    case 'run-error': {
      const p = pending.get(msg.id)
      if (!p) return
      pending.delete(msg.id)
      if (msg.type === 'result') p.resolve({ width: msg.width, height: msg.height, data: msg.data })
      else p.reject(new Error(msg.message))
    }
  }
}

export function getLineArtStatus(): LineArtStatus {
  return status
}

/** Subscribe to status changes; `cb` is called right away with the current status. */
export function onLineArtStatus(cb: (s: LineArtStatus) => void): () => void {
  listeners.add(cb)
  cb(status)
  return () => {
    listeners.delete(cb)
  }
}

/** Start the worker and the model download (with progress). Safe to call many times. */
export function preloadLineArt(): void {
  if (worker || status.state === 'ready') return
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
    worker = {} as Worker // sentinel so we never retry
    setStatus({ state: 'unavailable', message: 'Detailed mode needs a newer browser.' })
    return
  }
  worker = new Worker(new URL('./lineArt.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<LineArtWorkerOut>) => handle(e.data)
  worker.onerror = (e) => {
    console.warn('[line-art] worker failed', e.message)
    stop('error', 'Detailed mode could not start in this browser.')
  }
  setStatus({ state: 'downloading' })
  worker.postMessage({ type: 'init', url: MODEL_URL } satisfies LineArtWorkerIn)
}

function whenReady(): Promise<void> {
  if (status.state === 'ready') return Promise.resolve()
  if (status.state === 'unavailable' || status.state === 'error') {
    return Promise.reject(new Error(status.message || 'Detailed mode is not available.'))
  }
  preloadLineArt()
  return new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }))
}

/**
 * Run the detailed line-art model on a photo. Waits for the model if it is still downloading and
 * rejects if it is unavailable. The caller's ImageData is copied, never detached.
 * `style` is accepted for future model variants; there is one model today.
 */
export async function runLineArt(image: ImageData, _opts?: { style?: string }): Promise<LineImage> {
  await whenReady()
  const rgba = image.data.slice()
  const id = nextId++
  return new Promise<LineImage>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage(
      { type: 'run', id, width: image.width, height: image.height, rgba } satisfies LineArtWorkerIn,
      [rgba.buffer]
    )
  })
}
