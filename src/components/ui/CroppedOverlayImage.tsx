import type React from 'react'
import { getCroppedAspect, normalizeImageCrop, type CanvasImageItem } from '../../utils/canvasOverlays'

interface CroppedOverlayImageProps {
  item: CanvasImageItem
  isCropping: boolean
  isEditingText: boolean
  isLive?: boolean
  liveCanvasRef?: (el: HTMLCanvasElement | null) => void
  disabled?: boolean
  onClick?: (e: React.MouseEvent) => void
  onDoubleClick?: (e: React.MouseEvent) => void
}

/**
 * Renders either a text overlay <img> (or live wet-ink <canvas> while writing) or a Canva-style cropped image viewport
 * (with dimmed full-image ghost visible during crop adjustment).
 */
export function CroppedOverlayImage({
  item,
  isCropping,
  isEditingText,
  isLive = false,
  liveCanvasRef,
  disabled = false,
  onClick,
  onDoubleClick,
}: CroppedOverlayImageProps) {
  if (item.kind === 'text') {
    const sharedStyle: React.CSSProperties = {
      left: `${item.xPct}%`,
      top: `${item.yPct}%`,
      width: `${item.widthPct}%`,
      transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
      opacity: isEditingText ? 0 : item.opacity,
      cursor: disabled ? undefined : 'grab',
      pointerEvents: disabled ? 'none' : 'auto',
    }
    if (isLive) {
      return (
        <canvas
          ref={liveCanvasRef}
          className={`wet-img-layer is-${item.zOrder}`}
          width={Math.max(1, item.naturalWidth)}
          height={Math.max(1, item.naturalHeight)}
          aria-label={item.name}
          style={{
            ...sharedStyle,
            aspectRatio: `${Math.max(1, item.naturalWidth)} / ${Math.max(1, item.naturalHeight)}`,
          }}
          onClick={onClick}
          onDoubleClick={onDoubleClick}
        />
      )
    }
    return (
      <img
        className={`wet-img-layer is-${item.zOrder}`}
        src={item.src}
        alt={item.name}
        draggable={false}
        style={sharedStyle}
        onClick={onClick}
        onDoubleClick={onDoubleClick}
      />
    )
  }

  const crop = normalizeImageCrop(item.crop)
  const visW = Math.max(0.15, 1 - crop.left - crop.right)
  const visH = Math.max(0.15, 1 - crop.top - crop.bottom)
  const croppedAR = getCroppedAspect(item.naturalWidth, item.naturalHeight, crop)
  const innerStyle: React.CSSProperties = {
    left: `${-(crop.left / visW) * 100}%`,
    top: `${-(crop.top / visH) * 100}%`,
    width: `${(1 / visW) * 100}%`,
    height: `${(1 / visH) * 100}%`,
  }

  return (
    <div
      className={`wet-img-wrap is-${item.zOrder}${isCropping ? ' is-cropping' : ''}`}
      style={{
        left: `${item.xPct}%`,
        top: `${item.yPct}%`,
        width: `${item.widthPct}%`,
        aspectRatio: `${croppedAR}`,
        transform: `translate(-50%, -50%) rotate(${item.rotation}deg)`,
        opacity: item.opacity,
        cursor: disabled ? undefined : isCropping ? 'move' : 'grab',
        pointerEvents: disabled ? 'none' : 'auto',
      }}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      {isCropping && (
        <img
          className="canva-crop-ghost"
          src={item.src}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={innerStyle}
        />
      )}
      <div className="wet-img-crop-viewport">
        <img
          className="wet-img-cropped-el"
          src={item.src}
          alt={item.name}
          draggable={false}
          style={innerStyle}
        />
      </div>
    </div>
  )
}
