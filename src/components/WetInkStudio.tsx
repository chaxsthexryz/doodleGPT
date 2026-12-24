import { SpeedButton, speedMultiplier, DEFAULT_SPEED, type SpeedId } from './ui/SpeedButton'
import { StageBar, stageRoom, useStage } from './ui/StageBar'
import { TextReflowPreview, textReflow, widthDragBox, type TextReflow, type TextWidthDrag } from './ui/TextReflow'
import { MultiSelectActions, useMultiSelect } from './ui/MultiSelect'
import { BgPhotoLayer } from './ui/BgPhotoLayer'
import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowDownToLine,
  ArrowUpToLine,
  ChevronDown,
  CirclePlus,
  Copy,
  Crop,
  Download,
  Droplet,
  Droplets,
  FileCode2,
  FileDown,
  FileText,
  Film,
  ImagePlus,
  Maximize2,
  PenTool,
  Pencil,
  Redo2,
  RotateCw,
  Share2,
  Signature,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  TextCursorInput,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
  BringToFront,
  Focus,
  ImageDown,
  RotateCcw,
  SendToBack,
  Wallpaper,
} from 'lucide-react'
import {
  DEFAULT_IMAGE_CROP,
  DEFAULT_INK_TRANSFORM,
  DOODLE_BOX,
  TEXT_DRAG_MIME,
  buildImageInkLayers,
  computeCornerResizeSnap,
  computeCroppedItemDrag,
  computeEdgeSnap,
  computeMoveSnap,
  extractAlphaCanvasWithBox,
  extractInkLayerWithBox,
  getCroppedAspect,
  hasImageCrop,
  isTextEntry,
  moveImageInkLayer,
  bgBlurRadius,
  drawBgPhoto,
  normalizeImageCrop,
  readImageFileAsDataUrl,
  renderTextLayerDataUrl,
  reorderImageInkLayers,
  sanitizeDownloadName,
  snapAngle,
  type CanvasDoodleData,
  type CanvasImageItem,
  type CanvasTextData,
  type FrozenInkLayer,
  type CanvasTextFont,
  type InkTransform,
  type SnapBox,
  type SnapGuides,
  EMPTY_TEXT_SRC,
  overlaySelectItems,
  regroupCopies,
  tiltedBox,
} from '../utils/canvasOverlays'
import { FONT_LETTER, keepLetters, textFont } from '../utils/textFonts'
import { WetInkSignatureRenderer, startInk, warmUpInk, type InkEngine, type LiveWetInkSession, type WetSignatureBitmap } from '../utils/wetInkThumbRenderer'
import { buildDoodlePaths, plainDoodlePicture } from '../utils/doodlePaths'
import { findFreeSpot } from '../utils/freeSpot'
import type { InkTake } from '../utils/penMoves'
import type { WetVideoPage } from '../utils/wetInkVideo'
import type { DrawingBlock } from '../types/letter'
import { CroppedOverlayImage } from './ui/CroppedOverlayImage'
import { LayersPopover } from './ui/LayersPopover'
import { awaitsFont, FontList, FontPicker, useFontRedraw, useKeptLetters } from './ui/FontPicker'
import { FontAlignSlot, FontPhoneTools, FontSizeBar, FontSizeSlider, fontSizeOf, FontStyleSlots } from './ui/FontTools'
import { StudioPageRail } from './ui/StudioPageRail'
import { BarIcon, ItemQuick, ItemStyle, ItemTools, Dock, SheetPanel, TopMore, TopUndo, usePhone, type DockItem } from './ui/Dock'
import { PagePill, pagePreview, usePageSwipe } from './ui/PageSwipe'
import { SidePanelToggle } from './ui/SidePanelToggle'
import { ToolButton } from './ui/ToolButton'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from '../vendor/wet-ink/presets/paper-presets.js'
import { createDoodleBlock, previewInk } from '../data/templates'
import { WRITER_PREVIEWS } from '../data/writerPreviews'
import { QUALITY_LEVELS } from '../vendor/wet-ink/presets/quality-levels.js'
import { describeScene } from '../vendor/wet-ink/renderer/scene-description.js'
import { SceneRenderer } from '../vendor/wet-ink/renderer/scene-renderer.js'
import { SvgScene } from '../vendor/wet-ink/renderer/svg/svg-scene.js'
import { describeInkPhysics } from '../vendor/wet-ink/simulation/ink-properties.js'
import { InkSimulation } from '../vendor/wet-ink/simulation/ink-simulation.js'
import { findFootprint, putPenDown } from '../vendor/wet-ink/simulation/pen-contact.js'
import { PENS } from '../vendor/wet-ink/simulation/pens.js'
import { HANDWRITING_MARGIN_MM, handwritingText, layOutHandwriting, measureText } from '../vendor/wet-ink/hand/handwriting.js'
import { mainFromBox } from '../utils/mainTextBox'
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
import { canShareFile, shareFile } from '../utils/shareFile'
import {
  SIGNATURE_INK_IDS,
  SIGNATURE_NIB_IDS,
  WET_NIB_PRESETS,
  WET_SPECIAL_INKS,
  WET_STANDARD_INKS,
  applyWetInkToSettings,
  applyWetNibToSettings,
  mapLegacyPenPreset,
  toWetText,
} from '../utils/wetInkPresets'
import { trackFeature, useToolChoices } from '../utils/analytics'
import { clearDraft, loadDraft, useAutosave } from '../utils/autosave'
import {
  cloneStrokes,
  readWetDraft,
  type CanvasSizeId,
  type SerializedStroke,
  type WetDraft,
  type WetSheetStyle,
  type WetStudioPage,
} from '../utils/wetSheet'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { ColorPickerBar } from './ui/ColorPickerBar'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'
import { WetNibPreview } from './WetNibPreview'
import { SheetZoom } from './ui/SheetZoom'

/** Page picture size. On phones it also slides beside the paper, so it keeps the paper's shape and is sharper. */
function pageThumbSize(paper: HTMLElement | null) {
  if (!paper?.clientHeight || !window.matchMedia('(max-width: 767px)').matches) return { w: 160, h: 100 }
  const k = 560 / Math.max(paper.clientWidth, paper.clientHeight)
  return { w: Math.round(paper.clientWidth * k), h: Math.round(paper.clientHeight * k) }
}

type PopId = 'size' | 'neat' | 'hand' | 'pen' | 'ink' | 'paper' | 'download' | 'text' | 'add' | 'doodle' | 'pages' | 'ready'

/** The Doodle tool is finished but not released: false hides its buttons. Drawings in ready-made pages stay, without Redraw. */
const DOODLE_TOOL: boolean = false

/** Loaded when Doodle opens: it brings the drawing engine, its workers and then the 60 MB model. */
const WetDoodlePad = lazy(() =>
  import('./WetDoodlePad').catch(() => ({
    default: () => (
      <p className="ri-error" role="alert">
        Could not open Doodle. Check your connection and reload the page.
      </p>
    ),
  }))
)

/** Loaded, with its previews, when Ready-made is opened. */
const ReadyPageGallery = lazy(() =>
  import('./ReadyPageGallery').catch(() => ({
    default: () => (
      <p className="ri-error" role="alert">
        Could not open the ready-made pages. Check your connection and reload the page.
      </p>
    ),
  }))
)

const DOODLE_PAGE = { width: 136, height: 136 }
const DOODLE_LINE = { min: 0.8, max: 5, start: 2.2 }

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
  setParams: (patch: Record<string, unknown>, opts?: { restart?: boolean; rebuildPaper?: boolean; redraw?: boolean; immediate?: boolean; instant?: boolean }) => void
  applyNibPreset: (nibId: string, instant?: boolean) => void
  applyInk: (inkColor: string, specialInkId: string | null, instant?: boolean) => void
  applyPaperPreset: (presetName: string) => void
  setQuality: (nextQuality: WetQuality, fromUser?: boolean) => void
  setFreehand: (on: boolean) => void
  wake: () => void
  captureInkLayer: () => FrozenInkLayer | null
  captureExportInk: (targetLongEdge: number) => FrozenInkLayer | null
  /** A copy of the main writing for the video, or null while the pen model is still working on it. */
  getInkTake: () => InkTake | null
  getPaperBgUrl: () => string | null
  renderFloatingWetInk: (opts: {
    text: string
    hand: string
    nibId: string
    specialInkId: string | null
    inkColor: string
    letterSize?: number
    nibWidth?: number
    flex?: number
    variation?: number
    wrapWidthMm?: number
    seed: number
  }) => { src: string; width: number; height: number; waitingForLearned: boolean } | null
  /** The main text re-wrapped to a width (never narrower than its longest word), or null while the pen model is busy. */
  reflowText: (wrapMm: number, letterSize: number, nibWidth: number) => { reflow: TextReflow; wrapMm: number } | null
  /** Same for a text box; without a width it is laid out as it is now. */
  reflowFloatingText: (data: CanvasTextData, wrapMm: number) => { reflow: TextReflow; wrapMm: number } | null
  startFloatingWetInk: (opts: {
    text: string
    hand: string
    nibId: string
    specialInkId: string | null
    inkColor: string
    letterSize?: number
    nibWidth?: number
    flex?: number
    variation?: number
    wrapWidthMm?: number
    seed: number
  }) => { session: LiveWetInkSession | null; waitingForLearned: boolean } | null
  /** Gets the drawing for text boxes and doodles ready in the background, so the first one does not freeze the page. */
  warmFloating: () => Promise<void>
  renderDoodle: (data: CanvasDoodleData, targetLongEdge?: number) => WetSignatureBitmap | null
  exportFreehandStrokes: () => SerializedStroke[]
  /** With `bgMode` the sheet takes that page's shape first, before the page on screen has changed size. */
  loadSheet: (
    sheet: Pick<WetStudioPage, 'text' | 'freehandStrokes' | 'style'> & Partial<Pick<WetStudioPage, 'bgMode' | 'bgPhoto'>>,
    instant?: boolean
  ) => void
  clearFreehandStrokes: () => void
  replay: () => void
  newTake: (instant?: boolean) => void
  dryNow: () => void
  /** True while the pen is still writing the text (before Dry now or the end of the take). */
  isWriting: () => boolean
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
  text: string
  freehandStrokes: SerializedStroke[]
  images: CanvasImageItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  bgMode: 'paper' | 'transparent' | 'photo'
  bgPhoto: { src: string; name: string; width: number; height: number; opacity?: number; brightness?: number; blur?: number } | null
  style: WetSheetStyle
  selectedId: 'ink' | string | null
}

const CANVAS_SIZES: Array<{ id: CanvasSizeId; label: string; aspect?: number }> = [
  { id: 'fit', label: 'Fit' },
  { id: 'square', label: 'Square 1:1', aspect: 1 },
  { id: 'portrait', label: 'Post 4:5', aspect: 4 / 5 },
  { id: 'story', label: 'Story 9:16', aspect: 9 / 16 },
  { id: 'wide', label: 'Wide 16:9', aspect: 16 / 9 },
  { id: 'a4', label: 'A4', aspect: 210 / 297 },
  { id: 'custom', label: 'Custom' },
]

/** Same range the photo backdrop always used, so the ink page never gets too thin to write on. */
const clampAspect = (a: number) => Math.max(0.45, Math.min(2.4, a))

/** A custom size brought into that range (the short side grows), so the download has the shape shown on screen. */
const clampCustomSize = ({ w, h }: { w: number; h: number }) => {
  const a = clampAspect(w / Math.max(1, h))
  return { w: Math.max(w, Math.round(h * a)), h: Math.max(h, Math.round(w / a)) }
}

/** Shape of a sheet with a set size or a photo; null for Fit, which fills the window. */
const sheetAspect = ({ style, bgMode, bgPhoto }: Pick<WetStudioPage, 'style' | 'bgMode' | 'bgPhoto'>) =>
  style.canvasSize === 'custom'
    ? clampAspect(style.customSize.w / Math.max(1, style.customSize.h))
    : (CANVAS_SIZES.find((sz) => sz.id === style.canvasSize)?.aspect ??
      (bgMode === 'photo' && bgPhoto ? clampAspect(bgPhoto.width / Math.max(1, bgPhoto.height)) : null))

/** A solid color backdrop is a plain one-color photo, so cutout, export and layering all stay the photo path. */
const SOLID_BG_NAME = 'Solid color'
const solidBgPhoto = (color: string, aspect: number) => {
  const c = document.createElement('canvas')
  c.width = 8
  c.height = 8
  const cx = c.getContext('2d')!
  cx.fillStyle = color
  cx.fillRect(0, 0, 8, 8)
  return { src: c.toDataURL('image/png'), name: SOLID_BG_NAME, width: 1200, height: Math.round(1200 / aspect) }
}

const hasInkTransform = (t: InkTransform) =>
  Math.abs(t.dxPct) > 0.01 ||
  Math.abs(t.dyPct) > 0.01 ||
  Math.abs(t.scale - 1) > 0.005 ||
  Math.abs(t.rotation) > 0.1

/** Smallest letter height the Size slider offers. */
/** The offscreen sheet text boxes are written on: its picture is `FLOAT_CANVAS_PX / FLOAT_PAGE_MM` pixels per mm. */
const FLOAT_PAGE_MM = 280
const FLOAT_CANVAS_PX = 3054
/** Letter size in mm of a text box that has none of its own. */
const defaultLetterSize = (text: string) => (text.includes('\n') || text.length > 18 ? 7.2 : 9.4)
/** Height of a text box's small letters, in its picture's units. */
const boxLetter = (d: CanvasTextData) =>
  d.renderMode === 'font' ? FONT_LETTER : ((d.letterSize ?? defaultLetterSize(d.text.trim())) * FLOAT_CANVAS_PX) / FLOAT_PAGE_MM
const MIN_LETTER_MM = 3
/** Used while dragging, not on release: a word that only just misses would jump back a line. */
const roundWrapMm = (mm: number) => Math.ceil(mm * 10) / 10

/** Every third sample of a pen path (0.3 mm apart is plenty for a preview), always with its last one. */
function penPoints(path: { xs: Float32Array; ys: Float32Array }): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0; i < path.xs.length - 1; i += 3) out.push([path.xs[i], path.ys[i]])
  const last = path.xs.length - 1
  out.push([path.xs[last], path.ys[last]])
  return out
}

/** How many words at the start of the text stayed the same (spacing and line breaks may differ). */
function sameLeadingWords(prev: string, next: string): number {
  const a = prev.split(/\s+/).filter(Boolean)
  const b = next.split(/\s+/).filter(Boolean)
  let i = 0
  while (i < a.length && i < b.length && a[i] === b[i]) i++
  return i
}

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
  active = true,
}: {
  preset?: 'calligraphy' | 'signature'
  embedded?: boolean
  initialInkColor?: string
  active?: boolean
} = {}) {
  const isSignature = preset === 'signature'
  const draftKey = isSignature ? 'signature-pad' : 'wet-ink'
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
  const controllerRef = useRef<WetController | null>(null)
  const pageRef = useRef<{ width: number; height: number }>({ width: 210, height: 118 })
  const blankPaperRef = useRef<HTMLCanvasElement | null>(null)
  const undoStackRef = useRef<WetCanvasSnapshot[]>([])
  const redoStackRef = useRef<WetCanvasSnapshot[]>([])
  const sliderSnapRef = useRef<WetCanvasSnapshot | null>(null)
  const pressRef = useRef(0)
  const pushedPressRef = useRef(-1)
  const lastTextHistoryAtRef = useRef(0)
  const editedRef = useRef(false)
  const pendingDraftToastRef = useRef(false)
  const activeRef = useRef(active)
  activeRef.current = active
  const pendingImgSpotRef = useRef<{ xPct: number; yPct: number } | null>(null)
  const floatTextTimerRef = useRef<number | null>(null)
  const onLearnedReadyRef = useRef<(() => void) | null>(null)
  const onAnimFinishedRef = useRef<((snap: FrozenInkLayer) => void) | null>(null)
  const onStrokeCommitRef = useRef<((beforeStrokes: SerializedStroke[]) => void) | null>(null)
  const [controllerResetKey, setControllerResetKey] = useState(0)
  /** False until the GPU has built the ink programs. The editor is usable meanwhile; the canvas and its controller start after. */
  const [gpuReady, setGpuReady] = useState(false)
  /** Loaded when Video is picked. */
  const [VideoDialog, setVideoDialog] = useState<typeof import('./WetInkVideoDialog').default | null>(null)
  const videoUsedRef = useRef(false)
  if (VideoDialog) videoUsedRef.current = true
  const inkEngineRef = useRef<InkEngine | null>(null)
  const roomLoadedRef = useRef<() => void>(() => {})
  const [handPct, setHandPct] = useState<number | null>(null)
  /** A page opened before the canvas could draw it. */
  const waitingPageRef = useRef<WetStudioPage | null>(null)
  const [draftReady, setDraftReady] = useState(false)

  const phone = usePhone()
  const [panelHidden, setPanelHidden] = useState(false)
  const [openPop, setOpenPop] = useState<PopId | null>(null)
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
  const [bgPhoto, setBgPhoto] = useState<{ src: string; name: string; width: number; height: number; opacity?: number; brightness?: number; blur?: number } | null>(null)
  const [paperBgUrl, setPaperBgUrl] = useState<string | null>(null)
  const [inkColor, setInkColor] = useState<string>(initialInkColorVal)
  const [nibWidth, setNibWidth] = useState<number>(initialNibWidthVal)
  const [letterSize, setLetterSize] = useState<number>(initialLetterSizeVal)
  // How loose the writing is (pen jitter in size, tilt and baseline); the Neatness pill shows it inverted as a percent.
  const [variation, setVariation] = useState(0.75)
  const [flex, setFlex] = useState<number>(initialFlexVal)
  const [speedId, setSpeedId] = useState<SpeedId>(DEFAULT_SPEED)
  const [dryNowOn, setDryNowOn] = useState(false)
  const [exportRes, setExportRes] = useState<'hd' | '4k'>('hd')
  const [diceSpin, setDiceSpin] = useState(0)
  const [selectedId, setSelectedId] = useState<'ink' | string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [croppingId, setCroppingId] = useState<string | null>(null)
  const [frozenInk, setFrozenInk] = useState<FrozenInkLayer | null>(null)
  const [inkTransform, setInkTransform] = useState<InkTransform>(DEFAULT_INK_TRANSFORM)
  const [inkHidden, setInkHidden] = useState(false)
  const [images, setImages] = useState<CanvasImageItem[]>([])
  useFontRedraw(images, setImages)
  useKeptLetters(images, setImages, boxLetter)
  const [snapGuides, setSnapGuides] = useState<SnapGuides>({ x: null, y: null })
  const [textWidthDrag, setTextWidthDrag] = useState<TextWidthDrag | null>(null)
  const [mainWrapWidthMm, setMainWrapWidthMm] = useState<number | null>(null)
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null)
  const [textBoxPct, setTextBoxPct] = useState<TextBoxPct | null>(null)
  const [freehandCount, setFreehandCount] = useState(0)
  const [zoom, setZoomState] = useState(1)
  // Paper point (as a fraction of the frame) and its screen spot that must stay put across a zoom.
  const zoomAnchorRef = useRef<{ rx: number; ry: number; vx: number; vy: number } | null>(null)
  const setZoom = (next: number, clientX?: number, clientY?: number) => {
    const el = stageScrollRef.current
    const frame = frameRef.current
    if (el && frame && frame.offsetWidth > 0 && frame.offsetHeight > 0) {
      const sr = el.getBoundingClientRect()
      const fr = frame.getBoundingClientRect()
      const vx = clientX != null ? clientX - sr.left : el.clientWidth / 2
      const vy = clientY != null ? clientY - sr.top : el.clientHeight / 2
      zoomAnchorRef.current = { rx: (sr.left + vx - fr.left) / fr.width, ry: (sr.top + vy - fr.top) / fr.height, vx, vy }
    }
    setZoomState(next)
  }
  const [canvasSize, setCanvasSize] = useState<CanvasSizeId>('fit')
  const [customSize, setCustomSize] = useState({ w: 1080, h: 1350 })
  const [customDraftW, setCustomDraftW] = useState('1080')
  const [customDraftH, setCustomDraftH] = useState('1350')
  const [bgColor, setBgColor] = useState('#fde7ef')
  const panRef = useRef<{ pointerId: number; x: number; y: number; left: number; top: number; moved: boolean } | null>(null)
  const [barDock, setBarDock] = useState<HTMLDivElement | null>(null)
  useStage(stageScrollRef, frameRef)
  const [isPanning, setIsPanning] = useState(false)
  const [historyVersion, setHistoryVersion] = useState(0)
  const initialStyleSnapshot: WetSheetStyle = {
    hand: initialHandId,
    nibId: initialNibId,
    specialInkId: initialSpecialInkId,
    inkColor: initialInkColorVal,
    nibWidth: initialNibWidthVal,
    letterSize: initialLetterSizeVal,
    variation: 0.75,
    flex: initialFlexVal,
    paperPreset: initialPaperName,
    ruling: initialRulingVal,
    canvasSize: 'fit',
    customSize: { w: 1080, h: 1350 },
    bgColor: '#fde7ef',
    wrapWidthMm: null,
  }
  const [pages, setPages] = useState<WetStudioPage[]>(() => [
    {
      id: 'page-1',
      text: initialTextVal,
      freehandStrokes: [],
      images: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode: 'paper',
      bgPhoto: null,
      style: { ...initialStyleSnapshot, customSize: { ...initialStyleSnapshot.customSize } },
      thumbUrl: null,
    },
  ])
  const [activePageIdx, setActivePageIdx] = useState(0)
  const [ctxMenu, setCtxMenu] = useState<{
    x: number
    y: number
    xPct: number
    yPct: number
    targetId: 'ink' | string | null
  } | null>(null)

  const bgModeRef = useRef(bgMode)
  bgModeRef.current = bgMode
  // Items behind the ink would be covered if the ink canvas painted its own paper.
  const hasBehind = images.some((im) => !im.hidden && im.zOrder === 'behind')
  const hasBehindRef = useRef(hasBehind)
  hasBehindRef.current = hasBehind
  useEffect(() => controllerRef.current?.wake(), [hasBehind])
  const freehandOnRef = useRef(freehandOn)
  freehandOnRef.current = freehandOn
  const lastStrokesRef = useRef<SerializedStroke[]>([])
  const frozenInkRef = useRef(frozenInk)
  frozenInkRef.current = frozenInk
  const inkTransformRef = useRef(inkTransform)
  inkTransformRef.current = inkTransform
  const selectedIdRef = useRef(selectedId)
  selectedIdRef.current = selectedId
  const textBoxPctRef = useRef(textBoxPct)
  textBoxPctRef.current = textBoxPct
  const dryNowOnRef = useRef(dryNowOn)
  dryNowOnRef.current = dryNowOn
  const pendingAnchorRef = useRef<{ mode: 'center' | 'left' | 'right'; cx: number; cy: number; edgePct?: number } | null>(null)
  const mainWrapWidthMmRef = useRef<number | null>(mainWrapWidthMm)
  mainWrapWidthMmRef.current = mainWrapWidthMm
  const lastUsedTextStyleRef = useRef({
    hand: initialHandId,
    nibId: initialNibId,
    specialInkId: initialSpecialInkId,
    inkColor: initialInkColorVal,
    letterSize: initialLetterSizeVal,
    variation: 0.75,
    nibWidth: initialNibWidthVal,
    flex: initialFlexVal,
  })
  const speedIdRef = useRef(speedId)
  speedIdRef.current = speedId
  const [liveTextIds, setLiveTextIds] = useState<string[]>([])
  const liveTextIdsRef = useRef<string[]>(liveTextIds)
  liveTextIdsRef.current = liveTextIds
  const liveCanvasMapRef = useRef<Map<string, HTMLCanvasElement>>(new Map())
  const activeLiveRef = useRef<{ id: string; session: LiveWetInkSession } | null>(null)
  const liveQueueRef = useRef<Array<{ id: string; data: CanvasTextData }>>([])
  const liveRafRef = useRef<number>(0)
  const liveLastTsRef = useRef<number>(0)
  const flushLiveTextRef = useRef<() => CanvasImageItem[]>(() => canvasStateRef.current.images)
  /** The doodle idea being worked on, with its four takes. */
  const [doodle, setDoodle] = useState<DrawingBlock | null>(null)
  /** Doodle was asked for. On desktop its panel then takes the place of the text field; phones show it in the 'doodle' sheet. */
  const [doodleOpen, setDoodleOpen] = useState(false)
  /** The doodle on the page these takes belong to: while it is selected, picking another take replaces it. */
  const doodleTargetRef = useRef<string | null>(null)
  /** A change to a doodle that is not drawn yet (a slider being dragged), so the controls follow at once. */
  const [doodleEdit, setDoodleEdit] = useState<{ id: string; data: CanvasDoodleData } | null>(null)
  const doodleEditRef = useRef<{ id: string; data: CanvasDoodleData } | null>(null)

  const unfreezeForRedraw = (clearSel = false, resetTransform = false) => {
    setFrozenInk(null)
    frozenInkRef.current = null
    if (resetTransform) {
      setInkTransform(DEFAULT_INK_TRANSFORM)
    }
    setInkHidden(false)
    if (clearSel) setSelectedId(null)
  }

  const applyFrozenSnapWithAnchor = (
    snap: FrozenInkLayer | null,
    anchor: { mode?: 'center' | 'left' | 'right'; cx: number; cy: number; edgePct?: number } | null
  ) => {
    if (!snap) return
    frozenInkRef.current = snap
    setFrozenInk(snap)
    if (anchor) {
      const boxCx = snap.boxPct.left + snap.boxPct.width / 2
      const boxCy = snap.boxPct.top + snap.boxPct.height / 2
      const curScale = inkTransformRef.current.scale || 1
      const scaledW = snap.boxPct.width * curScale
      let targetCx = anchor.cx
      if (anchor.mode === 'left' && typeof anchor.edgePct === 'number') {
        targetCx = Math.max(scaledW / 2 + 2, Math.min(98 - scaledW / 2, anchor.edgePct + scaledW / 2))
      } else if (anchor.mode === 'right' && typeof anchor.edgePct === 'number') {
        targetCx = Math.max(scaledW / 2 + 2, Math.min(98 - scaledW / 2, anchor.edgePct - scaledW / 2))
      }
      setInkTransform((prev) => ({
        ...prev,
        dxPct: targetCx - boxCx,
        dyPct: anchor.cy - boxCy,
      }))
    }
  }

  const refreshInkInPlace = (
    runChange: (instant: boolean) => void,
    edgeAnchor?: { mode: 'left' | 'right'; edgePct: number }
  ) => {
    const instant = dryNowOnRef.current
    const curT = inkTransformRef.current
    const hasTransform = hasInkTransform(curT) || curT.opacity < 0.99
    const baseBox = frozenInkRef.current?.boxPct ?? textBoxPctRef.current
    if (edgeAnchor && baseBox) {
      pendingAnchorRef.current = {
        mode: edgeAnchor.mode,
        cx: baseBox.left + baseBox.width / 2 + curT.dxPct,
        cy: baseBox.top + baseBox.height / 2 + curT.dyPct,
        edgePct: edgeAnchor.edgePct,
      }
    } else {
      pendingAnchorRef.current =
        hasTransform && baseBox
          ? { mode: 'center', cx: baseBox.left + baseBox.width / 2 + curT.dxPct, cy: baseBox.top + baseBox.height / 2 + curT.dyPct }
          : null
    }
    // Never snapshot here: the change may still be waiting on its replan timer or the pen model, so a snapshot
    // would freeze the old ink. The draw loop freezes the new ink (with this anchor) once it has finished.
    setFrozenInk(null)
    frozenInkRef.current = null
    setInkHidden(false)
    runChange(instant)
  }

  // Set when a layer was added mid-writing with Dry now off: the ink freezes once the pen finishes, not mid-word.
  const freezeWhenDoneRef = useRef(false)
  const freezeInkSoon = () => {
    if (!dryNowOnRef.current && controllerRef.current?.isWriting()) {
      freezeWhenDoneRef.current = true
      return
    }
    ensureInkFrozen()
  }

  /** Ink that was moved, or sits on a photo, goes straight to its place instead of being drawn first and moved after. */
  const freezeLoadedInk = (s: { text: string; freehandStrokes: unknown[]; inkTransform: InkTransform; bgMode: string; selectedId?: string | null }) => {
    if (!s.text.trim() && s.freehandStrokes.length === 0) return
    if (hasInkTransform(s.inkTransform) || s.bgMode !== 'paper' || s.selectedId === 'ink') ensureInkFrozen()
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
    if (croppingId && selectedId !== croppingId) {
      setCroppingId(null)
    }
  }, [selectedId, croppingId])

  useEffect(() => {
    if (!croppingId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setCroppingId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [croppingId])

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
    const onPress = (e: Event) => {
      if (!(e as KeyboardEvent).repeat) pressRef.current += 1
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('keydown', onPress, true)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('keydown', onPress, true)
    }
  }, [])

  useEffect(() => {
    if (active) {
      controllerRef.current?.wake()
    }
  }, [active])

  useEffect(() => {
    const webglCanvas = webglRef.current
    const svgCanvas = svgCanvasRef.current
    if (!webglCanvas || !svgCanvas) return

    let disposed = false
    const onContextLost = (e: Event) => {
      e.preventDefault()
    }
    const onContextRestored = () => {
      if (!disposed) setControllerResetKey((k) => k + 1)
    }
    webglCanvas.addEventListener('webglcontextlost', onContextLost)
    webglCanvas.addEventListener('webglcontextrestored', onContextRestored)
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

    if (!gpuReady) {
      if (gl) {
        const ink = startInk(gl, 'everything', () => roomLoadedRef.current())
        inkEngineRef.current = ink
        const { simulation } = ink
        const prepareSheet = () => {
          simulation.setSheet({ width: 132, height: 95 }, QUALITY_LEVELS.medium.detail)
          simulation.makePaper(DEFAULT_PARAMETERS)
        }
        // A failure here shows again, and is reported, when the canvas starts for real.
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
        webglCanvas.removeEventListener('webglcontextlost', onContextLost)
        webglCanvas.removeEventListener('webglcontextrestored', onContextRestored)
      }
    }
    const warm = inkEngineRef.current
    inkEngineRef.current = null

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

    const simulation = activeMode === 'webgl' && gl ? (warm?.simulation ?? new InkSimulation(gl)) : null
    let redrawAll = true
    let needsDrawing = true
    let changedArea: any = null
    let lastRenderLayer = ''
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
    let freehandStrokes: SerializedStroke[] = []
    let freehandClock = 0
    let freehandRun: SerializedStroke | null = null
    let preStrokeSnapshot: SerializedStroke[] = []
    let pointerState: {
      down: boolean
      from: { x: number; y: number }
      vy: number
      bearing: number
      pressure: number
    } | null = null
    let replanTimer = 0
    let lastTakeAt = 0
    // True while a text change is waiting on its replan timer or the pen model: the old ink must not be frozen then.
    let changePending = false
    let fitTimer = 0

    let renderer: SceneRenderer | null = null
    let svgScene: SvgScene | null = null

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
    renderer = activeMode === 'webgl' && gl ? (warm?.renderer ?? new SceneRenderer(gl, onRoomLoaded)) : null
    svgScene =
      activeMode === 'svg'
        ? new SvgScene(canvas, () => {
            redrawAll = true
            needsDrawing = true
            wake()
          })
        : null

    let instantOnLearnedReady = false
    let keepWrittenOnLearned = false
    // Text of the plan on the canvas, to tell which leading words a new edit left alone.
    let plannedText = ''
    let floatRenderer: WetInkSignatureRenderer | null = null
    const learnedHandwriting = new LearnedHandwriting(() => {
      if (disposed) return
      setHandPct(null)
      if (!activeExample && settings.letters !== 'own') {
        restart(false, instantOnLearnedReady, keepWrittenOnLearned)
      }
      onLearnedReadyRef.current?.()
    })

    learnedHandwriting.onProgress = (percent: number) => {
      if (!disposed) setHandPct(percent)
    }

    // A signature sent over from the Signature Generator opens on one line, as it looked there.
    let fitOneLine = Boolean(initialHandoff) && !initialTextVal.trim().includes('\n')
    const fitHandoff = (learnedWords: any) => {
      if (!fitOneLine) return
      fitOneLine = false
      if (settings.text !== initialTextVal) return
      const room = (page.width - HANDWRITING_MARGIN_MM * 2) / measureText(settings.text, learnedWords).line
      const size = Math.max(MIN_LETTER_MM, Math.floor(room * 10) / 10)
      if (size >= settings.letterSize) return
      settings.nibWidth = Math.max(0.25, Math.round(((settings.nibWidth * size) / settings.letterSize) * 100) / 100)
      settings.letterSize = size
      setNibWidth(settings.nibWidth)
      setLetterSize(size)
    }

    const planPerformance = () => {
      plannedText = activeExample || blank ? '' : String(settings.text || '')
      let paths: any[] = []
      if (activeExample) {
        paths = layOutExample(activeExample, seed)
      } else if (!blank && String(settings.text || '').trim()) {
        if (settings.letters === 'own') {
          fitHandoff(null)
          paths = layOutHandwriting(settings.text, settings, page, seed)
        } else {
          const learnedWords = learnedHandwriting.find(settings.text, settings.letters)
          if (learnedWords) fitHandoff(learnedWords)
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
    }

    const captureBlankPaper = () => {
      if (activeMode !== 'webgl' || !simulation || !renderer) return
      simulation.clear()
      redrawAll = true
      drawFrame(true)
      const blankSnap = snapshotCanvas2D(canvas)
      blankPaperRef.current = blankSnap
      setPaperBgUrl(blankSnap.toDataURL('image/png'))
    }

    const completeAndDryInstant = (redrawPaper = true) => {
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
      if (redrawPaper) {
        redrawAll = true
        drawFrame()
      }
    }

    const captureCurrentCutout = (targetLongEdge?: number): FrozenInkLayer | null => {
      if (blank && freehandStrokes.length === 0 && !activeExample) return null
      completeAndDryInstant(false)
      if (activeMode === 'webgl' && simulation && renderer && gl) {
        const prevW = canvas.width
        const prevH = canvas.height
        const maxDim = Math.min(4096, gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) || 4096)
        const baseLong = targetLongEdge ? Math.min(Math.max(targetLongEdge, 3200), maxDim) : Math.max(prevW, prevH, 1600)
        const desiredLong = Math.min(baseLong, maxDim)
        const aspect = page.width / Math.max(1, page.height)
        const renderW = aspect >= 1 ? desiredLong : Math.max(1, Math.round(desiredLong * aspect))
        const renderH = aspect >= 1 ? Math.max(1, Math.round(desiredLong / aspect)) : desiredLong
        if (canvas.width !== renderW || canvas.height !== renderH) {
          canvas.width = renderW
          canvas.height = renderH
        }
        simulation.updateOptics(null, settings)
        const scene = describeScene(settings, {
          view: { x: 0, y: 0, zoom: 1 },
          scatterTaps: targetLongEdge ? Math.max(quality().scatterTaps, 8) : quality().scatterTaps,
          progress: 0,
        })
        renderer.draw(simulation, scene, 'cutout', null)
        const layer = extractAlphaCanvasWithBox(canvas, Math.max(6, Math.round(Math.min(renderW, renderH) * 0.009)))
        if (canvas.width !== prevW || canvas.height !== prevH) {
          canvas.width = prevW
          canvas.height = prevH
        }
        redrawAll = true
        drawFrame()
        return layer
      }
      drawFrame()
      return extractInkLayerWithBox(snapshotCanvas2D(canvas), blankPaperRef.current)
    }

    const restart = (bumpSeed = true, instant = false, keepWritten = false) => {
      if (bumpSeed) seed += 1
      clearTimeout(replanTimer)
      const nextBlank = !activeExample && !String(settings.text || '').trim()
      // Pen model still writing these words: keep the current ink on screen; its answer calls restart again.
      if (!nextBlank && !activeExample && settings.letters !== 'own' && !learnedHandwriting.find(settings.text, settings.letters)) {
        instantOnLearnedReady = instant
        keepWrittenOnLearned = keepWritten
        changePending = true
        return
      }
      changePending = false
      keepWrittenOnLearned = false
      blank = nextBlank
      svgScene?.reset()
      const prevText = plannedText
      planPerformance()
      time = 0
      playing = true
      pointerState = null
      currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
      lastMedium = currentMedium
      if (!blankPaperRef.current) {
        captureBlankPaper()
      } else {
        simulation?.clear()
      }
      if (freehandStrokes.length > 0) {
        replayPlannedAndFreehand()
        wake()
        return
      }
      if (instant) {
        completeAndDryInstant(true)
        wake()
        return
      }
      // Words before the first change are the same pen moves, so lay them down dry at once and only animate the rest.
      // Only for text edits: style edits (hand, pen, ink, Replay) should still animate the whole text.
      const keepWords = keepWritten && activeMode === 'webgl' && simulation && !blank ? sameLeadingWords(prevText, plannedText) : 0
      const wordStarts: number[] = performancePlan.wordStarts ?? []
      const writeEnd = performancePlan.highlightFrom || performancePlan.duration
      const keep = keepWords <= 0 ? 0 : keepWords >= wordStarts.length ? writeEnd : Math.min(wordStarts[keepWords] ?? 0, writeEnd)
      if (keep > 0) {
        while (time < keep) {
          movePerformedPen(Math.min(1 / 30, keep - time))
          simulation!.advance(1 / 30, 8, describeInkPhysics(settings), lastMedium.delivery(settings))
        }
        const physics = describeInkPhysics(settings)
        const delivery = lastMedium.delivery(settings)
        for (let i = 0; i < 45; i++) {
          if (!simulation!.advance(0.4, 6, physics, delivery)) break
        }
      }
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

    const drawFrame = (forceEverything = false) => {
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
      // Ink being rewritten in a moved spot (pending anchor) shows shifted, so it is drawn without paper over a
      // fixed paper image; drawing paper here would shift the whole sheet and leave a darker block.
      const renderLayer =
        !forceEverything &&
        (bgModeRef.current !== 'paper' ||
          pendingAnchorRef.current !== null ||
          hasBehindRef.current ||
          hasInkTransform(inkTransformRef.current))
          ? 'cutout'
          : 'everything'
      if (renderLayer !== lastRenderLayer) {
        lastRenderLayer = renderLayer
        redrawAll = true
      }
      const changed = renderLayer === 'cutout' || redrawAll || !changedArea ? null : simulation.measureArea(changedArea)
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
      renderer.draw(simulation, scene, renderLayer, changed)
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

    /** Writing is laid out and frozen for the shape of its page, so a page of another shape sets it before its ink. */
    const takeShape = (aspect: number | null) => {
      if (!aspect) {
        // Fit fills the window: ask the frame without its size.
        const frame = frameRef.current!
        const { className, style } = frame
        const css = style.cssText
        frame.className = 'wet-canvas-frame'
        style.cssText = ''
        aspect = frame.clientWidth / Math.max(1, frame.clientHeight)
        frame.className = className
        style.cssText = css
      }
      if (!aspect) return
      cssH = Math.sqrt((cssW * cssH) / aspect)
      cssW = cssH * aspect
      const nextPage = measurePage()
      if (Math.abs(nextPage.width - page.width) + Math.abs(nextPage.height - page.height) < 1) return
      clearTimeout(fitTimer)
      page = nextPage
      pageRef.current = nextPage
      simulation?.setSheet(page, quality().detail)
      resizeCanvas()
    }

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
      preStrokeSnapshot = cloneStrokes(freehandStrokes)
      const { medium: _dropMed, ...cleanSettings } = settings
      void _dropMed
      freehandRun = {
        start: freehandClock,
        settings: cleanSettings,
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
      const finished = freehandRun
      if (!finished) return
      freehandRun = null
      if (finished.segments.length === 0) {
        freehandStrokes.pop()
      } else {
        onStrokeCommitRef.current?.(preStrokeSnapshot)
      }
      setFreehandCount(freehandStrokes.length)
    }

    canvas.addEventListener('pointerdown', onPointerDown)
    canvas.addEventListener('pointermove', onPointerMove)
    canvas.addEventListener('pointerup', onPointerUp)
    canvas.addEventListener('pointercancel', onPointerUp)

    const ro = new ResizeObserver(() => {
      if (!activeRef.current || canvas.clientWidth === 0 || canvas.clientHeight === 0) return
      cssW = canvas.clientWidth
      cssH = canvas.clientHeight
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

      // Recording a video slows this canvas down, even just after it is cancelled, which says nothing about the device.
      if (didSimWork && !videoUsedRef.current && !userPickedQuality && settings.quality === 'medium' && rawDt < 0.25) {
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

      const hasPendingAnchor = pendingAnchorRef.current !== null
      if (stillWriting || stillWet || Boolean(pointerState?.down) || needsDrawing) {
        wake()
      } else if (
        (bgModeRef.current !== 'paper' ||
          hasPendingAnchor ||
          selectedIdRef.current === 'ink' ||
          hasInkTransform(inkTransformRef.current) ||
          freezeWhenDoneRef.current) &&
        !freehandOnRef.current &&
        !frozenInkRef.current &&
        !changePending &&
        (!blank || freehandStrokes.length > 0)
      ) {
        const snap = captureCurrentCutout()
        if (snap) {
          onAnimFinishedRef.current?.(snap)
        }
      }
    }

    wake()

    const replayPlannedAndFreehand = () => {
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
          const physics = describeInkPhysics(settings)
          const delivery = lastMedium.delivery(settings)
          for (let s = 0; s < 45; s++) {
            if (!simulation.advance(0.4, 6, physics, delivery)) break
          }
          if (freehandStrokes.length > 0) {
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
        const med = PENS[runSettings.pen] ?? PENS['fountain-pen']
        for (const seg of run.segments) {
          if (activeMode === 'svg' && svgScene) {
            svgScene.penDown(seg.from, seg.to, seg.seconds, seg.pressure, runSettings, med, seg.turn)
          } else if (simulation) {
            const fp = findFootprint(med, runSettings, seg.pressure, seg.turn)
            putPenDown(simulation, fp, seg.from, seg.to, seg.seconds, seg.pressure)
            if (simulation.stampCount > 6000) {
              simulation.advance(0.06, 4, describeInkPhysics(runSettings), med.delivery(runSettings))
            }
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
    }

    const getFloatRenderer = () =>
      (floatRenderer ??= new WetInkSignatureRenderer({
        page: { width: FLOAT_PAGE_MM, height: 140 },
        canvasW: FLOAT_CANVAS_PX,
        canvasH: 1527,
        simDetail: 1280,
      }))

    const buildFloatingWetPlan = (opts: {
      text: string
      hand: string
      nibId: string
      specialInkId: string | null
      inkColor: string
      letterSize?: number
      nibWidth?: number
      flex?: number
      variation?: number
      wrapWidthMm?: number
      seed: number
    }) => {
      const clean = String(opts.text || '').trim()
      if (!clean) return null
      const renderer = getFloatRenderer()
      const wrapMm = typeof opts.wrapWidthMm === 'number' && opts.wrapWidthMm > 0
        ? Math.max(24, Math.min(260, opts.wrapWidthMm))
        : 152
      const boxPage = { width: Math.max(176, wrapMm + 24), height: 140 }
      const boxSettings: Record<string, any> = {
        ...DEFAULT_PARAMETERS,
        letters: opts.hand,
        letterSize: opts.letterSize ?? defaultLetterSize(clean),
        slant: settings.slant,
        wrapWidthMm: wrapMm,
        skipping: 0,
        ruling: 'none',
      }
      applyWetNibToSettings(boxSettings, opts.nibId, opts.specialInkId)
      if (typeof opts.nibWidth === 'number') boxSettings.nibWidth = opts.nibWidth
      if (typeof opts.flex === 'number') boxSettings.flex = opts.flex
      if (typeof opts.variation === 'number') boxSettings.variation = opts.variation
      applyWetInkToSettings(boxSettings, opts.inkColor, opts.specialInkId)

      let paths: any[] = []
      let waitingForLearned = false
      let minWrapMm = 0
      if (opts.hand === 'own') {
        minWrapMm = measureText(clean).word * boxSettings.letterSize * 1.01
        paths = layOutHandwriting(clean, boxSettings, boxPage, opts.seed)
      } else {
        const learnedWords = learnedHandwriting.find(clean, opts.hand)
        if (!learnedWords) {
          waitingForLearned = true
          if (!renderer.available) return { plan: null, paths: null, minWrapMm, boxSettings, waitingForLearned: true }
          paths = layOutHandwriting(clean, boxSettings, boxPage, opts.seed)
        } else {
          minWrapMm = measureText(clean, learnedWords).word * boxSettings.letterSize * 1.01
          paths = layOutHandwriting(clean, boxSettings, boxPage, opts.seed, learnedWords)
          if (!paths?.length) {
            paths = layOutHandwriting(clean, boxSettings, boxPage, opts.seed)
          }
        }
      }
      if (!renderer.available || !paths?.length) {
        return waitingForLearned ? { plan: null, paths: null, minWrapMm, boxSettings, waitingForLearned: true } : null
      }
      const plan = performPaths(paths, boxSettings, boxPage, opts.seed, {
        calligraphic: boxSettings.calligraphy,
      })
      return { plan, paths, minWrapMm, boxSettings, waitingForLearned }
    }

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
          const instant = Boolean(opts.instant)
          if (instant) instantOnLearnedReady = true
          const textEdit = 'text' in patch
          if (opts.immediate) {
            activeExample = null
            restart(false, instant, textEdit)
          } else {
            changePending = true
            replanTimer = window.setTimeout(() => {
              activeExample = null
              restart(false, instant, textEdit)
            }, 120)
          }
        }
        needsDrawing = true
        wake()
      },
      applyNibPreset(nextNibId, instant = true) {
        instantOnLearnedReady = instant
        if (simulation && simulation.stampCount > 0) {
          simulation.keepInk(settings, describeInkPhysics(settings), lastMedium.delivery(settings))
          redrawAll = true
        }
        applyWetNibToSettings(settings, nextNibId, activeSpecialInk)
        currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
        lastMedium = currentMedium
        if (activeExample || String(settings.text || '').trim()) {
          restart(false, instant)
        } else {
          redrawAll = true
          drawFrame()
        }
      },
      applyInk(nextColor, nextSpecialId, instant = true) {
        activeSpecialInk = nextSpecialId
        instantOnLearnedReady = instant
        applyWetInkToSettings(settings, nextColor, nextSpecialId)
        svgScene?.setPlanned(performancePlan, settings)
        for (const run of freehandStrokes) {
          if (run?.settings) applyWetInkToSettings(run.settings, nextColor, nextSpecialId)
        }
        if (activeExample || String(settings.text || '').trim()) {
          restart(false, instant)
          return
        }
        if (freehandStrokes.length > 0) {
          replayPlannedAndFreehand()
          wake()
          return
        }
        redrawAll = true
        drawFrame()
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
          captureBlankPaper()
          if (!blank || activeExample || freehandStrokes.length > 0) {
            restart(false, dryNowOnRef.current)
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
      wake() {
        resizeCanvas()
        redrawAll = true
        needsDrawing = true
        wake()
      },
      replay() {
        instantOnLearnedReady = false
        restart(true, false)
      },
      newTake(instant = false) {
        instantOnLearnedReady = instant
        // Dry ink and hand-drawn strokes are redone in one long step, so a burst of clicks gets the first and last take only.
        const heavy = instant || freehandStrokes.length > 0
        if (heavy && performance.now() - lastTakeAt < 400) {
          seed += 1
          lastTakeAt = performance.now()
          clearTimeout(replanTimer)
          changePending = true
          replanTimer = window.setTimeout(() => restart(false, instant), 200)
          return
        }
        restart(true, instant)
        lastTakeAt = performance.now()
      },
      dryNow() {
        completeAndDryInstant(true)
      },
      clearFreehandStrokes() {
        freehandStrokes = []
        freehandClock = 0
        freehandRun = null
        setFreehandCount(0)
        blank = !activeExample && !String(settings.text || '').trim()
        replayPlannedAndFreehand()
        wake()
      },
      exportFreehandStrokes() {
        return cloneStrokes(freehandStrokes)
      },
      loadSheet(sheet, instant = true) {
        activeExample = null
        clearTimeout(replanTimer)
        if (sheet.bgMode) takeShape(sheetAspect({ ...sheet, bgMode: sheet.bgMode, bgPhoto: sheet.bgPhoto ?? null }))
        const preset = PAPER_PRESETS.find((p: { name: string }) => p.name === sheet.style.paperPreset)
        if (preset) {
          for (const k of PAPER_PRESET_KEYS) {
            settings[k] = preset.values[k] ?? DEFAULT_PARAMETERS[k]
          }
        }
        settings.text = sheet.text
        settings.textOffsetMm = { x: 0, y: 0 }
        settings.wrapWidthMm = sheet.style.wrapWidthMm ?? null
        settings.letters = sheet.style.hand
        settings.letterSize = sheet.style.letterSize
        settings.variation = sheet.style.variation
        settings.ruling = sheet.style.ruling
        activeSpecialInk = sheet.style.specialInkId
        applyWetNibToSettings(settings, sheet.style.nibId, sheet.style.specialInkId)
        settings.nibWidth = sheet.style.nibWidth
        settings.flex = sheet.style.flex
        applyWetInkToSettings(settings, sheet.style.inkColor, sheet.style.specialInkId)
        currentMedium = PENS[settings.pen] ?? PENS['fountain-pen']
        lastMedium = currentMedium
        freehandStrokes = cloneStrokes(sheet.freehandStrokes)
        freehandRun = null
        freehandClock = freehandStrokes.reduce(
          (m, r) => Math.max(m, ...r.segments.map((s) => s.at + s.seconds)),
          0
        )
        setFreehandCount(freehandStrokes.length)
        blank = !String(sheet.text || '').trim()
        if (simulation && renderer) {
          simulation.makePaper(settings)
          captureBlankPaper()
        }
        if (instant || freehandStrokes.length > 0) {
          // Only this sheet's own words can still be on their way from the pen model, not an edit on the last one.
          changePending = !blank && settings.letters !== 'own' && !learnedHandwriting.find(settings.text, settings.letters)
          instantOnLearnedReady = instant
          keepWrittenOnLearned = false
          svgScene?.reset()
          planPerformance()
          replayPlannedAndFreehand()
          wake()
        } else {
          restart(false, false)
        }
      },
      reflowText(wrapMm, letterSize, nibWidth) {
        const own = settings.letters === 'own'
        const learnedWords = own ? null : learnedHandwriting.find(settings.text, settings.letters)
        if (!String(settings.text || '').trim() || (!own && !learnedWords)) return null
        const wrap = roundWrapMm(Math.max(wrapMm, Math.min(page.width - 4, measureText(settings.text, learnedWords).word * letterSize * 1.01)))
        const paths = layOutHandwriting(settings.text, { ...settings, wrapWidthMm: wrap, letterSize }, page, seed, learnedWords)
        const reflow = textReflow(paths.map(penPoints), nibWidth * 0.7 + 0.2, nibWidth / 2 + 1, true)
        return reflow && { reflow, wrapMm: wrap }
      },
      reflowFloatingText(data, wrapMm) {
        const at = (wrapWidthMm: number) =>
          buildFloatingWetPlan({
            text: data.text,
            hand: data.hand ?? String(settings.letters),
            nibId: data.nibId ?? 'fountain-stub',
            specialInkId: data.specialInkId ?? null,
            inkColor: data.color,
            letterSize: data.letterSize,
            nibWidth: data.nibWidth,
            flex: data.flex,
            variation: data.variation,
            wrapWidthMm,
            seed: data.seed ?? 42,
          })
        const asked = roundWrapMm(wrapMm)
        let built = at(asked)
        const wrap = Math.max(asked, roundWrapMm(built?.minWrapMm ?? 0))
        if (wrap > asked) built = at(wrap)
        if (!built?.paths || built.waitingForLearned) return null
        const nib = Number(built.boxSettings.nibWidth) || 1
        const reflow = textReflow(built.paths.map(penPoints), nib * 0.7 + 0.2, nib / 2 + 0.6, true)
        return reflow && { reflow, wrapMm: wrap }
      },
      renderFloatingWetInk(opts) {
        const built = buildFloatingWetPlan(opts)
        if (!built) return null
        if (!built.plan || !floatRenderer?.available) {
          return built.waitingForLearned ? { src: '', width: 0, height: 0, waitingForLearned: true } : null
        }
        const bmp = floatRenderer.render(built.plan, built.boxSettings, opts.seed)
        if (!bmp) return null
        return {
          src: bmp.dataUrl,
          width: bmp.width,
          height: bmp.height,
          waitingForLearned: built.waitingForLearned,
        }
      },
      startFloatingWetInk(opts) {
        const built = buildFloatingWetPlan(opts)
        if (!built) return null
        if (!built.plan || !floatRenderer?.available) {
          return built.waitingForLearned ? { session: null, waitingForLearned: true } : null
        }
        const session = floatRenderer.startLive(built.plan, built.boxSettings, opts.seed)
        if (!session) {
          return built.waitingForLearned ? { session: null, waitingForLearned: true } : null
        }
        return {
          session,
          waitingForLearned: built.waitingForLearned,
        }
      },
      warmFloating() {
        return getFloatRenderer().ready()
      },
      renderDoodle(data, targetLongEdge) {
        const renderer = getFloatRenderer()
        if (!renderer.available) return null
        const penSettings: Record<string, any> = { ...DEFAULT_PARAMETERS, ruling: 'none' }
        applyWetNibToSettings(penSettings, 'fountain-medium', data.specialInkId)
        applyWetInkToSettings(penSettings, data.color, data.specialInkId)
        Object.assign(penSettings, { nibWidth: data.lineWidth, pace: 1.45, drawingLooseness: 0.12 })
        const paths = buildDoodlePaths(data.strokes, DOODLE_BOX, DOODLE_PAGE)
        const plan = performPaths(paths, penSettings, DOODLE_PAGE, data.seed, { calligraphic: false })
        return renderer.render(plan, penSettings, data.seed, targetLongEdge)
      },
      clearSheet() {
        clearTimeout(replanTimer)
        changePending = false
        activeExample = null
        blank = true
        time = 0
        settings.text = ''
        settings.textOffsetMm = { x: 0, y: 0 }
        settings.wrapWidthMm = null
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
      isWriting() {
        return playing && !blank && time < (performancePlan.highlightFrom || performancePlan.duration)
      },
      captureInkLayer() {
        // A change is on its way: a snapshot now would freeze the old ink; the draw loop freezes the new ink when done.
        if (changePending) return null
        return captureCurrentCutout()
      },
      captureExportInk(targetLongEdge: number) {
        return captureCurrentCutout(targetLongEdge)
      },
      getInkTake() {
        if (changePending) return null
        return { plan: performancePlan, settings: { ...settings }, seed, strokes: cloneStrokes(freehandStrokes) }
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
        floatRenderer?.dispose()
        webglCanvas.removeEventListener('webglcontextlost', onContextLost)
        webglCanvas.removeEventListener('webglcontextrestored', onContextRestored)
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
  }, [controllerResetKey, gpuReady])

  const pillProps = (id: PopId) => ({
    open: openPop === id,
    onOpenChange: (o: boolean) => (o ? setOpenPop(id) : closePop(id)),
  })
  /** Close a phone sheet, unless another one has taken its place. */
  const closePop = (id: PopId) => setOpenPop((p) => (p === id ? null : p))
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
  const setDrawing = (next: boolean) => {
    setFreehandOn(next)
    if (next) {
      unfreezeForRedraw(true)
    } else if (bgMode !== 'paper' && hasInk) {
      ensureInkFrozen()
    }
    controllerRef.current?.setFreehand(next)
  }
  const handleNewTake = () => {
    trackFeature('new take')
    setDiceSpin((k) => k + 1)
    if (selectedTextItem) {
      updateTextLayer(
        selectedTextItem.id,
        { renderMode: 'wet-ink', seed: Math.floor(Math.random() * 10000) },
        true,
        dryNowOnRef.current && (selectedTextItem.textData?.renderMode ?? 'wet-ink') !== 'font'
      )
      return
    }
    pushHistory()
    refreshInkInPlace((instant) => {
      controllerRef.current?.newTake(instant)
    })
  }
  const visibleNibs = isSignature
    ? WET_NIB_PRESETS.filter((n) => (SIGNATURE_NIB_IDS as readonly string[]).includes(n.id))
    : WET_NIB_PRESETS
  const visibleInks = isSignature
    ? WET_STANDARD_INKS.filter((c) => (SIGNATURE_INK_IDS as readonly string[]).includes(c.id))
    : WET_STANDARD_INKS
  const composeExportCanvas = async (
    transparentOnly: boolean,
    targetLongEdge = 2400,
    sheetOverride?: WetStudioPage,
    /** For the video: only what lies under or over the main writing. */
    part?: 'under' | 'over'
  ): Promise<HTMLCanvasElement> => {
    const useBgMode = sheetOverride ? sheetOverride.bgMode : bgMode
    const useBgPhoto = sheetOverride ? sheetOverride.bgPhoto : bgPhoto
    const useImages = sheetOverride ? sheetOverride.images : canvasStateRef.current.images
    const useInkTransform = sheetOverride ? sheetOverride.inkTransform : inkTransform
    const useInkHidden = sheetOverride ? sheetOverride.inkHidden : inkHidden
    const useCanvasSize = sheetOverride ? sheetOverride.style.canvasSize : canvasSize
    const useCustomSize = clampCustomSize(sheetOverride ? sheetOverride.style.customSize : customSize)
    const useSizeAspect = CANVAS_SIZES.find((sz) => sz.id === useCanvasSize)?.aspect
    const usePhotoAspect =
      useBgMode === 'photo' && useBgPhoto ? clampAspect(useBgPhoto.width / Math.max(1, useBgPhoto.height)) : null
    const useAspect = isSignature
      ? usePhotoAspect
      : useCanvasSize === 'custom'
        ? clampAspect(useCustomSize.w / Math.max(1, useCustomSize.h))
        : useSizeAspect ?? usePhotoAspect

    const rect = frameRef.current?.getBoundingClientRect()
    const aspect =
      useAspect
        ? useAspect
        : rect && rect.height > 0
          ? rect.width / rect.height
          : pageRef.current.width / Math.max(1, pageRef.current.height)
    const expW =
      !transparentOnly && !isSignature && useCanvasSize === 'custom'
        ? Math.max(100, Math.min(8000, Math.round(useCustomSize.w)))
        : aspect >= 1
          ? targetLongEdge
          : Math.max(1, Math.round(targetLongEdge * aspect))
    const expH =
      !transparentOnly && !isSignature && useCanvasSize === 'custom'
        ? Math.max(100, Math.min(8000, Math.round(useCustomSize.h)))
        : aspect >= 1
          ? Math.max(1, Math.round(targetLongEdge / aspect))
          : targetLongEdge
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

    if (part === 'over') {
      // No background.
    } else if (!transparentOnly && useBgMode === 'photo' && useBgPhoto) {
      const bgIm = await loadImg(useBgPhoto.src)
      drawBgPhoto(ctx, bgIm, expW, expH, useBgPhoto)
    } else if (!transparentOnly && useBgMode === 'paper') {
      const pUrl = (!sheetOverride && paperBgUrl) || controllerRef.current?.getPaperBgUrl()
      if (pUrl) {
        const bgIm = await loadImg(pUrl)
        ctx.drawImage(bgIm, 0, 0, expW, expH)
      }
    }

    const drawOverlay = async (imItem: CanvasImageItem) => {
      // A doodle made bigger than its picture is drawn again at the download size, so its lines stay sharp.
      const grown = ((imItem.widthPct / 100) * expW) / Math.max(1, imItem.naturalWidth)
      const sharp =
        imItem.doodleData && grown > 1.1
          ? controllerRef.current?.renderDoodle(
              imItem.doodleData,
              Math.min(3840, Math.round(Math.max(imItem.naturalWidth, imItem.naturalHeight) * grown))
            )
          : null
      const im = sharp?.canvas ?? (await loadImg(imItem.src))
      const { width: imW, height: imH } = im
      const c = imItem.kind === 'text' ? DEFAULT_IMAGE_CROP : normalizeImageCrop(imItem.crop)
      const visW = Math.max(0.15, 1 - c.left - c.right)
      const visH = Math.max(0.15, 1 - c.top - c.bottom)
      const wPx = (imItem.widthPct / 100) * expW
      const hPx = wPx * ((imItem.naturalHeight * visH) / Math.max(1, imItem.naturalWidth * visW))
      const sx = c.left * imW
      const sy = c.top * imH
      const sw = Math.max(1, visW * imW)
      const sh = Math.max(1, visH * imH)
      const cx = (imItem.xPct / 100) * expW
      const cy = (imItem.yPct / 100) * expH
      ctx.save()
      ctx.globalAlpha = imItem.opacity
      ctx.translate(cx, cy)
      ctx.rotate((imItem.rotation * Math.PI) / 180)
      ctx.drawImage(im, sx, sy, sw, sh, -wPx / 2, -hPx / 2, wPx, hPx)
      ctx.restore()
    }

    for (const imItem of useImages.filter((i) => part !== 'over' && !i.hidden && i.zOrder === 'behind')) {
      await drawOverlay(imItem)
    }

    const inkSnap = useInkHidden || part
      ? null
      : (controllerRef.current?.captureExportInk(targetLongEdge) ?? (!sheetOverride ? frozenInkRef.current : null) ?? null)
    if (inkSnap) {
      const box = inkSnap.boxPct
      const wPx = (box.width / 100) * expW * useInkTransform.scale
      const hPx = (box.height / 100) * expH * useInkTransform.scale
      const cx = ((box.left + box.width / 2 + useInkTransform.dxPct) / 100) * expW
      const cy = ((box.top + box.height / 2 + useInkTransform.dyPct) / 100) * expH
      ctx.save()
      ctx.globalAlpha = useInkTransform.opacity
      ctx.translate(cx, cy)
      ctx.rotate((useInkTransform.rotation * Math.PI) / 180)
      ctx.drawImage(inkSnap.canvas, -wPx / 2, -hPx / 2, wPx, hPx)
      ctx.restore()
    }

    for (const imItem of useImages.filter((i) => part !== 'under' && !i.hidden && i.zOrder === 'front')) {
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
        const pad = Math.max(24, Math.round(Math.min(expW, expH) * 0.015))
        const cx = Math.max(0, x0 - pad)
        const cy = Math.max(0, y0 - pad)
        const cw = Math.min(expW - cx, x1 - x0 + 1 + pad * 2)
        const ch = Math.min(expH - cy, y1 - y0 + 1 + pad * 2)
        const cropScale = isSignature ? Math.max(1, targetLongEdge / Math.max(cw, ch)) : 1
        const cropped = document.createElement('canvas')
        cropped.width = Math.round(cw * cropScale)
        cropped.height = Math.round(ch * cropScale)
        const cctx = cropped.getContext('2d')!
        cctx.imageSmoothingQuality = 'high'
        cctx.drawImage(out, cx, cy, cw, ch, 0, 0, cropped.width, cropped.height)
        return cropped
      }
    }
    return out
  }

  const hasExportContent = (!inkHidden && (Boolean(text.trim()) || freehandCount > 0)) || images.some((im) => !im.hidden)

  const exportBase = useMemo(
    () => sanitizeDownloadName(docTitle, isSignature ? 'tackii-signature' : 'tackii-wet-ink'),
    [docTitle, isSignature]
  )

  const handleExportPng = async (transparentOnly: boolean) => {
    flushLiveTextRef.current()
    if (transparentOnly && !hasExportContent) return
    if (!transparentOnly && !hasExportContent && bgMode !== 'photo') return
    const out = await composeExportCanvas(transparentOnly, exportRes === '4k' ? 3840 : 2400)
    out.toBlob((blob) => {
      if (blob) {
        downloadBlob(
          blob,
          transparentOnly
            ? isSignature
              ? `${exportBase}.png`
              : `${exportBase}-transparent.png`
            : isSignature
              ? `${exportBase}-sheet.png`
              : `${exportBase}.png`
        )
      }
      toast(transparentOnly ? 'Downloaded transparent PNG' : 'Downloaded sheet PNG')
    }, 'image/png')
  }

  const handleCopyPng = async () => {
    flushLiveTextRef.current()
    if (!hasExportContent) return
    const out = await composeExportCanvas(true, exportRes === '4k' ? 3840 : 2400)
    const res = await copyCanvasPngToClipboard(out, isSignature ? `${exportBase}.png` : `${exportBase}-transparent.png`)
    toast(res === 'clipboard' ? 'Copied transparent PNG to clipboard' : 'Downloaded transparent PNG')
  }

  const showShare =
    phone && !isSignature && openPop === 'download' && canShareFile(new File([' '], 'a.png', { type: 'image/png' }))
  // 'busy' while the picture is made; the file itself when the browser asks for a second tap.
  const [share, setShare] = useState<'busy' | File | null>(null)
  const shareBtnRef = useRef<HTMLButtonElement>(null)
  const shareJobRef = useRef(0)
  // A touch anywhere else can change the page, so the picture is dropped and never goes out old.
  useEffect(() => {
    if (!share) return
    const drop = (e: Event) => {
      if (shareBtnRef.current?.contains(e.target as Node)) return
      shareJobRef.current++
      setShare(null)
    }
    window.addEventListener('pointerdown', drop, true)
    window.addEventListener('keydown', drop, true)
    return () => {
      window.removeEventListener('pointerdown', drop, true)
      window.removeEventListener('keydown', drop, true)
    }
  }, [share])

  const handleShare = async () => {
    const job = ++shareJobRef.current
    const ready = share instanceof File ? share : null
    let file = ready
    if (!file) {
      setShare('busy')
      flushLiveTextRef.current()
      const blob = await composeExportCanvas(false, exportRes === '4k' ? 3840 : 2400)
        .then((out) => new Promise<Blob | null>((done) => out.toBlob(done, 'image/png')))
        .catch(() => null)
      if (job !== shareJobRef.current) return
      if (!blob) {
        setShare(null)
        return toast('Could not make the picture', 'error')
      }
      file = new File([blob], `${exportBase}.png`, { type: 'image/png' })
    }
    const res = await shareFile(file)
    if (res === 'late' && !ready) return setShare(file)
    setShare(null)
    if (res === 'cancelled') return
    closePop('download')
    if (res === 'shared') return
    downloadBlob(file, file.name)
    toast('Sharing did not work, so the picture was downloaded')
  }

  /** The whole sheet as one SVG: background, images and text boxes as pictures, the main writing as vector paths. */
  const handleExportSvg = async () => {
    const liveImages = flushLiveTextRef.current()
    if (!hasExportContent) return
    const inkSvg = inkHidden ? '' : (controllerRef.current?.getRawSvg() ?? '')
    const rect = frameRef.current?.getBoundingClientRect()
    const aspect = frameAspect ?? (rect && rect.height > 0 ? rect.width / rect.height : pageRef.current.width / Math.max(1, pageRef.current.height))
    const W = aspect >= 1 ? 2400 : Math.round(2400 * aspect)
    const H = aspect >= 1 ? Math.round(2400 / aspect) : 2400
    const n = (v: number) => Math.round(v * 100) / 100
    const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
    // A downloaded SVG must stand alone, so blob: or same-site URLs are turned into data URLs.
    const asDataUrl = async (src: string) => {
      if (src.startsWith('data:')) return src
      const blob = await (await fetch(src)).blob()
      return await new Promise<string>((resolve) => {
        const r = new FileReader()
        r.onload = () => resolve(String(r.result))
        r.readAsDataURL(blob)
      })
    }
    const parts: string[] = []
    let bgDefs = ''

    if (bgMode === 'photo' && bgPhoto) {
      const bgOp = bgPhoto.opacity ?? 1
      const bgBright = bgPhoto.brightness ?? 1
      const hasBright = Math.abs(bgBright - 1) > 0.005
      const blurR = bgBlurRadius(bgPhoto.blur, W)
      const pad = 2 * blurR
      if (hasBright || blurR > 0) {
        bgDefs =
          `<defs><filter id="wet-bg-bright" color-interpolation-filters="sRGB"><feComponentTransfer>` +
          `<feFuncR type="linear" slope="${n(bgBright)}"/><feFuncG type="linear" slope="${n(bgBright)}"/><feFuncB type="linear" slope="${n(bgBright)}"/>` +
          `</feComponentTransfer>${blurR > 0 ? `<feGaussianBlur stdDeviation="${n(blurR)}"/>` : ''}</filter></defs>`
      }
      parts.push(`<rect x="0" y="0" width="${W}" height="${H}" fill="#ffffff"/>`)
      parts.push(
        `<svg x="0" y="0" width="${W}" height="${H}">` +
          `<image href="${esc(await asDataUrl(bgPhoto.src))}" x="${n(-pad)}" y="${n(-pad)}" width="${n(W + 2 * pad)}" height="${n(H + 2 * pad)}"` +
          (bgOp < 0.999 ? ` opacity="${n(bgOp)}"` : '') +
          (bgDefs ? ` filter="url(#wet-bg-bright)"` : '') +
          ` preserveAspectRatio="xMidYMid slice"/></svg>`
      )
    } else if (bgMode === 'paper') {
      const pUrl = paperBgUrl || controllerRef.current?.getPaperBgUrl()
      if (pUrl) parts.push(`<image href="${esc(await asDataUrl(pUrl))}" x="0" y="0" width="${W}" height="${H}" preserveAspectRatio="none"/>`)
    }

    const overlay = async (im: CanvasImageItem) => {
      const c = im.kind === 'text' ? DEFAULT_IMAGE_CROP : normalizeImageCrop(im.crop)
      const visW = Math.max(0.15, 1 - c.left - c.right)
      const visH = Math.max(0.15, 1 - c.top - c.bottom)
      const w = (im.widthPct / 100) * W
      const h = w * ((im.naturalHeight * visH) / Math.max(1, im.naturalWidth * visW))
      const cx = (im.xPct / 100) * W
      const cy = (im.yPct / 100) * H
      const vb = `${n(c.left * im.naturalWidth)} ${n(c.top * im.naturalHeight)} ${n(visW * im.naturalWidth)} ${n(visH * im.naturalHeight)}`
      parts.push(
        `<g opacity="${im.opacity}" transform="translate(${n(cx)} ${n(cy)}) rotate(${n(im.rotation)})">` +
          `<svg x="${n(-w / 2)}" y="${n(-h / 2)}" width="${n(w)}" height="${n(h)}" viewBox="${vb}" preserveAspectRatio="none">` +
          `<image href="${esc(await asDataUrl(im.src))}" width="${im.naturalWidth}" height="${im.naturalHeight}"/></svg></g>`
      )
    }

    for (const im of liveImages.filter((i) => !i.hidden && i.zOrder === 'behind')) await overlay(im)

    const inner = inkSvg.match(/<svg[^>]*viewBox="([^"]+)"[^>]*>([\s\S]*)<\/svg>\s*$/)
    if (inner) {
      const box = frozenInkRef.current?.boxPct ?? textBoxPct ?? { left: 0, top: 0, width: 100, height: 100 }
      const cx = ((box.left + box.width / 2) / 100) * W
      const cy = ((box.top + box.height / 2) / 100) * H
      const dx = (inkTransform.dxPct / 100) * W
      const dy = (inkTransform.dyPct / 100) * H
      parts.push(
        `<g opacity="${inkTransform.opacity}" transform="translate(${n(cx + dx)} ${n(cy + dy)}) rotate(${n(inkTransform.rotation)}) scale(${n(inkTransform.scale)}) translate(${n(-cx)} ${n(-cy)})">` +
          `<svg x="0" y="0" width="${W}" height="${H}" viewBox="${inner[1]}" preserveAspectRatio="none">` +
          inner[2].replace(/<rect id="paper"[^>]*\/>/, '') +
          `</svg></g>`
      )
    }

    for (const im of liveImages.filter((i) => !i.hidden && i.zOrder === 'front')) await overlay(im)

    if (!parts.length) return
    const svgText =
      `<svg xmlns="http://www.w3.org/2000/svg" xmlns:pen="https://github.com/public/pen/ns/1" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}">\n` +
      (bgDefs ? `${bgDefs}\n` : '') +
      parts.join('\n') +
      `\n</svg>\n`
    downloadBlob(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), `${exportBase}.svg`)
    toast('Downloaded SVG')
  }

  /** The page as the video needs it, or null while its handwriting is still loading. */
  const getVideoPage = async (): Promise<WetVideoPage | null> => {
    const take = controllerRef.current?.getInkTake()
    if (!take) return null
    const box = frozenInkRef.current?.boxPct ?? measureTextBoxPct(take.plan, pageRef.current) ?? { left: 0, top: 0, width: 100, height: 100 }
    const from = { x: (box.left + box.width / 2) / 100, y: (box.top + box.height / 2) / 100 }
    // Moved ink that is still being written gets its final place only when it is done.
    const anchor = pendingAnchorRef.current
    return {
      take,
      sheet: { ...pageRef.current },
      quality: QUALITY_LEVELS[take.settings.quality] ?? QUALITY_LEVELS.medium,
      speed: speedMultiplier(speedIdRef.current),
      under: await composeExportCanvas(false, 1920, undefined, 'under'),
      over: await composeExportCanvas(false, 1920, undefined, 'over'),
      place: {
        from,
        to: anchor
          ? { x: anchor.cx / 100, y: anchor.cy / 100 }
          : { x: from.x + inkTransform.dxPct / 100, y: from.y + inkTransform.dyPct / 100 },
        scale: inkTransform.scale,
        rotation: inkTransform.rotation,
        opacity: inkTransform.opacity,
      },
    }
  }

  const handleExportVideo = async () => {
    flushLiveTextRef.current()
    try {
      const { default: Dialog } = await import('./WetInkVideoDialog')
      setVideoDialog(() => Dialog)
    } catch {
      toast('Could not open the video recorder. Check your connection and try again.')
    }
  }

  const handleOverlayFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    const dropAt = pendingImgSpotRef.current
    pendingImgSpotRef.current = null
    if (!file) return
    const loaded = await readImageFileAsDataUrl(file)
    const item: CanvasImageItem = {
      id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: file.name,
      src: loaded.src,
      naturalWidth: loaded.width,
      naturalHeight: loaded.height,
      xPct: dropAt ? Math.max(10, Math.min(90, dropAt.xPct)) : 50,
      yPct: dropAt ? Math.max(10, Math.min(90, dropAt.yPct)) : 50,
      widthPct: 28,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
    }
    trackFeature('image')
    freezeInkSoon()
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
    pushHistory()
    if (!freehandOnRef.current) ensureInkFrozen()
    setBgPhoto({ src: loaded.src, name: file.name, width: loaded.width, height: loaded.height })
    setBgMode('photo')
    setOpenPop(null)
  }

  const wordCount = text.trim() ? text.trim().split(/\s+/).length : 0
  const hasInk = Boolean(text.trim() || freehandCount > 0)
  const sizeAspect = CANVAS_SIZES.find((sz) => sz.id === canvasSize)?.aspect
  const photoAspect = bgMode === 'photo' && bgPhoto ? clampAspect(bgPhoto.width / Math.max(1, bgPhoto.height)) : null
  const frameAspect: number | null = isSignature
    ? photoAspect
    : canvasSize === 'custom'
      ? clampAspect(customSize.w / Math.max(1, customSize.h))
      : sizeAspect ?? photoAspect
  const isSolidBg = bgMode === 'photo' && bgPhoto?.name === SOLID_BG_NAME

  const applySolidBackground = (color: string) => {
    pushHistory(captureCanvasSnapshot(), true)
    const rect = frameRef.current?.getBoundingClientRect()
    const aspect = frameAspect ?? (rect && rect.height > 0 ? rect.width / rect.height : 1.25)
    if (!freehandOnRef.current) ensureInkFrozen()
    setBgColor(color)
    setBgPhoto(solidBgPhoto(color, aspect))
    setBgMode('photo')
  }

  const deleteBgPhoto = () => {
    pushHistory()
    setBgPhoto(null)
    setBgMode('paper')
    if (canvasStateRef.current.selectedId === 'bg') setSelectedId(null)
  }

  const handleDetachBgPhoto = () => {
    if (!bgPhoto || isSolidBg) return
    pushHistory()
    const detached: CanvasImageItem = {
      id: `img-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
      name: bgPhoto.name || 'Background photo',
      src: bgPhoto.src,
      naturalWidth: bgPhoto.width,
      naturalHeight: bgPhoto.height,
      xPct: 50,
      yPct: 50,
      widthPct: 80,
      rotation: 0,
      opacity: bgPhoto.opacity ?? 1,
      zOrder: 'behind',
    }
    setImages((prev) => [...prev, detached])
    setBgPhoto(null)
    setBgMode('paper')
    setSelectedId(detached.id)
    if (freehandOn) {
      setFreehandOn(false)
      controllerRef.current?.setFreehand(false)
    }
  }

  const changeCanvasSize = (next: CanvasSizeId, nextCustom = customSize, record = true) => {
    if (record) pushHistory()
    // The page reshapes and the ink is rewritten for it. Like a Hand or Pen change, keep the ink's spot as an
    // anchor so the redraw is frozen back in place, instead of leaving the whole canvas (paper included) shifted.
    refreshInkInPlace(() => {
      setCanvasSize(next)
      setCustomSize(nextCustom)
      setCustomDraftW(String(nextCustom.w))
      setCustomDraftH(String(nextCustom.h))
    })
  }

  const commitCustomSize = (wStr = customDraftW, hStr = customDraftH) => {
    const limit = (v: string, was: number) => Math.max(100, Math.min(8000, Math.round(Number(v) || was)))
    const { w: nw, h: nh } = clampCustomSize({ w: limit(wStr, customSize.w), h: limit(hStr, customSize.h) })
    setCustomDraftW(String(nw))
    setCustomDraftH(String(nh))
    if (nw === customSize.w && nh === customSize.h && canvasSize === 'custom') return
    changeCanvasSize('custom', { w: nw, h: nh }, true)
  }

  const inkHitAt = (clientX: number, clientY: number) => {
    const baseBox = frozenInk?.boxPct ?? textBoxPct
    const rect = frameRef.current?.getBoundingClientRect()
    if (!baseBox || !rect) return false
    const xPct = ((clientX - rect.left) / Math.max(1, rect.width)) * 100
    const yPct = ((clientY - rect.top) / Math.max(1, rect.height)) * 100
    const cx = baseBox.left + baseBox.width / 2 + inkTransform.dxPct
    const cy = baseBox.top + baseBox.height / 2 + inkTransform.dyPct
    const hw = (baseBox.width * inkTransform.scale) / 2
    const hh = (baseBox.height * inkTransform.scale) / 2
    return xPct >= cx - hw - 5 && xPct <= cx + hw + 5 && yPct >= cy - hh - 6 && yPct <= cy + hh + 6
  }

  // Drag with the wheel button, or hold Space and drag, to move the view. A plain drag selects (useMultiSelect).
  const handleStagePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== 'mouse') return
    const mid = e.button === 1
    if (!mid && (e.button !== 0 || freehandOn || !multi.spaceDown.current)) return
    if (!mid) {
      const tgt = e.target as Element | null
      if (tgt?.closest('button, input, textarea, select, label, a, .wet-select-box, .canva-float-bar, .wet-img-wrap, .wet-img-layer, .sheet-ctx-menu')) return
      if (!inkHidden && inkHitAt(e.clientX, e.clientY)) return
    } else {
      e.preventDefault()
    }
    const el = stageScrollRef.current
    if (!el) return
    panRef.current = { pointerId: e.pointerId, x: e.clientX, y: e.clientY, left: el.scrollLeft, top: el.scrollTop, moved: false }
  }

  const handleStagePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== e.pointerId) return
    const dx = e.clientX - pan.x
    const dy = e.clientY - pan.y
    if (!pan.moved && Math.hypot(dx, dy) < 4) return
    if (!pan.moved) {
      pan.moved = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Pointer already released
      }
      setIsPanning(true)
    }
    const el = stageScrollRef.current
    if (!el) return
    el.scrollLeft = pan.left - dx
    el.scrollTop = pan.top - dy
  }

  const finishStagePan = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== e.pointerId) return
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Capture already released
    }
    panRef.current = null
    setIsPanning(false)
  }
  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const clampZoom = (v: number) => Math.max(0.6, Math.min(2, Math.round(v * 100) / 100))

  const canvasStateRef = useRef({
    text,
    images,
    inkTransform,
    inkHidden,
    bgMode,
    bgPhoto,
    selectedId,
    freehandOn,
    freehandCount,
    hasInk,
    style: {
      hand,
      nibId,
      specialInkId,
      inkColor,
      nibWidth,
      letterSize,
      variation,
      flex,
      paperPreset,
      ruling,
      canvasSize,
      customSize,
      bgColor,
      wrapWidthMm: mainWrapWidthMm,
    } satisfies WetSheetStyle,
  })
  canvasStateRef.current = {
    text,
    images,
    inkTransform,
    inkHidden,
    bgMode,
    bgPhoto,
    selectedId,
    freehandOn,
    freehandCount,
    hasInk,
    style: {
      hand,
      nibId,
      specialInkId,
      inkColor,
      nibWidth,
      letterSize,
      variation,
      flex,
      paperPreset,
      ruling,
      canvasSize,
      customSize: { ...customSize },
      bgColor,
      wrapWidthMm: mainWrapWidthMm,
    },
  }

  const captureCanvasSnapshot = useCallback((): WetCanvasSnapshot => {
    const cur = canvasStateRef.current
    return {
      text: cur.text,
      freehandStrokes: controllerRef.current?.exportFreehandStrokes() ?? [],
      images: cur.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
        crop: im.crop ? { ...im.crop } : undefined,
      })),
      inkTransform: { ...cur.inkTransform },
      inkHidden: cur.inkHidden,
      bgMode: cur.bgMode,
      bgPhoto: cur.bgPhoto ? { ...cur.bgPhoto } : null,
      style: { ...cur.style, customSize: { ...cur.style.customSize } },
      selectedId: cur.selectedId,
    }
  }, [])

  const pushHistory = useCallback((snap: WetCanvasSnapshot = captureCanvasSnapshot(), oncePerPress = false) => {
    editedRef.current = true
    lastTextHistoryAtRef.current = 0
    if (oncePerPress && pushedPressRef.current === pressRef.current) return
    pushedPressRef.current = pressRef.current
    undoStackRef.current = [...undoStackRef.current, snap].slice(-40)
    redoStackRef.current = []
    setHistoryVersion((v) => v + 1)
  }, [captureCanvasSnapshot])

  onStrokeCommitRef.current = (beforeStrokes: SerializedStroke[]) => {
    lastStrokesRef.current = controllerRef.current?.exportFreehandStrokes() ?? lastStrokesRef.current
    const snap = captureCanvasSnapshot()
    snap.freehandStrokes = beforeStrokes
    pushHistory(snap)
  }

  const setLiveIdsSync = (next: string[]) => {
    liveTextIdsRef.current = next
    setLiveTextIds(next)
  }

  const cancelAllLiveText = useCallback(() => {
    if (liveRafRef.current) {
      cancelAnimationFrame(liveRafRef.current)
      liveRafRef.current = 0
    }
    activeLiveRef.current?.session.cancel()
    activeLiveRef.current = null
    liveQueueRef.current = []
    liveTextIdsRef.current = []
    setLiveTextIds([])
  }, [])

  useEffect(() => {
    return () => {
      if (liveRafRef.current) cancelAnimationFrame(liveRafRef.current)
      activeLiveRef.current?.session.cancel()
    }
  }, [])

  const dropDoodleEdit = () => {
    doodleEditRef.current = null
    setDoodleEdit(null)
  }

  const restoreSnapshot = useCallback((snap: WetCanvasSnapshot) => {
    cancelAllLiveText()
    dropDoodleEdit()
    editedRef.current = true
    lastTextHistoryAtRef.current = 0
    pendingAnchorRef.current = null
    freezeWhenDoneRef.current = false
    setFrozenInk(null)
    frozenInkRef.current = null
    setEditingTextId(null)
    setCroppingId(null)
    inkTransformRef.current = { ...snap.inkTransform }
    bgModeRef.current = snap.bgMode
    selectedIdRef.current = snap.selectedId
    mainWrapWidthMmRef.current = snap.style.wrapWidthMm ?? null
    setText(snap.text)
    setImages(
      snap.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
        crop: im.crop ? { ...im.crop } : undefined,
      }))
    )
    setInkTransform({ ...snap.inkTransform })
    setInkHidden(snap.inkHidden)
    setBgMode(snap.bgMode)
    setBgPhoto(snap.bgPhoto ? { ...snap.bgPhoto } : null)
    setHand(snap.style.hand)
    setNibId(snap.style.nibId)
    setSpecialInkId(snap.style.specialInkId)
    setInkColor(snap.style.inkColor)
    setNibWidth(snap.style.nibWidth)
    setLetterSize(snap.style.letterSize)
    setVariation(snap.style.variation)
    setFlex(snap.style.flex)
    setPaperPreset(snap.style.paperPreset)
    setRuling(snap.style.ruling)
    setCanvasSize(snap.style.canvasSize)
    setCustomSize({ ...snap.style.customSize })
    setCustomDraftW(String(snap.style.customSize.w))
    setCustomDraftH(String(snap.style.customSize.h))
    setBgColor(snap.style.bgColor)
    setMainWrapWidthMm(snap.style.wrapWidthMm ?? null)
    setSelectedId(snap.selectedId)
    controllerRef.current?.loadSheet(snap, true)
    freezeLoadedInk(snap)
  }, [cancelAllLiveText])

  // Editing a text box happens in the side panel: move the cursor there and flash it once so it's easy to find.
  useEffect(() => {
    if (!editingTextId) return
    // The field is hidden until its tab (phones) or the folded panel is open, and a hidden field can't take focus.
    if ((phone && openPop !== 'text') || panelHidden) {
      setPanelHidden(false)
      setOpenPop('text')
      return
    }
    setEditingTextId(null)
    requestAnimationFrame(() => {
      const ta = textareaRef.current
      if (!ta) return
      ta.focus()
      ta.setSelectionRange(ta.value.length, ta.value.length)
      ta.classList.remove('is-flash')
      void ta.offsetWidth
      ta.classList.add('is-flash')
    })
  }, [editingTextId, phone, openPop, panelHidden])

  useEffect(() => {
    if (editingTextId && selectedId !== editingTextId) {
      setEditingTextId(null)
    }
  }, [selectedId, editingTextId])

  const renderTextLayerAsset = (data: CanvasTextData): { src: string; width: number; height: number; pending: boolean; isWet: boolean } => {
    if ((data.renderMode ?? 'wet-ink') !== 'font') {
      const res = controllerRef.current?.renderFloatingWetInk({
        text: data.text,
        hand: data.hand ?? hand,
        nibId: data.nibId ?? nibId,
        specialInkId: data.specialInkId ?? null,
        inkColor: data.color,
        letterSize: data.letterSize,
        nibWidth: data.nibWidth,
        flex: data.flex,
        variation: data.variation,
        wrapWidthMm: data.wrapWidthMm,
        seed: data.seed ?? 42,
      })
      if (res && res.src && res.width > 0) {
        return {
          src: res.src,
          width: res.width,
          height: res.height,
          pending: res.waitingForLearned,
          isWet: !res.waitingForLearned,
        }
      }
      const fallback = renderTextLayerDataUrl(data)
      return { ...fallback, pending: Boolean(res?.waitingForLearned), isWet: false }
    }
    const fallback = renderTextLayerDataUrl(data)
    return { ...fallback, pending: false, isWet: false }
  }

  const commitLiveBitmapToImages = (id: string, bmp: WetSignatureBitmap, pending = false) => {
    const updater = (prev: CanvasImageItem[]) =>
      prev.map((im) => {
        if (im.id !== id || im.kind !== 'text' || !im.textData) return im
        return {
          ...im,
          src: bmp.dataUrl,
          naturalWidth: bmp.width,
          naturalHeight: bmp.height,
          textData: { ...im.textData, pending },
        }
      })
    const next = updater(canvasStateRef.current.images)
    canvasStateRef.current.images = next
    setImages(next)
  }

  const startLiveRaf = () => {
    if (liveRafRef.current) cancelAnimationFrame(liveRafRef.current)
    liveLastTsRef.current = performance.now()
    const stepLiveLoop = (now: number) => {
      liveRafRef.current = 0
      const active = activeLiveRef.current
      if (!active) return
      const dt = Math.min(Math.max((now - liveLastTsRef.current) / 1000, 0), 0.05)
      liveLastTsRef.current = now
      const targetCanvas = liveCanvasMapRef.current.get(active.id) ?? null
      const finished = active.session.step(dt, speedMultiplier(speedIdRef.current), targetCanvas)
      const hasMoreQueued = liveQueueRef.current.length > 0
      if (finished || (hasMoreQueued && !active.session.isWriting())) {
        const bmp = active.session.finishNow(targetCanvas)
        activeLiveRef.current = null
        if (bmp) commitLiveBitmapToImages(active.id, bmp, false)
        setLiveIdsSync(liveTextIdsRef.current.filter((x) => x !== active.id))
        pumpNextLive()
        return
      }
      liveRafRef.current = requestAnimationFrame(stepLiveLoop)
    }
    liveRafRef.current = requestAnimationFrame(stepLiveLoop)
  }

  const pumpNextLive = () => {
    while (liveQueueRef.current.length > 0) {
      const next = liveQueueRef.current.shift()!
      const liveItem = canvasStateRef.current.images.find((im) => im.id === next.id && im.kind === 'text' && im.textData)
      if (!liveItem || !liveItem.textData || (next.data.renderMode ?? 'wet-ink') === 'font' || !next.data.text.trim()) {
        setLiveIdsSync(liveTextIdsRef.current.filter((x) => x !== next.id))
        continue
      }
      const started = controllerRef.current?.startFloatingWetInk({
        text: next.data.text,
        hand: next.data.hand ?? hand,
        nibId: next.data.nibId ?? nibId,
        specialInkId: next.data.specialInkId ?? null,
        inkColor: next.data.color,
        letterSize: next.data.letterSize,
        nibWidth: next.data.nibWidth,
        flex: next.data.flex,
        variation: next.data.variation,
        wrapWidthMm: next.data.wrapWidthMm,
        seed: next.data.seed ?? 42,
      })
      if (started?.session) {
        const session = started.session
        const upd = canvasStateRef.current.images.map((im) => {
          if (im.id !== next.id || im.kind !== 'text' || !im.textData) return im
          const nextWPct =
            im.naturalWidth > 0
              ? Math.max(8, Math.min(86, im.widthPct * (session.width / Math.max(1, im.naturalWidth))))
              : Math.max(7, Math.min(58, Math.round((session.width / 960) * 56)))
          return {
            ...im,
            naturalWidth: session.width,
            naturalHeight: session.height,
            widthPct: nextWPct,
            textData: { ...im.textData, pending: started.waitingForLearned },
          }
        })
        canvasStateRef.current.images = upd
        setImages(upd)
        const c = liveCanvasMapRef.current.get(next.id)
        if (c) {
          if (c.width !== session.width) c.width = session.width
          if (c.height !== session.height) c.height = session.height
          c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
        }
        activeLiveRef.current = { id: next.id, session }
        if (!liveTextIdsRef.current.includes(next.id)) {
          setLiveIdsSync([...liveTextIdsRef.current, next.id])
        }
        startLiveRaf()
        return
      }
      const fallback = renderTextLayerDataUrl(next.data)
      const upd = canvasStateRef.current.images.map((im) => {
        if (im.id !== next.id || im.kind !== 'text' || !im.textData) return im
        return {
          ...im,
          src: fallback.src,
          naturalWidth: fallback.width,
          naturalHeight: fallback.height,
          textData: { ...im.textData, pending: Boolean(started?.waitingForLearned) },
        }
      })
      canvasStateRef.current.images = upd
      setImages(upd)
      setLiveIdsSync(liveTextIdsRef.current.filter((x) => x !== next.id))
    }
  }

  const flushAllLiveText = (): CanvasImageItem[] => {
    if (liveRafRef.current) {
      cancelAnimationFrame(liveRafRef.current)
      liveRafRef.current = 0
    }
    const patches = new Map<string, { src: string; width: number; height: number; pending: boolean }>()
    const active = activeLiveRef.current
    activeLiveRef.current = null
    if (active) {
      const bmp = active.session.finishNow(liveCanvasMapRef.current.get(active.id) ?? null)
      if (bmp) {
        patches.set(active.id, { src: bmp.dataUrl, width: bmp.width, height: bmp.height, pending: false })
      }
    }
    const remaining = liveQueueRef.current.splice(0, liveQueueRef.current.length)
    for (const q of remaining) {
      if ((q.data.renderMode ?? 'wet-ink') === 'font' || !q.data.text.trim()) continue
      const rendered = renderTextLayerAsset(q.data)
      patches.set(q.id, { src: rendered.src, width: rendered.width, height: rendered.height, pending: rendered.pending })
    }
    if (liveTextIdsRef.current.length > 0) setLiveIdsSync([])
    if (patches.size === 0) return canvasStateRef.current.images
    const nextImages = canvasStateRef.current.images.map((im) => {
      const p = patches.get(im.id)
      if (!p || im.kind !== 'text' || !im.textData) return im
      return {
        ...im,
        src: p.src,
        naturalWidth: p.width,
        naturalHeight: p.height,
        textData: { ...im.textData, pending: p.pending },
      }
    })
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    return nextImages
  }
  flushLiveTextRef.current = flushAllLiveText

  const stopLiveForId = (id: string) => {
    liveQueueRef.current = liveQueueRef.current.filter((q) => q.id !== id)
    if (liveTextIdsRef.current.includes(id)) {
      setLiveIdsSync(liveTextIdsRef.current.filter((x) => x !== id))
    }
    if (activeLiveRef.current?.id === id) {
      if (liveRafRef.current) {
        cancelAnimationFrame(liveRafRef.current)
        liveRafRef.current = 0
      }
      activeLiveRef.current.session.cancel()
      activeLiveRef.current = null
      pumpNextLive()
    }
  }

  const startLiveForTextBox = (id: string, data: CanvasTextData) => {
    if (dryNowOnRef.current || (data.renderMode ?? 'wet-ink') === 'font' || !data.text.trim()) return
    liveQueueRef.current = liveQueueRef.current.filter((q) => q.id !== id)
    if (activeLiveRef.current) {
      const prev = activeLiveRef.current
      activeLiveRef.current = null
      if (liveRafRef.current) {
        cancelAnimationFrame(liveRafRef.current)
        liveRafRef.current = 0
      }
      if (prev.id === id) {
        prev.session.cancel()
      } else {
        const bmp = prev.session.finishNow(liveCanvasMapRef.current.get(prev.id) ?? null)
        if (bmp) commitLiveBitmapToImages(prev.id, bmp, false)
        setLiveIdsSync(liveTextIdsRef.current.filter((x) => x !== prev.id))
      }
    }
    liveQueueRef.current.push({ id, data })
    if (!liveTextIdsRef.current.includes(id)) {
      setLiveIdsSync([...liveTextIdsRef.current, id])
    }
    pumpNextLive()
  }

  const replayAllFloatingText = () => {
    cancelAllLiveText()
    const items = canvasStateRef.current.images.filter(
      (im) => im.kind === 'text' && !im.hidden && im.textData && (im.textData.renderMode ?? 'wet-ink') !== 'font' && im.textData.text.trim()
    )
    if (!items.length) return
    for (const im of items) {
      liveQueueRef.current.push({ id: im.id, data: im.textData! })
      const c = liveCanvasMapRef.current.get(im.id)
      if (c) c.getContext('2d')?.clearRect(0, 0, c.width, c.height)
    }
    setLiveIdsSync(items.map((i) => i.id))
    requestAnimationFrame(() => pumpNextLive())
  }

  const deleteOverlayById = (id: string) => {
    stopLiveForId(id)
    pushHistory()
    const next = canvasStateRef.current.images.filter((im) => im.id !== id)
    canvasStateRef.current.images = next
    setImages(next)
    if (selectedId === id) setSelectedId(null)
    if (editingTextId === id) setEditingTextId(null)
    if (croppingId === id) setCroppingId(null)
  }

  onAnimFinishedRef.current = (snap: FrozenInkLayer) => {
    freezeWhenDoneRef.current = false
    applyFrozenSnapWithAnchor(snap, pendingAnchorRef.current)
    pendingAnchorRef.current = null
  }

  onLearnedReadyRef.current = () => {
    const anchor = pendingAnchorRef.current
    if (dryNowOnRef.current && (anchor || frozenInkRef.current || bgModeRef.current !== 'paper' || selectedIdRef.current === 'ink')) {
      const snap = controllerRef.current?.captureInkLayer() ?? null
      if (snap) {
        applyFrozenSnapWithAnchor(snap, anchor)
        pendingAnchorRef.current = null
      }
    }
    const pendingIds = canvasStateRef.current.images
      .filter((im) => im.kind === 'text' && im.textData?.renderMode !== 'font' && im.textData?.pending)
      .map((im) => ({ id: im.id, data: im.textData! }))
    if (pendingIds.length > 0 && !dryNowOnRef.current) {
      for (const p of pendingIds) startLiveForTextBox(p.id, p.data)
      return
    }
    setImages((prev) => {
      if (!prev.some((im) => im.kind === 'text' && im.textData?.renderMode !== 'font' && im.textData?.pending)) {
        return prev
      }
      let changed = false
      const next = prev.map((im) => {
        if (im.kind !== 'text' || !im.textData || im.textData.renderMode === 'font' || !im.textData.pending) return im
        const asset = renderTextLayerAsset(im.textData)
        if (asset.pending || !asset.isWet) return im
        changed = true
        const nextWPct = Math.max(7, Math.min(58, Math.round((asset.width / 960) * 56)))
        return {
          ...im,
          src: asset.src,
          naturalWidth: asset.width,
          naturalHeight: asset.height,
          widthPct: nextWPct,
          textData: { ...im.textData, pending: false },
        }
      })
      return changed ? next : prev
    })
  }

  const handleAddTextLayer = (at?: { xPct: number; yPct: number }) => {
    trackFeature('text box')
    freezeInkSoon()
    pushHistory()
    const baseStyle = lastUsedTextStyleRef.current
    const textData: CanvasTextData = {
      text: 'New text',
      color: baseStyle.inkColor,
      font: 'hand',
      renderMode: 'wet-ink',
      hand: baseStyle.hand,
      nibId: baseStyle.nibId,
      specialInkId: baseStyle.specialInkId,
      letterSize: baseStyle.letterSize,
      variation: baseStyle.variation,
      nibWidth: baseStyle.nibWidth,
      flex: baseStyle.flex,
      seed: Math.floor(Math.random() * 10000),
    }
    const id = `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    let src = EMPTY_TEXT_SRC
    let width = 320
    let height = 140
    let widthPct = 24
    let pending = false
    let startLive = false

    if (dryNowOnRef.current) {
      const rendered = renderTextLayerAsset(textData)
      src = rendered.src
      width = rendered.width
      height = rendered.height
      pending = rendered.pending
      widthPct = rendered.isWet
        ? Math.max(7, Math.min(58, Math.round((rendered.width / 960) * 56)))
        : Math.max(10, Math.min(42, Math.round((rendered.width / 1200) * 100)))
    } else {
      flushAllLiveText()
      const started = controllerRef.current?.startFloatingWetInk({
        text: textData.text,
        hand: baseStyle.hand,
        nibId: baseStyle.nibId,
        specialInkId: baseStyle.specialInkId,
        inkColor: baseStyle.inkColor,
        letterSize: baseStyle.letterSize,
        nibWidth: baseStyle.nibWidth,
        flex: baseStyle.flex,
        variation: baseStyle.variation,
        seed: textData.seed ?? 42,
      })
      if (started?.session) {
        width = started.session.width
        height = started.session.height
        pending = started.waitingForLearned
        widthPct = Math.max(7, Math.min(58, Math.round((width / 960) * 56)))
        activeLiveRef.current = { id, session: started.session }
        startLive = true
      } else {
        const fallback = renderTextLayerDataUrl(textData)
        src = fallback.src
        width = fallback.width
        height = fallback.height
        pending = Boolean(started?.waitingForLearned)
        widthPct = Math.max(10, Math.min(42, Math.round((width / 1200) * 100)))
      }
    }

    const item: CanvasImageItem = {
      id,
      kind: 'text',
      textData: { ...textData, pending },
      name: 'New text',
      src,
      naturalWidth: width,
      naturalHeight: height,
      xPct: at ? Math.max(12, Math.min(88, at.xPct)) : 50,
      yPct: at ? Math.max(12, Math.min(88, at.yPct)) : isSignature ? 74 : 76,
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
    const nextImages = [...canvasStateRef.current.images, item]
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    setSelectedId(item.id)
    setEditingTextId(null)
    setCroppingId(null)
    if (startLive) {
      setLiveIdsSync([id])
      startLiveRaf()
    }
  }

  /** Draws a doodle and puts it on the page: in place of `target`, or as a new item on a free spot. */
  const putDoodle = (data: CanvasDoodleData, target?: CanvasImageItem) => {
    // The same offscreen ink writes text boxes live; one still being written is finished first.
    const images = flushLiveTextRef.current()
    const pic = controllerRef.current?.renderDoodle(data) ?? plainDoodlePicture(data.strokes, data.color, data.lineWidth * 4)
    const longPx = Math.max(pic.width, pic.height)
    const look = {
      kind: 'doodle' as const,
      doodleData: data,
      name: data.prompt,
      src: pic.dataUrl,
      naturalWidth: pic.width,
      naturalHeight: pic.height,
    }
    let next: CanvasImageItem[]
    if (target) {
      pushHistory(captureCanvasSnapshot(), true)
      const longPct = (target.widthPct * Math.max(target.naturalWidth, target.naturalHeight)) / target.naturalWidth
      next = images.map((im) => (im.id === target.id ? { ...im, ...look, widthPct: (longPct * pic.width) / longPx } : im))
    } else {
      trackFeature('doodle')
      freezeInkSoon()
      pushHistory()
      const W = frameRef.current?.offsetWidth || 1
      const H = frameRef.current?.offsetHeight || 1
      const w = (0.42 * Math.min(W, H) * pic.width) / longPx
      const h = (w * pic.height) / pic.width
      const pad = 0.04 * Math.min(W, H)
      const taken = selectItems().map((b) => ({
        x: (b.left / 100) * W,
        y: (b.top / 100) * H,
        w: ((b.right - b.left) / 100) * W,
        h: ((b.bottom - b.top) / 100) * H,
      }))
      const spot = findFreeSpot(w, h, { x: pad, y: pad, w: W - pad * 2, h: H - pad * 2 }, taken)
      const id = `dood-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
      next = [
        ...images,
        {
          ...look,
          id,
          xPct: ((spot.x + w / 2) / W) * 100,
          yPct: ((spot.y + h / 2) / H) * 100,
          widthPct: (w / W) * 100,
          rotation: 0,
          opacity: 1,
          zOrder: 'front',
        },
      ]
      doodleTargetRef.current = id
      if (freehandOn) {
        setFreehandOn(false)
        controllerRef.current?.setFreehand(false)
      }
      setCroppingId(null)
      setSelectedId(id)
    }
    canvasStateRef.current.images = next
    setImages(next)
  }

  /** Runs `change` with a doodle's newest settings once the ink is ready; of several quick calls only the last one draws. */
  const editDoodle = async (edit: { id: string; data: CanvasDoodleData }, waitMs = 0) => {
    doodleEditRef.current = edit
    setDoodleEdit(edit)
    if (waitMs) await new Promise((done) => window.setTimeout(done, waitMs))
    await controllerRef.current?.warmFloating()
    if (doodleEditRef.current !== edit) return
    dropDoodleEdit()
    const target = canvasStateRef.current.images.find((im) => im.id === edit.id)
    if (target || !edit.id) putDoodle(edit.data, target)
  }

  const updateDoodle = (item: CanvasImageItem, patch: Partial<CanvasDoodleData>) => {
    const pending = doodleEditRef.current
    const data = pending?.id === item.id ? pending.data : item.doodleData!
    void editDoodle({ id: item.id, data: { ...data, ...patch } }, 90)
  }

  const pickDoodleTake = (take: Pick<CanvasDoodleData, 'prompt' | 'strokes' | 'seed'>) => {
    const { images: all, selectedId: sel } = canvasStateRef.current
    const target = all.find((im) => im.id === sel && im.id === doodleTargetRef.current)
    const look = target?.doodleData ?? { color: inkColor, specialInkId, lineWidth: DOODLE_LINE.start }
    void editDoodle({ id: target?.id ?? '', data: { ...look, ...take } })
  }

  const openDoodle = () => {
    // Takes that already gave a doodle are done with, so Doodle starts with a new idea.
    if (doodleTargetRef.current) setDoodle(null)
    doodleTargetRef.current = null
    setSelectedId(null)
    showDoodlePanel()
  }

  const redrawDoodle = (item: CanvasImageItem) => {
    doodleTargetRef.current = item.id
    setDoodle(createDoodleBlock(0, 0, item.doodleData!.prompt, item.doodleData!.color))
    showDoodlePanel()
  }

  const showDoodlePanel = () => {
    void controllerRef.current?.warmFloating()
    setDoodleOpen(true)
    if (phone) setOpenPop('doodle')
    else setPanelHidden(false)
  }

  // Going to the text again brings its field back.
  useEffect(() => {
    if (selectedId === 'ink' || images.some((im) => im.id === selectedId && im.kind === 'text')) setDoodleOpen(false)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId])

  /** A normal font turns the main text into a text box, so it has everything a box has. */
  const mainToFontBox = (font: CanvasTextFont) => {
    if (!canvasStateRef.current.text.trim()) return
    pushHistory()
    const copy = copyItem('ink')
    if (!copy?.textData) return
    const cur = canvasStateRef.current
    const wrap = cur.style.wrapWidthMm ?? null
    const lines = handwritingText(cur.text, { ...DEFAULT_PARAMETERS, letterSize: cur.style.letterSize, wrapWidthMm: wrap }, pageRef.current)
    const textData: CanvasTextData = { ...copy.textData, renderMode: 'font', font, text: lines }
    const picture = renderTextLayerDataUrl(textData)
    // A copy sits a little off; this one takes the text's own place.
    const x = copy.xPct - 4
    const y = copy.yPct - 4
    const wasMain = { text: cur.text, lines, unit: copy.widthPct / picture.width, x, y, ink: cur.inkTransform, wrap }
    const box: CanvasImageItem = {
      ...copy,
      textData: { ...textData, wasMain },
      src: picture.src,
      naturalWidth: picture.width,
      naturalHeight: picture.height,
      xPct: x,
      yPct: y,
    }
    if (freehandCount > 0) {
      // The pen drawing stays where it is.
      setText('')
      refreshInkInPlace((instant) => controllerRef.current?.setParams({ text: '' }, { restart: true, instant }))
    } else {
      deleteMainInk(false)
    }
    const next = [...canvasStateRef.current.images, box]
    canvasStateRef.current.images = next
    setImages(next)
    setSelectedId(box.id)
  }

  /** A hand gives the main text back, so Replay and video work on it again. */
  const restoreMain = (box: CanvasImageItem, patch: Partial<CanvasTextData>) => {
    const data = { ...box.textData!, ...patch }
    const was = data.wasMain!
    const back = mainFromBox({ ...box, textData: box.textData! }, was)
    const toHand = patch.hand ?? hand
    const color = data.color ?? inkColor
    const special = data.specialInkId ?? null
    const instant = dryNowOnRef.current
    const next = canvasStateRef.current.images.filter((im) => im.id !== box.id)
    canvasStateRef.current.images = next
    setImages(next)
    setInkTransform(back.ink)
    inkTransformRef.current = back.ink
    pendingAnchorRef.current =
      freehandCount === 0 && (back.moved || hasInkTransform(back.ink)) ? { mode: 'center', cx: box.xPct, cy: box.yPct } : null
    setFrozenInk(null)
    frozenInkRef.current = null
    setInkHidden(false)
    setMainWrapWidthMm(was.wrap)
    mainWrapWidthMmRef.current = was.wrap
    lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, hand: toHand, inkColor: color, specialInkId: special }
    setHand(toHand)
    setText(back.text)
    setInkColor(color)
    setSpecialInkId(special)
    controllerRef.current?.setParams({ text: back.text, letters: toHand, wrapWidthMm: was.wrap }, { restart: true, immediate: true, instant })
    controllerRef.current?.applyInk(color, special, instant)
    setSelectedId('ink')
  }

  const updateTextLayer = (
    id: string,
    patch: Partial<CanvasTextData>,
    recordHistory = false,
    debounceSynthesis = false,
    settle = false
  ) => {
    if (recordHistory) pushHistory()
    const target = canvasStateRef.current.images.find((im) => im.id === id)
    const toInk = patch.renderMode && patch.renderMode !== 'font'
    // Unless new main text was typed meanwhile.
    if (target?.textData?.wasMain && target.textData.renderMode === 'font' && toInk && !canvasStateRef.current.text.trim()) {
      restoreMain(target, patch)
      return
    }
    if (floatTextTimerRef.current !== null) {
      window.clearTimeout(floatTextTimerRef.current)
      floatTextTimerRef.current = null
    }
    const existing = canvasStateRef.current.images.find((im) => im.id === id && im.kind === 'text' && im.textData)
    const nextDataSync: CanvasTextData | null = existing?.textData
      ? { ...existing.textData, ...patch }
      : null
    const nextModeSync = nextDataSync?.renderMode ?? 'wet-ink'
    const willAnimateLive = !settle && !dryNowOnRef.current && nextModeSync !== 'font' && Boolean(nextDataSync?.text.trim())
    if (nextDataSync) {
      lastUsedTextStyleRef.current = {
        hand: nextDataSync.hand ?? lastUsedTextStyleRef.current.hand,
        nibId: nextDataSync.nibId ?? lastUsedTextStyleRef.current.nibId,
        specialInkId:
          nextDataSync.specialInkId !== undefined
            ? nextDataSync.specialInkId
            : lastUsedTextStyleRef.current.specialInkId,
        inkColor: nextDataSync.color ?? lastUsedTextStyleRef.current.inkColor,
        letterSize: nextDataSync.letterSize ?? lastUsedTextStyleRef.current.letterSize,
        variation: nextDataSync.variation ?? lastUsedTextStyleRef.current.variation,
        nibWidth: nextDataSync.nibWidth ?? lastUsedTextStyleRef.current.nibWidth,
        flex: nextDataSync.flex ?? lastUsedTextStyleRef.current.flex,
      }
    }

    const updater = (prev: CanvasImageItem[]) =>
      prev.map((im) => {
        if (im.id !== id || im.kind !== 'text' || !im.textData) return im
        const prevMode = im.textData.renderMode ?? 'wet-ink'
        const nextData: CanvasTextData = { ...im.textData, ...patch }
        // The Signature draw pad keeps its own sizing.
        if (!isSignature) nextData.keptLetters = keepLetters(im, nextData, boxLetter(im.textData))
        const nextMode = nextData.renderMode ?? 'wet-ink'
        const firstLine = nextData.text.trim().split('\n')[0] || 'Text'
        if (!nextData.text.trim()) return { ...im, name: firstLine, textData: nextData, src: EMPTY_TEXT_SRC }
        if ((debounceSynthesis || willAnimateLive) && nextMode !== 'font') {
          return {
            ...im,
            name: firstLine,
            textData: nextData,
          }
        }
        if (nextMode === 'font' && awaitsFont(nextData)) return { ...im, name: firstLine, textData: { ...nextData, pending: true } }
        const rendered = renderTextLayerAsset(nextData)
        const modeSwitched = prevMode !== nextMode || (nextMode !== 'font' && im.textData.pending && !rendered.pending)
        const nextWPct = modeSwitched
          ? rendered.isWet
            ? Math.max(12, Math.min(58, Math.round((rendered.width / 960) * 56)))
            : Math.max(12, Math.min(44, Math.round((rendered.width / 1200) * 100)))
          : Math.max(8, Math.min(86, im.widthPct * (rendered.width / Math.max(1, im.naturalWidth))))
        return {
          ...im,
          name: firstLine,
          textData: { ...nextData, pending: rendered.pending },
          src: rendered.src,
          naturalWidth: rendered.width,
          naturalHeight: rendered.height,
          widthPct: nextWPct,
        }
      })

    const nextImgs = updater(canvasStateRef.current.images)
    canvasStateRef.current.images = nextImgs
    setImages(nextImgs)

    if (!nextDataSync?.text.trim() || nextModeSync === 'font') {
      stopLiveForId(id)
      return
    }
    if (debounceSynthesis) {
      const targetData = nextDataSync
      floatTextTimerRef.current = window.setTimeout(() => {
        floatTextTimerRef.current = null
        if (!targetData.text.trim()) return
        if (!dryNowOnRef.current) {
          startLiveForTextBox(id, targetData)
          return
        }
        const rendered = renderTextLayerAsset(targetData)
        const applied = canvasStateRef.current.images.map((im) => {
          if (im.id !== id || im.kind !== 'text' || !im.textData) return im
          const nextWPct = im.textData.pending && !rendered.pending
            ? Math.max(12, Math.min(58, Math.round((rendered.width / 960) * 56)))
            : Math.max(8, Math.min(86, im.widthPct * (rendered.width / Math.max(1, im.naturalWidth))))
          return {
            ...im,
            src: rendered.src,
            naturalWidth: rendered.width,
            naturalHeight: rendered.height,
            widthPct: nextWPct,
            textData: { ...im.textData, pending: rendered.pending },
          }
        })
        canvasStateRef.current.images = applied
        setImages(applied)
      }, 200)
      return
    }
    if (willAnimateLive) {
      startLiveForTextBox(id, nextDataSync)
    }
  }

  // A text box left empty is removed once it is no longer selected, instead of being refilled with a placeholder.
  const prevSelectedRef = useRef<string | null>(null)
  useEffect(() => {
    const prevId = prevSelectedRef.current
    prevSelectedRef.current = selectedId
    if (!prevId || prevId === selectedId) return
    const left = canvasStateRef.current.images.find((im) => im.id === prevId && im.kind === 'text')
    if (left && !left.textData?.text.trim()) setImages((prev) => prev.filter((im) => im.id !== prevId))
  }, [selectedId])

  const handleUndo = () => {
    const prev = undoStackRef.current.pop()
    if (!prev) return
    redoStackRef.current = [...redoStackRef.current, captureCanvasSnapshot()].slice(-40)
    restoreSnapshot(prev)
    setHistoryVersion((v) => v + 1)
  }

  const handleRedo = () => {
    const next = redoStackRef.current.pop()
    if (!next) return
    undoStackRef.current = [...undoStackRef.current, captureCanvasSnapshot()].slice(-40)
    restoreSnapshot(next)
    setHistoryVersion((v) => v + 1)
  }

  const overlayInFront = images.some((im) => im.zOrder === 'front')
  const editMainText = () => {
    setSelectedId('ink')
    setEditingTextId('ink')
  }

  const deleteMainInk = (record = true) => {
    if (record) pushHistory()
    controllerRef.current?.clearSheet()
    setMainWrapWidthMm(null)
    mainWrapWidthMmRef.current = null
    setText('')
    setFrozenInk(null)
    frozenInkRef.current = null
    setInkTransform(DEFAULT_INK_TRANSFORM)
    setInkHidden(false)
    setSelectedId(null)
  }

  /** A copy of an image, a text box or the main ink ('ink'), a little lower and to the right. */
  const copyItem = (id: string): CanvasImageItem | null => {
    const cur = canvasStateRef.current
    if (id !== 'ink') {
      const imgItem = cur.images.find((im) => im.id === id)
      if (!imgItem) return null
      return {
        ...imgItem,
        textData: imgItem.textData ? { ...imgItem.textData } : undefined,
        id: `${imgItem.kind === 'text' ? 'txt' : imgItem.kind === 'doodle' ? 'dood' : 'img'}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        xPct: imgItem.xPct + 4,
        yPct: imgItem.yPct + 4,
        hidden: false,
      }
    }
    const snap = ensureInkFrozen()
    if (!snap) return null
    const box = snap.boxPct
    const t = cur.inkTransform
    const wPct = Math.max(8, Math.min(95, box.width * t.scale))
    const cxPct = box.left + box.width / 2 + t.dxPct + 4
    const cyPct = box.top + box.height / 2 + t.dyPct + 4
    return cur.text.trim()
      ? {
          id: `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
          kind: 'text',
          textData: {
            text: cur.text,
            color: cur.style.inkColor,
            font: 'hand',
            renderMode: 'wet-ink',
            hand: cur.style.hand,
            nibId: cur.style.nibId,
            specialInkId: cur.style.specialInkId,
            letterSize: cur.style.letterSize,
            variation: cur.style.variation,
            nibWidth: cur.style.nibWidth,
            flex: cur.style.flex,
            wrapWidthMm: cur.style.wrapWidthMm ?? undefined,
            seed: Math.floor(Math.random() * 10000),
            pending: false,
          },
          name: cur.text.trim().split('\n')[0] || 'Text',
          src: snap.dataUrl,
          naturalWidth: snap.canvas.width,
          naturalHeight: snap.canvas.height,
          xPct: cxPct,
          yPct: cyPct,
          widthPct: wPct,
          rotation: t.rotation,
          opacity: t.opacity,
          groupId: cur.inkTransform.groupId,
          zOrder: 'front',
          hidden: false,
        }
      : {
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
          groupId: cur.inkTransform.groupId,
          zOrder: 'front',
          hidden: false,
        }
  }

  const duplicateItems = (ids: string[]): string[] => {
    const cur = canvasStateRef.current
    const originals = ids.map(copyItem)
    const copies = regroupCopies(originals.filter((c): c is CanvasImageItem => c !== null))
    if (!copies.length) return []
    if (copies.length === 1) copies[0] = { ...copies[0], xPct: Math.min(88, copies[0].xPct), yPct: Math.min(88, copies[0].yPct) }
    pushHistory()
    if (cur.freehandOn) {
      setFreehandOn(false)
      controllerRef.current?.setFreehand(false)
    }
    const nextImages = [...cur.images, ...copies]
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    return copies.map((c) => c.id)
  }

  const handleDuplicateSelected = () => {
    const { selectedId: sel, hasInk: inked, text: typed, images: all } = canvasStateRef.current
    const id = sel ?? (inked ? 'ink' : null)
    if (!id || id === 'bg') return
    const [copyId] = duplicateItems([id])
    if (!copyId) return
    setSelectedId(copyId)
    const kind = id === 'ink' ? (typed.trim() ? 'text' : null) : all.find((im) => im.id === id)?.kind ?? 'image'
    toast(kind ? `Duplicated ${kind}` : isSignature ? 'Duplicated signature' : 'Duplicated ink layer')
  }

  const selectItems = () => {
    const el = frameRef.current
    const aspect = el ? el.offsetWidth / Math.max(1, el.offsetHeight) : 1
    const box = inkHidden || !hasInk ? null : frozenInk?.boxPct ?? textBoxPct
    const inkItem = box && {
      id: 'ink',
      groupId: inkTransform.groupId,
      ...tiltedBox(
        box.left + box.width / 2 + inkTransform.dxPct,
        box.top + box.height / 2 + inkTransform.dyPct,
        box.width * inkTransform.scale,
        box.height * inkTransform.scale,
        inkTransform.rotation,
        aspect
      ),
    }
    return [...overlaySelectItems(images, 'behind', aspect), ...(inkItem ? [inkItem] : []), ...overlaySelectItems(images, 'front', aspect)]
  }

  /** What double-click does: text is edited in the side panel, an image is cropped, a doodle has neither. */
  const editItem = (im: CanvasImageItem) => {
    if (im.kind === 'text') setEditingTextId(im.id)
    else if (im.kind !== 'doodle') setCroppingId(im.id)
  }

  const multi = useMultiSelect({
    scrollRef: stageScrollRef,
    pageRef: frameRef,
    enabled: active && !freehandOn && !croppingId,
    getItems: selectItems,
    selectedId,
    select: setSelectedId,
    edit: (id) => {
      if (id === 'ink') {
        editMainText()
        return
      }
      setSelectedId(id)
      const im = images.find((x) => x.id === id)
      if (im) editItem(im)
    },
    startMove: (ids) => {
      if (ids.includes('ink')) ensureInkFrozen()
      pushHistory()
      const { images: startImages, inkTransform: startInk } = canvasStateRef.current
      const from = new Map(startImages.filter((im) => ids.includes(im.id)).map((im) => [im.id, im]))
      return (dx, dy) => {
        setImages((prev) =>
          prev.map((im) => {
            const s = from.get(im.id)
            return s ? { ...im, xPct: s.xPct + dx, yPct: s.yPct + dy } : im
          })
        )
        if (ids.includes('ink')) setInkTransform((t) => ({ ...t, dxPct: startInk.dxPct + dx, dyPct: startInk.dyPct + dy }))
      }
    },
    setGroup: (ids, groupId) => {
      pushHistory()
      setImages((prev) => prev.map((im) => (ids.includes(im.id) ? { ...im, groupId } : im)))
      if (ids.includes('ink')) setInkTransform((t) => ({ ...t, groupId }))
    },
    duplicate: duplicateItems,
    remove: (ids) => {
      ids.forEach(stopLiveForId)
      pushHistory()
      if (ids.includes('ink')) deleteMainInk(false)
      const next = canvasStateRef.current.images.filter((im) => !ids.includes(im.id))
      canvasStateRef.current.images = next
      setImages(next)
    },
    dragSingles: true,
    snap: true,
  })

  const shortcutHandlersRef = useRef({
    undo: handleUndo,
    redo: handleRedo,
    duplicate: handleDuplicateSelected,
    deleteSelected: () => {
      const id = canvasStateRef.current.selectedId
      if (!id) return
      if (id === 'bg') {
        deleteBgPhoto()
        return
      }
      if (id === 'ink') {
        deleteMainInk()
        return
      }
      deleteOverlayById(id)
    },
  })
  shortcutHandlersRef.current = {
    undo: handleUndo,
    redo: handleRedo,
    duplicate: handleDuplicateSelected,
    deleteSelected: () => {
      const id = canvasStateRef.current.selectedId
      if (!id) return
      if (id === 'bg') {
        deleteBgPhoto()
        return
      }
      if (id === 'ink') {
        deleteMainInk()
        return
      }
      deleteOverlayById(id)
    },
  }

  useEffect(() => {
    const el = stageScrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      setZoom(clampZoom(zoomRef.current * Math.exp(-e.deltaY * 0.0025)), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useLayoutEffect(() => {
    const a = zoomAnchorRef.current
    zoomAnchorRef.current = null
    const el = stageScrollRef.current
    const frame = frameRef.current
    if (!a || !el || !frame) return
    const sr = el.getBoundingClientRect()
    const fr = frame.getBoundingClientRect()
    el.scrollLeft += fr.left - sr.left + a.rx * fr.width - a.vx
    el.scrollTop += fr.top - sr.top + a.ry * fr.height - a.vy
  }, [zoom])

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!activeRef.current) return
      if (isTextEntry(document.activeElement)) return
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return

      const sel = canvasStateRef.current.selectedId
      if (e.key === 'Escape') {
        if (sel) setSelectedId(null)
        else if (freehandOnRef.current) {
          setFreehandOn(false)
          controllerRef.current?.setFreehand(false)
        }
        return
      }
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) {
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

  const activePaperColor = String(
    PAPER_PRESETS.find((p: { name: string }) => p.name === paperPreset)?.values?.paperColor ?? '#fbf7ee'
  )

  const selectedTextItem =
    selectedId && selectedId !== 'ink'
      ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
      : null
  const selectedDoodle = images.find((im) => im.id === selectedId && im.doodleData) ?? null
  /** Hand, pen, size and neatness only shape ink, so they are off while a box in a normal font is selected. */
  const fontBox = !isSignature && selectedTextItem?.textData?.renderMode === 'font'
  const boxFont = fontBox ? textFont(selectedTextItem?.textData?.font).label : ''

  const fontData = fontBox ? selectedTextItem!.textData! : null
  /** The main text, as the font lists see it. */
  const mainTextData: CanvasTextData = { text, font: 'hand', renderMode: 'wet-ink', color: inkColor }
  /** The top bar shows a font box's own tools. Phones keep theirs among the box's buttons. */
  const fontDesk = fontBox && !phone
  const patchFontBox = (patch: Partial<CanvasTextData>) => updateTextLayer(selectedTextItem!.id, patch, true)
  const sizeFontBox = (id: string, widthPct: number) => {
    pushHistory(captureCanvasSnapshot(), true)
    setImages((prev) => prev.map((im) => (im.id === id ? { ...im, widthPct } : im)))
  }
  /** A doodle's settings as last chosen, also while the new picture is still being drawn. */
  const selectedDoodleData = selectedDoodle && (doodleEdit?.id === selectedDoodle.id ? doodleEdit.data : selectedDoodle.doodleData!)
  /** Ink picked while a text box or a doodle is selected goes to that item. */
  const inkSelectedItem = (patch: { color?: string; specialInkId: string | null }) => {
    if (selectedTextItem) updateTextLayer(selectedTextItem.id, patch.color ? patch : { ...patch, renderMode: 'wet-ink' }, true)
    else if (selectedDoodle) updateDoodle(selectedDoodle, patch)
    return Boolean(selectedTextItem || selectedDoodle)
  }
  useEffect(() => {
    if (!selectedTextItem?.textData) return
    const td = selectedTextItem.textData
    lastUsedTextStyleRef.current = {
      hand: td.hand ?? lastUsedTextStyleRef.current.hand,
      nibId: td.nibId ?? lastUsedTextStyleRef.current.nibId,
      specialInkId:
        td.specialInkId !== undefined ? td.specialInkId : lastUsedTextStyleRef.current.specialInkId,
      inkColor: td.color ?? lastUsedTextStyleRef.current.inkColor,
      letterSize: td.letterSize ?? lastUsedTextStyleRef.current.letterSize,
      variation: td.variation ?? lastUsedTextStyleRef.current.variation,
      nibWidth: td.nibWidth ?? lastUsedTextStyleRef.current.nibWidth,
      flex: td.flex ?? lastUsedTextStyleRef.current.flex,
    }
  }, [selectedTextItem?.id])
  const penWarnChars = useMemo(
    () => toWetText(selectedTextItem ? selectedTextItem.textData!.text : text).unsupported,
    [selectedTextItem, text]
  )
  void historyVersion
  const canUndo = undoStackRef.current.length > 0
  const canRedo = redoStackRef.current.length > 0

  const effectiveHandId = selectedTextItem?.textData?.hand ?? hand
  const effectiveNibId = selectedTextItem?.textData?.nibId ?? nibId
  /** Ink of the writing itself, for the Hand and Pen previews. */
  const writingInkColor = selectedTextItem?.textData?.color ?? inkColor
  const effectiveInkColor = selectedTextItem?.textData?.color ?? selectedDoodleData?.color ?? inkColor
  const effectiveSpecialInkId = fontBox ? null : selectedTextItem ? (selectedTextItem.textData?.specialInkId ?? null) : selectedDoodleData ? selectedDoodleData.specialInkId : specialInkId

  const effectiveHandObj = HANDS.find((h) => h.id === effectiveHandId) ?? HANDS[0]
  const effectiveHandPreview = WRITER_PREVIEWS[effectiveHandObj.id]
  const effectiveNibObj = WET_NIB_PRESETS.find((n) => n.id === effectiveNibId) ?? WET_NIB_PRESETS[0]
  const effectiveSpecialInkObj = !isSignature && effectiveSpecialInkId
    ? WET_SPECIAL_INKS.find((s) => s.id === effectiveSpecialInkId) ?? null
    : null
  const effectiveInkColorObj = WET_STANDARD_INKS.find((c) => c.color.toLowerCase() === effectiveInkColor.toLowerCase())
  const effectiveInkLabel = effectiveSpecialInkObj
    ? effectiveSpecialInkObj.label
    : effectiveInkColorObj
      ? effectiveInkColorObj.label
      : 'Custom'
  useToolChoices(
    {
      hand: HANDS.find((h) => h.id === hand)?.label ?? HANDS[0].label,
      pen: WET_NIB_PRESETS.find((n) => n.id === nibId)?.label ?? WET_NIB_PRESETS[0].label,
      ink:
        (!isSignature && WET_SPECIAL_INKS.find((x) => x.id === specialInkId)?.label) ||
        (WET_STANDARD_INKS.find((x) => x.color.toLowerCase() === inkColor.toLowerCase())?.label ?? 'Custom'),
      paper: bgMode === 'transparent' ? 'Transparent' : isSolidBg ? 'Solid color' : bgMode === 'photo' ? 'Photo' : paperPreset,
    },
    pages[activePageIdx]?.id,
    active
  )
  const hasFreehand = freehandCount > 0
  useEffect(() => {
    if (hasFreehand) trackFeature('draw')
  }, [hasFreehand])
  const effectiveLetterSize = selectedTextItem?.textData?.letterSize ?? letterSize
  const effectiveVariation = selectedTextItem?.textData?.variation ?? variation
  const neatPct = Math.round(((1.6 - effectiveVariation) / 1.4) * 100)
  const effectiveNibWidth = selectedTextItem?.textData?.nibWidth ?? (selectedTextItem ? effectiveNibObj.nibWidth : nibWidth)
  const effectiveFlex = selectedTextItem?.textData?.flex ?? (selectedTextItem ? effectiveNibObj.flex : flex)

  const handleToggleDryNow = () => {
    editedRef.current = true
    const next = !dryNowOnRef.current
    dryNowOnRef.current = next
    setDryNowOn(next)
    if (next) {
      controllerRef.current?.dryNow()
      flushAllLiveText()
      if (frozenInkRef.current || bgModeRef.current !== 'paper' || selectedIdRef.current === 'ink') {
        const curT = inkTransformRef.current
        const baseBox = frozenInkRef.current?.boxPct ?? textBoxPctRef.current
        const hasT =
          Math.abs(curT.dxPct) > 0.01 ||
          Math.abs(curT.dyPct) > 0.01 ||
          Math.abs(curT.scale - 1) > 0.005 ||
          Math.abs(curT.rotation) > 0.1
        const anchor =
          hasT && baseBox
            ? { cx: baseBox.left + baseBox.width / 2 + curT.dxPct, cy: baseBox.top + baseBox.height / 2 + curT.dyPct }
            : null
        const snap = controllerRef.current?.captureInkLayer() ?? null
        if (snap) {
          applyFrozenSnapWithAnchor(snap, anchor)
          pendingAnchorRef.current = null
        }
      }
    }
  }

  /** The page's picture, with the ink where it was moved, resized or turned. Photos and images are added a moment later. */
  const drawPageThumb = useCallback((snap: WetStudioPage, ink: FrozenInkLayer | null): string | null => {
    const { w: W, h: H } = pageThumbSize(frameRef.current)
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')!
    if (snap.bgMode === 'paper') {
      ctx.fillStyle = String(
        PAPER_PRESETS.find((p: { name: string }) => p.name === snap.style.paperPreset)?.values?.paperColor ?? '#fbf7ee'
      )
      ctx.fillRect(0, 0, W, H)
      if (blankPaperRef.current) ctx.drawImage(blankPaperRef.current, 0, 0, W, H)
    }
    const drawInk = () => {
      if (!ink) return
      const { boxPct: box } = ink
      const t = snap.inkTransform
      const w = (box.width / 100) * W * t.scale
      const h = (box.height / 100) * H * t.scale
      ctx.save()
      ctx.globalAlpha = t.opacity
      ctx.translate(((box.left + box.width / 2 + t.dxPct) / 100) * W, ((box.top + box.height / 2 + t.dyPct) / 100) * H)
      ctx.rotate((t.rotation * Math.PI) / 180)
      ctx.drawImage(ink.canvas, -w / 2, -h / 2, w, h)
      ctx.restore()
    }
    const loadImg = (src: string) =>
      new Promise<HTMLImageElement | null>((resolve) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => resolve(null)
        im.src = src
      })
    const visImgs = snap.images.filter((im) => !im.hidden)
    const hasBgPhoto = snap.bgMode === 'photo' && snap.bgPhoto
    if (!hasBgPhoto && visImgs.length === 0) {
      drawInk()
      return canvas.toDataURL('image/png')
    }
    void (async () => {
      if (hasBgPhoto && snap.bgPhoto) {
        const bgIm = await loadImg(snap.bgPhoto.src)
        if (bgIm) drawBgPhoto(ctx, bgIm, W, H, snap.bgPhoto)
      }
      const drawOverlay = async (item: CanvasImageItem) => {
        const im = await loadImg(item.src)
        if (!im) return
        const w = (item.widthPct / 100) * W
        const h = w * (im.naturalHeight / Math.max(1, im.naturalWidth))
        ctx.save()
        ctx.globalAlpha = item.opacity
        ctx.translate((item.xPct / 100) * W, (item.yPct / 100) * H)
        ctx.rotate((item.rotation * Math.PI) / 180)
        ctx.drawImage(im, -w / 2, -h / 2, w, h)
        ctx.restore()
      }
      for (const im of visImgs.filter((i) => i.zOrder === 'behind')) await drawOverlay(im)
      drawInk()
      for (const im of visImgs.filter((i) => i.zOrder === 'front')) await drawOverlay(im)
      const url = canvas.toDataURL('image/png')
      setPages((prev) => prev.map((p) => (p.id === snap.id ? { ...p, thumbUrl: url } : p)))
    })()
    return snap.thumbUrl
  }, [])

  const captureCurrentPageSnapshot = useCallback(
    (idx: number, curPages: WetStudioPage[], withThumb = true): WetStudioPage[] => {
      if (withThumb) flushLiveTextRef.current()
      const cur = canvasStateRef.current
      const strokes = controllerRef.current?.exportFreehandStrokes() ?? cloneStrokes(lastStrokesRef.current)
      const ink = !withThumb || cur.inkHidden ? null : (frozenInkRef.current ?? controllerRef.current?.captureInkLayer() ?? null)
      const updated = curPages.map((p, k) =>
        k === idx
          ? {
              ...p,
              text: cur.text,
              freehandStrokes: strokes,
              images: cur.images.map((im) => ({
                ...im,
                textData: im.textData ? { ...im.textData } : undefined,
                crop: im.crop ? { ...im.crop } : undefined,
              })),
              inkTransform: { ...cur.inkTransform },
              inkHidden: cur.inkHidden,
              bgMode: cur.bgMode,
              bgPhoto: cur.bgPhoto ? { ...cur.bgPhoto } : null,
              style: { ...cur.style, customSize: { ...cur.style.customSize } },
            }
          : p
      )
      if (withThumb && updated[idx]) updated[idx].thumbUrl = drawPageThumb(updated[idx], ink)
      return updated
    },
    [drawPageThumb]
  )

  const loadSnapshotIntoWorkspace = useCallback((pg: WetStudioPage, clearHistory = true) => {
    cancelAllLiveText()
    dropDoodleEdit()
    // An edit still under way on the page being left must not move this page's text.
    pendingAnchorRef.current = null
    freezeWhenDoneRef.current = false
    // loadSheet draws right away and reads these to choose between paper and see-through ink.
    inkTransformRef.current = { ...pg.inkTransform }
    bgModeRef.current = pg.bgMode
    selectedIdRef.current = null
    hasBehindRef.current = pg.images.some((im) => !im.hidden && im.zOrder === 'behind')
    setFrozenInk(null)
    frozenInkRef.current = null
    setSelectedId(null)
    setEditingTextId(null)
    setCroppingId(null)
    setText(pg.text)
    setImages(
      pg.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
        crop: im.crop ? { ...im.crop } : undefined,
      }))
    )
    setInkTransform({ ...pg.inkTransform })
    setInkHidden(pg.inkHidden)
    setBgMode(pg.bgMode)
    setBgPhoto(pg.bgPhoto ? { ...pg.bgPhoto } : null)
    setHand(pg.style.hand)
    setNibId(pg.style.nibId)
    setSpecialInkId(pg.style.specialInkId)
    setInkColor(pg.style.inkColor)
    setNibWidth(pg.style.nibWidth)
    setLetterSize(pg.style.letterSize)
    setVariation(pg.style.variation)
    setFlex(pg.style.flex)
    setPaperPreset(pg.style.paperPreset)
    setRuling(pg.style.ruling)
    setCanvasSize(pg.style.canvasSize)
    setCustomSize({ ...pg.style.customSize })
    setCustomDraftW(String(pg.style.customSize.w))
    setCustomDraftH(String(pg.style.customSize.h))
    setBgColor(pg.style.bgColor)
    setMainWrapWidthMm(pg.style.wrapWidthMm ?? null)
    mainWrapWidthMmRef.current = pg.style.wrapWidthMm ?? null
    if (clearHistory) {
      undoStackRef.current = []
      redoStackRef.current = []
      setHistoryVersion((v) => v + 1)
    }
    lastStrokesRef.current = cloneStrokes(pg.freehandStrokes)
    if (!controllerRef.current) {
      waitingPageRef.current = pg
      return
    }
    controllerRef.current.loadSheet(pg, true)
    freezeLoadedInk(pg)
  }, [])

  const startFresh = useCallback(() => {
    void clearDraft(draftKey)
    editedRef.current = false
    pendingDraftToastRef.current = false
    const freshTitle = isSignature ? 'My Signature' : 'Wet Ink Sheet'
    const freshPage: WetStudioPage = {
      id: 'page-1',
      text: starterPhraseRef.current ?? '',
      freehandStrokes: [],
      images: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode: 'paper',
      bgPhoto: null,
      style: { ...initialStyleSnapshot, customSize: { ...initialStyleSnapshot.customSize } },
      thumbUrl: null,
    }
    setDocTitle(freshTitle)
    setDryNowOn(false)
    dryNowOnRef.current = false
    setSpeedId(DEFAULT_SPEED)
    setExportRes('hd')
    setPages([freshPage])
    setActivePageIdx(0)
    loadSnapshotIntoWorkspace(freshPage, true)
    controllerRef.current?.loadSheet({ text: freshPage.text, freehandStrokes: [], style: freshPage.style }, false)
  }, [draftKey, isSignature, loadSnapshotIntoWorkspace])

  // Catch the canvas up with a restored draft, or with anything changed before it could draw.
  useEffect(() => {
    const controller = controllerRef.current
    if (!gpuReady || !controller) return
    controller.setParams({ speed: speedMultiplier(speedIdRef.current) })
    controller.setFreehand(freehandOnRef.current)
    const waiting = waitingPageRef.current
    waitingPageRef.current = null
    if (!waiting && !editedRef.current) return
    const cur = canvasStateRef.current
    controller.loadSheet(
      { text: cur.text, freehandStrokes: lastStrokesRef.current, style: cur.style },
      Boolean(waiting) || dryNowOnRef.current
    )
    if (waiting) freezeLoadedInk(waiting)
  }, [gpuReady])

  useEffect(() => {
    if (controllerResetKey > 0) {
      const cur = canvasStateRef.current
      controllerRef.current?.loadSheet(
        { text: cur.text, freehandStrokes: lastStrokesRef.current, style: cur.style },
        true
      )
    }
  }, [controllerResetKey])

  useEffect(() => {
    if (active && pendingDraftToastRef.current) {
      pendingDraftToastRef.current = false
      toast('Picked up where you left off', undefined, { label: 'Start fresh', onClick: startFresh })
    }
  }, [active, startFresh])

  useEffect(() => {
    let cancelled = false
    if (initialHandoff) {
      setDraftReady(true)
      return () => {
        cancelled = true
      }
    }
    const restore = async () => {
      const restored = readWetDraft(await loadDraft(draftKey, 1))
      if (cancelled || editedRef.current) return
      if (restored) {
        const nextPages: WetStudioPage[] = restored.pages.map((p) => ({ ...p, thumbUrl: null }))
        setDocTitle(restored.docTitle)
        setDryNowOn(restored.dryNowOn)
        dryNowOnRef.current = restored.dryNowOn
        setSpeedId(restored.speedId)
        setExportRes(restored.exportRes)
        setPages(nextPages)
        setActivePageIdx(restored.activePageIdx)
        loadSnapshotIntoWorkspace(nextPages[restored.activePageIdx], true)
        controllerRef.current?.setParams({ speed: speedMultiplier(restored.speedId) })
        if (activeRef.current) {
          toast('Picked up where you left off', undefined, { label: 'Start fresh', onClick: startFresh })
        } else {
          pendingDraftToastRef.current = true
        }
      }
      if (!cancelled) setDraftReady(true)
    }
    void restore()
    return () => {
      cancelled = true
    }
  }, [draftKey, initialHandoff, loadSnapshotIntoWorkspace, startFresh])

  useEffect(() => {
    const controller = controllerRef.current
    const late = canvasStateRef.current.images.filter((im) => im.textData?.pending)
    if (!gpuReady || !draftReady || !controller || !late.length) return
    void controller.warmFloating().then(() => {
      for (const { id } of late) {
        const now = canvasStateRef.current.images.find((im) => im.id === id && im.textData?.pending)
        if (now) startLiveForTextBox(id, now.textData!)
      }
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gpuReady, draftReady])

  useAutosave(
    draftKey,
    1,
    draftReady,
    () => {
      if (!editedRef.current) return null
      const updated = captureCurrentPageSnapshot(activePageIdx, pages, false)
      // Until a text box is written and dry its picture still shows the old words, so it is written again after opening.
      for (const im of updated[activePageIdx].images) {
        if (im.textData && liveTextIdsRef.current.includes(im.id)) im.textData.pending = true
      }
      return {
        docTitle,
        activePageIdx,
        pages: updated.map(({ thumbUrl: _thumb, ...rest }) => rest),
        dryNowOn,
        speedId,
        exportRes,
      } satisfies WetDraft
    },
    [
      docTitle,
      activePageIdx,
      pages,
      text,
      freehandCount,
      images,
      inkTransform,
      inkHidden,
      bgMode,
      bgPhoto,
      dryNowOn,
      speedId,
      exportRes,
      hand,
      nibId,
      specialInkId,
      inkColor,
      nibWidth,
      letterSize,
      variation,
      flex,
      paperPreset,
      ruling,
      canvasSize,
      customSize,
      bgColor,
      mainWrapWidthMm,
    ]
  )

  const handleSelectPage = (nextIdx: number) => {
    if (nextIdx === activePageIdx || nextIdx < 0 || nextIdx >= pages.length) return
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    setPages(updated)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(updated[nextIdx])
  }

  const handleAddPage = () => {
    trackFeature('new page')
    editedRef.current = true
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const blankPage: WetStudioPage = {
      id: `page-${Date.now().toString(36)}`,
      text: '',
      freehandStrokes: [],
      images: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode: 'paper',
      bgPhoto: null,
      style: { ...canvasStateRef.current.style, customSize: { ...canvasStateRef.current.style.customSize } },
      thumbUrl: null,
    }
    const nextPages = [...updated, blankPage]
    const nextIdx = nextPages.length - 1
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(blankPage)
  }

  const handleDuplicatePage = (idx: number) => {
    editedRef.current = true
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const src = updated[idx]
    if (!src) return
    const dup: WetStudioPage = {
      ...src,
      id: `page-${Date.now().toString(36)}`,
      freehandStrokes: cloneStrokes(src.freehandStrokes),
      images: src.images.map((im) => ({
        ...im,
        id: `${im.id}-cp-${Math.random().toString(36).slice(2, 5)}`,
        textData: im.textData ? { ...im.textData } : undefined,
        crop: im.crop ? { ...im.crop } : undefined,
      })),
      inkTransform: { ...src.inkTransform },
      bgPhoto: src.bgPhoto ? { ...src.bgPhoto } : null,
      style: { ...src.style, customSize: { ...src.style.customSize } },
    }
    const nextPages = [...updated.slice(0, idx + 1), dup, ...updated.slice(idx + 1)]
    setPages(nextPages)
    setActivePageIdx(idx + 1)
    loadSnapshotIntoWorkspace(dup)
  }

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return
    editedRef.current = true
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const prevIdx = activePageIdx
    const nextPages = updated.filter((_, k) => k !== idx)
    const nextIdx = Math.min(idx, nextPages.length - 1)
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(nextPages[nextIdx])
    toast('Page deleted', undefined, {
      label: 'Undo',
      onClick: () => {
        setPages(updated)
        setActivePageIdx(prevIdx)
        loadSnapshotIntoWorkspace(updated[prevIdx])
      },
    })
  }

  const handleDeletePageRef = useRef(handleDeletePage)
  handleDeletePageRef.current = handleDeletePage
  const pagesRef = useRef(pages)
  pagesRef.current = pages
  /** The undo steps right after a ready-made page opened: still the same list while nobody has changed that page. */
  const readyStackRef = useRef<WetCanvasSnapshot[] | null>(null)
  const readySeenRef = useRef(false)
  if (openPop === 'ready') readySeenRef.current = true

  /** A page nobody has worked on is replaced; anything else stays and the ready-made page comes after it. */
  const placeReadyPage = (page: WetStudioPage, id: string) => {
    trackFeature(`ready-made ${id}`)
    editedRef.current = true
    const cur = captureCanvasSnapshot()
    const starter = cur.text === starterPhraseRef.current && JSON.stringify(cur.style) === JSON.stringify(initialStyleSnapshot)
    const blank =
      !cur.images.length &&
      !cur.freehandStrokes.length &&
      cur.bgMode === 'paper' &&
      JSON.stringify(cur.inkTransform) === JSON.stringify(DEFAULT_INK_TRANSFORM) &&
      (starter || !cur.text.trim())
    if (blank || undoStackRef.current === readyStackRef.current) {
      pushHistory(cur)
      setPages(pages.map((p, k) => (k === activePageIdx ? { ...page, id: p.id, thumbUrl: null } : p)))
      loadSnapshotIntoWorkspace(page, false)
    } else {
      const nextPages = [...captureCurrentPageSnapshot(activePageIdx, pages), page]
      setPages(nextPages)
      setActivePageIdx(nextPages.length - 1)
      loadSnapshotIntoWorkspace(page)
      toast(`Added as page ${nextPages.length}`, undefined, {
        label: 'Undo',
        onClick: () => {
          const at = pagesRef.current.findIndex((p) => p.id === page.id)
          if (at >= 0) handleDeletePageRef.current(at)
        },
      })
    }
    readyStackRef.current = undoStackRef.current
    lastTextHistoryAtRef.current = 0
    setFreehandOn(false)
    controllerRef.current?.setFreehand(false)
    setDoodleOpen(false)
    closePop('ready')
  }
  const readyGallery = readySeenRef.current && (
    <Suspense fallback={null}>
      <ReadyPageGallery
        open={openPop === 'ready'}
        onClose={() => closePop('ready')}
        pen={{
          ink: () => controllerRef.current,
          drawText: renderTextLayerAsset,
          aspect: (page) => sheetAspect(page) ?? 1,
          solidColor: solidBgPhoto,
        }}
        style={initialStyleSnapshot}
        handPct={handPct}
        onReady={placeReadyPage}
      />
    </Suspense>
  )

  const handleExportMultiPagePdf = async () => {
    flushAllLiveText()
    const { jsPDF } = await import('jspdf')
    const savedIdx = activePageIdx
    const updated = captureCurrentPageSnapshot(savedIdx, pages)
    setPages(updated)
    let doc: InstanceType<typeof jsPDF> | null = null
    try {
      for (let i = 0; i < updated.length; i++) {
        controllerRef.current?.loadSheet(updated[i], true)
        await new Promise((r) => setTimeout(r, 120))
        await new Promise<void>((r) => requestAnimationFrame(() => r()))
        const canvas = await composeExportCanvas(false, 2400, updated[i])
        let outCanvas = canvas
        if (updated[i].bgMode === 'transparent') {
          const flat = document.createElement('canvas')
          flat.width = canvas.width
          flat.height = canvas.height
          const fctx = flat.getContext('2d')!
          fctx.fillStyle = '#ffffff'
          fctx.fillRect(0, 0, flat.width, flat.height)
          fctx.drawImage(canvas, 0, 0)
          outCanvas = flat
        }
        const pAspect = outCanvas.width / Math.max(1, outCanvas.height)
        const pW = pAspect >= 1 ? 297 : 210
        const pH = Math.round((pW / pAspect) * 100) / 100
        const orient = pW >= pH ? 'landscape' : 'portrait'
        if (!doc) {
          doc = new jsPDF({ orientation: orient, unit: 'mm', format: [pW, pH] })
        } else {
          doc.addPage([pW, pH], orient)
        }
        doc.addImage(outCanvas.toDataURL('image/jpeg', 0.92), 'JPEG', 0, 0, pW, pH)
      }
    } finally {
      loadSnapshotIntoWorkspace(updated[savedIdx], false)
      setActivePageIdx(savedIdx)
    }
    if (!doc) return
    doc.save(`${exportBase}.pdf`)
    window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'pdf' }))
    toast(`Downloaded ${updated.length}-page PDF`)
  }

  const slideToPage = usePageSwipe({
    scrollRef: stageScrollRef,
    frameRef,
    index: activePageIdx,
    count: pages.length,
    zoom,
    drawing: freehandOn,
    onGo: handleSelectPage,
    preview: (k) => pagePreview(pages[k].thumbUrl, activePaperColor),
  })
  const dockItems: DockItem<PopId>[] = [
    { label: 'Write', icon: TextCursorInput, panels: [{ value: 'text', label: 'Text' }] },
    {
      label: 'Style',
      shared: !selectedDoodle && !fontBox,
      icon: Signature,
      panels: [
        { value: 'hand', label: 'Hand' },
        { value: 'pen', label: 'Pen' },
        { value: 'size', label: 'Size' },
        { value: 'neat', label: 'Neat' },
      ],
    },
    { label: 'Ink', shared: true, icon: Droplet, dot: effectiveInkColor, panels: [{ value: 'ink', label: 'Ink' }] },
    { label: 'Paper', icon: StickyNote, panels: [{ value: 'paper', label: 'Paper' }] },
    { label: 'Add', icon: CirclePlus, panels: isSignature ? [{ value: 'add', label: 'Add' }] : [{ value: 'add', label: 'Add' }, { value: 'ready', label: 'Ready-made' }] },
  ]
  const doodlePad = (
    <Suspense
      fallback={
        <p className="ri-muted" role="status">
          Preparing doodles…
        </p>
      }
    >
      <WetDoodlePad
        doodle={doodle}
        setDoodle={setDoodle}
        inkColor={selectedDoodleData?.color ?? inkColor}
        pageLabel={`page ${activePageIdx + 1}`}
        onPick={pickDoodleTake}
      />
    </Suspense>
  )
  const doc = (
    <div className="ed-doc">
      <div className="ed-doc-title-wrap">
        <input
          type="text"
          className="ed-doc-title-input"
          value={docTitle}
          maxLength={50}
          aria-label="Sheet title"
          size={Math.max(10, Math.min(28, docTitle.length + 1))}
          onChange={(e) => {
            editedRef.current = true
            setDocTitle(e.target.value)
          }}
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
  )

  const studioBody = (
    <>
          <input
            ref={overlayFileRef}
            type="file"
            aria-label="Upload image overlay"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleOverlayFile}
          />
          <input
            ref={bgFileRef}
            type="file"
            aria-label="Upload background photo"
            accept="image/*"
            style={{ display: 'none' }}
            onChange={handleBgFile}
          />
          <Dock open={openPop} onOpen={setOpenPop} items={dockItems}>
          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <FileText size={16} />
            </span>
            {!phone && doc}

            <div className="ed-top-actions" role="group" aria-label="Sheet actions">
              <TopUndo canUndo={canUndo} canRedo={canRedo} onUndo={handleUndo} onRedo={handleRedo} />
              <TopMore>
              {phone && doc}
              <Button
                tone="ghost"
                className="ed-top-secondary"
                onClick={() => {
                  trackFeature('replay')
                  refreshInkInPlace(() => controllerRef.current?.replay())
                  replayAllFloatingText()
                }}
              >
                Replay
              </Button>
              <SpeedButton
                className="ed-top-secondary ed-top-speed"
                value={speedId}
                onChange={(next) => {
                  editedRef.current = true
                  setSpeedId(next)
                  controllerRef.current?.setParams({ speed: speedMultiplier(next) })
                }}
              />
              <Button
                tone="ghost"
                className="ed-top-secondary ed-dry-toggle"
                aria-pressed={dryNowOn}
                onClick={handleToggleDryNow}
              >
                Dry now
              </Button>
              </TopMore>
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
                  <div className="dl-res-row" role="group" aria-label="PNG export resolution">
                    <span className="dl-res-label">PNG Size</span>
                    <div className="dl-res-pills">
                      <button
                        type="button"
                        className="dl-res-pill"
                        aria-pressed={exportRes === 'hd'}
                        onClick={() => setExportRes('hd')}
                      >
                        Full HD
                      </button>
                      <button
                        type="button"
                        className="dl-res-pill"
                        aria-pressed={exportRes === '4k'}
                        onClick={() => setExportRes('4k')}
                      >
                        4K
                      </button>
                    </div>
                  </div>
                  {showShare && (
                    <button
                      ref={shareBtnRef}
                      type="button"
                      className="tool-dl-item"
                      disabled={share === 'busy' || (!hasExportContent && bgMode !== 'photo')}
                      onClick={() => void handleShare()}
                    >
                      <span className="tool-dl-title">
                        <Share2 size={14} /> {share instanceof File ? 'Tap again to share' : 'Share'}
                      </span>
                      <span className="tool-dl-sub">
                        {share === 'busy'
                          ? 'Getting the picture ready…'
                          : share
                            ? 'Your picture is ready'
                            : 'Save to Photos or send it in a chat'}
                      </span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="tool-dl-item"
                    disabled={!hasExportContent}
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
                    disabled={!hasExportContent}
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
                    disabled={!hasExportContent && bgMode !== 'photo'}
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
                    disabled={!hasExportContent}
                    onClick={() => {
                      setOpenPop(null)
                      void handleExportSvg()
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Vector SVG
                    </span>
                    <span className="tool-dl-sub">Vector writing, plus background &amp; overlays</span>
                  </button>
                  {!isSignature && (
                    <button
                      type="button"
                      className="tool-dl-item"
                      disabled={!hasInk || inkHidden}
                      onClick={() => {
                        setOpenPop(null)
                        void handleExportVideo()
                      }}
                    >
                      <span className="tool-dl-title">
                        <Film size={14} /> Video
                      </span>
                      <span className="tool-dl-sub">
                        {hasInk && !inkHidden ? 'The ink writes itself on this page' : 'Write something on the page first'}
                      </span>
                    </button>
                  )}
                  {pages.length > 1 && (
                    <button
                      type="button"
                      className="tool-dl-item"
                      onClick={() => {
                        setOpenPop(null)
                        void handleExportMultiPagePdf()
                      }}
                    >
                      <span className="tool-dl-title">
                        <FileDown size={14} /> Printable PDF ({pages.length} pages)
                      </span>
                      <span className="tool-dl-sub">All sheets combined into one PDF</span>
                    </button>
                  )}
                </div>
              </Popover>

            </div>
          </header>

          <div className="ed-body" data-panel={panelHidden ? 'hidden' : undefined}>
            <SheetPanel open={openPop === 'text'} label={selectedTextItem ? 'Text box' : 'Text'} onClose={() => closePop('text')}>
            <section className="ed-text" aria-label={isSignature ? 'Signature input' : 'Calligraphy input'}>
              <div className="ed-toolbar">
                <SidePanelToggle hidden={panelHidden} onChange={setPanelHidden} />
                <ToolButton
                  label="Undo (Ctrl+Z)"
                  icon={<Undo2 size={17} strokeWidth={1.8} />}
                  aria-pressed={undefined}
                  disabled={!canUndo}
                  onClick={handleUndo}
                />
                <ToolButton
                  label="Redo (Ctrl+Y)"
                  icon={<Redo2 size={17} strokeWidth={1.8} />}
                  aria-pressed={undefined}
                  disabled={!canRedo}
                  onClick={handleRedo}
                />
                <div className="ed-toolbar-actions">
                  <button
                    type="button"
                    className="ed-doodle-btn"
                    draggable
                    title="Click to add a floating handwritten text box, or drag it onto the sheet"
                    onClick={() => handleAddTextLayer()}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(TEXT_DRAG_MIME, '1')
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                  >
                    <Type size={14} aria-hidden="true" />
                    Text
                  </button>
                  <button
                    type="button"
                    className="ed-doodle-btn"
                    title="Upload an image onto the sheet"
                    onClick={() => {
                      pendingImgSpotRef.current = null
                      overlayFileRef.current?.click()
                    }}
                  >
                    <ImagePlus size={14} aria-hidden="true" />
                    Image
                  </button>
                  {DOODLE_TOOL && !isSignature && (
                    <button
                      type="button"
                      className="ed-doodle-btn"
                      aria-expanded={doodleOpen}
                      title="Type an idea and pick one of four doodles for the sheet"
                      onClick={openDoodle}
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      Doodle
                    </button>
                  )}
                  <button
                    type="button"
                    className="ed-doodle-btn wet-draw-btn"
                    aria-pressed={freehandOn}
                    title={freehandOn ? 'Switch back to select & move mode' : 'Draw freehand on the sheet'}
                    onClick={() => setDrawing(!freehandOn)}
                  >
                    <PenTool size={14} aria-hidden="true" />
                    Draw
                  </button>
                </div>
              </div>

              {doodleOpen && !phone && (
                <>
                  <div className="ed-elem-bar">
                    <span className="ed-elem-badge">
                      <Sparkles size={13} aria-hidden="true" />
                      <span>Doodle</span>
                    </span>
                    <div className="ed-elem-actions">
                      <button type="button" className="ed-elem-action" onClick={() => setDoodleOpen(false)}>
                        Done
                      </button>
                    </div>
                  </div>
                  <div className="ed-elem-panel wet-doodle-panel">{doodlePad}</div>
                </>
              )}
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
                      Done
                    </button>
                    <button
                      type="button"
                      className="ed-elem-icon is-danger"
                      aria-label="Delete text box"
                      title="Delete text box"
                      onClick={() => deleteOverlayById(selectedTextItem.id)}
                    >
                      <Trash2 size={14} aria-hidden="true" />
                    </button>
                  </div>
                </div>
              )}
              <textarea
                ref={textareaRef}
                className="ed-textarea"
                hidden={doodleOpen && !phone}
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
                    updateTextLayer(selectedTextItem.id, { text: val }, false, true)
                    return
                  }
                  const now = performance.now()
                  if (now - lastTextHistoryAtRef.current > 1000) {
                    pushHistory()
                  }
                  lastTextHistoryAtRef.current = now
                  setText(val)
                  refreshInkInPlace((instant) => {
                    controllerRef.current?.setParams({ text: val }, { restart: true, instant })
                  })
                }}
              />

              {penWarnChars.length > 0 && (
                <div className="ed-pen-warn" role="status">
                  The pen cannot write {penWarnChars.slice(0, 6).join(' ')}
                  {penWarnChars.length > 6 ? '…' : ''} yet, so those characters are left out.
                </div>
              )}

              {isSignature && (
                <div className="wet-sig-cta-row">
                  <Button
                    tone="accent"
                    size="md"
                    className="wet-sig-cta-btn"
                    disabled={!hasExportContent}
                    onClick={() => void handleExportPng(true)}
                  >
                    <span className="ui-btn-icon" aria-hidden="true">
                      <Droplets size={14} />
                    </span>
                    Save Transparent PNG
                  </Button>
                </div>
              )}
            </section>
            </SheetPanel>

            <section className="ed-preview" aria-label="Wet ink sheet preview">
              <div className="ed-settings" role="toolbar" aria-label="Pen and paper settings">
                <Popover
                  label="Writing hand"
                  triggerClassName="ed-pill ed-pill-hand"
                  triggerProps={{ title: fontBox ? `Font: ${boxFont}` : `Hand: ${effectiveHandObj.label}`, disabled: fontBox && phone }}
                  trigger={pill(
                    !phone && !isSignature ? 'Font' : 'Hand',
                    fontBox ? (
                      <span className="ed-pill-hand-style">{boxFont}</span>
                    ) : effectiveHandPreview ? (
                      <>
                        <svg className="ed-pill-hand-svg" viewBox={effectiveHandPreview.viewBox} style={{ color: previewInk(writingInkColor) }} aria-hidden="true">
                          <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                            {effectiveHandPreview.paths.map((d, idx) => (
                              <path key={idx} d={d} />
                            ))}
                          </g>
                        </svg>
                        <span className="ed-pill-hand-style">{effectiveHandObj.short}</span>
                      </>
                    ) : (
                      effectiveHandObj.short
                    )
                  )}
                  className="ed-popover"
                  {...pillProps('hand')}
                >
                  <Panel.Section
                    title={selectedTextItem ? 'Selected text hand' : 'Writing hand'}
                    aside={
                      phone && (
                        <button type="button" className="ri-text-btn" onClick={handleNewTake}>
                          <RotateCw key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                          New take
                        </button>
                      )
                    }
                  >
                    <div className="tool-pop-list wet-hand-list">
                      {HANDS.map((h) => {
                        const hp = WRITER_PREVIEWS[h.id]
                        return (
                          <button
                            key={h.id}
                            type="button"
                            className="tool-pop-item wet-hand-item"
                            aria-pressed={effectiveHandId === h.id && !fontBox}
                            onClick={() => {
                              if (selectedTextItem) {
                                updateTextLayer(selectedTextItem.id, { hand: h.id, renderMode: 'wet-ink' }, true)
                                return
                              }
                              pushHistory()
                              lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, hand: h.id }
                              setHand(h.id)
                              refreshInkInPlace((instant) => {
                                controllerRef.current?.setParams({ letters: h.id }, { restart: true, immediate: true, instant })
                              })
                            }}
                          >
                            {hp && (
                              <svg className="wet-hand-svg" viewBox={hp.viewBox} style={{ color: previewInk(writingInkColor) }} aria-hidden="true">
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
                  </Panel.Section>
                  {!phone && !isSignature && (
                    <Panel.Section title="Normal fonts">
                      {selectedTextItem?.textData ? (
                        <FontList
                          key={selectedTextItem.id}
                          data={selectedTextItem.textData}
                          onFont={(font) => updateTextLayer(selectedTextItem.id, { renderMode: 'font', font }, true)}
                        />
                      ) : text.trim() ? (
                        <FontList key="main" data={mainTextData} onFont={mainToFontBox} />
                      ) : (
                        <p className="tk-font-hint">Type some text first.</p>
                      )}
                    </Panel.Section>
                  )}
                </Popover>
                {fontDesk ? (
                  <Popover
                    label="Selected text size"
                    triggerClassName="ed-pill ed-pill-size"
                    triggerProps={{ title: 'Font size' }}
                    trigger={pill('Size', fontSizeOf(selectedTextItem!.widthPct, selectedTextItem!.naturalWidth))}
                    className="ed-popover ed-popover-slim"
                    {...pillProps('size')}
                  >
                    <Panel.Section title="Selected text size">
                      <FontSizeSlider widthPct={selectedTextItem!.widthPct} naturalWidth={selectedTextItem!.naturalWidth} onWidth={(w) => sizeFontBox(selectedTextItem!.id, w)} />
                    </Panel.Section>
                  </Popover>
                ) : (
                  <Popover
                    label={selectedTextItem ? 'Selected text size' : 'Letter size'}
                    triggerClassName="ed-pill ed-pill-size"
                    trigger={pill('Size', effectiveLetterSize.toFixed(1))}
                    triggerProps={{ title: `Letter size: ${effectiveLetterSize.toFixed(1)} mm`, disabled: fontBox }}
                    className="ed-popover ed-popover-slim"
                    {...pillProps('size')}
                  >
                    <Panel.Section title={selectedTextItem ? 'Selected text size' : 'Letter size'}>
                  <PopSlider
                    label="Letter height"
                    valueText={`${effectiveLetterSize.toFixed(1)} mm`}
                    min={MIN_LETTER_MM}
                    max={16}
                    step={0.5}
                    value={effectiveLetterSize}
                    onChange={(v) => {
                      if (selectedTextItem) {
                        updateTextLayer(selectedTextItem.id, { letterSize: v, renderMode: 'wet-ink' }, false, true)
                        return
                      }
                      pushHistory(captureCanvasSnapshot(), true)
                      lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, letterSize: v }
                      setLetterSize(v)
                      refreshInkInPlace((instant) => {
                        controllerRef.current?.setParams({ letterSize: v }, { restart: true, instant })
                      })
                    }}
                  />
                    </Panel.Section>
                  </Popover>
                )}
                {fontDesk ? (
                  <FontStyleSlots data={fontData!} onPatch={patchFontBox} />
                ) : (
                  <>
                  <Popover
                    label={selectedTextItem ? 'Selected text neatness' : 'Neatness'}
                    triggerClassName="ed-pill ed-pill-neat"
                    trigger={pill('Neat', `${neatPct}%`)}
                    triggerProps={{ disabled: fontBox }}
                    className="ed-popover ed-popover-slim"
                    {...pillProps('neat')}
                  >
                    <Panel.Section title={selectedTextItem ? 'Selected text neatness' : 'Neatness'}>
                      <PopSlider
                        label="Loose to neat"
                        valueText={`${neatPct}%`}
                        min={0}
                        max={100}
                        step={5}
                        value={neatPct}
                        onChange={(pct) => {
                          const v = Math.round((1.6 - (pct / 100) * 1.4) * 100) / 100
                          if (selectedTextItem) {
                            updateTextLayer(selectedTextItem.id, { variation: v, renderMode: 'wet-ink' }, false, true)
                            return
                          }
                          pushHistory(captureCanvasSnapshot(), true)
                          lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, variation: v }
                          setVariation(v)
                          refreshInkInPlace((instant) => {
                            controllerRef.current?.setParams({ variation: v }, { restart: true, instant })
                          })
                        }}
                      />
                    </Panel.Section>
                  </Popover>
                  <button
                    type="button"
                    className="ed-pill ed-pill-dice"
                    title="New handwritten take"
                    aria-label="New handwritten take"
                    disabled={fontBox}
                    onClick={handleNewTake}
                  >
                    <RotateCw key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                  </button>
                  </>
                )}


                {fontDesk ? (
                  <FontAlignSlot data={fontData!} onPatch={patchFontBox} />
                ) : (
                  <Popover
                    label="Pen and nib"
                    triggerClassName="ed-pill ed-pill-pen"
                    triggerProps={{ title: `Pen: ${effectiveNibObj.label}`, disabled: fontBox }}
                    trigger={pill('Pen', effectiveNibObj.label)}
                    className="ed-popover"
                    {...pillProps('pen')}
                  >
                    <Panel.Section title={selectedTextItem ? 'Selected text nib' : isSignature ? 'Signature nib' : 'Nib hardware'}>
                      <div className="tool-pop-list">
                        {visibleNibs.map((n) => (
                          <button
                            key={n.id}
                            type="button"
                            className="tool-pop-item"
                            aria-pressed={effectiveNibId === n.id}
                            onClick={() => {
                              if (selectedTextItem) {
                                updateTextLayer(
                                  selectedTextItem.id,
                                  { nibId: n.id, nibWidth: n.nibWidth, flex: n.flex, renderMode: 'wet-ink' },
                                  true
                                )
                                return
                              }
                              pushHistory()
                              lastUsedTextStyleRef.current = {
                                ...lastUsedTextStyleRef.current,
                                nibId: n.id,
                                nibWidth: n.nibWidth,
                                flex: n.flex,
                              }
                              setNibId(n.id)
                              setNibWidth(n.nibWidth)
                              setFlex(n.flex)
                              refreshInkInPlace((instant) => {
                                controllerRef.current?.applyNibPreset(n.id, instant)
                              })
                            }}
                          >
                            <WetNibPreview nibId={n.id} color={writingInkColor} />
                            <span>{n.label}</span>
                          </button>
                        ))}
                      </div>
                      <PopSlider
                        label="Nib width"
                        valueText={`${effectiveNibWidth.toFixed(2)} mm`}
                        min={0.25}
                        max={2.4}
                        step={0.05}
                        value={effectiveNibWidth}
                        onChange={(v) => {
                          if (selectedTextItem) {
                            updateTextLayer(selectedTextItem.id, { nibWidth: v, renderMode: 'wet-ink' }, false, true)
                            return
                          }
                          pushHistory(captureCanvasSnapshot(), true)
                          lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, nibWidth: v }
                          setNibWidth(v)
                          refreshInkInPlace((instant) => {
                            controllerRef.current?.setParams({ nibWidth: v }, { restart: Boolean(text.trim()) && freehandCount === 0, instant })
                          })
                        }}
                      />
                      {!isSignature && (
                        <PopSlider
                          label="Nib flex"
                          valueText={effectiveFlex.toFixed(2)}
                          min={0}
                          max={1.4}
                          step={0.05}
                          value={effectiveFlex}
                          onChange={(v) => {
                            if (selectedTextItem) {
                              updateTextLayer(selectedTextItem.id, { flex: v, renderMode: 'wet-ink' }, false, true)
                              return
                            }
                            pushHistory(captureCanvasSnapshot(), true)
                            lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, flex: v }
                            setFlex(v)
                            refreshInkInPlace((instant) => {
                              controllerRef.current?.setParams({ flex: v }, { restart: Boolean(text.trim()) && freehandCount === 0, instant })
                            })
                          }}
                        />
                      )}
                    </Panel.Section>
                  </Popover>
                )}

                <Popover
                  label="Ink color and finish"
                  triggerClassName="ed-pill ed-pill-ink"
                  triggerProps={{ title: `Ink: ${effectiveInkLabel}` }}
                  trigger={pill(
                    'Ink',
                    <>
                      <span
                        className="ed-pill-dot"
                        style={{ background: effectiveSpecialInkObj ? effectiveSpecialInkObj.swatch : effectiveInkColor }}
                        aria-hidden="true"
                      />
                      {effectiveInkLabel}
                    </>
                  )}
                  className="ed-popover"
                  {...pillProps('ink')}
                >
                  <Panel.Section title={selectedTextItem ? 'Selected text ink' : selectedDoodle ? 'Doodle ink' : isSignature ? 'Signature ink' : 'Ink & finishes'}>
                    {!isSignature && <div className="tool-ink-section-label">Standard inks</div>}
                    <div className="ri-swatches">
                      {visibleInks.map((c) => (
                        <Swatch
                          key={c.id}
                          label={c.label}
                          color={c.color}
                          selected={effectiveSpecialInkId === null && effectiveInkColor.toLowerCase() === c.color.toLowerCase()}
                          onClick={() => {
                            if (inkSelectedItem({ color: c.color, specialInkId: null })) return
                            pushHistory()
                            lastUsedTextStyleRef.current = {
                              ...lastUsedTextStyleRef.current,
                              inkColor: c.color,
                              specialInkId: null,
                            }
                            setInkColor(c.color)
                            setSpecialInkId(null)
                            refreshInkInPlace((instant) => {
                              controllerRef.current?.applyInk(c.color, null, instant)
                            })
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
                        value={effectiveInkColor}
                        onChange={(e) => {
                          if (inkSelectedItem({ color: e.target.value, specialInkId: null })) return
                          pushHistory(captureCanvasSnapshot(), true)
                          lastUsedTextStyleRef.current = {
                            ...lastUsedTextStyleRef.current,
                            inkColor: e.target.value,
                            specialInkId: null,
                          }
                          setInkColor(e.target.value)
                          setSpecialInkId(null)
                          refreshInkInPlace((instant) => {
                            controllerRef.current?.applyInk(e.target.value, null, instant)
                          })
                        }}
                      />
                    </div>
                    <ColorPickerBar
                      color={effectiveInkColor}
                      onPickStart={() => setOpenPop(null)}
                      onChange={(hex) => {
                        if (inkSelectedItem({ color: hex, specialInkId: null })) return
                        pushHistory(captureCanvasSnapshot(), true)
                        lastUsedTextStyleRef.current = {
                          ...lastUsedTextStyleRef.current,
                          inkColor: hex,
                          specialInkId: null,
                        }
                        setInkColor(hex)
                        setSpecialInkId(null)
                        refreshInkInPlace((instant) => {
                          controllerRef.current?.applyInk(hex, null, instant)
                        })
                      }}
                    />
                    {!isSignature && !fontBox && (
                      <>
                        <div className="tool-ink-section-label">Special wet finishes</div>
                        <div className="tool-pop-list">
                          {WET_SPECIAL_INKS.map((sp) => {
                            const active = effectiveSpecialInkId === sp.id
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                className="tool-pop-item"
                                aria-pressed={active}
                                onClick={() => {
                                  const nextSpecial = active ? null : sp.id
                                  if (inkSelectedItem({ specialInkId: nextSpecial })) return
                                  pushHistory()
                                  lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, specialInkId: nextSpecial }
                                  setSpecialInkId(nextSpecial)
                                  refreshInkInPlace((instant) => {
                                    controllerRef.current?.applyInk(inkColor, nextSpecial, instant)
                                  })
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
                    triggerClassName="ed-pill ed-pill-paper"
                    triggerProps={{ title: `Paper: ${bgMode === 'transparent' ? 'Transparent' : isSolidBg ? 'Solid color' : bgMode === 'photo' ? 'Photo' : paperPreset}` }}
                    trigger={pill(
                      'Paper',
                      bgMode === 'transparent' ? 'Transparent' : isSolidBg ? 'Color' : bgMode === 'photo' ? 'Photo' : paperPreset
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
                              pushHistory()
                              setBgMode('paper')
                              setPaperPreset(p.name)
                              unfreezeForRedraw(false, false)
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
                            pushHistory()
                            if (!freehandOnRef.current) ensureInkFrozen()
                            setBgMode('transparent')
                          }}
                        >
                          <span>Transparent</span>
                        </button>
                        <label className="tool-pop-item wet-color-item" data-active={isSolidBg || undefined}>
                          <span>Solid color</span>
                          <input
                            type="color"
                            value={bgColor}
                            aria-label="Background color"
                            onChange={(e) => applySolidBackground(e.target.value)}
                          />
                        </label>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'photo' && !isSolidBg}
                          onClick={() => bgFileRef.current?.click()}
                        >
                          <span>{bgPhoto && !isSolidBg ? 'Replace photo' : 'Upload photo'}</span>
                        </button>
                        {bgPhoto && (
                          <>
                            <button
                              type="button"
                              className="tool-pop-item"
                              onClick={() => {
                                if (freehandOn) {
                                  setFreehandOn(false)
                                  controllerRef.current?.setFreehand(false)
                                }
                                setBgMode('photo')
                                setSelectedId('bg')
                                setOpenPop(null)
                              }}
                            >
                              <span>{isSolidBg ? 'Edit color fill' : 'Edit background'}</span>
                            </button>
                            <button
                              type="button"
                              className="tool-pop-item"
                              onClick={() => deleteBgPhoto()}
                            >
                              <span>{isSolidBg ? 'Remove color' : 'Remove photo'}</span>
                            </button>
                          </>
                        )}
                      </div>
                      <span className="wet-quality-label">Canvas size</span>
                      <div className="ri-ideas wet-size-chips" role="group" aria-label="Canvas size">
                        {CANVAS_SIZES.map((sz) => (
                          <button
                            key={sz.id}
                            type="button"
                            className="ri-idea"
                            aria-pressed={canvasSize === sz.id}
                            title={sz.id === 'fit' ? (photoAspect && !isSolidBg ? 'Match the photo' : 'Fill the window') : undefined}
                            onClick={() => changeCanvasSize(sz.id)}
                          >
                            {sz.label}
                          </button>
                        ))}
                      </div>
                      {canvasSize === 'custom' && (
                        <div className="wet-size-custom">
                          <label>
                            <span>W</span>
                            <input
                              type="number"
                              min={100}
                              max={8000}
                              value={customDraftW}
                              aria-label="Canvas width in pixels"
                              onChange={(e) => setCustomDraftW(e.target.value)}
                              onBlur={() => commitCustomSize()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCustomSize()
                                }
                              }}
                            />
                          </label>
                          <span aria-hidden="true">×</span>
                          <label>
                            <span>H</span>
                            <input
                              type="number"
                              min={100}
                              max={8000}
                              value={customDraftH}
                              aria-label="Canvas height in pixels"
                              onChange={(e) => setCustomDraftH(e.target.value)}
                              onBlur={() => commitCustomSize()}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitCustomSize()
                                }
                              }}
                            />
                          </label>
                          <span>px</span>
                        </div>
                      )}
                      <span className="wet-quality-label">Ruling</span>
                      <div className="ri-ideas" style={{ marginTop: 4 }} role="group" aria-label="Paper ruling">
                        {RULINGS.map((r) => (
                          <button
                            key={r.id}
                            type="button"
                            className="ri-idea"
                            aria-pressed={ruling === r.id}
                            onClick={() => {
                              pushHistory()
                              setRuling(r.id)
                              refreshInkInPlace(() => {
                                controllerRef.current?.setParams({ ruling: r.id }, { redraw: true })
                              })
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
                              pushHistory()
                              setQualityLevel(next)
                              refreshInkInPlace(() => {
                                controllerRef.current?.setQuality(next, true)
                              })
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
                    triggerClassName="ed-pill ed-pill-paper"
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
                          onClick={() => {
                            pushHistory()
                            setBgMode('paper')
                          }}
                        >
                          <span>Paper</span>
                        </button>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'transparent'}
                          onClick={() => {
                            pushHistory()
                            if (!freehandOnRef.current) ensureInkFrozen()
                            setBgMode('transparent')
                          }}
                        >
                          <span>Transparent</span>
                        </button>
                        <button
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === 'photo'}
                          onClick={() => bgFileRef.current?.click()}
                        >
                          <span>{bgPhoto ? 'Replace photo' : 'Upload photo'}</span>
                        </button>
                        {bgPhoto && (
                          <>
                            <button
                              type="button"
                              className="tool-pop-item"
                              onClick={() => {
                                if (freehandOn) {
                                  setFreehandOn(false)
                                  controllerRef.current?.setFreehand(false)
                                }
                                setBgMode('photo')
                                setSelectedId('bg')
                                setOpenPop(null)
                              }}
                            >
                              <span>Edit background</span>
                            </button>
                            <button
                              type="button"
                              className="tool-pop-item"
                              onClick={() => deleteBgPhoto()}
                            >
                              <span>Remove photo</span>
                            </button>
                          </>
                        )}
                      </div>
                    </Panel.Section>
                  </Popover>
                )}
              </div>

              <div className="tool-stage-layout">
              <div
                className="tool-ed-stage"
                onClick={() => {
                  setSelectedId(null)
                  setEditingTextId(null)
                }}
              >
                <div ref={setBarDock} className="stage-bar-dock" />
                <div
                  ref={stageScrollRef}
                  className="tool-stage-scroll"
                  data-panning={isPanning || undefined}
                  onPointerDownCapture={() => {
                    // Canvas drags cancel the browser's own blur, so keys would stay with the side textarea.
                    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur()
                  }}
                  onPointerDown={handleStagePointerDown}
                  onPointerMove={handleStagePointerMove}
                  onPointerUp={finishStagePan}
                  onPointerCancel={finishStagePan}
                  onMouseDown={(e) => {
                    if (e.button === 1) e.preventDefault()
                  }}
                >
                  <div
                    ref={frameRef}
                    className={`wet-canvas-frame${!freehandOn ? ' is-type-mode' : ''}${hasInk ? ' has-ink' : ''}${bgMode === 'transparent' ? ' bg-checker' : ''}${bgMode === 'photo' && bgPhoto ? ' has-bg-photo' : ''}${frameAspect ? ' is-sized' : ''}`}
                    style={(() => {
                      const pct = `${Math.round(zoom * 100)}%`
                      const unclamped = zoom === 1 ? {} : { maxWidth: 'none', maxHeight: 'none', flexShrink: 0 }
                      if (frameAspect) {
                        const el = stageScrollRef.current
                        const room = el && stageRoom(el)
                        const boxAspect = room && room.h > 0 ? room.w / room.h : 1.25
                        const wide = frameAspect >= boxAspect
                        return {
                          aspectRatio: `${frameAspect}`,
                          width: wide ? pct : 'auto',
                          height: wide ? 'auto' : pct,
                          ...unclamped,
                        }
                      }
                      return zoom === 1 ? undefined : { width: pct, height: pct, ...unclamped }
                    })()}
                    onClick={(e) => {
                      e.stopPropagation()
                      if (freehandOn) return
                      if (inkHitAt(e.clientX, e.clientY)) {
                        ensureInkFrozen()
                        setSelectedId('ink')
                      } else {
                        setSelectedId(bgMode === 'photo' && bgPhoto ? 'bg' : null)
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (!freehandOn) {
                        setOpenPop('text')
                        setPanelHidden(false)
                        requestAnimationFrame(() => textareaRef.current?.focus())
                      }
                    }}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes(TEXT_DRAG_MIME)) {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'copy'
                      }
                    }}
                    onDrop={(e) => {
                      if (!e.dataTransfer.types.includes(TEXT_DRAG_MIME) || !frameRef.current) return
                      e.preventDefault()
                      const rect = frameRef.current.getBoundingClientRect()
                      const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                      const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
                      handleAddTextLayer({ xPct, yPct })
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      const rect = frameRef.current?.getBoundingClientRect()
                      const xPct = rect ? ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100 : 50
                      const yPct = rect ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100 : 50
                      let targetId: 'ink' | string | null = null
                      for (let k = images.length - 1; k >= 0; k--) {
                        const im = images[k]
                        if (im.hidden) continue
                        const approxH =
                          im.widthPct *
                          (im.naturalHeight / Math.max(1, im.naturalWidth)) *
                          (pageRef.current.width / Math.max(1, pageRef.current.height))
                        if (
                          Math.abs(xPct - im.xPct) <= im.widthPct / 2 + 2 &&
                          Math.abs(yPct - im.yPct) <= approxH / 2 + 3
                        ) {
                          targetId = im.id
                          break
                        }
                      }
                      if (!targetId && !freehandOn && (frozenInk || textBoxPct)) {
                        const baseBox = frozenInk?.boxPct ?? textBoxPct
                        if (baseBox) {
                          const cx = baseBox.left + baseBox.width / 2 + inkTransform.dxPct
                          const cy = baseBox.top + baseBox.height / 2 + inkTransform.dyPct
                          const hw = (baseBox.width * inkTransform.scale) / 2
                          const hh = (baseBox.height * inkTransform.scale) / 2
                          if (xPct >= cx - hw - 4 && xPct <= cx + hw + 4 && yPct >= cy - hh - 4 && yPct <= cy + hh + 4) {
                            ensureInkFrozen()
                            targetId = 'ink'
                          }
                        }
                      }
                      if (targetId) setSelectedId(targetId)
                      setCtxMenu({
                        x: Math.min(e.clientX, window.innerWidth - 220),
                        y: Math.min(e.clientY, window.innerHeight - 280),
                        xPct,
                        yPct,
                        targetId,
                      })
                    }}
                  >
                    {!gpuReady && (
                      <div className="ink-wait" aria-hidden="true">
                        <div className="sheet-shimmer-bar sig-shimmer-bar" style={{ background: inkColor }} />
                      </div>
                    )}
                    {handPct !== null && <span className="hand-loading is-stage" role="status">Loading handwriting {handPct}%</span>}
                    <div className="stage-clip">
                    {bgMode === 'photo' && bgPhoto && (
                      <BgPhotoLayer photo={bgPhoto} />
                    )}
                    {bgMode === 'paper' &&
                      (frozenInk || pendingAnchorRef.current || hasBehind || hasInkTransform(inkTransform)) &&
                      paperBgUrl && (
                        <img className="wet-bg-layer" src={paperBgUrl} alt="" aria-hidden="true" />
                    )}

                    {(() => {
                      const hasLiveTransform =
                        Math.abs(inkTransform.dxPct) > 0.01 ||
                        Math.abs(inkTransform.dyPct) > 0.01 ||
                        Math.abs(inkTransform.scale - 1) > 0.005 ||
                        Math.abs(inkTransform.rotation) > 0.1
                      const liveDx =
                        pendingAnchorRef.current && textBoxPct
                          ? pendingAnchorRef.current.cx - (textBoxPct.left + textBoxPct.width / 2)
                          : inkTransform.dxPct
                      const liveDy =
                        pendingAnchorRef.current && textBoxPct
                          ? pendingAnchorRef.current.cy - (textBoxPct.top + textBoxPct.height / 2)
                          : inkTransform.dyPct
                      const liveTransform =
                        hasLiveTransform || Math.abs(liveDx) > 0.01 || Math.abs(liveDy) > 0.01
                          ? `translate(${liveDx}%, ${liveDy}%) scale(${inkTransform.scale}) rotate(${inkTransform.rotation}deg)`
                          : undefined
                      // Turn and scale around the words, like the finished ink does, not around the page.
                      const liveOrigin = textBoxPct
                        ? `${textBoxPct.left + textBoxPct.width / 2}% ${textBoxPct.top + textBoxPct.height / 2}%`
                        : 'center center'
                      return (
                        <>
                          <canvas
                            ref={webglRef}
                            className="wet-canvas"
                            style={{
                              display: backend === 'webgl' ? 'block' : 'none',
                              opacity: frozenInk || inkHidden || !gpuReady ? 0 : inkTransform.opacity,
                              transform: liveTransform,
                              transformOrigin: liveOrigin,
                              pointerEvents: freehandOn && !inkHidden ? 'auto' : 'none',
                            }}
                            aria-label="Wet ink simulation canvas"
                          />
                          <canvas
                            ref={svgCanvasRef}
                            className="wet-canvas"
                            style={{
                              display: backend === 'svg' ? 'block' : 'none',
                              opacity: frozenInk || inkHidden ? 0 : inkTransform.opacity,
                              transform: liveTransform,
                              transformOrigin: liveOrigin,
                              pointerEvents: freehandOn && !inkHidden ? 'auto' : 'none',
                            }}
                            aria-label="Wet ink preview canvas"
                          />
                        </>
                      )
                    })()}

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'behind')
                      .map((im) => (
                        <CroppedOverlayImage
                          key={im.id}
                          item={im}
                          isCropping={!freehandOn && selectedId === im.id && croppingId === im.id}
                          isEditingText={editingTextId === im.id || (textWidthDrag?.id === im.id && Boolean(textWidthDrag.ink))}
                          isLive={liveTextIds.includes(im.id)}
                          liveCanvasRef={(el) => {
                            if (el) liveCanvasMapRef.current.set(im.id, el)
                            else liveCanvasMapRef.current.delete(im.id)
                          }}
                          disabled={freehandOn}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn) setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            if (freehandOn) return
                            setSelectedId(im.id)
                            editItem(im)
                          }}
                        />
                      ))}

                    {images
                      .filter((im) => textWidthDrag?.id === im.id)
                      .map((im) => (
                        <TextReflowPreview
                          key={im.id}
                          drag={textWidthDrag!}
                          cyPct={im.yPct}
                          rotation={im.rotation}
                          color={im.textData?.color ?? inkColor}
                          opacity={im.opacity}
                        />
                      ))}

                    {textWidthDrag?.id === 'ink' && (frozenInk ?? textBoxPct) && (
                      <TextReflowPreview
                        drag={textWidthDrag}
                        cyPct={(frozenInk?.boxPct ?? textBoxPct)!.top + (frozenInk?.boxPct ?? textBoxPct)!.height / 2 + inkTransform.dyPct}
                        rotation={inkTransform.rotation}
                        color={inkColor}
                        opacity={inkTransform.opacity}
                      />
                    )}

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
                          opacity: textWidthDrag?.id === 'ink' && textWidthDrag.ink ? 0 : inkTransform.opacity,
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
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = e.clientX
                          const startClientY = e.clientY
                          const startDx = inkTransform.dxPct
                          const startDy = inkTransform.dyPct
                          const box = frozenInk.boxPct
                          const baseCx = box.left + box.width / 2
                          const baseCy = box.top + box.height / 2
                          const onMove = (m: PointerEvent) => {
                            moved = true
                            const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                            const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                            const stageAspect = rect.width / Math.max(1, rect.height)
                            const peers: SnapBox[] = []
                            for (const im of canvasStateRef.current.images) {
                              if (im.hidden) continue
                              const ar =
                                im.kind === 'text'
                                  ? im.naturalWidth / Math.max(1, im.naturalHeight)
                                  : getCroppedAspect(im.naturalWidth, im.naturalHeight, im.crop)
                              const hP = (im.widthPct * stageAspect) / Math.max(0.05, ar)
                              peers.push({
                                cx: im.xPct,
                                cy: im.yPct,
                                left: im.xPct - im.widthPct / 2,
                                right: im.xPct + im.widthPct / 2,
                                top: im.yPct - hP / 2,
                                bottom: im.yPct + hP / 2,
                              })
                            }
                            const snapped = computeMoveSnap({
                              cx: baseCx + startDx + dxPct,
                              cy: baseCy + startDy + dyPct,
                              widthPct: box.width * inkTransformRef.current.scale,
                              heightPct: box.height * inkTransformRef.current.scale,
                              peers,
                              disabled: m.altKey,
                            })
                            setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                            setInkTransform((prev) => ({
                              ...prev,
                              dxPct: snapped.cx - baseCx,
                              dyPct: snapped.cy - baseCy,
                            }))
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                            setSnapGuides({ x: null, y: null })
                            if (moved) pushHistory(startSnap)
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }}
                      />
                    )}

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'front')
                      .map((im) => (
                        <CroppedOverlayImage
                          key={im.id}
                          item={im}
                          isCropping={!freehandOn && selectedId === im.id && croppingId === im.id}
                          isEditingText={editingTextId === im.id || (textWidthDrag?.id === im.id && Boolean(textWidthDrag.ink))}
                          isLive={liveTextIds.includes(im.id)}
                          liveCanvasRef={(el) => {
                            if (el) liveCanvasMapRef.current.set(im.id, el)
                            else liveCanvasMapRef.current.delete(im.id)
                          }}
                          disabled={freehandOn}
                          onClick={(e) => {
                            e.stopPropagation()
                            if (!freehandOn) setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            if (freehandOn) return
                            setSelectedId(im.id)
                            editItem(im)
                          }}
                        />
                      ))}

                    {isSignature && (
                      <div className="sig-baseline" aria-hidden="true">
                        <span className="sig-baseline-rule" />
                      </div>
                    )}
                    </div>

                    {snapGuides.x !== null && <div className="canva-snap-x" style={{ left: `${snapGuides.x}%` }} aria-hidden="true" />}
                    {snapGuides.y !== null && <div className="canva-snap-y" style={{ top: `${snapGuides.y}%` }} aria-hidden="true" />}

                    {multi.overlay}
                    {multi.count > 0 && (
                      <StageBar dock={barDock} label={`${multi.count} items`} onDone={multi.clear}>
                        <MultiSelectActions multi={multi} className="canva-float-btn" />
                      </StageBar>
                    )}

                    {!freehandOn &&
                      selectedId === 'ink' &&
                      !inkHidden &&
                      (() => {
                        const baseBox = frozenInk?.boxPct ?? textBoxPct
                        if (!baseBox) return null
                        const cxPct = textWidthDrag?.id === 'ink' ? textWidthDrag.cxPct : baseBox.left + baseBox.width / 2 + inkTransform.dxPct
                        const cyPct = baseBox.top + baseBox.height / 2 + inkTransform.dyPct
                        const wPct = textWidthDrag?.id === 'ink' ? textWidthDrag.wPct : baseBox.width * inkTransform.scale
                        const hPct = (textWidthDrag?.id === 'ink' && textWidthDrag.hPct) || baseBox.height * inkTransform.scale
                        const isDirty =
                          Math.abs(inkTransform.dxPct) > 0.05 ||
                          Math.abs(inkTransform.dyPct) > 0.05 ||
                          Math.abs(inkTransform.scale - 1) > 0.01 ||
                          Math.abs(inkTransform.rotation) > 0.1 ||
                          inkTransform.opacity < 0.99

                        const startInkDrag = (
                          ev: React.PointerEvent,
                          mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate' | 'width-w' | 'width-e'
                        ) => {
                          if (ev.button !== 0 || !frameRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const snap = ensureInkFrozen()
                          const liveBox = snap?.boxPct ?? baseBox
                          const rect = frameRef.current.getBoundingClientRect()
                          const stageAspect = rect.width / Math.max(1, rect.height)
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startT = { ...inkTransform }
                          const liveBaseCx = liveBox.left + liveBox.width / 2
                          const liveBaseCy = liveBox.top + liveBox.height / 2
                          const curCxPct = liveBaseCx + startT.dxPct
                          const curCyPct = liveBaseCy + startT.dyPct
                          const curWPct = liveBox.width * startT.scale
                          const curHPct = liveBox.height * startT.scale
                          const anchorLeft = curCxPct - curWPct / 2
                          const anchorRight = curCxPct + curWPct / 2
                          // Writing made smaller with a corner is really smaller letters: count it as Size, so a line can
                          // use the whole page again when the box is widened.
                          const widthSize = startT.scale < 1 ? Math.max(MIN_LETTER_MM, letterSize * startT.scale) : letterSize
                          const widthNib = Math.max(0.25, (nibWidth * widthSize) / letterSize)
                          const widthScale = (startT.scale * letterSize) / widthSize
                          let latestWrapMm = 0

                          const peers: SnapBox[] = []
                          for (const im of canvasStateRef.current.images) {
                            if (im.hidden) continue
                            const ar =
                              im.kind === 'text'
                                ? im.naturalWidth / Math.max(1, im.naturalHeight)
                                : getCroppedAspect(im.naturalWidth, im.naturalHeight, im.crop)
                            const hP = (im.widthPct * stageAspect) / Math.max(0.05, ar)
                            peers.push({
                              cx: im.xPct,
                              cy: im.yPct,
                              left: im.xPct - im.widthPct / 2,
                              right: im.xPct + im.widthPct / 2,
                              top: im.yPct - hP / 2,
                              bottom: im.yPct + hP / 2,
                            })
                          }

                          const cornerAnchorX =
                            mode === 'nw' || mode === 'sw' ? curCxPct + curWPct / 2 : curCxPct - curWPct / 2
                          const cornerAnchorY =
                            mode === 'nw' || mode === 'ne' ? curCyPct + curHPct / 2 : curCyPct - curHPct / 2
                          const boxAr = curWPct / Math.max(0.01, curHPct / stageAspect)
                          const anchorPxX = rect.left + (cornerAnchorX / 100) * rect.width
                          const anchorPxY = rect.top + (cornerAnchorY / 100) * rect.height
                          const startCornerDist = Math.hypot(startClientX - anchorPxX, startClientY - anchorPxY)
                          const centerPxX = rect.left + (curCxPct / 100) * rect.width
                          const centerPxY = rect.top + (curCyPct / 100) * rect.height

                          const onMove = (m: PointerEvent) => {
                            moved = true
                            if (mode === 'move') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                              const snapped = computeMoveSnap({
                                cx: curCxPct + dxPct,
                                cy: curCyPct + dyPct,
                                widthPct: curWPct,
                                heightPct: curHPct,
                                peers,
                                disabled: m.altKey,
                              })
                              setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                              setInkTransform((prev) => ({
                                ...prev,
                                dxPct: snapped.cx - liveBaseCx,
                                dyPct: snapped.cy - liveBaseCy,
                              }))
                            } else if (mode === 'nw' || mode === 'ne' || mode === 'sw' || mode === 'se') {
                              const distNow = Math.hypot(m.clientX - anchorPxX, m.clientY - anchorPxY)
                              const rawW = curWPct * (distNow / Math.max(14, startCornerDist))
                              const snapped = computeCornerResizeSnap({
                                corner: mode,
                                anchorX: cornerAnchorX,
                                anchorY: cornerAnchorY,
                                rawWidthPct: rawW,
                                aspectRatio: boxAr,
                                stageAspect,
                                minW: Math.max(6, liveBox.width * 0.35),
                                maxW: Math.min(98, liveBox.width * 3.0),
                                peers,
                                disabled: m.altKey,
                              })
                              setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                              const nextScale = Math.max(0.35, Math.min(3.0, snapped.widthPct / Math.max(0.5, liveBox.width)))
                              setInkTransform((prev) => ({
                                ...prev,
                                scale: nextScale,
                                dxPct: snapped.cx - liveBaseCx,
                                dyPct: snapped.cy - liveBaseCy,
                              }))
                            } else if (mode === 'width-e' || mode === 'width-w') {
                              const side = mode === 'width-e' ? 'e' : 'w'
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const fixedEdge = side === 'e' ? anchorLeft : anchorRight
                              const clampEdge = (x: number) =>
                                side === 'e' ? Math.max(anchorLeft + 6, Math.min(97, x)) : Math.max(3, Math.min(anchorRight - 6, x))
                              const sEdge = computeEdgeSnap({
                                edgeX: clampEdge((side === 'e' ? anchorRight : anchorLeft) + dxPct),
                                peers,
                                disabled: m.altKey,
                              })
                              const nw = Math.abs(clampEdge(sEdge.edgeX) - fixedEdge)
                              setSnapGuides({ x: sEdge.guideX, y: null })
                              const pctPerMm = (100 * widthScale) / pageRef.current.width
                              const fit = controllerRef.current?.reflowText(nw / pctPerMm, widthSize, widthNib) ?? null
                              latestWrapMm = fit?.wrapMm ?? Math.max(24, nw / pctPerMm)
                              setTextWidthDrag(
                                widthDragBox('ink', side, fixedEdge, nw, fit?.reflow ?? null, pctPerMm, (100 * widthScale) / pageRef.current.height)
                              )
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
                            setSnapGuides({ x: null, y: null })
                            setRotatingDeg(null)
                            setTextWidthDrag(null)
                            if (moved) {
                              pushHistory(startSnap)
                              if (mode === 'width-e' || mode === 'width-w') {
                                setMainWrapWidthMm(latestWrapMm)
                                mainWrapWidthMmRef.current = latestWrapMm
                                setLetterSize(widthSize)
                                setNibWidth(widthNib)
                                inkTransformRef.current = { ...inkTransformRef.current, scale: widthScale }
                                setInkTransform((prev) => ({ ...prev, scale: widthScale }))
                                // The words were already moving under the mouse, so they settle at once instead of being rewritten.
                                refreshInkInPlace(
                                  () => {
                                    controllerRef.current?.setParams(
                                      { wrapWidthMm: latestWrapMm, letterSize: widthSize, nibWidth: widthNib },
                                      { restart: true, immediate: true, instant: true }
                                    )
                                  },
                                  mode === 'width-e'
                                    ? { mode: 'left', edgePct: anchorLeft }
                                    : { mode: 'right', edgePct: anchorRight }
                                )
                                // Lock it to its edge now; the draw loop would only do so once the ink is dry, showing it off its spot until then.
                                const snap = controllerRef.current?.captureInkLayer()
                                if (snap) onAnimFinishedRef.current?.(snap)
                              }
                            }
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }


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
                                const rect = frameRef.current?.getBoundingClientRect()
                                const xPct = rect ? ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100 : 50
                                const yPct = rect ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100 : 50
                                setSelectedId('ink')
                                setCtxMenu({
                                  x: Math.min(e.clientX, window.innerWidth - 220),
                                  y: Math.min(e.clientY, window.innerHeight - 280),
                                  xPct,
                                  yPct,
                                  targetId: 'ink',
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
                                  onPointerDown={(e) => startInkDrag(e, corner)}
                                />
                              ))}
                              {text.trim() &&
                                (['w', 'e'] as const).map((edge) => (
                                  <button
                                    key={edge}
                                    type="button"
                                    className="canva-edge-handle"
                                    data-edge={edge}
                                    aria-label="Adjust text width"
                                    title="Drag to widen or wrap lines"
                                    onPointerDown={(e) => startInkDrag(e, edge === 'w' ? 'width-w' : 'width-e')}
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
                            <StageBar dock={barDock} label="Handwriting" onDone={() => setSelectedId(null)}>
                              {text.trim() && (
                                <button type="button" className="canva-float-btn" onClick={editMainText}>
                                  <BarIcon icon={Pencil} />
                                  Edit
                                </button>
                              )}
                              <ItemStyle />
                              {phone && !isSignature && text.trim() && (
                                <FontPicker data={mainTextData} handLabel="Wet Ink" onHand={() => {}} onFont={mainToFontBox} />
                              )}
                              {inkTransform.rotation !== 0 && (
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    pushHistory()
                                    setInkTransform((t) => ({ ...t, rotation: 0 }))
                                  }}
                                >
                                  <BarIcon icon={RotateCcw} />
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
                                <BarIcon icon={Focus} />
                                Center
                              </button>
                              {images.length > 0 && (
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    ensureInkFrozen()
                                    pushHistory()
                                    setImages((prev) =>
                                      prev.map((x) => ({ ...x, zOrder: overlayInFront ? 'behind' : 'front' }))
                                    )
                                  }}
                                >
                                  <BarIcon icon={overlayInFront ? BringToFront : SendToBack} />
                                  {overlayInFront ? 'Bring in front' : 'Send behind'}
                                </button>
                              )}
                              <span className="selection-sep" aria-hidden="true" />
                              <label className="canva-float-btn" title="Ink opacity">
                                <span className="canva-float-label">Opacity</span>
                                <input
                                  type="range"
                                  min={0.2}
                                  max={1}
                                  step={0.05}
                                  value={inkTransform.opacity}
                                  aria-label="Ink opacity"
                                  className="float-range"
                                  style={{ '--fill': `${((inkTransform.opacity - 0.2) / 0.8) * 100}%` } as React.CSSProperties}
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
                                <span className="canva-float-value">{Math.round(inkTransform.opacity * 100)}%</span>
                              </label>
                              {isDirty && (
                                <>
                                <span className="selection-sep" aria-hidden="true" />
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => {
                                    pushHistory()
                                    setInkTransform(DEFAULT_INK_TRANSFORM)
                                  }}
                                >
                                  <BarIcon icon={RotateCcw} />
                                  Reset
                                </button>
                                </>
                              )}
                              <span className="selection-sep" aria-hidden="true" />
                              <ItemQuick>
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => handleDuplicateSelected()}
                                >
                                  <BarIcon icon={Copy} />
                                  Duplicate
                                </button>
                                <button
                                  type="button"
                                  className="canva-float-btn is-danger"
                                  title="Delete"
                                  aria-label="Delete handwriting"
                                  onClick={() => deleteMainInk()}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </ItemQuick>
                            </StageBar>
                          </>
                        )
                      })()}

                    {!freehandOn &&
                      selectedId &&
                      selectedId !== 'ink' &&
                      (() => {
                        const imgItem = images.find((im) => im.id === selectedId)
                        if (!imgItem) return null

                        const croppingImg = imgItem.kind !== 'text' && croppingId === imgItem.id
                        const croppedAR =
                          imgItem.kind === 'text'
                            ? imgItem.naturalWidth / Math.max(1, imgItem.naturalHeight)
                            : getCroppedAspect(imgItem.naturalWidth, imgItem.naturalHeight, imgItem.crop)
                        const frameRect = frameRef.current?.getBoundingClientRect()
                        const curStageAspect =
                          frameRect && frameRect.height > 0
                            ? frameRect.width / frameRect.height
                            : pageRef.current.width / Math.max(1, pageRef.current.height)
                        const boxWPct = textWidthDrag?.id === imgItem.id ? textWidthDrag.wPct : imgItem.widthPct
                        const boxCxPct = textWidthDrag?.id === imgItem.id ? textWidthDrag.cxPct : imgItem.xPct
                        const boxHPct = (textWidthDrag?.id === imgItem.id && textWidthDrag.hPct) || (imgItem.widthPct * curStageAspect) / Math.max(0.05, croppedAR)

                        const startImgDrag = (
                          ev: React.PointerEvent,
                          mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate' | 'crop-pan' | 'crop-n' | 'crop-s' | 'crop-e' | 'crop-w' | 'width-w' | 'width-e'
                        ) => {
                          if (ev.button !== 0 || !frameRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const rect = frameRef.current.getBoundingClientRect()
                          const stageAspect = rect.width / Math.max(1, rect.height)
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startItem = { ...imgItem, crop: imgItem.crop ? { ...imgItem.crop } : undefined }
                          const startH = (startItem.widthPct * stageAspect) / Math.max(0.05, croppedAR)
                          const anchorLeft = startItem.xPct - startItem.widthPct / 2
                          const anchorRight = startItem.xPct + startItem.widthPct / 2
                          // How big a millimetre of this box's own layout is on the sheet right now.
                          const wrapNow =
                            (mode === 'width-e' || mode === 'width-w') && imgItem.textData && (imgItem.textData.renderMode ?? 'wet-ink') !== 'font'
                              ? controllerRef.current?.reflowFloatingText(imgItem.textData, imgItem.textData.wrapWidthMm ?? 152)
                              : null
                          const pctPerMm = wrapNow ? startItem.widthPct / wrapNow.reflow.w : 1
                          let latestWrapMm = 0
                          let latestCxPct = startItem.xPct

                          const peers: SnapBox[] = []
                          const mainBox = frozenInkRef.current?.boxPct ?? textBoxPctRef.current
                          if (mainBox && !inkHidden && hasInk) {
                            const ix = mainBox.left + mainBox.width / 2 + inkTransformRef.current.dxPct
                            const iy = mainBox.top + mainBox.height / 2 + inkTransformRef.current.dyPct
                            const iw = mainBox.width * inkTransformRef.current.scale
                            const ih = mainBox.height * inkTransformRef.current.scale
                            peers.push({ cx: ix, cy: iy, left: ix - iw / 2, right: ix + iw / 2, top: iy - ih / 2, bottom: iy + ih / 2 })
                          }
                          for (const im of canvasStateRef.current.images) {
                            if (im.hidden || im.id === imgItem.id) continue
                            const ar =
                              im.kind === 'text'
                                ? im.naturalWidth / Math.max(1, im.naturalHeight)
                                : getCroppedAspect(im.naturalWidth, im.naturalHeight, im.crop)
                            const hP = (im.widthPct * stageAspect) / Math.max(0.05, ar)
                            peers.push({
                              cx: im.xPct,
                              cy: im.yPct,
                              left: im.xPct - im.widthPct / 2,
                              right: im.xPct + im.widthPct / 2,
                              top: im.yPct - hP / 2,
                              bottom: im.yPct + hP / 2,
                            })
                          }

                          const cornerAnchorX =
                            mode === 'nw' || mode === 'sw'
                              ? startItem.xPct + startItem.widthPct / 2
                              : startItem.xPct - startItem.widthPct / 2
                          const cornerAnchorY =
                            mode === 'nw' || mode === 'ne' ? startItem.yPct + startH / 2 : startItem.yPct - startH / 2
                          const anchorPxX = rect.left + (cornerAnchorX / 100) * rect.width
                          const anchorPxY = rect.top + (cornerAnchorY / 100) * rect.height
                          const startCornerDist = Math.hypot(startClientX - anchorPxX, startClientY - anchorPxY)
                          const centerPxX = rect.left + (startItem.xPct / 100) * rect.width
                          const centerPxY = rect.top + (startItem.yPct / 100) * rect.height

                          const onMove = (m: PointerEvent) => {
                            moved = true
                            if (mode === 'move') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const dyPct = ((m.clientY - startClientY) / Math.max(1, rect.height)) * 100
                              const snapped = computeMoveSnap({
                                cx: startItem.xPct + dxPct,
                                cy: startItem.yPct + dyPct,
                                widthPct: startItem.widthPct,
                                heightPct: startH,
                                peers,
                                disabled: m.altKey,
                              })
                              setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                              setImages((prev) =>
                                prev.map((x) =>
                                  x.id === imgItem.id ? { ...x, xPct: snapped.cx, yPct: snapped.cy } : x
                                )
                              )
                            } else if (mode === 'nw' || mode === 'ne' || mode === 'sw' || mode === 'se') {
                              const distNow = Math.hypot(m.clientX - anchorPxX, m.clientY - anchorPxY)
                              const rawW = startItem.widthPct * (distNow / Math.max(14, startCornerDist))
                              const snapped = computeCornerResizeSnap({
                                corner: mode,
                                anchorX: cornerAnchorX,
                                anchorY: cornerAnchorY,
                                rawWidthPct: rawW,
                                aspectRatio: croppedAR,
                                stageAspect,
                                minW: 6,
                                maxW: 95,
                                peers,
                                disabled: m.altKey,
                              })
                              setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                              setImages((prev) =>
                                prev.map((x) =>
                                  x.id === imgItem.id
                                    ? { ...x, widthPct: snapped.widthPct, xPct: snapped.cx, yPct: snapped.cy }
                                    : x
                                )
                              )
                            } else if (mode === 'width-e' || mode === 'width-w') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const side = mode === 'width-e' ? 'e' : 'w'
                              const fixedEdge = side === 'e' ? anchorLeft : anchorRight
                              const clampEdge = (x: number) =>
                                side === 'e' ? Math.max(anchorLeft + 4, Math.min(97, x)) : Math.max(3, Math.min(anchorRight - 4, x))
                              const sEdge = computeEdgeSnap({
                                edgeX: clampEdge((side === 'e' ? anchorRight : anchorLeft) + dxPct),
                                peers,
                                disabled: m.altKey,
                              })
                              const nw = Math.abs(clampEdge(sEdge.edgeX) - fixedEdge)
                              setSnapGuides({ x: sEdge.guideX, y: null })
                              const fit = wrapNow ? controllerRef.current?.reflowFloatingText(imgItem.textData!, Math.min(260, nw / pctPerMm)) ?? null : null
                              latestWrapMm = fit?.wrapMm ?? Math.max(24, (nw / Math.max(4, startItem.widthPct)) * (imgItem.textData?.wrapWidthMm ?? 152))
                              const drag = widthDragBox(imgItem.id, side, fixedEdge, nw, fit?.reflow ?? null, pctPerMm, pctPerMm * stageAspect)
                              latestCxPct = drag.ink?.cxPct ?? drag.cxPct
                              setTextWidthDrag(drag)
                            } else if (mode === 'rotate') {
                              const rawDeg = (Math.atan2(m.clientY - centerPxY, m.clientX - centerPxX) * 180) / Math.PI - 90
                              const angle = snapAngle(rawDeg)
                              setRotatingDeg(angle)
                              setImages((prev) =>
                                prev.map((x) => (x.id === imgItem.id ? { ...x, rotation: angle } : x))
                              )
                            } else {
                              const patch = computeCroppedItemDrag({
                                mode,
                                dxPx: m.clientX - startClientX,
                                dyPx: m.clientY - startClientY,
                                rectWidth: rect.width,
                                rectHeight: rect.height,
                                item: startItem,
                              })
                              setImages((prev) =>
                                prev.map((x) => (x.id === imgItem.id ? { ...x, ...patch } : x))
                              )
                            }
                          }
                          const onUp = () => {
                            window.removeEventListener('pointermove', onMove)
                            window.removeEventListener('pointerup', onUp)
                            setSnapGuides({ x: null, y: null })
                            setRotatingDeg(null)
                            setTextWidthDrag(null)
                            if (moved) {
                              pushHistory(startSnap)
                              if ((mode === 'width-e' || mode === 'width-w') && imgItem.kind === 'text' && imgItem.textData) {
                                setImages((prev) =>
                                  prev.map((x) => (x.id === imgItem.id ? { ...x, xPct: latestCxPct } : x))
                                )
                                canvasStateRef.current.images = canvasStateRef.current.images.map((x) =>
                                  x.id === imgItem.id ? { ...x, xPct: latestCxPct } : x
                                )
                                updateTextLayer(
                                  imgItem.id,
                                  { wrapWidthMm: Math.min(260, latestWrapMm), renderMode: 'wet-ink' },
                                  false,
                                  false,
                                  true
                                )
                              }
                            }
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }

                        return (
                          <>
                            <div
                              className="wet-select-box"
                              style={{
                                left: `${boxCxPct}%`,
                                top: `${imgItem.yPct}%`,
                                width: `${boxWPct}%`,
                                ...(textWidthDrag?.id === imgItem.id
                                  ? { height: `${boxHPct}%` }
                                  : { aspectRatio: `${croppedAR}` }),
                                transform: `translate(-50%, -50%) rotate(${imgItem.rotation}deg)`,
                                cursor: croppingImg ? 'move' : undefined,
                              }}
                              onClick={(e) => e.stopPropagation()}
                              onDoubleClick={(e) => {
                                e.stopPropagation()
                                editItem(imgItem)
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                const rect = frameRef.current?.getBoundingClientRect()
                                const xPct = rect ? ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100 : imgItem.xPct
                                const yPct = rect ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100 : imgItem.yPct
                                setSelectedId(imgItem.id)
                                setCtxMenu({
                                  x: Math.min(e.clientX, window.innerWidth - 220),
                                  y: Math.min(e.clientY, window.innerHeight - 280),
                                  xPct,
                                  yPct,
                                  targetId: imgItem.id,
                                })
                              }}
                              onPointerDown={(e) => {
                                startImgDrag(e, croppingImg ? 'crop-pan' : 'move')
                              }}
                            >
                              {croppingImg && <div className="canva-crop-grid" aria-hidden="true" />}
                              {(['nw', 'ne', 'sw', 'se'] as const).map((corner) => (
                                <button
                                  key={corner}
                                  type="button"
                                  className="wet-select-handle"
                                  data-corner={corner}
                                  aria-label="Resize"
                                  onPointerDown={(e) => startImgDrag(e, corner)}
                                />
                              ))}
                              {imgItem.kind === 'doodle' ? null : imgItem.kind !== 'text' ? (
                                (['n', 's', 'e', 'w'] as const).map((edge) => (
                                  <button
                                    key={edge}
                                    type="button"
                                    className="canva-edge-handle"
                                    data-edge={edge}
                                    aria-label={`Crop ${edge === 'n' ? 'top' : edge === 's' ? 'bottom' : edge === 'e' ? 'right' : 'left'}`}
                                    onPointerDown={(e) => startImgDrag(e, `crop-${edge}`)}
                                  />
                                ))
                              ) : !isSignature && imgItem.textData?.renderMode === 'font' ? null : (
                                (['w', 'e'] as const).map((edge) => (
                                  <button
                                    key={edge}
                                    type="button"
                                    className="canva-edge-handle"
                                    data-edge={edge}
                                    aria-label="Adjust text width"
                                    title="Drag to widen or wrap lines"
                                    onPointerDown={(e) => startImgDrag(e, edge === 'w' ? 'width-w' : 'width-e')}
                                  />
                                ))
                              )}
                              <div className="canva-rotate-stem" aria-hidden="true" />
                              <button
                                type="button"
                                className="canva-rotate-handle"
                                aria-label="Rotate"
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
                            <StageBar dock={barDock} label="Selected item" onDone={() => (croppingId ? setCroppingId(null) : setSelectedId(null))}>
                              {imgItem.kind === 'text' && imgItem.textData ? (
                                <>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    onClick={() => setEditingTextId(imgItem.id)}
                                  >
                                    <BarIcon icon={Pencil} />
                                    Edit
                                  </button>
                                  <ItemStyle />
                                  {isSignature ? (
                                    <button
                                      type="button"
                                      className="canva-float-btn"
                                      title="Switch style: Wet Ink, Serif, or Clean"
                                      onClick={() => {
                                        const curMode = imgItem.textData?.renderMode ?? 'wet-ink'
                                        if (curMode !== 'font') {
                                          updateTextLayer(imgItem.id, { renderMode: 'font', font: 'serif' }, true)
                                        } else if (imgItem.textData?.font === 'serif') {
                                          updateTextLayer(imgItem.id, { renderMode: 'font', font: 'sans' }, true)
                                        } else {
                                          updateTextLayer(imgItem.id, { renderMode: 'wet-ink', font: 'hand' }, true)
                                        }
                                      }}
                                    >
                                      <BarIcon icon={Type} />
                                      {(imgItem.textData.renderMode ?? 'wet-ink') !== 'font'
                                        ? 'Wet Ink'
                                        : imgItem.textData.font === 'serif'
                                          ? 'Serif'
                                          : 'Clean'}
                                    </button>
                                  ) : (
                                    // On desktop the fonts are in the top bar.
                                    phone && (
                                      <FontPicker
                                        key={imgItem.id}
                                        data={imgItem.textData}
                                        handLabel="Wet Ink"
                                        onHand={() => updateTextLayer(imgItem.id, { renderMode: 'wet-ink', font: 'hand' }, true)}
                                        onFont={(font) => updateTextLayer(imgItem.id, { renderMode: 'font', font }, true)}
                                      />
                                    )
                                  )}
                                  {phone && imgItem.textData.renderMode === 'font' && (
                                    <FontPhoneTools data={imgItem.textData} onPatch={(patch) => updateTextLayer(imgItem.id, patch, true)} />
                                  )}
                                </>
                              ) : selectedDoodleData ? (
                                <>
                                  {!phone && (
                                    <button type="button" className="canva-float-btn" onClick={() => setOpenPop('ink')}>
                                      <span
                                        className="ed-pill-dot"
                                        style={{ background: effectiveSpecialInkObj?.swatch ?? effectiveInkColor }}
                                        aria-hidden="true"
                                      />
                                      Ink
                                    </button>
                                  )}
                                  <ItemStyle />
                                  {DOODLE_TOOL && (
                                    <button type="button" className="canva-float-btn" onClick={() => redrawDoodle(imgItem)}>
                                      <BarIcon icon={RotateCw} />
                                      Redraw
                                    </button>
                                  )}
                                </>
                              ) : croppingImg ? (
                                <>
                                  {!phone && (
                                    <button
                                      type="button"
                                      className="canva-float-btn"
                                      style={{ fontWeight: 600 }}
                                      onClick={() => setCroppingId(null)}
                                    >
                                      Done
                                    </button>
                                  )}
                                  {hasImageCrop(imgItem.crop) && (
                                    <button
                                      type="button"
                                      className="canva-float-btn"
                                      onClick={() => {
                                        pushHistory()
                                        setImages((prev) =>
                                          prev.map((x) => (x.id === imgItem.id ? { ...x, crop: undefined } : x))
                                        )
                                      }}
                                    >
                                      <BarIcon icon={RotateCcw} />
                                      Reset crop
                                    </button>
                                  )}
                                </>
                              ) : (
                                <>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    onClick={() => setCroppingId(imgItem.id)}
                                  >
                                    <BarIcon icon={Crop} />
                                    Crop
                                  </button>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    onClick={() => {
                                      ensureInkFrozen()
                                      pushHistory()
                                      const c = normalizeImageCrop(imgItem.crop)
                                      setBgPhoto({
                                        src: imgItem.src,
                                        name: imgItem.name,
                                        width: Math.max(1, Math.round(imgItem.naturalWidth * (1 - c.left - c.right))),
                                        height: Math.max(1, Math.round(imgItem.naturalHeight * (1 - c.top - c.bottom))),
                                        opacity: imgItem.opacity,
                                        brightness: 1,
                                      })
                                      setBgMode('photo')
                                      setImages((prev) => prev.filter((x) => x.id !== imgItem.id))
                                      setSelectedId('bg')
                                    }}
                                  >
                                    <BarIcon icon={Wallpaper} />
                                    Make background
                                  </button>
                                </>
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
                                <BarIcon icon={imgItem.zOrder === 'front' ? SendToBack : BringToFront} />
                                {imgItem.zOrder === 'front' ? 'Send behind ink' : 'Bring in front'}
                              </button>
                              <span className="selection-sep" aria-hidden="true" />
                              {selectedDoodleData && (
                                <label className="canva-float-btn" title="Line thickness">
                                  <span className="canva-float-label">Thickness</span>
                                  <input
                                    type="range"
                                    min={DOODLE_LINE.min}
                                    max={DOODLE_LINE.max}
                                    step={0.1}
                                    value={selectedDoodleData.lineWidth}
                                    aria-label="Line thickness"
                                    className="float-range"
                                    style={
                                      {
                                        '--fill': `${((selectedDoodleData.lineWidth - DOODLE_LINE.min) / (DOODLE_LINE.max - DOODLE_LINE.min)) * 100}%`,
                                      } as React.CSSProperties
                                    }
                                    onChange={(e) => updateDoodle(imgItem, { lineWidth: Number(e.target.value) })}
                                  />
                                  <span className="canva-float-value">{selectedDoodleData.lineWidth.toFixed(1)}</span>
                                </label>
                              )}
                              {phone && imgItem.textData?.renderMode === 'font' && (
                                <FontSizeBar widthPct={imgItem.widthPct} naturalWidth={imgItem.naturalWidth} onWidth={(w) => sizeFontBox(imgItem.id, w)} />
                              )}
                              <label className="canva-float-btn" title="Opacity">
                                <span className="canva-float-label">Opacity</span>
                                <input
                                  type="range"
                                  min={0.15}
                                  max={1}
                                  step={0.05}
                                  value={imgItem.opacity}
                                  aria-label="Opacity"
                                  className="float-range"
                                  style={{ '--fill': `${((imgItem.opacity - 0.15) / 0.85) * 100}%` } as React.CSSProperties}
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
                                <span className="canva-float-value">{Math.round(imgItem.opacity * 100)}%</span>
                              </label>
                              <span className="selection-sep" aria-hidden="true" />
                              <ItemQuick>
                                <button
                                  type="button"
                                  className="canva-float-btn"
                                  onClick={() => handleDuplicateSelected()}
                                >
                                  <BarIcon icon={Copy} />
                                  Duplicate
                                </button>
                                <button
                                  type="button"
                                  className="canva-float-btn is-danger"
                                  title="Delete"
                                  aria-label={`Delete ${imgItem.kind ?? 'image'}`}
                                  onClick={() => deleteOverlayById(imgItem.id)}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </ItemQuick>
                            </StageBar>
                          </>
                        )
                      })()}

                    {selectedId === 'bg' && bgMode === 'photo' && bgPhoto && (() => {
                      const bgOp = bgPhoto.opacity ?? 1
                      const bgBright = bgPhoto.brightness ?? 1
                      return (
                        <>
                        <div className="wet-select-box is-bg" aria-hidden="true" />
                        <StageBar dock={barDock} label="Background" onDone={() => setSelectedId(null)}>
                          <label className="canva-float-btn" title="Background opacity">
                            <span className="canva-float-label">Opacity</span>
                            <input
                              type="range"
                              min={0.1}
                              max={1}
                              step={0.05}
                              value={bgOp}
                              aria-label="Background opacity"
                              className="float-range"
                              style={{ '--fill': `${((bgOp - 0.1) / 0.9) * 100}%` } as React.CSSProperties}
                              onPointerDown={() => {
                                sliderSnapRef.current = captureCanvasSnapshot()
                              }}
                              onChange={(e) => {
                                if (sliderSnapRef.current) {
                                  pushHistory(sliderSnapRef.current)
                                  sliderSnapRef.current = null
                                }
                                const nextOp = Number(e.target.value)
                                setBgPhoto((cur) => (cur ? { ...cur, opacity: nextOp } : cur))
                              }}
                            />
                            <span className="canva-float-value">{Math.round(bgOp * 100)}%</span>
                          </label>
                          <label className="canva-float-btn" title="Background brightness">
                            <span className="canva-float-label">Brightness</span>
                            <input
                              type="range"
                              min={0.4}
                              max={1.3}
                              step={0.05}
                              value={bgBright}
                              aria-label="Background brightness"
                              className="float-range"
                              style={{ '--fill': `${((bgBright - 0.4) / 0.9) * 100}%` } as React.CSSProperties}
                              onPointerDown={() => {
                                sliderSnapRef.current = captureCanvasSnapshot()
                              }}
                              onChange={(e) => {
                                if (sliderSnapRef.current) {
                                  pushHistory(sliderSnapRef.current)
                                  sliderSnapRef.current = null
                                }
                                const nextBr = Number(e.target.value)
                                setBgPhoto((cur) => (cur ? { ...cur, brightness: nextBr } : cur))
                              }}
                            />
                            <span className="canva-float-value">{Math.round(bgBright * 100)}%</span>
                          </label>
                          {!isSolidBg && (
                            <label className="canva-float-btn" title="Background blur">
                              <span className="canva-float-label">Blur</span>
                              <input
                                type="range"
                                min={0}
                                max={1}
                                step={0.05}
                                value={bgPhoto.blur ?? 0}
                                aria-label="Background blur"
                                className="float-range"
                                style={{ '--fill': `${(bgPhoto.blur ?? 0) * 100}%` } as React.CSSProperties}
                                onPointerDown={() => {
                                  sliderSnapRef.current = captureCanvasSnapshot()
                                }}
                                onChange={(e) => {
                                  if (sliderSnapRef.current) {
                                    pushHistory(sliderSnapRef.current)
                                    sliderSnapRef.current = null
                                  }
                                  const nextBlur = Number(e.target.value)
                                  setBgPhoto((cur) => (cur ? { ...cur, blur: nextBlur } : cur))
                                }}
                              />
                              <span className="canva-float-value">{Math.round((bgPhoto.blur ?? 0) * 100)}%</span>
                            </label>
                          )}
                          {!isSolidBg && (
                            <button
                              type="button"
                              className="canva-float-btn"
                              onClick={handleDetachBgPhoto}
                            >
                              <BarIcon icon={ImageDown} />
                              Detach to image
                            </button>
                          )}
                          <button
                            type="button"
                            className="canva-float-btn"
                            onClick={() => bgFileRef.current?.click()}
                          >
                            <BarIcon icon={ImagePlus} />
                            Replace
                          </button>
                          <ItemQuick>
                            <button
                              type="button"
                              className="canva-float-btn is-danger"
                              title="Remove background"
                              aria-label="Remove background"
                              onClick={deleteBgPhoto}
                            >
                              <Trash2 size={13} />
                            </button>
                          </ItemQuick>
                        </StageBar>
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
                      ? isSolidBg
                        ? 'Color'
                        : 'Photo'
                      : bgMode === 'transparent'
                        ? 'Transparent'
                        : isSignature
                          ? 'Paper'
                          : paperPreset
                  }
                  backgroundEditable={bgMode === 'photo' && Boolean(bgPhoto)}
                  backgroundSelected={selectedId === 'bg'}
                  onSelectBackground={() => {
                    if (freehandOn) {
                      setFreehandOn(false)
                      controllerRef.current?.setFreehand(false)
                    }
                    setSelectedId('bg')
                  }}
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
                  onReorder={(fromId, toIndex) => {
                    if (fromId === 'ink' || hasInk) ensureInkFrozen()
                    pushHistory()
                    setImages((prev) => reorderImageInkLayers(prev, hasInk, fromId, toIndex))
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
                    if (id === 'ink') {
                      deleteMainInk()
                      return
                    }
                    deleteOverlayById(id)
                  }}
                  onAddImage={() => overlayFileRef.current?.click()}
                />

                <SheetZoom zoom={zoom} onChange={setZoom} stopPropagation />

                <PagePill index={activePageIdx} count={pages.length} onOpen={() => setOpenPop((p) => (p === 'pages' ? null : 'pages'))} onAdd={handleAddPage} />

                {ctxMenu && (() => {
                  const targetItem =
                    ctxMenu.targetId && ctxMenu.targetId !== 'ink'
                      ? images.find((im) => im.id === ctxMenu.targetId) ?? null
                      : null
                  const hasTarget = ctxMenu.targetId === 'ink' || Boolean(targetItem)
                  return (
                    <div
                      className="sheet-ctx-menu"
                      style={{ left: ctxMenu.x, top: ctxMenu.y }}
                      onMouseDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                      role="menu"
                    >
                      {hasTarget ? (
                        <>
                          {(ctxMenu.targetId === 'ink' || targetItem?.kind === 'text') ? (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                setCtxMenu(null)
                                if (ctxMenu.targetId === 'ink') {
                                  editMainText()
                                } else if (targetItem) {
                                  setSelectedId(targetItem.id)
                                  setEditingTextId(targetItem.id)
                                }
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                          ) : targetItem && (DOODLE_TOOL || !targetItem.doodleData) ? (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                setCtxMenu(null)
                                setSelectedId(targetItem.id)
                                if (targetItem.doodleData) redrawDoodle(targetItem)
                                else setCroppingId(targetItem.id)
                              }}
                            >
                              {targetItem.doodleData ? <RotateCw size={14} aria-hidden="true" /> : <Crop size={14} aria-hidden="true" />}
                              <span>{targetItem.doodleData ? 'Redraw' : 'Crop image'}</span>
                            </button>
                          ) : null}
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            onClick={() => {
                              const id = ctxMenu.targetId
                              setCtxMenu(null)
                              if (id) setSelectedId(id)
                              requestAnimationFrame(() => handleDuplicateSelected())
                            }}
                          >
                            <Copy size={14} aria-hidden="true" />
                            <span>Duplicate</span>
                          </button>
                          {(ctxMenu.targetId === 'ink' ||
                            (targetItem?.kind === 'text' && (targetItem.textData?.renderMode ?? 'wet-ink') !== 'font')) && (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                const id = ctxMenu.targetId
                                setCtxMenu(null)
                                if (id === 'ink') {
                                  refreshInkInPlace(() => {
                                    controllerRef.current?.replay()
                                  })
                                } else if (targetItem) {
                                  updateTextLayer(
                                    targetItem.id,
                                    { seed: Math.floor(Math.random() * 10000) },
                                    true
                                  )
                                }
                              }}
                            >
                              <RotateCw size={14} aria-hidden="true" />
                              <span>Rewrite</span>
                            </button>
                          )}
                          <div className="sheet-ctx-sep" role="separator" />
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            onClick={() => {
                              const id = ctxMenu.targetId
                              setCtxMenu(null)
                              if (!id) return
                              if (id === 'ink') ensureInkFrozen()
                              pushHistory()
                              setImages((prev) => moveImageInkLayer(prev, id, 'up'))
                            }}
                          >
                            <ArrowUpToLine size={14} aria-hidden="true" />
                            <span>Bring to front</span>
                          </button>
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            onClick={() => {
                              const id = ctxMenu.targetId
                              setCtxMenu(null)
                              if (!id) return
                              if (id === 'ink') ensureInkFrozen()
                              pushHistory()
                              setImages((prev) => moveImageInkLayer(prev, id, 'down'))
                            }}
                          >
                            <ArrowDownToLine size={14} aria-hidden="true" />
                            <span>Send to back</span>
                          </button>
                          {(ctxMenu.targetId === 'ink' || targetItem) && (
                            <>
                              <div className="sheet-ctx-sep" role="separator" />
                              <button
                                type="button"
                                className="sheet-ctx-item is-danger"
                                role="menuitem"
                                onClick={() => {
                                  const id = ctxMenu.targetId
                                  setCtxMenu(null)
                                  if (id === 'ink') deleteMainInk()
                                  else if (id) deleteOverlayById(id)
                                }}
                              >
                                <Trash2 size={14} aria-hidden="true" />
                                <span>Delete</span>
                                <span className="sheet-ctx-kbd">Del</span>
                              </button>
                            </>
                          )}
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            onClick={() => {
                              const spot = { xPct: ctxMenu.xPct, yPct: ctxMenu.yPct }
                              setCtxMenu(null)
                              handleAddTextLayer(spot)
                            }}
                          >
                            <Type size={14} aria-hidden="true" />
                            <span>Add text here</span>
                          </button>
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            onClick={() => {
                              pendingImgSpotRef.current = { xPct: ctxMenu.xPct, yPct: ctxMenu.yPct }
                              setCtxMenu(null)
                              overlayFileRef.current?.click()
                            }}
                          >
                            <ImagePlus size={14} aria-hidden="true" />
                            <span>Add image here</span>
                          </button>
                          {bgMode === 'photo' && bgPhoto && (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                setCtxMenu(null)
                                if (freehandOn) {
                                  setFreehandOn(false)
                                  controllerRef.current?.setFreehand(false)
                                }
                                setSelectedId('bg')
                              }}
                            >
                              <SlidersHorizontal size={14} aria-hidden="true" />
                              <span>Edit background</span>
                            </button>
                          )}
                          {freehandCount > 0 && (
                            <button
                              type="button"
                              className="sheet-ctx-item is-danger"
                              role="menuitem"
                              onClick={() => {
                                setCtxMenu(null)
                                pushHistory()
                                controllerRef.current?.clearFreehandStrokes()
                              }}
                            >
                              <Trash2 size={14} aria-hidden="true" />
                              <span>Clear drawing</span>
                            </button>
                          )}
                          <div className="sheet-ctx-sep" role="separator" />
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            disabled={zoom >= 2 - 0.01}
                            onClick={() => {
                              setZoom(clampZoom(zoom + 0.15))
                              setCtxMenu(null)
                            }}
                          >
                            <ZoomIn size={14} aria-hidden="true" />
                            <span>Zoom in</span>
                          </button>
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            disabled={zoom <= 0.6 + 0.01}
                            onClick={() => {
                              setZoom(clampZoom(zoom - 0.15))
                              setCtxMenu(null)
                            }}
                          >
                            <ZoomOut size={14} aria-hidden="true" />
                            <span>Zoom out</span>
                          </button>
                          <button
                            type="button"
                            className="sheet-ctx-item"
                            role="menuitem"
                            disabled={Math.abs(zoom - 1) < 0.01}
                            onClick={() => {
                              setZoom(1)
                              setCtxMenu(null)
                            }}
                          >
                            <Maximize2 size={14} aria-hidden="true" />
                            <span>Reset zoom (100%)</span>
                          </button>
                        </>
                      )}
                    </div>
                  )
                })()}
              </div>

              <SheetPanel open={openPop === 'pages'} label="Pages" onClose={() => closePop('pages')}>
              <StudioPageRail
                pages={pages.map((p, k) => ({
                  id: p.id,
                  paperColor: activePaperColor,
                  thumbUrl: p.thumbUrl,
                  hasText: k === activePageIdx ? hasInk : Boolean(p.text.trim() || p.freehandStrokes.length > 0),
                  overlayCount: k === activePageIdx ? images.length : p.images.length,
                }))}
                activeIndex={activePageIdx}
                onSelect={slideToPage}
                onAddPage={handleAddPage}
                onDuplicatePage={handleDuplicatePage}
                onDeletePage={handleDeletePage}
                onReadyMade={
                  isSignature
                    ? undefined
                    : () => {
                        setSelectedId(null)
                        setOpenPop('ready')
                      }
                }
              />
              </SheetPanel>
              </div>
              {phone && freehandOn && (
                <ItemTools onDone={() => setDrawing(false)}>
                  <span className="dock-bar-label">Draw on the page</span>
                  <ItemStyle />
                </ItemTools>
              )}
              {phone && (
                <SheetPanel open={openPop === 'add'} label="Add to the page" onClose={() => closePop('add')}>
                  <div className="dock-add">
                    <button
                      type="button"
                      className="ed-doodle-btn"
                      onClick={() => {
                        handleAddTextLayer()
                        setOpenPop('text')
                      }}
                    >
                      <Type aria-hidden="true" />
                      Text
                    </button>
                    <button
                      type="button"
                      className="ed-doodle-btn"
                      onClick={() => {
                        closePop('add')
                        pendingImgSpotRef.current = null
                        overlayFileRef.current?.click()
                      }}
                    >
                      <ImagePlus aria-hidden="true" />
                      Image
                    </button>
                    {DOODLE_TOOL && !isSignature && (
                      <button type="button" className="ed-doodle-btn" onClick={openDoodle}>
                        <Sparkles aria-hidden="true" />
                        Doodle
                      </button>
                    )}
                    <button
                      type="button"
                      className="ed-doodle-btn"
                      onClick={() => {
                        closePop('add')
                        setSelectedId(null)
                        setDrawing(true)
                      }}
                    >
                      <PenTool aria-hidden="true" />
                      Draw
                    </button>
                  </div>
                </SheetPanel>
              )}
              {!isSignature &&
                (phone ? (
                  <SheetPanel open={openPop === 'ready'} label="Ready-made pages" onClose={() => closePop('ready')}>
                    {readyGallery}
                  </SheetPanel>
                ) : (
                  readyGallery
                ))}
              {phone && !isSignature && (
                <SheetPanel open={openPop === 'doodle'} label="Doodle" onClose={() => closePop('doodle')}>
                  {/* Sheets stay mounted while closed, and this one must not load before it is asked for. */}
                  {doodleOpen && <div className="dock-doodle">{doodlePad}</div>}
                </SheetPanel>
              )}
            </section>
          </div>
          </Dock>
          {VideoDialog && <VideoDialog name={exportBase} getPage={getVideoPage} onClose={() => setVideoDialog(null)} />}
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
