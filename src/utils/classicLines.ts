// "Quick" photo to line art: a Difference-of-Gaussians edge filter on luminance (XDoG-style soft
// threshold), pure TS, no model. Output is black lines on white at the source size.
// Round 2: optional subject mask fades background edges, and repetitive parallel texture
// (striped shirts, blinds, brick) needs a much stronger edge to survive.
import type { LineImage, SubjectMask } from '../types/lineArt'

/** Maps the 0..1 detail slider to the internal knob: the top end is round 1's 0.85, so noise guards never switch fully off. */
export function effectiveDetail(detail?: number): number {
  return Math.min(1, Math.max(0, detail ?? 0.5)) * 0.85
}

/** Separable Gaussian blur of a float image, edges clamped. */
function gaussianBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.ceil(sigma * 3))
  const k = new Float32Array(r * 2 + 1)
  let sum = 0
  for (let i = -r; i <= r; i++) sum += k[i + r] = Math.exp((-i * i) / (2 * sigma * sigma))
  for (let i = 0; i < k.length; i++) k[i] /= sum

  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  // Interior pixels skip the edge clamps (same result, ~2x faster).
  for (let y = 0; y < h; y++) {
    const row = y * w
    for (let x = 0; x < w; x++) {
      let acc = 0
      if (x >= r && x < w - r) {
        for (let i = -r, j = row + x - r; i <= r; i++, j++) acc += src[j] * k[i + r]
      } else {
        for (let i = -r; i <= r; i++) {
          const xx = x + i < 0 ? 0 : x + i >= w ? w - 1 : x + i
          acc += src[row + xx] * k[i + r]
        }
      }
      tmp[row + x] = acc
    }
  }
  for (let y = 0; y < h; y++) {
    const inner = y >= r && y < h - r
    for (let x = 0; x < w; x++) {
      let acc = 0
      if (inner) {
        for (let i = -r, j = (y - r) * w + x; i <= r; i++, j += w) acc += tmp[j] * k[i + r]
      } else {
        for (let i = -r; i <= r; i++) {
          const yy = y + i < 0 ? 0 : y + i >= h ? h - 1 : y + i
          acc += tmp[yy * w + x] * k[i + r]
        }
      }
      out[y * w + x] = acc
    }
  }
  return out
}

/** Box mean with radius r (edges use the in-bounds count), separable running sums, row-major passes. */
function boxMean(src: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h)
  const out = new Float32Array(w * h)
  const inv = new Float32Array(w)
  for (let x = 0; x < w; x++) inv[x] = 1 / (Math.min(w - 1, x + r) - Math.max(0, x - r) + 1)
  for (let y = 0; y < h; y++) {
    const row = y * w
    let acc = 0
    for (let x = 0; x < Math.min(r, w); x++) acc += src[row + x]
    for (let x = 0; x < w; x++) {
      if (x + r < w) acc += src[row + x + r]
      if (x - r - 1 >= 0) acc -= src[row + x - r - 1]
      tmp[row + x] = acc * inv[x]
    }
  }
  const col = new Float64Array(w)
  for (let y = 0; y < Math.min(r, h); y++) for (let x = 0; x < w; x++) col[x] += tmp[y * w + x]
  for (let y = 0; y < h; y++) {
    const add = y + r < h ? (y + r) * w : -1
    const sub = y - r - 1 >= 0 ? (y - r - 1) * w : -1
    const k = 1 / (Math.min(h - 1, y + r) - Math.max(0, y - r) + 1)
    const row = y * w
    for (let x = 0; x < w; x++) {
      if (add >= 0) col[x] += tmp[add + x]
      if (sub >= 0) col[x] -= tmp[sub + x]
      out[row + x] = col[x] * k
    }
  }
  return out
}

/** ~Gaussian blur as three box passes (sigma^2 = r(r+1)); O(1) per pixel for the wide blurs. */
function fastBlur(src: Float32Array, w: number, h: number, sigma: number): Float32Array {
  const r = Math.max(1, Math.round(Math.sqrt(sigma * sigma + 0.25) - 0.5))
  return boxMean(boxMean(boxMean(src, w, h, r), w, h, r), w, h, r)
}

/** 1 where any pixel within the (2r+1)^2 square has src > t, else 0. */
function dilateAbove(src: Float32Array, w: number, h: number, r: number, t: number): Float32Array {
  const ind = new Float32Array(w * h)
  for (let i = 0; i < ind.length; i++) ind[i] = src[i] > t ? 1 : 0
  const m = boxMean(ind, w, h, r)
  for (let i = 0; i < m.length; i++) m[i] = m[i] > 1e-6 ? 1 : 0
  return m
}

/** Subject mask resampled (nearest) to w x h as 0..1 floats. */
function resampleMask(mask: SubjectMask, w: number, h: number): Float32Array {
  const a = new Float32Array(w * h)
  const mw = mask.width, mh = mask.height
  if (!mw || !mh) return a
  for (let y = 0; y < h; y++) {
    const my = Math.min(mh - 1, Math.floor(((y + 0.5) * mh) / h))
    for (let x = 0; x < w; x++) {
      const mx = Math.min(mw - 1, Math.floor(((x + 0.5) * mw) / w))
      a[y * w + x] = (mask.data[my * mw + mx] ?? 0) / 255
    }
  }
  return a
}

/**
 * Subject mask resampled to w x h, dilated ~6 px and blurred ~4 px (scaled with image size), as
 * 0..1 floats. The dilation keeps hair and shoulder outlines that sit right on the matte edge;
 * matte values above 0.25 count as subject so wispy hair survives.
 */
export function featherMask(mask: SubjectMask, w: number, h: number): Float32Array {
  const s = Math.max(0.5, Math.max(w, h) / 512)
  return fastBlur(dilateAbove(resampleMask(mask, w, h), w, h, Math.max(1, Math.round(6 * s)), 0.25), w, h, 4 * s)
}

const smoothstep = (v: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (v - a) / (b - a)))
  return t * t * (3 - 2 * t)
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

export function classicLineArt(src: ImageData, opts: { detail?: number; mask?: SubjectMask } = {}): LineImage {
  const { width: w, height: h, data: rgba } = src
  const detail = effectiveDetail(opts.detail)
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

  // Texture gate. Stripes = many separate edges in a window (density of DoG zero crossings: a lone
  // outline gives ~1/window, stripes several) that all run the same way (structure-tensor coherence).
  // There a pixel needs 1 + c*tex times the usual contrast AND must stand out against the window's
  // mean edge energy, so a strong outline survives while low and mid contrast texture drops out.
  // Faces score low: few edges, mixed directions. Bold stripes that survive are thinned later by
  // traceCenterlines' parallel-cluster rule.
  const R = Math.max(4, Math.round(16 * s))
  const jxx = new Float32Array(w * h), jyy = new Float32Array(w * h), jxy = new Float32Array(w * h)
  const dens = new Float32Array(w * h), energy = new Float32Array(w * h)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x
      const gx = g1[x + 1 < w ? i + 1 : i] - g1[x > 0 ? i - 1 : i]
      const gy = g1[y + 1 < h ? i + w : i] - g1[y > 0 ? i - w : i]
      jxx[i] = gx * gx; jyy[i] = gy * gy; jxy[i] = gx * gy
      const a = Math.abs(dog[i])
      const r = x + 1 < w ? dog[i + 1] : dog[i]
      const d = y + 1 < h ? dog[i + w] : dog[i]
      dens[i] = (dog[i] * r < 0 && Math.max(a, Math.abs(r)) > kWeak) || (dog[i] * d < 0 && Math.max(a, Math.abs(d)) > kWeak) ? 1 : 0
      energy[i] = a
    }
  }
  const mxx = boxMean(jxx, w, h, R), myy = boxMean(jyy, w, h, R), mxy = boxMean(jxy, w, h, R)
  const mDens = boxMean(dens, w, h, R), mEnergy = boxMean(energy, w, h, R)
  for (let i = 0; i < dog.length; i++) {
    const tr = mxx[i] + myy[i]
    const coh = tr > 1e-6 ? ((mxx[i] - myy[i]) ** 2 + 4 * mxy[i] * mxy[i]) / (tr * tr) : 0
    dens[i] = smoothstep(mDens[i], 0.08, 0.12) * smoothstep(coh, 0.2, 0.55)
    energy[i] = dens[i] * mEnergy[i]
  }
  const tex = dens // buffers reused: texture score 0..1, and score * window edge energy
  const texEnergy = energy
  const mask = opts.mask ? resampleMask(opts.mask, w, h) : null
  const feather = opts.mask ? featherMask(opts.mask, w, h) : null
  const texGain = 3 + (1 - detail) * 3
  for (let i = 0; i < dog.length; i++) {
    let f = tex[i] > 0 ? Math.max(1 + texGain * tex[i], ((1.6 + (1 - detail) * 0.8) * texEnergy[i]) / (k * 1.3)) : 1
    if (feather) f /= Math.max(1e-3, feather[i])
    if (f !== 1) dog[i] /= f
  }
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

  // Where texture wiped the photo's own edges, draw the subject's silhouette from the mask instead
  // (a striped shirt still gets its outline). Band = where the lightly blurred matte crosses 0.5.
  // Just inside it, clear the stripe ends first (the gate is weakest at a texture's rim, where the
  // window is half outside) so they don't hang off the outline as a comb.
  if (mask) {
    const near = dilateAbove(tex, w, h, R, 0.3)
    const mb = gaussianBlur(mask, w, h, 1.2 * s)
    const wide = fastBlur(mask, w, h, 5 * s)
    for (let i = 0; i < out.length; i++) {
      if (!near[i]) continue
      if (Math.abs(mb[i] - 0.5) < 0.22) out[i] = 0
      else if (wide[i] > 0.03 && wide[i] < 0.97) out[i] = 255
    }
  }

  despeckle(out, w, h, Math.max(2, Math.round((2 + (1 - detail) * 10) * s * s)))
  return { width: w, height: h, data: out }
}
