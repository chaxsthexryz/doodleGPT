// Self-check for the Quick photo-to-line pipeline (classicLineArt + traceCenterlines). Run (Node 18+):
//   npx esbuild src/utils/centerline.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/centerline-check.mjs && node node_modules/.cache/centerline-check.mjs
import type { LineImage, Stroke, SubjectMask } from '../types/lineArt'
import { classicLineArt, effectiveDetail } from './classicLines'
import { defaultMaxStrokes, parallelClusterDrops, traceCenterlines } from './centerline'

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

// 6. A frame along the image border is kept by default and dropped with cleanEdges (border band);
// a long curved arc cut by the edge stays unless cleanEdges; non-square input is centred.
{
  const frameImg = lineImage(300, 150, (x, y) => x < 4 || y < 4 || x > 296 || y > 146 || ring(150, 75, 30, 36)(x, y))
  const framedKeep = traceCenterlines(frameImg)
  sane('frame keep', framedKeep)
  assert(framedKeep.length >= 2, `frame: expected the frame kept without cleanEdges, got ${framedKeep.length} strokes`)
  const framed = traceCenterlines(frameImg, { cleanEdges: true })
  sane('frame', framed)
  assert(framed.length === 1, `frame: expected the frame dropped with cleanEdges, got ${framed.length} strokes`)
  const img = lineImage(300, 150, (x, y) => ring(150, 75, 30, 36)(x, y) || ring(0, 75, 56, 62)(x, y))
  const keep = traceCenterlines(img)
  const clean = traceCenterlines(img, { cleanEdges: true })
  sane('edge arc', keep)
  sane('edge arc clean', clean)
  assert(keep.length === 2 && clean.length === 1, `edge arc: expected 2 then 1 strokes, got ${keep.length} / ${clean.length}`)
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
  assert(traceCenterlines(li, { maxStrokes: 5 }).length <= 5, 'maxStrokes cap')
  const tTrace = time(() => { strokes = traceCenterlines(li) })
  sane('busy', strokes)
  const pts = strokes.reduce((a, s) => a + s.length, 0)
  console.log(`512x512 busy photo: classicLineArt ${tClassic.toFixed(1)} ms, traceCenterlines ${tTrace.toFixed(1)} ms, ${strokes.length} strokes / ${pts} points`)
  for (const d of [0, 1]) {
    const n = traceCenterlines(classicLineArt(src, { detail: d }), { detail: d }).length
    console.log(`  detail ${d}: ${n} strokes`)
  }
}

// 10. Helpers: detail remap and parallel clusters.
assert(effectiveDetail(1) === 0.85 && effectiveDetail(0) === 0 && effectiveDetail(undefined) === 0.425, 'effectiveDetail')
assert(defaultMaxStrokes(0) === 70 && defaultMaxStrokes(0.5) === 120 && defaultMaxStrokes(1) === 170, 'defaultMaxStrokes')
{
  const bars = Array.from({ length: 6 }, (_, k) => ({ len: 100, straight: 1, ux: Math.SQRT1_2, uy: Math.SQRT1_2, mx: 100 + k * 8, my: 100 - k * 8 }))
  const lone = { len: 100, straight: 1, ux: 1, uy: 0, mx: 300, my: 300 }
  const outer = parallelClusterDrops([...bars, lone], 25, false)
  const alt = parallelClusterDrops([...bars, lone], 25, true)
  assert(outer.size === 4 && !outer.has(0) && !outer.has(5) && !outer.has(6), `clusters outer: dropped ${[...outer]}`)
  assert(alt.size === 2 && !alt.has(6), `clusters every other: dropped ${[...alt]}`)
  assert(parallelClusterDrops(bars.slice(0, 3), 25, false).size === 0, 'clusters: 3 bars are not hatching')
}

// 11. Synthetic portrait: wall with door-frame verticals at left/right, cut-off poster text at the
// left border, head (ellipse, hair, eyes, mouth), neck, body with high-contrast diagonal stripes.
const HEAD = { cx: 256, cy: 190, rx: 72, ry: 92 }
function portrait(): { img: ImageData; mask: SubjectMask } {
  const N0 = N
  let sd = 5
  const rnd = () => ((sd = (sd * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff)
  const data = new Uint8ClampedArray(N0 * N0 * 4)
  const m = new Uint8ClampedArray(N0 * N0)
  const head = (x: number, y: number) => ((x - HEAD.cx) / HEAD.rx) ** 2 + ((y - HEAD.cy) / HEAD.ry) ** 2 <= 1
  for (let y = 0; y < N0; y++) for (let x = 0; x < N0; x++) {
    let v = 150 + (y / N0) * 30 + (rnd() - 0.5) * 10
    if ((x >= 38 && x <= 46) || (x >= 466 && x <= 474)) v = 60
    if (x < 34 && y > 90 && y < 200 && Math.floor(y / 12) % 2 === 0 && Math.floor(x / 5) % 3 !== 2) v = 40
    let sub = false
    if (x >= 150 && x <= 362 && y >= 300) { sub = true; v = (Math.floor((x + y) / 9) % 2 ? 210 : 70) + (rnd() - 0.5) * 10 }
    if ((x >= 226 && x <= 286 && y >= 260 && y < 300) || head(x, y)) {
      sub = true
      v = 200 + (rnd() - 0.5) * 8
      const eye = (cx: number) => ((x - cx) / 11) ** 2 + ((y - 178) / 6) ** 2 <= 1
      if (eye(228) || eye(284)) v = 40
      if (Math.abs(y - 232) < 3 && Math.abs(x - 256) < 24) v = 90
      if (((x - 256) / 74) ** 2 + ((y - 150) / 58) ** 2 <= 1 && y < 150) v = 50
    }
    const p = (y * N0 + x) * 4
    data[p] = data[p + 1] = data[p + 2] = v
    data[p + 3] = 255
    m[y * N0 + x] = sub ? 255 : 0
  }
  return { img: { width: N0, height: N0, data, colorSpace: 'srgb' } as ImageData, mask: { width: N0, height: N0, data: m } }
}
{
  const { img, mask } = portrait()
  const sc = 472 / N
  const toImg = (p: [number, number]): [number, number] => [(p[0] - 24) / sc, (p[1] - 24) / sc]
  // Stripe ink = canvas length of segments whose midpoint is inside the shirt (inset 12 px).
  const stripeLen = (strokes: Stroke[]) => {
    let L = 0
    for (const s of strokes) for (let i = 1; i < s.length; i++) {
      const [mx, my] = toImg([(s[i][0] + s[i - 1][0]) / 2, (s[i][1] + s[i - 1][1]) / 2])
      if (mx > 162 && mx < 350 && my > 312 && my < 500) L += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1])
    }
    return L
  }
  const segDist = (q: [number, number], a: [number, number], b: [number, number]) => {
    const dx = b[0] - a[0], dy = b[1] - a[1]
    const t = Math.max(0, Math.min(1, ((q[0] - a[0]) * dx + (q[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)))
    return Math.hypot(q[0] - a[0] - t * dx, q[1] - a[1] - t * dy)
  }
  // Share of the head's lower outline (below the hair line) that has a stroke within 6 image px.
  const headCover = (strokes: Stroke[]) => {
    const pts = strokes.map((s) => s.map(toImg))
    let hit = 0, all = 0
    for (let a = 0; a < 360; a += 5) {
      const q: [number, number] = [HEAD.cx + HEAD.rx * Math.cos((a * Math.PI) / 180), HEAD.cy + HEAD.ry * Math.sin((a * Math.PI) / 180)]
      if (q[1] < 160 || q[1] > 262) continue // hair cap and neck join differ by design
      all++
      if (pts.some((s) => s.some((p, i) => i > 0 && segDist(q, s[i - 1], p) < 6))) hit++
    }
    return hit / all
  }
  // Round 1 (before this change) drew ~2985 canvas px of stripes on this portrait at every detail.
  const ROUND1_STRIPES = 2985
  // The same mask at half size (e.g. a model's output size) must be resampled to the photo.
  const half: SubjectMask = { width: N / 2, height: N / 2, data: new Uint8ClampedArray((N / 2) ** 2) }
  for (let y = 0; y < N / 2; y++) for (let x = 0; x < N / 2; x++) half.data[y * (N / 2) + x] = mask.data[y * 2 * N + x * 2]
  for (const detail of [0, 0.45, 1]) {
    for (const [name, m] of [['no mask', undefined], ['mask', mask], ['half-size mask', half]] as const) {
      const t0 = performance.now()
      const li = classicLineArt(img, { detail, mask: m })
      const t1 = performance.now()
      const s = traceCenterlines(li, { detail, mask: m, cleanEdges: true })
      const t2 = performance.now()
      const tag = `portrait ${name} d${detail}`
      sane(tag, s)
      for (const st of s) {
        const q = st.map(toImg)
        const xs = q.map((p) => p[0]), ys = q.map((p) => p[1])
        const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys)
        assert(!(x1 - x0 < 20 && y1 - y0 > 100 && (x1 < 80 || x0 > 432)), `${tag}: door-frame vertical kept at x ${x0.toFixed(0)}`)
        assert(!(x1 < 36 && y0 > 80 && y1 < 210), `${tag}: poster text at the border kept`)
        if (m) assert(Math.max(...xs) > 120 && Math.min(...xs) < 392, `${tag}: background stroke kept with a mask`)
      }
      const stripes = stripeLen(s)
      assert(stripes <= ROUND1_STRIPES / 2, `${tag}: stripes ${stripes.toFixed(0)} px, not under half of round 1`)
      const cover = headCover(s)
      assert(cover >= 0.8, `${tag}: head outline only ${(cover * 100).toFixed(0)}% covered`)
      assert(s.length <= defaultMaxStrokes(detail), `${tag}: ${s.length} strokes over the cap`)
      console.log(`${tag}: ${s.length} strokes, stripes ${stripes.toFixed(0)} px (round 1: ${ROUND1_STRIPES}), head ${(cover * 100).toFixed(0)}%, classic ${(t1 - t0).toFixed(0)} ms, trace ${(t2 - t1).toFixed(0)} ms`)
    }
  }
  // With a mask the shirt keeps its outline down both body sides, even with cleanEdges (the torso
  // runs off the bottom of the frame).
  for (const cleanEdges of [false, true]) {
    const s = traceCenterlines(classicLineArt(img, { detail: 0.45, mask }), { detail: 0.45, mask, cleanEdges }).map((st) => st.map(toImg))
    for (const side of [150, 362]) {
      const near = s.some((st) => st.some((p) => Math.abs(p[0] - side) < 8 && p[1] > 330) && st.some((p) => Math.abs(p[0] - side) < 8 && p[1] > 470))
      assert(near, `portrait mask${cleanEdges ? ' cleanEdges' : ''}: no shirt outline along x=${side}`)
    }
  }
  // Timing at the UI default (detail 0.45), warm.
  const time = (fn: () => void, runs = 5) => { fn(); const t0 = performance.now(); for (let i = 0; i < runs; i++) fn(); return (performance.now() - t0) / runs }
  for (const m of [undefined, mask]) {
    let li!: LineImage
    const tc = time(() => { li = classicLineArt(img, { detail: 0.45, mask: m }) })
    const tt = time(() => { traceCenterlines(li, { detail: 0.45, mask: m }) })
    console.log(`portrait ${m ? 'mask' : 'no mask'} warm: classicLineArt ${tc.toFixed(1)} ms, traceCenterlines ${tt.toFixed(1)} ms`)
  }
}

console.log('centerline.check: all good')
