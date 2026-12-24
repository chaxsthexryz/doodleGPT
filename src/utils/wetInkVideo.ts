import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'
import { recordCanvas } from './canvasRecorder'
import { penMoves, takeSeconds, type InkTake, type PenMove } from './penMoves'
import { gpuDone, startInk, warmUpInk } from './wetInkThumbRenderer'

export interface WetVideoPage {
  take: InkTake
  /** The sheet in mm, and how finely the editor draws its ink, so the finished page looks the same. */
  sheet: { width: number; height: number }
  quality: { detail: number; steps: number; scatterTaps: number }
  /** 1 is the pen's own pace. */
  speed: number
  /** Everything below and above the writing, already drawn at the shape of the page. */
  under: HTMLCanvasElement
  over: HTMLCanvasElement
  /** Where the writing was moved to: it turns and scales around `from`, which lands on `to` (shares of the page). */
  place: { from: { x: number; y: number }; to: { x: number; y: number }; scale: number; rotation: number; opacity: number }
}

/** The message is shown to the visitor as it is. */
export class CannotRecord extends Error {}

/** Long edges to try, largest first. */
export const VIDEO_EDGES = [1920, 1280, 960]
const FRAME_MS = 1000 / 30
/** Seconds: the empty page, the ink drying in fast motion, and the finished page. */
const LEAD = 0.3
const DRYING = 1.5
const HOLD = 1.5
/** The simulation drops stamps past 8192 per step, which leaves pale patches. */
const STAMPS_PER_STEP = 6000

/** How long the clip will be, which is also how long recording it takes. */
export const videoSeconds = ({ take, speed }: WetVideoPage) => LEAD + takeSeconds(take) / speed + DRYING + HOLD

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/**
 * Records a Wet Ink page being written. The ink runs on its own hidden canvas, so the editor is never touched.
 * Aborting `signal` stops it and nothing is saved.
 */
export async function recordWetInk(
  page: WetVideoPage,
  { signal, onProgress }: { signal: AbortSignal; onProgress: (pct: number) => void }
): Promise<{ blob: Blob; ext: string }> {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new CannotRecord('This browser cannot record video. Try the latest Chrome, Edge or Safari.')
  }
  const inkCanvas = document.createElement('canvas')
  const gl = inkCanvas.getContext('webgl2', { antialias: false, alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true, powerPreference: 'high-performance' })
  if (!gl || !(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'))) {
    throw new CannotRecord('Video needs graphics features that are off or missing in this browser.')
  }
  const { take, sheet, quality, speed, under, over, place } = page
  const { settings } = take
  let recording: ReturnType<typeof recordCanvas> | null = null

  try {
    let roomLoaded = () => {}
    const room = new Promise<void>((resolve) => (roomLoaded = resolve))
    const ink = startInk(gl, 'cutout', roomLoaded)
    const { simulation, renderer } = ink
    const prepareSheet = () => {
      simulation.setSheet(sheet, quality.detail)
      simulation.makePaper(settings)
    }
    await warmUpInk(gl, ink, 'cutout', prepareSheet, () => signal.aborted)
    signal.throwIfAborted()
    simulation.clear()

    const canvas = document.createElement('canvas')
    // Chrome records a canvas that can be see-through too bright, so this one cannot.
    const ctx = canvas.getContext('2d', { alpha: false })!

    let moves = penMoves(take)
    let next = moves.next()
    /** The pen on the page, for how its ink flows and dries. */
    let pen = settings
    const advance = (seconds: number, steps: number) =>
      simulation.advance(seconds, steps, describeInkPhysics(pen), (PENS[pen.pen] ?? PENS['fountain-pen']).delivery(pen))

    const putDown = (move: PenMove) => {
      if (move.settings !== pen) {
        simulation.keepInk(pen, describeInkPhysics(pen), (PENS[pen.pen] ?? PENS['fountain-pen']).delivery(pen))
        pen = move.settings
      }
      if (!move.touching) return
      const footprint = findFootprint(PENS[pen.pen] ?? PENS['fountain-pen'], pen, move.pressure, move.turn)
      putPenDown(simulation, footprint, move.from, move.to, move.seconds, move.pressure)
    }

    /** Moves the pen on by about `seconds`; the rest carries over to the next call. */
    let owed = 0
    const write = (seconds: number) => {
      owed += seconds
      let since = 0
      while (owed > 0 && !next.done) {
        putDown(next.value)
        owed -= next.value.seconds
        since += next.value.seconds
        next = moves.next()
        if (simulation.stampCount > STAMPS_PER_STEP) {
          advance(since, quality.steps)
          since = 0
        }
      }
      advance(Math.max(since, 0.002), quality.steps)
    }

    const draw = () => {
      const { width: w, height: h } = canvas
      simulation.updateOptics(null, settings)
      renderer.draw(simulation, describeScene(settings, { view: { x: 0, y: 0, zoom: 1 }, scatterTaps: quality.scatterTaps, progress: 0 }), 'cutout', null)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(under, 0, 0, w, h)
      ctx.save()
      ctx.globalAlpha = place.opacity
      ctx.translate(place.to.x * w, place.to.y * h)
      ctx.rotate((place.rotation * Math.PI) / 180)
      ctx.scale(place.scale, place.scale)
      ctx.drawImage(inkCanvas, -place.from.x * w, -place.from.y * h, w, h)
      ctx.restore()
      ctx.drawImage(over, 0, 0, w, h)
    }

    // The largest size this device can draw 30 times a second, with some time left for the recorder.
    const aspect = under.width / under.height
    for (const edge of VIDEO_EDGES) {
      // Video needs even sizes.
      canvas.width = inkCanvas.width = 2 * Math.round((edge * Math.min(1, aspect)) / 2)
      canvas.height = inkCanvas.height = 2 * Math.round((edge * Math.min(1, 1 / aspect)) / 2)
      if (edge === VIDEO_EDGES[VIDEO_EDGES.length - 1]) break
      draw()
      await gpuDone(gl)
      signal.throwIfAborted()
      const t0 = performance.now()
      for (let i = 0; i < 8; i++) {
        write((speed * FRAME_MS) / 1000)
        draw()
      }
      await gpuDone(gl)
      signal.throwIfAborted()
      if ((performance.now() - t0) / 8 < FRAME_MS * 0.7) break
    }
    simulation.clear()
    moves = penMoves(take)
    next = moves.next()
    pen = settings
    owed = 0
    // The studio picture that the ink reflects was asked for by the first drawing.
    if (settings.room === 'studio') await Promise.race([room, wait(3000)])
    draw()

    const bitrate = canvas.width * canvas.height * 5
    // Chrome drops about a second of pictures while its encoder starts, so a throwaway recording goes first.
    recording = recordCanvas(canvas, bitrate)
    let ready = false
    void recording.running.then(() => (ready = true))
    for (const giveUp = performance.now() + 4000; !ready && performance.now() < giveUp; ) {
      draw()
      await wait(FRAME_MS)
      signal.throwIfAborted()
    }
    await recording.stop()
    draw()
    recording = recordCanvas(canvas, bitrate)
    const { recorder } = recording
    const total = videoSeconds(page)
    let clock = 0
    let drying = 0
    let done = 0
    let last = performance.now()
    while (done < DRYING + HOLD) {
      const now = performance.now()
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      clock += dt
      if (clock > LEAD) {
        if (!next.done) write(dt * speed)
        else {
          done += dt
          // The same drying steps as Dry now, spread over the pictures of the fast motion part.
          for (; drying < Math.min(1, done / DRYING) * 45; drying++) advance(0.4, 6)
        }
      }
      draw()
      onProgress(Math.min(99, Math.round((clock / total) * 100)))
      await wait(Math.max(4, FRAME_MS - (performance.now() - now)))
      signal.throwIfAborted()
      if (gl.isContextLost() || recorder.state === 'inactive') throw new Error('Recording stopped early')
      if (document.hidden) {
        // A hidden tab hardly runs, so the clip waits for the visitor to come back.
        recorder.pause()
        while (document.hidden && !signal.aborted) await wait(200)
        signal.throwIfAborted()
        recorder.resume()
        last = performance.now()
      }
    }
    const file = await recording.stop()
    if (!file.blob.size) throw new Error('The recorder made an empty file')
    return file
  } finally {
    void recording?.stop()
    gl.getExtension('WEBGL_lose_context')?.loseContext()
  }
}
