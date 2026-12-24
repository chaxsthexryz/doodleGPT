import { createTremor, SAMPLES_PER_SECOND } from '../vendor/wet-ink/hand/pen-motion.js'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { PAPER_PRESETS } from '../vendor/wet-ink/presets/paper-presets.js'
import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { SceneRenderer } from '../vendor/wet-ink/renderer/scene-renderer.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { programsReady } from '../vendor/wet-ink/simulation/gl.js'
import { InkSimulation } from '../vendor/wet-ink/simulation/ink-simulation.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'

export const THUMB_PAGE = { width: 176, height: 56 }
const CANVAS_W = 960
const CANVAS_H = 306
const SIM_DETAIL = 1024

export interface WetSignatureBitmap {
  dataUrl: string
  canvas: HTMLCanvasElement
  width: number
  height: number
  /** Where the plan's y = 0 sits in the picture, and its scale, so callers can find the baseline. */
  zeroRow: number
  pxPerMm: number
}

export interface LiveWetInkSession {
  width: number
  height: number
  step: (dtSec: number, speed: number, targetCanvas: HTMLCanvasElement | null) => boolean
  finishNow: (targetCanvas: HTMLCanvasElement | null) => WetSignatureBitmap | null
  isWriting: () => boolean
  cancel: () => void
}

/** Stamps past the simulation's 8192 per step are dropped, which leaves pale patches, so step before that. */
const STAMPS_PER_STEP = 6000

/** The box around the pen's path while it touches the paper, in mm. */
function penDownBox(plan: any) {
  const box = { left: Infinity, right: -Infinity, bottom: Infinity, top: -Infinity }
  for (let i = 0; i < plan.x.length; i++) {
    if (plan.height[i] !== 0) continue
    if (plan.x[i] < box.left) box.left = plan.x[i]
    if (plan.x[i] > box.right) box.right = plan.x[i]
    if (plan.y[i] < box.bottom) box.bottom = plan.y[i]
    if (plan.y[i] > box.top) box.top = plan.y[i]
  }
  return box
}

/** Resolves when the GPU has finished everything asked of it so far, without freezing the page meanwhile. */
export async function gpuDone(gl: WebGL2RenderingContext): Promise<void> {
  const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0)
  gl.flush()
  const giveUp = performance.now() + 5000
  while (fence && !gl.isContextLost() && performance.now() < giveUp) {
    if (gl.getSyncParameter(fence, gl.SYNC_STATUS) === gl.SIGNALED) break
    await new Promise((resolve) => setTimeout(resolve, 16))
  }
  gl.deleteSync(fence)
}

export interface InkEngine {
  simulation: InkSimulation
  renderer: SceneRenderer
  /** The simulation's own programs, which are ready about a second before the renderer's. */
  simulationBuilt: Promise<void>
}

/** Starts building the ink programs without waiting for them. */
export function startInk(gl: WebGL2RenderingContext, layer: 'everything' | 'cutout', onRoomLoaded?: () => void): InkEngine {
  const simulation = new InkSimulation(gl)
  const simulationBuilt = programsReady(gl)
  const renderer = new SceneRenderer(gl, onRoomLoaded)
  if (layer === 'everything') void renderer.blankProgram
  return { simulation, renderer, simulationBuilt }
}

/**
 * Waits for the ink programs and draws one practice dot, all in the background. Without it the first real drawing
 * freezes the page for up to 2.5 s. The dot stays on the canvas and the sheet, so clear them. `stopped` ends it early.
 */
export async function warmUpInk(
  gl: WebGL2RenderingContext,
  { simulation, renderer, simulationBuilt }: InkEngine,
  layer: 'everything' | 'cutout',
  prepareSheet: () => void,
  stopped: () => boolean
): Promise<void> {
  const rendererBuilt = programsReady(gl)
  await simulationBuilt
  if (stopped()) return
  prepareSheet()
  await gpuDone(gl)
  if (stopped()) return
  const settings: Record<string, any> = { ...DEFAULT_PARAMETERS, ruling: 'none', room: 'window' }
  const medium = PENS['fountain-pen']
  putPenDown(simulation, findFootprint(medium, settings, 0.5, 0), { x: 0, y: 0 }, { x: 1, y: 0 }, 0.05, 0.5)
  simulation.advance(0.05, 2, describeInkPhysics(settings), medium.delivery(settings))
  await gpuDone(gl)
  if (stopped()) return
  simulation.updateOptics(null, settings)
  await gpuDone(gl)
  await rendererBuilt
  if (stopped()) return
  renderer.draw(simulation, describeScene(settings, { view: { x: 0, y: 0, zoom: 1 }, scatterTaps: 2, progress: 0 }), layer, null)
  await gpuDone(gl)
}

/**
 * Single shared offscreen WebGL2 renderer for signature cards & floating wet-ink text layers.
 * Uses only one GPU context to render silky liquid ink with capillary pooling and transparent cutouts.
 */
export class WetInkSignatureRenderer {
  private page: { width: number; height: number }
  private canvasW: number
  private canvasH: number
  private simDetail: number
  private readonly basePage: { width: number; height: number }
  private readonly basePxPerMm: number
  private readonly baseCanvasH: number
  private canvas: HTMLCanvasElement | null = null
  private gl: WebGL2RenderingContext | null = null
  private ink: InkEngine | null = null
  private simulation: InkSimulation | null = null
  private renderer: SceneRenderer | null = null
  private workCanvas: HTMLCanvasElement | null = null
  private workCtx: CanvasRenderingContext2D | null = null
  private smoothPaper: Record<string, any>
  private activeLiveId = 0
  private sheetMade = false
  private warming: Promise<void> | null = null
  available: boolean

  constructor(opts?: {
    page?: { width: number; height: number }
    canvasW?: number
    canvasH?: number
    simDetail?: number
  }) {
    this.page = opts?.page ?? THUMB_PAGE
    this.canvasW = opts?.canvasW ?? CANVAS_W
    this.canvasH = opts?.canvasH ?? CANVAS_H
    this.simDetail = opts?.simDetail ?? SIM_DETAIL
    this.basePage = { ...this.page }
    this.basePxPerMm = this.canvasW / Math.max(1, this.page.width)
    this.baseCanvasH = this.canvasH
    const smooth = PAPER_PRESETS.find((p: { name: string }) => p.name === 'Smooth notebook')?.values ?? {}
    this.smoothPaper = smooth

    if (typeof document === 'undefined') {
      this.available = false
      return
    }

    const canvas = document.createElement('canvas')
    // Full size comes with the first drawing, so a renderer made ahead of time costs little memory.
    canvas.width = canvas.height = 1

    let gl: WebGL2RenderingContext | null = null
    try {
      const candidate = canvas.getContext('webgl2', {
        antialias: false,
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      })
      if (
        candidate &&
        (candidate.getExtension('EXT_color_buffer_float') || candidate.getExtension('EXT_color_buffer_half_float'))
      ) {
        gl = candidate
      }
    } catch {
      gl = null
    }

    if (!gl) {
      this.available = false
      return
    }

    try {
      const ink = startInk(gl, 'cutout')
      const work = document.createElement('canvas')
      const workCtx = work.getContext('2d', { willReadFrequently: true })
      if (!workCtx) {
        this.available = false
        return
      }

      this.canvas = canvas
      this.gl = gl
      this.ink = ink
      this.simulation = ink.simulation
      this.renderer = ink.renderer
      this.workCanvas = work
      this.workCtx = workCtx
      this.available = true
    } catch {
      this.available = false
    }
  }

  get lost(): boolean {
    return Boolean(this.gl?.isContextLost())
  }

  /** Waits in the background until the GPU is ready. Drawing works without it, but then freezes the page meanwhile. */
  ready(): Promise<void> {
    // Once something was drawn the programs are ready, and warming up now would mark that drawing.
    return (this.warming ??= this.activeLiveId ? Promise.resolve() : this.warmUp())
  }

  private async warmUp(): Promise<void> {
    const { gl, ink } = this
    if (!gl || !ink) return
    const id = this.activeLiveId
    // A drawing asked for meanwhile has done this work itself, and must not be wiped.
    const stopped = () => !this.gl || !this.available || this.activeLiveId !== id
    try {
      await warmUpInk(gl, ink, 'cutout', () => this.makeSheet(), stopped)
      if (!stopped()) ink.simulation.clear()
    } catch {
      this.available = false
    }
  }

  /** The standard sheet, made on first use and again after a high-resolution picture. */
  private makeSheet(): void {
    const { canvas, workCanvas, simulation } = this
    if (this.sheetMade || !canvas || !workCanvas || !simulation) return
    this.page = { ...this.basePage }
    this.canvasW = canvas.width = workCanvas.width = Math.round(this.basePage.width * this.basePxPerMm)
    this.canvasH = canvas.height = workCanvas.height = this.baseCanvasH
    try {
      simulation.setSheet(this.page, this.simDetail)
      simulation.makePaper({ ...DEFAULT_PARAMETERS, ...this.smoothPaper, ruling: 'none' })
      this.sheetMade = true
    } catch {
      this.available = false
    }
  }

  /** Fits the sheet to the ink, so its long side covers `target` pixels however short the name is. */
  private fitSheet(box: ReturnType<typeof penDownBox>, nib: number, target: number): void {
    const { gl, canvas, workCanvas, simulation } = this
    if (!gl || !canvas || !workCanvas || !simulation) return
    const w = Math.max(1, box.right - box.left)
    const h = Math.max(1, box.top - box.bottom)
    const margin = Math.max(2, nib * 2.5)
    this.page = { width: w + margin * 2, height: h + margin * 2 }
    const most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE))
    const pxPerMm = Math.min(target / Math.max(w, h), most / Math.max(this.page.width, this.page.height))
    this.canvasW = canvas.width = workCanvas.width = Math.round(this.page.width * pxPerMm)
    this.canvasH = canvas.height = workCanvas.height = Math.round(this.page.height * pxPerMm)
    // The simulation keeps about ten float textures, so its grid stays near 5 million cells.
    const cellsPerMm = Math.min(pxPerMm, 40, Math.sqrt(5e6 / (this.page.width * this.page.height)))
    simulation.setSheet(this.page, cellsPerMm * 148)
    simulation.makePaper({ ...DEFAULT_PARAMETERS, ...this.smoothPaper, ruling: 'none' })
  }

  /** Expands the offscreen sheet when a floating text block is wider or taller than the default sheet, keeping pixel density steady. */
  private ensureBoundsForBox(box: ReturnType<typeof penDownBox>, nib: number): void {
    const { gl, canvas, workCanvas, simulation } = this
    if (!gl || !canvas || !workCanvas || !simulation) return
    const w = Math.max(1, box.right - box.left)
    const h = Math.max(1, box.top - box.bottom)
    const margin = Math.max(3, nib * 2.5)
    const needW = Math.max(this.basePage.width, Math.ceil(w + margin * 2))
    const needH = Math.max(this.basePage.height, Math.ceil(h + margin * 2))
    if (Math.abs(needW - this.page.width) < 1 && Math.abs(needH - this.page.height) < 1) return
    this.page = { width: needW, height: needH }
    const most = Math.min(8192, gl.getParameter(gl.MAX_TEXTURE_SIZE))
    const pxPerMm = Math.min(this.basePxPerMm, most / Math.max(needW, needH))
    this.canvasW = canvas.width = workCanvas.width = Math.round(needW * pxPerMm)
    this.canvasH = canvas.height = workCanvas.height = Math.round(needH * pxPerMm)
    const cellsPerMm = Math.min(pxPerMm, 40, Math.sqrt(4.2e6 / Math.max(1, needW * needH)))
    simulation.setSheet(this.page, cellsPerMm * 148)
    simulation.makePaper({ ...DEFAULT_PARAMETERS, ...this.smoothPaper, ruling: 'none' })
  }

  /** With `targetLongEdge` the picture's long side is exactly that many pixels, drawn at that size and never enlarged. */
  render(performancePlan: any, settings: Record<string, any>, seed: number, targetLongEdge = 0): WetSignatureBitmap | null {
    this.activeLiveId += 1
    this.makeSheet()
    if (this.lost || !this.available || !this.gl || !this.canvas || !this.simulation || !this.renderer || !this.workCanvas || !this.workCtx) {
      return null
    }
    if (!performancePlan?.x?.length) return null

    const runSettings: Record<string, any> = {
      ...DEFAULT_PARAMETERS,
      ...this.smoothPaper,
      ...settings,
      skipping: 0,
      flow: Math.max(Number(settings.flow ?? 0.2), 0.28),
      ruling: 'none',
      room: 'window',
    }

    const box = penDownBox(performancePlan)
    if (box.right < box.left) return null
    this.ensureBoundsForBox(box, Number(settings.nibWidth || 0.8))
    const midX = (box.left + box.right) / 2
    const midY = (box.bottom + box.top) / 2
    if (targetLongEdge) {
      this.fitSheet(box, Number(runSettings.nibWidth), targetLongEdge)
      this.sheetMade = false
    } else this.ensureBoundsForBox(box, Number(runSettings.nibWidth))

    const simulation = this.simulation
    simulation.clear()

    const medium = PENS[runSettings.pen] ?? PENS['fountain-pen']
    const physics = describeInkPhysics(runSettings)
    const delivery = medium.delivery(runSettings)
    const tremor = createTremor(seed)

    const target = Number(performancePlan.highlightFrom || performancePlan.duration || 0)
    if (target <= 0) return null

    const chunks = Math.max(4, Math.min(400, Math.ceil(target / 0.08)))
    const chunk = target / chunks
    const sampleStep = 1 / SAMPLES_PER_SECOND
    const maxIndex = performancePlan.x.length - 1.001

    const readAt = (t: number) => {
      const pos = Math.min(maxIndex, Math.max(0, t * SAMPLES_PER_SECOND))
      const idx = Math.floor(pos)
      const frac = pos - idx
      const shake = tremor(t, runSettings.tremor)
      return {
        x: performancePlan.x[idx] + (performancePlan.x[idx + 1] - performancePlan.x[idx]) * frac + shake.x - midX,
        y: performancePlan.y[idx] + (performancePlan.y[idx + 1] - performancePlan.y[idx]) * frac + shake.y - midY,
        pressure: performancePlan.pressure[idx],
        turn: performancePlan.turn[idx] + (performancePlan.turn[idx + 1] - performancePlan.turn[idx]) * frac,
        touching: performancePlan.height[idx] === 0 && performancePlan.height[idx + 1] === 0,
      }
    }

    let cursor = 0
    for (let c = 0; c < chunks; c++) {
      const end = c === chunks - 1 ? target : Math.min(target, cursor + chunk)
      let prevPt = readAt(cursor)
      let stepped = cursor
      for (let t = cursor; t < end; t += sampleStep) {
        const span = Math.min(sampleStep, end - t)
        const next = readAt(t + span)
        if (prevPt.touching && next.touching) {
          const footprint = findFootprint(medium, runSettings, next.pressure, next.turn)
          putPenDown(simulation, footprint, { x: prevPt.x, y: prevPt.y }, { x: next.x, y: next.y }, span, next.pressure)
          if (simulation.stampCount > STAMPS_PER_STEP) {
            simulation.advance(t + span - stepped, 2, physics, delivery)
            stepped = t + span
          }
        }
        prevPt = next
      }
      cursor = end
      simulation.advance(Math.max(end - stepped, sampleStep), 2, physics, delivery)
    }

    for (let i = 0; i < 6; i++) {
      if (!simulation.advance(0.6, 3, physics, delivery)) break
    }

    simulation.updateOptics(null, runSettings)
    const scene = describeScene(runSettings, {
      view: { x: 0, y: 0, zoom: 1 },
      scatterTaps: 2,
      progress: 0,
    })
    this.renderer.draw(simulation, scene, 'cutout', null)

    const w = this.canvasW
    const h = this.canvasH
    this.workCtx.clearRect(0, 0, w, h)
    this.workCtx.drawImage(this.canvas, 0, 0)

    const img = this.workCtx.getImageData(0, 0, w, h)
    const data = img.data

    let minX = w
    let minY = h
    let maxX = -1
    let maxY = -1

    for (let y = 0; y < h; y++) {
      const rowOffset = y * w
      for (let x = 0; x < w; x++) {
        const a = data[(rowOffset + x) * 4 + 3]
        if (a > 6) {
          if (x < minX) minX = x
          if (y < minY) minY = y
          if (x > maxX) maxX = x
          if (y > maxY) maxY = y
        }
      }
    }

    if (maxX <= minX || maxY <= minY) return null

    const bw = maxX - minX + 1
    const bh = maxY - minY + 1
    const padX = 6
    const padY = 6
    const cx = Math.max(0, minX - padX)
    const cy = Math.max(0, minY - padY)
    const cw = Math.min(w - cx, bw + padX * 2)
    const ch = Math.min(h - cy, bh + padY * 2)

    const shrink = targetLongEdge ? Math.min(1, targetLongEdge / Math.max(cw, ch)) : 1
    const cropped = document.createElement('canvas')
    cropped.width = Math.round(cw * shrink)
    cropped.height = Math.round(ch * shrink)
    const croppedCtx = cropped.getContext('2d')!
    croppedCtx.imageSmoothingQuality = 'high'
    croppedCtx.drawImage(this.workCanvas, cx, cy, cw, ch, 0, 0, cropped.width, cropped.height)
    const pxPerMm = (w / this.page.width) * shrink

    return {
      canvas: cropped,
      dataUrl: targetLongEdge ? '' : cropped.toDataURL('image/png'),
      width: cropped.width,
      height: cropped.height,
      zeroRow: (this.page.height / 2 + midY) * pxPerMm - cy * shrink,
      pxPerMm,
    }
  }

  /**
   * Plays a planned wet-ink block stroke-by-stroke on the shared offscreen WebGL2 simulation,
   * copying live cutout frames to `targetCanvas` until completely dry.
   */
  startLive(performancePlan: any, settings: Record<string, any>, seed: number): LiveWetInkSession | null {
    this.makeSheet()
    if (this.lost || !this.available || !this.gl || !this.canvas || !this.simulation || !this.renderer) {
      return null
    }
    if (!performancePlan?.x?.length) return null

    const box = penDownBox(performancePlan)
    if (box.right < box.left) return null
    this.ensureBoundsForBox(box, Number(settings.nibWidth || 0.8))

    const target = Number(performancePlan.highlightFrom || performancePlan.duration || 0)
    if (target <= 0) return null

    const runSettings: Record<string, any> = {
      ...DEFAULT_PARAMETERS,
      ...this.smoothPaper,
      ...settings,
      skipping: 0,
      flow: Math.max(Number(settings.flow ?? 0.2), 0.28),
      ruling: 'none',
      room: 'window',
    }

    const midX = (box.left + box.right) / 2
    const midY = (box.bottom + box.top) / 2
    const w = this.canvasW
    const h = this.canvasH
    const pxPerMmX = w / this.page.width
    const pxPerMmY = h / this.page.height
    const nibPadMm = Math.max(2.5, Number(runSettings.nibWidth || 0.8) * 1.8 + Number(runSettings.flex || 0) * 1.4)
    const padX = 8
    const padY = 8
    const cw = Math.min(w, Math.max(24, Math.ceil((box.right - box.left + nibPadMm * 2) * pxPerMmX) + padX * 2))
    const ch = Math.min(h, Math.max(24, Math.ceil((box.top - box.bottom + nibPadMm * 2) * pxPerMmY) + padY * 2))
    const cx = Math.max(0, Math.min(w - cw, Math.round((w - cw) / 2)))
    const cy = Math.max(0, Math.min(h - ch, Math.round((h - ch) / 2)))

    const simulation = this.simulation
    simulation.clear()

    const medium = PENS[runSettings.pen] ?? PENS['fountain-pen']
    const physics = describeInkPhysics(runSettings)
    const delivery = medium.delivery(runSettings)
    const tremor = createTremor(seed)
    const sampleStep = 1 / SAMPLES_PER_SECOND
    const maxIndex = performancePlan.x.length - 1.001
    const sessionId = ++this.activeLiveId

    let cursor = 0
    let done = false

    const readAt = (t: number) => {
      const pos = Math.min(maxIndex, Math.max(0, t * SAMPLES_PER_SECOND))
      const idx = Math.floor(pos)
      const frac = pos - idx
      const shake = tremor(t, runSettings.tremor)
      return {
        x: performancePlan.x[idx] + (performancePlan.x[idx + 1] - performancePlan.x[idx]) * frac + shake.x - midX,
        y: performancePlan.y[idx] + (performancePlan.y[idx + 1] - performancePlan.y[idx]) * frac + shake.y - midY,
        pressure: performancePlan.pressure[idx],
        turn: performancePlan.turn[idx] + (performancePlan.turn[idx + 1] - performancePlan.turn[idx]) * frac,
        touching: performancePlan.height[idx] === 0 && performancePlan.height[idx + 1] === 0,
      }
    }

    const drawCutoutTo = (targetCanvas: HTMLCanvasElement | null) => {
      if (!this.renderer || !this.canvas) return
      simulation.updateOptics(null, runSettings)
      const scene = describeScene(runSettings, {
        view: { x: 0, y: 0, zoom: 1 },
        scatterTaps: 2,
        progress: 0,
      })
      this.renderer.draw(simulation, scene, 'cutout', null)
      if (!targetCanvas) return
      if (targetCanvas.width !== cw) targetCanvas.width = cw
      if (targetCanvas.height !== ch) targetCanvas.height = ch
      const tctx = targetCanvas.getContext('2d')
      if (!tctx) return
      tctx.clearRect(0, 0, cw, ch)
      tctx.drawImage(this.canvas, cx, cy, cw, ch, 0, 0, cw, ch)
    }

    const putSpan = (fromT: number, toT: number, flushSteps: number) => {
      if (toT <= fromT) return
      let prevPt = readAt(fromT)
      let stepped = fromT
      for (let t = fromT; t < toT; t += sampleStep) {
        const span = Math.min(sampleStep, toT - t)
        const next = readAt(t + span)
        if (prevPt.touching && next.touching) {
          const footprint = findFootprint(medium, runSettings, next.pressure, next.turn)
          putPenDown(simulation, footprint, { x: prevPt.x, y: prevPt.y }, { x: next.x, y: next.y }, span, next.pressure)
          if (simulation.stampCount > STAMPS_PER_STEP) {
            simulation.advance(Math.max(t + span - stepped, sampleStep), flushSteps, physics, delivery)
            stepped = t + span
          }
        }
        prevPt = next
      }
      cursor = toT
    }

    return {
      width: cw,
      height: ch,
      step: (dtSec: number, speed: number, targetCanvas: HTMLCanvasElement | null): boolean => {
        if (done || sessionId !== this.activeLiveId || this.lost) return true
        const dt = Math.min(Math.max(dtSec, 0), 0.05)
        const writing = cursor < target
        const scaled = dt * (writing ? speed : 1)
        if (writing) {
          const end = Math.min(target, cursor + scaled)
          putSpan(cursor, end, 2)
        }
        simulation.advance(scaled, 4, physics, delivery)
        drawCutoutTo(targetCanvas)
        const stillWriting = cursor < target
        const stillWet = simulation.wetAreas.length > 0 || simulation.stampCount > 0
        if (!stillWriting && !stillWet) {
          done = true
          return true
        }
        return false
      },
      finishNow: (targetCanvas: HTMLCanvasElement | null): WetSignatureBitmap | null => {
        if (sessionId !== this.activeLiveId || this.lost || !this.canvas) return null
        if (cursor < target) {
          const rem = target - cursor
          const chunks = Math.max(1, Math.min(400, Math.ceil(rem / 0.08)))
          const chunk = rem / chunks
          for (let c = 0; c < chunks; c++) {
            const fromT = cursor
            const end = c === chunks - 1 ? target : Math.min(target, fromT + chunk)
            putSpan(fromT, end, 2)
            simulation.advance(Math.max(end - fromT, sampleStep), 2, physics, delivery)
          }
        }
        for (let i = 0; i < 45; i++) {
          if (!simulation.advance(0.4, 6, physics, delivery)) break
        }
        drawCutoutTo(targetCanvas)
        const cropped = document.createElement('canvas')
        cropped.width = cw
        cropped.height = ch
        const cctx = cropped.getContext('2d')!
        cctx.drawImage(this.canvas, cx, cy, cw, ch, 0, 0, cw, ch)
        done = true
        return {
          canvas: cropped,
          dataUrl: cropped.toDataURL('image/png'),
          width: cw,
          height: ch,
          zeroRow: (this.page.height / 2 + midY) * pxPerMmY - cy,
          pxPerMm: pxPerMmX,
        }
      },
      isWriting: () => !done && cursor < target,
      cancel: () => {
        done = true
      },
    }
  }

  dispose(): void {
    try {
      this.gl?.getExtension('WEBGL_lose_context')?.loseContext()
    } catch {
      // Ignore cleanup errors on teardown
    }
    this.gl = null
    this.canvas = null
    this.ink = null
    this.simulation = null
    this.renderer = null
    this.workCanvas = null
    this.workCtx = null
  }
}
