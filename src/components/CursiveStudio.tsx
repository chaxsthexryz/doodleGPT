import { SpeedButton, speedMultiplier, DEFAULT_SPEED, type SpeedId } from './ui/SpeedButton'
import { StageBar, useStage } from './ui/StageBar'
import { TextReflowPreview, textReflow, widthDragBox, type TextWidthDrag } from './ui/TextReflow'
import { MultiSelectActions, useMultiSelect } from './ui/MultiSelect'
import { BgPhotoLayer } from './ui/BgPhotoLayer'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  AlignCenter,
  AlignLeft,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpToLine,
  Check,
  ChevronDown,
  CirclePlus,
  Copy,
  Crop,
  Dices,
  Download,
  Droplet,
  Droplets,
  FileCode2,
  FileDown,
  ImagePlus,
  Maximize2,
  PenTool,
  Pencil,
  Redo2,
  RotateCw,
  Signature,
  SlidersHorizontal,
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
import { SheetZoom } from './ui/SheetZoom'
import { StudioPageRail } from './ui/StudioPageRail'
import { BarIcon, ItemQuick, ItemStyle, Dock, SheetPanel, TopMore, TopUndo, usePhone, type DockItem } from './ui/Dock'
import { PagePill, pagePreview, usePageSwipe } from './ui/PageSwipe'
import { SidePanelToggle } from './ui/SidePanelToggle'
import { ToolButton } from './ui/ToolButton'
import { ColorPickerBar } from './ui/ColorPickerBar'
import { CroppedOverlayImage } from './ui/CroppedOverlayImage'
import {
  DEFAULT_IMAGE_CROP,
  DEFAULT_INK_TRANSFORM,
  TEXT_DRAG_MIME,
  buildImageInkLayers,
  computeCornerResizeSnap,
  computeCroppedItemDrag,
  computeEdgeSnap,
  computeMoveSnap,
  getCroppedAspect,
  hasImageCrop,
  isTextEntry,
  moveImageInkLayer,
  bgBlurRadius,
  normalizeImageCrop,
  readImageFileAsDataUrl,
  renderTextLayerDataUrl,
  reorderImageInkLayers,
  sanitizeDownloadName,
  snapAngle,
  type CanvasImageItem,
  type CanvasTextData,
  type InkTransform,
  type SnapBox,
  type SnapGuides,
  EMPTY_TEXT_SRC,
  overlaySelectItems,
  regroupCopies,
  tiltedBox,
  type CanvasTextFont,
} from '../utils/canvasOverlays'
import { breakLikeInk, mainFromBox } from '../utils/mainTextBox'
import { FONT_LETTER, keepLetters, textFont } from '../utils/textFonts'
import { LayersPopover } from './ui/LayersPopover'
import { INK_PRESETS, previewInk } from '../data/templates'
import { WRITER_PREVIEWS, type WriterPreview } from '../data/writerPreviews'
import { penEngine } from '../engine/engineClient'
import type { PenType, WordItem } from '../types/letter'
import { PEN_FILTER_IDS, penGroupAttrs, penLook, slicePenStrokes } from '../utils/penTypes'
import { LINE_HEIGHT_UNITS, layoutHandwritingBlock, leadingIndentSpaces, type LayoutResult, type StrokePolyline } from '../utils/strokeLayout'
import { trackFeature, useToolChoices } from '../utils/analytics'
import { clearDraft, loadDraft, useAutosave } from '../utils/autosave'
import { toPenText } from '../utils/penText'
import { PEN_OPTIONS, inkName } from './EditorPanels'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'
import { awaitsFont, FontList, FontPicker, useFontRedraw, useKeptLetters } from './ui/FontPicker'
import { FontAlignSlot, FontPhoneTools, FontSizeBar, FontSizeSlider, fontSizeOf, FontStyleSlots } from './ui/FontTools'

interface CursiveHandOption {
  id: string
  name: string
  desc: string
}

const CURSIVE_HANDS: CursiveHandOption[] = [
  { id: 'sam', name: 'Sam', desc: 'Flowing Cursive' },
  { id: '1xbo4', name: 'Clara', desc: 'Classic Letter' },
  { id: 's864n', name: 'Sweep', desc: 'Expressive Script' },
  { id: 'gvrbu', name: 'Journal', desc: 'Warm Semi-Cursive' },
  { id: '54psw', name: 'Pocket', desc: 'Compact Script' },
]

const CURSIVE_PEN_OPTIONS = PEN_OPTIONS.filter((p) => p.value !== 'crayon')

const DEFAULT_CURSIVE_TEXT = 'Always yours,\nMeet me where the river bends.'

type BgMode = 'cream' | 'white' | 'checker' | 'parchment' | 'ruled' | 'photo'
type PopId = 'size' | 'neat' | 'hand' | 'pen' | 'ink' | 'paper' | 'download' | 'text' | 'add' | 'pages'

const CURSIVE_BACKGROUNDS: Array<{ id: Exclude<BgMode, 'photo'>; label: string; hex: string }> = [
  { id: 'cream', label: 'Cream Cotton', hex: '#FBF7EE' },
  { id: 'white', label: 'Clean White', hex: '#FFFFFF' },
  { id: 'checker', label: 'Transparent', hex: '#F3F4F6' },
  { id: 'parchment', label: 'Warm Parchment', hex: '#F3EBD8' },
  { id: 'ruled', label: 'Soft Ruled', hex: '#FDFDF9' },
]

const SVG_W = 680
const PAD_X = 48
const PAD_Y = 48
const INNER_W = SVG_W - PAD_X * 2
const MIN_STAGE_H = 340

// Letter size: null on a page means "fit the paper", so a name fills the sheet and long text stays readable.
const BASE_SIZE = 72
const MIN_SIZE = 32
const MAX_SIZE = 320
const FIT_WIDTH = SVG_W * 0.65
const TEXT_BOX_SIZE = 96
/** Height of a text box's small letters, in its picture's units. */
const boxLetter = (d: CanvasTextData) => (d.renderMode === 'font' ? FONT_LETTER : (d.fontSize ?? TEXT_BOX_SIZE) * 0.13)

const DRAFT_KEY = 'cursive'
const DRAFT_VERSION = 1
const MAIN_JOB = 'cursive-studio-main'

interface BgPhoto {
  src: string
  name: string
  width: number
  height: number
  opacity?: number
  brightness?: number
  blur?: number
}

/** Everything one page holds. Undo steps, the page list and the saved draft all store this. */
interface PageContent {
  text: string
  writer: string
  seed: number
  temperature: number
  fontSize: number | null
  wrapWidthPx?: number | null
  strokeWidth: number
  penType: PenType
  inkColor: string
  align: 'left' | 'center'
  /** The written words. Empty while the pen is still working: the same text, hand and seed always write the same ink. */
  items: WordItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  bgMode: BgMode
  bgPhoto: BgPhoto | null
  images: CanvasImageItem[]
}

interface CursiveCanvasSnapshot extends PageContent {
  selectedId: 'ink' | string | null
}

interface CursiveStudioPage extends PageContent {
  id: string
  thumbUrl: string | null
}

const newSeed = () => Math.floor(Math.random() * 10000)
const newId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`

const firstPage = (): PageContent => ({
  text: DEFAULT_CURSIVE_TEXT,
  writer: 'sam',
  seed: newSeed(),
  temperature: 0.2,
  fontSize: null,
  wrapWidthPx: null,
  strokeWidth: 1.7,
  penType: 'fountain',
  inkColor: INK_PRESETS[0].color,
  align: 'center',
  items: [],
  inkTransform: DEFAULT_INK_TRANSFORM,
  inkHidden: false,
  bgMode: 'cream',
  bgPhoto: null,
  images: [],
})

/** Loaded by the "Use this style" links further down the page (`#preset-invite` and so on). */
const PRESETS: Record<string, Partial<PageContent> & { text: string }> = {
  invite: { text: 'Save the Date\nJune 14, Napa Valley', writer: 'sam', inkColor: '#22358C', penType: 'fountain', bgMode: 'cream' },
  quote: { text: 'Always yours,\nWith warmth and joy.', writer: '1xbo4', inkColor: '#1D1D20', penType: 'fountain', bgMode: 'parchment' },
  tattoo: { text: 'Breathe deeply', writer: 's864n', inkColor: '#1D1D20', penType: 'fountain', bgMode: 'checker' },
  cricut: { text: 'With all my love', writer: '1xbo4', inkColor: '#2B5FD9', penType: 'gel', bgMode: 'white' },
}
const presetFromHash = () => PRESETS[location.hash.replace('#preset-', '')]
/** Ours, not theirs: safe to replace without asking. */
const isSampleText = (text: string) =>
  !text.trim() || text === DEFAULT_CURSIVE_TEXT || Object.values(PRESETS).some((p) => p.text === text)

/** A draft is only trusted when every field still has the shape the editor expects. */
function readDraft(raw: unknown): { pages: PageContent[]; active: number; title: string } | null {
  try {
    const d = raw as { pages: PageContent[]; active: number; title: string }
    const blank = firstPage()
    const isNum = Number.isFinite
    const ok =
      typeof d.title === 'string' &&
      Number.isInteger(d.active) &&
      d.active in d.pages &&
      d.pages.every(
        (p) =>
          (Object.keys(blank) as Array<keyof PageContent>).every(
            (k) =>
              (p[k] === null && blank[k] === null) ||
              k === 'fontSize' ||
              k === 'wrapWidthPx' ||
              k === 'bgPhoto' ||
              typeof p[k] === typeof blank[k]
          ) &&
          (p.fontSize === null || isNum(p.fontSize)) &&
          (p.wrapWidthPx === undefined || p.wrapWidthPx === null || isNum(p.wrapWidthPx)) &&
          (p.bgMode === 'photo'
            ? typeof p.bgPhoto?.src === 'string' &&
              (p.bgPhoto.opacity === undefined || isNum(p.bgPhoto.opacity)) &&
              (p.bgPhoto.brightness === undefined || isNum(p.bgPhoto.brightness)) &&
              (p.bgPhoto.blur === undefined || isNum(p.bgPhoto.blur))
            : CURSIVE_BACKGROUNDS.some((b) => b.id === p.bgMode)) &&
          CURSIVE_HANDS.some((h) => h.id === p.writer) &&
          CURSIVE_PEN_OPTIONS.some((o) => o.value === p.penType) &&
          (Object.keys(DEFAULT_INK_TRANSFORM) as Array<keyof typeof DEFAULT_INK_TRANSFORM>).every((k) => isNum(p.inkTransform[k])) &&
          p.items.every((it) => it.kind === 'newline' || (it.kind === 'word' && it.points instanceof Float32Array)) &&
          p.images.every(
            (im) =>
              typeof im.id === 'string' &&
              typeof im.src === 'string' &&
              [im.xPct, im.yPct, im.widthPct, im.rotation, im.opacity, im.naturalWidth, im.naturalHeight].every(isNum) &&
              (im.kind !== 'text' || typeof im.textData?.text === 'string')
          )
      )
    // Nothing of the visitor's own in it: start normally, without a notice.
    const worthIt = ok && (d.pages.length > 1 || d.pages.some((p) => !isSampleText(p.text) || p.images.length || p.bgPhoto))
    return worthIt ? d : null
  } catch {
    return null
  }
}

/** One finished piece of writing (style cards, PDF pages), separate from the ink on the page. */
function writeOnce(blockId: string, text: string, writer: string, temperature: number, seed: number): Promise<WordItem[]> {
  return new Promise((resolve, reject) => {
    const items: WordItem[] = []
    penEngine.enqueueWrite({
      blockId,
      text,
      writer,
      temperature,
      seed,
      onItem: (item) => items.push(item),
      onDone: () => resolve(items),
      onError: (msg) => reject(new Error(msg)),
    })
  })
}

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: filename.split('.').pop() }))
}

function escapeXml(val: string): string {
  return val.replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
}

function strokeBounds(strokes: StrokePolyline[], pad: number, minW = 40, minH = 32) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of strokes) {
    for (const [x, y] of s) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (!Number.isFinite(minX)) return { x: 0, y: 0, w: SVG_W, h: MIN_STAGE_H }
  const x = minX - pad
  const y = minY - pad
  const w = Math.max(minW, maxX - minX + pad * 2)
  const h = Math.max(minH, maxY - minY + pad * 2)
  return { x, y, w, h }
}

/** Leftmost and rightmost ink of every written line. */
function lineExtents(layout: LayoutResult): Array<[number, number]> {
  const out: Array<[number, number]> = []
  layout.strokes.forEach((poly, i) => {
    const e = (out[layout.lines?.[i] ?? 0] ??= [Infinity, -Infinity])
    for (const [x] of poly) {
      if (x < e[0]) e[0] = x
      if (x > e[1]) e[1] = x
    }
  })
  return out
}

/** Two text boxes with the same key hold exactly the same written words. */
const floatWordsKey = (d: CanvasTextData) => JSON.stringify([d.text, d.hand ?? 'sam', d.temperature ?? 0.2, d.seed ?? 1001])

/** Narrowest a box can get: its longest word. */
const longestWordPx = (items: WordItem[], fontSize: number) =>
  Math.max(0, ...lineExtents(layoutHandwritingBlock(items, 1, fontSize)).filter(Boolean).map(([, hi]) => hi))

/** Few and short lines are sized to the paper; anything longer keeps the base size and wraps. */
const isShortText = (text: string) => {
  const lines = text.split('\n')
  return lines.length <= 5 && lines.every((l) => l.length <= 60)
}

function fitFontSize(text: string, items: WordItem[]): number {
  if (!isShortText(text)) return BASE_SIZE
  const natural = layoutHandwritingBlock(items, 1e6, 100, text.split('\n').map(leadingIndentSpaces))
  if (!natural.strokes.length) return BASE_SIZE
  const widest = Math.max(...lineExtents(natural).map(([lo, hi]) => hi - lo)) / 100
  const byHeight = ((MIN_STAGE_H - PAD_Y * 2) / natural.height) * 100
  return Math.round(Math.max(BASE_SIZE, Math.min(MAX_SIZE, byHeight, FIT_WIDTH / Math.max(0.1, widest))))
}

/** Bigger letters get a wider nib, so fitted writing looks closer up and not thinner. */
const nibAt = (strokeWidth: number, fontSize: number) => strokeWidth * Math.max(1, fontSize / BASE_SIZE)

function renderPaperBackdropXml(bg: BgMode, w: number, h: number, ruleYs: number[]): string {
  if (bg === 'cream') {
    return `<rect width="${w}" height="${h}" fill="#FBF7EE" /><rect x="14" y="14" width="${w - 28}" height="${h - 28}" fill="none" stroke="#9A6B2F" stroke-opacity="0.22" stroke-width="1" />`
  }
  if (bg === 'parchment') {
    return `<rect width="${w}" height="${h}" fill="#F3EBD8" /><rect x="16" y="16" width="${w - 32}" height="${h - 32}" fill="none" stroke="#7C582B" stroke-opacity="0.28" stroke-width="1" />`
  }
  if (bg === 'ruled') {
    const lines = ruleYs
      .map((ry) => `<line x1="28" y1="${ry.toFixed(1)}" x2="${w - 28}" y2="${ry.toFixed(1)}" stroke="#D6E2EE" stroke-width="1" />`)
      .join('')
    return `<rect width="${w}" height="${h}" fill="#FDFDF9" />${lines}`
  }
  if (bg === 'checker' || bg === 'photo') return ''
  return `<rect width="${w}" height="${h}" fill="#FFFFFF" />`
}

function buildCursiveSvg(
  strokes: StrokePolyline[],
  svgWidth: number,
  svgHeight: number,
  inkColor: string,
  penType: PenType,
  strokeWidth: number,
  options: {
    singleLine?: boolean
    paperBg?: BgMode
    bgPhotoSrc?: string | null
    bgPhotoOpacity?: number
    bgPhotoBrightness?: number
    bgPhotoBlur?: number
    ruleYs?: number[]
    crop?: boolean
    tightCrop?: boolean
    inkTransform?: InkTransform
    images?: CanvasImageItem[]
    hideInk?: boolean
  } = {}
): { svg: string; width: number; height: number } {
  const effectivePen: PenType = options.singleLine ? 'gel' : penType
  const look = penLook(effectivePen, strokeWidth, inkColor)
  const attrs = penGroupAttrs(look)
  const paths = slicePenStrokes(strokes, Infinity, effectivePen, look.width).paths
  const pad = options.tightCrop ? 5 : Math.max(24, Math.ceil(look.width * 3 + 22))
  const rawBox = strokeBounds(strokes, pad, options.tightCrop ? 14 : 40, options.tightCrop ? 14 : 32)
  const t = options.inkTransform ?? DEFAULT_INK_TRANSFORM
  const pivotX = rawBox.x + rawBox.w / 2
  const pivotY = rawBox.y + rawBox.h / 2
  const dxSvg = (t.dxPct / 100) * svgWidth
  const dySvg = (t.dyPct / 100) * svgHeight
  const hasTransform =
    Math.abs(dxSvg) > 0.01 || Math.abs(dySvg) > 0.01 || Math.abs(t.scale - 1) > 0.001 || Math.abs(t.rotation) > 0.01
  const groupTransform = hasTransform
    ? ` transform="translate(${(pivotX + dxSvg).toFixed(2)} ${(pivotY + dySvg).toFixed(2)}) rotate(${t.rotation.toFixed(2)}) scale(${t.scale.toFixed(4)}) translate(${(-pivotX).toFixed(2)} ${(-pivotY).toFixed(2)})"`
    : ''

  const overlays = (options.images ?? []).filter((i) => !i.hidden)
  let box = { x: 0, y: 0, w: svgWidth, h: svgHeight }
  if (options.crop) {
    // Tightest box around everything visible: the ink and any text boxes or images.
    const around = (cx: number, cy: number, w: number, h: number, deg: number) => {
      const rad = (deg * Math.PI) / 180
      const hw = (Math.abs(w * Math.cos(rad)) + Math.abs(h * Math.sin(rad))) / 2
      const hh = (Math.abs(w * Math.sin(rad)) + Math.abs(h * Math.cos(rad))) / 2
      return [cx - hw, cy - hh, cx + hw, cy + hh]
    }
    const boxes = overlays.map((im) => {
      const w = (im.widthPct / 100) * svgWidth
      const aspect = getCroppedAspect(im.naturalWidth, im.naturalHeight, im.kind === 'text' ? undefined : im.crop)
      return around((im.xPct / 100) * svgWidth, (im.yPct / 100) * svgHeight, w, w / aspect, im.rotation)
    })
    if (!options.hideInk) boxes.push(around(pivotX + dxSvg, pivotY + dySvg, rawBox.w * t.scale, rawBox.h * t.scale, t.rotation))
    if (boxes.length) {
      let [x0, y0, x1, y1] = [0, 1, 2, 3].map((k) => (k < 2 ? Math.min : Math.max)(...boxes.map((b) => b[k])))
      if (overlays.length) {
        // An image hanging off the paper is cut at its edge, as on screen.
        ;[x0, y0, x1, y1] = [Math.max(0, x0), Math.max(0, y0), Math.min(svgWidth, x1), Math.min(svgHeight, y1)]
      }
      box = { x: x0, y: y0, w: Math.max(1, x1 - x0), h: Math.max(1, y1 - y0) }
    }
  }

  const clipDefs: string[] = []
  const bgOp = options.bgPhotoOpacity ?? 1
  const bgBright = options.bgPhotoBrightness ?? 1
  const bgBlurR = bgBlurRadius(options.bgPhotoBlur, svgWidth)
  const bgPad = 2 * bgBlurR
  const hasBgFilter = Math.abs(bgBright - 1) > 0.005 || bgBlurR > 0
  const bgFilterDef =
    !options.crop && options.paperBg === 'photo' && options.bgPhotoSrc && hasBgFilter
      ? `<filter id="cursive-bg-bright" color-interpolation-filters="sRGB"><feComponentTransfer><feFuncR type="linear" slope="${bgBright.toFixed(2)}" /><feFuncG type="linear" slope="${bgBright.toFixed(2)}" /><feFuncB type="linear" slope="${bgBright.toFixed(2)}" /></feComponentTransfer>${bgBlurR > 0 ? `<feGaussianBlur stdDeviation="${bgBlurR.toFixed(2)}" />` : ''}</filter>`
      : ''
  const bgPhotoXml =
    !options.crop && options.paperBg === 'photo' && options.bgPhotoSrc
      ? `<rect x="0" y="0" width="${svgWidth}" height="${svgHeight}" fill="#ffffff" />\n  <svg x="0" y="0" width="${svgWidth}" height="${svgHeight}"><image href="${escapeXml(options.bgPhotoSrc)}" x="${(-bgPad).toFixed(2)}" y="${(-bgPad).toFixed(2)}" width="${(svgWidth + 2 * bgPad).toFixed(2)}" height="${(svgHeight + 2 * bgPad).toFixed(2)}"${bgOp < 0.999 ? ` opacity="${bgOp.toFixed(2)}"` : ''}${hasBgFilter ? ' filter="url(#cursive-bg-bright)"' : ''} preserveAspectRatio="xMidYMid slice" /></svg>`
      : ''
  const bgXml = bgPhotoXml || (options.paperBg ? renderPaperBackdropXml(options.paperBg, box.w, box.h, options.ruleYs ?? []) : '')
  const renderOverlayXml = (im: CanvasImageItem) => {
    const c = im.kind === 'text' ? DEFAULT_IMAGE_CROP : normalizeImageCrop(im.crop)
    const visW = Math.max(0.15, 1 - c.left - c.right)
    const visH = Math.max(0.15, 1 - c.top - c.bottom)
    const wPx = (im.widthPct / 100) * svgWidth
    const hPx = wPx * ((im.naturalHeight * visH) / Math.max(1, im.naturalWidth * visW))
    const cx = (im.xPct / 100) * svgWidth
    const cy = (im.yPct / 100) * svgHeight
    if (!hasImageCrop(c)) {
      return `  <image href="${escapeXml(im.src)}" x="${(-wPx / 2).toFixed(2)}" y="${(-hPx / 2).toFixed(2)}" width="${wPx.toFixed(2)}" height="${hPx.toFixed(2)}" opacity="${im.opacity.toFixed(2)}" transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${im.rotation.toFixed(2)})" />`
    }
    const fullW = wPx / visW
    const fullH = hPx / visH
    const imgX = -wPx / 2 - c.left * fullW
    const imgY = -hPx / 2 - c.top * fullH
    const clipId = `c-clip-${im.id.replace(/[^a-zA-Z0-9_-]/g, '')}`
    clipDefs.push(
      `<clipPath id="${clipId}"><rect x="${(-wPx / 2).toFixed(2)}" y="${(-hPx / 2).toFixed(2)}" width="${wPx.toFixed(2)}" height="${hPx.toFixed(2)}" /></clipPath>`
    )
    return `  <g transform="translate(${cx.toFixed(2)} ${cy.toFixed(2)}) rotate(${im.rotation.toFixed(2)})" opacity="${im.opacity.toFixed(2)}" clip-path="url(#${clipId})"><image href="${escapeXml(im.src)}" x="${imgX.toFixed(2)}" y="${imgY.toFixed(2)}" width="${fullW.toFixed(2)}" height="${fullH.toFixed(2)}" preserveAspectRatio="none" /></g>`
  }
  const behindXml = overlays.filter((i) => i.zOrder === 'behind').map(renderOverlayXml).join('\n')
  const frontXml = overlays.filter((i) => i.zOrder === 'front').map(renderOverlayXml).join('\n')
  const pencilDef =
    effectivePen === 'pencil'
      ? `<filter id="${PEN_FILTER_IDS.pencil}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="7" result="grain" /><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -0.3" result="tooth" /><feComposite in="SourceGraphic" in2="tooth" operator="in" /></filter>`
      : ''
  const defsContent = `${bgFilterDef}${pencilDef}${clipDefs.join('')}`
  const defs = defsContent ? `<defs>${defsContent}</defs>` : ''

  const fillAttr = attrs.fill === 'none' ? 'none' : escapeXml(attrs.fill)
  const strokeAttr = attrs.stroke === 'none' ? 'none' : escapeXml(attrs.stroke)
  const swAttr = attrs.stroke === 'none' ? '' : ` stroke-width="${attrs.strokeWidth.toFixed(2)}" stroke-linecap="round" stroke-linejoin="round"`
  const combinedOpacity = (attrs.opacity ?? 1) * t.opacity
  const opAttr = combinedOpacity < 0.999 ? ` opacity="${combinedOpacity.toFixed(3)}"` : ''
  const filterAttr = attrs.filter ? ` filter="url(#${PEN_FILTER_IDS.pencil})"` : ''
  const pathEls = options.hideInk ? '' : paths.map((d) => `    <path d="${d}" />`).join('\n')
  const inkGroupXml = options.hideInk
    ? ''
    : [`  <g fill="${fillAttr}" stroke="${strokeAttr}"${swAttr}${opAttr}${filterAttr}${groupTransform}>`, pathEls, '  </g>'].join('\n')

  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${box.x.toFixed(2)} ${box.y.toFixed(2)} ${box.w.toFixed(2)} ${box.h.toFixed(2)}" width="${Math.round(box.w)}" height="${Math.round(box.h)}">`,
    defs ? `  ${defs}` : '',
    bgXml ? `  ${bgXml}` : '',
    behindXml,
    inkGroupXml,
    frontXml,
    '</svg>',
  ]
    .filter(Boolean)
    .join('\n')

  return { svg, width: box.w, height: box.h }
}

async function svgToPngBlob(
  svgText: string,
  viewW: number,
  viewH: number,
  targetLongEdge = 2000,
  type = 'image/png'
): Promise<Blob> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error('PNG conversion failed'))
      im.src = url
    })
    const scale = targetLongEdge / Math.max(1, Math.max(viewW, viewH))
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round(viewW * scale))
    out.height = Math.max(1, Math.round(viewH * scale))
    const ctx = out.getContext('2d')!
    ctx.drawImage(img, 0, 0, out.width, out.height)
    return await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), type, 0.92)
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

function computeStrokeBounds(strokes: StrokePolyline[], pad = 14) {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const poly of strokes) {
    for (const [x, y] of poly) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  if (!Number.isFinite(minX)) return null
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(24, maxX - minX + pad * 2),
    h: Math.max(20, maxY - minY + pad * 2),
  }
}

async function svgToPngDataUrl(svg: string, viewW: number, viewH: number, targetLongEdge = 720, type?: string): Promise<string> {
  const blob = await svgToPngBlob(svg, viewW, viewH, targetLongEdge, type)
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error ?? new Error('PNG encode failed'))
    reader.readAsDataURL(blob)
  })
}

/** Where every stroke of a page lands on its paper. The screen, the page list and all downloads use this one layout. */
function pageGeometry(p: Pick<PageContent, 'items' | 'text' | 'fontSize' | 'wrapWidthPx' | 'align' | 'bgMode' | 'bgPhoto'>) {
  const fontSize = p.fontSize ?? fitFontSize(p.text, p.items)
  const wrapW = p.wrapWidthPx ? Math.max(120, Math.min(SVG_W - 24, p.wrapWidthPx)) : INNER_W
  const layout = layoutHandwritingBlock(p.items, wrapW, fontSize, p.text.split('\n').map(leadingIndentSpaces))
  const photoAspect = p.bgMode === 'photo' && p.bgPhoto ? p.bgPhoto.width / Math.max(1, p.bgPhoto.height) : null
  const photoH = photoAspect
    ? Math.max(240, Math.min(1100, Math.round(SVG_W / Math.max(0.45, Math.min(2.4, photoAspect)))))
    : MIN_STAGE_H
  const svgHeight = Math.max(photoH, Math.ceil(layout.height + PAD_Y * 2))
  const offsetY = Math.max(PAD_Y, (svgHeight - layout.height) / 2)
  const extents = lineExtents(layout)
  const basePadX = p.wrapWidthPx ? Math.max(12, (SVG_W - wrapW) / 2) : PAD_X
  const alignedStrokes: StrokePolyline[] = layout.strokes.map((poly, i) => {
    const [lo, hi] = extents[layout.lines?.[i] ?? 0]
    const shiftX = p.align === 'center' ? basePadX + (wrapW - (hi - lo)) / 2 - lo : basePadX
    return poly.map(([x, y]) => [x + shiftX, y + offsetY])
  })

  // Rules sit under every written line and carry on to both ends of the sheet; big letters span several.
  const lineStep = LINE_HEIGHT_UNITS * fontSize
  const step = lineStep / Math.max(1, Math.round(lineStep / 46))
  const firstRule = offsetY + 0.36 * fontSize + 5
  const ruleYs: number[] = []
  for (let y = firstRule - Math.floor((firstRule - 26) / step) * step; y <= svgHeight - 18; y += step) ruleYs.push(y)

  const wordLines = layout.wordLines ?? []
  return { svgHeight, alignedStrokes, ruleYs, fontSize, totalPoints: layout.totalPoints, wordLines, lineCount: layout.lineCount ?? 1 }
}

/** A page as SVG: on its paper, or cut out around everything visible on it. */
function pageSvg(p: PageContent, opts: { paper?: boolean; singleLine?: boolean } = {}) {
  const g = pageGeometry(p)
  return buildCursiveSvg(g.alignedStrokes, SVG_W, g.svgHeight, p.inkColor, p.penType, nibAt(p.strokeWidth, g.fontSize), {
    ...(opts.paper
      ? {
          paperBg: p.bgMode === 'checker' ? 'white' : p.bgMode,
          bgPhotoSrc: p.bgPhoto?.src,
          bgPhotoOpacity: p.bgPhoto?.opacity,
          bgPhotoBrightness: p.bgPhoto?.brightness,
          bgPhotoBlur: p.bgPhoto?.blur,
          ruleYs: g.ruleYs,
        }
      : { crop: true }),
    singleLine: opts.singleLine,
    inkTransform: p.inkTransform,
    // Text boxes and images are pictures: a plotter pen can't draw them.
    images: opts.singleLine ? [] : p.images,
    hideInk: p.inkHidden,
  })
}

/** A page still waiting for its ink gets it now, so a download never misses words. */
async function withInk(p: PageContent): Promise<PageContent> {
  if (p.items.length || !p.text.trim()) return p
  return { ...p, items: await writeOnce('cursive-export', p.text, p.writer, p.temperature, p.seed) }
}

function pageThumb(p: PageContent): string | null {
  if (!p.items.length && !p.images.some((i) => !i.hidden)) return null
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(pageSvg(p, { paper: true }).svg)}`
}

const sameItem = (a: WordItem | undefined, b: WordItem) =>
  a?.kind === b.kind &&
  (a.kind === 'newline' ||
    (b.kind === 'word' && a.points.length === b.points.length && a.points.every((v, i) => v === b.points[i])))

/** The first few words, short enough for a style card. */
function previewPhrase(text: string): string {
  const words = (text.split('\n').find((l) => l.trim()) ?? '').trim().split(/\s+/)
  let out = words[0].slice(0, 16)
  for (const w of words.slice(1)) {
    if (out.length + w.length > 15) break
    out += ` ${w}`
  }
  return out
}

function handPreview(items: WordItem[]): WriterPreview | null {
  const { strokes } = layoutHandwritingBlock(items, 1e6, 28)
  const b = computeStrokeBounds(strokes, 2)
  if (!b) return null
  // Never blown up past this height, so short words don't look bigger than long ones.
  const height = Math.max(b.h, 13)
  return {
    viewBox: `${b.x.toFixed(1)} ${(b.y - (height - b.h) / 2).toFixed(1)} ${b.w.toFixed(1)} ${height.toFixed(1)}`,
    width: b.w,
    height,
    paths: slicePenStrokes(strokes, Infinity, 'gel', 1).paths,
  }
}

/** Style cards show the visitor's own words. They wait for a pause in typing and never hold up the page's own ink. */
function useHandPreviews(phrase: string, busy: boolean): Record<string, WriterPreview> {
  const cache = useRef(new Map<string, WriterPreview>())
  const [shown, setShown] = useState<Record<string, WriterPreview>>(WRITER_PREVIEWS)
  useEffect(() => {
    if (!phrase) {
      setShown(WRITER_PREVIEWS)
      return
    }
    if (busy) return
    let live = true
    const timer = window.setTimeout(async () => {
      for (const { id } of CURSIVE_HANDS) {
        const key = `${id}|${phrase}`
        if (!cache.current.has(key)) {
          const preview = await writeOnce('cursive-style-card', phrase, id, 0.2, 1001).then(handPreview, () => null)
          if (!live) return
          if (!preview) continue
          cache.current.set(key, preview)
        }
        setShown((prev) => ({ ...prev, [id]: cache.current.get(key)! }))
      }
    }, 500)
    return () => {
      live = false
      window.clearTimeout(timer)
      penEngine.cancelBlockJobs('cursive-style-card')
    }
  }, [phrase, busy])
  return shown
}

const stripSelection = ({ selectedId: _, ...p }: CursiveCanvasSnapshot): PageContent => p

export function CursiveStudio() {
  // A link (#text= or #preset-) decides the first page; otherwise the sample, until a saved draft is found.
  const [first] = useState(() => {
    const linked = new URLSearchParams(location.hash.slice(1)).get('text')?.slice(0, 2000)
    const preset = presetFromHash()
    const page = { ...firstPage(), ...preset }
    return { page: linked?.trim() ? { ...page, text: linked } : page, isLink: Boolean(linked?.trim() || preset) }
  })
  const [text, setText] = useState(first.page.text)
  const [writer, setWriter] = useState(first.page.writer)
  const [inkColor, setInkColor] = useState(first.page.inkColor)
  const [penType, setPenType] = useState<PenType>(first.page.penType)
  const phone = usePhone()
  const [panelHidden, setPanelHidden] = useState(false)
  const [fontSize, setFontSize] = useState<number | null>(null)
  const [mainWrapWidthPx, setMainWrapWidthPx] = useState<number | null>(first.page.wrapWidthPx ?? null)
  const [temperature, setTemperature] = useState(first.page.temperature)
  const [strokeWidth, setStrokeWidth] = useState(first.page.strokeWidth)
  const [speedId, setSpeedId] = useState<SpeedId>(DEFAULT_SPEED)
  const [exportRes, setExportRes] = useState<'hd' | '4k'>('hd')
  const [align, setAlign] = useState<'left' | 'center'>('center')
  const [bgMode, setBgMode] = useState<BgMode>(first.page.bgMode)
  const [seed, setSeed] = useState(first.page.seed)
  // The words on the paper and the text they were written from: while the pen works on an edit, the old ink stays up.
  const [ink, setInk] = useState<{ items: WordItem[]; text: string }>({ items: [], text: '' })
  const [busy, setBusy] = useState(true)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(0)
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [copiedPng, setCopiedPng] = useState(false)
  const [docTitle, setDocTitle] = useState('Untitled')
  const [zoom, setZoom] = useState(1)
  const [selectedId, setSelectedId] = useState<'ink' | string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [croppingId, setCroppingId] = useState<string | null>(null)
  const [inkTransform, setInkTransform] = useState<InkTransform>(DEFAULT_INK_TRANSFORM)
  const [inkHidden, setInkHidden] = useState(false)
  const [images, setImages] = useState<CanvasImageItem[]>([])
  useFontRedraw(images, setImages)
  useKeptLetters(images, setImages, boxLetter)
  const [bgPhoto, setBgPhoto] = useState<BgPhoto | null>(null)
  const [snapGuides, setSnapGuides] = useState<SnapGuides>({ x: null, y: null })
  const [textWidthDrag, setTextWidthDrag] = useState<TextWidthDrag | null>(null)
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null)
  const [diceSpin, setDiceSpin] = useState(0)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [pages, setPages] = useState<CursiveStudioPage[]>(() => [{ ...first.page, id: 'page-1', thumbUrl: null }])
  const [activePageIdx, setActivePageIdx] = useState(0)
  const [ctxMenu, setCtxMenu] = useState<{
    x: number
    y: number
    xPct: number
    yPct: number
    targetId: 'ink' | string | null
  } | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)
  const stageScrollRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const [barDock, setBarDock] = useState<HTMLDivElement | null>(null)
  useStage(stageScrollRef, cardRef)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const overlayFileRef = useRef<HTMLInputElement>(null)
  const bgFileRef = useRef<HTMLInputElement>(null)
  const clickTimerRef = useRef<number | null>(null)
  const debounceRef = useRef<number | null>(null)
  const inkRef = useRef(ink)
  const undoStackRef = useRef<CursiveCanvasSnapshot[]>([])
  const redoStackRef = useRef<CursiveCanvasSnapshot[]>([])
  const gestureRef = useRef({ key: '', at: 0, down: false })
  const dirtyRef = useRef(false) // the visitor changed something, so there is work worth keeping
  const sampleSeenRef = useRef(false)
  const floatGenRef = useRef<Record<string, number>>({})
  const floatTimersRef = useRef<Record<string, number>>({})
  const activeFloatIdsRef = useRef<Set<string>>(new Set())
  const lastUsedTextStyleRef = useRef({
    hand: first.page.writer,
    penType: first.page.penType,
    strokeWidth: first.page.strokeWidth,
    fontSize: TEXT_BOX_SIZE,
    inkColor: first.page.inkColor,
    temperature: first.page.temperature,
  })

  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const clampZoom = (v: number) => Math.max(0.6, Math.min(2, Math.round(v * 100) / 100))

  const page: PageContent = {
    text,
    writer,
    seed,
    temperature,
    fontSize,
    wrapWidthPx: mainWrapWidthPx,
    strokeWidth,
    penType,
    inkColor,
    align,
    items: busy || errMsg ? [] : ink.items,
    inkTransform,
    inkHidden,
    bgMode,
    bgPhoto,
    images,
  }
  const canvasStateRef = useRef({ ...page, selectedId })
  canvasStateRef.current = { ...page, selectedId }

  const captureCanvasSnapshot = (): CursiveCanvasSnapshot => {
    const cur = canvasStateRef.current
    const writing = (id: string) => activeFloatIdsRef.current.has(id) || id in floatTimersRef.current
    return {
      ...cur,
      // A text box caught mid-writing is written again when this snapshot comes back.
      images: cur.images.map((im) => (im.textData && writing(im.id) ? { ...im, textData: { ...im.textData, pending: true } } : im)),
    }
  }

  const pushHistory = (snap: CursiveCanvasSnapshot = captureCanvasSnapshot()) => {
    dirtyRef.current = true
    undoStackRef.current = [...undoStackRef.current, snap].slice(-40)
    redoStackRef.current = []
    setHistoryVersion((v) => v + 1)
  }

  /** One undo step per slider drag or run of typing: only the first change with this key is recorded. */
  const pushGesture = (key: string) => {
    const g = gestureRef.current
    const now = performance.now()
    if (g.key !== key || (!g.down && now - g.at > 800)) pushHistory()
    g.key = key
    g.at = now
  }

  useEffect(() => {
    const onDown = () => {
      gestureRef.current = { key: '', at: 0, down: true }
    }
    const onUp = () => {
      gestureRef.current.down = false
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onUp, true)
    }
  }, [])

  const showInk = (items: WordItem[], forText: string) => {
    inkRef.current = { items, text: forText }
    setInk(inkRef.current)
  }

  const stopWriting = () => {
    penEngine.cancelBlockJobs(MAIN_JOB)
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    Object.values(floatTimersRef.current).forEach((t) => window.clearTimeout(t))
    floatTimersRef.current = {}
    activeFloatIdsRef.current.forEach((fid) => penEngine.cancelBlockJobs(`float-${fid}`))
    activeFloatIdsRef.current.clear()
    // Anything still on its way to a text box is now out of date.
    for (const id in floatGenRef.current) floatGenRef.current[id] += 1
  }

  /** Puts a page, an undo step or a saved draft on the canvas. Ink that was kept appears at once, dry. */
  const applyContent = (c: PageContent) => {
    stopWriting()
    gestureRef.current.key = ''
    setEditingTextId(null)
    setCroppingId(null)
    setText(c.text)
    setWriter(c.writer)
    setSeed(c.seed)
    setTemperature(c.temperature)
    setFontSize(c.fontSize)
    setMainWrapWidthPx(c.wrapWidthPx ?? null)
    setStrokeWidth(c.strokeWidth)
    setPenType(c.penType)
    setInkColor(c.inkColor)
    setAlign(c.align)
    setBgMode(c.bgMode)
    setBgPhoto(c.bgPhoto)
    setInkTransform(c.inkTransform)
    setInkHidden(c.inkHidden)
    setImages(c.images)
    for (const im of c.images) {
      if (im.textData?.pending && im.textData.renderMode !== 'font') synthesizeCursiveOverlay(im.id, im.textData)
    }
    if (c.items.length) {
      showInk(c.items, c.text)
      setRevealed(1e9)
      setBusy(false)
      setErrMsg(null)
    } else {
      runSynthesis(c.text, c.writer, c.temperature, c.seed)
    }
  }

  const restoreSnapshot = (snap: CursiveCanvasSnapshot) => {
    applyContent(snap)
    setSelectedId(snap.selectedId)
  }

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

  const floatWordsRef = useRef<Record<string, { key: string; items: WordItem[] }>>({})
  /** A text box re-wrapped to a width (never narrower than its longest word), or null until its words are written here. */
  const reflowFloatingText = (item: CanvasImageItem, wrapPx: number) => {
    const data = item.textData
    const written = floatWordsRef.current[item.id]
    if (!data || (data.renderMode ?? 'cursive') === 'font' || written?.key !== floatWordsKey(data)) return null
    const size = data.fontSize ?? TEXT_BOX_SIZE
    // Rounded here, not on release: a word that only just misses would jump back a line.
    const wrap = Math.ceil(Math.max(120, wrapPx, longestWordPx(written.items, size)))
    const { strokes } = layoutHandwritingBlock(written.items, wrap, size, data.text.replace(/\r\n/g, '\n').split('\n').map(leadingIndentSpaces))
    const reflow = textReflow(strokes, nibAt(data.strokeWidth ?? 1.7, size), 6)
    return reflow && { reflow, wrapPx: wrap }
  }

  const synthesizeCursiveOverlay = useCallback(
    (layerId: string, data: CanvasTextData) => {
      const clean = data.text.replace(/\r\n/g, '\n')
      const blockId = `float-${layerId}`
      penEngine.cancelBlockJobs(blockId)
      activeFloatIdsRef.current.delete(layerId)
      const gen = (floatGenRef.current[layerId] ?? 0) + 1
      floatGenRef.current[layerId] = gen
      if (!clean.trim()) return

      activeFloatIdsRef.current.add(layerId)
      const key = floatWordsKey(data)
      const written = floatWordsRef.current[layerId]
      const collected: WordItem[] = written?.key === key ? written.items : []
      const layerPen = (data.penType as PenType | undefined) ?? 'fountain'
      const layerFontSize = data.fontSize ?? TEXT_BOX_SIZE

      const layOut = () => {
        if (floatGenRef.current[layerId] !== gen) return
        floatWordsRef.current[layerId] = { key, items: collected }
        const indents = clean.split('\n').map(leadingIndentSpaces)
        const wrapW = Math.max(120, Math.min(1100, data.wrapWidthPx ?? 520))
        const raw = layoutHandwritingBlock(collected, wrapW, layerFontSize, indents)
        if (!raw.strokes.length) {
          activeFloatIdsRef.current.delete(layerId)
          return
        }
        const widest = Math.max(0, ...lineExtents(raw).map(([, hi]) => hi))
        const svgW = Math.max(200, Math.ceil(Math.max(wrapW, widest + 32)))
        const { svg, width, height } = buildCursiveSvg(
          raw.strokes,
          svgW,
          Math.max(120, Math.ceil(raw.height + 48)),
          data.color,
          layerPen,
          nibAt(data.strokeWidth ?? 1.7, layerFontSize),
          { crop: true, tightCrop: true }
        )
        void svgToPngDataUrl(svg, width, height, 1200).then((pngUrl) => {
          if (floatGenRef.current[layerId] !== gen) return
          setTextWidthDrag((d) => (d?.id === layerId ? null : d))
          if (!pngUrl) return
          activeFloatIdsRef.current.delete(layerId)
          setImages((prev) =>
            prev.map((im) => {
              if (im.id !== layerId || im.kind !== 'text' || !im.textData) return im
              if ((im.textData.renderMode ?? 'cursive') === 'font') return im
              const nextWPct = Math.max(5, Math.min(90, im.widthPct * (width / Math.max(1, im.naturalWidth))))
              return {
                ...im,
                src: pngUrl,
                naturalWidth: width,
                naturalHeight: height,
                widthPct: nextWPct,
                textData: { ...im.textData, pending: false },
              }
            })
          )
        })
      }
      // Same words in the same hand (only the width, size or color changed): no need to write them again.
      if (collected.length) {
        layOut()
        return
      }

      penEngine.enqueueWrite({
        blockId,
        text: clean,
        writer: data.hand ?? 'sam',
        temperature: data.temperature ?? 0.2,
        seed: data.seed ?? 1001,
        onItem: (item) => {
          collected.push(item)
        },
        onDone: layOut,
        onError: () => {
          activeFloatIdsRef.current.delete(layerId)
        },
      })
    },
    []
  )

  const handleAddTextLayer = (at?: { xPct: number; yPct: number }) => {
    trackFeature('text box')
    pushHistory()
    const layerId = newId('txt')
    const curSel =
      selectedId && selectedId !== 'ink'
        ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
        : null
    const baseStyle = lastUsedTextStyleRef.current
    const textData: CanvasTextData = {
      text: 'New text',
      color: curSel?.textData?.color ?? baseStyle.inkColor,
      font: 'hand',
      renderMode: 'cursive',
      hand: curSel?.textData?.hand ?? baseStyle.hand,
      penType: curSel?.textData?.penType ?? baseStyle.penType,
      strokeWidth: curSel?.textData?.strokeWidth ?? baseStyle.strokeWidth,
      fontSize: curSel?.textData?.fontSize ?? baseStyle.fontSize,
      temperature: curSel?.textData?.temperature ?? baseStyle.temperature,
      seed: newSeed(),
      pending: true,
    }
    // Stand-in until the pen has written it. Sized in paper units, so the real ink lands at its true size.
    const rendered = renderTextLayerDataUrl(textData)
    const standIn = 0.6
    const item: CanvasImageItem = {
      id: layerId,
      kind: 'text',
      textData,
      name: 'New text',
      src: rendered.src,
      naturalWidth: rendered.width * standIn,
      naturalHeight: rendered.height * standIn,
      xPct: at ? Math.max(12, Math.min(88, at.xPct)) : 50,
      yPct: at ? Math.max(12, Math.min(88, at.yPct)) : 82,
      widthPct: ((rendered.width * standIn) / SVG_W) * 100,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
      hidden: false,
    }
    const nextImages = [...canvasStateRef.current.images, item]
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    setSelectedId(item.id)
    setEditingTextId(null)
    setCroppingId(null)
    synthesizeCursiveOverlay(layerId, textData)
  }

  /** A normal font turns the main text into a text box, so it has everything a box has. */
  const mainToFontBox = (font: CanvasTextFont) => {
    const cur = canvasStateRef.current
    if (!cur.text.trim()) return
    // The line breaks come from the written page, so it has to be written first.
    if (busy) {
      toast('The pen is still writing. Try again in a moment.')
      return
    }
    const copy = copyItem('ink')
    if (!copy?.textData) return
    pushHistory()
    const geo = pageGeometry(cur)
    const lines = breakLikeInk(cur.text, geo.wordLines, geo.lineCount)
    const textData: CanvasTextData = { ...copy.textData, renderMode: 'font', font, text: lines, wrapWidthPx: undefined, pending: false }
    const picture = renderTextLayerDataUrl(textData)
    // A copy sits a little off; this one takes the text's own place.
    const x = copy.xPct - 4
    const y = copy.yPct - 4
    const wasMain = { text: cur.text, lines, unit: copy.widthPct / picture.width, x, y, ink: cur.inkTransform, wrap: cur.wrapWidthPx ?? null }
    const box: CanvasImageItem = {
      ...copy,
      textData: { ...textData, wasMain },
      src: picture.src,
      naturalWidth: picture.width,
      naturalHeight: picture.height,
      xPct: x,
      yPct: y,
    }
    deleteMainInk(false)
    const next = [...canvasStateRef.current.images, box]
    canvasStateRef.current.images = next
    setImages(next)
    setSelectedId(box.id)
  }

  /** A hand gives the main text back, so Replay works on it again. */
  const restoreMain = (box: CanvasImageItem, patch: Partial<CanvasTextData>) => {
    const data = { ...box.textData!, ...patch }
    const was = data.wasMain!
    const back = mainFromBox({ ...box, textData: box.textData! }, was)
    const toHand = patch.hand ?? writer
    const color = data.color ?? inkColor
    const next = canvasStateRef.current.images.filter((im) => im.id !== box.id)
    canvasStateRef.current.images = next
    setImages(next)
    setInkTransform(back.ink)
    setInkHidden(false)
    setMainWrapWidthPx(was.wrap)
    lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, hand: toHand, inkColor: color }
    setWriter(toHand)
    setText(back.text)
    setInkColor(color)
    triggerSynthesis(back.text, toHand, temperature, seed, true)
    setSelectedId('ink')
  }

  const updateTextLayer = (
    id: string,
    patch: Partial<CanvasTextData>,
    recordHistory = false,
    debounceSynthesis = false
  ) => {
    if (recordHistory) pushHistory()
    const target = canvasStateRef.current.images.find((im) => im.id === id)
    const toInk = patch.renderMode && patch.renderMode !== 'font'
    // Unless new main text was typed meanwhile.
    if (target?.textData?.wasMain && target.textData.renderMode === 'font' && toInk && !canvasStateRef.current.text.trim()) {
      restoreMain(target, patch)
      return
    }
    if (floatTimersRef.current[id]) {
      window.clearTimeout(floatTimersRef.current[id])
      delete floatTimersRef.current[id]
    }
    const existing = canvasStateRef.current.images.find((im) => im.id === id && im.kind === 'text' && im.textData)
    const nextCursiveData: CanvasTextData | null = existing?.textData
      ? { ...existing.textData, ...patch }
      : null
    if (nextCursiveData) {
      lastUsedTextStyleRef.current = {
        hand: nextCursiveData.hand ?? lastUsedTextStyleRef.current.hand,
        penType: (nextCursiveData.penType as PenType | undefined) ?? lastUsedTextStyleRef.current.penType,
        strokeWidth: nextCursiveData.strokeWidth ?? lastUsedTextStyleRef.current.strokeWidth,
        fontSize: nextCursiveData.fontSize ?? lastUsedTextStyleRef.current.fontSize,
        inkColor: nextCursiveData.color ?? lastUsedTextStyleRef.current.inkColor,
        temperature: nextCursiveData.temperature ?? lastUsedTextStyleRef.current.temperature,
      }
    }
    const nextImages = canvasStateRef.current.images.map((im) => {
      if (im.id !== id || im.kind !== 'text' || !im.textData) return im
      const nextData: CanvasTextData = { ...im.textData, ...patch }
      nextData.keptLetters = keepLetters(im, nextData, boxLetter(im.textData))
      const firstLine = nextData.text.trim().split('\n')[0] || 'Text'
      if (!nextData.text.trim()) return { ...im, name: firstLine, textData: nextData, src: EMPTY_TEXT_SRC }
      if ((nextData.renderMode ?? 'cursive') === 'font') {
        if (awaitsFont(nextData)) return { ...im, name: firstLine, textData: { ...nextData, pending: true } }
        const rendered = renderTextLayerDataUrl(nextData)
        const nextWPct = Math.max(8, Math.min(90, im.widthPct * (rendered.width / Math.max(1, im.naturalWidth))))
        return {
          ...im,
          name: firstLine,
          textData: { ...nextData, pending: false },
          src: rendered.src,
          naturalWidth: rendered.width,
          naturalHeight: rendered.height,
          widthPct: nextWPct,
        }
      }
      return {
        ...im,
        name: firstLine,
        textData: nextData,
      }
    })
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    if (nextCursiveData && (nextCursiveData.renderMode ?? 'cursive') !== 'font') {
      if (debounceSynthesis) {
        floatTimersRef.current[id] = window.setTimeout(() => {
          delete floatTimersRef.current[id]
          synthesizeCursiveOverlay(id, nextCursiveData)
        }, 220)
      } else {
        synthesizeCursiveOverlay(id, nextCursiveData)
      }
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

  const overlayInFront = images.some((im) => im.zOrder === 'front')

  const deleteMainInk = (record = true) => {
    if (record) pushHistory()
    penEngine.cancelBlockJobs(MAIN_JOB)
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    setBusy(false)
    setText('')
    showInk([], '')
    setInkTransform(DEFAULT_INK_TRANSFORM)
    setInkHidden(false)
    setMainWrapWidthPx(null)
    if (selectedId === 'ink') setSelectedId(null)
    if (editingTextId === 'ink') setEditingTextId(null)
  }

  /** A copy of an image, a text box or the main text ('ink'), a little lower and to the right. */
  const copyItem = (id: string): CanvasImageItem | null => {
    const cur = canvasStateRef.current
    if (id !== 'ink') {
      const imgItem = captureCanvasSnapshot().images.find((im) => im.id === id)
      if (!imgItem) return null
      return {
        ...imgItem,
        textData: imgItem.textData ? { ...imgItem.textData } : undefined,
        id: newId(imgItem.kind === 'text' ? 'txt' : 'img'),
        xPct: imgItem.xPct + 4,
        yPct: imgItem.yPct + 4,
        hidden: false,
      }
    }
    if (!cur.text.trim()) return null
    const curGeo = pageGeometry(cur)
    const baseBox = computeStrokeBounds(curGeo.alignedStrokes, 16) ?? {
      x: SVG_W / 2 - 120,
      y: curGeo.svgHeight / 2 - 60,
      w: 240,
      h: 120,
    }
    const cxPct = ((baseBox.x + baseBox.w / 2) / SVG_W) * 100 + cur.inkTransform.dxPct + 4
    const cyPct = ((baseBox.y + baseBox.h / 2) / curGeo.svgHeight) * 100 + cur.inkTransform.dyPct + 4
    const wPct = Math.max(8, Math.min(92, (baseBox.w / SVG_W) * 100 * cur.inkTransform.scale))
    const textData: CanvasTextData = {
      text: cur.text,
      color: cur.inkColor,
      font: 'hand',
      renderMode: 'cursive',
      hand: cur.writer,
      penType: cur.penType,
      strokeWidth: cur.strokeWidth,
      fontSize: curGeo.fontSize,
      temperature: cur.temperature,
      wrapWidthPx: cur.wrapWidthPx ?? undefined,
      seed: newSeed(),
      pending: true,
    }
    const rendered = renderTextLayerDataUrl(textData)
    return {
      id: newId('txt'),
      kind: 'text',
      textData,
      name: cur.text.trim().split('\n')[0] || 'Text',
      src: rendered.src,
      naturalWidth: baseBox.w,
      naturalHeight: baseBox.h,
      xPct: cxPct,
      yPct: cyPct,
      widthPct: wPct,
      rotation: cur.inkTransform.rotation,
      opacity: cur.inkTransform.opacity,
      groupId: cur.inkTransform.groupId,
      zOrder: 'front',
      hidden: false,
    }
  }

  const duplicateItems = (ids: string[]): string[] => {
    const originals = ids.map(copyItem)
    const copies = regroupCopies(originals.filter((c): c is CanvasImageItem => c !== null))
    if (!copies.length) return []
    if (copies.length === 1) copies[0] = { ...copies[0], xPct: Math.min(88, copies[0].xPct), yPct: Math.min(88, copies[0].yPct) }
    pushHistory()
    const nextImages = [...canvasStateRef.current.images, ...copies]
    canvasStateRef.current.images = nextImages
    setImages(nextImages)
    for (const c of copies) if (c.textData?.pending) synthesizeCursiveOverlay(c.id, c.textData)
    return copies.map((c) => c.id)
  }

  const handleDuplicateSelected = () => {
    const { selectedId: sel, images: all } = canvasStateRef.current
    const id = sel ?? 'ink'
    if (id === 'bg') return
    const [copyId] = duplicateItems([id])
    if (!copyId) return
    setSelectedId(copyId)
    toast(id === 'ink' || all.find((im) => im.id === id)?.kind === 'text' ? 'Duplicated text' : 'Duplicated image')
  }

  const shortcutHandlersRef = useRef({
    undo: handleUndo,
    redo: handleRedo,
    duplicate: handleDuplicateSelected,
    deleteSelected: () => {
      const id = canvasStateRef.current.selectedId
      if (!id) return
      if (id === 'bg') {
        pushHistory()
        setBgPhoto(null)
        setBgMode('cream')
        setSelectedId(null)
        return
      }
      if (id === 'ink') {
        deleteMainInk()
        return
      }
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
      if (!id) return
      if (id === 'bg') {
        pushHistory()
        setBgPhoto(null)
        setBgMode('cream')
        setSelectedId(null)
        return
      }
      if (id === 'ink') {
        deleteMainInk()
        return
      }
      pushHistory()
      setImages((prev) => prev.filter((im) => im.id !== id))
      setSelectedId(null)
    },
  }

  // Editing (a text box, or 'ink' for the main text) happens in the side panel: move the cursor there and flash it once.
  useEffect(() => {
    if (!editingTextId) return
    // A field in the folded panel or a closed phone sheet can't take focus, so open it first.
    if ((phone && openPop !== 'text') || panelHidden) {
      setPanelHidden(false)
      setOpenPop('text')
      return
    }
    setEditingTextId(null)
    sampleSeenRef.current = true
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
    if (croppingId && selectedId !== croppingId) {
      setCroppingId(null)
    }
  }, [selectedId, editingTextId, croppingId])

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
    const onKeyDown = (e: KeyboardEvent) => {
      if (isTextEntry(document.activeElement)) return
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return

      const sel = canvasStateRef.current.selectedId
      if (e.key === 'Escape') {
        if (sel) setSelectedId(null)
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

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
    }
  }, [])

  const runSynthesis = useCallback((nextText: string, nextWriter: string, nextTemp: number, nextSeed: number) => {
    const clean = nextText.replace(/\r\n/g, '\n')
    setErrMsg(null)
    if (!clean.trim()) {
      penEngine.cancelBlockJobs(MAIN_JOB)
      showInk([], '')
      setBusy(false)
      return
    }
    setBusy(true)
    const before = inkRef.current.items
    const got: WordItem[] = []
    let kept = 0 // leading words that came out exactly as they already are on the paper
    let changed = false
    const show = () => {
      showInk([...got], clean)
      // Words before the edit stay dry; the pen picks up at the first one that changed.
      if (!changed) setRevealed((r) => Math.min(r, layoutHandwritingBlock(got.slice(0, kept), INNER_W, BASE_SIZE).totalPoints))
      changed = true
    }
    // Short text is fitted to the paper, so its size is only known once every word is in.
    const fitted = isShortText(clean)
    penEngine.enqueueWrite({
      blockId: MAIN_JOB,
      text: clean,
      writer: nextWriter,
      temperature: nextTemp,
      seed: nextSeed,
      onItem: (item) => {
        got.push(item)
        if (kept === got.length - 1 && sameItem(before[kept], item)) kept += 1
        else if (!fitted) show()
      },
      onDone: () => {
        show()
        setBusy(false)
      },
      onError: (msg) => {
        setBusy(false)
        setErrMsg(msg || 'Could not write cursive strokes')
        toast(msg || 'Could not generate cursive writing', 'error')
      },
    })
  }, [])

  // Immediate run for style / seed / flow switches; short debounce for typing.
  const triggerSynthesis = useCallback(
    (nextText: string, nextWriter: string, nextTemp: number, nextSeed: number, immediate = false) => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      if (immediate) {
        runSynthesis(nextText, nextWriter, nextTemp, nextSeed)
      } else {
        setBusy(true)
        debounceRef.current = window.setTimeout(() => {
          runSynthesis(nextText, nextWriter, nextTemp, nextSeed)
        }, 260)
      }
    },
    [runSynthesis]
  )

  const [ready, setReady] = useState(false)
  useEffect(() => {
    let live = true
    penEngine.ensureHandReady().catch(() => {}) // fetch the pen while the draft loads; the first job reports any error
    void (async () => {
      const draft = first.isLink ? null : readDraft(await loadDraft(DRAFT_KEY, DRAFT_VERSION))
      if (!live) return
      if (draft) {
        dirtyRef.current = true
        const restored = draft.pages.map((p, k) => ({ ...p, id: `page-${k + 1}`, thumbUrl: k === draft.active ? null : pageThumb(p) }))
        setPages(restored)
        setActivePageIdx(draft.active)
        setDocTitle(draft.title)
        applyContent(restored[draft.active])
        toast('Picked up where you left off', 'success', { label: 'Start fresh', onClick: startFresh })
      } else {
        runSynthesis(text, writer, temperature, seed)
      }
      setReady(true)
    })()
    return () => {
      live = false
      stopWriting()
    }
    // Mount once; explicit user controls invoke triggerSynthesis cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const startFresh = () => {
    dirtyRef.current = false
    void clearDraft(DRAFT_KEY)
    const fresh = { ...firstPage(), id: 'page-1', thumbUrl: null }
    setPages([fresh])
    setActivePageIdx(0)
    setDocTitle('Untitled')
    openPage(fresh)
  }

  useAutosave(
    DRAFT_KEY,
    DRAFT_VERSION,
    ready,
    () =>
      dirtyRef.current && {
        title: docTitle,
        active: activePageIdx,
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        pages: pages.map(({ id, thumbUrl, ...p }, k) => (k === activePageIdx ? stripSelection(captureCanvasSnapshot()) : p)),
      },
    [...Object.values(page).filter((v) => v !== page.items), busy, pages, activePageIdx, docTitle]
  )

  // "Use this style" links below the editor. The visitor's own words stay; sample text is swapped for the preset's.
  const applyPresetRef = useRef(() => {})
  applyPresetRef.current = () => {
    const preset = presetFromHash()
    if (!preset) return
    history.replaceState(null, '', location.pathname + location.search)
    pushHistory()
    applyContent({
      ...canvasStateRef.current,
      ...preset,
      text: isSampleText(text) ? preset.text : text,
      items: [],
      fontSize: null,
      bgPhoto: null,
      inkTransform: DEFAULT_INK_TRANSFORM,
      inkHidden: false,
    })
    setSelectedId(null)
    document.getElementById('cursive-root')?.scrollIntoView({ block: 'start' })
  }
  useEffect(() => {
    const onHash = () => applyPresetRef.current()
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])

  const geometry = useMemo(
    () => pageGeometry({ items: ink.items, text: ink.text, fontSize, wrapWidthPx: mainWrapWidthPx, align, bgMode, bgPhoto }),
    [ink, fontSize, mainWrapWidthPx, align, bgMode, bgPhoto]
  )
  const nib = nibAt(strokeWidth, geometry.fontSize)

  const svgBox = useMemo(() => computeStrokeBounds(geometry.alignedStrokes, 16), [geometry.alignedStrokes])

  const multi = useMultiSelect({
    scrollRef: stageScrollRef,
    pageRef: cardRef,
    enabled: !croppingId,
    getItems: () => {
      const aspect = SVG_W / Math.max(1, geometry.svgHeight)
      const inkItem = !inkHidden &&
        svgBox && {
          id: 'ink',
          groupId: inkTransform.groupId,
          ...tiltedBox(
            ((svgBox.x + svgBox.w / 2) / SVG_W) * 100 + inkTransform.dxPct,
            ((svgBox.y + svgBox.h / 2) / geometry.svgHeight) * 100 + inkTransform.dyPct,
            (svgBox.w / SVG_W) * 100 * inkTransform.scale,
            (svgBox.h / geometry.svgHeight) * 100 * inkTransform.scale,
            inkTransform.rotation,
            aspect
          ),
        }
      return [...overlaySelectItems(images, 'behind', aspect), ...(inkItem ? [inkItem] : []), ...overlaySelectItems(images, 'front', aspect)]
    },
    selectedId,
    select: setSelectedId,
    edit: (id) => {
      setSelectedId(id)
      if (id === 'ink' || images.find((im) => im.id === id)?.kind === 'text') setEditingTextId(id)
      else setCroppingId(id)
    },
    startMove: (ids) => {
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
      pushHistory()
      if (ids.includes('ink')) deleteMainInk(false)
      setImages((prev) => prev.filter((im) => !ids.includes(im.id)))
    },
    dragSingles: true,
    snap: true,
  })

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
      widthPct: 26,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
    }
    trackFeature('image')
    pushHistory()
    setImages((prev) => [...prev, item])
    setSelectedId(item.id)
  }

  const handleBgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const loaded = await readImageFileAsDataUrl(file)
    pushHistory()
    setBgPhoto({ src: loaded.src, name: file.name, width: loaded.width, height: loaded.height })
    setBgMode('photo')
    setOpenPop(null)
  }

  const deleteBgPhoto = () => {
    pushHistory()
    setBgPhoto(null)
    setBgMode('cream')
    if (canvasStateRef.current.selectedId === 'bg') setSelectedId(null)
  }

  const handleDetachBgPhoto = () => {
    if (!bgPhoto) return
    pushHistory()
    const detached: CanvasImageItem = {
      id: newId('img'),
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
    setBgMode('cream')
    setSelectedId(detached.id)
  }

  // Smooth progressive pen stroke reveal
  useEffect(() => {
    const total = geometry.totalPoints
    if (total === 0) {
      setRevealed(0)
      return
    }
    if (revealed >= total) return
    let raf = 0
    let last = performance.now()
    const step = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      const speedMult = speedMultiplier(speedId)
      const speedPts = Math.max(260, total / 1.05) * speedMult
      setRevealed((prev) => {
        const next = Math.min(total, prev + speedPts * dt)
        if (next < total) raf = requestAnimationFrame(step)
        return next
      })
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [geometry.totalPoints, revealed, speedId])

  const sliced = useMemo(
    () => slicePenStrokes(geometry.alignedStrokes, revealed, penType, nib),
    [geometry.alignedStrokes, revealed, penType, nib]
  )
  const look = useMemo(() => penLook(penType, nib, inkColor), [penType, nib, inkColor])
  const groupAttrs = useMemo(() => penGroupAttrs(look), [look])

  const selectedTextItem =
    selectedId && selectedId !== 'ink'
      ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
      : null
  /** Hand, pen, size and neatness only shape handwriting, so they are off while a box in a normal font is selected. */
  const fontBox = selectedTextItem?.textData?.renderMode === 'font'
  const boxFont = fontBox ? textFont(selectedTextItem?.textData?.font).label : ''

  const fontData = fontBox ? selectedTextItem!.textData! : null
  /** The main text, as the font lists see it. */
  const mainTextData: CanvasTextData = { text, font: 'hand', renderMode: 'cursive', color: inkColor }
  /** The top bar shows a font box's own tools. Phones keep theirs among the box's buttons. */
  const fontDesk = fontBox && !phone
  const patchFontBox = (patch: Partial<CanvasTextData>) => updateTextLayer(selectedTextItem!.id, patch, true)
  const sizeFontBox = (id: string, widthPct: number) => {
    pushGesture('font-size')
    setImages((prev) => prev.map((im) => (im.id === id ? { ...im, widthPct } : im)))
  }
  useEffect(() => {
    if (!selectedTextItem?.textData) return
    const td = selectedTextItem.textData
    lastUsedTextStyleRef.current = {
      hand: td.hand ?? lastUsedTextStyleRef.current.hand,
      penType: (td.penType as PenType | undefined) ?? lastUsedTextStyleRef.current.penType,
      strokeWidth: td.strokeWidth ?? lastUsedTextStyleRef.current.strokeWidth,
      fontSize: td.fontSize ?? lastUsedTextStyleRef.current.fontSize,
      inkColor: td.color ?? lastUsedTextStyleRef.current.inkColor,
      temperature: td.temperature ?? lastUsedTextStyleRef.current.temperature,
    }
  }, [selectedTextItem?.id])
  void historyVersion
  const canUndo = undoStackRef.current.length > 0
  const canRedo = redoStackRef.current.length > 0
  const effectiveHandId = selectedTextItem?.textData?.hand ?? writer
  const effectivePenType = (selectedTextItem?.textData?.penType as PenType | undefined) ?? penType
  const effectiveInkColor = selectedTextItem?.textData?.color ?? inkColor
  const effectiveFontSize = selectedTextItem ? (selectedTextItem.textData?.fontSize ?? TEXT_BOX_SIZE) : geometry.fontSize
  const effectiveTemperature = selectedTextItem?.textData?.temperature ?? temperature
  const effectiveStrokeWidth = selectedTextItem?.textData?.strokeWidth ?? strokeWidth

  const handObj = CURSIVE_HANDS.find((h) => h.id === writer) ?? CURSIVE_HANDS[0]
  const bgObj = CURSIVE_BACKGROUNDS.find((b) => b.id === bgMode) ?? CURSIVE_BACKGROUNDS[0]
  const slug = useMemo(() => sanitizeDownloadName(docTitle, 'tackii-cursive'), [docTitle])
  useToolChoices(
    {
      hand: handObj.name,
      pen: PEN_OPTIONS.find((p) => p.value === penType)?.label ?? penType,
      ink: inkName(inkColor),
      paper: bgMode === 'photo' ? 'Photo' : bgObj.label,
    },
    pages[activePageIdx]?.id
  )

  const handleReplay = () => {
    if (!geometry.totalPoints) return
    trackFeature('replay')
    setRevealed(0)
  }

  const handleNewTake = () => {
    trackFeature('new take')
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { seed: newSeed(), renderMode: 'cursive', font: 'hand' }, true)
      return
    }
    const nextSeed = newSeed()
    pushHistory()
    setSeed(nextSeed)
    triggerSynthesis(text, writer, temperature, nextSeed, true)
  }

  const handleRandomHand = () => {
    trackFeature('random hand')
    const curId = effectiveHandId
    const pool = CURSIVE_HANDS.filter((h) => h.id !== curId)
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? CURSIVE_HANDS[0]
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { hand: pick.id, renderMode: 'cursive', font: 'hand' }, true)
      return
    }
    handleSelectHand(pick.id)
  }

  const handleSelectHand = (id: string) => {
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { hand: id, renderMode: 'cursive', font: 'hand' }, true)
      return
    }
    lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, hand: id }
    if (id === writer) return
    pushHistory()
    setWriter(id)
    triggerSynthesis(text, id, temperature, seed, true)
  }

  const changeAlign = (next: 'left' | 'center') => {
    if (next === align) return
    pushHistory()
    setAlign(next)
  }

  const changeInk = (color: string) => {
    lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, inkColor: color }
    if (color.toLowerCase() === inkColor.toLowerCase()) return
    pushHistory()
    setInkColor(color)
  }

  const editMainText = (v: string) => {
    pushGesture('text')
    setText(v)
    triggerSynthesis(v, writer, temperature, seed)
  }

  /** The page list with the page on the canvas stored back into it. */
  const captureCurrentPageSnapshot = (idx: number, curPages: CursiveStudioPage[]): CursiveStudioPage[] => {
    const cur = stripSelection(captureCanvasSnapshot())
    return curPages.map((p, k) => (k === idx ? { ...cur, id: p.id, thumbUrl: pageThumb(cur) } : p))
  }

  const openPage = (pg: PageContent) => {
    showInk([], '')
    applyContent(pg)
    setSelectedId(null)
    undoStackRef.current = []
    redoStackRef.current = []
    setHistoryVersion((v) => v + 1)
  }

  const handleSelectPage = (nextIdx: number) => {
    if (nextIdx === activePageIdx || nextIdx < 0 || nextIdx >= pages.length) return
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    setPages(updated)
    setActivePageIdx(nextIdx)
    dirtyRef.current = true
    openPage(updated[nextIdx])
  }

  const handleAddPage = () => {
    trackFeature('new page')
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    // A new sheet keeps the hand, pen, ink and paper of this one. A photo belongs to its own page.
    const blankPage: CursiveStudioPage = {
      ...updated[activePageIdx],
      id: newId('page'),
      text: '',
      seed: newSeed(),
      fontSize: null,
      wrapWidthPx: null,
      items: [],
      inkTransform: DEFAULT_INK_TRANSFORM,
      inkHidden: false,
      bgMode: bgMode === 'photo' ? 'cream' : bgMode,
      bgPhoto: null,
      images: [],
      thumbUrl: null,
    }
    const nextPages = [...updated, blankPage]
    const nextIdx = nextPages.length - 1
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    dirtyRef.current = true
    openPage(blankPage)
  }

  const handleDuplicatePage = (idx: number) => {
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const src = updated[idx]
    if (!src) return
    const dup: CursiveStudioPage = {
      ...src,
      id: newId('page'),
      images: src.images.map((im) => ({ ...im, id: `${im.id}-cp-${Math.random().toString(36).slice(2, 5)}` })),
    }
    const nextPages = [...updated.slice(0, idx + 1), dup, ...updated.slice(idx + 1)]
    setPages(nextPages)
    setActivePageIdx(idx + 1)
    dirtyRef.current = true
    openPage(dup)
  }

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const nextPages = updated.filter((_, k) => k !== idx)
    const nextIdx = Math.min(idx, nextPages.length - 1)
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    dirtyRef.current = true
    openPage(nextPages[nextIdx])
  }

  const failed = () => toast('That download did not work. Please try again', 'error')

  const handleExportPdf = async () => {
    try {
      const { jsPDF } = await import('jspdf')
      const pdfW = 297
      let doc: InstanceType<typeof jsPDF> | null = null
      for (const pg of captureCurrentPageSnapshot(activePageIdx, pages)) {
        const { svg, width, height } = pageSvg(await withInk(pg), { paper: true })
        // Plain paper compresses to almost nothing as PNG; a photo needs JPEG.
        const type = pg.bgMode === 'photo' ? 'jpeg' : 'png'
        const dataUrl = await svgToPngDataUrl(svg, width, height, 2600, `image/${type}`)
        const pdfH = Math.round(((pdfW * height) / width) * 100) / 100
        const orientation = pdfW >= pdfH ? 'landscape' : 'portrait'
        if (doc) doc.addPage([pdfW, pdfH], orientation)
        else doc = new jsPDF({ orientation, unit: 'mm', format: [pdfW, pdfH] })
        doc.addImage(dataUrl, type.toUpperCase(), 0, 0, pdfW, pdfH, undefined, 'FAST')
      }
      doc?.save(`${slug}.pdf`)
      window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'pdf' }))
      toast(pages.length > 1 ? `Downloaded ${pages.length}-page PDF` : 'Downloaded PDF')
    } catch {
      failed()
    }
  }

  const pagePng = async (paper: boolean) => {
    const { svg, width, height } = pageSvg(await withInk(captureCanvasSnapshot()), { paper })
    return svgToPngBlob(svg, width, height, exportRes === '4k' ? 3840 : 2400)
  }

  const handleCopyPng = async () => {
    try {
      const pngBlob = await pagePng(false)
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        downloadBlob(pngBlob, `${slug}-cursive.png`)
        toast('Clipboard image unavailable here; downloaded Transparent PNG instead')
        return
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
      setCopiedPng(true)
      toast('Copied transparent cursive PNG')
      window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'copy' }))
      setTimeout(() => setCopiedPng(false), 1800)
    } catch {
      toast('Clipboard permission blocked; use Download instead', 'error')
    }
  }

  const handleDownloadPng = async (paper: boolean) => {
    try {
      downloadBlob(await pagePng(paper), `${slug}-cursive-${paper ? 'card' : 'transparent'}.png`)
      toast(paper ? 'Downloaded styled card PNG' : 'Downloaded transparent PNG')
    } catch {
      failed()
    }
  }

  const handleDownloadSvg = async (singleLine: boolean) => {
    try {
      const { svg } = pageSvg(await withInk(captureCanvasSnapshot()), { singleLine })
      downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}-${singleLine ? 'single-line' : 'vector'}.svg`)
      if (!singleLine) toast('Downloaded vector SVG')
      else if (images.some((i) => !i.hidden)) toast('Downloaded single-line SVG with the main text only. Text boxes and images are left out')
      else toast('Downloaded single-line SVG')
    } catch {
      failed()
    }
  }

  const fullLetterHref = useMemo(() => {
    const params = new URLSearchParams()
    if (text.trim()) params.set('text', text.trim())
    // After the #, so the browser never sends the writing to a server or to analytics.
    return `/text-to-handwriting/${params.toString() ? `#${params.toString()}` : ''}`
  }, [text])

  const pillProps = (id: PopId) => ({
    open: openPop === id,
    onOpenChange: (o: boolean) => (o ? setOpenPop(id) : closePop(id)),
  })
  /** Close a phone sheet, unless another one has taken its place. */
  const closePop = (id: PopId) => setOpenPop((p) => (p === id ? null : p))
  const pill = (label: string, value: ReactNode) => (
    <>
      <span className="ed-pill-label">{label}</span>
      <span className="ed-pill-value">{value}</span>
      <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" />
    </>
  )

  const pagePaper = (k: number) =>
    CURSIVE_BACKGROUNDS.find((b) => b.id === (k === activePageIdx ? bgMode : pages[k].bgMode))?.hex ?? '#f3efe6'
  const slideToPage = usePageSwipe({
    scrollRef: stageScrollRef,
    frameRef: cardRef,
    index: activePageIdx,
    count: pages.length,
    zoom,
    drawing: false,
    onGo: handleSelectPage,
    preview: (k) => pagePreview(pages[k].thumbUrl, pagePaper(k)),
  })
  const lineCount = text ? text.split('\n').length : 0
  const hasVisibleInk = Boolean(text.trim()) && !inkHidden
  const canExport = hasVisibleInk || images.some((i) => !i.hidden)
  const activeText = selectedTextItem?.textData?.text ?? text
  const cantWrite = toPenText(activeText).unsupported
  const handPreviews = useHandPreviews(previewPhrase(activeText), busy)

  const sizeFill = `${Math.max(0, Math.min(100, ((effectiveFontSize - MIN_SIZE) / (MAX_SIZE - MIN_SIZE)) * 100))}%`
  // Neatness runs the other way from temperature: 0.45 (loosest) is 0%, 0.08 (neatest) is 100%.
  const neatPct = Math.round(((0.45 - effectiveTemperature) / (0.45 - 0.08)) * 100)
  const flowFill = `${neatPct}%`
  const widthFill = `${((effectiveStrokeWidth - 1.1) / (3.2 - 1.1)) * 100}%`

  const dockItems: DockItem<PopId>[] = [
    { label: 'Write', icon: TextCursorInput, panels: [{ value: 'text', label: 'Text' }] },
    {
      label: 'Style',
      shared: !fontBox,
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
    { label: 'Add', icon: CirclePlus, panels: [{ value: 'add', label: 'Add' }] },
  ]
  const doc = (
    <div className="ed-doc">
      <div className="ed-doc-title-wrap">
        <input
          type="text"
          className="ed-doc-title-input"
          value={docTitle}
          maxLength={50}
          aria-label="Document title"
          size={Math.max(8, Math.min(28, docTitle.length + 1))}
          onChange={(e) => {
            dirtyRef.current = true
            setDocTitle(e.target.value)
          }}
        />
      </div>
      <span className="ed-doc-meta">
        {busy ? 'Writing…' : `${handObj.name} · ${geometry.alignedStrokes.length} strokes`}
      </span>
    </div>
  )

  return (
    <div className="app-shell cursive-ed">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="cursive-hero-title">
          <h1 id="cursive-hero-title" className="ed-hero-title">
            Cursive generator: turn typed text into <span className="ed-hero-hand">cursive</span>
          </h1>
          <p className="ed-hero-lede">
            Real pen strokes, not a font. Type a name, note, or quote and watch it written in cursive.
          </p>
        </section>

        <section className="ed-card" aria-label="Cursive Handwriting Studio">
          <input ref={overlayFileRef} type="file" aria-label="Upload image overlay" accept="image/*" style={{ display: 'none' }} onChange={handleOverlayFile} />
          <input ref={bgFileRef} type="file" aria-label="Upload background photo" accept="image/*" style={{ display: 'none' }} onChange={handleBgFile} />
          <Dock open={openPop} onOpen={setOpenPop} items={dockItems}>
          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <PenTool size={16} />
            </span>
            {!phone && doc}

            <div className="ed-top-actions" role="group" aria-label="Cursive actions">
              <TopUndo canUndo={canUndo} canRedo={canRedo} onUndo={handleUndo} onRedo={handleRedo} />
              <TopMore>
              {phone && doc}
              <Button tone="ghost" className="ed-top-secondary" disabled={!geometry.totalPoints} onClick={handleReplay}>
                Replay
              </Button>
              <SpeedButton className="ed-top-secondary ed-top-speed" value={speedId} onChange={setSpeedId} />
              <Button tone="ghost" className="ed-top-secondary" disabled={!canExport} onClick={handleCopyPng}>
                {copiedPng ? 'Copied' : 'Copy PNG'}
              </Button>
              <a
                className="ui-btn ed-top-secondary"
                data-tone="ghost"
                data-size="md"
                href={fullLetterHref}
                style={{ textDecoration: 'none' }}
              >
                Full Letters <ArrowRight size={13} />
              </a>
              </TopMore>

              <Popover
                label="Download options"
                triggerClassName="ui-btn"
                triggerProps={{ 'data-tone': 'accent', 'data-size': 'md', disabled: !canExport }}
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
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleDownloadPng(false)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Droplets size={14} /> Transparent PNG (cropped)
                    </span>
                    <span className="tool-dl-sub">Crisp cutout for Canva, docs &amp; stickers</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleDownloadPng(true)
                    }}
                  >
                    <span className="tool-dl-title">
                      <Download size={14} /> Styled Card PNG
                    </span>
                    <span className="tool-dl-sub">Includes backdrop, photo &amp; overlays</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    disabled={!hasVisibleInk}
                    onClick={() => {
                      setOpenPop(null)
                      void handleDownloadSvg(true)
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Single-Line SVG (Cricut)
                    </span>
                    <span className="tool-dl-sub">Open centerline paths for Cricut &amp; plotters</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleDownloadSvg(false)
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Calligraphic Vector SVG
                    </span>
                    <span className="tool-dl-sub">Preserves thick-and-thin nib outlines</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleExportPdf()
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileDown size={14} /> Printable PDF{pages.length > 1 && ` (${pages.length} pages)`}
                    </span>
                    <span className="tool-dl-sub">{pages.length > 1 ? 'All sheets in one PDF' : 'This sheet, ready to print'}</span>
                  </button>
                </div>
              </Popover>

            </div>
          </header>

          <div className="ed-body" data-panel={panelHidden ? 'hidden' : undefined}>
            <SheetPanel open={openPop === 'text'} label={selectedTextItem ? 'Text box' : 'Text'} onClose={() => closePop('text')}>
            <section className="ed-text" aria-label="Cursive text and style picker">
              <div className="ed-toolbar">
                <SidePanelToggle hidden={panelHidden} onChange={setPanelHidden} />
                <ToolButton label="Undo (Ctrl+Z)" icon={<Undo2 size={15} />} disabled={!canUndo} onClick={handleUndo} />
                <ToolButton label="Redo (Ctrl+Y)" icon={<Redo2 size={15} />} disabled={!canRedo} onClick={handleRedo} />
                <span className="tool-bar-sep" aria-hidden="true" />
                <button
                  type="button"
                  className="ed-doodle-btn"
                  title="Click or drag onto the sheet to add a text box"
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.setData(TEXT_DRAG_MIME, '1')
                    e.dataTransfer.effectAllowed = 'copy'
                  }}
                  onClick={() => handleAddTextLayer()}
                >
                  <Type size={13} aria-hidden="true" />
                  Text
                </button>
                <button
                  type="button"
                  className="ed-doodle-btn"
                  title="Add an overlay image"
                  onClick={() => overlayFileRef.current?.click()}
                >
                  <ImagePlus size={13} aria-hidden="true" />
                  Image
                </button>
              </div>

              <div className="cursive-input-wrap">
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
                  className="cursive-input"
                  aria-label={selectedTextItem ? 'Edit selected text box' : 'Cursive phrase or quote'}
                  rows={2}
                  value={selectedTextItem ? selectedTextItem.textData!.text : text}
                  placeholder={selectedTextItem ? 'Type words for this text box…' : 'Type a name, quote, or short invitation...'}
                  onFocus={(e) => {
                    // The first visit to the box selects the sample, so typing replaces it.
                    if (sampleSeenRef.current) return
                    sampleSeenRef.current = true
                    const ta = e.currentTarget
                    if (!selectedTextItem && isSampleText(text)) requestAnimationFrame(() => ta.select())
                  }}
                  onChange={(e) => {
                    const v = e.target.value
                    if (selectedTextItem) {
                      pushGesture(`text-${selectedTextItem.id}`)
                      updateTextLayer(selectedTextItem.id, { text: v }, false, true)
                    } else editMainText(v)
                  }}
                />
                <p className="cursive-note" role="status">
                  {cantWrite.length > 0 && `These characters can't be written yet: ${cantWrite.slice(0, 12).join(' ')}`}
                </p>
              </div>

              <div className="ed-elem-panel">
                <div className="tool-left-stack">
                  <div className="tool-left-section-label">
                    <span>Cursive styles</span>
                    <span className="ed-elem-actions">
                      <button
                        type="button"
                        className="ed-elem-action"
                        title="Generate a fresh handwriting variation"
                        disabled={fontBox}
                        onClick={handleNewTake}
                      >
                        <RotateCw size={12} aria-hidden="true" />
                        <span>New take</span>
                      </button>
                    </span>
                  </div>
                  <div className="cursive-style-grid" role="radiogroup" aria-label="Cursive handwriting styles">
                    {CURSIVE_HANDS.map((h) => {
                      const preview = handPreviews[h.id]
                      const active = effectiveHandId === h.id
                      return (
                        <button
                          key={h.id}
                          type="button"
                          className="cursive-style-card"
                          aria-pressed={active && !fontBox}
                          disabled={fontBox}
                          onClick={() => handleSelectHand(h.id)}
                        >
                          {preview && (
                            <svg
                              className="cursive-style-svg"
                              viewBox={preview.viewBox}
                              preserveAspectRatio="xMinYMid meet"
                              style={{ color: previewInk(effectiveInkColor) }}
                              aria-hidden="true"
                            >
                              <g fill="none" stroke="currentColor" strokeWidth={preview === WRITER_PREVIEWS[h.id] ? 2.05 : 0.85} strokeLinecap="round" strokeLinejoin="round">
                                {preview.paths.map((d, idx) => (
                                  <path key={idx} d={d} />
                                ))}
                              </g>
                            </svg>
                          )}
                          <span className="cursive-style-meta">
                            <span className="cursive-style-name">{h.name}</span>
                            <span className="cursive-style-desc">{h.desc}</span>
                          </span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              </div>
            </section>
            </SheetPanel>

            <section className="ed-preview" aria-label="Cursive preview">
              <div className="ed-settings" role="toolbar" aria-label="Cursive appearance settings">
                <Popover
                  label={selectedTextItem ? 'Selected text hand' : 'Cursive hand'}
                  triggerClassName="ed-pill ed-pill-hand"
                  triggerProps={{ title: `Hand: ${(CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0]).name} · ${(CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0]).desc}`, disabled: fontBox && phone, ...(fontBox && { title: `Font: ${boxFont}` }) }}
                  trigger={pill(
                    !phone ? 'Font' : 'Hand',
                    fontBox ? <span className="ed-pill-hand-style">{boxFont}</span> : (() => {
                      const h = (CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0])
                      const hp = WRITER_PREVIEWS[h.id]
                      return hp ? (
                        <>
                          <svg className="ed-pill-hand-svg" viewBox={hp.viewBox} style={{ color: previewInk(effectiveInkColor) }} aria-hidden="true">
                            <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                              {hp.paths.map((d, idx) => (
                                <path key={idx} d={d} />
                              ))}
                            </g>
                          </svg>
                          <span className="ed-pill-hand-style">{h.name}</span>
                        </>
                      ) : (
                        h.name
                      )
                    })()
                  )}
                  className="ed-popover"
                  {...pillProps('hand')}
                >
                  <Panel.Section
                    title={selectedTextItem ? 'Selected text hand' : 'Cursive hand'}
                    aside={
                      phone && (
                        <>
                          <button type="button" className="ri-text-btn" onClick={handleNewTake}>
                            <RotateCw size={14} aria-hidden="true" />
                            New take
                          </button>
                          <button
                            type="button"
                            className="ri-text-btn"
                            onClick={() => {
                              setDiceSpin((k) => k + 1)
                              handleRandomHand()
                            }}
                          >
                            <Dices key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                            Random
                          </button>
                        </>
                      )
                    }
                  >
                    <div className="tool-pop-list">
                      {CURSIVE_HANDS.map((h) => {
                        const hp = WRITER_PREVIEWS[h.id]
                        return (
                          <button
                            key={h.id}
                            type="button"
                            className="tool-pop-item wet-hand-item"
                            aria-pressed={effectiveHandId === h.id && !fontBox}
                            onClick={() => handleSelectHand(h.id)}
                          >
                            {hp && (
                              <svg className="wet-hand-svg" viewBox={hp.viewBox} style={{ color: previewInk(effectiveInkColor) }} aria-hidden="true">
                                <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                                  {hp.paths.map((d, idx) => (
                                    <path key={idx} d={d} />
                                  ))}
                                </g>
                              </svg>
                            )}
                            <span>{h.name} · {h.desc}</span>
                          </button>
                        )
                      })}
                    </div>
                  </Panel.Section>
                  {!phone && (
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
                    triggerProps={{ title: `Letter size: ${effectiveFontSize}px`, disabled: fontBox }}
                    trigger={pill('Size', String(effectiveFontSize))}
                    className="ed-popover ed-popover-slim"
                    {...pillProps('size')}
                  >
                    <Panel.Section title={selectedTextItem ? 'Selected text size' : 'Letter size'}>
                    <label className="ri-slider">
                      <span className="ri-slider-labels">
                        <span>Size</span>
                        <span className="ri-slider-value">{effectiveFontSize}px</span>
                      </span>
                      <input
                        type="range"
                        min={MIN_SIZE}
                        max={MAX_SIZE}
                        step={2}
                        value={effectiveFontSize}
                        style={{ '--fill': sizeFill } as CSSProperties}
                        onChange={(e) => {
                          const nextSz = Number(e.target.value)
                          pushGesture('size')
                          if (selectedTextItem) {
                            updateTextLayer(selectedTextItem.id, { fontSize: nextSz, renderMode: 'cursive', font: 'hand' }, false, true)
                            return
                          }
                          lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, fontSize: nextSz }
                          setFontSize(nextSz)
                        }}
                      />
                    </label>
                    {!selectedTextItem && (
                      <button
                        type="button"
                        className="tool-pop-item cursive-fit"
                        aria-pressed={fontSize === null}
                        onClick={() => {
                          if (fontSize === null) return
                          pushHistory()
                          setFontSize(null)
                        }}
                      >
                        <Maximize2 size={13} aria-hidden="true" />
                        <span>Fit to paper</span>
                      </button>
                    )}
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
                    triggerProps={{ title: `Neatness: ${neatPct}%`, disabled: fontBox }}
                    trigger={pill('Neat', `${neatPct}%`)}
                    className="ed-popover ed-popover-slim"
                    {...pillProps('neat')}
                  >
                    <Panel.Section title={selectedTextItem ? 'Selected text neatness' : 'Neatness'}>
                    <label className="ri-slider">
                      <span className="ri-slider-labels">
                        <span>Loose to neat</span>
                        <span className="ri-slider-value">{neatPct}%</span>
                      </span>
                      <input
                        type="range"
                        min={0.08}
                        max={0.45}
                        step={0.01}
                        value={Math.round((0.53 - effectiveTemperature) * 100) / 100}
                        style={{ '--fill': flowFill } as CSSProperties}
                        onChange={(e) => {
                          const nextT = Math.round((0.53 - Number(e.target.value)) * 100) / 100
                          pushGesture('neat')
                          if (selectedTextItem) {
                            updateTextLayer(selectedTextItem.id, { temperature: nextT, renderMode: 'cursive', font: 'hand' }, false, true)
                            return
                          }
                          lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, temperature: nextT }
                          setTemperature(nextT)
                          triggerSynthesis(text, writer, nextT, seed, true)
                        }}
                      />
                    </label>
                    </Panel.Section>
                  </Popover>
                  <button
                    type="button"
                    className="ed-pill ed-pill-dice"
                    title="Try another cursive hand"
                    aria-label="Random hand"
                    disabled={fontBox}
                    onClick={() => {
                      setDiceSpin((k) => k + 1)
                      handleRandomHand()
                    }}
                  >
                    <Dices key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                  </button>
                  </>
                )}
                {fontDesk ? (
                  <FontAlignSlot data={fontData!} onPatch={patchFontBox} />
                ) : (
                  <Popover
                    label="Pen, nib and alignment"
                    triggerClassName="ed-pill ed-pill-pen"
                    triggerProps={{ disabled: fontBox }}
                    trigger={pill('Pen', CURSIVE_PEN_OPTIONS.find((p) => p.value === effectivePenType)?.label ?? 'Fountain')}
                    className="ed-popover"
                    {...pillProps('pen')}
                  >
                    <Panel.Section title="Pen nib">
                      <ChipTrack
                        label="Pen nib"
                        className="ri-full-track"
                        value={effectivePenType}
                        options={CURSIVE_PEN_OPTIONS}
                        onChange={(nextPen) => {
                          if (selectedTextItem) {
                            updateTextLayer(selectedTextItem.id, { penType: nextPen }, true)
                          } else if (nextPen !== penType) {
                            lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, penType: nextPen }
                            pushHistory()
                            setPenType(nextPen)
                          }
                        }}
                      />
                    </Panel.Section>
                    <Panel.Section title={selectedTextItem ? 'Selected text nib & layout' : 'Nib & layout'}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                        {!selectedTextItem && (
                          <div className="ri-field">
                            <span>Alignment</span>
                            <div className="cursive-align-row">
                              <button
                                type="button"
                                className="tool-pop-item"
                                aria-pressed={align === 'left'}
                                onClick={() => changeAlign('left')}
                              >
                                <AlignLeft size={13} aria-hidden="true" />
                                <span>Left</span>
                              </button>
                              <button
                                type="button"
                                className="tool-pop-item"
                                aria-pressed={align === 'center'}
                                onClick={() => changeAlign('center')}
                              >
                                <AlignCenter size={13} aria-hidden="true" />
                                <span>Center</span>
                              </button>
                            </div>
                          </div>
                        )}

                        <label className="ri-slider">
                          <span className="ri-slider-labels">
                            <span>Nib thickness</span>
                            <span className="ri-slider-value">{effectiveStrokeWidth.toFixed(1)}px</span>
                          </span>
                          <input
                            type="range"
                            min={1.1}
                            max={3.2}
                            step={0.1}
                            value={effectiveStrokeWidth}
                            style={{ '--fill': widthFill } as CSSProperties}
                            onChange={(e) => {
                              const nextW = Number(e.target.value)
                              pushGesture('nib')
                              if (selectedTextItem) {
                                updateTextLayer(selectedTextItem.id, { strokeWidth: nextW, renderMode: 'cursive', font: 'hand' }, false, true)
                                return
                              }
                              lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, strokeWidth: nextW }
                              setStrokeWidth(nextW)
                            }}
                          />
                        </label>
                      </div>
                    </Panel.Section>
                  </Popover>
                )}

                <Popover
                  label="Ink color"
                  triggerClassName="ed-pill ed-pill-ink"
                  triggerProps={{ title: `Ink: ${inkName(effectiveInkColor)}` }}
                  trigger={pill(
                    'Ink',
                    <>
                      <span className="ed-pill-dot" style={{ background: effectiveInkColor }} aria-hidden="true" />
                      {inkName(effectiveInkColor)}
                    </>
                  )}
                  className="ed-popover"
                  {...pillProps('ink')}
                >
                  <Panel.Section title="Ink color" aside={inkName(effectiveInkColor)}>
                    <div className="ri-swatches">
                      {INK_PRESETS.map((p) => (
                        <Swatch
                          key={p.id}
                          label={p.name}
                          ink={p.id}
                          color={p.color}
                          selected={effectiveInkColor.toLowerCase() === p.color.toLowerCase()}
                          onClick={() => {
                            if (selectedTextItem) {
                              updateTextLayer(selectedTextItem.id, { color: p.color }, true)
                            } else changeInk(p.color)
                          }}
                        />
                      ))}
                      <label className="ri-swatch-custom" title="Custom ink color">
                        <input
                          type="color"
                          aria-label="Custom ink color"
                          value={effectiveInkColor}
                          onChange={(e) => {
                            pushGesture('ink')
                            if (selectedTextItem) updateTextLayer(selectedTextItem.id, { color: e.target.value }, false, true)
                            else {
                              lastUsedTextStyleRef.current = { ...lastUsedTextStyleRef.current, inkColor: e.target.value }
                              setInkColor(e.target.value)
                            }
                          }}
                        />
                      </label>
                    </div>
                    <ColorPickerBar
                      color={effectiveInkColor}
                      onChange={(hex) => {
                        if (selectedTextItem) {
                          updateTextLayer(selectedTextItem.id, { color: hex }, true)
                        } else changeInk(hex)
                      }}
                    />
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Paper backdrop"
                  triggerClassName="ed-pill ed-pill-paper"
                  triggerProps={{ title: `Paper: ${bgMode === 'photo' ? 'Photo' : bgObj.label}` }}
                  trigger={pill('Paper', bgMode === 'photo' ? 'Photo' : bgObj.label)}
                  className="ed-popover"
                  {...pillProps('paper')}
                >
                  <Panel.Section title="Paper &amp; background">
                    <div className="tool-pop-list">
                      {CURSIVE_BACKGROUNDS.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={bgMode === b.id}
                          onClick={() => {
                            if (b.id === bgMode) return
                            pushHistory()
                            setBgMode(b.id)
                          }}
                        >
                          <span className="tool-pop-dot" style={{ background: b.hex }} />
                          <span>{b.label}</span>
                          {bgMode === b.id && <Check size={12} style={{ marginLeft: 'auto', flex: 'none' }} />}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="tool-pop-item"
                        aria-pressed={bgMode === 'photo'}
                        onClick={() => bgFileRef.current?.click()}
                      >
                        <ImagePlus size={13} aria-hidden="true" />
                        <span>{bgPhoto ? 'Replace photo' : 'Upload photo'}</span>
                        {bgMode === 'photo' && <Check size={12} style={{ marginLeft: 'auto', flex: 'none' }} />}
                      </button>
                      {bgPhoto && (
                        <>
                          <button
                            type="button"
                            className="tool-pop-item"
                            onClick={() => {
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
                  onPointerDownCapture={() => {
                    // Canvas drags cancel the browser's own blur, so keys would stay with the side textarea.
                    if (document.activeElement instanceof HTMLTextAreaElement) document.activeElement.blur()
                  }}
                >
                  <div
                    ref={cardRef}
                    className={`cursive-stage-card bg-${bgMode}`}
                    style={{ '--zoom': zoom, '--aspect': SVG_W / geometry.svgHeight } as CSSProperties}
                    onClick={(e) => {
                      e.stopPropagation()
                      const behind = bgMode === 'photo' && bgPhoto ? 'bg' : null
                      if (!svgBox || !cardRef.current) {
                        setSelectedId(behind)
                        return
                      }
                      const rect = cardRef.current.getBoundingClientRect()
                      const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                      const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
                      const baseCx = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100
                      const baseCy = ((svgBox.y + svgBox.h / 2) / geometry.svgHeight) * 100
                      const hw = ((svgBox.w / SVG_W) * 100 * inkTransform.scale) / 2
                      const hh = ((svgBox.h / geometry.svgHeight) * 100 * inkTransform.scale) / 2
                      const cx = baseCx + inkTransform.dxPct
                      const cy = baseCy + inkTransform.dyPct
                      const inBox = xPct >= cx - hw - 6 && xPct <= cx + hw + 6 && yPct >= cy - hh - 6 && yPct <= cy + hh + 6
                      setSelectedId(inBox ? 'ink' : behind)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setSelectedId('ink')
                      setEditingTextId('ink')
                    }}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes(TEXT_DRAG_MIME)) {
                        e.preventDefault()
                        e.dataTransfer.dropEffect = 'copy'
                      }
                    }}
                    onDrop={(e) => {
                      if (!e.dataTransfer.types.includes(TEXT_DRAG_MIME) || !cardRef.current) return
                      e.preventDefault()
                      const rect = cardRef.current.getBoundingClientRect()
                      const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                      const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
                      handleAddTextLayer({ xPct, yPct })
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault()
                      e.stopPropagation()
                      const rect = cardRef.current?.getBoundingClientRect()
                      const xPct = rect ? ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100 : 50
                      const yPct = rect ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100 : 50
                      let targetId: 'ink' | string | null = null
                      for (let k = images.length - 1; k >= 0; k--) {
                        const im = images[k]
                        if (im.hidden) continue
                        const approxH =
                          im.widthPct *
                          (im.naturalHeight / Math.max(1, im.naturalWidth)) *
                          (SVG_W / Math.max(1, geometry.svgHeight))
                        if (
                          Math.abs(xPct - im.xPct) <= im.widthPct / 2 + 2 &&
                          Math.abs(yPct - im.yPct) <= approxH / 2 + 3
                        ) {
                          targetId = im.id
                          break
                        }
                      }
                      if (!targetId && svgBox) {
                        const baseCx = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100
                        const baseCy = ((svgBox.y + svgBox.h / 2) / geometry.svgHeight) * 100
                        const hw = ((svgBox.w / SVG_W) * 100 * inkTransform.scale) / 2
                        const hh = ((svgBox.h / geometry.svgHeight) * 100 * inkTransform.scale) / 2
                        const cx = baseCx + inkTransform.dxPct
                        const cy = baseCy + inkTransform.dyPct
                        if (xPct >= cx - hw - 5 && xPct <= cx + hw + 5 && yPct >= cy - hh - 5 && yPct <= cy + hh + 5) {
                          targetId = 'ink'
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
                    <div className="stage-clip">
                    {bgMode === 'photo' && bgPhoto && (
                      <BgPhotoLayer photo={bgPhoto} />
                    )}

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'behind')
                      .map((im) => (
                        <CroppedOverlayImage
                          key={im.id}
                          item={im}
                          isCropping={selectedId === im.id && croppingId === im.id}
                          isEditingText={editingTextId === im.id || (textWidthDrag?.id === im.id && Boolean(textWidthDrag.ink))}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(im.id)
                            if (im.kind === 'text') setEditingTextId(im.id)
                            else setCroppingId(im.id)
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

                    <svg
                      ref={svgRef}
                      viewBox={`0 0 ${SVG_W} ${geometry.svgHeight}`}
                      className="cursive-stage-svg"
                      style={{ position: 'relative', zIndex: 2 }}
                      role="img"
                      aria-label={text ? `Cursive handwriting preview: ${text}` : 'Cursive preview canvas'}
                    >
                    <defs>
                      <filter id={PEN_FILTER_IDS.pencil} x="-10%" y="-10%" width="120%" height="120%">
                        <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="7" result="grain" />
                        <feColorMatrix
                          in="grain"
                          type="matrix"
                          values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -0.3"
                          result="tooth"
                        />
                        <feComposite in="SourceGraphic" in2="tooth" operator="in" />
                      </filter>
                    </defs>

                    {(bgMode === 'cream' || bgMode === 'parchment') && (
                      <rect
                        x={14}
                        y={14}
                        width={SVG_W - 28}
                        height={geometry.svgHeight - 28}
                        fill="none"
                        stroke={bgMode === 'cream' ? '#9A6B2F' : '#7C582B'}
                        strokeOpacity={bgMode === 'cream' ? 0.22 : 0.28}
                        strokeWidth={1}
                      />
                    )}

                    {bgMode === 'ruled' &&
                      geometry.ruleYs.map((ry, idx) => (
                        <line key={idx} x1={28} y1={ry} x2={SVG_W - 28} y2={ry} stroke="#D6E2EE" strokeWidth={1} />
                      ))}

                    {errMsg && !sliced.paths.length && (
                      <text className="sheet-wait" x={SVG_W / 2} y={geometry.svgHeight / 2} textAnchor="middle">
                        {errMsg}
                      </text>
                    )}

                    {busy && !sliced.paths.length && !errMsg && text.trim() && (
                      <g className="sheet-ink-shimmer" aria-hidden="true">
                        {[0.58, 0.72, 0.44].slice(0, Math.min(3, Math.max(1, lineCount))).map((ratio, idx, arr) => {
                          const w = Math.round(INNER_W * ratio)
                          const totalH = arr.length * 28
                          const startY = geometry.svgHeight / 2 - totalH / 2
                          return (
                            <rect
                              key={idx}
                              className="sheet-shimmer-bar"
                              x={align === 'center' ? (SVG_W - w) / 2 : PAD_X}
                              y={startY + idx * 28}
                              width={w}
                              height={9}
                              rx={4.5}
                              fill={inkColor}
                              style={{ animationDelay: `${idx * 150}ms` }}
                            />
                          )
                        })}
                      </g>
                    )}

                    {!inkHidden && (() => {
                      const pivX = svgBox ? svgBox.x + svgBox.w / 2 : SVG_W / 2
                      const pivY = svgBox ? svgBox.y + svgBox.h / 2 : geometry.svgHeight / 2
                      const dxSvg = (inkTransform.dxPct / 100) * SVG_W
                      const dySvg = (inkTransform.dyPct / 100) * geometry.svgHeight
                      const hasT =
                        Math.abs(dxSvg) > 0.01 ||
                        Math.abs(dySvg) > 0.01 ||
                        Math.abs(inkTransform.scale - 1) > 0.001 ||
                        Math.abs(inkTransform.rotation) > 0.01
                      const gTransform = hasT
                        ? `translate(${pivX + dxSvg} ${pivY + dySvg}) rotate(${inkTransform.rotation}) scale(${inkTransform.scale}) translate(${-pivX} ${-pivY})`
                        : undefined
                      const gOpacity = ((groupAttrs.opacity as number | undefined) ?? 1) * inkTransform.opacity
                      return (
                        <g {...groupAttrs} transform={gTransform} opacity={gOpacity}>
                          {sliced.paths.map((d, idx) => (
                            <path key={idx} d={d} />
                          ))}
                          {sliced.penTip && (
                            <circle cx={sliced.penTip[0]} cy={sliced.penTip[1]} r={3.6} fill="var(--color-accent)" opacity={0.9} />
                          )}
                        </g>
                      )
                    })()}
                  </svg>

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'front')
                      .map((im) => (
                        <CroppedOverlayImage
                          key={im.id}
                          item={im}
                          isCropping={selectedId === im.id && croppingId === im.id}
                          isEditingText={editingTextId === im.id || (textWidthDrag?.id === im.id && Boolean(textWidthDrag.ink))}
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(im.id)
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(im.id)
                            if (im.kind === 'text') setEditingTextId(im.id)
                            else setCroppingId(im.id)
                          }}
                        />
                      ))}
                    </div>

                    {snapGuides.x !== null && <div className="canva-snap-x" style={{ left: `${snapGuides.x}%` }} aria-hidden="true" />}
                    {snapGuides.y !== null && <div className="canva-snap-y" style={{ top: `${snapGuides.y}%` }} aria-hidden="true" />}

                    {multi.overlay}
                    {multi.count > 0 && (
                      <StageBar dock={barDock} label={`${multi.count} items`} onDone={multi.clear}>
                        <MultiSelectActions multi={multi} className="canva-float-btn" />
                      </StageBar>
                    )}

                    {selectedId === 'ink' &&
                      !inkHidden &&
                      svgBox &&
                      (() => {
                        const baseCxPct = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100
                        const baseCyPct = ((svgBox.y + svgBox.h / 2) / geometry.svgHeight) * 100
                        const baseWPct = (svgBox.w / SVG_W) * 100
                        const baseHPct = (svgBox.h / geometry.svgHeight) * 100
                        const cxPct = textWidthDrag?.id === 'ink' ? textWidthDrag.cxPct : baseCxPct + inkTransform.dxPct
                        const cyPct = baseCyPct + inkTransform.dyPct
                        const wPct = textWidthDrag?.id === 'ink' ? textWidthDrag.wPct : baseWPct * inkTransform.scale
                        const hPct = baseHPct * inkTransform.scale
                        const isDirty =
                          Math.abs(inkTransform.dxPct) > 0.05 ||
                          Math.abs(inkTransform.dyPct) > 0.05 ||
                          Math.abs(inkTransform.scale - 1) > 0.01 ||
                          Math.abs(inkTransform.rotation) > 0.1 ||
                          inkTransform.opacity < 0.99

                        const stageAspect = SVG_W / Math.max(1, geometry.svgHeight)
                        const collectPeerBoxes = (excludeId: string): SnapBox[] => {
                          const peers: SnapBox[] = []
                          for (const im of images) {
                            if (im.hidden || im.id === excludeId) continue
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
                          return peers
                        }

                        const startInkDrag = (
                          ev: React.PointerEvent,
                          mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate' | 'width-w' | 'width-e'
                        ) => {
                          if (ev.button !== 0 || !cardRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const rect = cardRef.current.getBoundingClientRect()
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startT = { ...inkTransform }
                          const curCxPct = baseCxPct + startT.dxPct
                          const curCyPct = baseCyPct + startT.dyPct
                          const curWPct = baseWPct * startT.scale
                          const curHPct = baseHPct * startT.scale
                          const peers = collectPeerBoxes('ink')
                          const anchorLeft = curCxPct - curWPct / 2
                          const anchorRight = curCxPct + curWPct / 2
                          // Writing made smaller with a corner is really smaller letters: count it as Size, so a line can
                          // use the whole page again when the box is widened.
                          const shownSize = geometry.fontSize * startT.scale
                          const widthSize = Math.max(MIN_SIZE, Math.round(startT.scale < 1 ? shownSize : geometry.fontSize))
                          const widthScale = shownSize / widthSize
                          const minWrapPx = mode === 'width-e' || mode === 'width-w' ? longestWordPx(ink.items, widthSize) : 0

                          const cornerAnchorX =
                            mode === 'nw' || mode === 'sw' ? curCxPct + curWPct / 2 : curCxPct - curWPct / 2
                          const cornerAnchorY =
                            mode === 'nw' || mode === 'ne' ? curCyPct + curHPct / 2 : curCyPct - curHPct / 2
                          const boxAr = curWPct / Math.max(0.01, (curHPct / stageAspect))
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
                                dxPct: snapped.cx - baseCxPct,
                                dyPct: snapped.cy - baseCyPct,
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
                                minW: Math.max(6, baseWPct * 0.35),
                                maxW: Math.min(98, baseWPct * 3.0),
                                peers,
                                disabled: m.altKey,
                              })
                              setSnapGuides({ x: snapped.guideX, y: snapped.guideY })
                              const nextScale = Math.max(0.35, Math.min(3.0, snapped.widthPct / Math.max(0.5, baseWPct)))
                              setInkTransform((prev) => ({
                                ...prev,
                                scale: nextScale,
                                dxPct: snapped.cx - baseCxPct,
                                dyPct: snapped.cy - baseCyPct,
                              }))
                            } else if (mode === 'width-e' || mode === 'width-w') {
                              const dxPct = ((m.clientX - startClientX) / Math.max(1, rect.width)) * 100
                              const side = mode === 'width-e' ? 'e' : 'w'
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
                              // The words re-wrap under the mouse; the other side and the middle height stay put.
                              const wrapWidthPx = Math.ceil(
                                Math.max(120, minWrapPx, Math.min(SVG_W - 24, ((nw / 100) * SVG_W) / widthScale))
                              )
                              const g = pageGeometry({ items: ink.items, text: ink.text, fontSize: widthSize, wrapWidthPx, align, bgMode, bgPhoto })
                              const b = computeStrokeBounds(g.alignedStrokes, 16)
                              if (!b) return
                              const inkW = (b.w / SVG_W) * 100 * widthScale
                              const boxW = Math.max(nw, inkW)
                              const sign = side === 'e' ? 1 : -1
                              setTextWidthDrag({ id: 'ink', cxPct: fixedEdge + (sign * boxW) / 2, wPct: boxW })
                              setFontSize(widthSize)
                              setMainWrapWidthPx(wrapWidthPx)
                              setInkTransform((prev) => ({
                                ...prev,
                                scale: widthScale,
                                dxPct: fixedEdge + (sign * inkW) / 2 - ((b.x + b.w / 2) / SVG_W) * 100,
                                dyPct: curCyPct - ((b.y + b.h / 2) / g.svgHeight) * 100,
                              }))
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
                                const rect = cardRef.current?.getBoundingClientRect()
                                const xPct = rect ? ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100 : cxPct
                                const yPct = rect ? ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100 : cyPct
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
                              {(['w', 'e'] as const).map((edge) => (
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
                              <button type="button" className="canva-float-btn" onClick={() => setEditingTextId('ink')}>
                                <BarIcon icon={Pencil} />
                                Edit
                              </button>
                              <ItemStyle />
                              {phone && text.trim() && (
                                <FontPicker data={mainTextData} handLabel="Cursive" onHand={() => {}} onFont={mainToFontBox} />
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
                                  style={{ '--fill': `${((inkTransform.opacity - 0.2) / 0.8) * 100}%` } as CSSProperties}
                                  onChange={(e) => {
                                    pushGesture('opacity')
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
                                  aria-label="Delete text"
                                  onClick={() => deleteMainInk()}
                                >
                                  <Trash2 size={13} />
                                </button>
                              </ItemQuick>
                            </StageBar>
                          </>
                        )
                      })()}

                    {selectedId &&
                      selectedId !== 'ink' &&
                      (() => {
                        const imgItem = images.find((im) => im.id === selectedId)
                        if (!imgItem) return null

                        const croppingImg = imgItem.kind !== 'text' && croppingId === imgItem.id
                        const stageAspect = SVG_W / Math.max(1, geometry.svgHeight)
                        const croppedAR =
                          imgItem.kind === 'text'
                            ? imgItem.naturalWidth / Math.max(1, imgItem.naturalHeight)
                            : getCroppedAspect(imgItem.naturalWidth, imgItem.naturalHeight, imgItem.crop)
                        const boxWPct = textWidthDrag?.id === imgItem.id ? textWidthDrag.wPct : imgItem.widthPct
                        const boxCxPct = textWidthDrag?.id === imgItem.id ? textWidthDrag.cxPct : imgItem.xPct
                        const boxHPct = (textWidthDrag?.id === imgItem.id && textWidthDrag.hPct) || (imgItem.widthPct * stageAspect) / Math.max(0.05, croppedAR)

                        const collectPeers = (): SnapBox[] => {
                          const peers: SnapBox[] = []
                          if (svgBox && !inkHidden && text.trim()) {
                            const ix = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100 + inkTransform.dxPct
                            const iy = ((svgBox.y + svgBox.h / 2) / geometry.svgHeight) * 100 + inkTransform.dyPct
                            const iw = (svgBox.w / SVG_W) * 100 * inkTransform.scale
                            const ih = (svgBox.h / geometry.svgHeight) * 100 * inkTransform.scale
                            peers.push({ cx: ix, cy: iy, left: ix - iw / 2, right: ix + iw / 2, top: iy - ih / 2, bottom: iy + ih / 2 })
                          }
                          for (const im of images) {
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
                          return peers
                        }

                        const startImgDrag = (
                          ev: React.PointerEvent,
                          mode: 'move' | 'nw' | 'ne' | 'sw' | 'se' | 'rotate' | 'crop-pan' | 'crop-n' | 'crop-s' | 'crop-e' | 'crop-w' | 'width-e' | 'width-w'
                        ) => {
                          if (ev.button !== 0 || !cardRef.current) return
                          ev.preventDefault()
                          ev.stopPropagation()
                          const rect = cardRef.current.getBoundingClientRect()
                          const startSnap = captureCanvasSnapshot()
                          let moved = false
                          const startClientX = ev.clientX
                          const startClientY = ev.clientY
                          const startItem = { ...imgItem, crop: imgItem.crop ? { ...imgItem.crop } : undefined }
                          const startH = (startItem.widthPct * stageAspect) / Math.max(0.05, croppedAR)
                          const peers = collectPeers()
                          const anchorLeft = startItem.xPct - startItem.widthPct / 2
                          const anchorRight = startItem.xPct + startItem.widthPct / 2
                          // How big a unit of this box's own layout is on the sheet right now.
                          const wrapNow =
                            mode === 'width-e' || mode === 'width-w' ? reflowFloatingText(imgItem, imgItem.textData?.wrapWidthPx ?? 520) : null
                          const pctPerPx = wrapNow ? startItem.widthPct / wrapNow.reflow.w : 1
                          let latestWrapPx = 0
                          let latestCxPct = startItem.xPct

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
                                prev.map((x) => (x.id === imgItem.id ? { ...x, xPct: snapped.cx, yPct: snapped.cy } : x))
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
                              const fit = wrapNow ? reflowFloatingText(imgItem, Math.min(1100, nw / pctPerPx)) : null
                              latestWrapPx = fit?.wrapPx ?? Math.max(140, (nw / Math.max(4, startItem.widthPct)) * (imgItem.textData?.wrapWidthPx ?? 520))
                              const drag = widthDragBox(imgItem.id, side, fixedEdge, nw, fit?.reflow ?? null, pctPerPx, pctPerPx * stageAspect)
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
                            // The preview stays up until the re-wrapped picture is ready, or the old one would flash in between.
                            if (!moved || !wrapNow) setTextWidthDrag(null)
                            if (moved) {
                              pushHistory(startSnap)
                              if ((mode === 'width-e' || mode === 'width-w') && imgItem.kind === 'text' && imgItem.textData) {
                                canvasStateRef.current.images = canvasStateRef.current.images.map((x) =>
                                  x.id === imgItem.id ? { ...x, xPct: latestCxPct } : x
                                )
                                updateTextLayer(
                                  imgItem.id,
                                  { wrapWidthPx: Math.min(1100, Math.ceil(latestWrapPx)), renderMode: 'cursive', font: 'hand' },
                                  false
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
                                if (imgItem.kind === 'text') setEditingTextId(imgItem.id)
                                else setCroppingId(imgItem.id)
                              }}
                              onContextMenu={(e) => {
                                e.preventDefault()
                                e.stopPropagation()
                                const rect = cardRef.current?.getBoundingClientRect()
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
                              {imgItem.kind !== 'text' ? (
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
                              ) : imgItem.textData?.renderMode === 'font' ? null : (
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
                                  {/* On desktop the fonts are in the top bar. */}
                                  {phone && (
                                    <FontPicker
                                      key={imgItem.id}
                                      data={imgItem.textData}
                                      handLabel="Cursive"
                                      onHand={() => updateTextLayer(imgItem.id, { renderMode: 'cursive', font: 'hand' }, true)}
                                      onFont={(font) => updateTextLayer(imgItem.id, { renderMode: 'font', font }, true)}
                                    />
                                  )}
                                  {phone && imgItem.textData.renderMode === 'font' && (
                                    <FontPhoneTools data={imgItem.textData} onPatch={(patch) => updateTextLayer(imgItem.id, patch, true)} />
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
                              {phone && imgItem.textData?.renderMode === 'font' && (
                                <FontSizeBar widthPct={imgItem.widthPct} naturalWidth={imgItem.naturalWidth} onWidth={(w) => sizeFontBox(imgItem.id, w)} />
                              )}
                              <label className="canva-float-btn" title="Image opacity">
                                <span className="canva-float-label">Opacity</span>
                                <input
                                  type="range"
                                  min={0.15}
                                  max={1}
                                  step={0.05}
                                  value={imgItem.opacity}
                                  aria-label="Image opacity"
                                  className="float-range"
                                  style={{ '--fill': `${((imgItem.opacity - 0.15) / 0.85) * 100}%` } as CSSProperties}
                                  onChange={(e) => {
                                    pushGesture('opacity')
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
                                  aria-label="Delete image"
                                  onClick={() => {
                                    pushHistory()
                                    setImages((prev) => prev.filter((x) => x.id !== imgItem.id))
                                    setSelectedId(null)
                                  }}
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
                              style={{ '--fill': `${((bgOp - 0.1) / 0.9) * 100}%` } as CSSProperties}
                              onChange={(e) => {
                                pushGesture('bg-opacity')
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
                              style={{ '--fill': `${((bgBright - 0.4) / 0.9) * 100}%` } as CSSProperties}
                              onChange={(e) => {
                                pushGesture('bg-brightness')
                                const nextBr = Number(e.target.value)
                                setBgPhoto((cur) => (cur ? { ...cur, brightness: nextBr } : cur))
                              }}
                            />
                            <span className="canva-float-value">{Math.round(bgBright * 100)}%</span>
                          </label>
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
                              style={{ '--fill': `${(bgPhoto.blur ?? 0) * 100}%` } as CSSProperties}
                              onChange={(e) => {
                                pushGesture('bg-blur')
                                const nextBlur = Number(e.target.value)
                                setBgPhoto((cur) => (cur ? { ...cur, blur: nextBlur } : cur))
                              }}
                            />
                            <span className="canva-float-value">{Math.round((bgPhoto.blur ?? 0) * 100)}%</span>
                          </label>
                          <button
                            type="button"
                            className="canva-float-btn"
                            onClick={handleDetachBgPhoto}
                          >
                            <BarIcon icon={ImageDown} />
                            Detach to image
                          </button>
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
                    hasInk: Boolean(text.trim()),
                    inkLabel: 'Cursive Ink',
                    inkHidden,
                  })}
                  backgroundLabel={bgMode === 'photo' ? 'Photo' : bgObj.label}
                  backgroundEditable={bgMode === 'photo' && Boolean(bgPhoto)}
                  backgroundSelected={selectedId === 'bg'}
                  onSelectBackground={() => setSelectedId('bg')}
                  onSelect={(id) => setSelectedId(id)}
                  onMoveUp={(id) => {
                    pushHistory()
                    setImages((prev) => moveImageInkLayer(prev, id, 'up'))
                  }}
                  onMoveDown={(id) => {
                    pushHistory()
                    setImages((prev) => moveImageInkLayer(prev, id, 'down'))
                  }}
                  onReorder={(fromId, toIndex) => {
                    pushHistory()
                    setImages((prev) => reorderImageInkLayers(prev, Boolean(text.trim()), fromId, toIndex))
                  }}
                  onToggleHide={(id) => {
                    pushHistory()
                    if (id === 'ink') {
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
                    pushHistory()
                    setImages((prev) => prev.filter((im) => im.id !== id))
                    if (selectedId === id) setSelectedId(null)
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
                                  setSelectedId('ink')
                                  setEditingTextId('ink')
                                } else if (targetItem) {
                                  setSelectedId(targetItem.id)
                                  setEditingTextId(targetItem.id)
                                }
                              }}
                            >
                              <Pencil size={14} aria-hidden="true" />
                              <span>Edit</span>
                            </button>
                          ) : targetItem ? (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                setCtxMenu(null)
                                setSelectedId(targetItem.id)
                                setCroppingId(targetItem.id)
                              }}
                            >
                              <Crop size={14} aria-hidden="true" />
                              <span>Crop image</span>
                            </button>
                          ) : null}
                          {(ctxMenu.targetId === 'ink' || targetItem) && (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                const id = ctxMenu.targetId
                                setCtxMenu(null)
                                if (id) setSelectedId(id)
                                requestAnimationFrame(() => shortcutHandlersRef.current.duplicate())
                              }}
                            >
                              <Copy size={14} aria-hidden="true" />
                              <span>Duplicate</span>
                            </button>
                          )}
                          {(ctxMenu.targetId === 'ink' ||
                            (targetItem?.kind === 'text' && (targetItem.textData?.renderMode ?? 'cursive') !== 'font')) && (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                const id = ctxMenu.targetId
                                setCtxMenu(null)
                                if (id === 'ink') {
                                  const nextSeed = newSeed()
                                  pushHistory()
                                  setSeed(nextSeed)
                                  triggerSynthesis(text, writer, temperature, nextSeed, true)
                                } else if (targetItem) {
                                  updateTextLayer(
                                    targetItem.id,
                                    { seed: newSeed() },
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
                                  if (id === 'ink') {
                                    deleteMainInk()
                                  } else if (targetItem) {
                                    pushHistory()
                                    setImages((prev) => prev.filter((im) => im.id !== targetItem.id))
                                    if (selectedId === targetItem.id) setSelectedId(null)
                                  }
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
                                setSelectedId('bg')
                              }}
                            >
                              <SlidersHorizontal size={14} aria-hidden="true" />
                              <span>Edit background</span>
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
                  paperColor: pagePaper(k),
                  thumbUrl: p.thumbUrl,
                  hasText: k === activePageIdx ? Boolean(text.trim()) : Boolean(p.text.trim()),
                  overlayCount: k === activePageIdx ? images.length : p.images.length,
                }))}
                activeIndex={activePageIdx}
                onSelect={slideToPage}
                onAddPage={handleAddPage}
                onDuplicatePage={handleDuplicatePage}
                onDeletePage={handleDeletePage}
              />
              </SheetPanel>
              </div>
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
                        overlayFileRef.current?.click()
                      }}
                    >
                      <ImagePlus aria-hidden="true" />
                      Image
                    </button>
                  </div>
                </SheetPanel>
              )}
            </section>
          </div>
          </Dock>
        </section>
      </div>
    </div>
  )
}
