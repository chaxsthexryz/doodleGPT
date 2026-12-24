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

/** Starts recording a canvas at up to 30 pictures a second, as MP4 where the browser can and WebM elsewhere. */
export function recordCanvas(canvas: HTMLCanvasElement, videoBitsPerSecond: number) {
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
  return {
    recorder,
    /** Resolves once the first pictures are in the file. */
    running,
    async stop(): Promise<{ blob: Blob; ext: string }> {
      if (recorder.state !== 'inactive') recorder.stop()
      await stopped
      stream.getTracks().forEach((track) => track.stop())
      return { blob: new Blob(chunks, { type: mimeType || 'video/webm' }), ext }
    },
  }
}

/**
 * Chrome drops about a second of pictures while its encoder starts, so a throwaway recording goes first.
 * `draw` paints the first picture of the clip.
 */
export async function warmUpRecorder(canvas: HTMLCanvasElement, videoBitsPerSecond: number, draw: () => void, signal?: AbortSignal): Promise<void> {
  const trial = recordCanvas(canvas, videoBitsPerSecond)
  try {
    let ready = false
    void trial.running.then(() => (ready = true))
    for (const giveUp = performance.now() + 4000; !ready && performance.now() < giveUp; ) {
      draw()
      await new Promise((resolve) => setTimeout(resolve, 33))
      signal?.throwIfAborted()
    }
  } finally {
    await trial.stop()
  }
}
