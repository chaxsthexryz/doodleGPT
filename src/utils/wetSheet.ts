import { DEFAULT_INK_TRANSFORM, type CanvasImageItem, type InkTransform } from './canvasOverlays'
import type { SpeedId } from '../components/ui/SpeedButton'

export type CanvasSizeId = 'fit' | 'square' | 'portrait' | 'story' | 'wide' | 'a4' | 'custom'

export interface WetSheetStyle {
  hand: string
  nibId: string
  specialInkId: string | null
  inkColor: string
  nibWidth: number
  letterSize: number
  variation: number
  flex: number
  paperPreset: string
  ruling: string
  canvasSize: CanvasSizeId
  customSize: { w: number; h: number }
  bgColor: string
  wrapWidthMm?: number | null
}

export interface SerializedStrokeSegment {
  at: number
  seconds: number
  from: { x: number; y: number }
  to: { x: number; y: number }
  pressure: number
  turn: number
}

export interface SerializedStroke {
  start: number
  settings: Record<string, any>
  segments: SerializedStrokeSegment[]
}

export interface WetStudioPage {
  id: string
  text: string
  freehandStrokes: SerializedStroke[]
  images: CanvasImageItem[]
  inkTransform: InkTransform
  inkHidden: boolean
  bgMode: 'paper' | 'transparent' | 'photo'
  bgPhoto: { src: string; name: string; width: number; height: number; opacity?: number; brightness?: number; blur?: number } | null
  style: WetSheetStyle
  thumbUrl: string | null
}

export interface WetDraft {
  docTitle: string
  activePageIdx: number
  pages: Array<Omit<WetStudioPage, 'thumbUrl'>>
  dryNowOn: boolean
  speedId: SpeedId
  exportRes: 'hd' | '4k'
}

export interface SignatureGalleryDraft {
  name: string
  inkColor: string
  weightId: 'fine' | 'normal' | 'bold'
  exportRes: 'hd' | '4k'
  speedId: SpeedId
  slantOffset: number
}

const VALID_SIZES: ReadonlySet<CanvasSizeId> = new Set(['fit', 'square', 'portrait', 'story', 'wide', 'a4', 'custom'])
const VALID_SPEEDS: ReadonlySet<SpeedId> = new Set(['1', '2', '3', '4'])
const VALID_BG_MODES = new Set(['paper', 'transparent', 'photo'])

const isFiniteNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
const isRec = (v: unknown): v is Record<string, unknown> => Boolean(v) && typeof v === 'object' && !Array.isArray(v)

/** Clones strokes into plain JSON-safe objects without function fields (`medium`). */
export function cloneStrokes(strokes: unknown): SerializedStroke[] {
  if (!Array.isArray(strokes)) return []
  const out: SerializedStroke[] = []
  for (const s of strokes) {
    if (!isRec(s) || !Array.isArray(s.segments) || !isRec(s.settings)) continue
    const cleanSettings: Record<string, any> = {}
    for (const [k, v] of Object.entries(s.settings)) {
      if (typeof v === 'function' || k === 'medium') continue
      if (typeof v === 'string' || typeof v === 'boolean' || (typeof v === 'number' && Number.isFinite(v)) || v === null) {
        cleanSettings[k] = v
      }
    }
    const segs: SerializedStrokeSegment[] = []
    for (const seg of s.segments) {
      if (
        !isRec(seg) ||
        !isFiniteNum(seg.at) ||
        !isFiniteNum(seg.seconds) ||
        !isFiniteNum(seg.pressure) ||
        !isFiniteNum(seg.turn) ||
        !isRec(seg.from) ||
        !isRec(seg.to) ||
        !isFiniteNum(seg.from.x) ||
        !isFiniteNum(seg.from.y) ||
        !isFiniteNum(seg.to.x) ||
        !isFiniteNum(seg.to.y)
      ) {
        continue
      }
      segs.push({
        at: seg.at,
        seconds: seg.seconds,
        from: { x: seg.from.x, y: seg.from.y },
        to: { x: seg.to.x, y: seg.to.y },
        pressure: seg.pressure,
        turn: seg.turn,
      })
    }
    if (segs.length > 0) {
      out.push({
        start: isFiniteNum(s.start) ? s.start : 0,
        settings: cleanSettings,
        segments: segs,
      })
    }
  }
  return out
}

function readStyle(raw: unknown): WetSheetStyle | null {
  if (!isRec(raw)) return null
  if (
    typeof raw.hand !== 'string' ||
    typeof raw.nibId !== 'string' ||
    (raw.specialInkId !== null && typeof raw.specialInkId !== 'string') ||
    typeof raw.inkColor !== 'string' ||
    !isFiniteNum(raw.nibWidth) ||
    !isFiniteNum(raw.letterSize) ||
    !isFiniteNum(raw.variation) ||
    !isFiniteNum(raw.flex) ||
    typeof raw.paperPreset !== 'string' ||
    typeof raw.ruling !== 'string' ||
    !VALID_SIZES.has(raw.canvasSize as CanvasSizeId) ||
    !isRec(raw.customSize) ||
    !isFiniteNum(raw.customSize.w) ||
    !isFiniteNum(raw.customSize.h) ||
    typeof raw.bgColor !== 'string'
  ) {
    return null
  }
  return {
    hand: raw.hand,
    nibId: raw.nibId,
    specialInkId: raw.specialInkId,
    inkColor: raw.inkColor,
    nibWidth: raw.nibWidth,
    letterSize: raw.letterSize,
    variation: raw.variation,
    flex: raw.flex,
    paperPreset: raw.paperPreset,
    ruling: raw.ruling,
    canvasSize: raw.canvasSize as CanvasSizeId,
    customSize: {
      w: Math.max(100, Math.min(8000, Math.round(raw.customSize.w))),
      h: Math.max(100, Math.min(8000, Math.round(raw.customSize.h))),
    },
    bgColor: raw.bgColor,
    wrapWidthMm: isFiniteNum(raw.wrapWidthMm) ? Math.max(18, Math.min(400, raw.wrapWidthMm)) : null,
  }
}

function readTransform(raw: unknown): InkTransform | null {
  if (!isRec(raw)) return null
  if (
    !isFiniteNum(raw.dxPct) ||
    !isFiniteNum(raw.dyPct) ||
    !isFiniteNum(raw.scale) ||
    !isFiniteNum(raw.rotation) ||
    !isFiniteNum(raw.opacity)
  ) {
    return null
  }
  return {
    dxPct: raw.dxPct,
    dyPct: raw.dyPct,
    scale: Math.max(0.2, Math.min(5, raw.scale)),
    rotation: raw.rotation,
    opacity: Math.max(0.05, Math.min(1, raw.opacity)),
    ...(typeof raw.groupId === 'string' ? { groupId: raw.groupId } : {}),
  }
}

function readImages(raw: unknown): CanvasImageItem[] | null {
  if (!Array.isArray(raw)) return null
  const out: CanvasImageItem[] = []
  for (const item of raw) {
    if (
      !isRec(item) ||
      typeof item.id !== 'string' ||
      typeof item.name !== 'string' ||
      typeof item.src !== 'string' ||
      !isFiniteNum(item.naturalWidth) ||
      !isFiniteNum(item.naturalHeight) ||
      !isFiniteNum(item.xPct) ||
      !isFiniteNum(item.yPct) ||
      !isFiniteNum(item.widthPct) ||
      !isFiniteNum(item.rotation) ||
      !isFiniteNum(item.opacity) ||
      (item.zOrder !== 'behind' && item.zOrder !== 'front')
    ) {
      return null
    }
    out.push({
      ...(item as unknown as CanvasImageItem),
      textData: isRec(item.textData) ? ({ ...(item.textData as any) }) : undefined,
      crop: isRec(item.crop) ? ({ ...(item.crop as any) }) : undefined,
    })
  }
  return out
}

export function readWetDraft(raw: unknown): WetDraft | null {
  if (!isRec(raw) || typeof raw.docTitle !== 'string' || !Array.isArray(raw.pages) || raw.pages.length === 0) {
    return null
  }
  if (
    !isFiniteNum(raw.activePageIdx) ||
    typeof raw.dryNowOn !== 'boolean' ||
    !VALID_SPEEDS.has(raw.speedId as SpeedId) ||
    (raw.exportRes !== 'hd' && raw.exportRes !== '4k')
  ) {
    return null
  }
  const pages: Array<Omit<WetStudioPage, 'thumbUrl'>> = []
  for (const p of raw.pages) {
    if (!isRec(p) || typeof p.id !== 'string' || typeof p.text !== 'string' || !Array.isArray(p.freehandStrokes)) {
      return null
    }
    if (!VALID_BG_MODES.has(String(p.bgMode)) || typeof p.inkHidden !== 'boolean') return null
    const style = readStyle(p.style)
    const inkTransform = readTransform(p.inkTransform ?? DEFAULT_INK_TRANSFORM)
    const images = readImages(p.images)
    if (!style || !inkTransform || !images) return null
    let bgPhoto: WetStudioPage['bgPhoto'] = null
    if (p.bgPhoto !== null && p.bgPhoto !== undefined) {
      if (
        !isRec(p.bgPhoto) ||
        typeof p.bgPhoto.src !== 'string' ||
        typeof p.bgPhoto.name !== 'string' ||
        !isFiniteNum(p.bgPhoto.width) ||
        !isFiniteNum(p.bgPhoto.height)
      ) {
        return null
      }
      bgPhoto = {
        src: p.bgPhoto.src,
        name: p.bgPhoto.name,
        width: p.bgPhoto.width,
        height: p.bgPhoto.height,
        ...(isFiniteNum(p.bgPhoto.opacity)
          ? { opacity: Math.max(0.1, Math.min(1, p.bgPhoto.opacity)) }
          : {}),
        ...(isFiniteNum(p.bgPhoto.brightness)
          ? { brightness: Math.max(0.4, Math.min(1.3, p.bgPhoto.brightness)) }
          : {}),
        ...(isFiniteNum(p.bgPhoto.blur) ? { blur: Math.max(0, Math.min(1, p.bgPhoto.blur)) } : {}),
      }
    }
    pages.push({
      id: p.id,
      text: p.text,
      freehandStrokes: cloneStrokes(p.freehandStrokes),
      images,
      inkTransform,
      inkHidden: p.inkHidden,
      bgMode: p.bgMode as WetStudioPage['bgMode'],
      bgPhoto,
      style,
    })
  }
  const idx = Math.max(0, Math.min(pages.length - 1, Math.floor(raw.activePageIdx)))
  return {
    docTitle: raw.docTitle.slice(0, 50),
    activePageIdx: idx,
    pages,
    dryNowOn: raw.dryNowOn,
    speedId: raw.speedId as SpeedId,
    exportRes: raw.exportRes,
  }
}

export function readSignatureDraft(raw: unknown): SignatureGalleryDraft | null {
  if (!isRec(raw)) return null
  if (
    typeof raw.name !== 'string' ||
    typeof raw.inkColor !== 'string' ||
    (raw.weightId !== 'fine' && raw.weightId !== 'normal' && raw.weightId !== 'bold') ||
    (raw.exportRes !== 'hd' && raw.exportRes !== '4k') ||
    !VALID_SPEEDS.has(raw.speedId as SpeedId) ||
    !isFiniteNum(raw.slantOffset)
  ) {
    return null
  }
  return {
    name: raw.name.slice(0, 44),
    inkColor: raw.inkColor,
    weightId: raw.weightId,
    exportRes: raw.exportRes,
    speedId: raw.speedId as SpeedId,
    slantOffset: Math.max(-8, Math.min(12, Math.round(raw.slantOffset))),
  }
}

export function slugifySignatureName(name: string): string {
  return (
    name
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toLowerCase()
      .trim()
      .slice(0, 28)
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'signature'
  )
}
