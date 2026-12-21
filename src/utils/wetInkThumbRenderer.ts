import { createTremor, SAMPLES_PER_SECOND } from '../vendor/wet-ink/hand/pen-motion.js'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { PAPER_PRESETS } from '../vendor/wet-ink/presets/paper-presets.js'
import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { SceneRenderer } from '../vendor/wet-ink/renderer/scene-renderer.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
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
  private canvas: HTMLCanvasElement | null = null
  private gl: WebGL2RenderingContext | null = null
  private simulation: InkSimulation | null = null
  private renderer: SceneRenderer | null = null
  private workCanvas: HTMLCanvasElement | null = null
  private workCtx: CanvasRenderingContext2D | null = null
  private smoothPaper: Record<string, any>
  readonly available: boolean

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
    const smooth = PAPER_PRESETS.find((p: { name: string }) => p.name === 'Smooth notebook')?.values ?? {}
    this.smoothPaper = smooth

    if (typeof document === 'undefined') {
      this.available = false
      return
    }

    const canvas = document.createElement('canvas')
    canvas.width = this.canvasW
    canvas.height = this.canvasH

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
      const simulation = new InkSimulation(gl)
      const renderer = new SceneRenderer(gl)
      simulation.setSheet(this.page, this.simDetail)
      simulation.makePaper({
        ...DEFAULT_PARAMETERS,
        ...smooth,
        ruling: 'none',
      })

      const work = document.createElement('canvas')
      work.width = this.canvasW
      work.height = this.canvasH
      const workCtx = work.getContext('2d', { willReadFrequently: true })
      if (!workCtx) {
        this.available = false
        return
      }

      this.canvas = canvas
      this.gl = gl
      this.simulation = simulation
      this.renderer = renderer
      this.workCanvas = work
      this.workCtx = workCtx
      this.available = true
    } catch {
      this.available = false
    }
  }

  render(performancePlan: any, settings: Record<string, any>, seed: number): WetSignatureBitmap | null {
    if (!this.available || !this.gl || !this.canvas || !this.simulation || !this.renderer || !this.workCanvas || !this.workCtx) {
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

    const simulation = this.simulation
    simulation.clear()

    const medium = PENS[runSettings.pen] ?? PENS['fountain-pen']
    const physics = describeInkPhysics(runSettings)
    const delivery = medium.delivery(runSettings)
    const tremor = createTremor(seed)

    const target = Number(performancePlan.highlightFrom || performancePlan.duration || 0)
    if (target <= 0) return null

    const chunks = Math.max(4, Math.min(8, Math.ceil(target / 0.35)))
    const chunk = target / chunks
    const sampleStep = 1 / SAMPLES_PER_SECOND
    const maxIndex = performancePlan.x.length - 1.001

    const readAt = (t: number) => {
      const pos = Math.min(maxIndex, Math.max(0, t * SAMPLES_PER_SECOND))
      const idx = Math.floor(pos)
      const frac = pos - idx
      const shake = tremor(t, runSettings.tremor)
      return {
        x: performancePlan.x[idx] + (performancePlan.x[idx + 1] - performancePlan.x[idx]) * frac + shake.x,
        y: performancePlan.y[idx] + (performancePlan.y[idx + 1] - performancePlan.y[idx]) * frac + shake.y,
        pressure: performancePlan.pressure[idx],
        turn: performancePlan.turn[idx] + (performancePlan.turn[idx + 1] - performancePlan.turn[idx]) * frac,
        touching: performancePlan.height[idx] === 0 && performancePlan.height[idx + 1] === 0,
      }
    }

    let cursor = 0
    for (let c = 0; c < chunks; c++) {
      const end = c === chunks - 1 ? target : Math.min(target, cursor + chunk)
      let prevPt = readAt(cursor)
      for (let t = cursor; t < end; t += sampleStep) {
        const span = Math.min(sampleStep, end - t)
        const next = readAt(t + span)
        if (prevPt.touching && next.touching) {
          const footprint = findFootprint(medium, runSettings, next.pressure, next.turn)
          putPenDown(simulation, footprint, { x: prevPt.x, y: prevPt.y }, { x: next.x, y: next.y }, span, next.pressure)
        }
        prevPt = next
      }
      cursor = end
      simulation.advance(chunk, 2, physics, delivery)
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

    const cropped = document.createElement('canvas')
    cropped.width = cw
    cropped.height = ch
    const croppedCtx = cropped.getContext('2d')!
    croppedCtx.drawImage(this.workCanvas, cx, cy, cw, ch, 0, 0, cw, ch)

    return {
      canvas: cropped,
      dataUrl: cropped.toDataURL('image/png'),
      width: cw,
      height: ch,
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
    this.simulation = null
    this.renderer = null
    this.workCanvas = null
    this.workCtx = null
  }
}

let sharedHighResRenderer: WetInkSignatureRenderer | null = null
let sharedHighResSize = 0

/**
 * Lazily allocates a high-resolution WebGL2 renderer (Full HD 2400px or 4K 3840px)
 * only when exporting/copying a signature PNG so gallery previews stay fast.
 */
export function renderHighResSignature(
  performancePlan: any,
  settings: Record<string, any>,
  seed: number,
  targetWidth = 2400
): WetSignatureBitmap | null {
  const clampedW = Math.max(960, Math.min(3840, Math.round(targetWidth)))
  const clampedH = Math.round((clampedW * THUMB_PAGE.height) / THUMB_PAGE.width)
  if (!sharedHighResRenderer || sharedHighResSize !== clampedW) {
    sharedHighResRenderer?.dispose()
    sharedHighResRenderer = new WetInkSignatureRenderer({
      page: THUMB_PAGE,
      canvasW: clampedW,
      canvasH: clampedH,
      simDetail: clampedW >= 3200 ? 2560 : 2048,
    })
    sharedHighResSize = clampedW
  }
  return sharedHighResRenderer.render(performancePlan, settings, seed)
}
