/// <reference lib="webworker" />
import { Pen, Words, mulberry, spans, tick, type PenTune } from './drawEngine'
import { parseScenePrompt, composePointClouds } from '../utils/sceneComposer'

const CACHE_NAME = 'drawgpt-models-v9'
caches.delete('drawgpt-models-v1').catch(() => {})
caches.delete('drawgpt-models-v2').catch(() => {})
caches.delete('drawgpt-models-v3').catch(() => {})
caches.delete('drawgpt-models-v4').catch(() => {})
caches.delete('drawgpt-models-v5').catch(() => {})
caches.delete('drawgpt-models-v6').catch(() => {})
caches.delete('drawgpt-models-v7').catch(() => {})
caches.delete('drawgpt-models-v8').catch(() => {})

export type WorkerInboundMessage =
  | { type: 'init-hand'; url: string }
  | { type: 'init-draw'; sketchUrl: string; wordsUrl: string }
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
const promptCache = new Map<string, { pooled: Float32Array; tokens: Float32Array[] }>()

let handLoadPromise: Promise<Pen> | null = null
let drawLoadPromise: Promise<{ sketch: Pen; words: Words }> | null = null

const cancelledJobs = new Set<number>()
let paused = false
let wakeResolvers: Array<() => void> = []
const liveTune: PenTune = { guidance: 2, ink: null }
const AUTO_RETRY_STROKES = 12
const PLURAL_SAFE_S = new Set(['cactus', 'bus', 'dress', 'compass', 'hourglass', 'octopus', 'walrus', 'hibiscus'])
const VOWEL_CONSONANT_START = /^(uni|use|eu)/i

type WriteCacheItem = { kind: 'word'; points: Float32Array } | { kind: 'newline' }
const WRITE_CACHE_LIMIT = 200
const writeCache = new Map<string, WriteCacheItem[]>()

interface SketchMetrics {
  strokeCount: number
  shortFrac: number
  repeatedRatio: number
  maxSpan: number
  aspectRatio: number
  totalArcNorm: number
  largestClusterFrac: number
  islandCount: number
  fragmented: boolean
  score: number
}

function analyzeSketch(
  points: Float32Array,
  targetStrokes: number | null,
  aborted: boolean,
  hitMaxTokens: boolean,
  allowMultiIsland = false
): SketchMetrics {
  const strokeSpans = spans(points)
  const strokeCount = strokeSpans.length
  if (strokeCount === 0) {
    return {
      strokeCount: 0,
      shortFrac: 1,
      repeatedRatio: 0,
      maxSpan: 0,
      aspectRatio: 0,
      totalArcNorm: 0,
      largestClusterFrac: 0,
      islandCount: 0,
      fragmented: true,
      score: aborted || hitMaxTokens ? -3.0 : -2.5,
    }
  }

  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  const sBoxes: Array<[number, number, number, number]> = []
  const sArcs: number[] = []
  for (const [a, b] of strokeSpans) {
    let sx0 = Infinity
    let sy0 = Infinity
    let sx1 = -Infinity
    let sy1 = -Infinity
    let arc = 0
    for (let i = a; i < b; i++) {
      const x = points[3 * i]
      const y = points[3 * i + 1]
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
      if (x < sx0) sx0 = x
      if (y < sy0) sy0 = y
      if (x > sx1) sx1 = x
      if (y > sy1) sy1 = y
      if (i > a) {
        arc += Math.hypot(x - points[3 * (i - 1)], y - points[3 * (i - 1) + 1])
      }
    }
    sBoxes.push([sx0, sy0, sx1, sy1])
    sArcs.push(arc)
  }

  const dx = maxX - minX
  const dy = maxY - minY
  const maxSpan = Math.max(dx, dy, 1e-5)
  const aspectRatio = Math.min(dx, dy) / maxSpan

  let shortCount = 0
  let repeatedCount = 0
  let totalArc = 0
  const seenKeys = new Set<string>()
  for (let idx = 0; idx < strokeCount; idx++) {
    const [a, b] = strokeSpans[idx]
    const arc = sArcs[idx]
    totalArc += arc
    if (arc / maxSpan < 0.05) shortCount++
    const k0 = `${((points[3 * a] - minX) / maxSpan).toFixed(1)},${((points[3 * a + 1] - minY) / maxSpan).toFixed(1)}`
    const k1 = `${((points[3 * (b - 1)] - minX) / maxSpan).toFixed(1)},${((points[3 * (b - 1) + 1] - minY) / maxSpan).toFixed(1)}`
    const key = k0 <= k1 ? `${k0}|${k1}` : `${k1}|${k0}`
    if (seenKeys.has(key)) repeatedCount++
    else seenKeys.add(key)
  }

  const pad = 0.07 * maxSpan
  const visited = new Uint8Array(strokeCount)
  let islandCount = 0
  let maxClusterArc = 0
  for (let i = 0; i < strokeCount; i++) {
    if (visited[i]) continue
    islandCount++
    visited[i] = 1
    let clusterArc = 0
    const queue = [i]
    while (queue.length > 0) {
      const u = queue.pop()!
      clusterArc += sArcs[u]
      const [ax0, ay0, ax1, ay1] = sBoxes[u]
      for (let v = 0; v < strokeCount; v++) {
        if (visited[v]) continue
        const [bx0, by0, bx1, by1] = sBoxes[v]
        if (ax0 - pad <= bx1 && ax1 + pad >= bx0 && ay0 - pad <= by1 && ay1 + pad >= by0) {
          visited[v] = 1
          queue.push(v)
        }
      }
    }
    if (clusterArc > maxClusterArc) maxClusterArc = clusterArc
  }

  const totalArcNorm = totalArc / maxSpan
  const largestClusterFrac = totalArc > 1e-6 ? maxClusterArc / totalArc : 1
  const fragmented = !allowMultiIsland && islandCount >= 2 && largestClusterFrac < 0.55 && totalArcNorm < 3.6
  const shortFrac = shortCount / strokeCount
  const repeatedRatio = repeatedCount / strokeCount

  let score = 1.0
  if (aborted || hitMaxTokens) score -= 3.0
  if (strokeCount < 2 || maxSpan < 0.08) score -= 2.5

  const target = targetStrokes ?? 16
  const cap = targetStrokes != null ? Math.max(28, Math.round(targetStrokes * 1.85)) : 35
  if (strokeCount >= 2) {
    score += 0.22 * Math.max(0, 1 - Math.abs(target - strokeCount) / Math.max(target, 8))
  }
  if (strokeCount > cap) score -= 0.04 * (strokeCount - cap)
  if (shortFrac > 0.25) score -= 1.2 * (shortFrac - 0.25)
  if (aspectRatio < 0.16) score -= 0.8
  if (repeatedRatio > 0.20) score -= 1.2

  if (allowMultiIsland) {
    score += 0.25
  } else {
    score += 0.30 * largestClusterFrac
    if (strokeCount >= 2 && largestClusterFrac < 0.62) {
      score -= (0.9 * (0.62 - largestClusterFrac)) / 0.62
    }
    if (fragmented) score -= 0.85
  }
  if (totalArcNorm >= 2.2 && totalArcNorm <= 10.5) score += 0.18

  return {
    strokeCount,
    shortFrac,
    repeatedRatio,
    maxSpan,
    aspectRatio,
    totalArcNorm,
    largestClusterFrac,
    islandCount,
    fragmented,
    score,
  }
}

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
    if (cache) {
      cache.put(absoluteUrl, new Response(buf.slice())).catch(() => {})
      navigator.storage?.persist?.().catch(() => {})
    }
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
    navigator.storage?.persist?.().catch(() => {})
  }
  return bytes
}

function attachEncoder(pen: Pen, words: Words): void {
  promptCache.clear()
  const getEncoded = (text: string) => {
    const cached = promptCache.get(text)
    if (cached) return cached
    const encoded = words.encodeWithTokens(text, pen.max_word_tokens || 16)
    promptCache.set(text, encoded)
    return encoded
  }
  pen.encoder = (text: string) => getEncoded(text).pooled
  pen.tokenEncoder = (text: string) => getEncoded(text).tokens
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
        sketch: { got: 0, total: 34575120 },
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

    if (msg.type === 'write' || msg.type === 'draw') {
      // Cancels queued behind this job drop it before it costs anything.
      await tick()
      if (cancelledJobs.delete(msg.jobId)) return
    }

    if (msg.type === 'write') {
      if (!handPen) throw new Error('Handwriting model is not loaded yet')
      const t0 = performance.now()
      const cacheKey = `${msg.writer}|${msg.temperature.toFixed(2)}|${msg.seed}|${msg.text}`
      const cached = writeCache.get(cacheKey)
      if (cached) {
        writeCache.delete(cacheKey)
        writeCache.set(cacheKey, cached)
        for (const item of cached) {
          if (cancelledJobs.has(msg.jobId)) {
            cancelledJobs.delete(msg.jobId)
            return
          }
          if (item.kind === 'newline') {
            self.postMessage({ type: 'newline', jobId: msg.jobId, blockId: msg.blockId } satisfies WorkerOutboundMessage)
          } else {
            const copy = new Float32Array(item.points)
            self.postMessage(
              { type: 'word', jobId: msg.jobId, blockId: msg.blockId, points: copy } satisfies WorkerOutboundMessage,
              [copy.buffer]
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

      const collected: WriteCacheItem[] = []
      const stopped = () => cancelledJobs.has(msg.jobId)
      for await (const item of handPen.writeLines(msg.text, msg.writer, msg.temperature, msg.seed, 3, stopped)) {
        await waitIfPaused()
        if (cancelledJobs.has(msg.jobId)) {
          cancelledJobs.delete(msg.jobId)
          return
        }
        if (item.kind === 'newline') {
          collected.push({ kind: 'newline' })
          self.postMessage({
            type: 'newline',
            jobId: msg.jobId,
            blockId: msg.blockId,
          } satisfies WorkerOutboundMessage)
        } else {
          collected.push({ kind: 'word', points: new Float32Array(item.points) })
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
      // A stopped job is half written: never cache it.
      if (cancelledJobs.delete(msg.jobId)) return
      if (writeCache.size >= WRITE_CACHE_LIMIT) {
        const oldest = writeCache.keys().next().value
        if (oldest !== undefined) writeCache.delete(oldest)
      }
      writeCache.set(cacheKey, collected)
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
      const scene = count >= 2 ? parseScenePrompt(normalizedPrompt) : null

      let mixProfiles: Array<{ source: string; strokes: number | null }> = []
      if (count === 2) {
        if (msg.source === 'icons') {
          mixProfiles = [
            { source: 'icons', strokes: msg.strokes ?? 12 },
            { source: 'tuberlin', strokes: 16 },
          ]
        } else if (msg.source === 'tuberlin') {
          mixProfiles = [
            { source: 'tuberlin', strokes: msg.strokes ?? 16 },
            { source: 'icons', strokes: 12 },
          ]
        } else if (msg.source === 'seva') {
          mixProfiles = [
            { source: 'seva', strokes: msg.strokes ?? 8 },
            { source: 'icons', strokes: 10 },
          ]
        } else {
          mixProfiles = [
            { source: '', strokes: msg.strokes ?? 12 },
            { source: 'icons', strokes: 12 },
          ]
        }
      } else if (count === 4) {
        mixProfiles = [
          { source: msg.source || 'icons', strokes: msg.strokes ?? 12 },
          { source: 'tuberlin', strokes: 16 },
          { source: '', strokes: 12 },
          { source: 'icons', strokes: 16 },
        ]
      }

      const activeSketchPen = sketchPen
      const drawSingleClean = async (
        targetPrompt: string,
        source: string,
        targetStrokes: number | null,
        slotSeed: number,
        maxAttempts: number,
        streamK: number | null
      ): Promise<{ cancelled: boolean; seed: number; points: Float32Array; metrics: SketchMetrics }> => {
        let bestSeed = slotSeed
        let bestPts: Float32Array = new Float32Array(0)
        let bestMetrics = analyzeSketch(bestPts, targetStrokes, false, false)

        for (let attempt = 0; attempt < maxAttempts; attempt++) {
          const seedK = slotSeed + attempt * 1000
          const rng = mulberry(seedK)
          const attemptStrokes =
            attempt === 1
              ? Math.min(targetStrokes ?? AUTO_RETRY_STROKES, 14)
              : targetStrokes
          liveTune.strokes = attemptStrokes
          const abortStrokeCap =
            attemptStrokes != null
              ? Math.max(24, Math.round(attemptStrokes * 1.85))
              : source === 'differsketching' || source === 'photosketch'
                ? 42
                : 36

          let frameCount = 0
          let lastPoints: Float32Array | null = null
          let aborted = false

          for await (const points of activeSketchPen.draw(
            targetPrompt,
            source,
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
              return { cancelled: true, seed: seedK, points: new Float32Array(0), metrics: bestMetrics }
            }
            frameCount++
            lastPoints = new Float32Array(points)
            if (streamK != null) {
              self.postMessage(
                {
                  type: 'sketch-frame',
                  jobId: msg.jobId,
                  blockId: msg.blockId,
                  k: streamK,
                  seed: seedK,
                  points,
                } satisfies WorkerOutboundMessage,
                [points.buffer]
              )
            }
            if (frameCount >= 4 && frameCount % 3 === 0) {
              const liveMetrics = analyzeSketch(lastPoints, attemptStrokes, false, false)
              if (
                liveMetrics.strokeCount > abortStrokeCap ||
                (liveMetrics.strokeCount >= 14 && liveMetrics.shortFrac > 0.58) ||
                (liveMetrics.strokeCount >= 10 && liveMetrics.repeatedRatio >= 0.45)
              ) {
                aborted = true
                break
              }
            }
          }

          const approxTokens = frameCount * 8
          const hitMax = approxTokens >= maxSeq
          const pts = lastPoints ?? new Float32Array(0)
          const metrics = analyzeSketch(pts, attemptStrokes, aborted, hitMax)
          if (attempt === 0 || metrics.score > bestMetrics.score) {
            bestSeed = seedK
            bestPts = pts
            bestMetrics = metrics
          }
          const isBad =
            aborted ||
            !lastPoints ||
            lastPoints.length < 9 ||
            hitMax ||
            metrics.strokeCount < 2 ||
            metrics.fragmented
          if (!isBad || attempt + 1 >= maxAttempts) break
        }

        return { cancelled: false, seed: bestSeed, points: bestPts, metrics: bestMetrics }
      }

      const results: Array<{ origK: number; seed: number; points: Float32Array; score: number }> = []
      let swappedByRescue = false

      for (let k = 0; k < count; k++) {
        if (scene && k === 1) {
          const subjRes = await drawSingleClean(scene.subject, 'icons', 10, baseSeed + 101, 2, null)
          if (subjRes.cancelled) return
          const propRes = await drawSingleClean(scene.prop, 'icons', 10, baseSeed + 202, 2, null)
          if (propRes.cancelled) return
          const composedPts = composePointClouds(subjRes.points, propRes.points, scene.relation)
          const composedMetrics = analyzeSketch(composedPts, 18, false, false, true)
          const streamCopy = new Float32Array(composedPts)
          self.postMessage(
            {
              type: 'sketch-frame',
              jobId: msg.jobId,
              blockId: msg.blockId,
              k,
              seed: baseSeed + 101,
              points: streamCopy,
            } satisfies WorkerOutboundMessage,
            [streamCopy.buffer]
          )
          results.push({
            origK: k,
            seed: baseSeed + 101,
            points: composedPts,
            score: composedMetrics.score,
          })
          continue
        }

        const slot = mixProfiles[k] ?? { source: msg.source || '', strokes: msg.strokes ?? null }
        const res = await drawSingleClean(normalizedPrompt, slot.source, slot.strokes, baseSeed + k, 2, k)
        if (res.cancelled) return
        results.push({ origK: k, seed: res.seed, points: res.points, score: res.metrics.score })
      }

      if (count > 1 && results.length === count) {
        const bestScore = Math.max(...results.map((r) => r.score))
        if (bestScore < 0.45) {
          const rescueSeed = baseSeed + 4000
          const rescueRes = await drawSingleClean(normalizedPrompt, 'icons', 12, rescueSeed, 1, null)
          if (rescueRes.cancelled) return
          let worstIdx = 0
          for (let i = 1; i < results.length; i++) {
            if (results[i].score < results[worstIdx].score) worstIdx = i
          }
          if (rescueRes.metrics.score > results[worstIdx].score) {
            results[worstIdx] = {
              origK: worstIdx,
              seed: rescueSeed,
              points: rescueRes.points,
              score: rescueRes.metrics.score,
            }
            swappedByRescue = true
          }
        }

        const sorted = [...results].sort((a, b) => b.score - a.score)
        const orderChanged = sorted.some((item, idx) => item.origK !== idx)
        if (orderChanged || swappedByRescue) {
          for (let idx = 0; idx < sorted.length; idx++) {
            if (cancelledJobs.has(msg.jobId)) {
              cancelledJobs.delete(msg.jobId)
              return
            }
            const cloned = new Float32Array(sorted[idx].points)
            self.postMessage(
              {
                type: 'sketch-frame',
                jobId: msg.jobId,
                blockId: msg.blockId,
                k: idx,
                seed: sorted[idx].seed,
                points: cloned,
              } satisfies WorkerOutboundMessage,
              [cloned.buffer]
            )
          }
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
    const target = msg.type === 'init-hand' ? 'hand' : msg.type === 'init-draw' ? 'draw' : undefined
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
