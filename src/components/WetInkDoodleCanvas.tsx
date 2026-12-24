import { forwardRef, useEffect, useImperativeHandle, useRef, useState } from 'react'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from '../vendor/wet-ink/presets/paper-presets.js'
import { QUALITY_LEVELS } from '../vendor/wet-ink/presets/quality-levels.js'
import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { SceneRenderer } from '../vendor/wet-ink/renderer/scene-renderer.js'
import { SvgScene } from '../vendor/wet-ink/renderer/svg/svg-scene.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { startInk, warmUpInk, type InkEngine } from '../utils/wetInkThumbRenderer'
import { InkSimulation } from '../vendor/wet-ink/simulation/ink-simulation.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'
import { createPenPath } from '../vendor/wet-ink/hand/pen-path.js'
import { SAMPLES_PER_SECOND, createTremor, performPaths } from '../vendor/wet-ink/hand/pen-motion.js'
import { copyCanvasPngToClipboard, downloadBlob, snapshotCanvas2D, type WetQuality } from '../utils/wetInkExport'
import { extractAlphaCanvasWithBox, extractInkLayerWithBox } from '../utils/canvasOverlays'
import { WET_NIB_KEYS, applyWetInkToSettings, applyWetNibToSettings, mapLegacyPenPreset } from '../utils/wetInkPresets'
import { toast } from './ui/Toast'

export interface WetInkDoodleHandle {
  replay: () => void
  dryNow: () => void
  exportPng: (transparent: boolean, slug: string) => void
  copyPng: (transparent: boolean, slug: string) => void
}

interface WetInkDoodleProps {
  strokes: Array<Array<[number, number]>>
  canvasSize: number
  seed: number
  penPreset: string
  paperPreset: string
  inkColor: string
  specialInkId?: string | null
  qualityLevel: WetQuality
  onBackendChange?: (mode: 'webgl' | 'svg') => void
}

const DOODLE_PAGE = { width: 110, height: 110 }

function buildDoodlePaths(strokes: Array<Array<[number, number]>>, canvasSize: number, page: { width: number; height: number }) {
  if (!strokes.length) return []
  const usable = Math.min(page.width, page.height) - 24
  const scale = usable / Math.max(1, canvasSize)
  const cx = canvasSize / 2
  const cy = canvasSize / 2
  const paths: any[] = []

  for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
    const raw = strokes[sIdx]
    if (!raw || raw.length === 0) continue

    const pts: Array<{ x: number; y: number }> = []
    for (let i = 0; i < raw.length; i++) {
      const [px, py] = raw[i]
      const x = (px - cx) * scale
      const y = (cy - py) * scale
      if (i === 0 || i === raw.length - 1) {
        pts.push({ x, y })
      } else {
        const last = pts[pts.length - 1]
        if (Math.hypot(x - last.x, y - last.y) >= 0.32) {
          pts.push({ x, y })
        }
      }
    }

    if (pts.length === 1) {
      pts.push({ x: pts[0].x + 0.14, y: pts[0].y - 0.14 })
    }

    paths.push(
      createPenPath(pts, {
        isDrawing: true,
        detail: 3,
        pressureSeed: sIdx + 1,
        pauseBefore: sIdx === 0 ? 0.02 : 0.04,
      })
    )
  }

  return paths
}

const WetInkDoodleCanvas = forwardRef<WetInkDoodleHandle, WetInkDoodleProps>(function WetInkDoodleCanvas(
  { strokes, canvasSize, seed, penPreset, paperPreset, inkColor, specialInkId = null, qualityLevel, onBackendChange },
  ref
) {
  const webglRef = useRef<HTMLCanvasElement>(null)
  const svgRef = useRef<HTMLCanvasElement>(null)
  const [backend, setBackend] = useState<'webgl' | 'svg'>('webgl')
  /** False until the GPU has built the ink programs, so opening Wet Ink does not freeze the page. */
  const [gpuReady, setGpuReady] = useState(false)
  const inkEngineRef = useRef<InkEngine | null>(null)
  const roomLoadedRef = useRef<() => void>(() => {})

  const apiRef = useRef<{
    replay: () => void
    dryNow: () => void
    exportPng: (transparent: boolean, slug: string) => void
    copyPng: (transparent: boolean, slug: string) => void
    syncStrokes: (nextStrokes: Array<Array<[number, number]>>, nextSize: number, nextSeed: number) => void
    syncPen: (nextPen: string, nextInk: string, nextSpecial?: string | null) => void
    syncPaper: (nextPaper: string) => void
    syncQuality: (nextQuality: WetQuality) => void
  } | null>(null)

  const latestRef = useRef({ strokes, canvasSize, seed, penPreset, paperPreset, inkColor, specialInkId, qualityLevel })
  latestRef.current = { strokes, canvasSize, seed, penPreset, paperPreset, inkColor, specialInkId, qualityLevel }

  useImperativeHandle(
    ref,
    () => ({
      replay: () => apiRef.current?.replay(),
      dryNow: () => apiRef.current?.dryNow(),
      exportPng: (transparent, slug) => apiRef.current?.exportPng(transparent, slug),
      copyPng: (transparent, slug) => apiRef.current?.copyPng(transparent, slug),
    }),
    []
  )

  useEffect(() => {
    const webglCanvas = webglRef.current
    const svgCanvas = svgRef.current
    if (!webglCanvas || !svgCanvas) return

    let disposed = false
    let gl: WebGL2RenderingContext | null = null
    try {
      const candidate = webglCanvas.getContext('webgl2', {
        antialias: false,
        alpha: true,
        premultipliedAlpha: true,
        preserveDrawingBuffer: true,
        powerPreference: 'high-performance',
      })
      if (candidate && (candidate.getExtension('EXT_color_buffer_float') || candidate.getExtension('EXT_color_buffer_half_float'))) {
        gl = candidate
      }
    } catch {
      gl = null
    }

    const activeMode: 'webgl' | 'svg' = gl ? 'webgl' : 'svg'
    const canvas = activeMode === 'webgl' ? webglCanvas : svgCanvas
    setBackend(activeMode)
    onBackendChange?.(activeMode)

    if (!gpuReady) {
      if (gl) {
        const ink = startInk(gl, 'everything', () => roomLoadedRef.current())
        inkEngineRef.current = ink
        const { simulation } = ink
        const prepareSheet = () => {
          simulation.setSheet(DOODLE_PAGE, QUALITY_LEVELS.medium.detail)
          simulation.makePaper(DEFAULT_PARAMETERS)
        }
        void warmUpInk(gl, ink, 'everything', prepareSheet, () => disposed)
          .catch(() => {})
          .then(() => {
            if (!disposed) setGpuReady(true)
          })
      } else {
        setGpuReady(true)
      }
      return () => {
        disposed = true
      }
    }
    const warm = inkEngineRef.current
    inkEngineRef.current = null

    const init = latestRef.current
    const initialNibId = WET_NIB_KEYS.includes(init.penPreset)
      ? init.penPreset
      : mapLegacyPenPreset(init.penPreset).nibId
    const initialPaper = PAPER_PRESETS.find((p: { name: string }) => p.name === init.paperPreset)?.values ?? {}

    const settings: Record<string, any> = {
      ...DEFAULT_PARAMETERS,
      ...initialPaper,
      ruling: 'none',
      room: 'window',
      speed: 2.2,
      pace: 1.45,
      drawingLooseness: 0.12,
      zoom: 1,
      quality: init.qualityLevel,
    }
    applyWetNibToSettings(settings, initialNibId, init.specialInkId ?? null)
    applyWetInkToSettings(settings, init.inkColor, init.specialInkId)

    const page = DOODLE_PAGE
    const simulation = activeMode === 'webgl' && gl ? (warm?.simulation ?? new InkSimulation(gl)) : null

    let redrawAll = true
    let needsDrawing = true
    let changedArea: any = null
    let rafId = 0
    let running = false
    let prev = 0
    let cssW = Math.max(1, canvas.clientWidth)
    let cssH = Math.max(1, canvas.clientHeight)
    let curSeed = init.seed
    let curStrokes = init.strokes
    let curCanvasSize = init.canvasSize
    let curPenPreset = initialNibId
    let curInk = `${init.inkColor}|${init.specialInkId ?? ''}`
    let time = 0
    let currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
    let lastMedium = currentMedium
    let performancePlan: any = {
      x: new Float32Array(0),
      y: new Float32Array(0),
      height: new Float32Array(0),
      pressure: new Float32Array(0),
      turn: new Float32Array(0),
      tools: [],
      duration: 0,
      highlightFrom: 0,
    }
    let tremor = createTremor(curSeed)

    const quality = () => QUALITY_LEVELS[settings.quality] ?? QUALITY_LEVELS.medium

    const resizeCanvas = () => {
      const dpr = window.devicePixelRatio || 1
      const scale =
        activeMode === 'svg'
          ? Math.min(dpr, 2)
          : Math.min(dpr, Math.sqrt((quality().megapixels * 1e6) / (cssW * cssH)))
      const w = Math.max(1, Math.round(cssW * scale))
      const h = Math.max(1, Math.round(cssH * scale))
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w
        canvas.height = h
        needsDrawing = true
      }
    }

    const wake = () => {
      if (disposed || running) return
      running = true
      prev = performance.now()
      rafId = requestAnimationFrame(tick)
    }

    const onRoomLoaded = () => {
      redrawAll = true
      needsDrawing = true
      wake()
    }
    roomLoadedRef.current = onRoomLoaded
    const renderer = activeMode === 'webgl' && gl ? (warm?.renderer ?? new SceneRenderer(gl, onRoomLoaded)) : null
    const svgScene =
      activeMode === 'svg'
        ? new SvgScene(canvas, () => {
            redrawAll = true
            needsDrawing = true
            wake()
          })
        : null

    const planDoodle = () => {
      const paths = buildDoodlePaths(curStrokes, curCanvasSize, page)
      if (!paths.length) {
        performancePlan = {
          x: new Float32Array(0),
          y: new Float32Array(0),
          height: new Float32Array(0),
          pressure: new Float32Array(0),
          turn: new Float32Array(0),
          tools: [],
          duration: 0,
          highlightFrom: 0,
        }
        svgScene?.setPlanned(performancePlan, settings)
        return
      }
      performancePlan = performPaths(paths, settings, page, curSeed, { calligraphic: false })
      tremor = createTremor(curSeed)
      svgScene?.setPlanned(performancePlan, settings)
    }

    const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

    const completeInstant = () => {
      if (activeMode === 'svg' && svgScene) {
        svgScene.seek(Infinity)
        return
      }
      if (!simulation) return
      const target = performancePlan.highlightFrom || performancePlan.duration
      while (time < target) {
        movePerformedPen(1 / 30)
        simulation.advance(1 / 30, 8, describeInkPhysics(settings), lastMedium.delivery(settings))
      }
      const physics = describeInkPhysics(settings)
      const delivery = lastMedium.delivery(settings)
      for (let i = 0; i < 45; i++) {
        if (!simulation.advance(0.4, 6, physics, delivery)) break
      }
    }

    const firstTouchTime = () => {
      const heights = performancePlan.height
      if (!heights?.length) return 0
      for (let i = 0; i < heights.length; i++) {
        if (heights[i] === 0) return Math.max(0, (i - 1) / SAMPLES_PER_SECOND)
      }
      return 0
    }

    const kickStartStrokes = () => {
      if (!performancePlan.x?.length) return
      if (reducedMotion()) {
        completeInstant()
        return
      }
      if (activeMode === 'svg' && svgScene) {
        svgScene.advance(0.08)
      } else if (simulation) {
        movePerformedPen(0.08)
        simulation.advance(0.08, quality().steps, describeInkPhysics(settings), lastMedium.delivery(settings))
      }
    }

    const restart = (bumpSeed = false) => {
      if (bumpSeed) curSeed += 1
      svgScene?.reset()
      planDoodle()
      time = firstTouchTime()
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
      lastMedium = currentMedium
      simulation?.clear()
      kickStartStrokes()
      redrawAll = true
      needsDrawing = true
      wake()
    }

    const putStrokeSegment = (fromX: number, fromY: number, toX: number, toY: number, span: number, pressure: number, turn = 0) => {
      if (!simulation) return
      const footprint = findFootprint(currentMedium, settings, pressure, turn)
      putPenDown(simulation, footprint, { x: fromX, y: fromY }, { x: toX, y: toY }, span, pressure)
    }

    const movePerformedPen = (dt: number) => {
      const end = Math.min(performancePlan.highlightFrom || performancePlan.duration, time + dt)
      if (!performancePlan.x?.length || time >= end) return
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
      const step = 1 / SAMPLES_PER_SECOND
      const readAt = (t: number) => {
        const pos = Math.min(performancePlan.x.length - 1.001, Math.max(0, t * SAMPLES_PER_SECOND))
        const idx = Math.floor(pos)
        const frac = pos - idx
        const shake = tremor(t, settings.tremor * 0.6)
        return {
          x: performancePlan.x[idx] + (performancePlan.x[idx + 1] - performancePlan.x[idx]) * frac + shake.x,
          y: performancePlan.y[idx] + (performancePlan.y[idx + 1] - performancePlan.y[idx]) * frac + shake.y,
          pressure: performancePlan.pressure[idx],
          turn: performancePlan.turn[idx] + (performancePlan.turn[idx + 1] - performancePlan.turn[idx]) * frac,
          touching: performancePlan.height[idx] === 0 && performancePlan.height[idx + 1] === 0,
        }
      }
      let prevPt = readAt(time)
      for (let t = time; t < end; t += step) {
        const span = Math.min(step, end - t)
        const next = readAt(t + span)
        if (prevPt.touching && next.touching) {
          putStrokeSegment(prevPt.x, prevPt.y, next.x, next.y, span, next.pressure, next.turn)
        }
        prevPt = next
      }
      time = end
      lastMedium = currentMedium
    }

    const drawFrame = () => {
      if (activeMode === 'svg' && svgScene) {
        svgScene.draw({
          page,
          view: { x: 0, y: 0, zoom: 1 },
          width: cssW,
          height: cssH,
          dpr: canvas.width / cssW,
          settings,
          seed: curSeed,
        })
        needsDrawing = false
        return
      }
      if (!simulation || !renderer) return
      const changed = redrawAll || !changedArea ? null : simulation.measureArea(changedArea)
      if (redrawAll || changedArea) {
        simulation.updateOptics(redrawAll ? null : changedArea, settings)
        redrawAll = false
        changedArea = null
      }
      const scene = describeScene(settings, {
        view: { x: 0, y: 0, zoom: 1 },
        scatterTaps: quality().scatterTaps,
        progress: 0,
      })
      renderer.draw(simulation, scene, 'everything', changed)
      needsDrawing = false
    }

    if (simulation) {
      simulation.setSheet(page, quality().detail)
      simulation.makePaper(settings)
    }
    resizeCanvas()
    planDoodle()
    time = firstTouchTime()
    kickStartStrokes()
    drawFrame()

    const ro = new ResizeObserver(() => {
      cssW = Math.max(1, canvas.clientWidth)
      cssH = Math.max(1, canvas.clientHeight)
      resizeCanvas()
      if (needsDrawing) wake()
    })
    ro.observe(canvas)

    function tick(now: number) {
      running = false
      rafId = 0
      if (disposed) return
      const dt = Math.min((now - prev) / 1000, 0.05)
      prev = now
      const scaled = dt * settings.speed

      if (time < (performancePlan.highlightFrom || performancePlan.duration)) {
        movePerformedPen(scaled)
        needsDrawing = true
      }

      if (activeMode === 'svg' && svgScene) {
        svgScene.advance(scaled)
        if (svgScene.isAnimating) needsDrawing = true
      } else if (simulation) {
        const physics = describeInkPhysics(settings)
        const delivery = lastMedium.delivery(settings)
        const changed = simulation.advance(scaled, quality().steps, physics, delivery)
        if (changed) {
          changedArea = changed
          needsDrawing = true
        }
      }

      if (needsDrawing) {
        drawFrame()
      }

      const targetEnd = performancePlan.highlightFrom || performancePlan.duration
      const stillWriting = time < targetEnd
      const stillWet =
        activeMode === 'webgl' && simulation
          ? simulation.wetAreas.length > 0 || simulation.stampCount > 0
          : Boolean(svgScene?.isAnimating)

      if (stillWriting || stillWet || needsDrawing) {
        wake()
      }
    }

    wake()

    const captureExportCanvas = (transparent: boolean): HTMLCanvasElement => {
      completeInstant()
      if (activeMode === 'webgl' && simulation && renderer && gl) {
        const prevW = canvas.width
        const prevH = canvas.height
        const maxDim = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096)
        const targetLong = Math.min(2400, maxDim)
        if (canvas.width !== targetLong || canvas.height !== targetLong) {
          canvas.width = targetLong
          canvas.height = targetLong
        }
        simulation.updateOptics(null, settings)
        const scene = describeScene(settings, {
          view: { x: 0, y: 0, zoom: 1 },
          scatterTaps: Math.max(quality().scatterTaps, 8),
          progress: 0,
        })
        renderer.draw(simulation, scene, transparent ? 'cutout' : 'everything', null)
        const out = transparent
          ? (extractAlphaCanvasWithBox(canvas, Math.max(6, Math.round(targetLong * 0.009)))?.canvas ?? snapshotCanvas2D(canvas))
          : snapshotCanvas2D(canvas)
        if (canvas.width !== prevW || canvas.height !== prevH) {
          canvas.width = prevW
          canvas.height = prevH
        }
        redrawAll = true
        drawFrame()
        return out
      }
      const prevW = canvas.width
      const prevH = canvas.height
      if (svgScene && (canvas.width !== 2400 || canvas.height !== 2400)) {
        canvas.width = 2400
        canvas.height = 2400
        svgScene.draw({
          page,
          view: { x: 0, y: 0, zoom: 1 },
          width: cssW,
          height: cssH,
          dpr: 2400 / Math.max(1, cssW),
          settings,
          seed: curSeed,
        })
      } else {
        drawFrame()
      }
      const snap = snapshotCanvas2D(canvas)
      if (canvas.width !== prevW || canvas.height !== prevH) {
        canvas.width = prevW
        canvas.height = prevH
        drawFrame()
      }
      if (!transparent) return snap
      return extractInkLayerWithBox(snap)?.canvas ?? snap
    }

    apiRef.current = {
      replay() {
        restart(true)
      },
      dryNow() {
        completeInstant()
        redrawAll = true
        drawFrame()
      },
      exportPng(transparent, slug) {
        const target = captureExportCanvas(transparent)
        target.toBlob((blob) => {
          if (blob) downloadBlob(blob, `${slug}-${transparent ? 'wet-ink-transparent' : 'wet-ink'}.png`)
          toast(transparent ? 'Downloaded transparent wet-ink PNG' : 'Downloaded wet-ink sheet PNG')
        }, 'image/png')
      },
      copyPng(transparent, slug) {
        const target = captureExportCanvas(transparent)
        void copyCanvasPngToClipboard(target, `${slug}-${transparent ? 'wet-ink-transparent' : 'wet-ink'}.png`).then((res) => {
          toast(res === 'clipboard' ? 'Copied wet-ink PNG to clipboard' : 'Downloaded wet-ink PNG')
        })
      },
      syncStrokes(nextStrokes, nextSize, nextSeed) {
        curStrokes = nextStrokes
        curCanvasSize = nextSize
        curSeed = nextSeed
        restart(false)
      },
      syncPen(nextPen, nextInk, nextSpecial) {
        const nibId = WET_NIB_KEYS.includes(nextPen) ? nextPen : mapLegacyPenPreset(nextPen).nibId
        const presetChanged = nibId !== curPenPreset
        curPenPreset = nibId
        const ink = `${nextInk}|${nextSpecial ?? ''}`
        // Dye already on the paper keeps its old colour, so a new ink is drawn again.
        const inkChanged = ink !== curInk
        curInk = ink
        applyWetNibToSettings(settings, nibId, nextSpecial ?? null)
        applyWetInkToSettings(settings, nextInk, nextSpecial ?? null)
        settings.drawingLooseness = 0.12
        settings.pace = 1.45
        currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
        lastMedium = currentMedium
        if (presetChanged || inkChanged || settings.pen === 'highlighter' || settings.pen === 'gel') {
          restart(false)
        } else {
          redrawAll = true
          svgScene?.setPlanned(performancePlan, settings)
          needsDrawing = true
          wake()
        }
      },
      syncPaper(nextPaper) {
        const preset = PAPER_PRESETS.find((p: { name: string }) => p.name === nextPaper)
        if (!preset) return
        for (const k of PAPER_PRESET_KEYS) {
          settings[k] = preset.values[k] ?? DEFAULT_PARAMETERS[k]
        }
        settings.ruling = 'none'
        simulation?.makePaper(settings)
        redrawAll = true
        svgScene?.setPlanned(performancePlan, settings)
        needsDrawing = true
        wake()
      },
      syncQuality(nextQuality) {
        if (settings.quality === nextQuality) return
        settings.quality = nextQuality
        if (simulation) {
          simulation.setSheet(page, QUALITY_LEVELS[nextQuality].detail)
          simulation.makePaper(settings)
        }
        resizeCanvas()
        redrawAll = true
        needsDrawing = true
        wake()
      },
    }

    return () => {
      disposed = true
      cancelAnimationFrame(rafId)
      running = false
      ro.disconnect()
      apiRef.current = null
    }
  }, [gpuReady])

  useEffect(() => {
    apiRef.current?.syncStrokes(strokes, canvasSize, seed)
  }, [strokes, canvasSize, seed])

  useEffect(() => {
    apiRef.current?.syncPen(penPreset, inkColor, specialInkId)
  }, [penPreset, inkColor, specialInkId])

  useEffect(() => {
    apiRef.current?.syncPaper(paperPreset)
  }, [paperPreset])

  useEffect(() => {
    apiRef.current?.syncQuality(qualityLevel)
  }, [qualityLevel])

  return (
    <>
      {!gpuReady && (
        <div className="ink-wait" aria-hidden="true">
          <div className="sheet-shimmer-bar sig-shimmer-bar" style={{ background: inkColor }} />
        </div>
      )}
      <canvas
        ref={webglRef}
        className="wet-canvas"
        style={{ display: backend === 'webgl' ? 'block' : 'none', opacity: gpuReady ? 1 : 0 }}
        aria-label="Wet ink doodle simulation canvas"
      />
      <canvas
        ref={svgRef}
        className="wet-canvas"
        style={{ display: backend === 'svg' ? 'block' : 'none' }}
        aria-label="Wet ink doodle SVG fallback canvas"
      />
    </>
  )
})

export default WetInkDoodleCanvas
