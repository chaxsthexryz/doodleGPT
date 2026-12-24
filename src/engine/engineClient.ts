import { trackError } from '../utils/analytics'
import type { ModelState, WordItem } from '../types/letter'
import type { WorkerInboundMessage, WorkerOutboundMessage } from './drawEngine.worker'

const MODEL_BASE = (
  import.meta.env.VITE_MODEL_BASE_URL ||
  (import.meta.env.PROD ? 'https://models.tackii.com' : '/models')
).replace(/\/+$/, '')
const HAND_URL = `${MODEL_BASE}/hand.npz`
const SKETCH_URL = `${MODEL_BASE}/sketch.npz?v=9q5b`
const WORDS_URL = `${MODEL_BASE}/words.npz`

export type WriteJob = {
  kind: 'write'
  jobId: number
  blockId: string
  text: string
  writer: string
  temperature: number
  seed: number
  onItem: (item: WordItem) => void
  onDone: (ms: number) => void
  onError: (msg: string) => void
}

export type DrawJob = {
  kind: 'draw'
  jobId: number
  blockId: string
  prompt: string
  source: string
  guidance: number
  ink: number
  strokes?: number | null
  seed: number
  count: number
  onFrame: (k: number, seed: number, points: Float32Array) => void
  onDone: (ms: number) => void
  onError: (msg: string) => void
}

export type SynthesisJob = WriteJob | DrawJob

type StateListener = (state: EngineSnapshot) => void

export interface EngineSnapshot {
  hand: ModelState
  draw: ModelState
  activeJobId: number | null
  lastDurationMs: number | null
}

class PenEngineClient {
  private handWorker: Worker
  private drawWorker: Worker
  private nextJobId = 1
  private handQueue: WriteJob[] = []
  private drawQueue: DrawJob[] = []
  private activeHandJob: WriteJob | null = null
  private activeDrawJob: DrawJob | null = null
  private listeners = new Set<StateListener>()
  private handReadyPromise: Promise<void> | null = null
  private drawReadyPromise: Promise<void> | null = null
  private handReadyResolvers: Array<{ resolve: () => void; reject: (e: Error) => void }> = []
  private drawReadyResolvers: Array<{ resolve: () => void; reject: (e: Error) => void }> = []

  private state: EngineSnapshot = {
    hand: {
      status: 'idle',
      gotBytes: 0,
      totalBytes: 5800624,
      customName: null,
      fast: false,
      writers: [],
    },
    draw: {
      status: 'idle',
      gotBytes: 0,
      totalBytes: 36280000 + 25875536,
      customName: null,
      fast: false,
      writers: [],
    },
    activeJobId: null,
    lastDurationMs: null,
  }

  constructor() {
    this.handWorker = new Worker(new URL('./drawEngine.worker.ts', import.meta.url), { type: 'module' })
    this.handWorker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      this.handleMessage('hand', event.data)
    }
    this.handWorker.onerror = (err) => {
      const message = err.message || 'Handwriting worker failed to start'
      trackError('engine_worker', new Error(message))
      if (this.state.hand.status === 'loading') {
        this.state = { ...this.state, hand: { ...this.state.hand, status: 'error', error: message } }
        this.emit()
      }
    }

    this.drawWorker = new Worker(new URL('./drawEngine.worker.ts', import.meta.url), { type: 'module' })
    this.drawWorker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      this.handleMessage('draw', event.data)
    }
    this.drawWorker.onerror = (err) => {
      const message = err.message || 'Drawing worker failed to start'
      trackError('engine_worker', new Error(message))
      if (this.state.draw.status === 'loading') {
        this.state = { ...this.state, draw: { ...this.state.draw, status: 'error', error: message } }
        this.emit()
      }
    }
  }

  subscribe(listener: StateListener): () => void {
    this.listeners.add(listener)
    listener(this.state)
    return () => {
      this.listeners.delete(listener)
    }
  }

  getSnapshot(): EngineSnapshot {
    return this.state
  }

  private currentActiveId(): number | null {
    return this.activeHandJob?.jobId ?? this.activeDrawJob?.jobId ?? null
  }

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }

  private handleMessage(channel: 'hand' | 'draw', msg: WorkerOutboundMessage): void {
    if (msg.type === 'progress') {
      const prev = this.state[msg.target]
      // One file failed while the other is still coming in: keep the error, or Retry never shows.
      if (prev.status === 'error') return
      this.state = {
        ...this.state,
        [msg.target]: {
          ...prev,
          status: 'loading',
          gotBytes: msg.got,
          totalBytes: msg.total || prev.totalBytes,
        },
      }
      this.emit()
      return
    }

    if (msg.type === 'ready') {
      const prev = this.state[msg.target]
      this.state = {
        ...this.state,
        [msg.target]: {
          ...prev,
          status: 'ready',
          fast: msg.fast,
          writers: msg.writers ?? prev.writers,
          customName: msg.customName !== undefined ? msg.customName : prev.customName,
          error: undefined,
        },
      }
      this.emit()

      if (msg.target === 'hand') {
        const list = this.handReadyResolvers
        this.handReadyResolvers = []
        list.forEach((r) => r.resolve())
        this.pumpHandQueue()
      } else {
        const list = this.drawReadyResolvers
        this.drawReadyResolvers = []
        list.forEach((r) => r.resolve())
        this.pumpDrawQueue()
      }
      return
    }

    if (msg.type === 'error') {
      if (msg.target) {
        trackError('engine_worker', new Error(msg.message))
        const prev = this.state[msg.target]
        this.state = {
          ...this.state,
          [msg.target]: {
            ...prev,
            status: prev.writers.length > 0 && msg.target === 'hand' ? 'ready' : 'error',
            error: msg.message,
          },
        }
        this.emit()

        const err = new Error(msg.message)
        if (msg.target === 'hand') {
          this.handReadyPromise = null
          const list = this.handReadyResolvers
          this.handReadyResolvers = []
          list.forEach((r) => r.reject(err))
        } else {
          this.drawReadyPromise = null
          const list = this.drawReadyResolvers
          this.drawReadyResolvers = []
          list.forEach((r) => r.reject(err))
        }
      }

      if (channel === 'hand' && msg.jobId && this.activeHandJob?.jobId === msg.jobId) {
        const job = this.activeHandJob
        this.activeHandJob = null
        this.state = { ...this.state, activeJobId: this.currentActiveId() }
        this.emit()
        job.onError(msg.message)
        this.pumpHandQueue()
      } else if (channel === 'draw' && msg.jobId && this.activeDrawJob?.jobId === msg.jobId) {
        const job = this.activeDrawJob
        this.activeDrawJob = null
        this.state = { ...this.state, activeJobId: this.currentActiveId() }
        this.emit()
        job.onError(msg.message)
        this.pumpDrawQueue()
      }
      return
    }

    if (channel === 'hand') {
      if (!this.activeHandJob || msg.jobId !== this.activeHandJob.jobId) return
      if (msg.type === 'word') {
        this.activeHandJob.onItem({ kind: 'word', points: msg.points })
        return
      }
      if (msg.type === 'newline') {
        this.activeHandJob.onItem({ kind: 'newline' })
        return
      }
      if (msg.type === 'done') {
        const finished = this.activeHandJob
        this.activeHandJob = null
        this.state = { ...this.state, activeJobId: this.currentActiveId(), lastDurationMs: msg.ms }
        this.emit()
        finished.onDone(msg.ms)
        this.pumpHandQueue()
      }
      return
    }

    if (!this.activeDrawJob || msg.jobId !== this.activeDrawJob.jobId) return
    if (msg.type === 'sketch-frame') {
      this.activeDrawJob.onFrame(msg.k, msg.seed, msg.points)
      return
    }
    if (msg.type === 'done') {
      const finished = this.activeDrawJob
      this.activeDrawJob = null
      this.state = { ...this.state, activeJobId: this.currentActiveId(), lastDurationMs: msg.ms }
      this.emit()
      finished.onDone(msg.ms)
      this.pumpDrawQueue()
    }
  }

  ensureHandReady(): Promise<void> {
    if (this.state.hand.status === 'ready') return Promise.resolve()
    if (!this.handReadyPromise) {
      this.state = {
        ...this.state,
        hand: { ...this.state.hand, status: 'loading', error: undefined },
      }
      this.emit()
      this.handReadyPromise = new Promise<void>((resolve, reject) => {
        this.handReadyResolvers.push({ resolve, reject })
        this.handWorker.postMessage({ type: 'init-hand', url: HAND_URL } satisfies WorkerInboundMessage)
      })
    }
    return this.handReadyPromise
  }

  ensureDrawReady(): Promise<void> {
    if (this.state.draw.status === 'ready') return Promise.resolve()
    if (!this.drawReadyPromise) {
      this.state = {
        ...this.state,
        draw: { ...this.state.draw, status: 'loading', error: undefined },
      }
      this.emit()
      this.drawReadyPromise = new Promise<void>((resolve, reject) => {
        this.drawReadyResolvers.push({ resolve, reject })
        this.drawWorker.postMessage({
          type: 'init-draw',
          sketchUrl: SKETCH_URL,
          wordsUrl: WORDS_URL,
        } satisfies WorkerInboundMessage)
      })
    }
    return this.drawReadyPromise
  }

  cancelBlockJobs(blockId: string): void {
    this.handQueue = this.handQueue.filter((job) => job.blockId !== blockId)
    this.drawQueue = this.drawQueue.filter((job) => job.blockId !== blockId)

    let changed = false
    if (this.activeHandJob?.blockId === blockId) {
      this.handWorker.postMessage({ type: 'cancel', jobId: this.activeHandJob.jobId } satisfies WorkerInboundMessage)
      this.activeHandJob = null
      changed = true
    }
    if (this.activeDrawJob?.blockId === blockId) {
      this.drawWorker.postMessage({ type: 'cancel', jobId: this.activeDrawJob.jobId } satisfies WorkerInboundMessage)
      this.activeDrawJob = null
      changed = true
    }
    if (changed) {
      this.state = { ...this.state, activeJobId: this.currentActiveId() }
      this.emit()
      this.pumpHandQueue()
      this.pumpDrawQueue()
    }
  }

  enqueueWrite(params: {
    blockId: string
    text: string
    writer: string
    temperature: number
    seed: number
    onItem: (item: WordItem) => void
    onDone: (ms: number) => void
    onError: (msg: string) => void
  }): number {
    this.cancelBlockJobs(params.blockId)
    const jobId = this.nextJobId++
    this.handQueue.push({ kind: 'write', jobId, ...params })
    this.ensureHandReady()
      .then(() => this.pumpHandQueue())
      .catch((err) => {
        this.handQueue = this.handQueue.filter((j) => j.jobId !== jobId)
        params.onError(err instanceof Error ? err.message : String(err))
      })
    return jobId
  }

  enqueueDraw(params: {
    blockId: string
    prompt: string
    source: string
    guidance: number
    ink: number
    strokes?: number | null
    seed: number
    count?: number
    onFrame: (k: number, seed: number, points: Float32Array) => void
    onDone: (ms: number) => void
    onError: (msg: string) => void
  }): number {
    this.cancelBlockJobs(params.blockId)
    const jobId = this.nextJobId++
    this.drawQueue.push({ kind: 'draw', jobId, count: params.count ?? 4, ...params })
    this.ensureDrawReady()
      .then(() => this.pumpDrawQueue())
      .catch((err) => {
        this.drawQueue = this.drawQueue.filter((j) => j.jobId !== jobId)
        params.onError(err instanceof Error ? err.message : String(err))
      })
    return jobId
  }

  setPaused(paused: boolean): void {
    this.handWorker.postMessage({ type: 'pause', paused } satisfies WorkerInboundMessage)
    this.drawWorker.postMessage({ type: 'pause', paused } satisfies WorkerInboundMessage)
  }

  updateLiveTune(guidance: number, ink: number): void {
    this.drawWorker.postMessage({ type: 'tune', guidance, ink } satisfies WorkerInboundMessage)
  }

  private pumpHandQueue(): void {
    if (this.activeHandJob || !this.handQueue.length || this.state.hand.status !== 'ready') return
    const job = this.handQueue.shift()!
    this.activeHandJob = job
    this.state = { ...this.state, activeJobId: job.jobId }
    this.emit()
    this.handWorker.postMessage({
      type: 'write',
      jobId: job.jobId,
      blockId: job.blockId,
      text: job.text,
      writer: job.writer,
      temperature: job.temperature,
      seed: job.seed,
    } satisfies WorkerInboundMessage)
  }

  private pumpDrawQueue(): void {
    if (this.activeDrawJob || !this.drawQueue.length || this.state.draw.status !== 'ready') return
    const job = this.drawQueue.shift()!
    this.activeDrawJob = job
    this.state = { ...this.state, activeJobId: job.jobId }
    this.emit()
    this.drawWorker.postMessage({
      type: 'draw',
      jobId: job.jobId,
      blockId: job.blockId,
      prompt: job.prompt,
      source: job.source,
      guidance: job.guidance,
      ink: job.ink,
      strokes: job.strokes ?? null,
      seed: job.seed,
      count: job.count,
    } satisfies WorkerInboundMessage)
  }
}

export const penEngine = new PenEngineClient()
