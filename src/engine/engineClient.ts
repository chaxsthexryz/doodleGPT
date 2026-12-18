import type { ModelState, WordItem } from '../types/letter'
import type { WorkerInboundMessage, WorkerOutboundMessage } from './drawEngine.worker'

const HAND_URL = '/models/hand.npz'
const SKETCH_URL = '/models/sketch.npz?v=8q5'
const WORDS_URL = '/models/words.npz'

export type SynthesisJob =
  | {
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
  | {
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

type StateListener = (state: EngineSnapshot) => void

export interface EngineSnapshot {
  hand: ModelState
  draw: ModelState
  activeJobId: number | null
  lastDurationMs: number | null
}

class PenEngineClient {
  private worker: Worker
  private nextJobId = 1
  private queue: SynthesisJob[] = []
  private activeJob: SynthesisJob | null = null
  private listeners = new Set<StateListener>()
  private handReadyPromise: Promise<void> | null = null
  private drawReadyPromise: Promise<void> | null = null
  private handReadyResolvers: Array<{ resolve: () => void; reject: (e: Error) => void }> = []
  private drawReadyResolvers: Array<{ resolve: () => void; reject: (e: Error) => void }> = []
  private customUploadResolvers: Array<{
    target: 'hand' | 'draw'
    resolve: () => void
    reject: (e: Error) => void
  }> = []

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
      totalBytes: 49777372 + 25875536,
      customName: null,
      fast: false,
      writers: [],
    },
    activeJobId: null,
    lastDurationMs: null,
  }

  constructor() {
    this.worker = new Worker(new URL('./drawEngine.worker.ts', import.meta.url), { type: 'module' })
    this.worker.onmessage = (event: MessageEvent<WorkerOutboundMessage>) => {
      this.handleMessage(event.data)
    }
    this.worker.onerror = (err) => {
      const message = err.message || 'Web Worker failed to start'
      this.state = {
        ...this.state,
        hand:
          this.state.hand.status === 'loading'
            ? { ...this.state.hand, status: 'error', error: message }
            : this.state.hand,
        draw:
          this.state.draw.status === 'loading'
            ? { ...this.state.draw, status: 'error', error: message }
            : this.state.draw,
      }
      this.emit()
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

  private emit(): void {
    for (const listener of this.listeners) {
      listener(this.state)
    }
  }

  private handleMessage(msg: WorkerOutboundMessage): void {
    if (msg.type === 'progress') {
      const prev = this.state[msg.target]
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
      } else {
        const list = this.drawReadyResolvers
        this.drawReadyResolvers = []
        list.forEach((r) => r.resolve())
      }
      this.customUploadResolvers
        .filter((r) => r.target === msg.target)
        .forEach((r) => r.resolve())
      this.customUploadResolvers = this.customUploadResolvers.filter((r) => r.target !== msg.target)
      this.pumpQueue()
      return
    }

    if (msg.type === 'error') {
      if (msg.target) {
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
        this.customUploadResolvers
          .filter((r) => r.target === msg.target)
          .forEach((r) => r.reject(err))
        this.customUploadResolvers = this.customUploadResolvers.filter((r) => r.target !== msg.target)
      }

      if (msg.jobId && this.activeJob?.jobId === msg.jobId) {
        const job = this.activeJob
        this.activeJob = null
        this.state = { ...this.state, activeJobId: null }
        this.emit()
        job.onError(msg.message)
        this.pumpQueue()
      }
      return
    }

    if (!this.activeJob || msg.jobId !== this.activeJob.jobId) return

    if (msg.type === 'word' && this.activeJob.kind === 'write') {
      this.activeJob.onItem({ kind: 'word', points: msg.points })
      return
    }

    if (msg.type === 'newline' && this.activeJob.kind === 'write') {
      this.activeJob.onItem({ kind: 'newline' })
      return
    }

    if (msg.type === 'sketch-frame' && this.activeJob.kind === 'draw') {
      this.activeJob.onFrame(msg.k, msg.seed, msg.points)
      return
    }

    if (msg.type === 'done') {
      const finished = this.activeJob
      this.activeJob = null
      this.state = {
        ...this.state,
        activeJobId: null,
        lastDurationMs: msg.ms,
      }
      this.emit()
      finished.onDone(msg.ms)
      this.pumpQueue()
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
        this.worker.postMessage({ type: 'init-hand', url: HAND_URL } satisfies WorkerInboundMessage)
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
        this.worker.postMessage({
          type: 'init-draw',
          sketchUrl: SKETCH_URL,
          wordsUrl: WORDS_URL,
        } satisfies WorkerInboundMessage)
      })
    }
    return this.drawReadyPromise
  }

  async loadCustomModel(target: 'hand' | 'sketch', file: File): Promise<void> {
    if (target === 'sketch') {
      await this.ensureDrawReady()
    }
    const buffer = await file.arrayBuffer()
    return new Promise<void>((resolve, reject) => {
      const mappedTarget: 'hand' | 'draw' = target === 'hand' ? 'hand' : 'draw'
      this.customUploadResolvers.push({ target: mappedTarget, resolve, reject })
      this.worker.postMessage(
        {
          type: 'load-custom',
          target,
          name: file.name,
          buffer,
        } satisfies WorkerInboundMessage,
        [buffer]
      )
    })
  }

  cancelBlockJobs(blockId: string): void {
    this.queue = this.queue.filter((job) => job.blockId !== blockId)
    if (this.activeJob?.blockId === blockId) {
      const id = this.activeJob.jobId
      this.worker.postMessage({ type: 'cancel', jobId: id } satisfies WorkerInboundMessage)
      this.activeJob = null
      this.state = { ...this.state, activeJobId: null }
      this.emit()
      this.pumpQueue()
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
    this.queue.push({ kind: 'write', jobId, ...params })
    this.ensureHandReady()
      .then(() => this.pumpQueue())
      .catch((err) => {
        this.queue = this.queue.filter((j) => j.jobId !== jobId)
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
    this.queue.push({ kind: 'draw', jobId, count: params.count ?? 4, ...params })
    this.ensureDrawReady()
      .then(() => this.pumpQueue())
      .catch((err) => {
        this.queue = this.queue.filter((j) => j.jobId !== jobId)
        params.onError(err instanceof Error ? err.message : String(err))
      })
    return jobId
  }

  setPaused(paused: boolean): void {
    this.worker.postMessage({ type: 'pause', paused } satisfies WorkerInboundMessage)
  }

  updateLiveTune(guidance: number, ink: number): void {
    this.worker.postMessage({ type: 'tune', guidance, ink } satisfies WorkerInboundMessage)
  }

  private pumpQueue(): void {
    if (this.activeJob || !this.queue.length) return
    const nextIndex = this.queue.findIndex((job) =>
      job.kind === 'write' ? this.state.hand.status === 'ready' : this.state.draw.status === 'ready'
    )
    if (nextIndex < 0) return

    const [job] = this.queue.splice(nextIndex, 1)
    this.activeJob = job
    this.state = { ...this.state, activeJobId: job.jobId }
    this.emit()

    if (job.kind === 'write') {
      this.worker.postMessage({
        type: 'write',
        jobId: job.jobId,
        blockId: job.blockId,
        text: job.text,
        writer: job.writer,
        temperature: job.temperature,
        seed: job.seed,
      } satisfies WorkerInboundMessage)
    } else {
      this.worker.postMessage({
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
}

export const penEngine = new PenEngineClient()
