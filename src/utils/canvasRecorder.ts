import { trackError } from './analytics'
import { joinMp4, writeMp4, type Mp4Picture } from './mp4Length'

function pickVideoMime(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c
    }
  }
  return { mimeType: '', ext: 'webm' }
}

const FPS = 30
const FRAME_MS = 1000 / FPS
const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms))
/** A hidden tab hardly runs, so the clip waits for the visitor to come back. */
const untilSeen = async (signal?: AbortSignal) => {
  while (document.hidden && !signal?.aborted) await wait(200)
}

export interface CanvasRecording {
  /** Puts the canvas in the clip as it is now. Resolves when the next picture may be drawn, with the seconds the clip moved on. */
  next(): Promise<number>
  /** The finished clip. Throws when its ending is missing. */
  stop(): Promise<{ blob: Blob; ext: string }>
  /** Lets go of the recorder; without `stop` nothing is kept. */
  close(): void
}

/**
 * Records a canvas at 30 pictures a second, as MP4 where the browser can and WebM elsewhere.
 * `draw` paints the first picture of the clip.
 */
export async function startRecording(canvas: HTMLCanvasElement, bitrate: number, draw: () => void, signal?: AbortSignal): Promise<CanvasRecording> {
  draw()
  const encoded = await encodeCanvas(canvas, bitrate, signal)
  if (signal?.aborted) encoded?.close()
  signal?.throwIfAborted()
  if (encoded) return encoded
  await warmUpRecorder(canvas, bitrate, draw, signal)
  draw()
  return recordCanvas(canvas, bitrate, signal)
}

/** Encodes every picture itself and waits for the encoder, so a slow device takes longer but loses nothing. Null where H.264 is missing. */
async function encodeCanvas(canvas: HTMLCanvasElement, bitrate: number, signal?: AbortSignal): Promise<CanvasRecording | null> {
  if (typeof VideoEncoder === 'undefined') return null
  const { width, height } = canvas
  const pictures: Mp4Picture[] = []
  let avcC: Uint8Array | null = null
  let failure: unknown = null
  let count = 0
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      const data = new Uint8Array(chunk.byteLength)
      chunk.copyTo(data)
      pictures.push({ data, at: Math.round((chunk.timestamp * FPS) / 1e6), key: chunk.type === 'key' })
      const about = meta?.decoderConfig?.description
      if (about) avcC ??= ArrayBuffer.isView(about) ? new Uint8Array(about.buffer, about.byteOffset, about.byteLength) : new Uint8Array(about)
    },
    error: (error) => (failure = error),
  })
  const recording: CanvasRecording = {
    async next() {
      if (failure) throw failure
      const frame = new VideoFrame(canvas, { timestamp: Math.round((count * 1e6) / FPS) })
      encoder.encode(frame, { keyFrame: count % 90 === 0 })
      frame.close()
      count++
      await wait(4)
      while (encoder.encodeQueueSize > 2 && !signal?.aborted) await wait(4)
      await untilSeen(signal)
      return 1 / FPS
    },
    async stop() {
      if (failure) throw failure
      await encoder.flush()
      recording.close()
      if (!avcC || pictures[pictures.length - 1].at !== count - 1) throw new Error('The video lost its ending')
      return { blob: new Blob(writeMp4(pictures, avcC, width, height, FPS), { type: 'video/mp4' }), ext: 'mp4' }
    },
    close() {
      if (encoder.state !== 'closed') encoder.close()
    },
  }
  try {
    // Baseline keeps the pictures in order. Level 4 goes up to 1080p, 5.1 is for the bigger square pages.
    const codec = width * height > 1920 * 1088 ? 'avc1.42e033' : 'avc1.42e028'
    const config: VideoEncoderConfig = { codec, width, height, bitrate, framerate: FPS, avc: { format: 'avc' } }
    if ((await VideoEncoder.isConfigSupported(config)).supported) {
      encoder.configure(config)
      // Some browsers only find out with a real picture that they cannot do it.
      await recording.next()
      await Promise.race([encoder.flush(), wait(5000)])
      if (avcC && !failure) return recording
    }
  } catch {
    // The browser's own recorder takes over.
  }
  recording.close()
  return null
}

/** The browser's own recorder, in real time. It drops pictures at the end when its encoder is behind, so `stop` checks the length. */
function recordCanvas(canvas: HTMLCanvasElement, videoBitsPerSecond: number, signal?: AbortSignal): CanvasRecording & { running: Promise<void>; stopped: Promise<void> } {
  const { mimeType, ext } = pickVideoMime()
  const stream = canvas.captureStream(30)
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond }) : new MediaRecorder(stream)
  const chunks: BlobPart[] = []
  let started = () => {}
  const running = new Promise<void>((resolve) => (started = resolve))
  recorder.ondataavailable = (e) => {
    if (!e.data || e.data.size === 0) return
    chunks.push(e.data)
    started()
  }
  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })
  recorder.start(100)
  let last = performance.now()
  let recorded = 0
  let lastPictureAt = 0
  const finish = async (): Promise<{ blob: Blob; ext: string }> => {
    if (recorder.state !== 'inactive') recorder.stop()
    await stopped
    stream.getTracks().forEach((track) => track.stop())
    const blob = new Blob(chunks, { type: mimeType || 'video/webm' })
    if (ext !== 'mp4' || !blob.size) return { blob, ext }
    try {
      return { blob: new Blob(joinMp4(new Uint8Array(await blob.arrayBuffer())), { type: mimeType }), ext }
    } catch (error) {
      // A recorder that writes its MP4 in another way: the clip still plays as it is.
      trackError('mp4_length', error)
      return { blob, ext }
    }
  }
  return {
    /** Resolves once the first pictures are in the file. */
    running,
    stopped,
    async next() {
      await wait(Math.max(4, FRAME_MS - (performance.now() - last)))
      if (recorder.state === 'inactive') throw new Error('Recording stopped early')
      const seconds = (performance.now() - last) / 1000
      if (document.hidden) {
        recorder.pause()
        await untilSeen(signal)
        if (!signal?.aborted) recorder.resume()
      }
      last = performance.now()
      lastPictureAt = recorded
      recorded += seconds
      return Math.min(0.25, seconds)
    },
    async stop() {
      const file = await finish()
      if (!file.blob.size || lostEnding(await clipSeconds(file.blob), lastPictureAt)) throw new Error('The video lost its ending')
      return file
    },
    close() {
      if (recorder.state !== 'inactive') recorder.stop()
      stream.getTracks().forEach((track) => track.stop())
    },
  }
}

/** Half a second may go missing: every clip holds its finished page for longer than that. */
export const lostEnding = (fileSeconds: number, recordedSeconds: number) => fileSeconds < recordedSeconds - 0.5

/** How long a clip plays, or NaN when the browser cannot tell. */
async function clipSeconds(blob: Blob): Promise<number> {
  const video = document.createElement('video')
  video.muted = true
  video.src = URL.createObjectURL(blob)
  try {
    // A recorded WebM does not say how long it is until the player has looked for its end.
    video.onloadedmetadata = () => video.duration === Infinity && (video.currentTime = 1e101)
    for (const giveUp = performance.now() + 5000; !Number.isFinite(video.duration) && !video.error && performance.now() < giveUp; ) await wait(50)
    return Number.isFinite(video.duration) ? video.duration : NaN
  } finally {
    URL.revokeObjectURL(video.src)
  }
}

/**
 * Chrome drops about a second of pictures while its encoder starts, so a throwaway recording goes first.
 */
async function warmUpRecorder(canvas: HTMLCanvasElement, videoBitsPerSecond: number, draw: () => void, signal?: AbortSignal): Promise<void> {
  const trial = recordCanvas(canvas, videoBitsPerSecond)
  try {
    let ready = false
    void trial.running.then(() => (ready = true))
    for (const giveUp = performance.now() + 4000; !ready && performance.now() < giveUp; ) {
      draw()
      await wait(33)
      signal?.throwIfAborted()
    }
  } finally {
    trial.close()
    await trial.stopped
  }
}
