import type { SubjectMask, SubjectStatus } from '../types/lineArt'
import type { SubjectWorkerIn, SubjectWorkerOut } from './subject.worker'

// Xenova/modnet (Apache-2.0), pinned to a commit so the file can't change under us.
const DEFAULT_MODEL_URL =
  'https://huggingface.co/Xenova/modnet/resolve/fa2fa546052fba4c08921230a26cc69a333fca12/onnx/model_quantized.onnx'

let status: SubjectStatus = { state: 'idle' }
const listeners = new Set<(s: SubjectStatus) => void>()
let worker: Worker | null = null
let nextId = 1
const pending = new Map<number, { resolve: (m: SubjectMask) => void; reject: (e: Error) => void }>()
let readyWaiters: Array<{ resolve: () => void; reject: (e: Error) => void }> = []

/**
 * Fallback rule: a matte covering under 4% or over 92% of the photo, or whose largest solid blob is under 3%,
 * means no clear person was found, so the whole photo should be drawn instead.
 */
export function isUsableSubject(mask: SubjectMask): boolean {
  const { width: w, height: h, data } = mask
  const n = w * h
  if (!n) return false
  let sum = 0
  for (let i = 0; i < n; i++) sum += data[i]
  const coverage = sum / (255 * n)
  if (coverage < 0.04 || coverage > 0.92) return false
  // Largest 4-connected blob of solid subject pixels.
  const seen = new Uint8Array(n)
  const stack = new Int32Array(n)
  let largest = 0
  for (let start = 0; start < n; start++) {
    if (seen[start] || data[start] < 128) continue
    let top = 0
    let size = 0
    stack[top++] = start
    seen[start] = 1
    while (top) {
      const i = stack[--top]
      size++
      const x = i % w
      const push = (j: number) => {
        if (!seen[j] && data[j] >= 128) {
          seen[j] = 1
          stack[top++] = j
        }
      }
      if (x > 0) push(i - 1)
      if (x < w - 1) push(i + 1)
      if (i >= w) push(i - w)
      if (i < n - w) push(i + w)
    }
    if (size > largest) largest = size
  }
  return largest >= 0.03 * n
}

function setStatus(next: SubjectStatus): void {
  status = next
  listeners.forEach((cb) => cb(status))
  if (next.state === 'ready' || next.state === 'unavailable' || next.state === 'error') {
    const waiters = readyWaiters
    readyWaiters = []
    const err = new Error(next.message || 'Background removal is not available.')
    waiters.forEach((w) => (next.state === 'ready' ? w.resolve() : w.reject(err)))
  }
}

function stop(state: 'unavailable' | 'error', message: string): void {
  worker?.terminate()
  // A missing file or dropped connection can clear up later: let the next preloadSubject() try again.
  if (state === 'unavailable') worker = null
  const err = new Error(message)
  pending.forEach((p) => p.reject(err))
  pending.clear()
  setStatus({ state, message })
}

function handle(msg: SubjectWorkerOut): void {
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

export function getSubjectStatus(): SubjectStatus {
  return status
}

/** Subscribe to status changes; `cb` is called right away with the current status. */
export function onSubjectStatus(cb: (s: SubjectStatus) => void): () => void {
  listeners.add(cb)
  cb(status)
  return () => {
    listeners.delete(cb)
  }
}

/** Start the worker and the model download (with progress). Safe to call many times. */
export function preloadSubject(): void {
  if (worker || status.state === 'ready') return
  if (typeof Worker === 'undefined' || typeof WebAssembly === 'undefined') {
    worker = {} as Worker // sentinel so we never retry
    setStatus({ state: 'unavailable', message: 'Background removal needs a newer browser.' })
    return
  }
  worker = new Worker(new URL('./subject.worker.ts', import.meta.url), { type: 'module' })
  worker.onmessage = (e: MessageEvent<SubjectWorkerOut>) => handle(e.data)
  worker.onerror = (e) => {
    console.warn('[subject] worker failed', e.message)
    stop('error', 'Background removal could not start in this browser.')
  }
  setStatus({ state: 'downloading' })
  const url: string = import.meta.env.VITE_SUBJECT_MODEL_URL || DEFAULT_MODEL_URL
  worker.postMessage({ type: 'init', url } satisfies SubjectWorkerIn)
}

function whenReady(): Promise<void> {
  if (status.state === 'ready') return Promise.resolve()
  if (status.state === 'unavailable' || status.state === 'error') {
    return Promise.reject(new Error(status.message || 'Background removal is not available.'))
  }
  preloadSubject()
  return new Promise((resolve, reject) => readyWaiters.push({ resolve, reject }))
}

/**
 * Find the person in a photo. Resolves with a soft mask at the photo's size (255 = subject).
 * Waits for the model if it is still downloading; rejects if it is unavailable. The ImageData is copied.
 */
export async function runSubjectMask(image: ImageData): Promise<SubjectMask> {
  await whenReady()
  const rgba = image.data.slice()
  const id = nextId++
  return new Promise<SubjectMask>((resolve, reject) => {
    pending.set(id, { resolve, reject })
    worker!.postMessage({ type: 'run', id, width: image.width, height: image.height, rgba } satisfies SubjectWorkerIn, [
      rgba.buffer,
    ])
  })
}
