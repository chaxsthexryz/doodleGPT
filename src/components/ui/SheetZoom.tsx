import type { MouseEvent } from 'react'
import { Minus, Plus } from 'lucide-react'

interface SheetZoomProps {
  zoom: number
  min?: number
  max?: number
  step?: number
  onChange: (next: number) => void
  onResetClick?: () => void
  stopPropagation?: boolean
}

export function SheetZoom({
  zoom,
  min = 0.6,
  max = 2,
  step = 0.15,
  onChange,
  onResetClick,
  stopPropagation = false,
}: SheetZoomProps) {
  const clampZoom = (v: number) => Math.max(min, Math.min(max, Math.round(v * 100) / 100))
  const handleWrapClick = stopPropagation ? (e: MouseEvent) => e.stopPropagation() : undefined

  return (
    <div className="sheet-zoom" role="group" aria-label="Zoom" onClick={handleWrapClick}>
      <button
        type="button"
        className="sheet-zoom-btn"
        aria-label="Zoom out"
        title="Zoom out"
        disabled={zoom <= min + 0.01}
        onClick={() => onChange(clampZoom(zoom - step))}
      >
        <Minus size={14} aria-hidden="true" />
      </button>
      <button
        type="button"
        className="sheet-zoom-pct"
        aria-label={`Zoom ${Math.round(zoom * 100)}%, reset to 100%`}
        title="Reset zoom to 100%"
        onClick={() => {
          onChange(1)
          onResetClick?.()
        }}
      >
        {Math.round(zoom * 100)}%
      </button>
      <button
        type="button"
        className="sheet-zoom-btn"
        aria-label="Zoom in"
        title="Zoom in"
        disabled={zoom >= max - 0.01}
        onClick={() => onChange(clampZoom(zoom + step))}
      >
        <Plus size={14} aria-hidden="true" />
      </button>
    </div>
  )
}
