import { useEffect, useState } from 'react'
import { Check, Copy, Pipette } from 'lucide-react'
import { toast } from './Toast'

function normalizeHex(raw: string): string | null {
  const clean = raw.trim().replace(/^#/, '')
  if (/^[0-9a-fA-F]{6}$/.test(clean)) return `#${clean.toLowerCase()}`
  if (/^[0-9a-fA-F]{3}$/.test(clean)) {
    return `#${clean[0]}${clean[0]}${clean[1]}${clean[1]}${clean[2]}${clean[2]}`.toLowerCase()
  }
  return null
}

function cssColorToHex(raw: string): string | null {
  if (!raw) return null
  const trimmed = raw.trim()
  if (trimmed === 'transparent' || trimmed === 'rgba(0, 0, 0, 0)') return null
  const m = trimmed.match(/^rgba?\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)(?:\s*,\s*([\d.]+))?\s*\)$/i)
  if (m) {
    const a = m[4] !== undefined ? Number(m[4]) : 1
    if (a <= 0.05) return null
    const toHex = (n: number) => Math.max(0, Math.min(255, n)).toString(16).padStart(2, '0')
    return `#${toHex(Number(m[1]))}${toHex(Number(m[2]))}${toHex(Number(m[3]))}`
  }
  return normalizeHex(trimmed)
}

function sampleImageOrCanvasAtPoint(
  el: HTMLImageElement | HTMLCanvasElement,
  clientX: number,
  clientY: number
): string | null {
  const rect = el.getBoundingClientRect()
  if (rect.width <= 0 || rect.height <= 0) return null
  const rx = (clientX - rect.left) / rect.width
  const ry = (clientY - rect.top) / rect.height
  if (rx < 0 || ry < 0 || rx > 1 || ry > 1) return null

  const tmp = document.createElement('canvas')
  tmp.width = 1
  tmp.height = 1
  const ctx = tmp.getContext('2d', { willReadFrequently: true })
  if (!ctx) return null

  try {
    if (el instanceof HTMLCanvasElement) {
      const sx = Math.max(0, Math.min(el.width - 1, Math.floor(rx * el.width)))
      const sy = Math.max(0, Math.min(el.height - 1, Math.floor(ry * el.height)))
      ctx.drawImage(el, sx, sy, 1, 1, 0, 0, 1, 1)
    } else {
      if (!el.complete || !el.naturalWidth) return null
      const objFit = window.getComputedStyle(el).objectFit || 'fill'
      const nw = el.naturalWidth
      const nh = el.naturalHeight
      let srcX = rx * nw
      let srcY = ry * nh
      if (objFit === 'cover') {
        const scale = Math.max(rect.width / nw, rect.height / nh)
        const drawnW = nw * scale
        const drawnH = nh * scale
        const offX = (rect.width - drawnW) / 2
        const offY = (rect.height - drawnH) / 2
        srcX = ((clientX - rect.left - offX) / drawnW) * nw
        srcY = ((clientY - rect.top - offY) / drawnH) * nh
      } else if (objFit === 'contain') {
        const scale = Math.min(rect.width / nw, rect.height / nh)
        const drawnW = nw * scale
        const drawnH = nh * scale
        const offX = (rect.width - drawnW) / 2
        const offY = (rect.height - drawnH) / 2
        const px = clientX - rect.left - offX
        const py = clientY - rect.top - offY
        if (px < 0 || py < 0 || px > drawnW || py > drawnH) return null
        srcX = (px / drawnW) * nw
        srcY = (py / drawnH) * nh
      }
      const sx = Math.max(0, Math.min(nw - 1, Math.floor(srcX)))
      const sy = Math.max(0, Math.min(nh - 1, Math.floor(srcY)))
      ctx.drawImage(el, sx, sy, 1, 1, 0, 0, 1, 1)
    }
    const px = ctx.getImageData(0, 0, 1, 1).data
    if (px[3] <= 8) return null
    const toHex = (n: number) => n.toString(16).padStart(2, '0')
    return `#${toHex(px[0])}${toHex(px[1])}${toHex(px[2])}`
  } catch {
    return null
  }
}

function sampleColorAtPoint(clientX: number, clientY: number): string | null {
  const stack = document.elementsFromPoint(clientX, clientY)
  for (const node of stack) {
    if (node instanceof HTMLCanvasElement || node instanceof HTMLImageElement) {
      const hit = sampleImageOrCanvasAtPoint(node, clientX, clientY)
      if (hit) return hit
    }
    const cs = window.getComputedStyle(node)
    const bg = cssColorToHex(cs.backgroundColor)
    if (bg) return bg
    if (node instanceof SVGElement) {
      const stroke = cssColorToHex(cs.stroke)
      if (stroke) return stroke
      const fill = cssColorToHex(cs.fill)
      if (fill) return fill
    }
  }
  return null
}

export function ColorPickerBar({
  color,
  onChange,
  disabled = false,
  compact = false,
  onPickStart,
}: {
  color: string
  onChange: (hex: string) => void
  disabled?: boolean
  compact?: boolean
  onPickStart?: () => void
}) {
  const [hexDraft, setHexDraft] = useState(color.toUpperCase())
  const [copied, setCopied] = useState(false)
  const [picking, setPicking] = useState(false)

  useEffect(() => {
    setHexDraft(color.toUpperCase())
  }, [color])

  useEffect(() => {
    if (!picking) return
    document.body.classList.add('is-eyedropper-active')
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element | null
      if (target?.closest('.eyedropper-banner')) return
      e.preventDefault()
      e.stopPropagation()
      const hit = sampleColorAtPoint(e.clientX, e.clientY)
      setPicking(false)
      if (hit) {
        onChange(hit)
        toast(`Picked ${hit.toUpperCase()}`)
      } else {
        toast('No solid color under cursor', 'error')
      }
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault()
        setPicking(false)
      }
    }
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey, true)
    return () => {
      document.body.classList.remove('is-eyedropper-active')
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey, true)
    }
  }, [onChange, picking])

  const handleEyedropper = async () => {
    if (disabled) return
    onPickStart?.()
    const NativeEyeDropper = (window as unknown as { EyeDropper?: new () => { open: () => Promise<{ sRGBHex: string }> } }).EyeDropper
    if (NativeEyeDropper) {
      try {
        const res = await new NativeEyeDropper().open()
        const norm = normalizeHex(res?.sRGBHex ?? '')
        if (norm) {
          onChange(norm)
          toast(`Picked ${norm.toUpperCase()}`)
        }
        return
      } catch (err) {
        if ((err as { name?: string })?.name === 'AbortError') return
      }
    }
    setPicking((cur) => !cur)
  }

  const handleCopyHex = async () => {
    const hex = (normalizeHex(color) ?? color).toUpperCase()
    try {
      await navigator.clipboard.writeText(hex)
      setCopied(true)
      toast(`Copied ${hex}`)
      window.setTimeout(() => setCopied(false), 1500)
    } catch {
      toast('Clipboard unavailable', 'error')
    }
  }

  return (
    <>
      <div className={`color-picker-bar${compact ? ' is-compact' : ''}`}>
        <button
          type="button"
          className="color-eyedropper-btn"
          title="Pick color from page"
          aria-label="Pick color from page"
          aria-pressed={picking}
          disabled={disabled}
          onClick={() => void handleEyedropper()}
        >
          <Pipette size={14} aria-hidden="true" />
          {!compact && <span>Pick</span>}
        </button>
        <span className="color-hex-wrap">
          <span className="color-hex-chip" style={{ background: color }} aria-hidden="true" />
          <input
            type="text"
            className="color-hex-input"
            aria-label="Hex color code"
            maxLength={7}
            disabled={disabled}
            value={hexDraft}
            onChange={(e) => {
              const v = e.target.value
              setHexDraft(v)
              const norm = normalizeHex(v)
              if (norm) onChange(norm)
            }}
            onBlur={() => {
              const norm = normalizeHex(hexDraft)
              if (norm) {
                onChange(norm)
                setHexDraft(norm.toUpperCase())
              } else {
                setHexDraft(color.toUpperCase())
              }
            }}
          />
        </span>
        <button
          type="button"
          className="color-copy-btn"
          title="Copy hex color"
          aria-label="Copy hex color"
          disabled={disabled}
          onClick={() => void handleCopyHex()}
        >
          {copied ? <Check size={14} aria-hidden="true" /> : <Copy size={14} aria-hidden="true" />}
        </button>
      </div>
      {picking && (
        <div className="eyedropper-banner" role="status">
          Click anywhere on canvas or photo to pick a color · Esc to cancel
        </div>
      )}
    </>
  )
}
