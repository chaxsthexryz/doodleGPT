/// <reference lib="webworker" />
import { Pen, Words, mulberry, type PenTune } from './drawEngine'

const CACHE_NAME = 'drawgpt-models-v5'
caches.delete('drawgpt-models-v1').catch(() => {})
caches.delete('drawgpt-models-v2').catch(() => {})
caches.delete('drawgpt-models-v3').catch(() => {})
caches.delete('drawgpt-models-v4').catch(() => {})

export type WorkerInboundMessage =
  | { type: 'init-hand'; url: string }
  | { type: 'init-draw'; sketchUrl: string; wordsUrl: string }
  | { type: 'load-custom'; target: 'hand' | 'sketch' | 'words'; name: string; buffer: ArrayBuffer }
  | {
      type: 'write'
      jobId: number
      blockId: string
      text: string
      writer: string
      temperature: number
      seed: number
    }
  | {
      type: 'draw'
      jobId: number
      blockId: string
      prompt: string
      source: string
      guidance: number
      ink: number
      strokes?: number | null
      seed: number
      count: number
    }
  | { type: 'cancel'; jobId: number }
  | { type: 'tune'; guidance: number; ink: number }
  | { type: 'pause'; paused: boolean }

export type WorkerOutboundMessage =
  | { type: 'progress'; target: 'hand' | 'draw'; got: number; total: number }
  | { type: 'ready'; target: 'hand' | 'draw'; writers?: string[]; fast: boolean; customName?: string | null }
  | { type: 'word'; jobId: number; blockId: string; points: Float32Array }
  | { type: 'newline'; jobId: number; blockId: string }
  | { type: 'sketch-frame'; jobId: number; blockId: string; k: number; seed: number; points: Float32Array }
  | { type: 'done'; jobId: number; blockId: string; ms: number }
  | { type: 'error'; target?: 'hand' | 'draw'; jobId?: number; blockId?: string; message: string }

let handPen: Pen | null = null
let sketchPen: Pen | null = null
let wordsEncoder: Words | null = null
const promptCache = new Map<string, Float32Array>()

let handLoadPromise: Promise<Pen> | null = null
let drawLoadPromise: Promise<{ sketch: Pen; words: Words }> | null = null

const cancelledJobs = new Set<number>()
let paused = false
let wakeResolvers: Array<() => void> = []
const liveTune: PenTune = { guidance: 2, ink: null }
const AUTO_RETRY_STROKES = 12
const PLURAL_SAFE_S = new Set(['cactus', 'bus', 'dress', 'compass', 'hourglass', 'octopus', 'walrus', 'hibiscus'])
const VOWEL_CONSONANT_START = /^(uni|use|eu)/i

function normalizeDrawPrompt(raw: string): string {
  const s = raw.trim().toLowerCase()
  if (!s) return s
  const words = s.split(/\s+/)
  if (words.length <= 2 && /^[a-z ]+$/.test(s)) {
    const first = words[0]
    if (!['a', 'an', 'the', 'my', 'two', 'three', 'some'].includes(first)) {
      const last = words[words.length - 1]
      if (!last.endsWith('s') || PLURAL_SAFE_S.has(last)) {
        const art = /^[aeiou]/.test(s) && !VOWEL_CONSONANT_START.test(s) ? 'an' : 'a'
        return `${art} ${s}`
      }
    }
  }
  return s
}

async function waitIfPaused(): Promise<void> {
  if (!paused) return
  await new Promise<void>((resolve) => {
    wakeResolvers.push(resolve)
  })
}

async function fetchCachedBytes(
  url: string,
  onProgress: (got: number, total: number) => void
): Promise<Uint8Array> {
  const absoluteUrl = new URL(url, self.location.href).href
  const cache = await caches.open(CACHE_NAME).catch(() => null)
  const hit = cache ? await cache.match(absoluteUrl) : null
  if (hit) {
    const buf = new Uint8Array(await hit.arrayBuffer())
    onProgress(buf.byteLength, buf.byteLength)
    return buf
  }

  const res = await fetch(absoluteUrl)
  if (!res.ok) {
    throw new Error(`Could not download ${url} (${res.status})`)
  }
  const total = Number(res.headers.get('content-length')) || 0
  if (!res.body) {
    const buf = new Uint8Array(await res.arrayBuffer())
    onProgress(buf.byteLength, buf.byteLength)
    if (cache) cache.put(absoluteUrl, new Response(buf.slice())).catch(() => {})
    return buf
  }

  const reader = res.body.getReader()
  const chunks: Uint8Array[] = []
  let got = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    if (value) {
      chunks.push(value)
      got += value.length
      onProgress(got, total)
    }
  }
  const bytes = new Uint8Array(got)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.length
  }
  if (cache) {
    cache.put(absoluteUrl, new Response(bytes.slice())).catch(() => {})
  }
  return bytes
}

function attachEncoder(pen: Pen, words: Words): void {
  promptCache.clear()
  pen.encoder = (text: string) => {
    const cached = promptCache.get(text)
    if (cached) return cached
    const vec = words.encode(text)
    promptCache.set(text, vec)
    return vec
  }
}

async function ensureHand(url: string): Promise<Pen> {
  if (handPen) return handPen
  if (!handLoadPromise) {
    handLoadPromise = (async () => {
      const bytes = await fetchCachedBytes(url, (got, total) => {
        self.postMessage({ type: 'progress', target: 'hand', got, total } satisfies WorkerOutboundMessage)
      })
      const pen = await Pen.create(bytes)
      handPen = pen
      return pen
    })().catch((err) => {
      handLoadPromise = null
      throw err
    })
  }
  return handLoadPromise
}

async function ensureDraw(sketchUrl: string, wordsUrl: string): Promise<{ sketch: Pen; words: Words }> {
  if (sketchPen && wordsEncoder) return { sketch: sketchPen, words: wordsEncoder }
  if (!drawLoadPromise) {
    drawLoadPromise = (async () => {
      const progress = {
        sketch: { got: 0, total: 49845522 },
        words: { got: 0, total: 25875536 },
      }
      const report = () => {
        self.postMessage({
          type: 'progress',
          target: 'draw',
          got: progress.sketch.got + progress.words.got,
          total: progress.sketch.total + progress.words.total,
        } satisfies WorkerOutboundMessage)
      }

      const [sketchBytes, wordsBytes] = await Promise.all([
        fetchCachedBytes(sketchUrl, (got, total) => {
          progress.sketch.got = got
          if (total > 0) progress.sketch.total = total
          report()
        }),
        fetchCachedBytes(wordsUrl, (got, total) => {
          progress.words.got = got
          if (total > 0) progress.words.total = total
          report()
        }),
      ])

      const [sketch, words] = await Promise.all([Pen.create(sketchBytes), Words.create(wordsBytes)])
      attachEncoder(sketch, words)
      sketchPen = sketch
      wordsEncoder = words
      return { sketch, words }
    })().catch((err) => {
      drawLoadPromise = null
      throw err
    })
  }
  return drawLoadPromise
}

self.onmessage = async (event: MessageEvent<WorkerInboundMessage>) => {
  const msg = event.data
  try {
    if (msg.type === 'pause') {
      paused = msg.paused
      if (!paused) {
        const list = wakeResolvers
        wakeResolvers = []
        for (const r of list) r()
      }
      return
    }

    if (msg.type === 'cancel') {
      cancelledJobs.add(msg.jobId)
      return
    }

    if (msg.type === 'tune') {
      liveTune.guidance = msg.guidance
      liveTune.ink = msg.ink || null
      return
    }

    if (msg.type === 'init-hand') {
      const pen = await ensureHand(msg.url)
      const orderedWriters = [
        ...(pen.writers.includes('sam') ? ['sam'] : []),
        ...pen.writers.filter((w) => w && w !== 'sam'),
      ]
      self.postMessage({
        type: 'ready',
        target: 'hand',
        writers: orderedWriters,
        fast: pen.backend.fast,
        customName: null,
      } satisfies WorkerOutboundMessage)
      return
    }

    if (msg.type === 'init-draw') {
      const { sketch } = await ensureDraw(msg.sketchUrl, msg.wordsUrl)
      self.postMessage({
        type: 'ready',
        target: 'draw',
        writers: sketch.writers,
        fast: sketch.backend.fast,
        customName: null,
      } satisfies WorkerOutboundMessage)
      return
    }

    if (msg.type === 'load-custom') {
      if (msg.target === 'hand') {
        const pen = await Pen.create(msg.buffer)
        if (pen.vector) {
          throw new Error('Selected file is a drawing model, not a handwriting model')
        }
        handPen = pen
        handLoadPromise = Promise.resolve(pen)
        const orderedWriters = [
          ...(pen.writers.includes('sam') ? ['sam'] : []),
          ...pen.writers.filter((w) => w && w !== 'sam'),
        ]
        self.postMessage({
          type: 'ready',
          target: 'hand',
          writers: orderedWriters,
          fast: pen.backend.fast,
          customName: msg.name,
        } satisfies WorkerOutboundMessage)
      } else if (msg.target === 'sketch') {
        const pen = await Pen.create(msg.buffer)
        if (!pen.vector) {
          throw new Error('Selected file is a handwriting model, not a drawing model')
        }
        if (wordsEncoder) attachEncoder(pen, wordsEncoder)
        sketchPen = pen
        if (wordsEncoder) drawLoadPromise = Promise.resolve({ sketch: pen, words: wordsEncoder })
        self.postMessage({
          type: 'ready',
          target: 'draw',
          writers: pen.writers,
          fast: pen.backend.fast,
          customName: msg.name,
        } satisfies WorkerOutboundMessage)
      } else if (msg.target === 'words') {
        const words = await Words.create(msg.buffer)
        wordsEncoder = words
        if (sketchPen) {
          attachEncoder(sketchPen, words)
          drawLoadPromise = Promise.resolve({ sketch: sketchPen, words })
        }
        self.postMessage({
          type: 'ready',
          target: 'draw',
          fast: sketchPen?.backend.fast ?? words.backend.fast,
          customName: msg.name,
        } satisfies WorkerOutboundMessage)
      }
      return
    }

    if (msg.type === 'write') {
      if (!handPen) throw new Error('Handwriting model is not loaded yet')
      const t0 = performance.now()
      for await (const item of handPen.writeLines(msg.text, msg.writer, msg.temperature, msg.seed)) {
        await waitIfPaused()
        if (cancelledJobs.has(msg.jobId)) {
          cancelledJobs.delete(msg.jobId)
          return
        }
        if (item.kind === 'newline') {
          self.postMessage({
            type: 'newline',
            jobId: msg.jobId,
            blockId: msg.blockId,
          } satisfies WorkerOutboundMessage)
        } else {
          self.postMessage(
            {
              type: 'word',
              jobId: msg.jobId,
              blockId: msg.blockId,
              points: item.points,
            } satisfies WorkerOutboundMessage,
            [item.points.buffer]
          )
        }
      }
      self.postMessage({
        type: 'done',
        jobId: msg.jobId,
        blockId: msg.blockId,
        ms: performance.now() - t0,
      } satisfies WorkerOutboundMessage)
      return
    }

    if (msg.type === 'draw') {
      if (!sketchPen || !wordsEncoder) throw new Error('Drawing model is not loaded yet')
      const t0 = performance.now()
      liveTune.guidance = msg.guidance
      liveTune.ink = msg.ink || null
      liveTune.strokes = msg.strokes ?? null
      const count = Math.max(1, msg.count || 1)
      const baseSeed = msg.seed || 0
      const maxSeq = Math.min(sketchPen.max_seq_length, sketchPen.block_size) - 2

      const normalizedPrompt = normalizeDrawPrompt(msg.prompt)
      const useSmartMix = count === 4 && msg.strokes === 12 && (msg.source === 'icons' || msg.source === '')
      const mixProfiles: Array<{ source: string; strokes: number | null }> = useSmartMix
        ? [
            { source: msg.source || '', strokes: 12 },
            { source: '', strokes: 12 },
            { source: msg.source || '', strokes: 22 },
            { source: 'tuberlin', strokes: 16 },
          ]
        : []

      for (let k = 0; k < count; k++) {
        const slot = mixProfiles[k] ?? { source: msg.source || '', strokes: msg.strokes ?? null }
        // Smart auto-retry once if a candidate hits runaway truncation or produces an empty sketch
        for (let attempt = 0; attempt < 2; attempt++) {
          const seedK = baseSeed + k + attempt * 1000
          const rng = mulberry(seedK)
          liveTune.strokes =
            attempt === 1
              ? Math.min(slot.strokes ?? AUTO_RETRY_STROKES, 16)
              : slot.strokes
          let frameCount = 0
          let lastPoints: Float32Array | null = null

          for await (const points of sketchPen.draw(
            normalizedPrompt,
            slot.source,
            0.6,
            null,
            rng,
            null,
            null,
            null,
            liveTune,
            8
          )) {
            await waitIfPaused()
            if (cancelledJobs.has(msg.jobId)) {
              cancelledJobs.delete(msg.jobId)
              return
            }
            frameCount++
            lastPoints = new Float32Array(points)
            self.postMessage(
              {
                type: 'sketch-frame',
                jobId: msg.jobId,
                blockId: msg.blockId,
                k,
                seed: seedK,
                points,
              } satisfies WorkerOutboundMessage,
              [points.buffer]
            )
          }

          const approxTokens = frameCount * 8
          const isBad = !lastPoints || lastPoints.length < 9 || approxTokens >= maxSeq
          if (!isBad || attempt === 1) break
        }
      }
      self.postMessage({
        type: 'done',
        jobId: msg.jobId,
        blockId: msg.blockId,
        ms: performance.now() - t0,
      } satisfies WorkerOutboundMessage)
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const target =
      msg.type === 'init-hand'
        ? 'hand'
        : msg.type === 'init-draw'
          ? 'draw'
          : msg.type === 'load-custom'
            ? msg.target === 'hand'
              ? 'hand'
              : 'draw'
            : undefined
    const jobId = 'jobId' in msg ? msg.jobId : undefined
    const blockId = 'blockId' in msg ? msg.blockId : undefined
    self.postMessage({
      type: 'error',
      target,
      jobId,
      blockId,
      message,
    } satisfies WorkerOutboundMessage)
  }
}
