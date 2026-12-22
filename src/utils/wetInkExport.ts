import { trackExport } from './analytics'

export type WetQuality = 'low' | 'medium' | 'high'

export const WET_QUALITY_OPTIONS: Array<{ id: WetQuality; label: string }> = [
  { id: 'low', label: 'Fast' },
  { id: 'medium', label: 'Balanced' },
  { id: 'high', label: 'Crisp' },
]

export const WET_INK_HANDOFF_KEY = 'tackii:wet-ink-handoff'

export interface WetInkHandoff {
  title?: string
  text: string
  hand?: string
  nibId?: string
  penPreset?: string
  inkColor?: string
  paperPreset?: string
  ruling?: string
  slant?: number
  seed?: number
  letterSize?: number
}

export function detectDefaultWetQuality(): WetQuality {
  if (typeof window === 'undefined') return 'medium'
  const coarse = window.matchMedia?.('(pointer: coarse)').matches ?? false
  const narrow = window.innerWidth < 900
  const lowCores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency > 0 && navigator.hardwareConcurrency <= 4
  const highDpr = (window.devicePixelRatio || 1) > 2.25
  return coarse || narrow || lowCores || highDpr ? 'low' : 'medium'
}

export function downloadBlob(blob: Blob, filename: string): void {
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

export function snapshotCanvas2D(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const w = Math.max(1, sourceCanvas.width)
  const h = Math.max(1, sourceCanvas.height)
  const copy = document.createElement('canvas')
  copy.width = w
  copy.height = h
  const ctx = copy.getContext('2d')!
  ctx.drawImage(sourceCanvas, 0, 0)
  return copy
}

export function extractTransparentInk(sourceCanvas: HTMLCanvasElement): HTMLCanvasElement {
  const copy = snapshotCanvas2D(sourceCanvas)
  const w = copy.width
  const h = copy.height
  const ctx = copy.getContext('2d')!
  const img = ctx.getImageData(0, 0, w, h)
  const data = img.data

  const sampleCoords = [
    [4, 4],
    [w - 5, 4],
    [4, h - 5],
    [w - 5, h - 5],
    [Math.floor(w / 2), 4],
  ]
  let bgR = 0
  let bgG = 0
  let bgB = 0
  for (const [sx, sy] of sampleCoords) {
    const idx = (Math.max(0, sy) * w + Math.max(0, sx)) * 4
    bgR += data[idx]
    bgG += data[idx + 1]
    bgB += data[idx + 2]
  }
  bgR /= sampleCoords.length
  bgG /= sampleCoords.length
  bgB /= sampleCoords.length

  let minX = w
  let minY = h
  let maxX = -1
  let maxY = -1

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4
      const dr = data[i] - bgR
      const dg = data[i + 1] - bgG
      const db = data[i + 2] - bgB
      const dist = Math.hypot(dr, dg, db)
      if (dist <= 16) {
        data[i + 3] = 0
      } else {
        const t = Math.min(1, (dist - 16) / 34)
        if (t < 1 && t >= 0.08) {
          data[i] = Math.max(0, Math.min(255, Math.round((data[i] - (1 - t) * bgR) / t)))
          data[i + 1] = Math.max(0, Math.min(255, Math.round((data[i + 1] - (1 - t) * bgG) / t)))
          data[i + 2] = Math.max(0, Math.min(255, Math.round((data[i + 2] - (1 - t) * bgB) / t)))
        }
        data[i + 3] = Math.round(t * 255)
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  ctx.putImageData(img, 0, 0)

  if (maxX <= minX || maxY <= minY) return copy
  const pad = Math.round(Math.min(w, h) * 0.04)
  const cx = Math.max(0, minX - pad)
  const cy = Math.max(0, minY - pad)
  const cw = Math.min(w - cx, maxX - minX + 1 + pad * 2)
  const ch = Math.min(h - cy, maxY - minY + 1 + pad * 2)
  const cropped = document.createElement('canvas')
  cropped.width = cw
  cropped.height = ch
  cropped.getContext('2d')!.drawImage(copy, cx, cy, cw, ch, 0, 0, cw, ch)
  return cropped
}

export async function copyCanvasPngToClipboard(
  canvas: HTMLCanvasElement,
  fallbackFilename?: string
): Promise<'clipboard' | 'downloaded'> {
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error('Could not encode PNG'))),
      'image/png'
    )
  })

  if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
    try {
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })])
      trackExport('copy')
      return 'clipboard'
    } catch {
      // Fall through to download when clipboard permissions are restricted
    }
  }

  downloadBlob(blob, fallbackFilename || `tackii-${Date.now()}.png`)
  return 'downloaded'
}
