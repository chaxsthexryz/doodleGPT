export type CanvasTextFont = 'hand' | 'serif' | 'sans'

export interface CanvasTextData {
  text: string
  color: string
  font: CanvasTextFont
}

export const TEXT_FONT_OPTIONS: Array<{ id: CanvasTextFont; label: string; cssFont: string; family: string }> = [
  { id: 'hand', label: 'Hand', cssFont: '700 84px Caveat, cursive', family: 'Caveat, cursive' },
  { id: 'serif', label: 'Serif', cssFont: '500 66px Georgia, "Times New Roman", serif', family: 'Georgia, "Times New Roman", serif' },
  { id: 'sans', label: 'Clean', cssFont: '600 60px Inter, system-ui, sans-serif', family: 'Inter, system-ui, sans-serif' },
]

export function renderTextLayerDataUrl(data: CanvasTextData): { src: string; width: number; height: number } {
  const opt = TEXT_FONT_OPTIONS.find((f) => f.id === data.font) ?? TEXT_FONT_OPTIONS[0]
  const fontSize = data.font === 'hand' ? 84 : data.font === 'serif' ? 66 : 60
  const lineHeight = Math.round(fontSize * 1.25)
  const padX = 28
  const padY = 20
  const lines = (data.text || 'Text').replace(/\r\n/g, '\n').split('\n')

  const canvas = document.createElement('canvas')
  const ctx = canvas.getContext('2d')!
  ctx.font = opt.cssFont
  let maxW = 0
  for (const line of lines) {
    const w = ctx.measureText(line || ' ').width
    if (w > maxW) maxW = w
  }
  canvas.width = Math.max(100, Math.ceil(maxW + padX * 2))
  canvas.height = Math.max(76, Math.ceil(lines.length * lineHeight + padY * 2))

  ctx.font = opt.cssFont
  ctx.fillStyle = data.color || '#1d1d20'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const cx = canvas.width / 2
  const firstY = padY + lineHeight / 2
  lines.forEach((line, idx) => {
    ctx.fillText(line, cx, firstY + idx * lineHeight)
  })
  return { src: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
}

export interface CanvasImageItem {
  id: string
  kind?: 'image' | 'text'
  textData?: CanvasTextData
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
      kind: isText ? 'note' : 'image',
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
      canDelete: false,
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
      kind: isText ? 'note' : 'image',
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

export interface InkTransform {
  dxPct: number
  dyPct: number
  scale: number
  rotation: number
  opacity: number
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
  maxEdge = 2048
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

  const lowThresh = refData ? 12 : 20
  const highSpan = refData ? 28 : 34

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
          data[i] = Math.max(0, Math.min(255, Math.round((data[i] - (1 - t) * refR) / t)))
          data[i + 1] = Math.max(0, Math.min(255, Math.round((data[i + 1] - (1 - t) * refG) / t)))
          data[i + 2] = Math.max(0, Math.min(255, Math.round((data[i + 2] - (1 - t) * refB) / t)))
        }
        data[i + 3] = Math.round(t * 255)
        if (t >= 0.12) {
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
