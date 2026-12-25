import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'
import { recordCanvas, warmUpRecorder } from './canvasRecorder'
import { penMoves, takeSeconds, type InkTake, type PenMove } from './penMoves'
import { BEATS_PER_SECOND, drawBent, type Trace } from './videoMotion'
import { gpuDone, startInk, warmUpInk } from './wetInkThumbRenderer'

/** Something on the page besides the main writing. Places are shares of the page. */
export interface VideoItem {
  image: CanvasImageSource
  /** The part of the image that shows, in its own pixels. */
  crop: { x: number; y: number; width: number; height: number }
  /** The middle. */
  x: number
  y: number
  width: number
  height: number
  rotation: number
  opacity: number
  /** Text boxes and doodles are written and then keep moving. A photo has none: it is there from the start and stands still. */
  trace?: Trace
}

export interface WetVideoPage {
  take: InkTake
  /** The sheet in mm, and how finely the editor draws its ink, so the finished page looks the same. */
  sheet: { width: number; height: number }
  quality: { detail: number; steps: number; scatterTaps: number }
  /** 1 is the pen's own pace. */
  speed: number
  /** The paper or photo at the shape of the page. It stands still. */
  background: HTMLCanvasElement
  /** Everything on it from back to front; 'ink' is the main writing. */
  layers: ('ink' | VideoItem)[]
  /** Where the writing was moved to: it turns and scales around `from`, which lands on `to` (shares of the page). */
  place: { from: { x: number; y: number }; to: { x: number; y: number }; top: number; scale: number; rotation: number; opacity: number }
}

/** The message is shown to the visitor as it is. */
export class CannotRecord extends Error {}

/** Long edges to try, largest first. */
export const VIDEO_EDGES = [1920, 1280, 960]
const FRAME_MS = 1000 / 30
/** Seconds: the empty page, the ink drying in fast motion, and the finished page, long enough to see it move. */
const LEAD = 0.3
const DRYING = 1.5
const HOLD = 2.5
/** The simulation drops stamps past 8192 per step, which leaves pale patches. */
const STAMPS_PER_STEP = 6000

/** How long the clip will be, which is also how long recording it takes. */
export function videoSeconds(page: WetVideoPage): number {
  let end = 0
  let dry = 0
  for (const layer of writingOrder(page)) {
    end += (layer === 'ink' ? takeSeconds(page.take) : layer.trace!.seconds) / page.speed
    if (layer === 'ink') dry = end + DRYING
  }
  return LEAD + Math.max(end, dry) + HOLD
}

/** What gets written, from the top of the page down. */
export function writingOrder({ layers, place }: Pick<WetVideoPage, 'layers' | 'place'>) {
  const top = (layer: 'ink' | VideoItem) => (layer === 'ink' ? place.top : layer.y - layer.height / 2)
  return layers.filter((layer) => layer === 'ink' || layer.trace).sort((a, b) => top(a) - top(b))
}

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
  const { take, sheet, quality, speed, background, layers, place } = page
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

    const order = writingOrder(page)
    /** How many are written, and how much of the next one. */
    let written = 0
    let share = 0
    let clock = 0
    const drawings = document.createElement('canvas')
    const group = drawings.getContext('2d')!
    const spare = document.createElement('canvas')

    // The box being written: its picture shows only where the pen has been.
    const seen = document.createElement('canvas')
    const pen2d = seen.getContext('2d')!
    const cut = document.createElement('canvas')
    const cut2d = cut.getContext('2d')!
    let seenOf: VideoItem | null = null
    let seenTo = 0
    const uncover = (item: VideoItem, trace: Trace, w: number, h: number) => {
      if (seenOf !== item || seen.width !== w || seen.height !== h) {
        seenOf = item
        seenTo = 0
        seen.width = cut.width = w
        seen.height = cut.height = h
        pen2d.lineCap = pen2d.lineJoin = 'round'
        pen2d.lineWidth = Math.max(2, trace.pen * w)
      }
      const to = Math.floor(share * (trace.x.length - 1))
      pen2d.beginPath()
      for (let i = seenTo + 1; i <= to; i++) {
        if (trace.height[i - 1] !== 0 || trace.height[i] !== 0) continue
        pen2d.moveTo(trace.x[i - 1] * w, trace.y[i - 1] * h)
        pen2d.lineTo(trace.x[i] * w, trace.y[i] * h)
      }
      pen2d.stroke()
      seenTo = Math.max(seenTo, to)
      const { x, y, width, height } = item.crop
      cut2d.globalCompositeOperation = 'copy'
      cut2d.drawImage(item.image, x, y, width, height, 0, 0, w, h)
      cut2d.globalCompositeOperation = 'destination-in'
      cut2d.drawImage(seen, 0, 0)
      return cut
    }

    const drawItem = (on: CanvasRenderingContext2D, item: VideoItem, w: number, h: number) => {
      const at = item.trace ? order.indexOf(item) : -1
      if (at > written || (at === written && !share)) return
      const [iw, ih] = [item.width * w, item.height * h]
      on.save()
      on.globalAlpha = item.opacity
      on.translate(item.x * w, item.y * h)
      on.rotate((item.rotation * Math.PI) / 180)
      if (at === written) on.drawImage(uncover(item, item.trace!, Math.max(1, Math.round(iw)), Math.max(1, Math.round(ih))), -iw / 2, -ih / 2, iw, ih)
      else on.drawImage(item.image, item.crop.x, item.crop.y, item.crop.width, item.crop.height, -iw / 2, -ih / 2, iw, ih)
      on.restore()
    }

    const drawInk = (on: CanvasRenderingContext2D, w: number, h: number) => {
      on.save()
      on.globalAlpha = place.opacity
      on.translate(place.to.x * w, place.to.y * h)
      on.rotate((place.rotation * Math.PI) / 180)
      on.scale(place.scale, place.scale)
      on.drawImage(inkCanvas, -place.from.x * w, -place.from.y * h, w, h)
      on.restore()
    }

    const draw = () => {
      const { width: w, height: h } = canvas
      if (drawings.width !== w || drawings.height !== h) [drawings.width, drawings.height] = [w, h]
      simulation.updateOptics(null, settings)
      renderer.draw(simulation, describeScene(settings, { view: { x: 0, y: 0, zoom: 1 }, scatterTaps: quality.scatterTaps, progress: 0 }), 'cutout', null)
      ctx.fillStyle = '#ffffff'
      ctx.fillRect(0, 0, w, h)
      ctx.drawImage(background, 0, 0, w, h)
      // Everything drawn moves together; a photo in between stands still and keeps its place in the stack.
      let moving = false
      const flush = () => {
        if (moving) drawBent(ctx, drawings, spare, Math.floor(clock * BEATS_PER_SECOND))
        moving = false
      }
      for (const layer of layers) {
        if (layer !== 'ink' && !layer.trace) {
          flush()
          drawItem(ctx, layer, w, h)
          continue
        }
        if (!moving) group.clearRect(0, 0, w, h)
        moving = true
        if (layer === 'ink') drawInk(group, w, h)
        else drawItem(group, layer, w, h)
      }
      flush()
    }

    // The largest size this device can draw 30 times a second, with some time left for the recorder.
    const aspect = background.width / background.height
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
    await warmUpRecorder(canvas, bitrate, draw, signal)
    draw()
    recording = recordCanvas(canvas, bitrate)
    const { recorder } = recording
    const total = videoSeconds(page)
    let drying = 0
    let dry = layers.includes('ink') ? 0 : DRYING
    let done = 0
    let last = performance.now()
    while (done < HOLD) {
      const now = performance.now()
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      clock += dt
      if (clock > LEAD) {
        const current = order[written]
        if (current === 'ink') {
          if (next.done) written++
          else write(dt * speed)
        } else if (current) {
          share += (dt * speed) / current.trace!.seconds
          if (share >= 1) {
            written++
            share = 0
          }
        }
        if (dry < DRYING && order.indexOf('ink') < written) {
          dry += dt
          // The same drying steps as Dry now, spread over the pictures of the fast motion part.
          for (; drying < Math.min(1, dry / DRYING) * 45; drying++) advance(0.4, 6)
        }
        if (written >= order.length && dry >= DRYING) done += dt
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
