// "Quick" photo to line art: a Difference-of-Gaussians edge filter on luminance (XDoG-style soft
// threshold), pure TS, no model. Output is black lines on white at the source size.
import type { LineImage } from '../types/lineArt'

/** Separable Gaussian blur of a float image, edges clamped. */
function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3))
  const k = new Float32Array(r * 2 + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum

  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let i = -r; i <= r; i++) {
        const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i
        acc += src[row + xx] * k[i + r]
      }
      tmp[row + x] = acc
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let acc = 0
      for (let i = -r; i <= r; i++) {
        const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i
        acc += tmp[yy * w + x] * k[i + r]
      }
      out[y * w + x] = acc
    }
  }
  return out
}

/** Clears 8-connected ink blobs (value < 128) smaller than minArea pixels. */
function despeckle(data: Uint8ClampedArray, w: number, h: number, minArea: number): void {
  if (minArea <= 1) return
  const seen = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  for (let s = 0; s < w * h; s++) {
    if (seen[s] || data[s] >= 128) continue
    let n = 0
    let top = 0
    stack[top++] = s
    seen[s] = 1
    // The stack doubles as the component's pixel list: pixels are only popped, never overwritten below n.
    while (n < top) {
      const i = stack[n++]
      const x = i % w
      const y = (i - x) / w
      for (let dy = -1; dy <= 1; dy++) {
        const yy = y + dy
        if (yy < 0 || yy >= h) continue
        for (let dx = -1; dx <= 1; dx++) {
          const xx = x + dx
          if (xx < 0 || xx >= w) continue
          const j = yy * w + xx
          if (!seen[j] && data[j] < 128) {
            seen[j] = 1
            stack[top++] = j
          }
        }
      }
    }
    if (n < minArea) for (let t = 0; t < n; t++) data[stack[t]] = 255
  }
}

export function classicLineArt(src: ImageData, opts: { detail?: number } = {}): LineImage {
  const { width: w, height: h, data: rgba } = src
  const detail = Math.min(1, Math.max(0, opts.detail ?? 0.5))
  const out = new Uint8ClampedArray(w * h).fill(255)
  if (!w || !h) return { width: w, height: h, data: out }

  // Luminance, composited over white.
  const lum = new Float32Array(w * h)
  const hist = new Uint32Array(256)
  for (let i = 0, p = 0; i < w * h; i++, p += 4) {
    const a = rgba[p + 3] / 255
    const l = (0.299 * rgba[p] + 0.587 * rgba[p + 1] + 0.114 * rgba[p + 2]) * a + 255 * (1 - a)
    lum[i] = l
    hist[l | 0]++
  }
  // Stretch the 1st..99th percentile to full range so dull and punchy photos get similar line counts.
  let lo = 0
  let hi = 255
  for (let acc = 0, v = 0; v < 256; v++) if ((acc += hist[v]) > w * h * 0.01) { lo = v; break }
  for (let acc = 0, v = 255; v >= 0; v--) if ((acc += hist[v]) > w * h * 0.01) { hi = v; break }
  const gain = hi - lo > 16 ? 255 / (hi - lo) : 1
  for (let i = 0; i < lum.length; i++) lum[i] = (lum[i] - lo) * gain

  const s = Math.max(0.5, Math.max(w, h) / 512)
  const sigma = s * (0.9 + (1 - detail) * 1.0)
  const g1 = gaussianBlur(lum, w, h, sigma)
  const g2 = gaussianBlur(lum, w, h, sigma * 1.6)

  // DoG is negative on the dark side of an edge; flat areas (light or dark) stay paper.
  // Hysteresis like Canny: weak edge pixels count only when joined to a strong one, so faint
  // outlines stay unbroken instead of turning into dashes, and faint texture stays out.
  const k = 2.5 + (1 - detail) * 3
  const kWeak = k * 0.6
  const phi = 0.5
  const dog = new Float32Array(w * h)
  for (let i = 0; i < dog.length; i++) dog[i] = g1[i] - g2[i]
  const keep = new Uint8Array(w * h)
  const stack = new Int32Array(w * h)
  let top = 0
  for (let i = 0; i < dog.length; i++) if (dog[i] < -k * 1.3) { keep[i] = 1; stack[top++] = i }
  while (top) {
    const i = stack[--top]
    const x = i % w
    const y = (i - x) / w
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy
      if (yy < 0 || yy >= h) continue
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx
        if (xx < 0 || xx >= w) continue
        const j = yy * w + xx
        if (!keep[j] && dog[j] < -kWeak) { keep[j] = 1; stack[top++] = j }
      }
    }
  }
  for (let i = 0; i < out.length; i++) {
    const v = dog[i] + kWeak
    if (keep[i] && v < 0) out[i] = 255 * (1 + Math.tanh(phi * (v - 2))) // every kept pixel lands below 128
  }

  despeckle(out, w, h, Math.max(2, Math.round((2 + (1 - detail) * 10) * s * s)))
  return { width: w, height: h, data: out }
}
