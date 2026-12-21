import { SpeedButton, speedMultiplier, DEFAULT_SPEED, type SpeedId } from './ui/SpeedButton'
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import {
  AlignCenter,
  AlignLeft,
  ArrowDownToLine,
  ArrowRight,
  ArrowUpToLine,
  Check,
  ChevronDown,
  Copy,
  Crop,
  Dices,
  Download,
  Droplets,
  FileCode2,
  FileDown,
  ImagePlus,
  Maximize2,
  MoreHorizontal,
  PenTool,
  Pencil,
  Redo2,
  RotateCw,
  Trash2,
  Type,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { SheetZoom } from './ui/SheetZoom'
import { StudioPageRail } from './ui/StudioPageRail'
import { ToolButton } from './ui/ToolButton'
import { ColorPickerBar } from './ui/ColorPickerBar'
import { CroppedOverlayImage } from './ui/CroppedOverlayImage'
import {
  DEFAULT_IMAGE_CROP,
  DEFAULT_INK_TRANSFORM,
  TEXT_DRAG_MIME,
  buildImageInkLayers,
  computeCroppedItemDrag,
  getCroppedAspect,
  hasImageCrop,
  moveImageInkLayer,
  normalizeImageCrop,
  readImageFileAsDataUrl,
  renderTextLayerDataUrl,
  reorderImageInkLayers,
  snapAngle,
  snapCenterPct,
  type CanvasImageItem,
  type CanvasTextData,
  type InkTransform,
  EMPTY_TEXT_SRC,
} from '../utils/canvasOverlays'
import { LayersPopover } from './ui/LayersPopover'
import { INK_PRESETS } from '../data/templates'
import { WRITER_PREVIEWS } from '../data/writerPreviews'
import { penEngine } from '../engine/engineClient'
import type { PenType, WordItem } from '../types/letter'
import { PEN_FILTER_IDS, penGroupAttrs, penLook, slicePenStrokes } from '../utils/penTypes'
import { LINE_HEIGHT_UNITS, layoutHandwritingBlock, leadingIndentSpaces, type StrokePolyline } from '../utils/strokeLayout'
import { PEN_OPTIONS, inkName } from './EditorPanels'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'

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
type PopId = 'size' | 'neat' | 'hand' | 'pen' | 'ink' | 'paper' | 'download'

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

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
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

  let box = options.crop ? rawBox : { x: 0, y: 0, w: svgWidth, h: svgHeight }
  if (options.crop && hasTransform) {
    const rad = (t.rotation * Math.PI) / 180
    const cos = Math.cos(rad)
    const sin = Math.sin(rad)
    const corners = [
      [rawBox.x, rawBox.y],
      [rawBox.x + rawBox.w, rawBox.y],
      [rawBox.x, rawBox.y + rawBox.h],
      [rawBox.x + rawBox.w, rawBox.y + rawBox.h],
    ].map(([px, py]) => {
      const sx = (px - pivotX) * t.scale
      const sy = (py - pivotY) * t.scale
      return [pivotX + dxSvg + sx * cos - sy * sin, pivotY + dySvg + sx * sin + sy * cos]
    })
    const xs = corners.map((c) => c[0])
    const ys = corners.map((c) => c[1])
    const minX = Math.min(...xs)
    const minY = Math.min(...ys)
    box = {
      x: minX,
      y: minY,
      w: Math.max(40, Math.max(...xs) - minX),
      h: Math.max(32, Math.max(...ys) - minY),
    }
  }

  const clipDefs: string[] = []
  const bgPhotoXml =
    !options.crop && options.paperBg === 'photo' && options.bgPhotoSrc
      ? `<image href="${escapeXml(options.bgPhotoSrc)}" x="0" y="0" width="${svgWidth}" height="${svgHeight}" preserveAspectRatio="xMidYMid slice" />`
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
  const behindXml = !options.crop && options.images ? options.images.filter((i) => !i.hidden && i.zOrder === 'behind').map(renderOverlayXml).join('\n') : ''
  const frontXml = !options.crop && options.images ? options.images.filter((i) => !i.hidden && i.zOrder === 'front').map(renderOverlayXml).join('\n') : ''
  const pencilDef =
    effectivePen === 'pencil'
      ? `<filter id="${PEN_FILTER_IDS.pencil}" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="7" result="grain" /><feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -0.3" result="tooth" /><feComposite in="SourceGraphic" in2="tooth" operator="in" /></filter>`
      : ''
  const defsContent = `${pencilDef}${clipDefs.join('')}`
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

async function svgToPngBlob(svgText: string, viewW: number, viewH: number, targetLongEdge = 2000): Promise<Blob> {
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
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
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

async function svgToPngDataUrl(svg: string, viewW: number, viewH: number, targetLongEdge = 720): Promise<string> {
  const blob = await svgToPngBlob(svg, viewW, viewH, targetLongEdge)
  return await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error ?? new Error('PNG encode failed'))
    reader.readAsDataURL(blob)
  })
}

function computeCursiveStageGeometry(
  rawLayout: ReturnType<typeof layoutHandwritingBlock>,
  align: 'left' | 'center',
  fontSize: number,
  text: string,
  photoAspect?: number | null
) {
  const photoH = photoAspect
    ? Math.max(240, Math.min(1100, Math.round(SVG_W / Math.max(0.45, Math.min(2.4, photoAspect)))))
    : MIN_STAGE_H
  const svgHeight = Math.max(photoH, Math.ceil(rawLayout.height + PAD_Y * 2))
  const offsetY = Math.max(PAD_Y, (svgHeight - rawLayout.height) / 2)
  const strokes = rawLayout.strokes
  const lines = rawLayout.lines ?? []

  const lineMinX = new Map<number, number>()
  const lineMaxX = new Map<number, number>()
  strokes.forEach((poly, i) => {
    const ln = lines[i] ?? 0
    let lo = lineMinX.get(ln) ?? Infinity
    let hi = lineMaxX.get(ln) ?? -Infinity
    for (const [x] of poly) {
      if (x < lo) lo = x
      if (x > hi) hi = x
    }
    lineMinX.set(ln, lo)
    lineMaxX.set(ln, hi)
  })

  const alignedStrokes: StrokePolyline[] = strokes.map((poly, i) => {
    const ln = lines[i] ?? 0
    let shiftX = PAD_X
    if (align === 'center') {
      const lo = lineMinX.get(ln) ?? 0
      const hi = lineMaxX.get(ln) ?? INNER_W
      shiftX = PAD_X + (INNER_W - (hi - lo)) / 2 - lo
    }
    return poly.map(([x, y]) => [x + shiftX, y + offsetY])
  })

  const ruleCount = Math.max(3, rawLayout.lineCount || text.split('\n').length || 1)
  const stepPx = LINE_HEIGHT_UNITS * fontSize
  const ruleYs: number[] = []
  for (let k = 0; k < ruleCount; k++) {
    ruleYs.push(offsetY + (0.36 + k * LINE_HEIGHT_UNITS) * fontSize + 5)
  }

  return { svgHeight, alignedStrokes, ruleYs, stepPx, offsetY }
}

function buildThumbDataUrl(
  alignedStrokes: StrokePolyline[],
  svgHeight: number,
  inkColor: string,
  penType: PenType,
  strokeWidth: number,
  paperBg: BgMode,
  bgPhotoSrc: string | null,
  ruleYs: number[],
  inkTransform: InkTransform,
  images: CanvasImageItem[],
  inkHidden: boolean
): string | null {
  if (!alignedStrokes.length && !images.some((i) => !i.hidden)) return null
  const { svg } = buildCursiveSvg(alignedStrokes, SVG_W, svgHeight, inkColor, penType, strokeWidth, {
    paperBg: paperBg === 'checker' ? 'white' : paperBg,
    bgPhotoSrc,
    ruleYs,
    inkTransform,
    images,
    hideInk: inkHidden,
  })
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`
}

interface CursiveCanvasSnapshot {
  images: CanvasImageItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  selectedId: 'ink' | string | null
}

interface CursiveStudioPage {
  id: string
  text: string
  writer: string
  seed: number
  temperature: number
  fontSize: number
  align: 'left' | 'center'
  items: WordItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  bgMode: BgMode
  bgPhoto: { src: string; name: string; width: number; height: number } | null
  images: CanvasImageItem[]
  thumbUrl: string | null
}

export function CursiveStudio() {
  const [text, setText] = useState(DEFAULT_CURSIVE_TEXT)
  const [writer, setWriter] = useState('sam')
  const [inkColor, setInkColor] = useState(INK_PRESETS[0].color)
  const [penType, setPenType] = useState<PenType>('fountain')
  const [fontSize, setFontSize] = useState(72)
  const [temperature, setTemperature] = useState(0.2)
  const [strokeWidth, setStrokeWidth] = useState(1.7)
  const [speedId, setSpeedId] = useState<SpeedId>(DEFAULT_SPEED)
  const [exportRes, setExportRes] = useState<'hd' | '4k'>('hd')
  const [align, setAlign] = useState<'left' | 'center'>('center')
  const [bgMode, setBgMode] = useState<BgMode>('cream')
  const [seed, setSeed] = useState(() => Math.floor(Math.random() * 10000))
  const [items, setItems] = useState<WordItem[]>([])
  const [busy, setBusy] = useState(true)
  const [errMsg, setErrMsg] = useState<string | null>(null)
  const [revealed, setRevealed] = useState(0)
  const [tab, setTab] = useState<'text' | 'preview'>('preview')
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [copiedPng, setCopiedPng] = useState(false)
  const [docTitle, setDocTitle] = useState('Untitled')
  const [zoom, setZoom] = useState(1)
  const [selectedId, setSelectedId] = useState<'ink' | string | null>(null)
  const [editingTextId, setEditingTextId] = useState<string | null>(null)
  const [croppingId, setCroppingId] = useState<string | null>(null)
  const [inkTransform, setInkTransform] = useState<InkTransform>(DEFAULT_INK_TRANSFORM)
  const [inkHidden, setInkHidden] = useState(false)
  const [images, setImages] = useState<CanvasImageItem[]>([])
  const [bgPhoto, setBgPhoto] = useState<{ src: string; name: string; width: number; height: number } | null>(null)
  const [snapGuides, setSnapGuides] = useState<{ x: boolean; y: boolean }>({ x: false, y: false })
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null)
  const [diceSpin, setDiceSpin] = useState(0)
  const [historyVersion, setHistoryVersion] = useState(0)
  const [pages, setPages] = useState<CursiveStudioPage[]>(() => [
    {
      id: 'page-1',
      text: DEFAULT_CURSIVE_TEXT,
      writer: 'sam',
      seed: 1001,
      temperature: 0.2,
      fontSize: 72,
      align: 'center',
      items: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode: 'cream',
      bgPhoto: null,
      images: [],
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

  const moreRef = useRef<HTMLDivElement>(null)
  const svgRef = useRef<SVGSVGElement>(null)
  const stageScrollRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const overlayFileRef = useRef<HTMLInputElement>(null)
  const bgFileRef = useRef<HTMLInputElement>(null)
  const clickTimerRef = useRef<number | null>(null)
  const debounceRef = useRef<number | null>(null)
  const itemsRef = useRef<WordItem[]>([])
  const undoStackRef = useRef<CursiveCanvasSnapshot[]>([])
  const redoStackRef = useRef<CursiveCanvasSnapshot[]>([])
  const sliderSnapRef = useRef<CursiveCanvasSnapshot | null>(null)
  const floatGenRef = useRef<Record<string, number>>({})
  const floatTimersRef = useRef<Record<string, number>>({})
  const activeFloatIdsRef = useRef<Set<string>>(new Set())

  const zoomRef = useRef(zoom)
  zoomRef.current = zoom
  const clampZoom = (v: number) => Math.max(0.6, Math.min(2, Math.round(v * 100) / 100))

  const canvasStateRef = useRef({
    images,
    inkTransform,
    inkHidden,
    selectedId,
    hasInk: Boolean(text.trim()),
  })
  canvasStateRef.current = {
    images,
    inkTransform,
    inkHidden,
    selectedId,
    hasInk: Boolean(text.trim()),
  }

  const captureCanvasSnapshot = (): CursiveCanvasSnapshot => {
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

  const pushHistory = (snap: CursiveCanvasSnapshot = captureCanvasSnapshot()) => {
    undoStackRef.current = [...undoStackRef.current, snap].slice(-40)
    redoStackRef.current = []
    setHistoryVersion((v) => v + 1)
  }

  const restoreSnapshot = (snap: CursiveCanvasSnapshot) => {
    setEditingTextId(null)
    setCroppingId(null)
    setImages(
      snap.images.map((im) => ({
        ...im,
        textData: im.textData ? { ...im.textData } : undefined,
        crop: im.crop ? { ...im.crop } : undefined,
      }))
    )
    setInkTransform({ ...snap.inkTransform })
    setInkHidden(snap.inkHidden)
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

  const synthesizeCursiveOverlay = useCallback(
    (layerId: string, data: CanvasTextData) => {
      const clean = data.text.replace(/\r\n/g, '\n')
      const blockId = `float-${layerId}`
      penEngine.cancelBlockJobs(blockId)
      const gen = (floatGenRef.current[layerId] ?? 0) + 1
      floatGenRef.current[layerId] = gen
      if (!clean.trim()) return

      activeFloatIdsRef.current.add(layerId)
      const collected: WordItem[] = []
      const layerWriter = data.hand ?? writer
      const layerSeed = data.seed ?? seed
      const layerPen = (data.penType as PenType | undefined) ?? penType
      const layerStrokeW = data.strokeWidth ?? strokeWidth
      const layerTemp = data.temperature ?? temperature
      const layerFontSize = data.fontSize ?? fontSize

      penEngine.enqueueWrite({
        blockId,
        text: clean,
        writer: layerWriter,
        temperature: layerTemp,
        seed: layerSeed,
        onItem: (item) => {
          collected.push(item)
        },
        onDone: () => {
          activeFloatIdsRef.current.delete(layerId)
          if (floatGenRef.current[layerId] !== gen) return
          const indents = clean.split('\n').map(leadingIndentSpaces)
          const raw = layoutHandwritingBlock(collected, 520, layerFontSize, indents)
          if (!raw.strokes.length) return
          const { svg, width, height } = buildCursiveSvg(
            raw.strokes,
            520,
            Math.max(120, Math.ceil(raw.height + 48)),
            data.color,
            layerPen,
            layerStrokeW,
            { crop: true, tightCrop: true }
          )
          void svgToPngDataUrl(svg, width, height, 680).then((pngUrl) => {
            if (floatGenRef.current[layerId] !== gen || !pngUrl) return
            setImages((prev) =>
              prev.map((im) => {
                if (im.id !== layerId || im.kind !== 'text' || !im.textData) return im
                if ((im.textData.renderMode ?? 'cursive') === 'font') return im
                const wasPending = Boolean(im.textData.pending)
                const nextWPct = wasPending
                  ? Math.max(6, Math.min(58, Math.round((width / 520) * 58)))
                  : Math.max(5, Math.min(90, im.widthPct * (width / Math.max(1, im.naturalWidth))))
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
        },
        onError: () => {
          activeFloatIdsRef.current.delete(layerId)
        },
      })
    },
    [writer, temperature, seed, penType, strokeWidth]
  )

  const handleAddTextLayer = (at?: { xPct: number; yPct: number }) => {
    pushHistory()
    const layerId = `txt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    const curSel =
      selectedId && selectedId !== 'ink'
        ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
        : null
    const textData: CanvasTextData = {
      text: 'New text',
      color: curSel?.textData?.color ?? inkColor,
      font: 'hand',
      renderMode: 'cursive',
      hand: curSel?.textData?.hand ?? writer,
      penType: curSel?.textData?.penType ?? penType,
      strokeWidth,
      seed: Math.floor(Math.random() * 10000),
      pending: true,
    }
    const rendered = renderTextLayerDataUrl(textData)
    const widthPct = Math.max(10, Math.min(42, Math.round((rendered.width / 1200) * 100)))
    const item: CanvasImageItem = {
      id: layerId,
      kind: 'text',
      textData,
      name: 'New text',
      src: rendered.src,
      naturalWidth: rendered.width,
      naturalHeight: rendered.height,
      xPct: at ? Math.max(12, Math.min(88, at.xPct)) : 50,
      yPct: at ? Math.max(12, Math.min(88, at.yPct)) : 82,
      widthPct,
      rotation: 0,
      opacity: 1,
      zOrder: 'front',
      hidden: false,
    }
    setImages((prev) => [...prev, item])
    setSelectedId(item.id)
    setEditingTextId(null)
    setCroppingId(null)
    synthesizeCursiveOverlay(layerId, textData)
  }

  const updateTextLayer = (
    id: string,
    patch: Partial<CanvasTextData>,
    recordHistory = false,
    debounceSynthesis = false
  ) => {
    if (recordHistory) pushHistory()
    if (floatTimersRef.current[id]) {
      window.clearTimeout(floatTimersRef.current[id])
      delete floatTimersRef.current[id]
    }
    const existing = canvasStateRef.current.images.find((im) => im.id === id && im.kind === 'text' && im.textData)
    const nextCursiveData: CanvasTextData | null = existing?.textData
      ? { ...existing.textData, ...patch }
      : null
    setImages((prev) =>
      prev.map((im) => {
        if (im.id !== id || im.kind !== 'text' || !im.textData) return im
        const nextData: CanvasTextData = { ...im.textData, ...patch }
        const firstLine = nextData.text.trim().split('\n')[0] || 'Text'
        if (!nextData.text.trim()) return { ...im, name: firstLine, textData: nextData, src: EMPTY_TEXT_SRC }
        if ((nextData.renderMode ?? 'cursive') === 'font') {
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
    )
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

  const handleDuplicateSelected = () => {
    const cur = canvasStateRef.current
    if (!cur.selectedId || cur.selectedId === 'ink') return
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

  // Editing a text box happens in the side panel: move the cursor there and flash it once so it's easy to find.
  useEffect(() => {
    if (!editingTextId) return
    setEditingTextId(null)
    setTab('text')
    requestAnimationFrame(() => {
      const ta = textareaRef.current
      if (!ta) return
      ta.focus()
      ta.setSelectionRange(ta.value.length, ta.value.length)
      ta.classList.remove('is-flash')
      void ta.offsetWidth
      ta.classList.add('is-flash')
    })
  }, [editingTextId])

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

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: PointerEvent) => {
      if (moreRef.current && !moreRef.current.contains(e.target as Node)) setMoreOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMoreOpen(false)
    }
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [moreOpen])

  const runSynthesis = useCallback((nextText: string, nextWriter: string, nextTemp: number, nextSeed: number) => {
    const clean = nextText.replace(/\r\n/g, '\n')
    if (!clean.trim()) {
      penEngine.cancelBlockJobs('cursive-studio-main')
      itemsRef.current = []
      setItems([])
      setBusy(false)
      setErrMsg(null)
      return
    }
    itemsRef.current = []
    setItems([])
    setRevealed(0)
    setBusy(true)
    setErrMsg(null)
    penEngine.enqueueWrite({
      blockId: 'cursive-studio-main',
      text: clean,
      writer: nextWriter,
      temperature: nextTemp,
      seed: nextSeed,
      onItem: (item) => {
        itemsRef.current = [...itemsRef.current, item]
        setItems(itemsRef.current)
      },
      onDone: () => {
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

  useEffect(() => {
    runSynthesis(text, writer, temperature, seed)
    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      penEngine.cancelBlockJobs('cursive-studio-main')
      Object.values(floatTimersRef.current).forEach((t) => window.clearTimeout(t))
      floatTimersRef.current = {}
      activeFloatIdsRef.current.forEach((fid) => penEngine.cancelBlockJobs(`float-${fid}`))
      activeFloatIdsRef.current.clear()
    }
    // Mount once; explicit user controls invoke triggerSynthesis cleanly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const lineIndents = useMemo(() => text.split('\n').map(leadingIndentSpaces), [text])
  const rawLayout = useMemo(
    () => layoutHandwritingBlock(items, INNER_W, fontSize, lineIndents),
    [items, fontSize, lineIndents]
  )

  const photoAspect =
    bgMode === 'photo' && bgPhoto
      ? bgPhoto.width / Math.max(1, bgPhoto.height)
      : null

  const stageGeometry = useMemo(
    () => computeCursiveStageGeometry(rawLayout, align, fontSize, text, photoAspect),
    [rawLayout, align, fontSize, text, photoAspect]
  )

  const svgBox = useMemo(() => computeStrokeBounds(stageGeometry.alignedStrokes, 16), [stageGeometry.alignedStrokes])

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
    pushHistory()
    setImages((prev) => [...prev, item])
    setSelectedId(item.id)
  }

  const handleBgFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const loaded = await readImageFileAsDataUrl(file)
    setBgPhoto({ src: loaded.src, name: file.name, width: loaded.width, height: loaded.height })
    setBgMode('photo')
    setOpenPop(null)
  }

  // Smooth progressive pen stroke reveal
  useEffect(() => {
    const total = rawLayout.totalPoints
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
  }, [rawLayout.totalPoints, revealed, speedId])

  const sliced = useMemo(
    () => slicePenStrokes(stageGeometry.alignedStrokes, revealed, penType, strokeWidth),
    [stageGeometry.alignedStrokes, revealed, penType, strokeWidth]
  )
  const look = useMemo(() => penLook(penType, strokeWidth, inkColor), [penType, strokeWidth, inkColor])
  const groupAttrs = useMemo(() => penGroupAttrs(look), [look])

  const selectedTextItem =
    selectedId && selectedId !== 'ink'
      ? images.find((im) => im.id === selectedId && im.kind === 'text' && im.textData) ?? null
      : null
  void historyVersion
  const canUndo = undoStackRef.current.length > 0
  const canRedo = redoStackRef.current.length > 0
  const effectiveHandId = selectedTextItem?.textData?.hand ?? writer
  const effectivePenType = (selectedTextItem?.textData?.penType as PenType | undefined) ?? penType
  const effectiveInkColor = selectedTextItem?.textData?.color ?? inkColor
  const effectiveFontSize = selectedTextItem?.textData?.fontSize ?? fontSize
  const effectiveTemperature = selectedTextItem?.textData?.temperature ?? temperature
  const effectiveStrokeWidth = selectedTextItem?.textData?.strokeWidth ?? strokeWidth

  const handObj = CURSIVE_HANDS.find((h) => h.id === writer) ?? CURSIVE_HANDS[0]
  const bgObj = CURSIVE_BACKGROUNDS.find((b) => b.id === bgMode) ?? CURSIVE_BACKGROUNDS[0]
  const slug = useMemo(
    () =>
      (docTitle.trim() && docTitle.trim().toLowerCase() !== 'untitled' ? docTitle : text)
        .toLowerCase()
        .trim()
        .slice(0, 32)
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'tackii-cursive',
    [docTitle, text]
  )

  const handleReplay = () => {
    if (!rawLayout.totalPoints) return
    setRevealed(0)
  }

  const handleNewTake = () => {
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { seed: Math.floor(Math.random() * 10000) }, true)
      return
    }
    const nextSeed = Math.floor(Math.random() * 10000)
    setSeed(nextSeed)
    triggerSynthesis(text, writer, temperature, nextSeed, true)
  }

  const handleRandomHand = () => {
    const curId = effectiveHandId
    const pool = CURSIVE_HANDS.filter((h) => h.id !== curId)
    const pick = pool[Math.floor(Math.random() * pool.length)] ?? CURSIVE_HANDS[0]
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { hand: pick.id, renderMode: 'cursive', font: 'hand' }, true)
      return
    }
    setWriter(pick.id)
    triggerSynthesis(text, pick.id, temperature, seed, true)
  }

  const handleSelectHand = (id: string) => {
    if (selectedTextItem) {
      updateTextLayer(selectedTextItem.id, { hand: id, renderMode: 'cursive', font: 'hand' }, true)
      return
    }
    setWriter(id)
    triggerSynthesis(text, id, temperature, seed, true)
  }

  const captureCurrentPageSnapshot = (idx: number, curPages: CursiveStudioPage[]): CursiveStudioPage[] => {
    const thumbUrl = buildThumbDataUrl(
      stageGeometry.alignedStrokes,
      stageGeometry.svgHeight,
      inkColor,
      penType,
      strokeWidth,
      bgMode,
      bgPhoto?.src ?? null,
      stageGeometry.ruleYs,
      inkTransform,
      images,
      inkHidden
    )
    return curPages.map((p, k) =>
      k === idx
        ? {
            ...p,
            text,
            writer,
            seed,
            temperature,
            fontSize,
            align,
            items: [...items],
            inkTransform: { ...inkTransform },
            inkHidden,
            bgMode,
            bgPhoto: bgPhoto ? { ...bgPhoto } : null,
            images: images.map((im) => ({ ...im, textData: im.textData ? { ...im.textData } : undefined })),
            thumbUrl,
          }
        : p
    )
  }

  const loadSnapshotIntoWorkspace = (pg: CursiveStudioPage) => {
    penEngine.cancelBlockJobs('cursive-studio-main')
    Object.values(floatTimersRef.current).forEach((t) => window.clearTimeout(t))
    floatTimersRef.current = {}
    activeFloatIdsRef.current.forEach((fid) => penEngine.cancelBlockJobs(`float-${fid}`))
    activeFloatIdsRef.current.clear()
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    setSelectedId(null)
    setEditingTextId(null)
    setText(pg.text)
    setWriter(pg.writer)
    setSeed(pg.seed)
    setTemperature(pg.temperature)
    setFontSize(pg.fontSize)
    setAlign(pg.align)
    setBgMode(pg.bgMode)
    setBgPhoto(pg.bgPhoto ? { ...pg.bgPhoto } : null)
    setInkTransform({ ...pg.inkTransform })
    setInkHidden(pg.inkHidden)
    setImages(pg.images.map((im) => ({ ...im, textData: im.textData ? { ...im.textData } : undefined })))
    undoStackRef.current = []
    redoStackRef.current = []
    setHistoryVersion((v) => v + 1)
    if (pg.items.length > 0) {
      itemsRef.current = pg.items
      setItems(pg.items)
      setBusy(false)
      setErrMsg(null)
      setRevealed(1e9)
    } else if (pg.text.trim()) {
      runSynthesis(pg.text, pg.writer, pg.temperature, pg.seed)
    } else {
      itemsRef.current = []
      setItems([])
      setBusy(false)
      setErrMsg(null)
      setRevealed(0)
    }
  }

  const handleSelectPage = (nextIdx: number) => {
    if (nextIdx === activePageIdx || nextIdx < 0 || nextIdx >= pages.length) return
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    setPages(updated)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(updated[nextIdx])
  }

  const handleAddPage = () => {
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const blankPage: CursiveStudioPage = {
      id: `page-${Date.now().toString(36)}`,
      text: '',
      writer,
      seed: Math.floor(Math.random() * 10000),
      temperature,
      fontSize,
      align,
      items: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode,
      bgPhoto: null,
      images: [],
      thumbUrl: null,
    }
    const nextPages = [...updated, blankPage]
    const nextIdx = nextPages.length - 1
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(blankPage)
  }

  const handleDuplicatePage = (idx: number) => {
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const src = updated[idx]
    if (!src) return
    const dup: CursiveStudioPage = {
      ...src,
      id: `page-${Date.now().toString(36)}`,
      items: [...src.items],
      inkTransform: { ...src.inkTransform },
      bgPhoto: src.bgPhoto ? { ...src.bgPhoto } : null,
      images: src.images.map((im) => ({
        ...im,
        id: `${im.id}-cp-${Math.random().toString(36).slice(2, 5)}`,
        textData: im.textData ? { ...im.textData } : undefined,
      })),
    }
    const nextPages = [...updated.slice(0, idx + 1), dup, ...updated.slice(idx + 1)]
    setPages(nextPages)
    setActivePageIdx(idx + 1)
    loadSnapshotIntoWorkspace(dup)
  }

  const handleDeletePage = (idx: number) => {
    if (pages.length <= 1) return
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    const nextPages = updated.filter((_, k) => k !== idx)
    const nextIdx = Math.min(idx, nextPages.length - 1)
    setPages(nextPages)
    setActivePageIdx(nextIdx)
    loadSnapshotIntoWorkspace(nextPages[nextIdx])
  }

  const handleExportMultiPagePdf = async () => {
    const { jsPDF } = await import('jspdf')
    const updated = captureCurrentPageSnapshot(activePageIdx, pages)
    setPages(updated)
    const pdfW = 297
    const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: [pdfW, 180] })
    for (let i = 0; i < updated.length; i++) {
      const pg = updated[i]
      const indents = pg.text.split('\n').map(leadingIndentSpaces)
      const raw = layoutHandwritingBlock(pg.items, INNER_W, pg.fontSize, indents)
      const pgAspect = pg.bgMode === 'photo' && pg.bgPhoto ? pg.bgPhoto.width / Math.max(1, pg.bgPhoto.height) : null
      const geom = computeCursiveStageGeometry(raw, pg.align, pg.fontSize, pg.text, pgAspect)
      const paperBg: BgMode = pg.bgMode === 'checker' ? 'white' : pg.bgMode
      const { svg, width, height } = buildCursiveSvg(
        geom.alignedStrokes,
        SVG_W,
        geom.svgHeight,
        inkColor,
        penType,
        strokeWidth,
        {
          paperBg,
          bgPhotoSrc: pg.bgPhoto?.src ?? null,
          ruleYs: geom.ruleYs,
          inkTransform: pg.inkTransform,
          images: pg.images,
          hideInk: pg.inkHidden,
        }
      )
      const dataUrl = await svgToPngDataUrl(svg, width, height, 1800)
      const pdfH = Math.round((pdfW * (height / Math.max(1, width))) * 100) / 100
      if (i === 0) {
        doc.deletePage(1)
      }
      doc.addPage([pdfW, pdfH], pdfW >= pdfH ? 'landscape' : 'portrait')
      doc.addImage(dataUrl, 'PNG', 0, 0, pdfW, pdfH)
    }
    doc.save(`${slug}.pdf`)
    toast(`Downloaded ${updated.length}-page PDF`)
  }

  const handleCopyPng = async () => {
    if (!stageGeometry.alignedStrokes.length) return
    try {
      const { svg, width, height } = buildCursiveSvg(
        stageGeometry.alignedStrokes,
        SVG_W,
        stageGeometry.svgHeight,
        inkColor,
        penType,
        strokeWidth,
        { crop: true, inkTransform }
      )
      const pngBlob = await svgToPngBlob(svg, width, height, exportRes === '4k' ? 3840 : 2400)
      if (!navigator.clipboard || typeof ClipboardItem === 'undefined') {
        downloadBlob(pngBlob, `${slug}-cursive.png`)
        toast('Clipboard image unavailable here; downloaded Transparent PNG instead')
        return
      }
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': pngBlob })])
      setCopiedPng(true)
      toast('Copied transparent cursive PNG')
      setTimeout(() => setCopiedPng(false), 1800)
    } catch {
      toast('Clipboard permission blocked; use Download instead', 'error')
    }
  }

  const handleDownloadTransparentPng = async () => {
    if (!stageGeometry.alignedStrokes.length) return
    const hasVisibleOverlays = images.some((i) => !i.hidden)
    const { svg, width, height } = buildCursiveSvg(
      stageGeometry.alignedStrokes,
      SVG_W,
      stageGeometry.svgHeight,
      inkColor,
      penType,
      strokeWidth,
      hasVisibleOverlays
        ? { crop: false, inkTransform, images, hideInk: inkHidden }
        : { crop: true, inkTransform }
    )
    const pngBlob = await svgToPngBlob(svg, width, height, exportRes === '4k' ? 3840 : 2400)
    downloadBlob(pngBlob, `${slug}-cursive-transparent.png`)
    toast('Downloaded transparent PNG')
  }

  const handleDownloadCardPng = async () => {
    if (!stageGeometry.alignedStrokes.length) return
    const cardPaper: BgMode = bgMode === 'checker' ? 'white' : bgMode
    const { svg, width, height } = buildCursiveSvg(
      stageGeometry.alignedStrokes,
      SVG_W,
      stageGeometry.svgHeight,
      inkColor,
      penType,
      strokeWidth,
      {
        paperBg: cardPaper,
        bgPhotoSrc: bgPhoto?.src ?? null,
        ruleYs: stageGeometry.ruleYs,
        inkTransform,
        images,
        hideInk: inkHidden,
      }
    )
    const pngBlob = await svgToPngBlob(svg, width, height, exportRes === '4k' ? 3840 : 2400)
    downloadBlob(pngBlob, `${slug}-cursive-card.png`)
    toast('Downloaded styled card PNG')
  }

  const handleDownloadSvg = (singleLine: boolean) => {
    if (!stageGeometry.alignedStrokes.length) return
    const { svg } = buildCursiveSvg(
      stageGeometry.alignedStrokes,
      SVG_W,
      stageGeometry.svgHeight,
      inkColor,
      penType,
      strokeWidth,
      { singleLine, crop: true, inkTransform }
    )
    downloadBlob(
      new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }),
      `${slug}-${singleLine ? 'single-line' : 'vector'}.svg`
    )
    toast(singleLine ? 'Downloaded single-line SVG' : 'Downloaded vector SVG')
  }

  const fullLetterHref = useMemo(() => {
    const params = new URLSearchParams()
    if (text.trim()) params.set('text', text.trim())
    return `/text-to-handwriting/${params.toString() ? `?${params.toString()}` : ''}`
  }, [text])

  const pillProps = (id: PopId) => ({
    open: openPop === id,
    onOpenChange: (o: boolean) => setOpenPop(o ? id : null),
  })
  const pill = (label: string, value: ReactNode) => (
    <>
      <span className="ed-pill-label">{label}</span>
      <span className="ed-pill-value">{value}</span>
      <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" />
    </>
  )

  const lineCount = text ? text.split('\n').length : 0
  const canExport = stageGeometry.alignedStrokes.length > 0

  const sizeFill = `${Math.max(0, Math.min(100, ((effectiveFontSize - 32) / (128 - 32)) * 100))}%`
  // Neatness runs the other way from temperature: 0.45 (loosest) is 0%, 0.08 (neatest) is 100%.
  const neatPct = Math.round(((0.45 - effectiveTemperature) / (0.45 - 0.08)) * 100)
  const flowFill = `${neatPct}%`
  const widthFill = `${((effectiveStrokeWidth - 1.1) / (3.2 - 1.1)) * 100}%`

  return (
    <div className="app-shell">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="cursive-hero-title">
          <h1 id="cursive-hero-title" className="ed-hero-title">
            Cursive generator: turn typed text into <span className="ed-hero-hand">cursive</span>
          </h1>
          <p className="ed-hero-lede">
            Turn short notes, quotes, and names into cursive handwriting rendered stroke by stroke.
          </p>
        </section>

        <section className="ed-card" aria-label="Cursive Handwriting Studio">
          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <PenTool size={16} />
            </span>
            <div className="ed-doc">
              <div className="ed-doc-title-wrap">
                <input
                  type="text"
                  className="ed-doc-title-input"
                  value={docTitle}
                  maxLength={50}
                  aria-label="Document title"
                  size={Math.max(8, Math.min(28, docTitle.length + 1))}
                  onChange={(e) => setDocTitle(e.target.value)}
                />
              </div>
              <span className="ed-doc-meta">
                {handObj.name} · {stageGeometry.alignedStrokes.length} strokes
              </span>
            </div>

            <div className="ed-top-actions" role="group" aria-label="Cursive actions">
              <Button tone="ghost" className="ed-top-secondary" disabled={!canExport} onClick={handleReplay}>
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
                      void handleDownloadTransparentPng()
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
                      void handleDownloadCardPng()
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
                    onClick={() => {
                      setOpenPop(null)
                      handleDownloadSvg(true)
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
                      handleDownloadSvg(false)
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Calligraphic Vector SVG
                    </span>
                    <span className="tool-dl-sub">Preserves thick-and-thin nib outlines</span>
                  </button>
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
                        handleReplay()
                      }}
                    >
                      <RotateCw size={15} /> Replay strokes
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        void handleCopyPng()
                      }}
                    >
                      <Copy size={15} /> Copy Transparent PNG
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        window.location.href = fullLetterHref
                      }}
                    >
                      <ArrowRight size={15} /> Open in Text to Handwriting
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
              { value: 'text', label: 'Text & Styles' },
              { value: 'preview', label: 'Preview' },
            ]}
            onChange={setTab}
          />

          <div className="ed-body" data-tab={tab}>
            <section className="ed-text" aria-label="Cursive text and style picker">
              <div className="ed-toolbar">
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
                <input ref={overlayFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleOverlayFile} />
                <input ref={bgFileRef} type="file" accept="image/*" style={{ display: 'none' }} onChange={handleBgFile} />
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
                        Main text
                      </button>
                      {(selectedTextItem.textData?.renderMode ?? 'cursive') !== 'font' && (
                        <button
                          type="button"
                          className="ed-elem-action"
                          title="Generate a fresh cursive take"
                          onClick={() =>
                            updateTextLayer(selectedTextItem.id, { seed: Math.floor(Math.random() * 10000) }, true)
                          }
                        >
                          Rewrite
                        </button>
                      )}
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
                  rows={3}
                  value={selectedTextItem ? selectedTextItem.textData!.text : text}
                  placeholder={selectedTextItem ? 'Type words for this text box…' : 'Type a name, quote, or short invitation...'}
                  onFocus={() => {
                    if (selectedTextItem) {
                      sliderSnapRef.current = captureCanvasSnapshot()
                    }
                  }}
                  onChange={(e) => {
                    const v = e.target.value
                    if (selectedTextItem) {
                      if (sliderSnapRef.current) {
                        pushHistory(sliderSnapRef.current)
                        sliderSnapRef.current = null
                      }
                      updateTextLayer(selectedTextItem.id, { text: v }, false, true)
                      return
                    }
                    setText(v)
                    triggerSynthesis(v, writer, temperature, seed, false)
                  }}
                />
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
                        onClick={handleNewTake}
                      >
                        <RotateCw size={12} aria-hidden="true" />
                        <span>New take</span>
                      </button>
                      <button
                        type="button"
                        className="ed-elem-action"
                        title="Try another cursive hand"
                        aria-label="Random hand"
                        onClick={() => {
                          setDiceSpin((k) => k + 1)
                          handleRandomHand()
                        }}
                      >
                        <Dices key={diceSpin} size={12} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                        <span>Random</span>
                      </button>
                    </span>
                  </div>
                  <div className="cursive-style-grid" role="radiogroup" aria-label="Cursive handwriting styles">
                    {CURSIVE_HANDS.map((h) => {
                      const preview = WRITER_PREVIEWS[h.id]
                      const active = effectiveHandId === h.id
                      return (
                        <button
                          key={h.id}
                          type="button"
                          className="cursive-style-card"
                          aria-pressed={active}
                          onClick={() => handleSelectHand(h.id)}
                        >
                          {preview && (
                            <svg
                              className="cursive-style-svg"
                              viewBox={preview.viewBox}
                              style={{ color: effectiveInkColor }}
                              aria-hidden="true"
                            >
                              <g fill="none" stroke="currentColor" strokeWidth={2.05} strokeLinecap="round" strokeLinejoin="round">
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

            <section className="ed-preview" aria-label="Cursive preview">
              <div className="ed-settings" role="toolbar" aria-label="Cursive appearance settings">
                <Popover
                  label={selectedTextItem ? 'Selected text size' : 'Letter size'}
                  triggerClassName="ed-pill ed-pill-size"
                  triggerProps={{ title: `Letter size: ${effectiveFontSize}px` }}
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
                      min={32}
                      max={128}
                      step={2}
                      value={effectiveFontSize}
                      style={{ '--fill': sizeFill } as CSSProperties}
                      onChange={(e) => {
                        const nextSz = Number(e.target.value)
                        if (selectedTextItem) {
                          updateTextLayer(selectedTextItem.id, { fontSize: nextSz, renderMode: 'cursive', font: 'hand' }, false, true)
                          return
                        }
                        setFontSize(nextSz)
                      }}
                    />
                  </label>
                  </Panel.Section>
                </Popover>
                <Popover
                  label={selectedTextItem ? 'Selected text neatness' : 'Neatness'}
                  triggerClassName="ed-pill ed-pill-neat"
                  triggerProps={{ title: `Neatness: ${neatPct}%` }}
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
                        if (selectedTextItem) {
                          updateTextLayer(selectedTextItem.id, { temperature: nextT, renderMode: 'cursive', font: 'hand' }, false, true)
                          return
                        }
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
                  onClick={() => {
                    setDiceSpin((k) => k + 1)
                    handleRandomHand()
                  }}
                >
                  <Dices key={diceSpin} size={14} className={diceSpin ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                </button>
                <Popover
                  label={selectedTextItem ? 'Selected text hand' : 'Cursive hand'}
                  triggerClassName="ed-pill ed-pill-hand"
                  triggerProps={{ title: `Hand: ${(CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0]).name} · ${(CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0]).desc}` }}
                  trigger={pill(
                    'Hand',
                    (() => {
                      const h = (CURSIVE_HANDS.find((h) => h.id === effectiveHandId) ?? CURSIVE_HANDS[0])
                      const hp = WRITER_PREVIEWS[h.id]
                      return hp ? (
                        <>
                          <svg className="ed-pill-hand-svg" viewBox={hp.viewBox} style={{ color: effectiveInkColor }} aria-hidden="true">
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
                  <Panel.Section title={selectedTextItem ? 'Selected text hand' : 'Cursive hand'}>
                    <div className="tool-pop-list">
                      {CURSIVE_HANDS.map((h) => {
                        const hp = WRITER_PREVIEWS[h.id]
                        return (
                          <button
                            key={h.id}
                            type="button"
                            className="tool-pop-item wet-hand-item"
                            aria-pressed={effectiveHandId === h.id}
                            onClick={() => handleSelectHand(h.id)}
                          >
                            {hp && (
                              <svg className="wet-hand-svg" viewBox={hp.viewBox} style={{ color: effectiveInkColor }} aria-hidden="true">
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
                </Popover>
                <Popover
                  label="Pen, nib and alignment"
                  triggerClassName="ed-pill ed-pill-pen"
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
                        } else {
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
                              onClick={() => setAlign('left')}
                            >
                              <AlignLeft size={13} aria-hidden="true" />
                              <span>Left</span>
                            </button>
                            <button
                              type="button"
                              className="tool-pop-item"
                              aria-pressed={align === 'center'}
                              onClick={() => setAlign('center')}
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
                            if (selectedTextItem) {
                              updateTextLayer(selectedTextItem.id, { strokeWidth: nextW, renderMode: 'cursive', font: 'hand' }, false, true)
                              return
                            }
                            setStrokeWidth(nextW)
                          }}
                        />
                      </label>
                    </div>
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Ink color"
                  triggerClassName="ed-pill ed-pill-ink"
                  triggerProps={{ title: `Ink: ${inkName(effectiveInkColor)}` }}
                  trigger={pill(
                    'Ink',
                    <>
                      <span className="ed-pill-swatch" style={{ background: effectiveInkColor }} aria-hidden="true" />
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
                            } else {
                              setInkColor(p.color)
                            }
                          }}
                        />
                      ))}
                      <label className="ri-swatch-custom" title="Custom ink color">
                        <input
                          type="color"
                          aria-label="Custom ink color"
                          value={effectiveInkColor}
                          onPointerDown={() => {
                            if (selectedTextItem) sliderSnapRef.current = captureCanvasSnapshot()
                          }}
                          onChange={(e) => {
                            const v = e.target.value
                            if (selectedTextItem) {
                              const rec = Boolean(sliderSnapRef.current)
                              if (sliderSnapRef.current) {
                                pushHistory(sliderSnapRef.current)
                                sliderSnapRef.current = null
                              }
                              updateTextLayer(selectedTextItem.id, { color: v }, !rec, true)
                            } else {
                              setInkColor(v)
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
                        } else {
                          setInkColor(hex)
                        }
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
                          onClick={() => setBgMode(b.id)}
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
                        <button
                          type="button"
                          className="tool-pop-item"
                          onClick={() => {
                            setBgPhoto(null)
                            setBgMode('cream')
                          }}
                        >
                          <span>Remove photo</span>
                        </button>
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
                <div ref={stageScrollRef} className="tool-stage-scroll">
                  <div
                    ref={cardRef}
                    className={`cursive-stage-card bg-${bgMode}`}
                    style={
                      zoom === 1
                        ? { position: 'relative' }
                        : {
                            position: 'relative',
                            width: `${Math.round(zoom * 100)}%`,
                            maxWidth: 'none',
                            flexShrink: 0,
                          }
                    }
                    onClick={(e) => {
                      e.stopPropagation()
                      if (!svgBox || !cardRef.current) {
                        setSelectedId(null)
                        return
                      }
                      const rect = cardRef.current.getBoundingClientRect()
                      const xPct = ((e.clientX - rect.left) / Math.max(1, rect.width)) * 100
                      const yPct = ((e.clientY - rect.top) / Math.max(1, rect.height)) * 100
                      const baseCx = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100
                      const baseCy = ((svgBox.y + svgBox.h / 2) / stageGeometry.svgHeight) * 100
                      const hw = ((svgBox.w / SVG_W) * 100 * inkTransform.scale) / 2
                      const hh = ((svgBox.h / stageGeometry.svgHeight) * 100 * inkTransform.scale) / 2
                      const cx = baseCx + inkTransform.dxPct
                      const cy = baseCy + inkTransform.dyPct
                      const inBox = xPct >= cx - hw - 6 && xPct <= cx + hw + 6 && yPct >= cy - hh - 6 && yPct <= cy + hh + 6
                      setSelectedId(inBox ? 'ink' : null)
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      setSelectedId('ink')
                      setTab('text')
                      requestAnimationFrame(() => textareaRef.current?.focus())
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
                          (SVG_W / Math.max(1, stageGeometry.svgHeight))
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
                        const baseCy = ((svgBox.y + svgBox.h / 2) / stageGeometry.svgHeight) * 100
                        const hw = ((svgBox.w / SVG_W) * 100 * inkTransform.scale) / 2
                        const hh = ((svgBox.h / stageGeometry.svgHeight) * 100 * inkTransform.scale) / 2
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
                    {bgMode === 'photo' && bgPhoto && (
                      <img
                        className="wet-bg-layer"
                        src={bgPhoto.src}
                        alt=""
                        aria-hidden="true"
                        style={{ objectFit: 'cover' }}
                      />
                    )}

                    {images
                      .filter((im) => !im.hidden && im.zOrder === 'behind')
                      .map((im) => (
                        <CroppedOverlayImage
                          key={im.id}
                          item={im}
                          isCropping={selectedId === im.id && croppingId === im.id}
                          isEditingText={editingTextId === im.id}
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

                    <svg
                      ref={svgRef}
                      viewBox={`0 0 ${SVG_W} ${stageGeometry.svgHeight}`}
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
                        height={stageGeometry.svgHeight - 28}
                        fill="none"
                        stroke={bgMode === 'cream' ? '#9A6B2F' : '#7C582B'}
                        strokeOpacity={bgMode === 'cream' ? 0.22 : 0.28}
                        strokeWidth={1}
                      />
                    )}

                    {bgMode === 'ruled' &&
                      stageGeometry.ruleYs.map((ry, idx) => (
                        <line key={idx} x1={28} y1={ry} x2={SVG_W - 28} y2={ry} stroke="#D6E2EE" strokeWidth={1} />
                      ))}

                    {errMsg && !sliced.paths.length && (
                      <text className="sheet-wait" x={SVG_W / 2} y={stageGeometry.svgHeight / 2} textAnchor="middle">
                        {errMsg}
                      </text>
                    )}

                    {busy && !sliced.paths.length && !errMsg && text.trim() && (
                      <g className="sheet-ink-shimmer" aria-hidden="true">
                        {[0.58, 0.72, 0.44].slice(0, Math.min(3, Math.max(1, lineCount))).map((ratio, idx, arr) => {
                          const w = Math.round(INNER_W * ratio)
                          const totalH = arr.length * 28
                          const startY = stageGeometry.svgHeight / 2 - totalH / 2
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
                      const pivY = svgBox ? svgBox.y + svgBox.h / 2 : stageGeometry.svgHeight / 2
                      const dxSvg = (inkTransform.dxPct / 100) * SVG_W
                      const dySvg = (inkTransform.dyPct / 100) * stageGeometry.svgHeight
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
                          isEditingText={editingTextId === im.id}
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

                    {snapGuides.x && <div className="canva-snap-x" aria-hidden="true" />}
                    {snapGuides.y && <div className="canva-snap-y" aria-hidden="true" />}

                    {selectedId === 'ink' &&
                      !inkHidden &&
                      svgBox &&
                      (() => {
                        const baseCxPct = ((svgBox.x + svgBox.w / 2) / SVG_W) * 100
                        const baseCyPct = ((svgBox.y + svgBox.h / 2) / stageGeometry.svgHeight) * 100
                        const baseWPct = (svgBox.w / SVG_W) * 100
                        const baseHPct = (svgBox.h / stageGeometry.svgHeight) * 100
                        const cxPct = baseCxPct + inkTransform.dxPct
                        const cyPct = baseCyPct + inkTransform.dyPct
                        const wPct = baseWPct * inkTransform.scale
                        const hPct = baseHPct * inkTransform.scale
                        const isDirty =
                          Math.abs(inkTransform.dxPct) > 0.05 ||
                          Math.abs(inkTransform.dyPct) > 0.05 ||
                          Math.abs(inkTransform.scale - 1) > 0.01 ||
                          Math.abs(inkTransform.rotation) > 0.1 ||
                          inkTransform.opacity < 0.99

                        const startInkDrag = (ev: React.PointerEvent, mode: 'move' | 'resize' | 'rotate') => {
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
                                dxPct: sx.value - baseCxPct,
                                dyPct: sy.value - baseCyPct,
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
                          : Math.min(92, cyPct + hPct / 2 + 8)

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
                                left: `${Math.max(24, Math.min(76, cxPct))}%`,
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
                                  pushHistory()
                                  setInkTransform((t) => ({ ...t, dxPct: 0, dyPct: 0 }))
                                }}
                              >
                                Center
                              </button>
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
                                  onPointerDown={() => {
                                    sliderSnapRef.current = captureCanvasSnapshot()
                                  }}
                                  onChange={(e) => {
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
                                  Reset
                                </button>
                                </>
                              )}
                            </div>
                          </>
                        )
                      })()}

                    {selectedId &&
                      selectedId !== 'ink' &&
                      (() => {
                        const imgItem = images.find((im) => im.id === selectedId)
                        if (!imgItem) return null

                        const croppingImg = imgItem.kind !== 'text' && croppingId === imgItem.id

                        const startImgDrag = (
                          ev: React.PointerEvent,
                          mode: 'move' | 'resize' | 'rotate' | 'crop-pan' | 'crop-n' | 'crop-s' | 'crop-e' | 'crop-w'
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
                                prev.map((x) => (x.id === imgItem.id ? { ...x, xPct: sx.value, yPct: sy.value } : x))
                              )
                            } else if (mode === 'resize') {
                              const distNow = Math.hypot(m.clientX - centerPxX, m.clientY - centerPxY)
                              const nextW = Math.max(6, Math.min(95, startItem.widthPct * (distNow / Math.max(14, startDist))))
                              setImages((prev) =>
                                prev.map((x) => (x.id === imgItem.id ? { ...x, widthPct: nextW } : x))
                              )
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
                            setSnapGuides({ x: false, y: false })
                            setRotatingDeg(null)
                            if (moved) pushHistory(startSnap)
                          }
                          window.addEventListener('pointermove', onMove)
                          window.addEventListener('pointerup', onUp)
                        }

                        const croppedAR =
                          imgItem.kind === 'text'
                            ? imgItem.naturalWidth / Math.max(1, imgItem.naturalHeight)
                            : getCroppedAspect(imgItem.naturalWidth, imgItem.naturalHeight, imgItem.crop)
                        const approxHPct =
                          imgItem.widthPct *
                          (1 / croppedAR) *
                          (SVG_W / Math.max(1, stageGeometry.svgHeight))
                        const placeAbove = imgItem.yPct - approxHPct / 2 > 14
                        const barTopPct = placeAbove
                          ? Math.max(4, imgItem.yPct - approxHPct / 2 - 2)
                          : Math.min(92, imgItem.yPct + approxHPct / 2 + 8)

                        return (
                          <>
                            <div
                              className="wet-select-box"
                              style={{
                                left: `${imgItem.xPct}%`,
                                top: `${imgItem.yPct}%`,
                                width: `${imgItem.widthPct}%`,
                                aspectRatio: `${croppedAR}`,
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
                                  onPointerDown={(e) => startImgDrag(e, 'resize')}
                                />
                              ))}
                              {imgItem.kind !== 'text' &&
                                (['n', 's', 'e', 'w'] as const).map((edge) => (
                                  <button
                                    key={edge}
                                    type="button"
                                    className="canva-edge-handle"
                                    data-edge={edge}
                                    aria-label={`Crop ${edge === 'n' ? 'top' : edge === 's' ? 'bottom' : edge === 'e' ? 'right' : 'left'}`}
                                    onPointerDown={(e) => startImgDrag(e, `crop-${edge}`)}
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
                                left: `${Math.max(28, Math.min(72, imgItem.xPct))}%`,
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
                                  {(imgItem.textData.renderMode ?? 'cursive') !== 'font' && (
                                    <button
                                      type="button"
                                      className="canva-float-btn"
                                      title="Fresh handwritten take"
                                      onClick={() =>
                                        updateTextLayer(
                                          imgItem.id,
                                          { seed: Math.floor(Math.random() * 10000) },
                                          true
                                        )
                                      }
                                    >
                                      Rewrite
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    title="Switch style: Cursive, Serif, or Clean"
                                    onClick={() => {
                                      const curMode = imgItem.textData?.renderMode ?? 'cursive'
                                      if (curMode !== 'font') {
                                        updateTextLayer(imgItem.id, { renderMode: 'font', font: 'serif' }, true)
                                      } else if (imgItem.textData?.font === 'serif') {
                                        updateTextLayer(imgItem.id, { renderMode: 'font', font: 'sans' }, true)
                                      } else {
                                        updateTextLayer(imgItem.id, { renderMode: 'cursive', font: 'hand' }, true)
                                      }
                                    }}
                                  >
                                    {(imgItem.textData.renderMode ?? 'cursive') !== 'font'
                                      ? 'Cursive'
                                      : imgItem.textData.font === 'serif'
                                        ? 'Serif'
                                        : 'Clean'}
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
                                          updateTextLayer(imgItem.id, { color: e.target.value }, !rec, true)
                                        }}
                                      />
                                    </span>
                                  </label>
                                </>
                              ) : croppingImg ? (
                                <>
                                  <button
                                    type="button"
                                    className="canva-float-btn"
                                    style={{ fontWeight: 600 }}
                                    onClick={() => setCroppingId(null)}
                                  >
                                    Done
                                  </button>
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
                                      })
                                      setBgMode('photo')
                                      setImages((prev) => prev.filter((x) => x.id !== imgItem.id))
                                      setSelectedId(null)
                                    }}
                                  >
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
                                {imgItem.zOrder === 'front' ? 'Send behind ink' : 'Bring in front'}
                              </button>
                              <span className="selection-sep" aria-hidden="true" />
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
                    hasInk: Boolean(text.trim()),
                    inkLabel: 'Cursive Ink',
                    inkHidden,
                  })}
                  backgroundLabel={bgMode === 'photo' ? 'Photo' : bgObj.label}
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
                    if (id === 'ink') return
                    pushHistory()
                    setImages((prev) => prev.filter((im) => im.id !== id))
                    if (selectedId === id) setSelectedId(null)
                  }}
                  onAddImage={() => overlayFileRef.current?.click()}
                />

                <SheetZoom zoom={zoom} onChange={setZoom} stopPropagation />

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
                                  setTab('text')
                                  requestAnimationFrame(() => textareaRef.current?.focus())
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
                            (targetItem?.kind === 'text' && (targetItem.textData?.renderMode ?? 'cursive') !== 'font')) && (
                            <button
                              type="button"
                              className="sheet-ctx-item"
                              role="menuitem"
                              onClick={() => {
                                const id = ctxMenu.targetId
                                setCtxMenu(null)
                                if (id === 'ink') {
                                  const nextSeed = Math.floor(Math.random() * 10000)
                                  setSeed(nextSeed)
                                  triggerSynthesis(text, writer, temperature, nextSeed, true)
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
                          {targetItem && (
                            <>
                              <div className="sheet-ctx-sep" role="separator" />
                              <button
                                type="button"
                                className="sheet-ctx-item is-danger"
                                role="menuitem"
                                onClick={() => {
                                  const id = targetItem.id
                                  setCtxMenu(null)
                                  pushHistory()
                                  setImages((prev) => prev.filter((im) => im.id !== id))
                                  if (selectedId === id) setSelectedId(null)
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

              <StudioPageRail
                pages={pages.map((p, k) => ({
                  id: p.id,
                  paperColor: bgMode === 'photo' ? '#f3efe6' : bgObj.hex,
                  thumbUrl: p.thumbUrl,
                  hasText: k === activePageIdx ? Boolean(text.trim()) : Boolean(p.text.trim()),
                  overlayCount: k === activePageIdx ? images.length : p.images.length,
                }))}
                activeIndex={activePageIdx}
                onSelect={handleSelectPage}
                onAddPage={handleAddPage}
                onDuplicatePage={handleDuplicatePage}
                onDeletePage={handleDeletePage}
              />
              </div>
            </section>
          </div>
        </section>
      </div>
    </div>
  )
}
