// Self-check for the Quick photo-to-line pipeline (classicLineArt + traceCenterlines). Run (Node 18+):
//   npx esbuild src/utils/centerline.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/centerline-check.mjs && node node_modules/.cache/centerline-check.mjs
import type { LineImage, Stroke } from '../types/lineArt'
import { classicLineArt } from './classicLines'
import { traceCenterlines } from './centerline'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`centerline.check failed: ${msg}`)
}

const N = 512
function lineImage(w: number, h: number, ink: (x: number, y: number) => boolean): LineImage {
  const data = new Uint8ClampedArray(w * h).fill(255)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (ink(x + 0.5, y + 0.5)) data[y * w + x] = 0
  return { width: w, height: h, data }
}
// Deterministic PRNG so failures reproduce.
let seed = 7
const rand = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)

const len = (s: Stroke) => s.reduce((acc, p, i) => (i ? acc + Math.hypot(p[0] - s[i - 1][0], p[1] - s[i - 1][1]) : 0), 0)
function sane(name: string, strokes: Stroke[], canvas = 520, margin = 24): void {
  for (const s of strokes) {
    assert(s.length >= 2, `${name}: stroke with < 2 points`)
    for (const [x, y] of s) {
      assert(Number.isFinite(x) && Number.isFinite(y), `${name}: NaN point`)
      assert(x >= margin - 1 && x <= canvas - margin + 1 && y >= margin - 1 && y <= canvas - margin + 1, `${name}: point ${x},${y} outside canvas`)
    }
    assert(len(s) >= 3, `${name}: speck stroke of length ${len(s).toFixed(1)}`)
  }
}
const ring = (cx: number, cy: number, r0: number, r1: number) => (x: number, y: number) => {
  const d = Math.hypot(x - cx, y - cy)
  return d >= r0 && d <= r1
}
const rect = (x0: number, y0: number, x1: number, y1: number) => (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1

// 1. Thick ring -> one closed loop on the ring's centre radius.
{
  const s = traceCenterlines(lineImage(N, N, ring(256, 256, 80, 120)))
  sane('ring', s)
  assert(s.length === 1, `ring: expected 1 stroke, got ${s.length}`)
  const st = s[0]
  assert(Math.hypot(st[0][0] - st[st.length - 1][0], st[0][1] - st[st.length - 1][1]) < 1, 'ring: loop not closed')
  const scale = 472 / N
  for (const [x, y] of st) {
    const r = Math.hypot(x - 260, y - 260) / scale
    assert(r > 94 && r < 106, `ring: point radius ${r.toFixed(1)} off the centre line`)
  }
  assert(st.length < 120, `ring: ${st.length} points, simplification too weak`)
}

// 2. Thick cross -> two straight strokes running through the junction.
{
  const s = traceCenterlines(lineImage(N, N, (x, y) => rect(96, 236, 416, 276)(x, y) || rect(236, 96, 276, 416)(x, y)))
  sane('cross', s)
  assert(s.length === 2, `cross: expected 2 strokes, got ${s.length}`)
  for (const st of s) {
    const xs = st.map((p) => p[0]), ys = st.map((p) => p[1])
    const spanX = Math.max(...xs) - Math.min(...xs), spanY = Math.max(...ys) - Math.min(...ys)
    assert(Math.min(spanX, spanY) < 6 && Math.max(spanX, spanY) > 250, `cross: stroke not straight (${spanX.toFixed(0)}x${spanY.toFixed(0)})`)
  }
}

// 3. Letter-like "H": two uprights the crossbar meets -> 3 strokes.
{
  const H = (x: number, y: number) => rect(140, 100, 176, 412)(x, y) || rect(336, 100, 372, 412)(x, y) || rect(140, 238, 372, 274)(x, y)
  const s = traceCenterlines(lineImage(N, N, H))
  sane('H', s)
  assert(s.length === 3, `H: expected 3 strokes, got ${s.length}`)
}

// 4. Thick spiral -> one stroke.
{
  const spiral = (x: number, y: number) => {
    const dx = x - 256, dy = y - 256
    const r = Math.hypot(dx, dy)
    if (r < 30 || r > 220) return false
    const t = (Math.atan2(dy, dx) + Math.PI) / (2 * Math.PI) // 0..1
    const pitch = 48
    const phase = (r - t * pitch) / pitch
    return Math.abs(phase - Math.round(phase)) < 0.22
  }
  const s = traceCenterlines(lineImage(N, N, spiral))
  sane('spiral', s)
  assert(s.length === 1, `spiral: expected 1 stroke, got ${s.length}`)
}

// 5. Noise specks only -> nothing; specks plus a ring -> just the ring.
{
  const dots = new Set<number>()
  for (let k = 0; k < 400; k++) {
    const x = Math.floor(rand() * (N - 3)), y = Math.floor(rand() * (N - 3)), sz = 1 + Math.floor(rand() * 2)
    for (let dy = 0; dy < sz; dy++) for (let dx = 0; dx < sz; dx++) dots.add((y + dy) * N + x + dx)
  }
  const speck = (x: number, y: number) => dots.has(Math.floor(y) * N + Math.floor(x))
  const a = traceCenterlines(lineImage(N, N, speck))
  assert(a.length === 0, `specks: expected 0 strokes, got ${a.length}`)
  const ringFn = ring(256, 256, 150, 158)
  const b = traceCenterlines(lineImage(N, N, (x, y) => speck(x, y) || ringFn(x, y)))
  sane('specks+ring', b)
  assert(b.length === 1, `specks+ring: expected 1 stroke, got ${b.length}`)
}

// 6. cleanEdges drops a frame along the image border; non-square input is centred.
{
  const img = lineImage(300, 150, (x, y) => x < 4 || y < 4 || x > 296 || y > 146 || ring(150, 75, 30, 36)(x, y))
  const keep = traceCenterlines(img)
  const clean = traceCenterlines(img, { cleanEdges: true })
  sane('frame', keep)
  sane('frame clean', clean)
  assert(keep.length === 2 && clean.length === 1, `frame: expected 2 then 1 strokes, got ${keep.length} / ${clean.length}`)
  const xs = clean[0].map((p) => p[0]), ys = clean[0].map((p) => p[1])
  const mx = (Math.min(...xs) + Math.max(...xs)) / 2, my = (Math.min(...ys) + Math.max(...ys)) / 2
  assert(Math.abs(mx - 260) < 3 && Math.abs(my - 260) < 3, `frame: ring centre ${mx.toFixed(1)},${my.toFixed(1)} not at canvas centre`)
}

// 7. Degenerate input.
assert(traceCenterlines({ width: 0, height: 0, data: new Uint8ClampedArray(0) }).length === 0, 'empty image')
assert(traceCenterlines(lineImage(64, 64, () => false)).length === 0, 'blank image')
assert(traceCenterlines(lineImage(64, 64, () => true)).length <= 1, 'all-ink image')

// 8. Quick filter on a synthetic photo: grey gradient, dark disk, light noise.
function photo(w: number, h: number, shapes: number): ImageData {
  const data = new Uint8ClampedArray(w * h * 4)
  const disks = Array.from({ length: shapes }, () => [rand() * w, rand() * h, 10 + rand() * 60, rand() * 120] as const)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let v = 150 + (x / w) * 70 + (rand() - 0.5) * 12
      for (const [dx, dy, r, c] of disks) if (Math.hypot(x - dx, y - dy) < r) v = c + (rand() - 0.5) * 12
      const p = (y * w + x) * 4
      data[p] = data[p + 1] = data[p + 2] = v
      data[p + 3] = 255
    }
  }
  return { width: w, height: h, data, colorSpace: 'srgb' } as ImageData
}
{
  seed = 11
  const src = photo(N, N, 0)
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (Math.hypot(x - 256, y - 256) < 120) {
    const p = (y * N + x) * 4
    src.data[p] = src.data[p + 1] = src.data[p + 2] = 30
  }
  const li = classicLineArt(src)
  assert(li.width === N && li.height === N && li.data.length === N * N, 'classic: size')
  let edgeInk = 0, flatInk = 0
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    if (li.data[y * N + x] >= 128) continue
    const d = Math.hypot(x - 256, y - 256)
    if (Math.abs(d - 120) < 8) edgeInk++
    else flatInk++
  }
  assert(edgeInk > 400, `classic: disk outline missing (${edgeInk} ink px)`)
  assert(flatInk < 200, `classic: ${flatInk} ink px in flat areas`)
  const s = traceCenterlines(li)
  sane('classic disk', s)
  assert(s.length >= 1 && s.length <= 2, `classic disk: expected 1-2 strokes, got ${s.length}`)
}

// 9. Timing on a busy 512x512 synthetic photo.
{
  seed = 3
  const src = photo(N, N, 40)
  const time = (fn: () => void, runs = 5) => {
    fn()
    const t0 = performance.now()
    for (let i = 0; i < runs; i++) fn()
    return (performance.now() - t0) / runs
  }
  let li!: LineImage
  let strokes: Stroke[] = []
  const tClassic = time(() => { li = classicLineArt(src) })
  const tTrace = time(() => { strokes = traceCenterlines(li) })
  sane('busy', strokes)
  const pts = strokes.reduce((a, s) => a + s.length, 0)
  console.log(`512x512 busy photo: classicLineArt ${tClassic.toFixed(1)} ms, traceCenterlines ${tTrace.toFixed(1)} ms, ${strokes.length} strokes / ${pts} points`)
  for (const d of [0, 1]) {
    const n = traceCenterlines(classicLineArt(src, { detail: d }), { detail: d }).length
    console.log(`  detail ${d}: ${n} strokes`)
  }
}

console.log('centerline.check: all good')
