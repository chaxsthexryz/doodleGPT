// Read a user's photo into a small ImageData for the line-drawing tools. Everything stays on the device.

/** For `<input type="file" accept>`. Listing JPEG makes iPhones hand over camera shots as JPG instead of HEIC. */
export const ACCEPTED_PHOTO_TYPES =
  'image/jpeg,image/png,image/webp,image/gif,image/avif,.jpg,.jpeg,.png,.webp,.gif,.avif'

const MAX_FILE_BYTES = 40 * 1024 * 1024

const isHeic = (file: File) => /image\/hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name)

/** Fitted size keeping aspect, never upscaling, at least 1 px per side. */
export function fitSize(w: number, h: number, maxSide: number): { width: number; height: number } {
  const scale = Math.min(1, maxSide / Math.max(w, h))
  return { width: Math.max(1, Math.round(w * scale)), height: Math.max(1, Math.round(h * scale)) }
}

type Decoded = { src: CanvasImageSource; width: number; height: number; close?: () => void }

async function decode(file: File, url: string): Promise<Decoded> {
  if (typeof createImageBitmap === 'function') {
    try {
      // Applies the EXIF rotation, so phone photos come out upright.
      const bmp = await createImageBitmap(file, { imageOrientation: 'from-image' })
      return { src: bmp, width: bmp.width, height: bmp.height, close: () => bmp.close() }
    } catch {
      // Older Safari rejects the options bag or the format; try an <img> instead.
    }
  }
  const img = new Image()
  img.decoding = 'async'
  img.src = url
  await img.decode() // <img> applies EXIF rotation by default in current browsers
  return { src: img, width: img.naturalWidth, height: img.naturalHeight }
}

/**
 * Decode a photo, rotate it upright, scale it to fit `maxSide` and flatten transparency onto white.
 * `previewUrl` is an object URL of the original file; revoke it with URL.revokeObjectURL when done.
 * Throws an Error with a message that can be shown to the user as is.
 */
export async function loadPhoto(
  file: File,
  maxSide = 512
): Promise<{ image: ImageData; previewUrl: string; width: number; height: number; name: string }> {
  if (!file || file.size === 0) throw new Error('That file is empty. Try another photo.')
  if (file.type && !file.type.startsWith('image/')) {
    throw new Error("That file isn't an image. Try a JPG, PNG or WEBP photo.")
  }
  if (file.size > MAX_FILE_BYTES) {
    throw new Error('That photo is over 40 MB. Try a smaller copy of it.')
  }

  const previewUrl = URL.createObjectURL(file)
  let source: Decoded
  try {
    source = await decode(file, previewUrl)
  } catch {
    URL.revokeObjectURL(previewUrl)
    throw new Error(
      isHeic(file)
        ? "This browser can't open HEIC photos. Save it as a JPG first (on iPhone, Settings > Camera > Formats > Most Compatible) and try again."
        : "This browser couldn't read that image. Try a JPG, PNG or WEBP photo."
    )
  }

  if (!source.width || !source.height) {
    source.close?.()
    URL.revokeObjectURL(previewUrl)
    throw new Error("This browser couldn't read that image. Try a JPG, PNG or WEBP photo.")
  }

  const { width, height } = fitSize(source.width, source.height, maxSide)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) {
    source.close?.()
    URL.revokeObjectURL(previewUrl)
    throw new Error("This browser couldn't process the photo. Try another browser.")
  }
  ctx.fillStyle = '#fff'
  ctx.fillRect(0, 0, width, height)
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(source.src, 0, 0, width, height)
  source.close?.()

  return {
    image: ctx.getImageData(0, 0, width, height),
    previewUrl,
    width,
    height,
    name: file.name || 'photo',
  }
}
