import { useEffect, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, Copy, Dices, Download, Droplets, Eraser, FastForward, FileCode2, FileText, ImagePlus, MoreHorizontal, PenTool, RotateCcw, RotateCw, Trash2, Type, Undo2 } from 'lucide-react'
import {
  DEFAULT_INK_TRANSFORM,
  TEXT_FONT_OPTIONS,
  buildImageInkLayers,
  extractInkLayerWithBox,
  moveImageInkLayer,
  readImageFileAsDataUrl,
  renderTextLayerDataUrl,
  snapAngle,
  snapCenterPct,
  type CanvasImageItem,
  type CanvasTextData,
  type FrozenInkLayer,
  type InkTransform,
} from '../utils/canvasOverlays'
import { LayersPopover } from './ui/LayersPopover'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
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
  copyCanvasPngToClipboard,
  detectDefaultWetQuality,
  downloadBlob,
  snapshotCanvas2D,
  type WetInkHandoff,
  type WetQuality,
} from '../utils/wetInkExport'
import {
  SIGNATURE_INK_IDS,
  SIGNATURE_NIB_IDS,
  WET_NIB_PRESETS,
  WET_SPECIAL_INKS,
  WET_STANDARD_INKS,
  applyWetInkToSettings,
  applyWetNibToSettings,
  mapLegacyPenPreset,
} from '../utils/wetInkPresets'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'
import { WetNibPreview } from './WetNibPreview'
import { SheetZoom } from './ui/SheetZoom'

type PopId = 'hand' | 'pen' | 'ink' | 'paper' | 'download'

const HANDS: Array<{ id: string; label: string; short: string }> = [
  { id: 'own', label: 'Geometric Cursive', short: 'Geometric' },
  { id: 'j323n', label: 'Flowing Signature', short: 'Signature' },
  { id: 'sam', label: 'Sam · Balanced', short: 'Sam' },
  { id: 'p8m7r', label: 'Classic Cursive', short: 'Classic' },
  { id: '26h2y', label: 'Slanted Script', short: 'Slanted' },
  { id: '6djta', label: 'Neat Print-Cursive', short: 'Print' },
  { id: 'v9xbz', label: 'Tall Expressive', short: 'Tall' },
]

const RULINGS: Array<{ id: string; label: string }> = [
  { id: 'none', label: 'Blank' },
  { id: 'lines', label: 'Lined' },
  { id: 'dots', label: 'Dots' },
  { id: 'grid', label: 'Grid' },
]

const CALLIGRAPHY_RANDOM_PHRASES = [
  'Quiet morning light',
  'Craft takes time',
  'Steady hand,\nhonest paper.',
  'Ink meets paper',
  'Simple & true',
  'Stay curious',
  'Slow down,\nwrite it well.',
  'Made by hand',
  'Warm light,\nfresh page.',
  'Begin again',
]

interface WetController {
  mode: 'webgl' | 'svg'
  setParams: (patch: Record<string, unknown>, opts?: { restart?: boolean; rebuildPaper?: boolean; redraw?: boolean; immediate?: boolean }) => void
  applyNibPreset: (nibId: string) => void
  applyInk: (inkColor: string, specialInkId: string | null) => void
  applyPaperPreset: (presetName: string) => void
  setQuality: (nextQuality: WetQuality, fromUser?: boolean) => void
  setFreehand: (on: boolean) => void
  captureInkLayer: () => FrozenInkLayer | null
  getPaperBgUrl: () => string | null
  replay: () => void
  dryNow: () => void
  undoStroke: () => void
  clearSheet: () => void
  getRawSvg: () => string
  destroy: () => void
}

interface TextBoxPct {
  left: number
  top: number
  width: number
  height: number
}

interface WetCanvasSnapshot {
  images: CanvasImageItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  selectedId: 'ink' | string | null
}

const SPEED_OPTIONS: Array<{ value: '0.5' | '1' | '2'; label: string }> = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
]

function measureTextBoxPct(plan: any, p: { width: number; height: number }): TextBoxPct | null {
  const xs = plan?.x
  const ys = plan?.y
  const hs = plan?.height
  if (!xs?.length || !ys?.length || !hs?.length) return null
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (let i = 0; i < xs.length; i++) {
    if (hs[i] !== 0) continue
    const x = xs[i]
    const y = ys[i]
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }
  if (!Number.isFinite(minX)) return null
  const padMm = 3.6
  minX = Math.max(-p.width / 2, minX - padMm)
  maxX = Math.min(p.width / 2, maxX + padMm)
  minY = Math.max(-p.height / 2, minY - padMm)
  maxY = Math.min(p.height / 2, maxY + padMm)
  const left = (minX / p.width + 0.5) * 100
  const top = (0.5 - maxY / p.height) * 100
  const width = Math.max(4, ((maxX - minX) / p.width) * 100)
  const height = Math.max(4, ((maxY - minY) / p.height) * 100)
  return { left, top, width, height }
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

export function WetInkStudio({
  preset = 'calligraphy',
  embedded = false,
  initialInkColor,
}: {
  preset?: 'calligraphy' | 'signature'
  embedded?: boolean
  initialInkColor?: string
} = {}) {
  const isSignature = preset === 'signature'
  const handoffRef = useRef<WetInkHandoff | null | undefined>(undefined)
  if (handoffRef.current === undefined) {
    handoffRef.current = readInitialHandoff()
  }
  const initialHandoff = handoffRef.current
  const initialMapped = initialHandoff?.penPreset ? mapLegacyPenPreset(initialHandoff.penPreset) : null
  const initialNibId =
    initialHandoff?.nibId && WET_NIB_PRESETS.some((n) => n.id === initialHandoff.nibId)
      ? initialHandoff.nibId
      : (initialMapped?.nibId ?? (isSignature ? 'fountain-flex' : 'fountain-stub'))
  const initialSpecialInkId = isSignature ? null : (initialMapped ? initialMapped.specialInkId : null)
  const initialPaperName = isSignature
    ? 'Smooth notebook'
    : initialHandoff?.paperPreset && PAPER_PRESETS.some((p: { name: string }) => p.name === initialHandoff.paperPreset)
      ? initialHandoff.paperPreset
      : 'Cream office'
  const initialNibPreset = WET_NIB_PRESETS.find((n) => n.id === initialNibId) ?? WET_NIB_PRESETS[0]
  const initialPaperDefaults = PAPER_PRESETS.find((p: { name: string }) => p.name === initialPaperName)?.values ?? {}
  const initialRulingVal = isSignature
    ? 'none'
    : initialHandoff?.ruling && RULINGS.some((r) => r.id === initialHandoff.ruling)
      ? initialHandoff.ruling
      : (initialPaperDefaults.ruling ?? 'none')
  const initialHandId =
    initialHandoff?.hand && HANDS.some((h) => h.id === initialHandoff.hand)
      ? initialHandoff.hand
      : isSignature
        ? 'j323n'
        : 'own'
  const starterPhraseRef = useRef<string | null>(null)
  if (starterPhraseRef.current === null) {
    starterPhraseRef.current = isSignature
      ? ''
      : CALLIGRAPHY_RANDOM_PHRASES[Math.floor(Math.random() * CALLIGRAPHY_RANDOM_PHRASES.length)]
  }
  const initialTextVal = initialHandoff?.text ?? starterPhraseRef.current
  const initialLetterSizeVal =
    typeof initialHandoff?.letterSize === 'number'
      ? initialHandoff.letterSize
      : initialHandoff
        ? initialTextVal.length > 40
          ? 6.0
          : 8.0
        : isSignature
          ? 9.5
          : 8.5
  const initialSlantVal = typeof initialHandoff?.slant === 'number' ? initialHandoff.slant : 14
  const initialInkColorVal =
    initialHandoff?.inkColor || initialInkColor || initialMapped?.inkColor || (isSignature ? '#17171c' : '#00aabf')
  const initialNibWidthVal = initialNibPreset.nibWidth
  const initialFlexVal = initialNibPreset.flex
  const defaultQualityRef = useRef<WetQuality | null>(null)
  if (defaultQualityRef.current === null) {
    defaultQualityRef.current = detectDefaultWetQuality()
  }

  const webglRef = useRef<HTMLCanvasElement>(null)
  const svgCanvasRef = useRef<HTMLCanvasElement>(null)
  const stageScrollRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const overlayFileRef = useRef<HTMLInputElement>(null)
  const bgFileRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const inlineTextRef = useRef<HTMLTextAreaElement>(null)
  const controllerRef = useRef<WetController | null>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const pageRef = useRef<{ width: number; height: number }>({ width: 210, height: 118 })
  const blankPaperRef = useRef<HTMLCanvasElement | null>(null)
  const undoStackRef = useRef<WetCanvasSnapshot[]>([])
  const redoStackRef = useRef<WetCanvasSnapshot[]>([])
  const sliderSnapRef = useRef<WetCanvasSnapshot | null>(null)

  const [tab, setTab] = useState<'text' | 'preview'>('preview')
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [backend, setBackend] = useState<'webgl' | 'svg'>('webgl')
  const [qualityLevel, setQualityLevel] = useState<WetQuality>(defaultQualityRef.current)
  const [freehandOn, setFreehandOn] = useState<boolean>(isSignature)
  const [docTitle, setDocTitle] = useState(initialHandoff?.title || (isSignature ? 'My Signature' : 'Wet Ink Sheet'))
  const [text, setText] = useState(initialTextVal)
  const [hand, setHand] = useState<string>(initialHandId)
  const [nibId, setNibId] = useState<string>(initialNibId)
  const [specialInkId, setSpecialInkId] = useState<string | null>(initialSpecialInkId)
  const [paperPreset, setPaperPreset] = useState<string>(initialPaperName)
  const [ruling, setRuling] = useState<string>(initialRulingVal)
  const [bgMode, setBgMode] = useState<'paper' | 'transparent' | 'photo'>('paper')
  const [bgPhoto, setBgPhoto] = useState<{ src: string; name: string } | null>(null)
  const [paperBgUrl, setPaperBgUrl] = useState<string | null>(null)
  const [inkColor, setInkColor] = useState<string>(initialInkColorVal)
  const [nibWidth, setNibWidth] = useState<number>(initialNibWidthVal)
  const [letterSize, setLetterSize] = useState<number>(initialLetterSizeVal)
  const [flex, setFlex] = useState<number>(initialFlexVal)
  const [speedId, setSpeedId] = useState<'0.5' | '1' | '2'>('2')
  const [diceSpin, setDiceSpin] = useState(0)
  const [selectedId, setSelectedId] = useState<'ink' | string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [frozenInk, setFrozenInk] = useState<FrozenInkLayer | null>(null)
  const [inkTransform, setInkTransform] = useState<InkTransform>(DEFAULT_INK_TRANSFORM)
  const [inkHidden, setInkHidden] = useState(false)
  const [images, setImages] = useState<CanvasImageItem[]>([])
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false })
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null)
  const [textBoxPct, setTextBoxPct] = useState<TextBoxPct | null>(null)
  const [freehandCount, setFreehandCount] = useState(0)
  const [zoom, setZoom] = useState(1)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number } | null>(null)

  const bgModeRef = useRef(bgMode)
  bgModeRef.current = bgMode
  const frozenInkRef = useRef(frozenInk)
  frozenInkRef.current = frozenInk

  const unfreezeForRedraw = (clearSel = false) => {
    setFrozenInk(null)
    frozenInkRef.current = null
    setInkTransform(DEFAULT_INK_TRANSFORM)
    setInkHidden(false)
    if (clearSel) setSelectedId(null)
  }

  const ensureInkFrozen = (): FrozenInkLayer | null => {
    if (frozenInkRef.current) return frozenInkRef.current
    const snap = controllerRef.current?.captureInkLayer()
    if (!snap) return null
    frozenInkRef.current = snap
    setFrozenInk(snap)
    return snap
  }

  useEffect(() => {
    if (handoffRef.current) {
      toast('Loaded your letter in Wet Ink')
    }
  }, [])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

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

    const initialPaper = PAPER_PRESETS.find((p: { name: string }) => p.name === initialPaperName)?.values ?? {}
    const settings: Record<string, any> = {
      ...DEFAULT_PARAMETERS,
      ...initialPaper,
      text: initialTextVal,
      letters: initialHandId,
      letterSize: initialLetterSizeVal,
      slant: initialSlantVal,
      ruling: initialRulingVal,
      speed: 2,
      zoom: 1,
      quality: defaultQualityRef.current ?? 'medium',
      calligraphy: false,
      variation: 0.75,
      textOffsetMm: { x: 0, y: 0 },
    }
    applyWetInkToSettings(settings, initialInkColorVal, initialSpecialInkId)
    applyWetNibToSettings(settings, initialNibId, initialSpecialInkId)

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
    pageRef.current = page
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

    let freehandEnabled = isSignature
    let seed = typeof initialHandoff?.seed === 'number' ? initialHandoff.seed : 7
    let time = 0
    let playing = true
    let blank = !initialTextVal.trim()
    let activeSpecialInk: string | null = initialSpecialInkId
    let activeExample: string | null = null
    let lastMedium = PENS[settings.pen] ?? PENS['fountain-pen']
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
      if (disposed || activeExample || settings.letters === 'own') return
      restart(false)
    })

    const planPerformance = () => {
      let paths: any[] = []
      if (activeExample) {
        paths = layOutExample(activeExample, seed)
      } else if (!blank && String(settings.text || '').trim()) {
        if (settings.letters === 'own') {
          paths = layOutHandwriting(settings.text, settings, page, seed)
        } else {
          const learnedWords = learnedHandwriting.find(settings.text, settings.letters)
          paths = learnedWords ? layOutHandwriting(settings.text, settings, page, seed, learnedWords) : []
        }
      }
      if (!blank && paths.length && !activeExample) {
        const off = settings.textOffsetMm
        if (off && (off.x || off.y)) {
          for (let p = 0; p < paths.length; p++) {
            const xs = paths[p].xs
            const ys = paths[p].ys
            if (!xs || !ys) continue
            for (let k = 0; k < xs.length; k++) {
              xs[k] += off.x
              ys[k] += off.y
            }
          }
        }
      }
      performancePlan = performPaths(paths, settings, page, seed, { calligraphic: settings.calligraphy })
      setTextBoxPct(blank ? null : measureTextBoxPct(performancePlan, page))
      tremor = createTremor(seed)
      svgScene?.setPlanned(performancePlan, settings)
      freehandStrokes = []
      freehandClock = 0
      freehandRun = null
      setFreehandCount(0)
    }

    const captureBlankPaper = () => {
      if (activeMode !== 'webgl' || !simulation || !renderer) return
      simulation.clear()
      redrawAll = true
      drawFrame()
      const blankSnap = snapshotCanvas2D(canvas)
      blankPaperRef.current = blankSnap
      setPaperBgUrl(blankSnap.toDataURL('image/png'))
    }

    const restart = (bumpSeed = true) => {
      if (bumpSeed) seed += 1
      clearTimeout(replanTimer)
      blank = !activeExample && !String(settings.text || '').trim()
      svgScene?.reset()
      planPerformance()
      time = 0
      playing = true
      pointerState = null
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
      lastMedium = currentMedium
      captureBlankPaper()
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
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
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
    captureBlankPaper()
    planPerformance()
    drawFrame()

    const toPagePoint = (clientX: number, clientY: number) => {
      const rect = canvas.getBoundingClientRect()
      return {
        x: ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * page.width,
        y: (0.5 - (clientY - rect.top) / Math.max(1, rect.height)) * page.height,
      }
    }

    const onPointerDown = (e: PointerEvent) => {
      if (e.button !== 0 || !freehandEnabled) return
      canvas.setPointerCapture(e.pointerId)
      const pt = toPagePoint(e.clientX, e.clientY)
      activeExample = null
      blank = false
      playing = true
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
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
      if (freehandRun && freehandRun.segments.length === 0) {
        freehandStrokes.pop()
      }
      freehandRun = null
      setFreehandCount(freehandStrokes.length)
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
          pageRef.current = nextPage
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
        const animatingText = !blank && !pointerState?.down && time < (performancePlan.highlightFrom || performancePlan.duration)
        const scaled = dt * (animatingText ? settings.speed : 1)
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
      } else if (bgModeRef.current !== 'paper' && !frozenInkRef.current && (!blank || freehandStrokes.length > 0)) {
        const snap = extractInkLayerWithBox(snapshotCanvas2D(canvas), blankPaperRef.current)
        if (snap) {
          frozenInkRef.current = snap
          setFrozenInk(snap)
        }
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
          if (opts.immediate) {
            activeExample = null
            restart(false)
          } else {
            replanTimer = window.setTimeout(() => {
              activeExample = null
              restart(false)
            }, 260)
          }
        }
        needsDrawing = true
        wake()
      },
      applyNibPreset(nextNibId) {
        if (simulation && simulation.stampCount > 0) {
          simulation.keepInk(settings, describeInkPhysics(settings), lastMedium.delivery(settings))
          redrawAll = true
        }
        applyWetNibToSettings(settings, nextNibId, activeSpecialInk)
        currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
        lastMedium = currentMedium
        if ((activeExample || String(settings.text || '').trim()) && freehandStrokes.length === 0) {
          restart(false)
        } else {
          needsDrawing = true
          wake()
        }
      },
      applyInk(nextColor, nextSpecialId) {
        activeSpecialInk = nextSpecialId
        if (simulation && simulation.stampCount > 0) {
          simulation.keepInk(settings, describeInkPhysics(settings), lastMedium.delivery(settings))
        }
        applyWetInkToSettings(settings, nextColor, nextSpecialId)
        svgScene?.setPlanned(performancePlan, settings)
        if ((settings.pen === 'highlighter' || settings.pen === 'gel') && (activeExample || String(settings.text || '').trim()) && freehandStrokes.length === 0) {
          restart(false)
          return
        }
        redrawAll = true
        needsDrawing = true
        wake()
      },
      applyPaperPreset(presetName) {
        const preset = PAPER_PRESETS.find((p: { name: string }) => p.name === presetName)
        if (!preset) return
        for (const k of PAPER_PRESET_KEYS) {
          settings[k] = preset.values[k] ?? DEFAULT_PARAMETERS[k]
        }
        simulation?.makePaper(settings)
        if (simulation && renderer && blank && freehandStrokes.length === 0) {
          captureBlankPaper()
        } else if (simulation && renderer) {
          const prevInk = freehandStrokes.length === 0
          if (prevInk && (!blank || activeExample)) {
            captureBlankPaper()
            restart(false)
            return
          }
        }
        redrawAll = true
        svgScene?.setPlanned(performancePlan, settings)
        needsDrawing = true
        wake()
      },
      setQuality(nextQuality, fromUser = true) {
        applyQuality(nextQuality, fromUser)
      },
      setFreehand(on) {
        freehandEnabled = on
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
      undoStroke() {
        if (freehandStrokes.length === 0) return
        freehandStrokes.pop()
        setFreehandCount(freehandStrokes.length)
        freehandClock = 0
        simulation?.clear()
        svgScene?.reset()
        const hasPlanned = Boolean(activeExample || String(settings.text || '').trim())
        if (hasPlanned && performancePlan.x?.length) {
          blank = false
          time = 0
          if (activeMode === 'svg' && svgScene) {
            svgScene.setPlanned(performancePlan, settings)
            svgScene.seek(Infinity)
          } else if (simulation) {
            const target = performancePlan.highlightFrom || performancePlan.duration
            while (time < target) {
              movePerformedPen(1 / 30)
              simulation.advance(1 / 30, 8, describeInkPhysics(settings), lastMedium.delivery(settings))
            }
            if (freehandStrokes.length > 0) {
              const physics = describeInkPhysics(settings)
              const delivery = lastMedium.delivery(settings)
              simulation.advance(0.18, 4, physics, delivery)
              simulation.keepInk(settings, physics, delivery)
            }
          }
        }
        if (freehandStrokes.length === 0) {
          if (!hasPlanned) blank = true
          redrawAll = true
          drawFrame()
          return
        }
        blank = false
        for (let i = 0; i < freehandStrokes.length; i++) {
          const run = freehandStrokes[i]
          const runSettings = { ...run.settings }
          const med = PENS[runSettings.pen] ?? run.medium ?? PENS['fountain-pen']
          for (const seg of run.segments) {
            if (activeMode === 'svg' && svgScene) {
              svgScene.penDown(seg.from, seg.to, seg.seconds, seg.pressure, runSettings, med, seg.turn)
            } else if (simulation) {
              const fp = findFootprint(med, runSettings, seg.pressure, seg.turn)
              putPenDown(simulation, fp, seg.from, seg.to, seg.seconds, seg.pressure)
            }
            freehandClock = Math.max(freehandClock, seg.at + seg.seconds)
          }
          if (activeMode === 'webgl' && simulation) {
            simulation.advance(0.18, 4, describeInkPhysics(runSettings), med.delivery(runSettings))
            if (i < freehandStrokes.length - 1) {
              simulation.keepInk(runSettings, describeInkPhysics(runSettings), med.delivery(runSettings))
            }
          }
        }
        redrawAll = true
        drawFrame()
      },
      clearSheet() {
        activeExample = null
        blank = true
        time = 0
        settings.text = ''
        settings.textOffsetMm = { x: 0, y: 0 }
        setText('')
        setSelectedId(null)
        setFrozenInk(null)
        frozenInkRef.current = null
        setInkTransform(DEFAULT_INK_TRANSFORM)
        setTextBoxPct(null)
        performancePlan = { x: new Float32Array(0), y: new Float32Array(0), height: new Float32Array(0), pressure: new Float32Array(0), turn: new Float32Array(0), tools: [], duration: 0, highlightFrom: 0 }
        freehandStrokes = []
        freehandClock = 0
        setFreehandCount(0)
        simulation?.clear()
        svgScene?.reset()
        redrawAll = true
        drawFrame()
      },
      captureInkLayer() {
        if (blank && freehandStrokes.length === 0 && !activeExample) return null
        if (activeMode === 'svg' && svgScene) {
          svgScene.seek(Infinity)
          drawFrame()
        } else if (simulation) {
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
        }
        return extractInkLayerWithBox(snapshotCanvas2D(canvas), blankPaperRef.current)
      },
      getPaperBgUrl() {
        return blankPaperRef.current ? blankPaperRef.current.toDataURL('image/png') : null
      },
      getRawSvg() {
        const planned = strokesFromPerformance(performancePlan, settings)
        const free = freehandStrokes.map((s) => strokeFromSegments(s))
        return exportPenSvg({
          strokes: [...planned, ...free],
          page,
          paper: describePaper(settings),
        })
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
  const visibleNibs = isSignature
    ? WET_NIB_PRESETS.filter((n) => (SIGNATURE_NIB_IDS as readonly string[]).includes(n.id))
    : WET_NIB_PRESETS
  const visibleInks = isSignature
    ? WET_STANDARD_INKS.filter((c) => (SIGNATURE_INK_IDS as readonly string[]).includes(c.id))
    : WET_STANDARD_INKS
  const handObj = HANDS.find((h) => h.id === hand) ?? HANDS[0]
  const nibObj = WET_NIB_PRESETS.find((n) => n.id === nibId) ?? WET_NIB_PRESETS[0]
  const specialInkObj = !isSignature && specialInkId ? WET_SPECIAL_INKS.find((s) => s.id === specialInkId) ?? null : null
  const inkColorObj = WET_STANDARD_INKS.find((c) => c.color.toLowerCase() === inkColor.toLowerCase())
  const composeExportCanvas = async (transparentOnly: boolean): Promise<HTMLCanvasElement> => {
    const rect = frameRef.current?.getBoundingClientRect()
    const aspect = rect && rect.height > 0 ? rect.width / rect.height : pageRef.current.width / Math.max(1, pageRef.current.height)
    const expW = 2000
    const expH = Math.max(1, Math.round(expW / aspect))
    const out = document.createElement('canvas')
    out.width = expW
    out.height = expH
    const ctx = out.getContext('2d')!

    const loadImg = (src: string) =>
      new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => reject(new Error('Export image load failed'))
        im.src = src
      })

    if (!transparentOnly && bgMode === 'photo' && bgPhoto) {
      const bgIm = await loadImg(bgPhoto.src)
      const sc = Math.max(expW / bgIm.naturalWidth, expH / bgIm.naturalHeight)
      const dw = bgIm.naturalWidth * sc
      const dh = bgIm.naturalHeight * sc
      ctx.drawImage(bgIm, (expW - dw) / 2, (expH - dh) / 2, dw, dh)
    } else if (!transparentOnly && bgMode === 'paper') {
      const pUrl = paperBgUrl || controllerRef.current?.getPaperBgUrl()
      if (pUrl) {
        const bgIm = await loadImg(pUrl)
        ctx.drawImage(bgIm, 0, 0, expW, expH)
      }
    }

    const drawOverlay = async (imItem: CanvasImageItem) => {
      const im = await loadImg(imItem.src)
      const wPx = (imItem.widthPct / 100) * expW
      const hPx = wPx * (imItem.naturalHeight / Math.max(1, imItem.naturalWidth))
      const cx = (imItem.xPct / 100) * expW
      const cy = (imItem.yPct / 100) * expH
      ctx.save()
      ctx.globalAlpha = imItem.opacity
      ctx.translate(cx, cy)
      ctx.rotate((imItem.rotation * Math.PI) / 180)
      ctx.drawImage(im, -wPx / 2, -hPx / 2, wPx, hPx)
      ctx.restore()
    }

    for (const imItem of images.filter((i) => !i.hidden && i.zOrder === 'behind')) {
      await drawOverlay(imItem)
    }

    const inkSnap = inkHidden ? null : (frozenInkRef.current ?? controllerRef.current?.captureInkLayer() ?? null)
    if (inkSnap) {
      const box = inkSnap.boxPct
      const wPx = (box.width / 100) * expW * inkTransform.scale
      const hPx = (box.height / 100) * expH * inkTransform.scale
      const cx = ((box.left + box.width / 2 + inkTransform.dxPct) / 100) * expW
      const cy = ((box.top + box.height / 2 + inkTransform.dyPct) / 100) * expH
      ctx.save()
      ctx.globalAlpha = inkTransform.opacity
      ctx.translate(cx, cy)
      ctx.rotate((inkTransform.rotation * Math.PI) / 180)
      ctx.drawImage(inkSnap.canvas, -wPx / 2, -hPx / 2, wPx, hPx)
      ctx.restore()
    }

    for (const imItem of images.filter((i) => !i.hidden && i.zOrder === 'front')) {
      await drawOverlay(imItem)
    }

    if (transparentOnly) {
      const ic = out.getContext('2d', { willReadFrequently: true })!
      const idata = ic.getImageData(0, 0, expW, expH).data
      let x0 = expW
      let y0 = expH
      let x1 = -1
      let y1 = -1
      for (let y = 0; y < expH; y++) {
        for (let x = 0; x < expW; x++) {
          if (idata[(y * expW + x) * 4 + 3] > 10) {
            if (x < x0) x0 = x
            if (y < y0) y0 = y
            if (x > x1) x1 = x
            if (y > y1) y1 = y
          }
        }
      }
      if (x1 > x0 && y1 > y0) {
        const pad = 28
        const cx = Math.max(0, x0 - pad)
        const cy = Math.max(0, y0 - pad)
        const cw = Math.min(expW - cx, x1 - x0 + 1 + pad * 2)
        const ch = Math.min(expH - cy, y1 - y0 + 1 + pad * 2)
        const cropped = document.createElement('canvas')
        cropped.width = cw
        cropped.height = ch
        cropped.getContext('2d')!.drawImage(out, cx, cy, cw, ch, 0, 0, cw, ch)
        return cropped
      }
    }
    return out
  }

  const handleExportPng = async (transparentOnly: boolean) => {
    const out = await composeExportCanvas(transparentOnly)
    out.toBlob((blob) => {
      if (blob) {
        downloadBlob(
          blob,
          transparentOnly
            ? isSignature
              ? 'tackii-signature.png'
              : 'tackii-ink-transparent.png'
            : isSignature
              ? 'tackii-signature-sheet.png'
              : 'tackii-wet-ink.png'
        )
      }
      toast(transparentOnly ? 'Downloaded transparent PNG' : 'Downloaded sheet PNG')
    }, 'image/png')
  }

  const handleCopyPng = async () => {
    const out = await composeExportCanvas(true)
    const res = await copyCanvasPngToClipboard(out, isSignature ? 'tackii-signature.png' : 'tackii-ink-transparent.png')
    toast(res === 'clipboard' ? 'Copied transparent PNG to clipboard' : 'Downloaded transparent PNG')
  }

  const handleExportSvg = () => {
    const svgText = controllerRef.current?.getRawSvg() ?? ''
    if (!svgText) return
    downloadBlob(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), 'tackii-wet-ink.svg')
    toast('Downloaded SVG')
  }

  const handleOverlayFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const loaded = await readImageFileAsDataUrl(file)
    const item: CanvasImageItem = {
      id: `img-${Date.now().toString(36)}`,
      name: file.name,
      src: loaded.src,
      naturalWidth: loaded.width,
      naturalHeight: loaded.height,
      xPct: 50,
      yPct: 50,
      widthPct: 28,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
    }
    ensureInkFrozen()
    pushHistory()
    setImages((prev) => [...prev, item])
    setSelectedId(item.id)
    if (freehandOn) {
      setFreehandOn(false)
      controllerRef.current?.setFreehand(false)
    }
  }

  const handleBgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const loaded = await readImageFileAsDataUrl(file)
    ensureInkFrozen()
    setBgPhoto({ src: loaded.src, name: file.name })
    setBgMode('photo')
    setOpenPop(null)
  }

  const inkLabel = specialInkObj ? specialInkObj.label : inkColorObj ? inkColorObj.label : 'Custom'
  const handPreview = WRITER_PREVIEWS[handObj.id]
  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0
  const hasInk = Boolean(text.trim() || freehandCount > 0)
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const clampZoom = (v: number) => Math.max(0.6, Math.min(2, Math.round(v * 100) / 100))

  const canvasStateRef = useRef({
    images,
    inkTransform,
    inkHidden,
    selectedId,
    freehandOn,
    freehandCount,
    hasInk,
  })
  canvasStateRef.current = {
    images,
    inkTransform,
    inkHidden,
    selectedId,
    freehandOn,
    freehandCount,
    hasInk,
  }

  const captureCanvasSnapshot = (): WetCanvasSnapshot => {
    const cur = canvasStateRef.current
    return {
      images: cur.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
      })),
      inkTransform: { ...cur.inkTransform },
      inkHidden: cur.inkHidden,
      selectedId: cur.selectedId,
    }
  }

  const pushHistory = (snap: WetCanvasSnapshot = captureCanvasSnapshot()) => {
    undoStackRef.current = [...undoStackRef.current, snap].slice(-40)
    redoStackRef.current = []
  }

  const restoreSnapshot = (snap: WetCanvasSnapshot) => {
    const tDiff =
      Math.abs(snap.inkTransform.dxPct - DEFAULT_INK_TRANSFORM.dxPct) > 0.01 ||
      Math.abs(snap.inkTransform.dyPct - DEFAULT_INK_TRANSFORM.dyPct) > 0.01 ||
      Math.abs(snap.inkTransform.scale - DEFAULT_INK_TRANSFORM.scale) > 0.005 ||
      Math.abs(snap.inkTransform.rotation - DEFAULT_INK_TRANSFORM.rotation) > 0.05 ||
      Math.abs(snap.inkTransform.opacity - DEFAULT_INK_TRANSFORM.opacity) > 0.005
    if (snap.inkHidden || tDiff) {
      ensureInkFrozen()
    }
    setEditingTextId(null)
    setImages(
      snap.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
      }))
    )
    setInkTransform({ ...snap.inkTransform })
    setInkHidden(snap.inkHidden)
    setSelectedId(snap.selectedId)
  }

  useEffect(() => {
    if (!editingTextId) return
    requestAnimationFrame(() => {
      inlineTextRef.current?.focus()
      inlineTextRef.current?.select()
    })
  }, [editingTextId])

  useEffect(() => {
    if (editingTextId && selectedId !== editingTextId) {
      setEditingTextId(null)
    }
  }, [selectedId, editingTextId])

  const handleAddTextLayer = () => {
    ensureInkFrozen()
    pushHistory()
    const textData: CanvasTextData = { text: 'New text', color: inkColor, font: 'hand' }
    const rendered = renderTextLayerDataUrl(textData)
    const widthPct = Math.max(14, Math.min(42, Math.round((rendered.width / 1200) * 100)))
    const item: CanvasImageItem = {
      id: `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      kind: 'text',
      textData,
      name: 'New text',
      src: rendered.src,
      naturalWidth: rendered.width,
      naturalHeight: rendered.height,
      xPct: 50,
      yPct: isSignature ? 76 : 50,
      widthPct,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
      hidden: false,
    }
    if (freehandOn) {
      setFreehandOn(false)
      controllerRef.current?.setFreehand(false)
    }
    setImages((prev) => [...prev, item])
    setSelectedId(item.id)
    setEditingTextId(item.id)
  }

  const updateTextLayer = (id: string, patch: Partial<CanvasTextData>, recordHistory = false) => {
    if (recordHistory) pushHistory()
    setImages((prev) =>
      prev.map((im) => {
        if (im.id !== id || im.kind !== 'text' || !im.textData) return im
        const nextData: CanvasTextData = { ...im.textData, ...patch }
        const rendered = renderTextLayerDataUrl(nextData)
        const nextWPct = Math.max(8, Math.min(90, im.widthPct * (rendered.width / Math.max(1, im.naturalWidth))))
        const firstLine = nextData.text.trim().split('\n')[0] || 'Text'
        return {
          ...im,
          name: firstLine,
          textData: nextData,
          src: rendered.src,
          naturalWidth: rendered.width,
          naturalHeight: rendered.height,
          widthPct: nextWPct,
        }
      })
    )
  }

  const handleUndo = () => {
    const cur = canvasStateRef.current
    if (cur.freehandOn && cur.freehandCount > 0) {
      controllerRef.current?.undoStroke()
      return
    }
    const prev = undoStackRef.current.pop()
    if (prev) {
      redoStackRef.current = [...redoStackRef.current, captureCanvasSnapshot()].slice(-40)
      restoreSnapshot(prev)
      return
    }
    if (cur.freehandCount > 0) {
      controllerRef.current?.undoStroke()
    }
  }

  const handleRedo = () => {
    const next = redoStackRef.current.pop()
    if (!next) return
    undoStackRef.current = [...undoStackRef.current, captureCanvasSnapshot()].slice(-40)
    restoreSnapshot(next)
  }

  const handleDuplicateSelected = () => {
    const cur = canvasStateRef.current
    if (cur.selectedId && cur.selectedId !== 'ink') {
      const imgItem = cur.images.find((im) => im.id === cur.selectedId)
      if (!imgItem) return
      pushHistory()
      const copy: CanvasImageItem = {
        ...imgItem,
        textData: imgItem.textData ? { ...imgItem.textData } : undefined,
        id: `${imgItem.kind === 'text' ? 'txt' : 'img'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        xPct: Math.min(88, imgItem.xPct + 4),
        yPct: Math.min(88, imgItem.yPct + 4),
        hidden: false,
      }
      setImages((prev) => [...prev, copy])
      setSelectedId(copy.id)
      toast(imgItem.kind === 'text' ? 'Duplicated text' : 'Duplicated image')
      return
    }
    if (cur.selectedId === 'ink' || (!cur.selectedId && cur.hasInk)) {
      const snap = ensureInkFrozen()
      if (!snap) return
      const box = snap.boxPct
      const t = cur.inkTransform
      const wPct = Math.max(8, Math.min(95, box.width * t.scale))
      const cxPct = Math.min(88, box.left + box.width / 2 + t.dxPct + 4)
      const cyPct = Math.min(88, box.top + box.height / 2 + t.dyPct + 4)
      pushHistory()
      const copy: CanvasImageItem = {
        id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        name: isSignature ? 'Signature copy' : 'Ink copy',
        src: snap.canvas.toDataURL('image/png'),
        naturalWidth: snap.canvas.width,
        naturalHeight: snap.canvas.height,
        xPct: cxPct,
        yPct: cyPct,
        widthPct: wPct,
        rotation: t.rotation,
        opacity: t.opacity,
        zOrder: 'front',
        hidden: false,
      }
      if (cur.freehandOn) {
        setFreehandOn(false)
        controllerRef.current?.setFreehand(false)
      }
      setImages((prev) => [...prev, copy])
      setSelectedId(copy.id)
      toast(isSignature ? 'Duplicated signature' : 'Duplicated ink layer')
    }
  }

  const shortcutHandlersRef = useRef({
    undo: handleUndo,
    redo: handleRedo,
    duplicate: handleDuplicateSelected,
    deleteSelected: () => {
      const id = canvasStateRef.current.selectedId
      if (!id || id === 'ink') return
      pushHistory()
      setImages((prev) => prev.filter((im) => im.id !== id))
      setSelectedId(null)
    },
  })
  shortcutHandlersRef.current = {
    undo: handleUndo,
    redo: handleRedo,
    duplicate: handleDuplicateSelected,
    deleteSelected: () => {
      const id = canvasStateRef.current.selectedId
      if (!id || id === 'ink') return
      pushHistory()
      setImages((prev) => prev.filter((im) => im.id !== id))
      setSelectedId(null)
    },
  }

  useEffect(() => {
    const el = stageScrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      setZoom(clampZoom(zoomRef.current * Math.exp(-e.deltaY * 0.0025)))
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const active = document.activeElement as HTMLElement | null
      const tag = (active?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || active?.isContentEditable) return
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return

      const sel = canvasStateRef.current.selectedId
      if (e.key === 'Escape') {
        if (sel) setSelectedId(null)
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel && sel !== 'ink') {
        e.preventDefault()
        shortcutHandlersRef.current.deleteSelected()
        return
      }
      const mod = e.ctrlKey || e.metaKey
      if (!mod || e.altKey) return
      const key = e.key.toLowerCase()
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) shortcutHandlersRef.current.redo()
        else shortcutHandlersRef.current.undo()
      } else if (key === 'y') {
        e.preventDefault()
        shortcutHandlersRef.current.redo()
      } else if (key === 'd') {
        e.preventDefault()
        shortcutHandlersRef.current.duplicate()
      } else if (e.key === '=' || e.key === '+') {
        e.preventDefault()
        setZoom(clampZoom(zoomRef.current + 0.15))
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        setZoom(clampZoom(zoomRef.current - 0.15))
      } else if (e.key === '0') {
        e.preventDefault()
        setZoom(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  const studioBody = (
    <>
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
                  ? `${WET_QUALITY_OPTIONS.find((q) => q.id === qualityLevel)?.label ?? 'Balanced'} ink`
                  : 'Standard ink'}
                {isSignature ? ' · Signature Pad' : ''}
                {wordCount > 0 ? ` · ${wordCount} words` : ''}
                {freehandCount > 0 ? ` · ${freehandCount} drawn` : ''}
              </span>
            </div>

            <div className="ed-top-actions" role="group" aria-label="Sheet actions">
              <Button
                tone="ghost"
                className="ed-top-secondary"
                onClick={() => {
                  unfreezeForRedraw(false)
                  controllerRef.current?.replay()
                }}
              >
                Replay
              </Button>
              <Button tone="ghost" className="ed-top-secondary" onClick={() => controllerRef.current?.dryNow()}>
                Dry now
              </Button>
              <Button
                tone="ghost"
                className="ed-top-secondary"
                onClick={() => {
                  unfreezeForRedraw(true)
                  controllerRef.current?.clearSheet()
                }}
              >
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
                      void handleExportPng(true)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Droplets size={14} /> {isSignature ? 'Transparent Signature PNG' : 'Transparent Ink PNG'}
                    </span>
                    <span className="tool-dl-sub">Paper removed &amp; auto-cropped</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleCopyPng()
                    }}
                  >
                    <span className="tool-dl-title">
                      <Copy size={14} /> Copy Transparent PNG
                    </span>
                    <span className="tool-dl-sub">Ready to paste into Docs, Figma, or Canva</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleExportPng(false)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Download size={14} /> Full Sheet PNG
                    </span>
                    <span className="tool-dl-sub">Includes background photo, paper &amp; overlays</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      handleExportSvg()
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
                        unfreezeForRedraw(false)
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
                        unfreezeForRedraw(true)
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
            <section className="ed-text" aria-label={isSignature ? 'Signature input' : 'Calligraphy input'}>
              <div className="wet-freehand-bar">
                <button
                  type="button"
                  className="wet-freehand-toggle"
                  aria-pressed={freehandOn}
                  onClick={() => {
                    const next = !freehandOn
                    setFreehandOn(next)
                    if (next) {
                      unfreezeForRedraw(true)
                      if (bgMode !== 'paper') setBgMode('paper')
                    }
                    controllerRef.current?.setFreehand(next)
                  }}
                >
                  <PenTool size={12} aria-hidden="true" />
                  <span>Freehand</span>
                  <span className="wet-freehand-pill">{freehandOn ? 'On' : 'Off'}</span>
                </button>
                <Button
                  tone="ghost"
                  size="sm"
                  disabled={freehandCount === 0}
                  onClick={() => {
                    unfreezeForRedraw(false)
                    controllerRef.current?.undoStroke()
                  }}
                >
                  <span className="ui-btn-icon" aria-hidden="true">
                    <Undo2 size={13} />
                  </span>
                  Undo
                </Button>
                <Button
                  tone="ghost"
                  size="sm"
                  onClick={handleAddTextLayer}
                >
                  <span className="ui-btn-icon" aria-hidden="true">
                    <Type size={13} />
                  </span>
                  Text
                </Button>
                <Button
                  tone="ghost"
                  size="sm"
                  onClick={() => overlayFileRef.current?.click()}
                >
                  <span className="ui-btn-icon" aria-hidden="true">
                    <ImagePlus size={13} />
                  </span>
                  Image
                </Button>
                <input ref={overlayFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleOverlayFile} />
                <input ref={bgFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleBgFile} />
              </div>

              {(() => {
                const selectedTextItem =
                  selectedId && selectedId !== 'ink'
                    ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
                    : null
                return (
                  <>
                    {selectedTextItem && (
                      <div className="ed-elem-bar">
                        <span className="ed-elem-badge">
                          <Type size={13} aria-hidden="true" />
                          <span>Text box</span>
                        </span>
                        <div className="ed-elem-actions">
                          <button
                            type="button"
                            className="ed-elem-action"
                            onClick={() => {
                              setSelectedId(null)
                              setEditingTextId(null)
                            }}
                          >
                            Main text
                          </button>
                          <button
                            type="button"
                            className="ed-elem-icon is-danger"
                            aria-label="Delete text box"
                            title="Delete text box"
                            onClick={() => {
                              pushHistory()
                              setImages((prev) => prev.filter((x) => x.id !== selectedTextItem.id))
                              setSelectedId(null)
                              setEditingTextId(null)
                            }}
                          >
                            <Trash2 size={14} aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    )}
                    <textarea
                      ref={textareaRef}
                      className="ed-textarea"
                      aria-label={
                        selectedTextItem
                          ? 'Edit selected text box'
                          : isSignature
                            ? 'Optional typed name or initials'
                            : 'Type calligraphy text'
                      }
                      value={selectedTextItem ? selectedTextItem.textData!.text : text}
                      maxLength={240}
                      placeholder={
                        selectedTextItem
                          ? 'Type words for this text box…'
                          : isSignature
                            ? 'Draw on the pad or type your name here…'
                            : 'Type a word, quote, or note…'
                      }
                      onFocus={() => {
                        if (selectedTextItem) {
                          sliderSnapRef.current = captureCanvasSnapshot()
                        }
                      }}
                      onChange={(e) => {
                        const val = e.target.value
                        if (selectedTextItem) {
                          if (sliderSnapRef.current) {
                            pushHistory(sliderSnapRef.current)
                            sliderSnapRef.current = null
                          }
                          updateTextLayer(selectedTextItem.id, { text: val })
                          return
                        }
                        setText(val)
                        unfreezeForRedraw(false)
                        controllerRef.current?.setParams({ text: val }, { restart: true })
                      }}
                      onBlur={() => {
                        if (selectedTextItem && !selectedTextItem.textData?.text.trim()) {
                          updateTextLayer(selectedTextItem.id, { text: 'Text' })
                        }
                      }}
                    />
                  </>
                )
              })()}

              {isSignature && (
                <div className="wet-sig-cta-row">
                  <Button tone="accent" size="md" className="wet-sig-cta-btn" onClick={() => void handleExportPng(true)}>
                    <span className="ui-btn-icon" aria-hidden="true">
                      <Droplets size={14} />
                    </span>
                    Save Transparent PNG
                  </Button>
                </div>
              )}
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
                              unfreezeForRedraw(false)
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
                      max={16}
                      step={0.5}
                      value={letterSize}
                      onChange={(v) => {
                        setLetterSize(v)
                        unfreezeForRedraw(false)
                        controllerRef.current?.setParams({ letterSize: v }, { restart: true })
                      }}
                    />
                  </Panel.Section>
                </Popover>

                <button
                  type="button"
                  className="ed-pill ed-pill-dice"
                  title="Random handwriting style"
                  aria-label="Random hand"
                  onClick={() => {
                    const pool = HANDS.filter((h) => h.id !== hand)
                    const pick = pool[Math.floor(Math.random() * pool.length)] ?? HANDS[0]
                    setHand(pick.id)
                    setDiceSpin((k) => k + 1)
                    unfreezeForRedraw(false)
                    controllerRef.current?.setParams({ letters: pick.id }, { restart: true, immediate: true })
                  }}
                >
                  <Dices key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                </button>

                <Popover
                  label="Pen and nib"
                  triggerClassName="ed-pill"
                  trigger={pill('Pen', nibObj.label)}
                  className="ed-popover"
                  {...pillProps('pen')}
                >
                  <Panel.Section title={isSignature ? 'Signature nib' : 'Nib hardware'}>
                    <div className="tool-pop-list">
                      {visibleNibs.map((n) => (
                        <button
                          key={n.id}
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={nibId === n.id}
                          onClick={() => {
                            setNibId(n.id)
                            setNibWidth(n.nibWidth)
                            setFlex(n.flex)
                            unfreezeForRedraw(false)
                            controllerRef.current?.applyNibPreset(n.id)
                          }}
                        >
                          <WetNibPreview nibId={n.id} color={inkColor} />
                          <span>{n.label}</span>
                        </button>
                      ))}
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
                        unfreezeForRedraw(false)
                        controllerRef.current?.setParams({ nibWidth: v }, { restart: Boolean(text.trim()) && freehandCount === 0 })
                      }}
                    />
                    {!isSignature && (
                      <PopSlider
                        label="Nib flex"
                        valueText={flex.toFixed(2)}
                        min={0}
                        max={1.4}
                        step={0.05}
                        value={flex}
                        onChange={(v) => {
                          setFlex(v)
                          unfreezeForRedraw(false)
                          controllerRef.current?.setParams({ flex: v }, { restart: Boolean(text.trim()) && freehandCount === 0 })
                        }}
                      />
                    )}
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Ink color and finish"
                  triggerClassName="ed-pill"
                  trigger={pill(
                    'Ink',
                    <>
                      <span
                        className="ed-pill-dot"
                        style={{ background: specialInkObj ? specialInkObj.swatch : inkColor }}
                        aria-hidden="true"
                      />
                      {inkLabel}
                    </>
                  )}
                  className="ed-popover"
                  {...pillProps('ink')}
                >
                  <Panel.Section title={isSignature ? 'Signature ink' : 'Ink & finishes'}>
                    {!isSignature && <div className="tool-ink-section-label">Standard inks</div>}
                    <div className="ri-swatches">
                      {visibleInks.map((c) => (
                        <Swatch
                          key={c.id}
                          label={c.label}
                          color={c.color}
                          selected={specialInkId === null && inkColor.toLowerCase() === c.color.toLowerCase()}
                          onClick={() => {
                            setInkColor(c.color)
                            setSpecialInkId(null)
                            unfreezeForRedraw(false)
                            controllerRef.current?.applyInk(c.color, null)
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
                          unfreezeForRedraw(false)
                          controllerRef.current?.applyInk(e.target.value, specialInkId)
                        }}
                      />
                    </div>
                    {!isSignature && (
                      <>
                        <div className="tool-ink-section-label">Special wet finishes</div>
                        <div className="tool-pop-list">
                          {WET_SPECIAL_INKS.map((sp) => {
                            const active = specialInkId === sp.id
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                className="tool-pop-item"
                                aria-pressed={active}
                                onClick={() => {
                                  const nextSpecial = active ? null : sp.id
                                  setSpecialInkId(nextSpecial)
                                  unfreezeForRedraw(false)
                                  controllerRef.current?.applyInk(inkColor, nextSpecial)
                                }}
                              >
                                <span className="tool-pop-dot" style={{ background: sp.swatch }} aria-hidden="true" />
                                <span>{sp.label}</span>
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </Panel.Section>
                </Popover>

                {!isSignature ? (
                  <Popover
                    label="Paper, backdrop and ruling"
                    triggerClassName="ed-pill"
                    trigger={pill(
                      'Paper',
                      bgMode === 'transparent' ? 'Transparent' : bgMode === 'photo' ? 'Photo' : paperPreset
                    )}
                    className="ed-popover"
                    {...pillProps('paper')}
                  >
                    <Panel.Section title="Paper &amp; background">
                      <div className="tool-pop-list">
                        {PAPER_PRESETS.map((p: { name: string }) => (
                          <button
                            key={p.name}
                            type="button"
                            className="tool-pop-item"
                            aria-pressed={bgMode === 'paper' && paperPreset === p.name}
                            onClick={() => {
                              setBgMode('paper')
                              setPaperPreset(p.name)
                              unfreezeForRedraw(false)
                              controllerRef.current?.applyPaperPreset(p.name)
                            }}
                          >
                            <span>{p.name}</span>
                          </button>
                        ))}
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'transparent'}
                          onClick={() => {
                            ensureInkFrozen()
                            setBgMode('transparent')
                          }}
                        >
                          <span>Transparent (checkerboard)</span>
                        </button>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'photo'}
                          onClick={() => bgFileRef.current?.click()}
                        >
                          <span>{bgPhoto ? 'Replace background photo…' : 'Upload photo background…'}</span>
                        </button>
                        {bgPhoto && (
                          <button
                            type="button"
                            className="tool-pop-item"
                            onClick={() => {
                              setBgPhoto(null)
                              setBgMode('paper')
                            }}
                          >
                            <span>Remove uploaded photo</span>
                          </button>
                        )}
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
                              unfreezeForRedraw(false)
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
                          <ChipTrack
                            variant="segment"
                            label="Render quality"
                            value={qualityLevel}
                            onChange={(next) => {
                              setQualityLevel(next)
                              unfreezeForRedraw(false)
                              controllerRef.current?.setQuality(next, true)
                            }}
                            options={WET_QUALITY_OPTIONS.map((q) => ({ value: q.id, label: q.label }))}
                          />
                        </div>
                      )}
                    </Panel.Section>
                  </Popover>
                ) : (
                  <Popover
                    label="Backdrop"
                    triggerClassName="ed-pill"
                    trigger={pill(
                      'Backdrop',
                      bgMode === 'transparent' ? 'Clear' : bgMode === 'photo' ? 'Photo' : 'Paper'
                    )}
                    className="ed-popover"
                    {...pillProps('paper')}
                  >
                    <Panel.Section title="Signature backdrop">
                      <div className="tool-pop-list">
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'paper'}
                          onClick={() => setBgMode('paper')}
                        >
                          <span>Paper</span>
                        </button>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'transparent'}
                          onClick={() => {
                            ensureInkFrozen()
                            setBgMode('transparent')
                          }}
                        >
                          <span>Transparent (checkerboard)</span>
                        </button>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'photo'}
                          onClick={() => bgFileRef.current?.click()}
                        >
                          <span>{bgPhoto ? 'Replace background photo…' : 'Upload photo background…'}</span>
                        </button>
                        {bgPhoto && (
                          <button
                            type="button"
                            className="tool-pop-item"
                            onClick={() => {
                              setBgPhoto(null)
                              setBgMode('paper')
                            }}
                          >
                            <span>Remove uploaded photo</span>
                          </button>
                        )}
                      </div>
                    </Panel.Section>
                  </Popover>
                )}

                <div className="ed-speed-group" role="group" aria-label="Writing speed">
                  <span className="ed-speed-label">Speed</span>
                  <ChipTrack
                    variant="segment"
                    className="ed-speed-track"
                    label="Writing speed"
                    value={speedId}
                    onChange={(next) => {
                      setSpeedId(next)
                      controllerRef.current?.setParams({ speed: Number(next) })
                    }}
                    options={SPEED_OPTIONS}
                  />
                </div>
              </div>

              <div
                className="tool-ed-stage"
                onClick={() => {
                  setSelectedId(null)
                  setEditingTextId(null)
                }}
              >
                <div ref={stageScrollRef} className="tool-stage-scroll">
                  <div
                    ref={frameRef}
                    className={`wet-canvas-frame${!freehandOn ? ' is-type-mode' : ''}${hasInk ? ' has-ink' : ''}${bgMode === 'transparent' ? ' bg-checker' : ''}`}
                    style={
                      zoom === 1
                        ? undefined
                        : {
                            width: `${Math.round(zoom * 100)}%`,
                            height: `${Math.round(zoom * 100)}%`,
                            maxWidth: 'none',
                            maxHeight: 'none',
                            flexShrink: 0,
                          }
                    }
                    onClick={(e) => {
                      e.stopPropagation()
                      if (freehandOn) return
                      const baseBox = frozenInk?.boxPct ?? textBoxPct
                      if (!baseBox) {
                        setSelectedId(null)
                        return
                      }
                      const rect = frameRef.current?.getBoundingClientRect()
                      if (!rect) return
                      const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                      const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
                      const cx = baseBox.left + baseBox.width / 2 + inkTransform.dxPct
                      const cy = baseBox.top + baseBox.height / 2 + inkTransform.dyPct
                      const hw = (baseBox.width * inkTransform.scale) / 2
                      const hh = (baseBox.height * inkTransform.scale) / 2
                      const inBox =
                        xPct >= cx - hw - 5 &&
                        xPct <= cx + hw + 5 &&
                        yPct >= cy - hh - 6 &&
                        yPct <= cy + hh + 6
                      if (inBox) {
                        ensureInkFrozen()
                        setSelectedId('ink')
                      } else {
                        setSelectedId(null)
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (!freehandOn) {
                        setTab('text')
                        requestAnimationFrame(() => textareaRef.current?.focus())
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      if (!freehandOn && (frozenInk || textBoxPct)) {
                        ensureInkFrozen()
                        setSelectedId((prev) => prev ?? 'ink')
                      }
                      setCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 220),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                      })
                    }}
                  >
                    {bgMode === 'photo' && bgPhoto && (
                      <img
                        className="wet-bg-layer"
                        src={bgPhoto.src}
                        alt=""
                        aria-hidden="true"
                        style={{ objectFit: 'cover' }}
                      />
                    )}
                    {bgMode === 'paper' && frozenInk && paperBgUrl && (
                      <img className="wet-bg-layer" src={paperBgUrl} alt="" aria-hidden="true" />
                    )}

                    <canvas
                      ref={webglRef}
                      className="wet-canvas"
                      style={{
                        display: backend === 'webgl' ? 'block' : 'none',
                        opacity: frozenInk || inkHidden || bgMode !== 'paper' ? 0 : 1,
                        pointerEvents: freehandOn && !frozenInk && !inkHidden && bgMode === 'paper' ? 'auto' : 'none',
                      }}
                      aria-label="Wet ink simulation canvas"
                    />
                    <canvas
                      ref={svgCanvasRef}
                      className="wet-canvas"
                      style={{
                        display: backend === 'svg' ? 'block' : 'none',
                        opacity: frozenInk || inkHidden || bgMode !== 'paper' ? 0 : 1,
                        pointerEvents: freehandOn && !frozenInk && !inkHidden && bgMode === 'paper' ? 'auto' : 'none',
                      }}
                      aria-label="Wet ink preview canvas"
                    />

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'behind')
                      .map((im) => (
                        <img
                          key={im.id}
                          className="wet-img-layer is-behind"
                          src={im.src}
                          alt={im.name}
                          draggable={false}
                          style={{
                            left: `${im.xPct}%`,
                            top: `${im.yPct}%`,
                            width: `${im.widthPct}%`,
                            transform: `translate(-50%, -50%) rotate(${im.rotation}deg)`,
                            opacity: editingTextId === im.id ? 0 : im.opacity,
                            cursor: freehandOn ? undefined : 'grab',
                            pointerEvents: freehandOn ? 'none' : 'auto',
                          }}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn) setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn && im.kind === 'text') {
                              setSelectedId(im.id)
                              setEditingTextId(im.id)
                            }
                          }}
                        />
                      ))}

                    {frozenInk && !inkHidden && (
                      <img
                        className="wet-ink-layer"
                        src={frozenInk.dataUrl}
                        alt=""
                        draggable={false}
                        style={{
                          left: `${frozenInk.boxPct.left + frozenInk.boxPct.width / 2 + inkTransform.dxPct}%`,
                          top: `${frozenInk.boxPct.top + frozenInk.boxPct.height / 2 + inkTransform.dyPct}%`,
                          width: `${frozenInk.boxPct.width * inkTransform.scale}%`,
                          height: `${frozenInk.boxPct.height * inkTransform.scale}%`,
                          transform: `translate(-50%, -50%) rotate(${inkTransform.rotation}deg)`,
                          transformOrigin: 'center center',
                          opacity: inkTransform.opacity,
                          cursor: freehandOn ? undefined : 'grab',
                          pointerEvents: freehandOn ? 'none' : 'auto',
                        }}
                        onClick={(e) => {
                          e.stopPropagation()
                          if (!freehandOn) setSelectedId('ink')
                        }}
                        onPointerDown={(e) => {
                          if (freehandOn || e.button !== 0 || !frameRef.current) return
                          e.preventDefault()
                          e.stopPropagation()
                          setSelectedId('ink')
                          const rect = frameRef.current.getBoundingClientRect()
                          const startClientX = e.clientX
                          const startClientY = e.clientY
                          const startDx = inkTransform.dxPct
                          const startDy = inkTransform.dyPct
                          const box = frozenInk.boxPct
                          const baseCx = box.left + box.width / 2
                          const baseCy = box.top + box.height / 2
                          const onMove = (m: PointerEvent) => {
                            const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                            const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                            const sx = snapCenterPct(baseCx + startDx + dxPct)
                            const sy = snapCenterPct(baseCy + startDy + dyPct)
                            setSnapGuides({ x: sx.snapped, y: sy.snapped })
                            setInkTransform((prev) => ({
                              ...prev,
                              dxPct: sx.value - baseCx,
                              dyPct: sy.value - baseCy,
                            }))
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                            setSnapGuides({ x: false, y: false })
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }}
                      />
                    )}

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'front')
                      .map((im) => (
                        <img
                          key={im.id}
                          className="wet-img-layer is-front"
                          src={im.src}
                          alt={im.name}
                          draggable={false}
                          style={{
                            left: `${im.xPct}%`,
                            top: `${im.yPct}%`,
                            width: `${im.widthPct}%`,
                            transform: `translate(-50%, -50%) rotate(${im.rotation}deg)`,
                            opacity: editingTextId === im.id ? 0 : im.opacity,
                            cursor: freehandOn ? undefined : 'grab',
                            pointerEvents: freehandOn ? 'none' : 'auto',
                          }}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn) setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn && im.kind === 'text') {
                              setSelectedId(im.id)
                              setEditingTextId(im.id)
                            }
                          }}
                        />
                      ))}

                    {isSignature && (
                      <div className="sig-baseline" aria-hidden="true">
                        <span className="sig-baseline-rule" />
                      </div>
                    )}

                    {snapGuides.x && <div className="canva-snap-x" aria-hidden="true" />}
                    {snapGuides.y && <div className="canva-snap-y" aria-hidden="true" />}

                    {!freehandOn &&
                      selectedId === 'ink' &&
                      !inkHidden &&
                      (() => {
                        const baseBox = frozenInk?.boxPct ?? textBoxPct
                        if (!baseBox) return null
                        const cxPct = baseBox.left + baseBox.width / 2 + inkTransform.dxPct
                        const cyPct = baseBox.top + baseBox.height / 2 + inkTransform.dyPct
                        const wPct = baseBox.width * inkTransform.scale
                        const hPct = baseBox.height * inkTransform.scale
                        const isDirty =
                          Math.abs(inkTransform.dxPct) > 0.05 ||
                          Math.abs(inkTransform.dyPct) > 0.05 ||
                          Math.abs(inkTransform.scale - 1) > 0.01 ||
                          Math.abs(inkTransform.rotation) > 0.1 ||
                          inkTransform.opacity < 0.99

                        const startInkDrag = (ev: React.PointerEvent, mode: 'move' | 'resize' | 'rotate') => {
                          if (ev.button !== 0 || !frameRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const snap = ensureInkFrozen()
                          const liveBox = snap?.boxPct ?? baseBox
                          const rect = frameRef.current.getBoundingClientRect()
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startT = { ...inkTransform }
                          const liveBaseCx = liveBox.left + liveBox.width / 2
                          const liveBaseCy = liveBox.top + liveBox.height / 2
                          const curCxPct = liveBaseCx + startT.dxPct
                          const curCyPct = liveBaseCy + startT.dyPct
                          const centerPxX = rect.left + (curCxPct / 100) * rect.width
                          const centerPxY = rect.top + (curCyPct / 100) * rect.height
                          const startDist = Math.hypot(startClientX - centerPxX, startClientY - centerPxY)

                          const onMove = (m: PointerEvent) => {
                            moved = true
                            if (mode === 'move') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                              const sx = snapCenterPct(curCxPct + dxPct)
                              const sy = snapCenterPct(curCyPct + dyPct)
                              setSnapGuides({ x: sx.snapped, y: sy.snapped })
                              setInkTransform((prev) => ({
                                ...prev,
                                dxPct: sx.value - liveBaseCx,
                                dyPct: sy.value - liveBaseCy,
                              }))
                            } else if (mode === 'resize') {
                              const distNow = Math.hypot(m.clientX - centerPxX, m.clientY - centerPxY)
                              const nextScale = Math.max(0.35, Math.min(3.0, startT.scale * (distNow / Math.max(14, startDist))))
                              setInkTransform((prev) => ({ ...prev, scale: nextScale }))
                            } else {
                              const rawDeg = (Math.atan2(m.clientY - centerPxY, m.clientX - centerPxX) * 180) / Math.PI - 90
                              const angle = snapAngle(rawDeg)
                              setRotatingDeg(angle)
                              setInkTransform((prev) => ({ ...prev, rotation: angle }))
                            }
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                            setSnapGuides({ x: false, y: false })
                            setRotatingDeg(null)
                            if (moved) pushHistory(startSnap)
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }

                        const placeAbove = cyPct - hPct / 2 > 14
                        const barTopPct = placeAbove
                          ? Math.max(4, cyPct - hPct / 2 - 2)
                          : Math.min(94, cyPct + hPct / 2 + 8)

                        return (
                          <>
                            <div
                              className="wet-select-box"
                              style={{
                                left: `${cxPct}%`,
                                top: `${cyPct}%`,
                                width: `${wPct}%`,
                                height: `${hPct}%`,
                                transform: `translate(-50%, -50%) rotate(${inkTransform.rotation}deg)`,
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => startInkDrag(e, 'move')}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                setCtxMenu({
                                  x: Math.min(e.clientX, window.innerWidth - 220),
                                  y: Math.min(e.clientY, window.innerHeight - 280),
                                })
                              }}
                            >
                              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                                <button
                                  key={corner}
                                  type="button"
                                  className="wet-select-handle"
                                  data-corner={corner}
                                  aria-label="Resize handwriting"
                                  onPointerDown={(e) => startInkDrag(e, 'resize')}
                                />
                              ))}
                              <div className="canva-rotate-stem" aria-hidden="true" />
                              <button
                                type="button"
                                className="canva-rotate-handle"
                                aria-label="Rotate handwriting"
                                title="Drag to tilt"
                                onPointerDown={(e) => startInkDrag(e, 'rotate')}
                              >
                                <RotateCw size={12} strokeWidth={2.3} />
                                {rotatingDeg !== null && (
                                  <span className="canva-angle-badge">
                                    {rotatingDeg > 0 ? `+${rotatingDeg}` : rotatingDeg}°
                                  </span>
                                )}
                              </button>
                            </div>
                            <div
                              className="canva-float-bar"
                              style={{
                                left: `${Math.max(18, Math.min(82, cxPct))}%`,
                                top: `${barTopPct}%`,
                                transform: placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                              onMouseDown={(e) => e.stopPropagation()}
                            >
                              {inkTransform.rotation !== 0 && (
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    pushHistory()
                                    setInkTransform((t) => ({ ...t, rotation: 0 }))
                                  }}
                                >
                                  0°
                                </button>
                              )}
                              <button
                                type="button"
                                className="canva-float-btn"
                                onClick={() => {
                                  ensureInkFrozen()
                                  pushHistory()
                                  setInkTransform((t) => ({ ...t, dxPct: 0, dyPct: 0 }))
                                }}
                              >
                                Center
                              </button>
                              <label className="canva-float-btn" title="Ink opacity">
                                <span>{Math.round(inkTransform.opacity * 100)}%</span>
                                <input
                                  type="range"
                                  min={0.2}
                                  max={1}
                                  step={0.05}
                                  value={inkTransform.opacity}
                                  aria-label="Ink opacity"
                                  style={{ width: 46, accentColor: 'var(--accent)', cursor: 'pointer' }}
                                  onPointerDown={() => {
                                    sliderSnapRef.current = captureCanvasSnapshot()
                                  }}
                                  onChange={(e) => {
                                    ensureInkFrozen()
                                    if (sliderSnapRef.current) {
                                      pushHistory(sliderSnapRef.current)
                                      sliderSnapRef.current = null
                                    }
                                    setInkTransform((t) => ({ ...t, opacity: Number(e.target.value) }))
                                  }}
                                />
                              </label>
                              {isDirty && (
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    pushHistory()
                                    setInkTransform(DEFAULT_INK_TRANSFORM)
                                  }}
                                >
                                  Reset
                                </button>
                              )}
                            </div>
                          </>
                        )
                      })()}

                    {!freehandOn &&
                      selectedId &&
                      selectedId !== 'ink' &&
                      (() => {
                        const imgItem = images.find((im) => im.id === selectedId)
                        if (!imgItem) return null

                        const startImgDrag = (ev: React.PointerEvent, mode: 'move' | 'resize' | 'rotate') => {
                          if (ev.button !== 0 || !frameRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const rect = frameRef.current.getBoundingClientRect()
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startItem = { ...imgItem }
                          const centerPxX = rect.left + (startItem.xPct / 100) * rect.width
                          const centerPxY = rect.top + (startItem.yPct / 100) * rect.height
                          const startDist = Math.hypot(startClientX - centerPxX, startClientY - centerPxY)

                          const onMove = (m: PointerEvent) => {
                            moved = true
                            if (mode === 'move') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                              const sx = snapCenterPct(startItem.xPct + dxPct)
                              const sy = snapCenterPct(startItem.yPct + dyPct)
                              setSnapGuides({ x: sx.snapped, y: sy.snapped })
                              setImages((prev) =>
                                prev.map((x) =>
                                  x.id === imgItem.id ? { ...x, xPct: sx.value, yPct: sy.value } : x
                                )
                              )
                            } else if (mode === 'resize') {
                              const distNow = Math.hypot(m.clientX - centerPxX, m.clientY - centerPxY)
                              const nextW = Math.max(6, Math.min(95, startItem.widthPct * (distNow / Math.max(14, startDist))))
                              setImages((prev) =>
                                prev.map((x) => (x.id === imgItem.id ? { ...x, widthPct: nextW } : x))
                              )
                            } else {
                              const rawDeg = (Math.atan2(m.clientY - centerPxY, m.clientX - centerPxX) * 180) / Math.PI - 90
                              const angle = snapAngle(rawDeg)
                              setRotatingDeg(angle)
                              setImages((prev) =>
                                prev.map((x) => (x.id === imgItem.id ? { ...x, rotation: angle } : x))
                              )
                            }
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                            setSnapGuides({ x: false, y: false })
                            setRotatingDeg(null)
                            if (moved) pushHistory(startSnap)
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }

                        const approxHPct =
                          imgItem.widthPct *
                          (imgItem.naturalHeight / Math.max(1, imgItem.naturalWidth)) *
                          (pageRef.current.width / Math.max(1, pageRef.current.height))
                        const placeAbove = imgItem.yPct - approxHPct / 2 > 14
                        const barTopPct = placeAbove
                          ? Math.max(4, imgItem.yPct - approxHPct / 2 - 2)
                          : Math.min(94, imgItem.yPct + approxHPct / 2 + 8)

                        return (
                          <>
                            <div
                              className="wet-select-box"
                              style={{
                                left: `${imgItem.xPct}%`,
                                top: `${imgItem.yPct}%`,
                                width: `${imgItem.widthPct}%`,
                                aspectRatio: `${imgItem.naturalWidth} / ${imgItem.naturalHeight}`,
                                transform: `translate(-50%, -50%) rotate(${imgItem.rotation}deg)`,
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => {
                                e.stopPropagation()
                                if (imgItem.kind === 'text') setEditingTextId(imgItem.id)
                              }}
                              onPointerDown={(e) => {
                                if (imgItem.kind === 'text' && editingTextId === imgItem.id) return
                                startImgDrag(e, 'move')
                              }}
                            >
                              {imgItem.kind === 'text' && editingTextId === imgItem.id && imgItem.textData && (
                                <textarea
                                  ref={inlineTextRef}
                                  className="canva-text-inline-input"
                                  aria-label="Edit floating text"
                                  value={imgItem.textData.text}
                                  style={{
                                    color: imgItem.textData.color,
                                    fontFamily:
                                      (TEXT_FONT_OPTIONS.find((f) => f.id === imgItem.textData?.font) ??
                                        TEXT_FONT_OPTIONS[0]).family,
                                    fontSize: `${Math.max(15, Math.min(26, Math.round(imgItem.widthPct * 0.72)))}px`,
                                    fontWeight: imgItem.textData.font === 'hand' ? 700 : imgItem.textData.font === 'sans' ? 600 : 500,
                                  }}
                                  onClick={(e) => e.stopPropagation()}
                                  onPointerDown={(e) => e.stopPropagation()}
                                  onFocus={() => {
                                    sliderSnapRef.current = captureCanvasSnapshot()
                                  }}
                                  onChange={(e) => {
                                    if (sliderSnapRef.current) {
                                      pushHistory(sliderSnapRef.current)
                                      sliderSnapRef.current = null
                                    }
                                    updateTextLayer(imgItem.id, { text: e.target.value })
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Escape' || ((e.ctrlKey || e.metaKey) && e.key === 'Enter')) {
                                      e.preventDefault()
                                      e.stopPropagation()
                                      if (!imgItem.textData?.text.trim()) {
                                        updateTextLayer(imgItem.id, { text: 'Text' })
                                      }
                                      setEditingTextId(null)
                                    }
                                  }}
                                  onBlur={() => {
                                    if (!imgItem.textData?.text.trim()) {
                                      updateTextLayer(imgItem.id, { text: 'Text' })
                                    }
                                    setEditingTextId(null)
                                  }}
                                />
                              )}
                              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                                <button
                                  key={corner}
                                  type="button"
                                  className="wet-select-handle"
                                  data-corner={corner}
                                  aria-label="Resize image"
                                  onPointerDown={(e) => startImgDrag(e, 'resize')}
                                />
                              ))}
                              <div className="canva-rotate-stem" aria-hidden="true" />
                              <button
                                type="button"
                                className="canva-rotate-handle"
                                aria-label="Rotate image"
                                title="Drag to tilt"
                                onPointerDown={(e) => startImgDrag(e, 'rotate')}
                              >
                                <RotateCw size={12} strokeWidth={2.3} />
                                {rotatingDeg !== null && (
                                  <span className="canva-angle-badge">
                                    {rotatingDeg > 0 ? `+${rotatingDeg}` : rotatingDeg}°
                                  </span>
                                )}
                              </button>
                            </div>
                            <div
                              className="canva-float-bar"
                              style={{
                                left: `${Math.max(32, Math.min(68, imgItem.xPct))}%`,
                                top: `${barTopPct}%`,
                                transform: placeAbove ? 'translate(-50%, -100%)' : 'translate(-50%, 0)',
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onPointerDown={(e) => e.stopPropagation()}
                              onMouseDown={(e) => e.stopPropagation()}
                            >
                              {imgItem.kind === 'text' && imgItem.textData ? (
                                <>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    onClick={() => setEditingTextId(imgItem.id)}
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    title="Switch text font"
                                    onClick={() => {
                                      const idx = TEXT_FONT_OPTIONS.findIndex((f) => f.id === imgItem.textData?.font)
                                      const nextFont = TEXT_FONT_OPTIONS[(idx + 1) % TEXT_FONT_OPTIONS.length].id
                                      updateTextLayer(imgItem.id, { font: nextFont }, true)
                                    }}
                                  >
                                    {(TEXT_FONT_OPTIONS.find((f) => f.id === imgItem.textData?.font) ??
                                      TEXT_FONT_OPTIONS[0]).label}
                                  </button>
                                  <label className="canva-float-btn" title="Text color">
                                    <span
                                      className="canva-color-swatch"
                                      style={{ background: imgItem.textData.color }}
                                    >
                                      <input
                                        type="color"
                                        value={imgItem.textData.color}
                                        aria-label="Text color"
                                        onPointerDown={() => {
                                          sliderSnapRef.current = captureCanvasSnapshot()
                                        }}
                                        onChange={(e) => {
                                          const rec = Boolean(sliderSnapRef.current)
                                          if (sliderSnapRef.current) {
                                            pushHistory(sliderSnapRef.current)
                                            sliderSnapRef.current = null
                                          }
                                          updateTextLayer(imgItem.id, { color: e.target.value }, !rec)
                                        }}
                                      />
                                    </span>
                                  </label>
                                </>
                              ) : (
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    ensureInkFrozen()
                                    pushHistory()
                                    setBgPhoto({ src: imgItem.src, name: imgItem.name })
                                    setBgMode('photo')
                                    setImages((prev) => prev.filter((x) => x.id !== imgItem.id))
                                    setSelectedId(null)
                                  }}
                                >
                                  Make background
                                </button>
                              )}
                              <button
                                type="button"
                                className="canva-float-btn"
                                onClick={() => {
                                  pushHistory()
                                  setImages((prev) =>
                                    prev.map((x) =>
                                      x.id === imgItem.id
                                        ? { ...x, zOrder: x.zOrder === 'front' ? 'behind' : 'front' }
                                        : x
                                    )
                                  )
                                }}
                              >
                                {imgItem.zOrder === 'front' ? 'Send behind ink' : 'Bring in front'}
                              </button>
                              <label className="canva-float-btn" title="Image opacity">
                                <span>{Math.round(imgItem.opacity * 100)}%</span>
                                <input
                                  type="range"
                                  min={0.15}
                                  max={1}
                                  step={0.05}
                                  value={imgItem.opacity}
                                  aria-label="Image opacity"
                                  style={{ width: 46, accentColor: 'var(--accent)', cursor: 'pointer' }}
                                  onPointerDown={() => {
                                    sliderSnapRef.current = captureCanvasSnapshot()
                                  }}
                                  onChange={(e) => {
                                    if (sliderSnapRef.current) {
                                      pushHistory(sliderSnapRef.current)
                                      sliderSnapRef.current = null
                                    }
                                    const nextOp = Number(e.target.value)
                                    setImages((prev) =>
                                      prev.map((x) => (x.id === imgItem.id ? { ...x, opacity: nextOp } : x))
                                    )
                                  }}
                                />
                              </label>
                              <button
                                type="button"
                                className="canva-float-btn"
                                onClick={() => handleDuplicateSelected()}
                              >
                                Duplicate
                              </button>
                              <button
                                type="button"
                                className="canva-float-btn is-danger"
                                aria-label="Delete image"
                                onClick={() => {
                                  pushHistory()
                                  setImages((prev) => prev.filter((x) => x.id !== imgItem.id))
                                  setSelectedId(null)
                                }}
                              >
                                <Trash2 size={13} />
                              </button>
                            </div>
                          </>
                        )
                      })()}
                  </div>
                </div>

                <LayersPopover
                  stopPropagation
                  items={buildImageInkLayers({
                    images,
                    selectedId,
                    hasInk,
                    inkLabel: isSignature ? 'Signature Ink' : 'Wet Ink',
                    inkHidden,
                  })}
                  backgroundLabel={
                    bgMode === 'photo'
                      ? 'Photo'
                      : bgMode === 'transparent'
                        ? 'Transparent'
                        : isSignature
                          ? 'Paper'
                          : paperPreset
                  }
                  onSelect={(id) => {
                    if (freehandOn) {
                      setFreehandOn(false)
                      controllerRef.current?.setFreehand(false)
                    }
                    if (id === 'ink') {
                      ensureInkFrozen()
                      setSelectedId('ink')
                    } else {
                      setSelectedId(id)
                    }
                  }}
                  onMoveUp={(id) => {
                    if (id === 'ink') ensureInkFrozen()
                    pushHistory()
                    setImages((prev) => moveImageInkLayer(prev, id, 'up'))
                  }}
                  onMoveDown={(id) => {
                    if (id === 'ink') ensureInkFrozen()
                    pushHistory()
                    setImages((prev) => moveImageInkLayer(prev, id, 'down'))
                  }}
                  onToggleHide={(id) => {
                    pushHistory()
                    if (id === 'ink') {
                      ensureInkFrozen()
                      setInkHidden((v) => {
                        if (!v && selectedId === 'ink') setSelectedId(null)
                        return !v
                      })
                    } else {
                      setImages((prev) =>
                        prev.map((im) => (im.id === id ? { ...im, hidden: !im.hidden } : im))
                      )
                      if (selectedId === id) setSelectedId(null)
                    }
                  }}
                  onDelete={(id) => {
                    if (id === 'ink') return
                    pushHistory()
                    setImages((prev) => prev.filter((im) => im.id !== id))
                    if (selectedId === id) setSelectedId(null)
                  }}
                  onAddImage={() => overlayFileRef.current?.click()}
                />

                <SheetZoom zoom={zoom} onChange={setZoom} />

                {ctxMenu && (
                  <div
                    className="sheet-ctx-menu"
                    style={{ left: ctxMenu.x, top: ctxMenu.y }}
                    onMouseDown={(e) => e.stopPropagation()}
                    onClick={(e) => e.stopPropagation()}
                    role="menu"
                  >
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        setTab('text')
                        requestAnimationFrame(() => textareaRef.current?.focus())
                      }}
                    >
                      <span>Edit text</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        const pool = HANDS.filter((h) => h.id !== hand)
                        const pick = pool[Math.floor(Math.random() * pool.length)] ?? HANDS[0]
                        setCtxMenu(null)
                        setHand(pick.id)
                        setDiceSpin((k) => k + 1)
                        unfreezeForRedraw(false)
                        controllerRef.current?.setParams({ letters: pick.id }, { restart: true, immediate: true })
                      }}
                    >
                      <span>Randomize hand</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        const next = !freehandOn
                        setCtxMenu(null)
                        setFreehandOn(next)
                        if (next) {
                          unfreezeForRedraw(true)
                          if (bgMode !== 'paper') setBgMode('paper')
                        }
                        controllerRef.current?.setFreehand(next)
                      }}
                    >
                      <span>{freehandOn ? 'Turn Freehand Off' : 'Turn Freehand On'}</span>
                    </button>
                    {freehandCount > 0 && (
                      <button
                        type="button"
                        className="sheet-ctx-item"
                        role="menuitem"
                        onClick={() => {
                          setCtxMenu(null)
                          unfreezeForRedraw(false)
                          controllerRef.current?.undoStroke()
                        }}
                      >
                        <span>Undo last stroke</span>
                        <span className="sheet-ctx-kbd">Ctrl+Z</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        handleAddTextLayer()
                      }}
                    >
                      <span>Add text…</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        overlayFileRef.current?.click()
                      }}
                    >
                      <span>Add image…</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        bgFileRef.current?.click()
                      }}
                    >
                      <span>Upload background photo…</span>
                    </button>
                    {selectedId === 'ink' &&
                      (inkTransform.dxPct !== 0 ||
                        inkTransform.dyPct !== 0 ||
                        inkTransform.scale !== 1 ||
                        inkTransform.rotation !== 0 ||
                        inkTransform.opacity !== 1) && (
                        <button
                          type="button"
                          className="sheet-ctx-item"
                          role="menuitem"
                          onClick={() => {
                            setCtxMenu(null)
                            pushHistory()
                            setInkTransform(DEFAULT_INK_TRANSFORM)
                          }}
                        >
                          <span>Center &amp; reset text</span>
                        </button>
                      )}
                    <div className="sheet-ctx-sep" />
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        void handleCopyPng()
                      }}
                    >
                      <span>Copy Transparent PNG</span>
                    </button>
                  </div>
                )}
              </div>
            </section>
          </div>
    </>
  )

  if (embedded) return studioBody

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
              ? 'Type your name or sign freehand with realistic fountain pen ink, then export a clean transparent PNG for PDFs, email footers, and docs.'
              : 'Type calligraphy or notes, or draw freehand with live fountain pen flow, edge rimming, and paper fibers.'}
          </p>
        </section>

        <section className="ed-card" aria-label={isSignature ? 'Handwritten Signature Studio' : 'Wet Ink Studio'}>
          {studioBody}
        </section>
      </div>
    </div>
  )
}
