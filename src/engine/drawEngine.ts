// DrawGPT browser stroke-transformer engine (Apache-2.0; see THIRD_PARTY_NOTICES.md)
// Upgrades:
// 1. Per-model WebAssembly SIMD kernel instance so hot-swapping custom .npz files never leaks memory.
// 2. writeLines() preserves explicit newlines while keeping cross-line writer consistency.

const DIRECTIONS: ReadonlyArray<[number, number]> = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
]
const DOWN = 8
const UP = 9
const N_BASE = 10
const EPS = 1.1920929e-7
const FORMAT = 2

const TYPES = {
  '|i1': Int8Array,
  '|u1': Uint8Array,
  '<i2': Int16Array,
  '<i4': Int32Array,
  '<i8': BigInt64Array,
  '<f4': Float32Array,
  '<f8': Float64Array,
} as const

type NumericTypedArray =
  | Int8Array
  | Uint8Array
  | Int16Array
  | Int32Array
  | Float32Array
  | Float64Array

export interface NpyArray {
  data: NumericTypedArray | string[]
  shape: number[]
}

export interface QuantizedMatrix {
  q?: Int8Array
  s: Float32Array
  r: number
  c: number
  p?: number
  sp?: number
}

export interface MatvecBackend {
  matvec: (W: QuantizedMatrix, x: Float32Array, out?: Float32Array) => Float32Array
  matvec2: (W: QuantizedMatrix, x0: Float32Array, x1: Float32Array) => [Float32Array, Float32Array]
  row: (W: QuantizedMatrix, i: number) => Float32Array
  fast: boolean
}

const MATVEC_WASM_B64 =
  'AGFzbQEAAAABFQJgBn9/f39/fwBgCH9/f39/f39/AAMDAgABBQMBAAEHHQMGbWVtb3J5AgAGbWF0dmVjAAAHbWF0dmVjMgABCuoFAp4CAwR/A3sBfSAFQXhxIQgCQANAIAYgBE8NAf0MAAAAAAAAAAAAAAAAAAAAACEK/QwAAAAAAAAAAAAAAAAAAAAAIQtBACEHAkADQCAHIAhPDQEgACAHav0BAwAhDCACIAdBAnRqIQkgCiAM/acB/foBIAn9AAQA/eYB/eQBIQogCyAM/agB/foBIAn9AAQQ/eYB/eQBIQsgB0EIaiEHDAALCyAKIAv95AEhCiAK/R8AIAr9HwGSIAr9HwIgCv0fA5KSIQ0CQANAIAcgBU8NASANIAAgB2osAACyIAIgB0ECdGoqAgCUkiENIAdBAWohBwwACwsgAyAGQQJ0aiANIAEgBkECdGoqAgCUOAIAIAAgBWohACAGQQFqIQYMAAsLC8cDAwR/BnsEfSAHQXhxIQoCQANAIAggBk8NAf0MAAAAAAAAAAAAAAAAAAAAACEM/QwAAAAAAAAAAAAAAAAAAAAAIQ39DAAAAAAAAAAAAAAAAAAAAAAhDv0MAAAAAAAAAAAAAAAAAAAAACEPQQAhCQJAA0AgCSAKTw0BIAAgCWr9AQMAIRAgCUECdCELIBD9pwH9+gEhESAMIBEgAiALav0ABAD95gH95AEhDCAOIBEgAyALav0ABAD95gH95AEhDiAQ/agB/foBIREgDSARIAIgC2r9AAQQ/eYB/eQBIQ0gDyARIAMgC2r9AAQQ/eYB/eQBIQ8gCUEIaiEJDAALCyAMIA395AEhDCAM/R8AIAz9HwGSIAz9HwIgDP0fA5KSIRIgDiAP/eQBIQ4gDv0fACAO/R8BkiAO/R8CIA79HwOSkiETAkADQCAJIAdPDQEgACAJaiwAALIhFSAJQQJ0IQsgEiAVIAIgC2oqAgCUkiESIBMgFSADIAtqKgIAlJIhEyAJQQFqIQkMAAsLIAhBAnQhCyABIAtqKgIAIRQgBCALaiASIBSUOAIAIAUgC2ogEyAUlDgCACAAIAdqIQAgCEEBaiEIDAALCws='

const X0_OFFSET = 0
const X1_OFFSET = 16384
const OUT0_OFFSET = 32768
const OUT1_OFFSET = 49152
const MAX_SCRATCH2_FLOATS = 4096

interface WasmSimdExports {
  memory: WebAssembly.Memory
  matvec: (p: number, sp: number, x: number, out: number, r: number, c: number) => void
  matvec2: (
    p: number,
    sp: number,
    x0: number,
    x1: number,
    out0: number,
    out1: number,
    r: number,
    c: number
  ) => void
}

function jsMatvec(
  W: QuantizedMatrix,
  x: Float32Array,
  out: Float32Array = new Float32Array(W.r)
): Float32Array {
  const q = W.q!
  const { s, r, c } = W
  const c4 = c & ~3
  for (let i = 0, o = 0; i < r; i++, o += c) {
    let a = 0
    let b = 0
    let d = 0
    let e = 0
    let j = 0
    for (; j < c4; j += 4) {
      a += q[o + j] * x[j]
      b += q[o + j + 1] * x[j + 1]
      d += q[o + j + 2] * x[j + 2]
      e += q[o + j + 3] * x[j + 3]
    }
    for (; j < c; j++) a += q[o + j] * x[j]
    out[i] = (a + b + d + e) * s[i]
  }
  return out
}

function jsMatvec2(
  W: QuantizedMatrix,
  x0: Float32Array,
  x1: Float32Array
): [Float32Array, Float32Array] {
  return [jsMatvec(W, x0), jsMatvec(W, x1)]
}

function unpackQ4(packed: Uint8Array, rows: number, cols: number): Int8Array {
  const out = new Int8Array(rows * cols)
  const rowBytes = (cols + 1) >> 1
  for (let i = 0; i < rows; i++) {
    const srcBase = i * rowBytes
    const dstBase = i * cols
    let j = 0
    for (let b = 0; b < rowBytes; b++) {
      const byte = packed[srcBase + b]
      out[dstBase + j] = (byte >> 4) - 8
      j++
      if (j < cols) {
        out[dstBase + j] = (byte & 15) - 8
        j++
      }
    }
  }
  return out
}

export function createJsBackend(): MatvecBackend {
  return {
    fast: false,
    matvec: (W, x, out) => jsMatvec(W, x, out),
    matvec2: (W, x0, x1) => jsMatvec2(W, x0, x1),
    row: (W, i) => {
      const q = W.q!.subarray(i * W.c, (i + 1) * W.c)
      const out = new Float32Array(W.c)
      for (let j = 0; j < W.c; j++) out[j] = q[j] * W.s[i]
      return out
    },
  }
}

export async function createAcceleratedBackend(weights: Record<string, QuantizedMatrix | NumericTypedArray>): Promise<MatvecBackend> {
  try {
    const wasmBytes = Uint8Array.from(atob(MATVEC_WASM_B64), (c) => c.charCodeAt(0))
    const instantiated = await WebAssembly.instantiate(wasmBytes)
    const simd = instantiated.instance.exports as unknown as WasmSimdExports
    const mats = Object.values(weights).filter(
      (W): W is QuantizedMatrix => !(W instanceof Int8Array || W instanceof Uint8Array || W instanceof Int16Array || W instanceof Int32Array || W instanceof Float32Array || W instanceof Float64Array) && Boolean(W.q)
    )
    const need = mats.reduce((n, W) => n + W.q!.length + 4 * W.r + 8, 0)
    let p = simd.memory.buffer.byteLength
    const pages = Math.ceil(need / 65536)
    if (pages > 0) simd.memory.grow(pages)

    const bytes = new Int8Array(simd.memory.buffer)
    const floats = new Float32Array(simd.memory.buffer)
    for (const W of mats) {
      bytes.set(W.q!, (W.p = p))
      W.sp = (p + W.q!.length + 3) & ~3
      floats.set(W.s, W.sp >> 2)
      p = W.sp + 4 * W.r
      delete W.q
    }

    const runMatvec = (W: QuantizedMatrix, x: Float32Array): Float32Array => {
      if (W.p === undefined || W.sp === undefined) return jsMatvec(W, x)
      const f = new Float32Array(simd.memory.buffer)
      f.set(x, X0_OFFSET >> 2)
      simd.matvec(W.p, W.sp, X0_OFFSET, OUT0_OFFSET, W.r, W.c)
      return f.slice(OUT0_OFFSET >> 2, (OUT0_OFFSET >> 2) + W.r)
    }

    return {
      fast: true,
      matvec: runMatvec,
      matvec2: (W, x0, x1) => {
        if (
          W.p === undefined ||
          W.sp === undefined ||
          x0.length > MAX_SCRATCH2_FLOATS ||
          x1.length > MAX_SCRATCH2_FLOATS ||
          W.r > MAX_SCRATCH2_FLOATS
        ) {
          return [runMatvec(W, x0), runMatvec(W, x1)]
        }
        const f = new Float32Array(simd.memory.buffer)
        f.set(x0, X0_OFFSET >> 2)
        f.set(x1, X1_OFFSET >> 2)
        simd.matvec2(W.p, W.sp, X0_OFFSET, X1_OFFSET, OUT0_OFFSET, OUT1_OFFSET, W.r, W.c)
        return [
          f.slice(OUT0_OFFSET >> 2, (OUT0_OFFSET >> 2) + W.r),
          f.slice(OUT1_OFFSET >> 2, (OUT1_OFFSET >> 2) + W.r),
        ]
      },
      row: (W, i) => {
        const q = W.q
          ? W.q.subarray(i * W.c, (i + 1) * W.c)
          : new Int8Array(simd.memory.buffer, W.p! + i * W.c, W.c)
        const out = new Float32Array(W.c)
        for (let j = 0; j < W.c; j++) out[j] = q[j] * W.s[i]
        return out
      },
    }
  } catch {
    return createJsBackend()
  }
}

async function inflate(bytes: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

function npy(b: Uint8Array): NpyArray {
  const view = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const start = b[6] === 1 ? 10 : 12
  const n = b[6] === 1 ? view.getUint16(8, true) : view.getUint32(8, true)
  const head = new TextDecoder().decode(b.subarray(start, start + n))
  const descrMatch = head.match(/'descr': '([^']+)'/)
  const shapeMatch = head.match(/'shape': \(([^)]*)\)/)
  if (!descrMatch || !shapeMatch) {
    throw new Error('Invalid .npy header inside .npz archive')
  }
  const descr = descrMatch[1]
  const shape = shapeMatch[1]
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean)
    .map(Number)
  const raw = b.slice(start + n).buffer
  if (descr[1] === 'U') {
    const k = +descr.slice(2)
    const u = new Uint32Array(raw)
    const data: string[] = []
    for (let i = 0; i < u.length; i += k) {
      data.push(String.fromCodePoint(...Array.from(u.subarray(i, i + k)).filter((c) => c)))
    }
    return { data, shape }
  }
  const Ctor = TYPES[descr as keyof typeof TYPES]
  if (!Ctor) throw new Error(`Unsupported .npy dtype: ${descr}`)
  const data = new Ctor(raw)
  return {
    data: descr === '<i8' ? Int32Array.from(data as BigInt64Array, Number) : (data as NumericTypedArray),
    shape,
  }
}

function directory(b: Uint8Array) {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  let end = b.length - 22
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--
  if (end < 0) throw new Error('Invalid .npz file (missing zip central directory)')
  return {
    count: v.getUint16(end + 10, true),
    size: v.getUint32(end + 12, true),
    at: v.getUint32(end + 16, true),
  }
}

interface ZipEntry {
  name: string
  method: number
  size: number
  at: number
}

function listing(b: Uint8Array, count: number): ZipEntry[] {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: ZipEntry[] = []
  let p = 0
  while (count--) {
    const lens = [28, 30, 32].map((o) => v.getUint16(p + o, true))
    out.push({
      name: new TextDecoder().decode(b.subarray(p + 46, p + 46 + lens[0])).replace(/\.npy$/, ''),
      method: v.getUint16(p + 10, true),
      size: v.getUint32(p + 20, true),
      at: v.getUint32(p + 42, true),
    })
    p += 46 + lens[0] + lens[1] + lens[2]
  }
  return out
}

async function unpack(b: Uint8Array, base: number, entries: ZipEntry[]): Promise<Record<string, NpyArray>> {
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength)
  const out: Record<string, NpyArray> = {}
  for (const e of entries) {
    const at = e.at - base
    const from = at + 30 + v.getUint16(at + 26, true) + v.getUint16(at + 28, true)
    const body = b.subarray(from, from + e.size)
    const key = e.name.split('/').pop() || e.name
    out[key] = npy(e.method ? await inflate(body) : body)
  }
  return out
}

export async function npz(buffer: ArrayBuffer | Uint8Array): Promise<Record<string, NpyArray>> {
  const b = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer)
  const d = directory(b)
  return unpack(b, 0, listing(b.subarray(d.at), d.count))
}

function rms(x: Float32Array, from = 0, n = x.length - from): Float32Array {
  let ss = 0
  for (let i = from; i < from + n; i++) ss += x[i] * x[i]
  const k = 1 / Math.sqrt(ss / n + EPS)
  const out = new Float32Array(n)
  for (let i = 0; i < n; i++) out[i] = x[from + i] * k
  return out
}

function headnorm(x: Float32Array, weight: Float32Array, H: number): Float32Array {
  const hd = weight.length
  for (let h = 0; h < H; h++) {
    let ss = 0
    for (let d = 0; d < hd; d++) ss += x[h * hd + d] ** 2
    const k = 1 / Math.sqrt(ss / hd + EPS)
    for (let d = 0; d < hd; d++) x[h * hd + d] *= k * weight[d]
  }
  return x
}

function rotate(x: Float32Array, cos: Float32Array, sin: Float32Array, H: number): void {
  const half = cos.length
  for (let h = 0; h < H; h++) {
    for (let d = 0, o = 2 * h * half; d < half; d++) {
      const a = x[o + d]
      const b = x[o + d + half]
      x[o + d] = a * cos[d] + b * sin[d]
      x[o + d + half] = b * cos[d] - a * sin[d]
    }
  }
}

function attend(q: Float32Array, K: Float32Array, V: Float32Array, n: number, H: number): Float32Array {
  const C = q.length
  const hd = C / H
  const out = new Float32Array(C)
  const p = new Float32Array(n)
  const scale = hd ** -0.5
  for (let h = 0; h < H; h++) {
    const o = h * hd
    let top = -Infinity
    let total = 0
    for (let j = 0; j < n; j++) {
      let a = 0
      for (let d = 0, at = j * C + o; d < hd; d++) a += K[at + d] * q[o + d]
      p[j] = a * scale
      if (p[j] > top) top = p[j]
    }
    for (let j = 0; j < n; j++) total += p[j] = Math.exp(p[j] - top)
    for (let j = 0; j < n; j++) {
      const w = p[j] / total
      for (let d = 0, at = j * C + o; d < hd; d++) out[o + d] += w * V[at + d]
    }
  }
  return out
}

function add(x: Float32Array, y: Float32Array): void {
  for (let i = 0; i < x.length; i++) x[i] += y[i]
}

export function mulberry(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const tick = () =>
  new Promise<void>((done) => {
    const c = new MessageChannel()
    c.port1.onmessage = () => {
      c.port1.close()
      done()
    }
    c.port2.postMessage(0)
  })

export interface PenTune {
  guidance: number | null
  ink: number | null
  strokes?: number | null
  minP?: number | null
  cfgDecay?: boolean
}

type LayerMap = Record<string, QuantizedMatrix | Float32Array>

export class Pen {
  pen_rotary = false
  label_drop = 0
  hint = 0
  format = 1
  vector = 0
  text_end = 0
  max_text_length = 64
  max_seq_length = 2048
  block_size = 2048
  n_layer = 0
  n_head = 0
  bands = 0
  grid = 0.02
  q4_cols?: Record<string, number>
  encoder: ((text: string) => Float32Array) | null = null

  w: Record<string, QuantizedMatrix | NumericTypedArray> = {}
  writers: string[] = []
  PAD = 0
  END = 0
  WORD = 0
  BOS = 0
  paths: Array<Array<[number, number]>> = []
  deltas: Array<[number, number]> = []
  C = 0
  hd = 0
  freq = new Float32Array(0)
  inv = new Float32Array(0)
  seq_freq = new Float32Array(0)
  pen_freq = new Float32Array(0)
  layers: LayerMap[] = []
  backend: MatvecBackend = createJsBackend()

  static async create(buffer: ArrayBuffer | Uint8Array): Promise<Pen> {
    const z = await npz(buffer)
    const pen = new Pen(z)
    pen.backend = await createAcceleratedBackend(pen.w)
    return pen
  }

  constructor(z: Record<string, NpyArray>) {
    if (!z.meta || !z.merges || !z.writers) {
      throw new Error('This .npz file does not look like a packed DrawGPT handwriting or sketch model')
    }
    Object.assign(
      this,
      { pen_rotary: false, label_drop: 0, hint: 0, format: 1, vector: 0, encoder: null },
      JSON.parse((z.meta.data as string[])[0])
    )
    if (this.format > FORMAT) {
      throw new Error(`This model uses format ${this.format}, supported up to ${FORMAT}`)
    }
    const w: Record<string, QuantizedMatrix | NumericTypedArray> = (this.w = {})
    const q4Cols = this.q4_cols ?? {}
    for (const [k, a] of Object.entries(z)) {
      if (['meta', 'merges', 'writers'].includes(k) || k.endsWith('.scale')) continue
      if (k.endsWith('.q4')) {
        const base = k.slice(0, -3)
        const rows = a.shape[0]
        const cols = q4Cols[base] ?? a.shape[1] * 2
        w[base] = {
          q: unpackQ4(a.data as Uint8Array, rows, cols),
          s: z[base + '.scale'].data as Float32Array,
          r: rows,
          c: cols,
        }
        continue
      }
      w[k] =
        a.shape.length === 2
          ? {
              q: a.data as Int8Array,
              s: z[k + '.scale'].data as Float32Array,
              r: a.shape[0],
              c: a.shape[1],
            }
          : (a.data as NumericTypedArray)
    }
    this.writers = z.writers.data as string[]
    const m = z.merges.data as Int32Array
    const n = N_BASE + m.length / 3
    this.PAD = n
    this.END = n + 1
    this.WORD = n + 2
    this.BOS = n + 3

    const rawPaths: Array<Array<[number, number]>> = Array.from({ length: n + 4 }, (_, i) =>
      i < 8 ? [DIRECTIONS[i]] : []
    )
    for (let i = 0; i < m.length; i += 3) {
      rawPaths[m[i + 2]] = rawPaths[m[i]].concat(rawPaths[m[i + 1]])
    }
    this.paths = rawPaths.map((path) => {
      let x = 0
      let y = 0
      return path.map(([dx, dy]) => [(x += dx), (y += dy)] as [number, number])
    })
    this.deltas = this.paths.map((p) => (p.length ? p[p.length - 1] : [0, 0]))
    const tokEmb = w['tok_emb.weight'] as QuantizedMatrix
    this.C = tokEmb.c
    const hd = (this.hd = this.C / this.n_head)
    const half = hd / 2
    const nq = hd >> 2
    const mq = (half - nq) >> 1
    this.freq = Float32Array.from({ length: this.bands }, (_, k) => Math.PI / 2 ** (k + 1))
    this.inv = Float32Array.from({ length: half }, (_, d) => 10000 ** -((2 * d) / hd))
    this.seq_freq = Float32Array.from({ length: nq }, (_, k) => 10000 ** -(k / nq))
    this.pen_freq = Float32Array.from(
      { length: mq },
      (_, k) => (2 * Math.PI) / (4 * 128 ** (k / Math.max(mq - 1, 1)))
    )
    const layerKeys = [
      'attn.q',
      'attn.kv',
      'attn.proj',
      'attn.q_norm',
      'attn.k_norm',
      'cross_attn.q',
      'cross_attn.kv',
      'cross_attn.proj',
      'cross_attn.q_norm',
      'cross_attn.k_norm',
      'fc',
      'fc_out',
    ]
    this.layers = Array.from({ length: this.n_layer }, (_, i) =>
      Object.fromEntries(
        layerKeys.map((k) => [k, w[`blocks.${i}.${k}.weight`] as QuantizedMatrix | Float32Array])
      )
    )
  }

  private mv(W: QuantizedMatrix, x: Float32Array): Float32Array {
    return this.backend.matvec(W, x)
  }

  private mv2(W: QuantizedMatrix, x0: Float32Array, x1: Float32Array): [Float32Array, Float32Array] {
    return this.backend.matvec2(W, x0, x1)
  }

  private row(W: QuantizedMatrix, i: number): Float32Array {
    return this.backend.row(W, i)
  }

  style(writer: string | Float32Array): Float32Array {
    if (typeof writer !== 'string') return writer
    const idx = this.writers.indexOf(writer)
    return this.row(this.w['writer_emb.weight'] as QuantizedMatrix, idx >= 0 ? idx : 0)
  }

  told(text: string | Float32Array): Float32Array {
    if (typeof text !== 'string') return text
    if (!text) return new Float32Array(this.vector)
    if (!this.encoder) throw new Error('Drawing model needs Words encoder')
    return this.encoder(text)
  }

  rotary(t: number, px: number, py: number): [Float32Array, Float32Array] {
    const half = this.hd / 2
    const cos = new Float32Array(half)
    const sin = new Float32Array(half)
    const nq = this.seq_freq.length
    const mq = this.pen_freq.length
    for (let d = 0; d < half; d++) {
      const a = !this.pen_rotary
        ? t * this.inv[d]
        : d < nq
          ? t * this.seq_freq[d]
          : d < nq + mq
            ? px * this.pen_freq[d - nq]
            : py * this.pen_freq[d - nq - mq]
      cos[d] = Math.cos(a)
      sin[d] = Math.sin(a)
    }
    return [cos, sin]
  }

  context(text: string, v: Float32Array, hints: Array<[number, number]>) {
    const w = this.w
    const C = this.C
    const H = this.n_head
    const rows: Float32Array[] = [rms(v)]
    if (this.vector) {
      const told = this.told(text)
      const flags = new Float32Array(40)
      for (const [, i] of hints) flags[i - 258] = 1
      if (told.some((x) => x)) {
        const c = this.mv(w['ctx_proj.weight'] as QuantizedMatrix, told)
        add(c, this.row(w['ctx_slot.weight'] as QuantizedMatrix, 0))
        for (let k = 0; k < 4; k++) rows.push(rms(c, (k * c.length) / 4, c.length / 4))
      }
      if (flags.some((x) => x)) {
        rows.push(rms(this.mv(w['hint_proj.weight'] as QuantizedMatrix, flags)))
      }
    } else {
      const ids = [...new TextEncoder().encode(text)]
        .map((b) => b + 1)
        .slice(0, this.max_text_length - 4 * Number(Boolean(this.hint)))
      if (this.text_end) ids.push(257)
      const at = ids.map((_, i) => i).concat(hints.map((h) => h[0]))
      ids.push(...hints.map((h) => h[1]))
      ids.forEach((id, k) => {
        const e = this.row(w['ctx_emb.weight'] as QuantizedMatrix, id)
        add(e, this.row(w['ctx_pos_emb.weight'] as QuantizedMatrix, at[k]))
        rows.push(rms(e))
      })
    }
    return this.layers.map((L) => {
      const K = new Float32Array(rows.length * C)
      const V = new Float32Array(rows.length * C)
      rows.forEach((c, j) => {
        const kv = this.mv(L['cross_attn.kv'] as QuantizedMatrix, c)
        K.set(headnorm(kv.subarray(0, C), L['cross_attn.k_norm'] as Float32Array, H), j * C)
        V.set(kv.subarray(C), j * C)
      })
      return { K, V, n: rows.length }
    })
  }

  *raw(
    text: string,
    writer: string | Float32Array = '',
    prefix: number[][] = [],
    temperature = 0,
    topK: number | null = null,
    rng: () => number = Math.random,
    guidance: number | null = null,
    ink: number | null = null,
    strokes: number | null = null,
    live: PenTune | null = null
  ): Generator<number> {
    const w = this.w
    const C = this.C
    const H = this.n_head
    const set: PenTune = live || { guidance, ink, strokes }
    const pushed = () => set.guidance ?? (this.label_drop ? 2 : 1)
    if (pushed() !== 1 && !this.label_drop) {
      throw new Error('guidance needs a model trained with --label_drop; this one was not')
    }
    const clip = (val: number | null | undefined) =>
      val == null ? null : Math.min(99, Math.max(0, Math.round(val)))
    const v = this.style(writer)
    const seq = [this.BOS, ...prefix.flatMap((word) => [...word, this.WORD, this.WORD])]
    const given = seq.length
    const n = Math.min(this.max_seq_length, this.block_size)
    const texts = (live ? this.label_drop : pushed() !== 1) ? [text, ''] : [text]
    const S = texts.length
    const K = this.layers.map(() => texts.map(() => new Float32Array(n * C)))
    const V = this.layers.map(() => texts.map(() => new Float32Array(n * C)))
    let cross: ReturnType<Pen['context']>[] = []
    let asked: string | undefined

    const told = () => {
      const want = this.hint ? [clip(set.ink == null ? null : 2 * set.ink), clip(set.strokes)] : []
      if (String(want) === asked) return
      const digits = want.flatMap((num) => (num == null ? [null, null] : [Math.floor(num / 10), num % 10]))
      const hints: Array<[number, number]> = digits
        .map((d, k) => [this.max_text_length + this.text_end - 4 + k, 258 + 10 * k + (d ?? 0)] as [number, number])
        .filter((_, k) => digits[k] != null)
      cross = texts.map((t) => this.context(t, v, hints))
      asked = String(want)
    }

    const feats = new Float32Array(4 * this.bands)
    const residScale = w['resid_scale'] as Float32Array
    const x0Scale = w['x0_scale'] as Float32Array
    let px = 0
    let py = 0

    for (let t = 0; t < n - 1; t++) {
      told()
      px += this.deltas[seq[t]][0]
      py += this.deltas[seq[t]][1]
      const e = this.row(w['tok_emb.weight'] as QuantizedMatrix, seq[t])
      if (this.bands) {
        const B = this.bands
        for (let k = 0; k < B; k++) {
          feats[k] = Math.sin(px * this.freq[k])
          feats[B + k] = Math.cos(px * this.freq[k])
          feats[2 * B + k] = Math.sin(py * this.freq[k])
          feats[3 * B + k] = Math.cos(py * this.freq[k])
        }
        add(e, this.mv(w['pen_pos_proj.weight'] as QuantizedMatrix, feats))
      }
      const x0 = rms(e)
      const [cos, sin] = this.rotary(t, px, py)
      const xs = cross.map(() => x0.slice())
      this.layers.forEach((L, i) => {
        const a0 = residScale[i]
        const b0 = x0Scale[i]
        if (S === 2) {
          const xCond = xs[0]
          const xUncond = xs[1]
          for (let d = 0; d < C; d++) {
            xCond[d] = a0 * xCond[d] + b0 * x0[d]
            xUncond[d] = a0 * xUncond[d] + b0 * x0[d]
          }
          const aCond = rms(xCond)
          const aUncond = rms(xUncond)
          const [kv0, kv1] = this.mv2(L['attn.kv'] as QuantizedMatrix, aCond, aUncond)
          const [q0Raw, q1Raw] = this.mv2(L['attn.q'] as QuantizedMatrix, aCond, aUncond)
          const qNorm = L['attn.q_norm'] as Float32Array
          const kNorm = L['attn.k_norm'] as Float32Array
          const q0 = headnorm(q0Raw, qNorm, H)
          const q1 = headnorm(q1Raw, qNorm, H)
          const k0 = headnorm(kv0.subarray(0, C), kNorm, H)
          const k1 = headnorm(kv1.subarray(0, C), kNorm, H)
          rotate(q0, cos, sin, H)
          rotate(k0, cos, sin, H)
          rotate(q1, cos, sin, H)
          rotate(k1, cos, sin, H)
          K[i][0].set(k0, t * C)
          V[i][0].set(kv0.subarray(C), t * C)
          K[i][1].set(k1, t * C)
          V[i][1].set(kv1.subarray(C), t * C)
          const [ap0, ap1] = this.mv2(
            L['attn.proj'] as QuantizedMatrix,
            attend(q0, K[i][0], V[i][0], t + 1, H),
            attend(q1, K[i][1], V[i][1], t + 1, H)
          )
          add(xCond, ap0)
          add(xUncond, ap1)
          const [cq0Raw, cq1Raw] = this.mv2(L['cross_attn.q'] as QuantizedMatrix, rms(xCond), rms(xUncond))
          const cqNorm = L['cross_attn.q_norm'] as Float32Array
          const cq0 = headnorm(cq0Raw, cqNorm, H)
          const cq1 = headnorm(cq1Raw, cqNorm, H)
          const ctx0 = cross[0][i]
          const ctx1 = cross[1][i]
          const [cap0, cap1] = this.mv2(
            L['cross_attn.proj'] as QuantizedMatrix,
            attend(cq0, ctx0.K, ctx0.V, ctx0.n, H),
            attend(cq1, ctx1.K, ctx1.V, ctx1.n, H)
          )
          add(xCond, cap0)
          add(xUncond, cap1)
          const [h0, h1] = this.mv2(L['fc'] as QuantizedMatrix, rms(xCond), rms(xUncond))
          for (let d = 0; d < h0.length; d++) {
            h0[d] = Math.max(h0[d], 0) ** 2
            h1[d] = Math.max(h1[d], 0) ** 2
          }
          const [fo0, fo1] = this.mv2(L['fc_out'] as QuantizedMatrix, h0, h1)
          add(xCond, fo0)
          add(xUncond, fo1)
        } else {
          xs.forEach((x, s) => {
            for (let d = 0; d < C; d++) x[d] = a0 * x[d] + b0 * x0[d]
            const a = rms(x)
            const kv = this.mv(L['attn.kv'] as QuantizedMatrix, a)
            const q = headnorm(this.mv(L['attn.q'] as QuantizedMatrix, a), L['attn.q_norm'] as Float32Array, H)
            const k = headnorm(kv.subarray(0, C), L['attn.k_norm'] as Float32Array, H)
            rotate(q, cos, sin, H)
            rotate(k, cos, sin, H)
            K[i][s].set(k, t * C)
            V[i][s].set(kv.subarray(C), t * C)
            add(x, this.mv(L['attn.proj'] as QuantizedMatrix, attend(q, K[i][s], V[i][s], t + 1, H)))
            const cq = headnorm(
              this.mv(L['cross_attn.q'] as QuantizedMatrix, rms(x)),
              L['cross_attn.q_norm'] as Float32Array,
              H
            )
            const toldCtx = cross[s][i]
            add(x, this.mv(L['cross_attn.proj'] as QuantizedMatrix, attend(cq, toldCtx.K, toldCtx.V, toldCtx.n, H)))
            const h = this.mv(L['fc'] as QuantizedMatrix, rms(x))
            for (let d = 0; d < h.length; d++) h[d] = Math.max(h[d], 0) ** 2
            add(x, this.mv(L['fc_out'] as QuantizedMatrix, h))
          })
        }
      })
      if (t < given - 1) continue
      const toLogp = (l: Float32Array) => {
        let top = -Infinity
        let total = 0
        for (let i = 0; i < l.length; i++) {
          l[i] = 15 * Math.tanh(l[i] / 15)
          if (l[i] > top) top = l[i]
        }
        for (let i = 0; i < l.length; i++) total += Math.exp(l[i] - top)
        const logTotal = Math.log(total)
        return l.map((u) => u - top - logTotal)
      }
      const logp =
        S === 2
          ? this.mv2(w['head.weight'] as QuantizedMatrix, rms(xs[0]), rms(xs[1])).map(toLogp)
          : xs.map((x) => toLogp(this.mv(w['head.weight'] as QuantizedMatrix, rms(x))))
      const baseG = pushed()
      const rampTokens = set.strokes ? Math.max(90, set.strokes * 12) : 200
      const effG =
        S === 1
          ? 1
          : set.cfgDecay && baseG > 1
            ? baseG * (1.1 - 0.5 * Math.min(1, t / rampTokens))
            : baseG
      const mixed = S === 1 ? logp[0] : logp[1].map((u, i) => u + effG * (logp[0][i] - u))
      let next = 0
      if (temperature > 0) {
        const floor = topK ? Float32Array.from(mixed).sort()[mixed.length - topK] : -Infinity
        let cutFloor = floor
        if (set.minP && set.minP > 0 && set.minP < 1) {
          let rawTop = -Infinity
          for (let i = 0; i < mixed.length; i++) {
            if (mixed[i] >= floor && mixed[i] > rawTop) rawTop = mixed[i]
          }
          if (rawTop > -Infinity) cutFloor = Math.max(floor, rawTop + Math.log(set.minP))
        }
        let top = -Infinity
        let total = 0
        for (let i = 0; i < mixed.length; i++) {
          mixed[i] = mixed[i] < cutFloor ? -Infinity : mixed[i] / temperature
          if (mixed[i] > top) top = mixed[i]
        }
        for (let i = 0; i < mixed.length; i++) total += mixed[i] = Math.exp(mixed[i] - top)
        let u = rng() * total
        while (next < mixed.length - 1 && (u -= mixed[next]) >= 0) next++
      } else {
        for (let i = 1; i < mixed.length; i++) if (mixed[i] > mixed[next]) next = i
      }
      seq.push(next)
      yield next
      if (next === this.END) return
    }
  }

  tokens(
    text: string,
    writer: string | Float32Array = '',
    prefix: number[][] = [],
    temperature = 0,
    topK: number | null = null,
    rng: () => number = Math.random
  ): number[][] {
    const out = [...this.raw(text, writer, prefix, temperature, topK, rng)]
    const done = out[out.length - 1] === this.END
    const words: number[][] = [[]]
    for (const t of done ? out.slice(0, -1) : out) {
      if (t === this.WORD) words.push([])
      else words[words.length - 1].push(t)
    }
    return words.filter((u) => u.length).slice(0, done ? undefined : -1)
  }

  decode(tokens: number[]): Float32Array {
    const p: number[] = []
    let x = 0
    let y = 0
    let down = false
    for (const t of tokens) {
      if (t === DOWN) {
        down = true
        p.push(x, y, 1)
      } else if (t === UP) {
        if (down) p.push(x, y, 0)
        down = false
      } else if (this.paths[t]?.length) {
        if (down) for (const [dx, dy] of this.paths[t]) p.push(x + dx, y + dy, 1)
        x += this.deltas[t][0]
        y += this.deltas[t][1]
      }
    }
    const out = Float64Array.from(p, (u, i) => (i % 3 === 2 ? u : u * this.grid))
    const raw = out.slice()
    for (const [a, b] of spans(raw)) {
      for (let i = a + 1; b - a >= 3 && i < b - 1; i++) {
        out[3 * i] = (raw[3 * i - 3] + raw[3 * i] + raw[3 * i + 3]) / 3
        out[3 * i + 1] = (raw[3 * i - 2] + raw[3 * i + 1] + raw[3 * i + 4]) / 3
      }
      curve(
        Array.from({ length: b - a }, (_, i) => [out[3 * (a + i)], out[3 * (a + i) + 1]]),
        this.grid
      ).forEach(([cx, cy], i) => {
        out[3 * (a + i)] = cx
        out[3 * (a + i) + 1] = cy
      })
    }
    return Float32Array.from(out)
  }

  async *draw(
    text: string,
    source = '',
    temperature = 0.6,
    topK: number | null = null,
    rng: () => number = Math.random,
    guidance: number | null = null,
    ink: number | null = null,
    strokes: number | null = null,
    live: PenTune | null = null,
    every = 8
  ): AsyncGenerator<Float32Array> {
    const tokens: number[] = []
    for (const t of this.raw(text, source, [], temperature, topK, rng, guidance, ink, strokes, live)) {
      if (t < this.PAD) tokens.push(t)
      if (tokens.length % every === 0) {
        yield this.decode(tokens)
        await tick()
      }
    }
    yield this.decode(tokens)
  }

  async *writeLines(
    text: string,
    writer = '',
    temperature = 0,
    seed = 0,
    nAtATime = 2
  ): AsyncGenerator<{ kind: 'word'; points: Float32Array } | { kind: 'newline' }> {
    const rng = mulberry(seed)
    const lines = text.replace(/\r\n/g, '\n').split('\n')
    const byteLen = (s: string) => new TextEncoder().encode(s).length
    let prior: string[] = []
    let priorTokens: number[][] = []

    for (let li = 0; li < lines.length; li++) {
      if (li > 0) yield { kind: 'newline' }
      const words = lines[li].trim().split(/\s+/).filter(Boolean)
      if (!words.length) continue
      for (let i = 0; i < words.length; i += nAtATime) {
        const chunk = words.slice(i, i + nAtATime)
        if (byteLen([...prior, ...chunk].join(' ')) > this.max_text_length) {
          prior = []
          priorTokens = []
        }
        let tokens = this.tokens([...prior, ...chunk].join(' '), writer, priorTokens, temperature, null, rng)
        for (const word of chunk.slice(tokens.length)) {
          tokens.push(this.tokens(word, writer, [], temperature, null, rng)[0] || [])
        }
        tokens = tokens.slice(0, chunk.length)
        for (const t of tokens) {
          yield { kind: 'word', points: this.decode(t) }
        }
        await tick()
        if (tokens.every((t) => t.length)) {
          prior = chunk.slice(-1)
          priorTokens = tokens.slice(-1)
        } else {
          prior = []
          priorTokens = []
        }
      }
    }
  }
}

function corners(s: Array<[number, number]>, tol: number): Array<[number, number]> {
  const keep = new Set([0, s.length - 1])
  const todo: Array<[number, number]> = [[0, s.length - 1]]
  while (todo.length) {
    const [i, j] = todo.pop()!
    const dx = s[j][0] - s[i][0]
    const dy = s[j][1] - s[i][1]
    const L2 = dx * dx + dy * dy
    let far = tol
    let at = -1
    for (let k = i + 1; k < j; k++) {
      const px = s[k][0] - s[i][0]
      const py = s[k][1] - s[i][1]
      const t = L2 ? Math.max(0, Math.min(1, (px * dx + py * dy) / L2)) : 0
      const ex = px - t * dx
      const ey = py - t * dy
      const d = Math.sqrt(ex * ex + ey * ey)
      if (d > far) {
        far = d
        at = k
      }
    }
    if (at >= 0) {
      todo.push([i, at], [at, j])
      keep.add(at)
    }
  }
  return [...keep].sort((a, b) => a - b).map((k) => s[k])
}

function chaikin(c: Array<[number, number]>, closed = false, times = 4): Array<[number, number]> {
  for (let n = 0; n < times && c.length > 2; n++) {
    const cut: Array<[number, number]> = []
    const edges = closed ? c.length : c.length - 1
    for (let i = 0; i < edges; i++) {
      const a = c[i]
      const b = c[(i + 1) % c.length]
      cut.push(
        [0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]],
        [0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]]
      )
    }
    if (!closed) {
      cut[0] = c[0]
      cut[cut.length - 1] = c[c.length - 1]
    }
    c = cut
  }
  return closed ? [...c, c[0]] : c
}

function lengths(c: Array<[number, number]>): number[] {
  const L = [0]
  for (let i = 1; i < c.length; i++) {
    const dx = c[i][0] - c[i - 1][0]
    const dy = c[i][1] - c[i - 1][1]
    L.push(L[i - 1] + Math.sqrt(dx * dx + dy * dy))
  }
  return L
}

function resample(c: Array<[number, number]>, n: number): Array<[number, number]> {
  const L = lengths(c)
  const out: Array<[number, number]> = []
  for (let k = 0, i = 0; k <= n; k++) {
    const t = (L[L.length - 1] * k) / n
    while (i < c.length - 2 && L[i + 1] < t) i++
    const span = L[i + 1] - L[i]
    const f = span > 0 ? Math.min(1, (t - L[i]) / span) : 0
    out.push([c[i][0] + f * (c[i + 1][0] - c[i][0]), c[i][1] + f * (c[i + 1][1] - c[i][1])])
  }
  return out
}

export function curve(s: Array<[number, number]>, grid: number): Array<[number, number]> {
  const u = s.filter((q, i) => !i || q[0] !== s[i - 1][0] || q[1] !== s[i - 1][1])
  if (!grid || u.length < 3) return s
  const c = corners(u, grid / 2)
  const m = c.length
  const by = (a: [number, number], b: [number, number]): [number, number] => [b[0] - a[0], b[1] - a[1]]
  const sharp = (a: [number, number], b: [number, number]) =>
    a[0] * b[0] + a[1] * b[1] <= -0.5 * Math.sqrt((a[0] * a[0] + a[1] * a[1]) * (b[0] * b[0] + b[1] * b[1]))
  const cuts = [0]
  for (let k = 1; k < m - 1; k++) {
    if (sharp(by(c[k - 1], c[k]), by(c[k], c[k + 1]))) cuts.push(k)
  }
  cuts.push(m - 1)
  const gap = by(c[0], c[m - 1])
  const loop =
    m > 4 &&
    cuts.length === 2 &&
    Math.sqrt(gap[0] * gap[0] + gap[1] * gap[1]) < grid &&
    !sharp(by(c[m - 2], c[0]), by(c[0], c[1]))
  const pieces = loop
    ? [chaikin(c.slice(0, -1), true)]
    : cuts.slice(1).map((k, i) => chaikin(c.slice(cuts[i], k + 1)))
  const ends: number[] = []
  for (const q of pieces) ends.push((ends[ends.length - 1] || 0) + lengths(q)[q.length - 1])
  const total = ends[ends.length - 1]
  if (!total) return s
  const n = ends.map((e, i) =>
    Math.max(
      1,
      Math.floor((e / total) * (s.length - 1) + 0.5) -
        (i ? Math.floor((ends[i - 1] / total) * (s.length - 1) + 0.5) : 0)
    )
  )
  while (n.reduce((a, b) => a + b) > s.length - 1) n[n.indexOf(Math.max(...n))]--
  return pieces.flatMap((q, i) => resample(q, n[i]).slice(i ? 1 : 0))
}

export function spans(p: ArrayLike<number>): Array<[number, number]> {
  const out: Array<[number, number]> = []
  for (let i = 0, a = -1, n = p.length / 3; i <= n; i++) {
    const down = i < n && p[3 * i + 2] === 1
    if (down && a < 0) a = i
    if (!down && a >= 0) {
      out.push([a, i])
      a = -1
    }
  }
  return out
}

const SPLIT = /'s|'t|'re|'ve|'m|'ll|'d|\p{L}+|\p{N}|[^\s\p{L}\p{N}]+/gu
const BYTES = (() => {
  const seen = [...Array(256).keys()].filter((b) => (b >= 33 && b <= 126) || (b >= 161 && b <= 172) || b >= 174)
  let n = 0
  return Array.from({ length: 256 }, (_, b) => String.fromCharCode(seen.includes(b) ? b : 256 + n++))
})()

function erf(x: number): number {
  const t = 1 / (1 + 0.3275911 * Math.abs(x))
  const y =
    1 -
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) *
      t *
      Math.exp(-x * x))
  return x < 0 ? -y : y
}

function norm(x: Float32Array, weight: Float32Array, bias: Float32Array, eps: number): Float32Array {
  const n = x.length
  const out = new Float32Array(n)
  let mean = 0
  let v = 0
  for (let i = 0; i < n; i++) mean += x[i] / n
  for (let i = 0; i < n; i++) v += (x[i] - mean) ** 2 / n
  const k = 1 / Math.sqrt(v + eps)
  for (let i = 0; i < n; i++) out[i] = (x[i] - mean) * k * weight[i] + bias[i]
  return out
}

export class Words {
  bos = 0
  eos = 0
  positions = 77
  width = 512
  n_head = 8
  n_layer = 12
  eps = 1e-5
  q4_cols?: Record<string, number>
  w: Record<string, QuantizedMatrix | Float32Array> = {}
  ids = new Map<string, number>()
  ranks = new Map<string, number>()
  backend: MatvecBackend = createJsBackend()

  static async create(buffer: ArrayBuffer | Uint8Array): Promise<Words> {
    const z = await npz(buffer)
    const words = new Words(z)
    words.backend = await createAcceleratedBackend(words.w)
    return words
  }

  constructor(z: Record<string, NpyArray>) {
    if (!z.meta || !z.tokenizer) {
      throw new Error('This .npz file does not look like a packed DrawGPT words encoder')
    }
    Object.assign(this, JSON.parse((z.meta.data as string[])[0]))
    const w: Record<string, QuantizedMatrix | Float32Array> = (this.w = {})
    const t = JSON.parse(new TextDecoder().decode(z.tokenizer.data as Uint8Array)) as {
      vocab: string[]
      merges: string[]
    }
    const q4Cols = this.q4_cols ?? {}
    for (const [k, a] of Object.entries(z)) {
      if (['meta', 'tokenizer'].includes(k) || k.endsWith('.scale')) continue
      if (k.endsWith('.q4')) {
        const base = k.slice(0, -3)
        const rows = a.shape[0]
        const cols = q4Cols[base] ?? a.shape[1] * 2
        w[base] = {
          q: unpackQ4(a.data as Uint8Array, rows, cols),
          s: z[base + '.scale'].data as Float32Array,
          r: rows,
          c: cols,
        }
        continue
      }
      w[k] =
        a.shape.length === 2
          ? {
              q: a.data as Int8Array,
              s: z[k + '.scale'].data as Float32Array,
              r: a.shape[0],
              c: a.shape[1],
            }
          : (a.data as Float32Array)
    }
    this.ids = new Map(t.vocab.map((token, i) => [token, i]))
    this.ranks = new Map(t.merges.map((pair, i) => [pair, i]))
  }

  tokens(text: string): number[] {
    const out = [this.bos]
    for (const word of text.normalize('NFC').replace(/\s+/g, ' ').toLowerCase().match(SPLIT) || []) {
      const s = [...new TextEncoder().encode(word)].map((b) => BYTES[b])
      s[s.length - 1] += '</w>'
      for (;;) {
        let best = Infinity
        let at = -1
        for (let i = 0; i < s.length - 1; i++) {
          const r = this.ranks.get(s[i] + ' ' + s[i + 1])
          if (r !== undefined && r < best) {
            best = r
            at = i
          }
        }
        if (at < 0) break
        const [a, b] = [s[at], s[at + 1]]
        for (let i = 0; i < s.length - 1; i++) {
          if (s[i] === a && s[i + 1] === b) s.splice(i, 2, a + b)
        }
      }
      out.push(...s.map((u) => this.ids.get(u) ?? this.eos))
    }
    return [...out.slice(0, this.positions - 1), this.eos]
  }

  linear(name: string, x: Float32Array): Float32Array {
    const out = this.backend.matvec(this.w[name + '.weight'] as QuantizedMatrix, x)
    const b = this.w[name + '.bias'] as Float32Array
    for (let i = 0; i < out.length; i++) out[i] += b[i]
    return out
  }

  encode(text: string): Float32Array {
    const w = this.w
    const ids = this.tokens(text)
    const C = this.width
    const H = this.n_head
    const hd = C / H
    let x = ids.map((id, t) => {
      const e = this.backend.row(w['embeddings.token_embedding.weight'] as QuantizedMatrix, id)
      add(e, this.backend.row(w['embeddings.position_embedding.weight'] as QuantizedMatrix, t))
      return e
    })
    for (let l = 0; l < this.n_layer; l++) {
      const p = `encoder.layers.${l}.`
      const h = x.map((u) =>
        norm(u, w[p + 'layer_norm1.weight'] as Float32Array, w[p + 'layer_norm1.bias'] as Float32Array, this.eps)
      )
      const [q, k, v] = (['q', 'k', 'v'] as const).map((n) => h.map((u) => this.linear(`${p}self_attn.${n}_proj`, u)))
      x = x.map((u, t) => {
        const a = new Float32Array(C)
        for (let j = 0; j < H; j++) {
          const s = Float32Array.from({ length: t + 1 }, (_, i) => {
            let dot = 0
            for (let d = j * hd; d < (j + 1) * hd; d++) dot += q[t][d] * k[i][d]
            return dot * hd ** -0.5
          })
          const top = Math.max(...s)
          let total = 0
          for (let i = 0; i <= t; i++) total += s[i] = Math.exp(s[i] - top)
          for (let i = 0; i <= t; i++) {
            for (let d = j * hd; d < (j + 1) * hd; d++) a[d] += (s[i] / total) * v[i][d]
          }
        }
        const proj = this.linear(p + 'self_attn.out_proj', a)
        const y = proj.map((o, d) => o + u[d])
        const m = this.linear(
          p + 'mlp.fc1',
          norm(y, w[p + 'layer_norm2.weight'] as Float32Array, w[p + 'layer_norm2.bias'] as Float32Array, this.eps)
        )
        for (let d = 0; d < m.length; d++) m[d] *= 0.5 * (1 + erf(m[d] / Math.SQRT2))
        const fc2 = this.linear(p + 'mlp.fc2', m)
        return fc2.map((o, d) => o + y[d])
      })
    }
    const out = this.linear(
      'head',
      norm(x[x.length - 1], w['final_layer_norm.weight'] as Float32Array, w['final_layer_norm.bias'] as Float32Array, this.eps)
    )
    const length = Math.hypot(...out)
    return out.map((u) => u / length)
  }
}
