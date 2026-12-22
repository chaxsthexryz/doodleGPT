import { bgBlurRadius } from '../../utils/canvasOverlays'

/** The background photo on screen. Must match drawBgPhoto, which paints it in downloads. */
export function BgPhotoLayer({ photo }: { photo: { src: string; opacity?: number; brightness?: number; blur?: number } }) {
  const radius = bgBlurRadius(photo.blur, 100)
  const bright = photo.brightness ?? 1
  const filter = [bright !== 1 ? `brightness(${bright})` : '', radius > 0 ? `blur(${radius}cqw)` : ''].filter(Boolean).join(' ')
  return (
    <div className="wet-bg-photo" aria-hidden="true">
      <img
        src={photo.src}
        alt=""
        style={{
          left: `${-2 * radius}cqw`,
          top: `${-2 * radius}cqw`,
          width: `calc(100% + ${4 * radius}cqw)`,
          height: `calc(100% + ${4 * radius}cqw)`,
          opacity: photo.opacity ?? 1,
          filter: filter || undefined,
        }}
      />
    </div>
  )
}
