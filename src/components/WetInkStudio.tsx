import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Download, Droplets, Eraser, FastForward, FileCode2, FileText, MoreHorizontal, PenTool, RotateCcw, Sparkles, Type } from 'lucide-react'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { PEN_PRESETS, PEN_PRESET_KEYS } from '../vendor/wet-ink/presets/pen-presets.js'
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from '../vendor/wet-ink/presets/paper-presets.js'
import { WRITER_PREVIEWS } from '../data/writerPreviews'
import { QUALITY_LEVELS } from '../vendor/wet-ink/presets/quality-levels.js'
import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { SceneRenderer } from '../vendor/wet-ink/renderer/scene-renderer.js'
import { SvgScene } from '../vendor/wet-ink/renderer/svg/svg-scene.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { InkSimulation } from '../vendor/wet-ink/simulation/ink-simulation.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'
import { layOutHandwriting } from '../vendor/wet-ink/hand/handwriting.js'
import { LearnedHandwriting } from '../vendor/wet-ink/hand/learned-hands.js'
import { SAMPLES_PER_SECOND, bearDown, createTremor, performPaths, pressWith } from '../vendor/wet-ink/hand/pen-motion.js'
import { layOutExample } from '../vendor/wet-ink/hand/examples.js'
import { describePaper, exportPenSvg, strokeFromSegments, strokesFromPerformance } from '../vendor/wet-ink/export/pen-svg.js'
import {
  WET_INK_HANDOFF_KEY,
  WET_QUALITY_OPTIONS,
  detectDefaultWetQuality,
  downloadBlob,
  extractTransparentInk,
  snapshotCanvas2D,
  type WetInkHandoff,
  type WetQuality,
} from '../utils/wetInkExport'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'

type Mode = 'write' | 'draw'
type PopId = 'hand' | 'pen' | 'ink' | 'paper' | 'download'

const HANDS: Array<{ id: string; label: string; short: string }> = [
  { id: 'j323n', label: 'Flowing Signature', short: 'Signature' },
  { id: 'sam', label: 'Sam · Balanced', short: 'Sam' },
  { id: 'p8m7r', label: 'Classic Cursive', short: 'Classic' },
  { id: '26h2y', label: 'Slanted Script', short: 'Slanted' },
  { id: '6djta', label: 'Neat Print-Cursive', short: 'Print' },
  { id: 'v9xbz', label: 'Tall Expressive', short: 'Tall' },
  { id: 'own', label: 'Geometric Cursive', short: 'Geometric' },
]

const RULINGS: Array<{ id: string; label: string }> = [
  { id: 'none', label: 'Blank' },
  { id: 'lines', label: 'Lined' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
]

const QUICK_SAMPLES: Array<{ label: string; text: string; pen: string; paper: string; letterSize: number; hand: string }> = [
  {
    label: 'Signature',
    text: 'Clara Morgan',
    pen: 'Flex nib, iron gall',
    paper: 'Smooth notebook',
    letterSize: 9,
    hand: 'j323n',
  },
  {
    label: 'Teal sheen',
    text: 'Wet ink pools on the\nstroke edge and dries\nwith a subtle sheen.',
    pen: 'Teal, red sheen',
    paper: 'Cream office',
    letterSize: 6.5,
    hand: 'sam',
  },
  {
    label: 'Broad calligraphy',
    text: 'Craft takes a steady hand\nand honest paper.',
    pen: 'Broad stub, burgundy',
    paper: 'Antique laid',
    letterSize: 7.5,
    hand: 'p8m7r',
  },
  {
    label: 'White gel',
    text: 'Midnight note\nwritten in opaque gel',
    pen: 'Gel, white',
    paper: 'Navy',
    letterSize: 7,
    hand: '26h2y',
  },
]

const SIGNATURE_SAMPLES: Array<{ label: string; text: string; pen: string; paper: string; letterSize: number; hand: string }> = [
  {
    label: 'Executive Flex',
    text: 'Elena Vance',
    pen: 'Flex nib, iron gall',
    paper: 'Smooth notebook',
    letterSize: 9.5,
    hand: 'j323n',
  },
  {
    label: 'Classic Blue',
    text: 'Elena Vance',
    pen: 'Blue-black',
    paper: 'Smooth notebook',
    letterSize: 9.0,
    hand: 'p8m7r',
  },
  {
    label: 'Slanted Script',
    text: 'Elena Vance',
    pen: 'Wet nib, dark blue',
    paper: 'Smooth notebook',
    letterSize: 9.0,
    hand: '26h2y',
  },
  {
    label: 'Clean Print',
    text: 'Elena Vance',
    pen: 'Rollerball, black',
    paper: 'Smooth notebook',
    letterSize: 8.5,
    hand: '6djta',
  },
]

const INK_CHOICES = [
  { name: 'Teal', color: '#00aabf' },
  { name: 'Royal Blue', color: '#1d429c' },
  { name: 'Burgundy', color: '#7c1233' },
  { name: 'Iron Gall', color: '#2b2a33' },
  { name: 'Forest', color: '#2f7d4f' },
  { name: 'Violet', color: '#4b2a86' },
  { name: 'Ink Black', color: '#17171c' },
  { name: 'Orange', color: '#f25c05' },
  { name: 'White Gel', color: '#f6f5f0' },
]

interface WetController {
  mode: 'webgl' | 'svg'
  setParams: (patch: Record<string, unknown>, opts?: { restart?: boolean; rebuildPaper?: boolean; redraw?: boolean }) => void
  applyPenPreset: (presetName: string) => void
  applyPaperPreset: (presetName: string) => void
  applySample: (sample: { text: string; pen: string; paper: string; letterSize: number; hand: string }) => void
  setQuality: (nextQuality: WetQuality, fromUser?: boolean) => void
  setMode: (nextMode: Mode) => void
  replay: () => void
  dryNow: () => void
  clearSheet: () => void
  playCalligraphySample: () => void
  exportPng: (transparent: boolean) => void
  exportSvg: () => void
  destroy: () => void
}

function readInitialHandoff(): WetInkHandoff | null {
  if (typeof window === 'undefined') return null
  const params = new URLSearchParams(window.location.search)
  if (params.get('from') !== 'editor') return null
  try {
    const raw = sessionStorage.getItem(WET_INK_HANDOFF_KEY)
    window.history.replaceState(null, '', window.location.pathname)
    if (!raw) return null
    sessionStorage.removeItem(WET_INK_HANDOFF_KEY)
    const parsed = JSON.parse(raw) as WetInkHandoff
    return parsed && typeof parsed.text === 'string' && parsed.text.trim() ? parsed : null
  } catch {
    return null
  }
}

function PopSlider({
  label,
  valueText,
  min,
  max,
  step,
  value,
  onChange,
}: {
  label: string
  valueText: string
  min: number
  max: number
  step: number
  value: number
  onChange: (v: number) => void
}) {
  const fill = `${((value - min) / (max - min)) * 100}%`
  return (
    <label className="ri-slider">
      <span className="ri-slider-labels">
        <span>{label}</span>
        <span className="ri-slider-value">{valueText}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        style={{ '--fill': fill } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

export function WetInkStudio({ preset = 'calligraphy' }: { preset?: 'calligraphy' | 'signature' } = {}) {
  const isSignature = preset === 'signature'
  const handoffRef = useRef<WetInkHandoff | null | undefined>(undefined)
  if (handoffRef.current === undefined) {
    handoffRef.current = readInitialHandoff()
  }
  const initialHandoff = handoffRef.current
  const initialPenName =
    initialHandoff?.penPreset && PEN_PRESETS.some((p: { name: string }) => p.name === initialHandoff.penPreset)
      ? initialHandoff.penPreset
      : isSignature
        ? 'Flex nib, iron gall'
        : 'Teal, red sheen'
  const initialPaperName =
    initialHandoff?.paperPreset && PAPER_PRESETS.some((p: { name: string }) => p.name === initialHandoff.paperPreset)
      ? initialHandoff.paperPreset
      : isSignature
        ? 'Smooth notebook'
        : 'Cream office'
  const initialPenDefaults = PEN_PRESETS.find((p: { name: string }) => p.name === initialPenName)?.values ?? {}
  const initialPaperDefaults = PAPER_PRESETS.find((p: { name: string }) => p.name === initialPaperName)?.values ?? {}
  const initialRulingVal =
    initialHandoff?.ruling && RULINGS.some((r) => r.id === initialHandoff.ruling)
      ? initialHandoff.ruling
      : isSignature
        ? 'none'
        : (initialPaperDefaults.ruling ?? 'none')
  const initialHandId =
    initialHandoff?.hand && HANDS.some((h) => h.id === initialHandoff.hand) ? initialHandoff.hand : 'j323n'
  const initialTextVal = initialHandoff?.text ?? (isSignature ? 'Elena Vance' : 'Clara Morgan')
  const initialLetterSizeVal = initialHandoff
    ? initialTextVal.length > 40
      ? 6.0
      : 8.0
    : isSignature
      ? 9.5
      : 8.5
  const initialInkColorVal = initialHandoff?.inkColor || initialPenDefaults.inkColor || (isSignature ? '#2b2a33' : '#00aabf')
  const initialNibWidthVal = initialPenDefaults.nibWidth ?? 0.6
  const initialFlexVal = initialPenDefaults.flex ?? 0.5
  const defaultQualityRef = useRef<WetQuality | null>(null)
  if (defaultQualityRef.current === null) {
    defaultQualityRef.current = detectDefaultWetQuality()
  }

  const webglRef = useRef<HTMLCanvasElement>(null)
  const svgCanvasRef = useRef<HTMLCanvasElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const controllerRef = useRef<WetController | null>(null)
  const moreRef = useRef<HTMLDivElement>(null)

  const [tab, setTab] = useState<'text' | 'preview'>('preview')
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [backend, setBackend] = useState<'webgl' | 'svg'>('webgl')
  const [qualityLevel, setQualityLevel] = useState<WetQuality>(defaultQualityRef.current)
  const [mode, setMode] = useState<Mode>('write')
  const [docTitle, setDocTitle] = useState(initialHandoff?.title || (isSignature ? 'My Signature' : 'Wet Ink Sheet'))
  const [text, setText] = useState(initialTextVal)
  const [hand, setHand] = useState<string>(initialHandId)
  const [penPreset, setPenPreset] = useState<string>(initialPenName)
  const [paperPreset, setPaperPreset] = useState<string>(initialPaperName)
  const [ruling, setRuling] = useState<string>(initialRulingVal)
  const [inkColor, setInkColor] = useState<string>(initialInkColorVal)
  const [nibWidth, setNibWidth] = useState<number>(initialNibWidthVal)
  const [letterSize, setLetterSize] = useState<number>(initialLetterSizeVal)
  const [flex, setFlex] = useState<number>(initialFlexVal)
  const [speed, setSpeed] = useState<number>(1.45)
  const [statusNote, setStatusNote] = useState<string>('Starting wet ink simulation…')

  useEffect(() => {
    if (handoffRef.current) {
      toast('Loaded your letter in Wet Ink')
    }
  }, [])

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [moreOpen])

  useEffect(() => {
    const webglCanvas = webglRef.current
    const svgCanvas = svgCanvasRef.current
    if (!webglCanvas || !svgCanvas) return

    let disposed = false
    let gl: WebGL2RenderingContext | null = null
    try {
      const candidate = webglCanvas.getContext('webgl2', {
        antialias: false,
        alpha: false,
        preserveDrawingBuffer: false,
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

    const initialPen = PEN_PRESETS.find((p: { name: string }) => p.name === initialPenName)?.values ?? {}
    const initialPaper = PAPER_PRESETS.find((p: { name: string }) => p.name === initialPaperName)?.values ?? {}
    const settings: Record<string, any> = {
      ...DEFAULT_PARAMETERS,
      ...initialPaper,
      ...initialPen,
      inkColor: initialInkColorVal,
      text: initialTextVal,
      letters: initialHandId,
      letterSize: initialLetterSizeVal,
      slant: 14,
      ruling: initialRulingVal,
      speed: 1.45,
      zoom: 1,
      quality: defaultQualityRef.current ?? 'medium',
      calligraphy: false,
      variation: 0.75,
    }

    const simulation = activeMode === 'webgl' && gl ? new InkSimulation(gl) : null
    let redrawAll = true
    let needsDrawing = true
    let changedArea: any = null
    let userPickedQuality = false
    let activeFrames = 0
    let frameTimeEma = 16

    let rafId = 0
    let running = false
    let prev = 0

    let cssW = Math.max(1, canvas.clientWidth)
    let cssH = Math.max(1, canvas.clientHeight)

    const measurePage = () => {
      const w = Math.max(1, cssW)
      const h = Math.max(1, cssH)
      const aspect = w / h
      const width = Math.max(132, 95 * aspect)
      return { width, height: width / aspect }
    }

    let page = measurePage()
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

    let uiMode: Mode = 'write'
    let seed = 7
    let time = 0
    let playing = true
    let blank = false
    let activeExample: string | null = null
    let lastMedium = PENS[settings.pen]
    let currentMedium = lastMedium
    let performancePlan: any = { x: new Float32Array(0), y: new Float32Array(0), height: new Float32Array(0), pressure: new Float32Array(0), turn: new Float32Array(0), tools: [], duration: 0, highlightFrom: 0 }
    let tremor = createTremor(seed)
    let freehandStrokes: any[] = []
    let freehandClock = 0
    let freehandRun: any = null
    let pointerState: {
      down: boolean
      from: { x: number; y: number }
      vy: number
      bearing: number
      pressure: number
    } | null = null
    let replanTimer = 0
    let fitTimer = 0

    let renderer: SceneRenderer | null = null
    let svgScene: SvgScene | null = null

    const wake = () => {
      if (disposed || running) return
      running = true
      prev = performance.now()
      rafId = requestAnimationFrame(tick)
    }

    renderer =
      activeMode === 'webgl' && gl
        ? new SceneRenderer(gl, () => {
            redrawAll = true
            needsDrawing = true
            wake()
          })
        : null
    svgScene =
      activeMode === 'svg'
        ? new SvgScene(canvas, () => {
            redrawAll = true
            needsDrawing = true
            wake()
          })
        : null

    const learnedHandwriting = new LearnedHandwriting(() => {
      if (disposed || uiMode !== 'write' || activeExample || settings.letters === 'own') return
      restart(false)
    })

    const planPerformance = () => {
      let paths: any[] = []
      if (activeExample) {
        paths = layOutExample(activeExample, seed)
      } else if (uiMode === 'write' && !blank && String(settings.text || '').trim()) {
        if (settings.letters === 'own') {
          paths = layOutHandwriting(settings.text, settings, page, seed)
        } else {
          const learnedWords = learnedHandwriting.find(settings.text, settings.letters)
          paths = learnedWords ? layOutHandwriting(settings.text, settings, page, seed, learnedWords) : []
        }
      }
      performancePlan = performPaths(paths, settings, page, seed, { calligraphic: settings.calligraphy })
      tremor = createTremor(seed)
      svgScene?.setPlanned(performancePlan, settings)
      freehandStrokes = []
      freehandClock = 0
      freehandRun = null
    }

    const restart = (bumpSeed = true) => {
      if (bumpSeed) seed += 1
      clearTimeout(replanTimer)
      blank = uiMode === 'draw' && !activeExample
      svgScene?.reset()
      planPerformance()
      time = 0
      playing = true
      pointerState = null
      currentMedium = PENS[settings.pen]
      lastMedium = currentMedium
      simulation?.clear()
      redrawAll = true
      needsDrawing = true
      wake()
    }

    const putStrokeSegment = (fromX: number, fromY: number, toX: number, toY: number, span: number, pressure: number, turn = 0) => {
      if (freehandRun && span > 0) {
        freehandRun.segments.push({
          at: freehandClock,
          seconds: span,
          from: { x: fromX, y: fromY },
          to: { x: toX, y: toY },
          pressure,
          turn,
        })
        freehandClock += span
      }
      if (activeMode === 'svg' && svgScene) {
        if (pointerState) {
          svgScene.penDown({ x: fromX, y: fromY }, { x: toX, y: toY }, span, pressure, settings, currentMedium, turn)
        }
        return
      }
      if (!simulation) return
      const footprint = findFootprint(currentMedium, settings, pressure, turn)
      putPenDown(simulation, footprint, { x: fromX, y: fromY }, { x: toX, y: toY }, span, pressure)
    }

    const movePerformedPen = (dt: number) => {
      const end = Math.min(performancePlan.highlightFrom || performancePlan.duration, time + dt)
      if (!performancePlan.x?.length || time >= end) return
      currentMedium = PENS[settings.pen]
      const step = 1 / SAMPLES_PER_SECOND
      const readAt = (t: number) => {
        const pos = Math.min(performancePlan.x.length - 1.001, Math.max(0, t * SAMPLES_PER_SECOND))
        const idx = Math.floor(pos)
        const frac = pos - idx
        const shake = tremor(t, settings.tremor)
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
          seed,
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

    const applyQuality = (nextQuality: WetQuality, fromUser: boolean) => {
      if (fromUser) userPickedQuality = true
      if (settings.quality === nextQuality && !fromUser) return
      settings.quality = nextQuality
      setQualityLevel(nextQuality)
      if (simulation) {
        simulation.setSheet(page, QUALITY_LEVELS[nextQuality].detail)
        simulation.makePaper(settings)
      }
      resizeCanvas()
      redrawAll = true
      needsDrawing = true
      wake()
    }

    if (simulation) {
      simulation.setSheet(page, quality().detail)
      simulation.makePaper(settings)
    }
    resizeCanvas()
    planPerformance()
    drawFrame()
    setStatusNote(
      activeMode === 'webgl'
        ? 'WebGL2 wet-ink physics active, sleeps when dry'
        : 'SVG preview active, runs locally in your browser'
    )

    const toPagePoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * page.width,
        y: (0.5 - (clientY - rect.top) / Math.max(1, rect.height)) * page.height,
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0) return
      canvas.setPointerCapture(e.pointerId)
      const pt = toPagePoint(e.clientX, e.clientY)
      activeExample = null
      if (uiMode !== 'draw') {
        uiMode = 'draw'
        setMode('draw')
      }
      blank = false
      playing = true
      currentMedium = PENS[settings.pen]
      pointerState = {
        down: true,
        from: pt,
        vy: 0,
        bearing: 0,
        pressure: e.pointerType === 'pen' ? Math.max(0.08, e.pressure) : 0.45,
      }
      freehandClock = Math.max(freehandClock, performancePlan?.duration ?? 0)
      freehandRun = {
        start: freehandClock,
        settings: { ...settings },
        medium: currentMedium,
        segments: [],
      }
      freehandStrokes.push(freehandRun)
      wake()
    }

    const onPointerMove = (e: PointerEvent) => {
      if (!pointerState?.down) return
      const events = e.getCoalescedEvents?.() ?? []
      const batch = events.length ? events : [e]
      for (const ev of batch) {
        const pt = toPagePoint(ev.clientX, ev.clientY)
        const dx = pt.x - pointerState.from.x
        const dy = pt.y - pointerState.from.y
        const dist = Math.hypot(dx, dy)
        if (dist < 0.08) continue
        const span = Math.max(1 / 240, Math.min(0.04, dist / 95))
        pointerState.vy = dy / span
        pointerState.bearing = bearDown(pointerState.bearing, pointerState.vy, span)
        const targetP =
          ev.pointerType === 'pen'
            ? Math.max(0.08, ev.pressure)
            : pressWith(settings, pointerState.bearing * settings.downstrokes)
        pointerState.pressure += (targetP - pointerState.pressure) * Math.min(1, span * 45)
        putStrokeSegment(pointerState.from.x, pointerState.from.y, pt.x, pt.y, span, pointerState.pressure, 0)
        pointerState.from = pt
        needsDrawing = true
      }
      wake()
    }

    const onPointerUp = () => {
      if (pointerState) pointerState.down = false
      freehandRun = null
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)

    const ro = new ResizeObserver(() => {
      cssW = Math.max(1, canvas.clientWidth)
      cssH = Math.max(1, canvas.clientHeight)
      clearTimeout(fitTimer)
      fitTimer = window.setTimeout(() => {
        if (disposed) return
        const nextPage = measurePage()
        if (Math.abs(nextPage.width - page.width) + Math.abs(nextPage.height - page.height) >= 1) {
          page = nextPage
          if (simulation) {
            simulation.setSheet(page, quality().detail)
            simulation.makePaper(settings)
          }
          resizeCanvas()
          restart(false)
        } else {
          resizeCanvas()
          if (needsDrawing) wake()
        }
      }, 180)
    })
    ro.observe(canvas)

    function tick(now: number) {
      running = false
      rafId = 0
      if (disposed) return
      const rawDt = (now - prev) / 1000
      const dt = Math.min(rawDt, 0.05)
      prev = now

      let didSimWork = false
      if (playing) {
        const scaled = dt * (uiMode === 'draw' ? 1 : settings.speed)
        if (!blank && !pointerState?.down && time < (performancePlan.highlightFrom || performancePlan.duration)) {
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
            didSimWork = true
          }
        }
      }

      if (needsDrawing) {
        drawFrame()
      }

      if (didSimWork && !userPickedQuality && settings.quality === 'medium' && rawDt < 0.25) {
        activeFrames += 1
        frameTimeEma = frameTimeEma * 0.85 + rawDt * 1000 * 0.15
        if (activeFrames >= 18 && frameTimeEma > 38) {
          applyQuality('low', false)
        }
      }

      const targetEnd = performancePlan.highlightFrom || performancePlan.duration
      const stillWriting = playing && !blank && !pointerState?.down && time < targetEnd
      const stillWet =
        activeMode === 'webgl' && simulation
          ? simulation.wetAreas.length > 0 || simulation.stampCount > 0
          : Boolean(svgScene?.isAnimating)

      if (stillWriting || stillWet || Boolean(pointerState?.down) || needsDrawing) {
        wake()
      }
    }

    wake()

    controllerRef.current = {
      mode: activeMode,
      setParams(patch, opts = {}) {
        Object.assign(settings, patch)
        if (opts.rebuildPaper && simulation) {
          simulation.makePaper(settings)
          redrawAll = true
        }
        if (opts.redraw) {
          redrawAll = true
          svgScene?.setPlanned(performancePlan, settings)
        }
        if (opts.restart) {
          clearTimeout(replanTimer)
          replanTimer = window.setTimeout(() => {
            activeExample = null
            restart(false)
          }, 260)
        }
        needsDrawing = true
        wake()
      },
      applyPenPreset(presetName) {
        const preset = PEN_PRESETS.find((p: { name: string }) => p.name === presetName)
        if (!preset) return
        if (uiMode === 'draw' && simulation && simulation.stampCount > 0) {
          simulation.keepInk(settings, describeInkPhysics(settings), lastMedium.delivery(settings))
          redrawAll = true
        }
        for (const k of PEN_PRESET_KEYS) {
          settings[k] = preset.values[k] ?? DEFAULT_PARAMETERS[k]
        }
        currentMedium = PENS[settings.pen]
        lastMedium = currentMedium
        if (uiMode === 'write') restart(false)
        else {
          needsDrawing = true
          wake()
        }
      },
      applyPaperPreset(presetName) {
        const preset = PAPER_PRESETS.find((p: { name: string }) => p.name === presetName)
        if (!preset) return
        for (const k of PAPER_PRESET_KEYS) {
          settings[k] = preset.values[k] ?? DEFAULT_PARAMETERS[k]
        }
        simulation?.makePaper(settings)
        redrawAll = true
        svgScene?.setPlanned(performancePlan, settings)
        needsDrawing = true
        wake()
      },
      applySample(sample) {
        const penObj = PEN_PRESETS.find((p: { name: string }) => p.name === sample.pen)
        const paperObj = PAPER_PRESETS.find((p: { name: string }) => p.name === sample.paper)
        if (paperObj) {
          for (const k of PAPER_PRESET_KEYS) {
            settings[k] = paperObj.values[k] ?? DEFAULT_PARAMETERS[k]
          }
        }
        if (penObj) {
          for (const k of PEN_PRESET_KEYS) {
            settings[k] = penObj.values[k] ?? DEFAULT_PARAMETERS[k]
          }
        }
        settings.text = sample.text
        settings.letters = sample.hand
        settings.letterSize = sample.letterSize
        currentMedium = PENS[settings.pen]
        lastMedium = currentMedium
        activeExample = null
        uiMode = 'write'
        simulation?.makePaper(settings)
        restart(false)
      },
      setQuality(nextQuality, fromUser = true) {
        applyQuality(nextQuality, fromUser)
      },
      setMode(nextMode) {
        uiMode = nextMode
        activeExample = null
        if (nextMode === 'draw') {
          blank = true
          simulation?.clear()
          svgScene?.reset()
          redrawAll = true
          needsDrawing = true
          wake()
        } else {
          restart(false)
        }
      },
      replay() {
        restart(true)
      },
      dryNow() {
        if (activeMode === 'svg' && svgScene) {
          svgScene.seek(Infinity)
          drawFrame()
          return
        }
        if (!simulation) return
        const target = performancePlan.highlightFrom || performancePlan.duration
        while (!blank && time < target) {
          movePerformedPen(1 / 30)
          simulation.advance(1 / 30, 8, describeInkPhysics(settings), lastMedium.delivery(settings))
        }
        const physics = describeInkPhysics(settings)
        const delivery = lastMedium.delivery(settings)
        for (let i = 0; i < 45; i++) {
          if (!simulation.advance(0.4, 6, physics, delivery)) break
        }
        redrawAll = true
        drawFrame()
      },
      clearSheet() {
        activeExample = null
        blank = true
        time = 0
        freehandStrokes = []
        simulation?.clear()
        svgScene?.reset()
        redrawAll = true
        drawFrame()
      },
      playCalligraphySample() {
        activeExample = 'pelican'
        uiMode = 'write'
        setMode('write')
        restart(true)
      },
      exportPng(transparent) {
        drawFrame()
        const snap = snapshotCanvas2D(canvas)
        if (!transparent) {
          snap.toBlob((blob) => {
            if (blob) downloadBlob(blob, 'tackii-wet-ink.png')
            toast('Downloaded wet-ink PNG')
          }, 'image/png')
          return
        }
        const cropped = extractTransparentInk(snap)
        cropped.toBlob((blob) => {
          if (blob) downloadBlob(blob, 'tackii-signature.png')
          toast('Downloaded transparent signature PNG')
        }, 'image/png')
      },
      exportSvg() {
        const planned = strokesFromPerformance(performancePlan, settings)
        const free = freehandStrokes.map((s) => strokeFromSegments(s))
        const svgText = exportPenSvg({
          strokes: [...planned, ...free],
          page,
          paper: describePaper(settings),
        })
        downloadBlob(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), 'tackii-wet-ink.svg')
        toast('Downloaded SVG')
      },
      destroy() {
        disposed = true
        cancelAnimationFrame(rafId)
        running = false
        clearTimeout(replanTimer)
        clearTimeout(fitTimer)
        ro.disconnect()
        learnedHandwriting.worker?.terminate?.()
        canvas.removeEventListener('pointerdown', onPointerDown)
        canvas.removeEventListener('pointermove', onPointerMove)
        canvas.removeEventListener('pointerup', onPointerUp)
        canvas.removeEventListener('pointercancel', onPointerUp)
      },
    }

    return () => {
      controllerRef.current?.destroy()
      controllerRef.current = null
    }
  }, [])

  const pillProps = (id: PopId) => ({
    open: openPop === id,
    onOpenChange: (o: boolean) => setOpenPop(o ? id : null),
  })
  const pill = (label: string, value: ReactNode) => (
    <>
      <span className="ed-pill-label">{label}</span>
      <span className="ed-pill-value" style={{ minWidth: 0 }}>
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', display: 'inline-flex', alignItems: 'center', gap: 6, maxWidth: '100%' }}>
          {value}
        </span>
      </span>
      <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" style={{ flexShrink: 0 }} />
    </>
  )
  const handObj = HANDS.find((h) => h.id === hand) ?? HANDS[0]
  const handPreview = WRITER_PREVIEWS[handObj.id]
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0

  return (
    <div className="app-shell">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="wet-hero-title">
          <h1 id="wet-hero-title" className="ed-hero-title">
            {isSignature ? (
              <>
                Create a handwritten <span className="ed-hero-hand">signature</span> PNG
              </>
            ) : (
              <>
                Write with real <span className="ed-hero-hand">calligraphy</span> &amp; wet ink
              </>
            )}
          </h1>
          <p className="ed-hero-lede">
            {isSignature
              ? 'Type your name or sign freehand with realistic fountain pen ink, then export a clean transparent PNG for PDFs, email footers, and docs. Free, no account, runs in your browser.'
              : 'Type calligraphy, notes, or signatures, or draw freehand with live fountain pen flow, edge rimming, and paper fibers. Free, no account, runs in your browser.'}
          </p>
        </section>

        <section className="ed-card" aria-label={isSignature ? 'Handwritten Signature Studio' : 'Wet Ink Studio'}>
          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <FileText size={16} />
            </span>
            <div className="ed-doc">
              <div className="ed-doc-title-wrap">
                <input
                  type="text"
                  className="ed-doc-title-input"
                  value={docTitle}
                  maxLength={50}
                  aria-label="Sheet title"
                  size={Math.max(10, Math.min(28, docTitle.length + 1))}
                  onChange={(e) => setDocTitle(e.target.value)}
                />
              </div>
              <span className="ed-doc-meta">
                {backend === 'webgl'
                  ? `WebGL2 · ${WET_QUALITY_OPTIONS.find((q) => q.id === qualityLevel)?.label ?? 'Balanced'}`
                  : 'SVG'}{' '}
                · {mode === 'write' ? `${wordCount} words` : 'Freehand'}
              </span>
            </div>

            <div className="ed-top-actions" role="group" aria-label="Sheet actions">
              <Button tone="ghost" className="ed-top-secondary" onClick={() => controllerRef.current?.replay()}>
                Replay
              </Button>
              <Button tone="ghost" className="ed-top-secondary" onClick={() => controllerRef.current?.dryNow()}>
                Dry now
              </Button>
              <Button tone="ghost" className="ed-top-secondary" onClick={() => controllerRef.current?.clearSheet()}>
                Clear
              </Button>
              <Popover
                label="Download options"
                triggerClassName="ui-btn"
                triggerProps={{ 'data-tone': 'accent', 'data-size': 'md' }}
                trigger={
                  <>
                    <span className="ui-btn-icon" aria-hidden="true">
                      <Download size={14} strokeWidth={2.2} />
                    </span>
                    Download
                  </>
                }
                {...pillProps('download')}
              >
                <div className="tool-dl-menu">
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      controllerRef.current?.exportPng(true)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Droplets size={14} /> Transparent Signature PNG
                    </span>
                    <span className="tool-dl-sub">Paper removed &amp; auto-cropped</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      controllerRef.current?.exportPng(false)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Download size={14} /> Full Sheet PNG
                    </span>
                    <span className="tool-dl-sub">Includes paper texture &amp; ink sheen</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      controllerRef.current?.exportSvg()
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Vector SVG
                    </span>
                    <span className="tool-dl-sub">Stroke paths with timing &amp; pressure</span>
                  </button>
                </div>
              </Popover>

              <div className="topbar-more" ref={moreRef}>
                <button
                  type="button"
                  className="topbar-more-trigger"
                  aria-label="More actions"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={18} />
                </button>
                {moreOpen && (
                  <div className="topbar-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        controllerRef.current?.replay()
                      }}
                    >
                      <RotateCcw size={15} /> Replay
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        controllerRef.current?.dryNow()
                      }}
                    >
                      <FastForward size={15} /> Dry instantly
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        controllerRef.current?.clearSheet()
                      }}
                    >
                      <Eraser size={15} /> Clear sheet
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <ChipTrack
            label="Studio view"
            className="ed-tabs"
            value={tab}
            options={[
              { value: 'text', label: 'Controls' },
              { value: 'preview', label: 'Canvas' },
            ]}
            onChange={setTab}
          />

          <div className="ed-body" data-tab={tab}>
            <section className="ed-text" aria-label="Calligraphy input">
              <div className="ed-mode-tabs" role="tablist" aria-label="Input mode">
                <button
                  type="button"
                  role="tab"
                  className="ed-mode-tab"
                  aria-selected={mode === 'write'}
                  onClick={() => {
                    setMode('write')
                    controllerRef.current?.setMode('write')
                  }}
                >
                  <Type size={12} aria-hidden="true" /> Type / Sign
                </button>
                <button
                  type="button"
                  role="tab"
                  className="ed-mode-tab"
                  aria-selected={mode === 'draw'}
                  onClick={() => {
                    setMode('draw')
                    controllerRef.current?.setMode('draw')
                  }}
                >
                  <PenTool size={12} aria-hidden="true" /> Freehand Draw
                </button>
              </div>

              {mode === 'write' ? (
                <>
                  <textarea
                    className="ed-textarea"
                    aria-label={isSignature ? 'Type your name or initials' : 'Type calligraphy text or signature'}
                    value={text}
                    maxLength={240}
                    placeholder={isSignature ? 'Type your full name or initials…' : 'Type a name, calligraphy quote, or signature…'}
                    onChange={(e) => {
                      const val = e.target.value
                      setText(val)
                      controllerRef.current?.setParams({ text: val }, { restart: true })
                    }}
                  />
                  <div className="ed-doodle-chips" aria-label={isSignature ? 'Signature styles' : 'Quick presets'}>
                    {(isSignature ? SIGNATURE_SAMPLES : QUICK_SAMPLES).map((sample) => (
                      <button
                        key={sample.label}
                        type="button"
                        className="ed-doodle-chip"
                        aria-pressed={isSignature ? penPreset === sample.pen && hand === sample.hand : text === sample.text && penPreset === sample.pen}
                        onClick={() => {
                          const nextText = isSignature ? text.trim() || sample.text : sample.text
                          setText(nextText)
                          setHand(sample.hand)
                          setPenPreset(sample.pen)
                          setPaperPreset(sample.paper)
                          setLetterSize(sample.letterSize)
                          const penObj = PEN_PRESETS.find((p: { name: string }) => p.name === sample.pen)
                          const paperObj = PAPER_PRESETS.find((p: { name: string }) => p.name === sample.paper)
                          setRuling(paperObj?.values.ruling ?? 'none')
                          if (penObj) {
                            setInkColor(penObj.values.inkColor ?? '#1d429c')
                            setNibWidth(penObj.values.nibWidth ?? 0.6)
                            setFlex(penObj.values.flex ?? 0.5)
                          }
                          controllerRef.current?.applySample({ ...sample, text: nextText })
                        }}
                      >
                        {sample.label}
                      </button>
                    ))}
                    {!isSignature && (
                      <button
                        type="button"
                        className="ed-doodle-chip"
                        onClick={() => controllerRef.current?.playCalligraphySample()}
                      >
                        <Sparkles size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
                        Pelican calligraphy
                      </button>
                    )}
                  </div>
                </>
              ) : (
                <div className="ed-elem-panel">
                  <div className="tool-left-stack">
                    <p className="tool-left-note">
                      Click and drag (or use a stylus/finger) directly across the paper on the right to sign or draw
                      calligraphy strokes with live wet-ink pooling.
                    </p>
                    <PopSlider
                      label="Nib width"
                      valueText={`${nibWidth.toFixed(2)} mm`}
                      min={0.25}
                      max={2.4}
                      step={0.05}
                      value={nibWidth}
                      onChange={(v) => {
                        setNibWidth(v)
                        controllerRef.current?.setParams({ nibWidth: v })
                      }}
                    />
                    <PopSlider
                      label="Nib flex"
                      valueText={flex.toFixed(2)}
                      min={0}
                      max={1.4}
                      step={0.05}
                      value={flex}
                      onChange={(v) => {
                        setFlex(v)
                        controllerRef.current?.setParams({ flex: v })
                      }}
                    />
                    <div style={{ display: 'flex', gap: 8 }}>
                      <Button tone="ghost" onClick={() => controllerRef.current?.clearSheet()}>
                        Clear sheet
                      </Button>
                    </div>
                  </div>
                </div>
              )}

              {isSignature && (
                <div className="wet-sig-cta-row">
                  <Button tone="accent" size="md" className="wet-sig-cta-btn" onClick={() => controllerRef.current?.exportPng(true)}>
                    <span className="ui-btn-icon" aria-hidden="true">
                      <Droplets size={14} />
                    </span>
                    Save Transparent Signature PNG
                  </Button>
                </div>
              )}

              <div className="ed-text-foot">
                <span>{statusNote}</span>
              </div>
            </section>

            <section className="ed-preview" aria-label="Wet ink sheet preview">
              <div className="ed-settings" role="toolbar" aria-label="Pen and paper settings">
                <Popover
                  label="Writing hand"
                  triggerClassName="ed-pill ed-pill-hand"
                  trigger={pill(
                    'Hand',
                    handPreview ? (
                      <>
                        <svg className="ed-pill-hand-svg" viewBox={handPreview.viewBox} style={{ color: inkColor }} aria-hidden="true">
                          <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                            {handPreview.paths.map((d, idx) => (
                              <path key={idx} d={d} />
                            ))}
                          </g>
                        </svg>
                        <span className="ed-pill-hand-style">{handObj.short}</span>
                      </>
                    ) : (
                      handObj.short
                    )
                  )}
                  className="ed-popover"
                  {...pillProps('hand')}
                >
                  <Panel.Section title="Writing hand">
                    <div className="tool-pop-list">
                      {HANDS.map((h) => {
                        const hp = WRITER_PREVIEWS[h.id]
                        return (
                          <button
                            key={h.id}
                            type="button"
                            className="tool-pop-item wet-hand-item"
                            aria-pressed={hand === h.id}
                            onClick={() => {
                              setHand(h.id)
                              controllerRef.current?.setParams({ letters: h.id }, { restart: true })
                            }}
                          >
                            {hp && (
                              <svg className="wet-hand-svg" viewBox={hp.viewBox} style={{ color: inkColor }} aria-hidden="true">
                                <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                                  {hp.paths.map((d, idx) => (
                                    <path key={idx} d={d} />
                                  ))}
                                </g>
                              </svg>
                            )}
                            <span>{h.label}</span>
                          </button>
                        )
                      })}
                    </div>
                    <PopSlider
                      label="Letter height"
                      valueText={`${letterSize.toFixed(1)} mm`}
                      min={4.5}
                      max={14}
                      step={0.5}
                      value={letterSize}
                      onChange={(v) => {
                        setLetterSize(v)
                        controllerRef.current?.setParams({ letterSize: v }, { restart: true })
                      }}
                    />
                    <PopSlider
                      label="Writing speed"
                      valueText={`${speed.toFixed(2)}×`}
                      min={0.5}
                      max={3.0}
                      step={0.1}
                      value={speed}
                      onChange={(v) => {
                        setSpeed(v)
                        controllerRef.current?.setParams({ speed: v })
                      }}
                    />
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Pen and nib"
                  triggerClassName="ed-pill"
                  trigger={pill('Pen', penPreset)}
                  className="ed-popover"
                  {...pillProps('pen')}
                >
                  <Panel.Section title="Pen preset">
                    <div className="tool-pop-list">
                      {PEN_PRESETS.slice(0, 14).map((p: { name: string; values: Record<string, any> }) => {
                        const dotColor = p.values.highlightColor || p.values.inkColor || '#1d429c'
                        return (
                          <button
                            key={p.name}
                            type="button"
                            className="tool-pop-item"
                            aria-pressed={penPreset === p.name}
                            onClick={() => {
                              setPenPreset(p.name)
                              setInkColor(p.values.inkColor ?? '#1d429c')
                              setNibWidth(p.values.nibWidth ?? 0.6)
                              setFlex(p.values.flex ?? 0.5)
                              controllerRef.current?.applyPenPreset(p.name)
                            }}
                          >
                            <span className="tool-pop-dot" style={{ background: dotColor }} aria-hidden="true" />
                            <span>{p.name}</span>
                          </button>
                        )
                      })}
                    </div>
                    <PopSlider
                      label="Nib width"
                      valueText={`${nibWidth.toFixed(2)} mm`}
                      min={0.25}
                      max={2.4}
                      step={0.05}
                      value={nibWidth}
                      onChange={(v) => {
                        setNibWidth(v)
                        controllerRef.current?.setParams({ nibWidth: v }, { restart: mode === 'write' })
                      }}
                    />
                    <PopSlider
                      label="Nib flex"
                      valueText={flex.toFixed(2)}
                      min={0}
                      max={1.4}
                      step={0.05}
                      value={flex}
                      onChange={(v) => {
                        setFlex(v)
                        controllerRef.current?.setParams({ flex: v }, { restart: mode === 'write' })
                      }}
                    />
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Ink color"
                  triggerClassName="ed-pill"
                  trigger={pill(
                    'Ink',
                    <>
                      <span className="ed-pill-dot" style={{ background: inkColor }} aria-hidden="true" />
                      {INK_CHOICES.find((c) => c.color.toLowerCase() === inkColor.toLowerCase())?.name ?? 'Custom'}
                    </>
                  )}
                  className="ed-popover"
                  {...pillProps('ink')}
                >
                  <Panel.Section title="Ink color">
                    <div className="ri-swatches">
                      {INK_CHOICES.map((c) => (
                        <Swatch
                          key={c.name}
                          label={c.name}
                          color={c.color}
                          selected={inkColor.toLowerCase() === c.color.toLowerCase()}
                          onClick={() => {
                            setInkColor(c.color)
                            controllerRef.current?.setParams({ inkColor: c.color }, { redraw: true })
                          }}
                        />
                      ))}
                      <Swatch custom label="Custom ink color" onClick={() => colorInputRef.current?.click()} />
                      <input
                        ref={colorInputRef}
                        type="color"
                        className="ri-color-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={inkColor}
                        onChange={(e) => {
                          setInkColor(e.target.value)
                          controllerRef.current?.setParams({ inkColor: e.target.value }, { redraw: true })
                        }}
                      />
                    </div>
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Paper and ruling"
                  triggerClassName="ed-pill"
                  trigger={pill('Paper', paperPreset)}
                  className="ed-popover"
                  {...pillProps('paper')}
                >
                  <Panel.Section title="Paper surface">
                    <div className="tool-pop-list">
                      {PAPER_PRESETS.map((p: { name: string }) => (
                        <button
                          key={p.name}
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={paperPreset === p.name}
                          onClick={() => {
                            setPaperPreset(p.name)
                            controllerRef.current?.applyPaperPreset(p.name)
                          }}
                        >
                          <span>{p.name}</span>
                        </button>
                      ))}
                    </div>
                    <div className="ri-ideas" style={{ marginTop: 4 }} role="group" aria-label="Paper ruling">
                      {RULINGS.map((r) => (
                        <button
                          key={r.id}
                          type="button"
                          className="ri-idea"
                          aria-pressed={ruling === r.id}
                          onClick={() => {
                            setRuling(r.id)
                            controllerRef.current?.setParams({ ruling: r.id }, { redraw: true })
                          }}
                        >
                          {r.label}
                        </button>
                      ))}
                    </div>
                    {backend === 'webgl' && (
                      <div className="wet-quality-block">
                        <span className="wet-quality-label">Render quality</span>
                        <div className="ri-ideas" role="group" aria-label="Render quality">
                          {WET_QUALITY_OPTIONS.map((q) => (
                            <button
                              key={q.id}
                              type="button"
                              className="ri-idea"
                              aria-pressed={qualityLevel === q.id}
                              onClick={() => {
                                setQualityLevel(q.id)
                                controllerRef.current?.setQuality(q.id, true)
                              }}
                            >
                              {q.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </Panel.Section>
                </Popover>
              </div>

              <div className="tool-ed-stage">
                <div className="wet-canvas-frame">
                  <canvas
                    ref={webglRef}
                    className="wet-canvas"
                    style={{ display: backend === 'webgl' ? 'block' : 'none' }}
                    aria-label="Wet ink WebGL2 simulation canvas"
                  />
                  <canvas
                    ref={svgCanvasRef}
                    className="wet-canvas"
                    style={{ display: backend === 'svg' ? 'block' : 'none' }}
                    aria-label="Wet ink SVG preview canvas"
                  />
                </div>
              </div>
            </section>
          </div>
        </section>
      </div>
    </div>
  )
}
