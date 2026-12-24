import { fontBitmapScale, fontCss, textFont, type CanvasTextFont, type KeptLetters } from './textFonts'

export type { CanvasTextFont }
export type CanvasTextRenderMode = 'wet-ink' | 'cursive' | 'font'

export const TEXT_DRAG_MIME = 'application/x-tackii-studio-text'

/** A text box whose text was cleared shows nothing (1×1 clear GIF) and keeps its size, instead of a placeholder word. */
export const EMPTY_TEXT_SRC = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7'

export interface CanvasTextData {
  text: string
  color: string
  font: CanvasTextFont
  renderMode?: CanvasTextRenderMode
  hand?: string
  nibId?: string
  specialInkId?: string | null
  letterSize?: number
  nibWidth?: number
  flex?: number
  /** Wet ink looseness (pen jitter); lower is neater. */
  variation?: number
  wrapWidthMm?: number
  wrapWidthPx?: number
  penType?: string
  strokeWidth?: number
  fontSize?: number
  temperature?: number
  seed?: number
  pending?: boolean
  keptLetters?: KeptLetters
  /** Normal fonts only. */
  bold?: boolean
  italic?: boolean
  underline?: boolean
  align?: 'left' | 'center' | 'right'
  /** Set on a box that was the main text, so picking a hand can turn it back. */
  wasMain?: WasMain
}

export interface WasMain {
  text: string
  /** `text` with the line breaks the box was given. */
  lines: string
  /** widthPct / naturalWidth when the box was made, and where it was. */
  unit: number
  x: number
  y: number
  ink: InkTransform
  wrap: number | null
}

/** `width` and `height` are layout units. A font box's picture holds more pixels than that, to stay sharp. */
export function renderTextLayerDataUrl(data: CanvasTextData): { src: string; width: number; height: number } {
  const font = textFont(data.font)
  const fontSize = font.size
  const lineHeight = Math.round(fontSize * (font.line ?? 1.25))
  const padX = 28
  const padY = 20
  const lines = (data.text || 'Text').replace(/\r\n/g, '\n').split('\n')

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.font = fontCss(font, data)
  let maxW = 0
  for (const line of lines) {
    const w = ctx.measureText(line || ' ').width
    if (w > maxW) maxW = w
  }
  const width = Math.max(100, Math.ceil(maxW + padX * 2))
  const height = Math.max(76, Math.ceil(lines.length * lineHeight + padY * 2))
  const scale = data.renderMode === 'font' ? fontBitmapScale(width, height) : 1
  canvas.width = Math.round(width * scale)
  canvas.height = Math.round(height * scale)

  ctx.scale(scale, scale)
  ctx.font = fontCss(font, data)
  ctx.fillStyle = data.color || '#1d1d20'
  const align = data.align ?? 'center'
  ctx.textAlign = align
  ctx.textBaseline = 'middle'
  const x = align === 'left' ? padX : align === 'right' ? width - padX : width / 2
  const firstY = padY + lineHeight / 2
  lines.forEach((line, idx) => {
    const y = firstY + idx * lineHeight
    ctx.fillText(line, x, y)
    if (!data.underline) return
    const w = ctx.measureText(line).width
    const left = align === 'left' ? x : align === 'right' ? x - w : x - w / 2
    ctx.fillRect(left, y + fontSize * 0.42, w, fontSize / 16)
  })
  return { src: canvas.toDataURL('image/png'), width, height }
}

export interface ImageCrop {
  top: number
  right: number
  bottom: number
  left: number
}

/** True where the keyboard belongs to the field, so canvas shortcuts stay out. Sliders and checkboxes do not count. */
export function isTextEntry(el: (Element & { isContentEditable?: boolean; type?: string }) | null): boolean {
  if (!el) return false
  if (el.isContentEditable || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT') return true
  return el.tagName === 'INPUT' && !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color', 'file'].includes(el.type ?? '')
}

export const DEFAULT_IMAGE_CROP: ImageCrop = { top: 0, right: 0, bottom: 0, left: 0 }

export function normalizeImageCrop(crop?: Partial<ImageCrop> | null): ImageCrop {
  let top = Math.max(0, Math.min(0.85, Number(crop?.top ?? 0) || 0))
  let right = Math.max(0, Math.min(0.85, Number(crop?.right ?? 0) || 0))
  let bottom = Math.max(0, Math.min(0.85, Number(crop?.bottom ?? 0) || 0))
  let left = Math.max(0, Math.min(0.85, Number(crop?.left ?? 0) || 0))
  if (left + right > 0.85) {
    const scale = 0.85 / (left + right)
    left *= scale
    right *= scale
  }
  if (top + bottom > 0.85) {
    const scale = 0.85 / (top + bottom)
    top *= scale
    bottom *= scale
  }
  return { top, right, bottom, left }
}

export function hasImageCrop(crop?: Partial<ImageCrop> | null): boolean {
  if (!crop) return false
  const c = normalizeImageCrop(crop)
  return c.top > 0.002 || c.right > 0.002 || c.bottom > 0.002 || c.left > 0.002
}

export function getCroppedAspect(naturalWidth: number, naturalHeight: number, crop?: Partial<ImageCrop> | null): number {
  const c = normalizeImageCrop(crop)
  const visW = Math.max(0.15, 1 - c.left - c.right)
  const visH = Math.max(0.15, 1 - c.top - c.bottom)
  return (Math.max(1, naturalWidth) * visW) / Math.max(1, naturalHeight * visH)
}

export function applyEdgeCropDelta(opts: {
  edge: 'n' | 's' | 'e' | 'w'
  ldx: number
  ldy: number
  origW: number
  origH: number
  origCrop?: Partial<ImageCrop> | null
  minSize?: number
}): {
  crop: ImageCrop
  nextW: number
  nextH: number
  dCenterLocalX: number
  dCenterLocalY: number
} {
  const c = normalizeImageCrop(opts.origCrop)
  const minPx = opts.minSize ?? 24
  const visW = Math.max(0.15, 1 - c.left - c.right)
  const visH = Math.max(0.15, 1 - c.top - c.bottom)
  const fullW = opts.origW / visW
  const fullH = opts.origH / visH

  let { top, right, bottom, left } = c
  let nextW = opts.origW
  let nextH = opts.origH
  let dCenterLocalX = 0
  let dCenterLocalY = 0

  if (opts.edge === 'e') {
    const minVis = Math.max(0.15, minPx / Math.max(1, fullW))
    const maxRight = Math.max(0, 1 - left - minVis)
    right = Math.max(0, Math.min(maxRight, c.right - opts.ldx / Math.max(1, fullW)))
    nextW = fullW * (1 - left - right)
    dCenterLocalX = (nextW - opts.origW) / 2
  } else if (opts.edge === 'w') {
    const minVis = Math.max(0.15, minPx / Math.max(1, fullW))
    const maxLeft = Math.max(0, 1 - right - minVis)
    left = Math.max(0, Math.min(maxLeft, c.left + opts.ldx / Math.max(1, fullW)))
    nextW = fullW * (1 - left - right)
    dCenterLocalX = -(nextW - opts.origW) / 2
  } else if (opts.edge === 's') {
    const minVis = Math.max(0.15, minPx / Math.max(1, fullH))
    const maxBottom = Math.max(0, 1 - top - minVis)
    bottom = Math.max(0, Math.min(maxBottom, c.bottom - opts.ldy / Math.max(1, fullH)))
    nextH = fullH * (1 - top - bottom)
    dCenterLocalY = (nextH - opts.origH) / 2
  } else {
    const minVis = Math.max(0.15, minPx / Math.max(1, fullH))
    const maxTop = Math.max(0, 1 - bottom - minVis)
    top = Math.max(0, Math.min(maxTop, c.top + opts.ldy / Math.max(1, fullH)))
    nextH = fullH * (1 - top - bottom)
    dCenterLocalY = -(nextH - opts.origH) / 2
  }

  return {
    crop: { top, right, bottom, left },
    nextW,
    nextH,
    dCenterLocalX,
    dCenterLocalY,
  }
}

export function applyCropPanDelta(opts: {
  ldx: number
  ldy: number
  boxW: number
  boxH: number
  origCrop?: Partial<ImageCrop> | null
}): ImageCrop {
  const c = normalizeImageCrop(opts.origCrop)
  const visW = Math.max(0.15, 1 - c.left - c.right)
  const visH = Math.max(0.15, 1 - c.top - c.bottom)
  const fullW = Math.max(1, opts.boxW / visW)
  const fullH = Math.max(1, opts.boxH / visH)
  const dxFrac = Math.max(-c.right, Math.min(c.left, opts.ldx / fullW))
  const dyFrac = Math.max(-c.bottom, Math.min(c.top, opts.ldy / fullH))
  return {
    left: c.left - dxFrac,
    right: c.right + dxFrac,
    top: c.top - dyFrac,
    bottom: c.bottom + dyFrac,
  }
}

export function computeCroppedItemDrag(opts: {
  mode: 'crop-pan' | 'crop-n' | 'crop-s' | 'crop-e' | 'crop-w'
  dxPx: number
  dyPx: number
  rectWidth: number
  rectHeight: number
  item: CanvasImageItem
}): Partial<CanvasImageItem> {
  const { item, mode, dxPx, dyPx, rectWidth, rectHeight } = opts
  const boxW = (item.widthPct / 100) * rectWidth
  const boxH = boxW / getCroppedAspect(item.naturalWidth, item.naturalHeight, item.crop)
  const rad = (item.rotation * Math.PI) / 180
  const cos = Math.cos(rad)
  const sin = Math.sin(rad)
  const ldx = dxPx * cos + dyPx * sin
  const ldy = -dxPx * sin + dyPx * cos

  if (mode === 'crop-pan') {
    return {
      crop: applyCropPanDelta({ ldx, ldy, boxW, boxH, origCrop: item.crop }),
    }
  }

  const edge = mode.slice(5) as 'n' | 's' | 'e' | 'w'
  const res = applyEdgeCropDelta({
    edge,
    ldx,
    ldy,
    origW: boxW,
    origH: boxH,
    origCrop: item.crop,
    minSize: 28,
  })
  const worldDxPx = res.dCenterLocalX * cos - res.dCenterLocalY * sin
  const worldDyPx = res.dCenterLocalX * sin + res.dCenterLocalY * cos
  return {
    xPct: item.xPct + (worldDxPx / Math.max(1, rectWidth)) * 100,
    yPct: item.yPct + (worldDyPx / Math.max(1, rectHeight)) * 100,
    widthPct: (res.nextW / Math.max(1, rectWidth)) * 100,
    crop: res.crop,
  }
}

/** What a doodle on the page was drawn from, so its ink and thickness can change later. Always replaced, never changed in place. */
export interface CanvasDoodleData {
  prompt: string
  /** Lines in a square of DOODLE_BOX units. */
  strokes: Array<Array<[number, number]>>
  color: string
  specialInkId: string | null
  /** Pen width in millimetres on a drawing about 11 cm wide. */
  lineWidth: number
  seed: number
}

export const DOODLE_BOX = 520

/** Makes a take fill the box, in the middle, so the same thickness looks the same on small and large drawings. */
export function fitDoodleStrokes(strokes: CanvasDoodleData['strokes']): CanvasDoodleData['strokes'] {
  const xs = strokes.flatMap((s) => s.map((p) => p[0]))
  const ys = strokes.flatMap((s) => s.map((p) => p[1]))
  const x0 = Math.min(...xs)
  const x1 = Math.max(...xs)
  const y0 = Math.min(...ys)
  const y1 = Math.max(...ys)
  const k = DOODLE_BOX / Math.max(1, x1 - x0, y1 - y0)
  const at = (v: number, mid: number) => Math.round(((v - mid) * k + DOODLE_BOX / 2) * 10) / 10
  return strokes.map((s) => s.map(([x, y]) => [at(x, (x0 + x1) / 2), at(y, (y0 + y1) / 2)]))
}

export interface CanvasImageItem {
  id: string
  /** A doodle behaves like an image everywhere, except that it is redrawn instead of cropped. */
  kind?: 'image' | 'text' | 'doodle'
  textData?: CanvasTextData
  doodleData?: CanvasDoodleData
  name: string
  src: string
  naturalWidth: number
  naturalHeight: number
  xPct: number
  yPct: number
  widthPct: number
  rotation: number
  opacity: number
  zOrder: 'behind' | 'front'
  hidden?: boolean
  crop?: ImageCrop
  groupId?: string
}

export interface LayerRowItem {
  id: string
  label: string
  kind: 'ink' | 'image' | 'doodle' | 'note' | 'freehand'
  thumbSrc?: string
  selected: boolean
  hidden: boolean
  canMoveUp: boolean
  canMoveDown: boolean
  canToggleHide?: boolean
  canDelete: boolean
}

export function buildImageInkLayers(opts: {
  images: CanvasImageItem[]
  selectedId: string | null
  hasInk: boolean
  inkLabel: string
  inkHidden: boolean
}): LayerRowItem[] {
  const { images, selectedId, hasInk, inkLabel, inkHidden } = opts
  const front = images.filter((i) => i.zOrder === 'front')
  const behind = images.filter((i) => i.zOrder === 'behind')
  const rows: LayerRowItem[] = []
  const totalCount = front.length + (hasInk ? 1 : 0) + behind.length
  let pos = 0

  for (let i = front.length - 1; i >= 0; i--) {
    const im = front[i]
    const isText = im.kind === 'text'
    const firstLine = isText ? (im.textData?.text ?? '').trim().split('\n')[0] || '' : ''
    const label = isText
      ? firstLine.length > 24
        ? `${firstLine.slice(0, 23)}…`
        : firstLine || im.name || 'Text'
      : im.name || 'Image'
    rows.push({
      id: im.id,
      label,
      kind: isText ? 'note' : im.kind === 'doodle' ? 'doodle' : 'image',
      thumbSrc: isText ? undefined : im.src,
      selected: selectedId === im.id,
      hidden: Boolean(im.hidden),
      canMoveUp: pos > 0,
      canMoveDown: pos < totalCount - 1,
      canToggleHide: true,
      canDelete: true,
    })
    pos++
  }

  if (hasInk) {
    rows.push({
      id: 'ink',
      label: inkLabel,
      kind: 'ink',
      selected: selectedId === 'ink',
      hidden: inkHidden,
      canMoveUp: front.length > 0,
      canMoveDown: behind.length > 0,
      canToggleHide: true,
      canDelete: true,
    })
    pos++
  }

  for (let i = behind.length - 1; i >= 0; i--) {
    const im = behind[i]
    const isText = im.kind === 'text'
    const firstLine = isText ? (im.textData?.text ?? '').trim().split('\n')[0] || '' : ''
    const label = isText
      ? firstLine.length > 24
        ? `${firstLine.slice(0, 23)}…`
        : firstLine || im.name || 'Text'
      : im.name || 'Image'
    rows.push({
      id: im.id,
      label,
      kind: isText ? 'note' : im.kind === 'doodle' ? 'doodle' : 'image',
      thumbSrc: isText ? undefined : im.src,
      selected: selectedId === im.id,
      hidden: Boolean(im.hidden),
      canMoveUp: pos > 0,
      canMoveDown: pos < totalCount - 1,
      canToggleHide: true,
      canDelete: true,
    })
    pos++
  }

  return rows
}

export function moveImageInkLayer(
  images: CanvasImageItem[],
  id: string,
  dir: 'up' | 'down'
): CanvasImageItem[] {
  const behind = images.filter((i) => i.zOrder === 'behind')
  const front = images.filter((i) => i.zOrder === 'front')

  if (id === 'ink') {
    if (dir === 'up' && front.length > 0) {
      const moved: CanvasImageItem = { ...front[0], zOrder: 'behind' }
      return [...behind, moved, ...front.slice(1)]
    }
    if (dir === 'down' && behind.length > 0) {
      const moved: CanvasImageItem = { ...behind[behind.length - 1], zOrder: 'front' }
      return [...behind.slice(0, -1), moved, ...front]
    }
    return images
  }

  const fIdx = front.findIndex((i) => i.id === id)
  if (fIdx >= 0) {
    if (dir === 'up' && fIdx < front.length - 1) {
      const next = [...front]
      ;[next[fIdx], next[fIdx + 1]] = [next[fIdx + 1], next[fIdx]]
      return [...behind, ...next]
    }
    if (dir === 'down') {
      if (fIdx > 0) {
        const next = [...front]
        ;[next[fIdx - 1], next[fIdx]] = [next[fIdx], next[fIdx - 1]]
        return [...behind, ...next]
      }
      const moved: CanvasImageItem = { ...front[0], zOrder: 'behind' }
      return [...behind, moved, ...front.slice(1)]
    }
    return images
  }

  const bIdx = behind.findIndex((i) => i.id === id)
  if (bIdx >= 0) {
    if (dir === 'up') {
      if (bIdx < behind.length - 1) {
        const next = [...behind]
        ;[next[bIdx], next[bIdx + 1]] = [next[bIdx + 1], next[bIdx]]
        return [...next, ...front]
      }
      const moved: CanvasImageItem = { ...behind[bIdx], zOrder: 'front' }
      return [...behind.slice(0, bIdx), moved, ...front]
    }
    if (dir === 'down' && bIdx > 0) {
      const next = [...behind]
      ;[next[bIdx - 1], next[bIdx]] = [next[bIdx], next[bIdx - 1]]
      return [...next, ...front]
    }
  }

  return images
}

export function reorderImageInkLayers(
  images: CanvasImageItem[],
  hasInk: boolean,
  fromId: string,
  toTopDownIndex: number
): CanvasImageItem[] {
  const behind = images.filter((i) => i.zOrder === 'behind')
  const front = images.filter((i) => i.zOrder === 'front')
  type Entry = { id: string; item?: CanvasImageItem }
  const topDown: Entry[] = [
    ...[...front].reverse().map((im) => ({ id: im.id, item: im })),
    ...(hasInk ? [{ id: 'ink' }] : []),
    ...[...behind].reverse().map((im) => ({ id: im.id, item: im })),
  ]
  const fromIdx = topDown.findIndex((e) => e.id === fromId)
  if (fromIdx < 0) return images
  const clampedTo = Math.max(0, Math.min(topDown.length - 1, toTopDownIndex))
  if (fromIdx === clampedTo) return images

  const next = [...topDown]
  const [moved] = next.splice(fromIdx, 1)
  next.splice(clampedTo, 0, moved)

  const inkIdx = next.findIndex((e) => e.id === 'ink')
  if (inkIdx < 0) {
    return [...next]
      .reverse()
      .filter((e): e is { id: string; item: CanvasImageItem } => Boolean(e.item))
      .map((e) => ({ ...e.item, zOrder: 'front' as const }))
  }
  const newFront = next
    .slice(0, inkIdx)
    .reverse()
    .filter((e): e is { id: string; item: CanvasImageItem } => Boolean(e.item))
    .map((e) => ({ ...e.item, zOrder: 'front' as const }))
  const newBehind = next
    .slice(inkIdx + 1)
    .reverse()
    .filter((e): e is { id: string; item: CanvasImageItem } => Boolean(e.item))
    .map((e) => ({ ...e.item, zOrder: 'behind' as const }))
  return [...newBehind, ...newFront]
}

export interface InkTransform {
  dxPct: number
  dyPct: number
  scale: number
  rotation: number
  opacity: number
  groupId?: string
}

export interface FrozenInkLayer {
  dataUrl: string
  canvas: HTMLCanvasElement
  boxPct: { left: number; top: number; width: number; height: number }
}

export const DEFAULT_INK_TRANSFORM: InkTransform = {
  dxPct: 0,
  dyPct: 0,
  scale: 1,
  rotation: 0,
  opacity: 1,
}

export async function readImageFileAsDataUrl(
  file: File,
  maxEdge = 3840
): Promise<{ src: string; width: number; height: number }> {
  const rawUrl = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error('Could not read image file'))
      im.src = rawUrl
    })
    const nw = Math.max(1, img.naturalWidth || img.width)
    const nh = Math.max(1, img.naturalHeight || img.height)
    const scale = Math.min(1, maxEdge / Math.max(nw, nh))
    const w = Math.max(1, Math.round(nw * scale))
    const h = Math.max(1, Math.round(nh * scale))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(img, 0, 0, w, h)
    const mime = file.type === 'image/jpeg' ? 'image/jpeg' : 'image/png'
    return {
      src: canvas.toDataURL(mime, mime === 'image/jpeg' ? 0.92 : undefined),
      width: w,
      height: h,
    }
  } finally {
    URL.revokeObjectURL(rawUrl)
  }
}

export function snapAngle(deg: number): number {
  let a = ((deg + 180) % 360 + 360) % 360 - 180
  if (a <= -180) a += 360
  const targets = [0, 45, -45, 90, -90, 135, -135, 180]
  for (const t of targets) {
    if (Math.abs(a - t) <= 3) return t
  }
  return Math.round(a)
}

export function snapCenterPct(valPct: number, threshold = 1.2): { value: number; snapped: boolean } {
  if (Math.abs(valPct - 50) <= threshold) return { value: 50, snapped: true }
  return { value: valPct, snapped: false }
}

export interface SnapBox {
  left: number
  right: number
  top: number
  bottom: number
  cx: number
  cy: number
}

export interface SnapGuides {
  x: number | null
  y: number | null
}

const PAPER_SNAP_LINES = [0, 6, 50, 94, 100]

function collectAxisTargets(peers: SnapBox[], axis: 'x' | 'y'): number[] {
  const out = [...PAPER_SNAP_LINES]
  for (const p of peers) {
    if (axis === 'x') out.push(p.left, p.cx, p.right)
    else out.push(p.top, p.cy, p.bottom)
  }
  return out
}

/**
 * Canva-style drag snapping: snaps a box's left, center, or right (and top, middle, or bottom)
 * to paper center/margins/edges as well as sibling layer edges and centers.
 */
export function computeMoveSnap(opts: {
  cx: number
  cy: number
  widthPct: number
  heightPct: number
  peers: SnapBox[]
  threshold?: number
  disabled?: boolean
}): { cx: number; cy: number; guideX: number | null; guideY: number | null } {
  if (opts.disabled) return { cx: opts.cx, cy: opts.cy, guideX: null, guideY: null }
  const thresh = opts.threshold ?? 1.4
  const hw = opts.widthPct / 2
  const hh = opts.heightPct / 2

  let bestDx = thresh + 1
  let snapCx = opts.cx
  let guideX: number | null = null
  const xPoints = [opts.cx - hw, opts.cx, opts.cx + hw]
  for (const target of collectAxisTargets(opts.peers, 'x')) {
    for (const pt of xPoints) {
      const dist = Math.abs(pt - target)
      if (dist <= thresh && dist < bestDx) {
        bestDx = dist
        snapCx = opts.cx + (target - pt)
        guideX = target
      }
    }
  }

  let bestDy = thresh + 1
  let snapCy = opts.cy
  let guideY: number | null = null
  const yPoints = [opts.cy - hh, opts.cy, opts.cy + hh]
  for (const target of collectAxisTargets(opts.peers, 'y')) {
    for (const pt of yPoints) {
      const dist = Math.abs(pt - target)
      if (dist <= thresh && dist < bestDy) {
        bestDy = dist
        snapCy = opts.cy + (target - pt)
        guideY = target
      }
    }
  }

  return { cx: snapCx, cy: snapCy, guideX, guideY }
}

/**
 * Canva-style corner resize with opposite-corner anchor and automatic snapping to paper margins,
 * paper center/edges, and sibling layers while keeping aspect ratio intact.
 */
export function computeCornerResizeSnap(opts: {
  corner: 'nw' | 'ne' | 'sw' | 'se'
  anchorX: number
  anchorY: number
  rawWidthPct: number
  aspectRatio: number
  stageAspect: number
  minW: number
  maxW: number
  peers: SnapBox[]
  threshold?: number
  disabled?: boolean
}): { cx: number; cy: number; widthPct: number; heightPct: number; guideX: number | null; guideY: number | null } {
  const dirX = opts.corner === 'ne' || opts.corner === 'se' ? 1 : -1
  const dirY = opts.corner === 'sw' || opts.corner === 'se' ? 1 : -1
  const ratioHOverW = Math.max(0.02, opts.stageAspect / Math.max(0.05, opts.aspectRatio))
  const clampedRawW = Math.max(opts.minW, Math.min(opts.maxW, opts.rawWidthPct))

  let widthPct = clampedRawW
  let heightPct = widthPct * ratioHOverW
  let guideX: number | null = null
  let guideY: number | null = null

  if (!opts.disabled) {
    const thresh = opts.threshold ?? 1.5
    const rawEdgeX = opts.anchorX + dirX * clampedRawW
    const rawEdgeY = opts.anchorY + dirY * (clampedRawW * ratioHOverW)

    let bestDist = thresh + 1
    let chosenW = clampedRawW

    for (const target of collectAxisTargets(opts.peers, 'x')) {
      const candW = (target - opts.anchorX) * dirX
      if (candW < opts.minW || candW > opts.maxW) continue
      const dist = Math.abs(rawEdgeX - target)
      if (dist <= thresh && dist < bestDist) {
        bestDist = dist
        chosenW = candW
      }
    }

    for (const target of collectAxisTargets(opts.peers, 'y')) {
      const candH = (target - opts.anchorY) * dirY
      const candW = candH / ratioHOverW
      if (candW < opts.minW || candW > opts.maxW) continue
      const dist = Math.abs(rawEdgeY - target)
      if (dist <= thresh && dist < bestDist) {
        bestDist = dist
        chosenW = candW
      }
    }

    if (bestDist <= thresh) {
      widthPct = chosenW
      heightPct = widthPct * ratioHOverW
    }

    const finalEdgeX = opts.anchorX + dirX * widthPct
    const finalEdgeY = opts.anchorY + dirY * heightPct
    for (const target of collectAxisTargets(opts.peers, 'x')) {
      if (Math.abs(finalEdgeX - target) <= 0.22) {
        guideX = target
        break
      }
    }
    for (const target of collectAxisTargets(opts.peers, 'y')) {
      if (Math.abs(finalEdgeY - target) <= 0.22) {
        guideY = target
        break
      }
    }
  }

  return {
    cx: opts.anchorX + (dirX * widthPct) / 2,
    cy: opts.anchorY + (dirY * heightPct) / 2,
    widthPct,
    heightPct,
    guideX,
    guideY,
  }
}

/** Snaps a horizontal edge handle drag (`w` or `e`) against margins, center, and peer vertical edges. */
export function computeEdgeSnap(opts: {
  edgeX: number
  peers: SnapBox[]
  threshold?: number
  disabled?: boolean
}): { edgeX: number; guideX: number | null } {
  if (opts.disabled) return { edgeX: opts.edgeX, guideX: null }
  const thresh = opts.threshold ?? 1.4
  let best = thresh + 1
  let edgeX = opts.edgeX
  let guideX: number | null = null
  for (const target of collectAxisTargets(opts.peers, 'x')) {
    const dist = Math.abs(opts.edgeX - target)
    if (dist <= thresh && dist < best) {
      best = dist
      edgeX = target
      guideX = target
    }
  }
  return { edgeX, guideX }
}

/**
 * Extracts crisp transparent ink from a rendered wet-ink canvas plus its tight CSS-% bounding box.
 * When `blankPaperCanvas` matches the canvas size, per-pixel paper subtraction removes textured grain
 * and lighting gradients cleanly across light and dark papers alike.
 */
export function extractInkLayerWithBox(
  sourceCanvas: HTMLCanvasElement,
  blankPaperCanvas?: HTMLCanvasElement | null
): FrozenInkLayer | null {
  const w = Math.max(1, sourceCanvas.width)
  const h = Math.max(1, sourceCanvas.height)
  const copy = document.createElement('canvas')
  copy.width = w
  copy.height = h
  const ctx = copy.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(sourceCanvas, 0, 0)
  const img = ctx.getImageData(0, 0, w, h)
  const data = img.data

  let refData: Uint8ClampedArray | null = null
  if (blankPaperCanvas && blankPaperCanvas.width === w && blankPaperCanvas.height === h) {
    const bctx = blankPaperCanvas.getContext('2d', { willReadFrequently: true })
    if (bctx) refData = bctx.getImageData(0, 0, w, h).data
  }

  let bgR = 245
  let bgG = 240
  let bgB = 228
  if (!refData) {
    const sampleCoords = [
      [4, 4],
      [w - 5, 4],
      [4, h - 5],
      [w - 5, h - 5],
      [Math.floor(w / 2), 4],
      [Math.floor(w / 2), h - 5],
    ]
    let sr = 0
    let sg = 0
    let sb = 0
    for (const [sx, sy] of sampleCoords) {
      const idx = (Math.max(0, Math.min(h - 1, sy)) * w + Math.max(0, Math.min(w - 1, sx))) * 4
      sr += data[idx]
      sg += data[idx + 1]
      sb += data[idx + 2]
    }
    bgR = sr / sampleCoords.length
    bgG = sg / sampleCoords.length
    bgB = sb / sampleCoords.length
  }

  const lowThresh = refData ? 18 : 26
  const highSpan = refData ? 32 : 38

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const refR = refData ? refData[i] : bgR
      const refG = refData ? refData[i + 1] : bgG
      const refB = refData ? refData[i + 2] : bgB
      const dist = Math.hypot(data[i] - refR, data[i + 1] - refG, data[i + 2] - refB)
      if (dist <= lowThresh) {
        data[i + 3] = 0
      } else {
        const t = Math.min(1, (dist - lowThresh) / highSpan)
        if (t < 1 && t >= 0.08) {
          const effT = t < 0.38 ? Math.max(t, 0.38) : t
          data[i] = Math.max(0, Math.min(255, Math.round((data[i] - (1 - effT) * refR) / effT)))
          data[i + 1] = Math.max(0, Math.min(255, Math.round((data[i + 1] - (1 - effT) * refG) / effT)))
          data[i + 2] = Math.max(0, Math.min(255, Math.round((data[i + 2] - (1 - effT) * refB) / effT)))
        }
        data[i + 3] = Math.round(t * 255)
        if (t >= 0.14) {
          if (x < minX) minX = x
          if (y < minY) minY = y
          if (x > maxX) maxX = x
          if (y > maxY) maxY = y
        }
      }
    }
  }
  ctx.putImageData(img, 0, 0)

  if (maxX <= minX || maxY <= minY) return null

  const pad = Math.max(8, Math.round(Math.min(w, h) * 0.014))
  const cx = Math.max(0, minX - pad)
  const cy = Math.max(0, minY - pad)
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2)
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2)
  const cropped = document.createElement('canvas')
  cropped.width = cw
  cropped.height = ch
  cropped.getContext('2d')!.drawImage(copy, cx, cy, cw, ch, 0, 0, cw, ch)

  return {
    dataUrl: cropped.toDataURL('image/png'),
    canvas: cropped,
    boxPct: {
      left: (cx / w) * 100,
      top: (cy / h) * 100,
      width: (cw / w) * 100,
      height: (ch / h) * 100,
    },
  }
}

/**
 * Crops a WebGL2 `'cutout'` RGBA canvas directly by its native alpha channel without RGB paper keying.
 */
export function extractAlphaCanvasWithBox(
  sourceCanvas: HTMLCanvasElement,
  padPx?: number
): FrozenInkLayer | null {
  const w = Math.max(1, sourceCanvas.width)
  const h = Math.max(1, sourceCanvas.height)
  const copy = document.createElement('canvas')
  copy.width = w
  copy.height = h
  const ctx = copy.getContext('2d', { willReadFrequently: true })!
  ctx.drawImage(sourceCanvas, 0, 0)
  const data = ctx.getImageData(0, 0, w, h).data

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < h; y++) {
    const rowOff = y * w
    for (let x = 0; x < w; x++) {
      if (data[(rowOff + x) * 4 + 3] > 6) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }

  if (maxX <= minX || maxY <= minY) return null

  const pad = padPx ?? Math.max(6, Math.round(Math.min(w, h) * 0.008))
  const cx = Math.max(0, minX - pad)
  const cy = Math.max(0, minY - pad)
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2)
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2)
  const cropped = document.createElement('canvas')
  cropped.width = cw
  cropped.height = ch
  cropped.getContext('2d')!.drawImage(copy, cx, cy, cw, ch, 0, 0, cw, ch)

  return {
    dataUrl: cropped.toDataURL('image/png'),
    canvas: cropped,
    boxPct: {
      left: (cx / w) * 100,
      top: (cy / h) * 100,
      width: (cw / w) * 100,
      height: (ch / h) * 100,
    },
  }
}

/** Sanitizes a document title into an OS-safe downloaded filename base without extension. */
export function sanitizeDownloadName(title: string, fallback: string): string {
  const clean = title
    .replace(/[<>:"/\\|?*\u0000-\u001f]/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^[.\s]+|[.\s]+$/g, '')
    .slice(0, 80)
    .replace(/[.\s]+$/g, '')
  return clean || fallback
}

/** Blur radius in the units of `pageWidth`. A share of the page, so screen and downloads look equally soft. */
export const bgBlurRadius = (blur: number | undefined, pageWidth: number): number =>
  Math.max(0, Math.min(1, blur ?? 0)) * 0.02 * pageWidth

/** Paints a background photo over the whole canvas with its opacity, brightness and blur. */
export function drawBgPhoto(
  ctx: CanvasRenderingContext2D,
  im: HTMLImageElement,
  w: number,
  h: number,
  photo: { opacity?: number; brightness?: number; blur?: number }
): void {
  const radius = bgBlurRadius(photo.blur, w)
  // Blur fades at the photo's edge, so the photo reaches past the page by two radii.
  const pw = w + radius * 4
  const ph = h + radius * 4
  const sc = Math.max(pw / im.naturalWidth, ph / im.naturalHeight)
  const dw = im.naturalWidth * sc
  const dh = im.naturalHeight * sc
  const bright = photo.brightness ?? 1
  const filters = [
    Math.abs(bright - 1) > 0.005 ? `brightness(${bright})` : '',
    radius > 0 ? `blur(${radius}px)` : '',
  ].filter(Boolean)
  ctx.save()
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(0, 0, w, h)
  ctx.globalAlpha = photo.opacity ?? 1
  // shortcut: browsers without canvas filters (older Safari) skip brightness and blur here, blur by hand if that matters
  if (filters.length) ctx.filter = filters.join(' ')
  ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh)
  ctx.restore()
}

/** An item that drag-to-select can pick. Its box is in percent of the page, with any tilt already included. */
export interface SelectItem {
  id: string
  groupId?: string
  left: number
  top: number
  right: number
  bottom: number
}

/** Box around a tilted item. Width is in percent of the page width, height in percent of the page height. */
export function tiltedBox(cx: number, cy: number, w: number, h: number, deg: number, pageAspect: number) {
  const rad = (deg * Math.PI) / 180
  const c = Math.abs(Math.cos(rad))
  const s = Math.abs(Math.sin(rad))
  const hw = (w * c + (h / pageAspect) * s) / 2
  const hh = (w * pageAspect * s + h * c) / 2
  return { left: cx - hw, right: cx + hw, top: cy - hh, bottom: cy + hh }
}

/** The images and text boxes of one side of the ink, bottom to top. */
export function overlaySelectItems(images: CanvasImageItem[], zOrder: 'behind' | 'front', pageAspect: number): SelectItem[] {
  return images
    .filter((im) => !im.hidden && im.zOrder === zOrder)
    .map((im) => {
      const ar =
        im.kind === 'text'
          ? im.naturalWidth / Math.max(1, im.naturalHeight)
          : getCroppedAspect(im.naturalWidth, im.naturalHeight, im.crop)
      const h = (im.widthPct * pageAspect) / Math.max(0.05, ar)
      return { id: im.id, groupId: im.groupId, ...tiltedBox(im.xPct, im.yPct, im.widthPct, h, im.rotation, pageAspect) }
    })
}

/** Adds everything that shares a group with the given ids. */
export function withGroups(ids: string[], items: SelectItem[]): string[] {
  const groups = new Set(items.filter((it) => it.groupId && ids.includes(it.id)).map((it) => it.groupId))
  return items.filter((it) => ids.includes(it.id) || (it.groupId && groups.has(it.groupId))).map((it) => it.id)
}

export const newGroupId = () => `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

/** Copies stay grouped with each other, never with the originals. */
export function regroupCopies<T extends { groupId?: string }>(copies: T[]): T[] {
  const ids = new Map<string, string>()
  return copies.map((c) => {
    if (!c.groupId) return c
    if (!ids.has(c.groupId)) ids.set(c.groupId, newGroupId())
    return { ...c, groupId: ids.get(c.groupId) }
  })
}
