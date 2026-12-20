// Line image -> single-line pen strokes: threshold, Zhang-Suen thinning, skeleton graph tracing,
// spur pruning, chaining straight through junctions, smoothing + RDP, fit into the canvas square,
// then greedy nearest-neighbour ordering to cut pen-up travel on a plotter.
// Round 2 cleanup rules (scaled by detail): drop frame-border junk and long straight background
// lines, thin out parallel hatching, cap the stroke count; an optional subject mask steers all of it.
import type { LineImage, Stroke, SubjectMask } from '../types/lineArt'
import { effectiveDetail, featherMask } from './classicLines'

export interface CenterlineOptions {
  /** 0..1, default 0.5. Higher keeps more short strokes and small details. */
  detail?: number
  /** 0..255, default 128. Pixels darker than this are ink. */
  threshold?: number
  /** Output square size, default 520. */
  canvasSize?: number
  /** Empty border inside the canvas, default 24. */
  margin?: number
  /** RDP tolerance in canvas px, default 0.8. */
  simplifyTolerance?: number
  /** Strokes shorter than this (canvas px) are dropped. Default from detail. */
  minStrokeLength?: number
  /** Drop every stroke that touches the image border (photo frame edges), except subject strokes when a mask is given. Default false. */
  cleanEdges?: boolean
  /** Subject matte (255 subject). Same aspect as img; resampled if the size differs. */
  mask?: SubjectMask
  /** Keep at most this many strokes. Default from detail: ~70 at 0, 120 at 0.5, 170 at 1. */
  maxStrokes?: number
}

/** Default stroke cap for a 0..1 detail value. */
export function defaultMaxStrokes(detail = 0.5): number {
  return Math.round(70 + 100 * Math.min(1, Math.max(0, detail)))
}

interface Cand {
  p: number[] // smoothed polyline, image px
  len: number
  straight: number // chord / length, 1 = ruler straight
  ux: number // unit chord direction
  uy: number
  mx: number // bbox centre
  my: number
  cov: number // mean feathered-mask value along the stroke (1 without a mask)
  band: number // share of points in the outer border band
  nearEdge: boolean // within ~1.5% of the border (thinning and DoG lines often stop a few px short)
  x0: number // bbox
  y0: number
  x1: number
  y1: number
  central: boolean // every point inside the face-ish central ellipse
}

/**
 * Groups of 4+ roughly parallel, nearby, overlapping straight-ish strokes (stripes, hatching).
 * Returns indices to drop: all but the outer two when `keepEveryOther` is false, else every other one.
 */
export function parallelClusterDrops(c: Array<Pick<Cand, 'len' | 'straight' | 'ux' | 'uy' | 'mx' | 'my'>>, gap: number, keepEveryOther: boolean): Set<number> {
  const idx = c.map((_, i) => i).filter((i) => c[i].straight > 0.85)
  const parent = new Map<number, number>(idx.map((i) => [i, i]))
  const root = (i: number): number => { let r = i; while (parent.get(r)! !== r) r = parent.get(r)!; parent.set(i, r); return r }
  const sin15 = 0.26
  for (let a = 0; a < idx.length; a++) {
    for (let b = a + 1; b < idx.length; b++) {
      const p = c[idx[a]], q = c[idx[b]]
      if (Math.abs(p.ux * q.uy - p.uy * q.ux) > sin15) continue
      const dx = q.mx - p.mx, dy = q.my - p.my
      if (Math.abs(dx * p.uy - dy * p.ux) > gap) continue // perpendicular distance
      if (Math.abs(dx * p.ux + dy * p.uy) > (p.len + q.len) / 2) continue // must overlap along the line
      parent.set(root(idx[a]), root(idx[b]))
    }
  }
  const groups = new Map<number, number[]>()
  for (const i of idx) { const r = root(i); groups.set(r, [...(groups.get(r) ?? []), i]) }
  const drop = new Set<number>()
  for (const g of groups.values()) {
    if (g.length < 4) continue
    const nx = -c[g[0]].uy, ny = c[g[0]].ux
    g.sort((i, j) => (c[i].mx * nx + c[i].my * ny) - (c[j].mx * nx + c[j].my * ny))
    g.forEach((i, k) => { if (k !== 0 && k !== g.length - 1 && (!keepEveryOther || k % 2)) drop.add(i) })
  }
  return drop
}

interface Edge {
  a: number
  b: number
  pts: number[] // flat x,y in image px, first = node a center, last = node b center
  len: number
  alive: boolean
}

/** Flips 8- (ink) or 4- (paper) connected components of `value` smaller than maxArea. */
function flipSmall(img: Uint8Array, W: number, value: 0 | 1, maxArea: number, stack: Int32Array, seen: Uint8Array): void {
  seen.fill(0)
  const size = img.length
  const offs = value ? [1, -1, W, -W, W + 1, W - 1, -W + 1, -W - 1] : [1, -1, W, -W]
  for (let s = 0; s < size; s++) {
    if (seen[s] || img[s] !== value) continue
    let n = 0
    let top = 0
    stack[top++] = s
    seen[s] = 1
    while (n < top) {
      const i = stack[n++]
      for (const o of offs) {
        const j = i + o
        if (j >= 0 && j < size && !seen[j] && img[j] === value) {
          seen[j] = 1
          stack[top++] = j
        }
      }
    }
    if (n < maxArea) for (let t = 0; t < n; t++) img[stack[t]] = value ? 0 : 1
  }
}

/** Zhang-Suen thinning in place on a 1-px padded grid, then removes staircase pixels. */
function thin(img: Uint8Array, W: number): void {
  let list: number[] = []
  for (let i = 0; i < img.length; i++) if (img[i]) list.push(i)
  const del: number[] = []
  let changed = true
  while (changed) {
    changed = false
    for (let step = 0; step < 2; step++) {
      del.length = 0
      for (const i of list) {
        const p2 = img[i - W], p3 = img[i - W + 1], p4 = img[i + 1], p5 = img[i + W + 1]
        const p6 = img[i + W], p7 = img[i + W - 1], p8 = img[i - 1], p9 = img[i - W - 1]
        const b = p2 + p3 + p4 + p5 + p6 + p7 + p8 + p9
        if (b < 2 || b > 6) continue
        const a = (+(!p2 && p3)) + (+(!p3 && p4)) + (+(!p4 && p5)) + (+(!p5 && p6)) +
          (+(!p6 && p7)) + (+(!p7 && p8)) + (+(!p8 && p9)) + (+(!p9 && p2))
        if (a !== 1) continue
        if (step === 0 ? p2 * p4 * p6 || p4 * p6 * p8 : p2 * p4 * p8 || p2 * p6 * p8) continue
        del.push(i)
      }
      for (const i of del) img[i] = 0
      if (del.length) {
        changed = true
        list = list.filter((i) => img[i])
      }
    }
  }
  // Drop pixels whose neighbours stay connected without them (Yokoi 8-connectivity number 1):
  // leaves a minimal 8-connected skeleton so degree-2 really means "on a line".
  for (const i of list) {
    const x = [img[i + 1], img[i - W + 1], img[i - W], img[i - W - 1], img[i - 1], img[i + W - 1], img[i + W], img[i + W + 1]]
    const cnt = x[0] + x[1] + x[2] + x[3] + x[4] + x[5] + x[6] + x[7]
    if (cnt < 2) continue
    let n8 = 0
    for (let k = 0; k < 8; k += 2) {
      const a = 1 - x[k], b = 1 - x[k + 1], c = 1 - x[(k + 2) & 7]
      n8 += a - a * b * c
    }
    if (n8 === 1) img[i] = 0
  }
}

function polyLen(p: number[]): number {
  let l = 0
  for (let i = 2; i < p.length; i += 2) l += Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1])
  return l
}

/** Ramer-Douglas-Peucker on a flat x,y array. */
function rdp(p: number[], tol: number): number[] {
  const n = p.length / 2
  if (n < 3) return p
  const keep = new Uint8Array(n)
  keep[0] = keep[n - 1] = 1
  const stack = [0, n - 1]
  while (stack.length) {
    const e = stack.pop()!
    const s = stack.pop()!
    const ax = p[s * 2], ay = p[s * 2 + 1]
    const dx = p[e * 2] - ax, dy = p[e * 2 + 1] - ay
    const L = Math.hypot(dx, dy)
    let best = -1
    let bestD = tol
    for (let i = s + 1; i < e; i++) {
      const px = p[i * 2] - ax, py = p[i * 2 + 1] - ay
      const d = L > 1e-9 ? Math.abs(px * dy - py * dx) / L : Math.hypot(px, py)
      if (d > bestD) { bestD = d; best = i }
    }
    if (best >= 0) {
      keep[best] = 1
      stack.push(s, best, best, e)
    }
  }
  const out: number[] = []
  for (let i = 0; i < n; i++) if (keep[i]) out.push(p[i * 2], p[i * 2 + 1])
  return out
}

/** [1 2 1]/4 smoothing, endpoints fixed (open) or wrapped (closed). */
function smooth(p: number[], closed: boolean, passes: number): number[] {
  const n = p.length / 2
  if (n < 3) return p
  let cur = p
  for (let k = 0; k < passes; k++) {
    const nx = cur.slice()
    // Closed paths repeat the first point at the end; smooth n-1 unique points and re-close.
    const m = closed ? n - 1 : n
    for (let i = closed ? 0 : 1; i < (closed ? m : n - 1); i++) {
      const a = closed ? (i - 1 + m) % m : i - 1
      const b = closed ? (i + 1) % m : i + 1
      nx[i * 2] = (cur[a * 2] + 2 * cur[i * 2] + cur[b * 2]) / 4
      nx[i * 2 + 1] = (cur[a * 2 + 1] + 2 * cur[i * 2 + 1] + cur[b * 2 + 1]) / 4
    }
    if (closed) { nx[(n - 1) * 2] = nx[0]; nx[(n - 1) * 2 + 1] = nx[1] }
    cur = nx
  }
  return cur
}

export function traceCenterlines(img: LineImage, opts: CenterlineOptions = {}): Stroke[] {
  const { width: w, height: h, data } = img
  if (!w || !h) return []
  const rawDetail = Math.min(1, Math.max(0, opts.detail ?? 0.5))
  const detail = effectiveDetail(rawDetail)
  const threshold = opts.threshold ?? 128
  const canvasSize = opts.canvasSize ?? 520
  const margin = opts.margin ?? 24
  const scale = Math.max(1e-6, canvasSize - 2 * margin) / Math.max(w, h)
  const tolPx = (opts.simplifyTolerance ?? 0.8) / scale
  const minLen = opts.minStrokeLength ?? 5 + (1 - detail) * 12 // canvas px
  const s = Math.max(w, h) / 512 // image-size factor for pixel-area knobs

  // 1. Threshold onto a grid padded by one pixel so neighbour lookups need no bounds checks.
  const W = w + 2
  const H = h + 2
  const bin = new Uint8Array(W * H)
  let inkArea = 0
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[y * w + x] < threshold) { bin[(y + 1) * W + x + 1] = 1; inkArea++ }
    }
  }
  if (!inkArea) return []
  const feather = opts.mask ? featherMask(opts.mask, w, h) : null
  if (feather) {
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (feather[y * w + x] < 0.35) bin[(y + 1) * W + x + 1] = 0
  }

  // 2. Remove specks, fill pinholes (they would turn into tiny skeleton loops).
  const stack = new Int32Array(W * H)
  const seen = new Uint8Array(W * H)
  flipSmall(bin, W, 1, Math.max(2, Math.round((2 + (1 - detail) * 14) * s * s)), stack, seen)
  flipSmall(bin, W, 0, Math.max(2, Math.round((4 + (1 - detail) * 12) * s * s)), stack, seen)

  // 3. Thin to a 1-px skeleton.
  thin(bin, W)
  const offs = [1, -W + 1, -W, -W - 1, -1, W - 1, W, W + 1]
  const deg = new Uint8Array(W * H)
  let skelCount = 0
  for (let i = 0; i < bin.length; i++) {
    if (!bin[i]) continue
    skelCount++
    let d = 0
    for (const o of offs) d += bin[i + o]
    deg[i] = d
  }
  if (!skelCount) return []
  const thickness = Math.max(1, inkArea / skelCount) // average line width in px

  // 4. Nodes: clusters of 8-connected pixels with degree != 2 (ends and junctions).
  const nodeId = new Int32Array(W * H).fill(-1)
  const cx: number[] = []
  const cy: number[] = []
  const nodePixels: number[][] = []
  const px = (i: number) => (i % W) - 0.5 // padded index -> image px centre
  const py = (i: number) => Math.floor(i / W) - 0.5
  for (let i = 0; i < bin.length; i++) {
    if (!bin[i] || deg[i] === 2 || nodeId[i] >= 0) continue
    if (deg[i] === 0) { bin[i] = 0; continue }
    const id = cx.length
    const pix = [i]
    nodeId[i] = id
    for (let k = 0; k < pix.length; k++) {
      for (const o of offs) {
        const j = pix[k] + o
        if (bin[j] && deg[j] !== 2 && nodeId[j] < 0) { nodeId[j] = id; pix.push(j) }
      }
    }
    let sx = 0, sy = 0
    for (const p of pix) { sx += px(p); sy += py(p) }
    cx.push(sx / pix.length); cy.push(sy / pix.length); nodePixels.push(pix)
  }

  // 5. Trace edges between nodes along degree-2 pixels.
  const edges: Edge[] = []
  const visited = new Uint8Array(W * H)
  const walk = (start: number, first: number) => {
    const pts = [cx[start], cy[start], px(first), py(first)]
    visited[first] = 1
    let cur = first
    let end = -1
    for (;;) {
      let next = -1
      for (const o of offs) {
        const j = cur + o
        if (!bin[j]) continue
        const nid = nodeId[j]
        if (nid >= 0) {
          if (nid !== start || pts.length > 4) { end = nid; break }
        } else if (!visited[j] && next < 0) next = j
      }
      if (end >= 0 || next < 0) break
      visited[next] = 1
      pts.push(px(next), py(next))
      cur = next
    }
    if (end < 0) { // dead end without a node pixel: make the last pixel a node
      end = cx.length
      cx.push(px(cur)); cy.push(py(cur)); nodePixels.push([])
    } else pts.push(cx[end], cy[end])
    edges.push({ a: start, b: end, pts, len: polyLen(pts), alive: true })
  }
  for (let n = 0; n < nodePixels.length; n++) {
    for (const p of nodePixels[n]) {
      for (const o of offs) {
        const j = p + o
        if (bin[j] && nodeId[j] < 0 && !visited[j]) walk(n, j)
      }
    }
  }
  // Pure loops (no ends, no junctions): promote one pixel to a node and walk around.
  for (let i = 0; i < bin.length; i++) {
    if (!bin[i] || visited[i] || nodeId[i] >= 0) continue
    const id = cx.length
    nodeId[i] = id
    visited[i] = 1
    cx.push(px(i)); cy.push(py(i)); nodePixels.push([i])
    for (const o of offs) {
      const j = i + o
      if (bin[j] && nodeId[j] < 0 && !visited[j]) { walk(id, j); break }
    }
  }

  const nodeDeg = new Int32Array(cx.length)
  const countDeg = () => {
    nodeDeg.fill(0)
    for (const e of edges) if (e.alive) { nodeDeg[e.a]++; nodeDeg[e.b]++ }
  }

  // 6. Merge junctions joined by very short edges (thick crossings thin into two nearby forks).
  const parent = cx.map((_, i) => i)
  const root = (i: number): number => (parent[i] === i ? i : (parent[i] = root(parent[i])))
  countDeg()
  const mergeLen = Math.max(3, thickness)
  const sx = cx.slice(), sy = cy.slice(), cnt = cx.map(() => 1)
  for (const e of edges) {
    if (e.a === e.b || nodeDeg[e.a] < 3 || nodeDeg[e.b] < 3 || e.len > mergeLen) continue
    const ra = root(e.a), rb = root(e.b)
    if (ra === rb) { e.alive = false; continue }
    // Don't let chains of merges drift a node far from where its pixels are (dense texture).
    if (Math.hypot(sx[ra] / cnt[ra] - sx[rb] / cnt[rb], sy[ra] / cnt[ra] - sy[rb] / cnt[rb]) > mergeLen * 1.5) continue
    e.alive = false
    parent[ra] = rb
    sx[rb] += sx[ra]; sy[rb] += sy[ra]; cnt[rb] += cnt[ra]
  }
  for (let i = 0; i < cx.length; i++) if (cnt[i] > 1 && root(i) === i) { cx[i] = sx[i] / cnt[i]; cy[i] = sy[i] / cnt[i] }
  for (const e of edges) {
    if (!e.alive) continue
    e.a = root(e.a); e.b = root(e.b)
    e.pts[0] = cx[e.a]; e.pts[1] = cy[e.a]
    e.pts[e.pts.length - 2] = cx[e.b]; e.pts[e.pts.length - 1] = cy[e.b]
    if (e.a === e.b && e.len <= mergeLen * 2) e.alive = false
  }

  // 7. Prune spurs (short dead-end branches off a junction), shortest first.
  const spurLen = Math.max((2 + (1 - detail) * 8) / scale, thickness * 1.2)
  for (let pass = 0; pass < 2; pass++) {
    countDeg()
    const cands = edges.filter((e) => e.alive && e.len < spurLen && e.a !== e.b &&
      ((nodeDeg[e.a] === 1 && nodeDeg[e.b] >= 3) || (nodeDeg[e.b] === 1 && nodeDeg[e.a] >= 3)))
    cands.sort((p, q) => p.len - q.len)
    for (const e of cands) {
      const j = nodeDeg[e.a] === 1 ? e.b : e.a
      if (nodeDeg[j] < 3) continue
      e.alive = false
      nodeDeg[j]--
      nodeDeg[j === e.a ? e.b : e.a]--
    }
  }
  countDeg()

  // 8. At each node, pair edge ends that continue straight; degree-2 nodes always join.
  // Edge end id = edgeIndex * 2 + (0 = starts at node a, 1 = ends at node b).
  const link = new Int32Array(edges.length * 2).fill(-1)
  const incident: number[][] = cx.map(() => [])
  edges.forEach((e, k) => { if (e.alive) { incident[e.a].push(k * 2); incident[e.b].push(k * 2 + 1) } })
  const probe = Math.max(4, thickness * 1.5)
  const dirAt = (end: number): [number, number] => {
    const p = edges[end >> 1].pts
    const n = p.length / 2
    const rev = end & 1
    const ox = p[rev ? (n - 1) * 2 : 0], oy = p[rev ? (n - 1) * 2 + 1 : 1]
    let tx = ox, ty = oy
    for (let k = 1; k < n; k++) {
      const i = rev ? n - 1 - k : k
      tx = p[i * 2]; ty = p[i * 2 + 1]
      if (Math.hypot(tx - ox, ty - oy) >= probe) break
    }
    const L = Math.hypot(tx - ox, ty - oy) || 1
    return [(tx - ox) / L, (ty - oy) / L]
  }
  for (const inc of incident) {
    if (inc.length === 2) { link[inc[0]] = inc[1]; link[inc[1]] = inc[0]; continue }
    if (inc.length < 3) continue
    const dirs = inc.map(dirAt)
    const pairs: [number, number, number][] = []
    for (let i = 0; i < inc.length; i++) {
      for (let j = i + 1; j < inc.length; j++) {
        const dot = dirs[i][0] * dirs[j][0] + dirs[i][1] * dirs[j][1]
        if (dot < -0.35) pairs.push([dot, i, j])
      }
    }
    pairs.sort((p, q) => p[0] - q[0])
    for (const [, i, j] of pairs) {
      if (link[inc[i]] >= 0 || link[inc[j]] >= 0) continue
      link[inc[i]] = inc[j]; link[inc[j]] = inc[i]
    }
  }

  // 9. Walk the links into chains (open ones from free ends first, then closed loops).
  const used = new Uint8Array(edges.length)
  const chains: { pts: number[]; closed: boolean; attached: boolean }[] = []
  const nodeOf = (end: number) => (end & 1 ? edges[end >> 1].b : edges[end >> 1].a)
  const follow = (startEnd: number) => {
    const pts: number[] = []
    let end = startEnd
    let closed = false
    for (;;) {
      const k = end >> 1
      if (used[k]) { closed = true; break }
      used[k] = 1
      const p = edges[k].pts
      const n = p.length / 2
      for (let t = pts.length ? 1 : 0; t < n; t++) {
        const i = end & 1 ? n - 1 - t : t
        pts.push(p[i * 2], p[i * 2 + 1])
      }
      const next = link[end ^ 1]
      if (next < 0) break
      end = next
    }
    // attached = touches a fork, so it is part of a bigger shape even if short
    chains.push({ pts, closed: closed && end === startEnd, attached: nodeDeg[nodeOf(startEnd)] >= 3 || nodeDeg[nodeOf(end ^ 1)] >= 3 })
  }
  for (let e = 0; e < link.length; e++) if (edges[e >> 1].alive && !used[e >> 1] && link[e] < 0) follow(e)
  for (let k = 0; k < edges.length; k++) if (edges[k].alive && !used[k]) follow(k * 2)

  // 10. Clean, smooth, measure (image px).
  const maxDim = Math.max(w, h)
  const bandX = 0.04 * w, bandY = 0.04 * h
  const cands: Cand[] = []
  for (const c of chains) {
    let p = c.pts
    if (p.length < 4) continue
    const L0 = polyLen(p)
    if (!c.attached && L0 * scale < minLen) continue
    p = smooth(p, c.closed, 2)
    const n = p.length / 2
    const nearGap = Math.max(3, 0.015 * Math.max(w, h))
    let nearEdge = false, band = 0, cov = 0, central = true
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
    for (let i = 0; i < p.length; i += 2) {
      const x = p[i], y = p[i + 1]
      if (x < nearGap || y < nearGap || x > w - nearGap || y > h - nearGap) nearEdge = true
      if (x < bandX || y < bandY || x > w - bandX || y > h - bandY) band++
      if (feather) cov += feather[Math.min(h - 1, Math.max(0, Math.round(y))) * w + Math.min(w - 1, Math.max(0, Math.round(x)))]
      if (((x - 0.5 * w) / (0.3 * w)) ** 2 + ((y - 0.4 * h) / (0.36 * h)) ** 2 > 1) central = false
      x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y)
    }
    // A mask overrides cleanEdges for the subject: shoulders and torso run off the bottom of most portraits.
    if (opts.cleanEdges && nearEdge && !(feather && cov / n > 0.6)) continue
    const len = polyLen(p)
    const cdx = p[p.length - 2] - p[0], cdy = p[p.length - 1] - p[1]
    const chord = Math.hypot(cdx, cdy)
    // Closed loops have no chord: use the bbox diagonal as direction, and they never count as straight.
    const ux = chord > 1e-6 ? cdx / chord : (x1 - x0) / (Math.hypot(x1 - x0, y1 - y0) || 1)
    const uy = chord > 1e-6 ? cdy / chord : (y1 - y0) / (Math.hypot(x1 - x0, y1 - y0) || 1)
    cands.push({
      p, len, straight: len > 0 ? chord / len : 0, ux, uy, mx: (x0 + x1) / 2, my: (y0 + y1) / 2,
      cov: feather ? cov / n : 1, band: band / n, nearEdge, central, x0, y0, x1, y1,
    })
  }

  // 11. Background rules.
  const longLen = maxDim * (0.14 + 0.08 * rawDetail)
  const shortEdge = maxDim * (0.14 - 0.06 * rawDetail)
  const axis = 0.21 // sin(12 deg)
  const edgeRules = !!opts.cleanEdges
  const kept = cands.filter((c) => {
    const subject = feather && c.cov > 0.6
    // Border rules follow the Clean edges toggle, and never remove what the mask says is the subject.
    if (edgeRules && !subject && c.band > 0.6) return false // cut-off posters, frame lines
    if (edgeRules && c.nearEdge && !subject && (c.len < shortEdge || c.straight > 0.9)) return false
    // Small marks hugging the frame (poster text, shelf clutter): bbox inside the outer 10%.
    if (edgeRules && !subject && c.len < shortEdge &&
      (c.x1 < 0.1 * w || c.x0 > 0.9 * w || c.y1 < 0.1 * h || c.y0 > 0.9 * h)) return false
    if (c.len > longLen && c.straight > 0.93) {
      if (feather) return c.cov >= 0.5
      // No mask: door frames and wall edges are near-vertical/horizontal lines in the outer 30%.
      // Only with Clean edges on, since buildings and tables have such lines too.
      if (!edgeRules) return true
      if (Math.abs(c.ux) < axis && (c.mx < 0.3 * w || c.mx > 0.7 * w)) return false
      if (Math.abs(c.uy) < axis && (c.my < 0.3 * h || c.my > 0.7 * h)) return false
    }
    return true
  })

  // 12. Hatching / stripes: keep the outer lines of each parallel group (every other one at high detail).
  const drop = parallelClusterDrops(kept, maxDim * 0.05, rawDetail >= 0.5)
  let final = kept.filter((_, i) => !drop.has(i))

  // 13. Cap: rank by length, mask coverage and closeness to the centre. Face strokes inside a mask always stay.
  const cap = Math.max(0, Math.round(opts.maxStrokes ?? defaultMaxStrokes(rawDetail)))
  if (final.length > cap) {
    const half = Math.hypot(w, h) / 2
    const score = (c: Cand) => c.len * (feather ? 0.3 + 0.7 * c.cov : 1) *
      (1 - 0.5 * Math.min(1, Math.hypot(c.mx - w / 2, c.my - h / 2) / half))
    const protect = (c: Cand) => !!feather && c.central && c.cov > 0.8
    const fixed = final.filter(protect)
    const rest = final.filter((c) => !protect(c)).sort((a, b) => score(b) - score(a))
    fixed.sort((a, b) => score(b) - score(a))
    final = fixed.slice(0, cap).concat(rest.slice(0, Math.max(0, cap - fixed.length)))
  }

  // 14. Simplify and scale into the canvas.
  const ox = (canvasSize - w * scale) / 2
  const oy = (canvasSize - h * scale) / 2
  const strokes: Stroke[] = []
  for (const c of final) {
    const p = rdp(c.p, tolPx)
    if (p.length < 4) continue
    const st: Stroke = []
    for (let i = 0; i < p.length; i += 2) {
      st.push([Math.round((p[i] * scale + ox) * 100) / 100, Math.round((p[i + 1] * scale + oy) * 100) / 100])
    }
    strokes.push(st)
  }
  return orderStrokes(strokes)
}

/** Greedy nearest-neighbour order from the top-left, reversing open strokes and rotating loops. */
function orderStrokes(strokes: Stroke[]): Stroke[] {
  const out: Stroke[] = []
  const left = strokes.slice()
  let pxp = 0
  let pyp = 0
  while (left.length) {
    let best = 0
    let bestD = Infinity
    let rev = false
    for (let i = 0; i < left.length; i++) {
      const s = left[i]
      const a = s[0], b = s[s.length - 1]
      const da = (a[0] - pxp) ** 2 + (a[1] - pyp) ** 2
      const db = (b[0] - pxp) ** 2 + (b[1] - pyp) ** 2
      if (da < bestD) { bestD = da; best = i; rev = false }
      if (db < bestD) { bestD = db; best = i; rev = true }
    }
    let s = left[best]
    left[best] = left[left.length - 1]
    left.pop()
    const first = s[0], last = s[s.length - 1]
    if (first[0] === last[0] && first[1] === last[1] && s.length > 3) {
      let k = 0
      let kd = Infinity
      for (let i = 0; i < s.length - 1; i++) {
        const d = (s[i][0] - pxp) ** 2 + (s[i][1] - pyp) ** 2
        if (d < kd) { kd = d; k = i }
      }
      s = s.slice(k, -1).concat(s.slice(0, k + 1))
    } else if (rev) s = s.slice().reverse()
    out.push(s)
    const e = s[s.length - 1]
    pxp = e[0]; pyp = e[1]
  }
  return out
}
