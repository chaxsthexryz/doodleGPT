// Draws the illustrated ready-made pages of Wet Ink as SVG, every shape by hand in code.
// Run: node tools/ready-art/draw.mjs <folder>, then save each SVG as public/art/ready/<id>-photo.jpg.
import { writeFileSync } from 'node:fs'

let seed = 1
const rnd = () => {
  seed = (seed + 0x6d2b79f5) | 0
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296
}
const between = (a, b) => a + (b - a) * rnd()
const pick = (list) => list[Math.floor(rnd() * list.length)]
const n = (v) => Math.round(v * 10) / 10
const mix = (a, b, t) => {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16))
  const [x, y] = [p(a), p(b)]
  return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, '0')).join('')
}
const dark = (c, t = 0.2) => mix(c, '#14213a', t)
const light = (c, t = 0.3) => mix(c, '#fff8ea', t)
const at = (x, y, deg, inner, scale = 1) => `<g transform="translate(${n(x)} ${n(y)}) rotate(${n(deg)}) scale(${scale})">${inner}</g>`
const dot = (x, y, r, c, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}" ${more}/>`
const shape = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`
const line = (d, c, w, more = '') => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${more}/>`
let glows = 0
/** Light that fades out to nothing. */
const glow = (x, y, r, c, o) => `<radialGradient id="g${++glows}"><stop stop-color="${c}" stop-opacity="${o}"/><stop offset=".55" stop-color="${c}" stop-opacity="${n(o * 6) / 10}"/><stop offset="1" stop-color="${c}" stop-opacity="0"/></radialGradient>${dot(x, y, r, `url(#g${glows})`)}`
const times = (count, fn) => Array.from({ length: count }, (_, i) => fn(i)).join('')
const polar = (r, deg) => [r * Math.cos((deg * Math.PI) / 180), r * Math.sin((deg * Math.PI) / 180)]

/* ---------- plants ---------- */
function leaf(x, y, L, W, deg, c) {
  const half = (s) => `M0 0 C${n(L * 0.25)} ${n(s * W)} ${n(L * 0.7)} ${n(s * W * 0.85)} ${n(L)} 0`
  return at(x, y, deg, shape(`${half(-1)} Z`, c) + shape(`${half(1)} Z`, dark(c, 0.16)) +
    line(`M${n(L * 0.04)} 0 L${n(L * 0.9)} 0`, light(c, 0.45), n(Math.max(1.2, W * 0.07))) +
    times(4, (i) => { const p = L * (0.2 + i * 0.16); return line(`M${n(p)} 0 L${n(p + L * 0.11)} ${n(-W * 0.42)} M${n(p)} 0 L${n(p + L * 0.11)} ${n(W * 0.42)}`, light(c, 0.3), 1, 'opacity=".6"') }))
}
/** A bent stem with leaves on both sides. */
function sprig(x, y, deg, len, count, c, { bend = 0.18, w = 0.3, size = 0.34 } = {}) {
  const p = (t) => [len * t, -Math.sin(t * Math.PI * 0.6) * len * bend]
  const [ex, ey] = p(1)
  let s = line(`M0 0 Q${n(len * 0.5)} ${n(-len * bend * 1.05)} ${n(ex)} ${n(ey)}`, dark(c, 0.25), n(Math.max(2, len * 0.014)))
  for (let i = 0; i < count; i++) {
    const t = 0.16 + (0.8 * i) / count
    const [px, py] = p(t)
    const L = len * size * (1.05 - t * 0.5) * between(0.9, 1.1)
    s += leaf(px, py, L, L * w, (i % 2 ? 48 : -58) + between(-8, 8), i % 3 ? c : light(c, 0.16))
  }
  return at(x, y, deg, s + leaf(ex, ey, len * size * 0.6, len * size * 0.6 * w, -8, light(c, 0.2)))
}
function berries(x, y, deg, len, c, stem) {
  let s = line(`M0 0 Q${n(len * 0.5)} ${n(-len * 0.12)} ${n(len)} 0`, stem, 3)
  for (let i = 0; i < 9; i++) {
    const t = 0.25 + i * 0.085
    const side = i % 2 ? 1 : -1
    const [bx, by] = [len * t + len * 0.08, -Math.sin(t * Math.PI) * len * 0.06 + side * len * between(0.1, 0.17)]
    s += line(`M${n(len * t)} ${n(-Math.sin(t * Math.PI) * len * 0.06)} L${n(bx)} ${n(by)}`, stem, 2) + dot(bx, by, len * 0.042, c) + dot(bx - 2, by - 2, len * 0.013, light(c, 0.7))
  }
  return at(x, y, deg, s)
}
function daisy(x, y, r, c = '#fffaf0', eye = '#f2b134') {
  const count = 14
  const ring = (k, tone) => times(count, (i) => {
    const L = r * k * between(0.92, 1.06)
    return at(0, 0, (360 / count) * i + (k < 1 ? 13 : 0) + between(-3, 3), shape(`M0 0 C${n(L * 0.35)} ${n(-r * 0.2)} ${n(L * 0.95)} ${n(-r * 0.2)} ${n(L)} 0 C${n(L * 0.95)} ${n(r * 0.2)} ${n(L * 0.35)} ${n(r * 0.2)} 0 0Z`, tone) + line(`M${n(L * 0.35)} 0 L${n(L * 0.78)} 0`, mix(c, '#8a94b8', 0.35), 1.2))
  })
  return at(x, y, between(0, 30), ring(1, mix(c, '#a9b3cf', 0.32)) + ring(0.88, c) + dot(0, 0, r * 0.27, dark(eye, 0.14)) + dot(-r * 0.03, -r * 0.03, r * 0.23, eye) +
    times(16, () => { const [a, b] = polar(r * 0.19 * Math.sqrt(rnd()), between(0, 360)); return dot(a, b, r * 0.022, pick([dark(eye, 0.3), light(eye, 0.5)])) }))
}
function poppy(x, y, r, c) {
  const petal = (k, tone) => {
    const q = r * k
    const w = () => between(0.94, 1.06)
    return shape(`M0 0 C${n(-q * 0.75)} ${n(-q * 0.12)} ${n(-q * 1.02 * w())} ${n(-q * 0.72)} ${n(-q * 0.58)} ${n(-q * 0.96 * w())} C${n(-q * 0.34)} ${n(-q * 1.1)} ${n(-q * 0.16)} ${n(-q * 0.95)} 0 ${n(-q * 1.04 * w())} C${n(q * 0.2)} ${n(-q * 0.94)} ${n(q * 0.4)} ${n(-q * 1.1)} ${n(q * 0.62)} ${n(-q * 0.92 * w())} C${n(q * 1.02)} ${n(-q * 0.66)} ${n(q * 0.75)} ${n(-q * 0.12)} 0 0Z`, tone) +
      times(7, (i) => { const [a, b] = polar(q * 0.8, -90 + (i - 3) * 13); return line(`M${n(a * 0.35)} ${n(b * 0.35)} L${n(a)} ${n(b)}`, dark(tone, 0.22), 1.4, 'opacity=".45"') })
  }
  return at(x, y, between(-25, 25),
    [0, 120, 240].map((d) => at(0, 0, d, petal(1, dark(c, 0.12)))).join('') +
    [60, 185, 300].map((d) => at(0, 0, d, petal(0.84, d === 185 ? light(c, 0.14) : c))).join('') +
    dot(0, 0, r * 0.25, dark(c, 0.55), 'opacity=".55"') +
    times(20, (i) => { const [a, b] = polar(r * between(0.27, 0.38), i * 18); return line(`M0 0 L${n(a)} ${n(b)}`, '#2a2036', 1.4) + dot(a, b, r * 0.028, '#f6d67a') }) +
    dot(0, 0, r * 0.15, '#33402f') + dot(-r * 0.02, -r * 0.02, r * 0.11, '#7d9a5b') + times(6, (i) => { const [a, b] = polar(r * 0.1, i * 60); return line(`M0 0 L${n(a)} ${n(b)}`, '#33402f', 1.5) }))
}
/** Many round petals, layer over layer, like a peony. */
function peony(x, y, r, c) {
  let s = ''
  const rings = [[1, 9], [0.82, 8], [0.64, 7], [0.46, 6], [0.3, 4]]
  rings.forEach(([k, count], j) => {
    const tone = mix(light(c, 0.42), dark(c, 0.1), j / 4)
    s += times(count, (i) => {
      const q = r * k
      return at(0, 0, (360 / count) * i + j * 23 + between(-5, 5), shape(`M0 ${n(q * 0.1)} C${n(-q * 0.62)} ${n(-q * 0.1)} ${n(-q * 0.5)} ${n(-q * 1.02)} ${n(-q * 0.04)} ${n(-q * 0.94)} C${n(q * 0.52)} ${n(-q * 1.04)} ${n(q * 0.62)} ${n(-q * 0.1)} 0 ${n(q * 0.1)}Z`, i % 2 ? tone : light(tone, 0.12), `stroke="${dark(tone, 0.16)}" stroke-width="1.3"`))
    })
  })
  return at(x, y, between(0, 40), s + dot(0, 0, r * 0.09, dark(c, 0.28)) + times(7, (i) => { const [a, b] = polar(r * 0.07, i * 52); return dot(a, b, r * 0.024, '#f6d67a') }))
}
function cornflower(x, y, r, c) {
  return at(x, y, between(0, 40), times(11, (i) => at(0, 0, i * 32.7, shape(`M0 0 L${n(r * 0.7)} ${n(-r * 0.2)} L${n(r)} ${n(-r * 0.2)} L${n(r * 0.86)} ${n(-r * 0.07)} L${n(r * 1.04)} 0 L${n(r * 0.86)} ${n(r * 0.07)} L${n(r)} ${n(r * 0.2)} L${n(r * 0.7)} ${n(r * 0.2)}Z`, i % 2 ? c : light(c, 0.2)))) +
    times(12, (i) => { const [a, b] = polar(r * between(0.12, 0.34), i * 30); return line(`M0 0 L${n(a)} ${n(b)}`, dark(c, 0.45), 2.4) + dot(a, b, 2.2, '#f7c8dc') }))
}
function bee(x, y, deg, k) {
  return at(x, y, deg, '<ellipse cx="-4" cy="-19" rx="13" ry="21" fill="#e8f1f6" opacity=".92" transform="rotate(-24 -4 -19)"/><ellipse cx="13" cy="-18" rx="11" ry="18" fill="#fff" opacity=".92" transform="rotate(20 13 -18)"/><ellipse rx="27" ry="17" fill="#f3b52f"/><path d="M-8 -16 Q-3 0 -8 16 L0 17 Q5 0 0 -17Z M9 -16 Q14 0 9 16 L16 13.500 Q20 0 16 -13.500Z" fill="#2c2433"/><circle cx="-24" cy="-1" r="11" fill="#2c2433"/><circle cx="-28" cy="-4" r="2.200" fill="#fff"/><path d="M-30 -9 Q-38 -18 -42 -15 M-26 -11 Q-30 -23 -36 -23" stroke="#2c2433" stroke-width="2.400" fill="none" stroke-linecap="round"/>', k)
}

/* ---------- page frame ---------- */
function page(id, w, h, body) {
  writeFileSync(`${process.argv[2]}/${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><defs>
<filter id="cut" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency=".022" numOctaves="2" seed="4"/><feDisplacementMap in="SourceGraphic" scale="5"/></filter>
<filter id="wash" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency=".004 .006" numOctaves="4" seed="9"/><feColorMatrix values="0 0 0 0 1  0 0 0 0 1  0 0 0 0 1  0 0 0 1.500 -.55"/></filter>
<filter id="soft" x="-60%" y="-60%" width="220%" height="220%"><feGaussianBlur stdDeviation="9"/></filter>
<filter id="drop" x="-20%" y="-20%" width="140%" height="140%"><feDropShadow dx="2" dy="5" stdDeviation="5" flood-color="#14213a" flood-opacity=".25"/></filter>
</defs>${body}</svg>`)
}
const cut = (inner) => `<g filter="url(#cut)">${inner}</g>`
const wash = (w, h, o) => `<rect width="${w}" height="${h}" filter="url(#wash)" opacity="${o}"/>`

/* ---------- 1. New Year: a snowy village at midnight ---------- */
function newYear() {
  seed = 11
  const [w, h] = [1080, 1920]
  const gold = '#f3cd7c'
  const burst = (x, y, r, c, rays) => {
    let s = glow(x, y, r * 1.1, c, 0.35)
    for (let i = 0; i < rays; i++) {
      const a = (360 / rays) * i
      for (const [k, tone, wd] of [[1, c, 4.5], [0.66, light(c, 0.55), 3.5]]) {
        const d = a + (k < 1 ? 180 / rays : 0)
        const [x1, y1] = polar(r * k * 0.3, d)
        const [x2, y2] = polar(r * k, d)
        s += line(`M${n(x + x1)} ${n(y + y1)} Q${n(x + x2 * 0.72)} ${n(y + y2 * 0.72 - r * 0.03)} ${n(x + x2)} ${n(y + y2 + r * 0.06)}`, tone, wd) + dot(x + x2 * 1.09, y + y2 * 1.09 + r * 0.08, k < 1 ? 3.4 : 5, light(c, 0.5))
      }
    }
    return s + dot(x, y, r * 0.06, '#fff8ea')
  }
  const pine = (x, y, k, c) => at(x, y, 0, `<rect x="-7" y="-14" width="14" height="22" fill="#4a3440"/>` + [0, 1, 2].map((i) => { const [top, half] = [-150 + i * 36, 34 + i * 13]; const b = top + 74; return shape(`M0 ${top} L${half} ${b} Q${half * 0.5} ${b - 9} 0 ${b} Q${-half * 0.5} ${b - 9} ${-half} ${b}Z`, i % 2 ? light(c, 0.07) : c) + shape(`M0 ${top} L${half * 0.55} ${top + 41} Q${half * 0.3} ${top + 31} ${half * 0.12} ${top + 42} Q${-half * 0.1} ${top + 29} ${-half * 0.3} ${top + 40} Q${-half * 0.42} ${top + 34} ${-half * 0.55} ${top + 41}Z`, '#eef4fb') }).join(''), k)
  const house = (x, y, k, wall, roofless = 0) => {
    const win = (a, b) => `<rect x="${a}" y="${b}" width="26" height="32" rx="3" fill="#ffd977"/><path d="M${a + 13} ${b} v32 M${a} ${b + 16} h26" stroke="${dark(wall, 0.4)}" stroke-width="3"/><rect x="${a - 3}" y="${b + 32}" width="32" height="6" rx="3" fill="#eef4fb"/>`
    return at(x, y, 0, glow(0, -40, 130, '#ffd977', 0.5) +
      `<rect x="34" y="-176" width="22" height="58" fill="${dark(wall, 0.35)}"/><rect x="30" y="-182" width="30" height="12" rx="6" fill="#eef4fb"/>` +
      `<rect x="-62" y="-100" width="124" height="102" fill="${wall}"/><rect x="22" y="-100" width="40" height="102" fill="${dark(wall, 0.14)}"/>` +
      shape('M-82 -94 L0 -176 L82 -94Z', '#eef4fb') + shape('M-82 -94 Q-62 -80 -46 -92 Q-28 -78 -10 -92 Q10 -78 28 -92 Q48 -80 62 -92 Q74 -84 82 -94 L70 -106 L-70 -106Z', '#eef4fb') + shape('M0 -176 L82 -94 L52 -98 Z', '#cfdcee') +
      win(-46, -76) + win(22, -76) + `<path d="M-13 2 v-46 a13 13 0 0 1 26 0 v46z" fill="${dark(wall, 0.5)}"/>` + dot(8, -20, 2.6, gold) + dot(0, -124, 11, '#ffd977'), k)
  }
  let sky = `<defs><linearGradient id="ny" x2="0" y2="1"><stop stop-color="#121a45"/><stop offset=".45" stop-color="#27327a"/><stop offset=".78" stop-color="#6a4f98"/><stop offset="1" stop-color="#d98a9a"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#ny)"/>`
  sky += times(150, () => dot(between(60, 1020), between(60, 1280), between(1, 3), '#fff8ea', `opacity="${n(between(0.3, 0.9))}"`))
  const fire = burst(300, 330, 165, '#f7c46a', 18) + burst(775, 265, 128, '#ff8fa3', 16) + burst(835, 520, 82, '#8fe0d6', 13) + burst(545, 175, 66, '#fff0c4', 12) + burst(560, 420, 56, '#c7a6ff', 12)
  const land = shape('M0 1440 Q180 1340 380 1420 T760 1390 T1080 1430 V1920 H0Z', '#8f9ccb') + shape('M0 1530 Q230 1420 470 1510 T1080 1480 V1920 H0Z', '#c3cfe8') +
    [70, 150, 985, 905].map((x, i) => pine(x, 1528 - (i % 2) * 22, 0.78, '#2f5a63')).join('') +
    house(335, 1520, 0.82, '#c65b57') + house(560, 1532, 0.9, '#e0a052') + house(775, 1514, 0.8, '#5c7fb0') +
    shape('M0 1640 Q260 1520 560 1600 T1080 1570 V1920 H0Z', '#e4ecf7') + pine(120, 1660, 1.25, '#24505a') + pine(235, 1690, 0.95, '#326772') + house(430, 1680, 1.18, '#a8506e') + house(690, 1668, 1.12, '#4f8f8b') + pine(880, 1660, 1.12, '#326772') + pine(980, 1690, 1.35, '#24505a') + pine(565, 1700, 0.62, '#326772') +
    shape('M0 1760 Q300 1650 620 1720 T1080 1690 V1920 H0Z', '#f8fbff') + shape('M520 1920 Q610 1820 560 1770 Q530 1735 556 1702 L584 1700 Q572 1738 610 1775 Q680 1830 660 1920Z', '#dbe6f4')
  const snow = times(120, () => dot(between(50, 1030), between(700, 1870), between(1.6, 5), '#fff', `opacity="${n(between(0.45, 0.95))}"`))
  const fan = (x, y, d) => at(x, y, d, times(6, (i) => { const [a, b] = polar(104, i * 18); return line(`M0 0 L${n(a)} ${n(b)}`, gold, 3) }) + [104, 82, 30].map((r) => line(`M${r} 0 A${r} ${r} 0 0 1 0 ${r}`, gold, r === 104 ? 5 : 3)).join(''))
  const frame = `<rect x="15" y="15" width="1050" height="1890" fill="none" stroke="#121a45" stroke-width="32"/><rect x="34" y="34" width="1012" height="1852" fill="none" stroke="${gold}" stroke-width="6"/><rect x="48" y="48" width="984" height="1824" fill="none" stroke="${gold}" stroke-width="2.500"/>` + fan(48, 48, 0) + fan(1032, 48, 90) + fan(1032, 1872, 180) + fan(48, 1872, 270)
  page('new-year-village', w, h, sky + wash(w, h, 0.1) + cut(fire + land) + snow + frame)
}

/* ---------- 2. Birthday: bunting, balloons and presents ---------- */
function birthday() {
  seed = 23
  const [w, h] = [1080, 1350]
  const colors = ['#ffd05b', '#fff3df', '#3fb8b1', '#ff9fb2', '#5a6fd0']
  const balloon = (x, y, r, c, deg, sx, sy) => line(`M${x} ${y + r * 1.2} C${x + 30} ${y + r * 2.1} ${sx - 40} ${sy - 130} ${sx} ${sy}`, '#fff3df', 3, 'opacity=".85"') +
    at(x, y, deg, shape(`M0 ${n(r * 1.2)} C${n(-r * 0.5)} ${n(r * 1.08)} ${-r} ${n(r * 0.45)} ${-r} ${n(-r * 0.1)} C${-r} ${n(-r * 0.75)} ${n(-r * 0.55)} ${n(-r * 1.15)} 0 ${n(-r * 1.15)} C${n(r * 0.55)} ${n(-r * 1.15)} ${r} ${n(-r * 0.75)} ${r} ${n(-r * 0.1)} C${r} ${n(r * 0.45)} ${n(r * 0.5)} ${n(r * 1.08)} 0 ${n(r * 1.2)}Z`, c) +
      shape(`M0 ${n(r * 1.2)} C${n(r * 0.5)} ${n(r * 1.08)} ${r} ${n(r * 0.45)} ${r} ${n(-r * 0.1)} C${r} ${n(-r * 0.6)} ${n(r * 0.75)} ${n(-r * 0.95)} ${n(r * 0.45)} ${n(-r * 1.06)} C${n(r * 0.95)} ${n(-r * 0.2)} ${n(r * 0.6)} ${n(r * 0.8)} 0 ${n(r * 1.2)}Z`, dark(c, 0.13)) +
      `<ellipse cx="${n(-r * 0.46)}" cy="${n(-r * 0.5)}" rx="${n(r * 0.14)}" ry="${n(r * 0.3)}" fill="#fff" opacity=".6" transform="rotate(28 ${n(-r * 0.46)} ${n(-r * 0.5)})"/>` + shape(`M0 ${n(r * 1.17)} l${n(-r * 0.12)} ${n(r * 0.16)} h${n(r * 0.24)}z`, dark(c, 0.2)))
  const flags = (x1, y1, x2, y2, sag, count, size) => {
    const p = (t) => [x1 + (x2 - x1) * t, y1 + (y2 - y1) * t + Math.sin(t * Math.PI) * sag]
    let s = line(`M${x1} ${y1} Q${(x1 + x2) / 2} ${(y1 + y2) / 2 + sag * 2} ${x2} ${y2}`, '#fff3df', 5)
    for (let i = 0; i < count; i++) {
      const [a, b] = [p((i + 0.12) / count), p((i + 0.88) / count)]
      const c = colors[i % 5]
      const [mx, my] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + size]
      s += shape(`M${n(a[0])} ${n(a[1])} L${n(b[0])} ${n(b[1])} L${n(mx)} ${n(my)}Z`, c) + (i % 2 ? times(3, (j) => dot(mx + (j - 1) * 19, my - size * 0.78 + (j === 1 ? 26 : 0), 6, i % 5 === 1 ? '#ea5b4c' : '#fff3df')) : line(`M${n(a[0] + 15)} ${n(a[1] + 21)} L${n(b[0] - 15)} ${n(b[1] + 21)}`, dark(c, 0.18), 6))
    }
    return s
  }
  const gift = (x, y, gw, gh, c, band, deco) => {
    const m = x + gw / 2
    return `<rect x="${x}" y="${y}" width="${gw}" height="${gh}" fill="${c}"/>` + (deco === 'dots' ? times(Math.floor(gw / 34) * Math.floor(gh / 34), (i) => { const per = Math.floor(gw / 34); const r = Math.floor(i / per); return dot(x + 20 + (i % per) * 34 + (r % 2) * 14, y + 48 + r * 34, 5, light(c, 0.55)) }) : times(Math.floor(gw / 30), (i) => `<rect x="${x + 6 + i * 30}" y="${y}" width="9" height="${gh}" fill="${light(c, 0.3)}"/>`)) +
      `<rect x="${x + gw * 0.76}" y="${y}" width="${gw * 0.24}" height="${gh}" fill="#14213a" opacity=".12"/><rect x="${m - 16}" y="${y}" width="32" height="${gh}" fill="${band}"/><rect x="${x - 10}" y="${y - 6}" width="${gw + 20}" height="36" rx="5" fill="${light(c, 0.12)}"/><rect x="${m - 16}" y="${y - 6}" width="32" height="36" fill="${light(band, 0.12)}"/><rect x="${x}" y="${y + 30}" width="${gw}" height="7" fill="#14213a" opacity=".14"/>` +
      [-1, 1].map((s) => shape(`M${m} ${y - 8} C${m + s * 18} ${y - 66} ${m + s * 84} ${y - 72} ${m + s * 78} ${y - 32} C${m + s * 74} ${y - 6} ${m + s * 30} ${y - 4} ${m} ${y - 8}Z`, band) + shape(`M${m + s * 14} ${y - 17} C${m + s * 28} ${y - 44} ${m + s * 60} ${y - 50} ${m + s * 60} ${y - 32} C${m + s * 58} ${y - 18} ${m + s * 34} ${y - 14} ${m + s * 14} ${y - 17}Z`, dark(band, 0.25))).join('') + `<rect x="${m - 13}" y="${y - 26}" width="26" height="24" rx="8" fill="${light(band, 0.2)}"/>`
  }
  const confetti = times(110, () => {
    const [x, y] = [between(70, 1010), between(80, 1270)]
    if (x > 190 && x < 890 && y > 420 && y < 960) return ''
    const c = pick(colors)
    return at(x, y, between(0, 180), pick([`<rect width="20" height="7" rx="2" fill="${c}"/>`, dot(0, 0, 6, c), line('M0 0 q7 -10 14 0 t14 0', c, 4), shape('M0 -9 L8 6 L-8 6Z', c)]))
  })
  const stripes = `<defs><pattern id="candy" width="44" height="44" patternUnits="userSpaceOnUse" patternTransform="rotate(45)"><rect width="44" height="44" fill="#fff3df"/><rect width="22" height="44" fill="#3fb8b1"/></pattern></defs><path d="M0 0H${w}V${h}H0Z M46 46V${h - 46}H${w - 46}V46Z" fill="url(#candy)" fill-rule="evenodd"/><rect x="46" y="46" width="${w - 92}" height="${h - 92}" fill="none" stroke="#fff3df" stroke-width="8"/>`
  page('birthday-party', w, h, `<rect width="${w}" height="${h}" fill="#e4574b"/>` + glow(540, 660, 620, '#f0806a', 0.7) + wash(w, h, 0.1) +
    cut(confetti + balloon(150, 470, 74, '#ffd05b', -8, 250, 1120) + balloon(960, 440, 78, '#3fb8b1', 8, 830, 1120) + balloon(935, 650, 62, '#ff9fb2', 10, 830, 1120) + balloon(142, 690, 62, '#5a6fd0', -6, 250, 1120) + balloon(985, 830, 48, '#fff3df', 4, 830, 1120) + balloon(110, 860, 48, '#ff9fb2', -4, 250, 1120) +
      flags(46, 70, 1034, 70, 95, 9, 104) + `<rect x="46" y="1236" width="988" height="70" fill="#c74339"/>` +
      gift(120, 1098, 230, 150, '#5a6fd0', '#ffd05b', 'dots') + gift(720, 1080, 250, 168, '#3fb8b1', '#fff3df', 'stripes') + gift(352, 1142, 170, 106, '#ffd05b', '#3fb8b1', 'stripes') + gift(545, 1118, 158, 130, '#ff9fb2', '#5a6fd0', 'dots')) + stripes)
}

/* ---------- 3. Thank you: a border of wild flowers ---------- */
function flowers() {
  seed = 37
  const [w, h] = [1080, 1350]
  const greens = ['#5f8a56', '#3f7259', '#86a35c', '#4f8f7b']
  const spots = []
  const edge = (x1, y1, x2, y2, count, deg) => { for (let i = 0; i < count; i++) { const t = (i + 0.5) / count; spots.push([x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, deg]) } }
  edge(60, -4, 1020, -4, 9, 90); edge(60, 1354, 1020, 1354, 9, -90); edge(-4, 130, -4, 1220, 10, 0); edge(1084, 130, 1084, 1220, 10, 180)
  let back = '', front = ''
  for (const [x, y, d] of spots) {
    const corner = Math.min(Math.hypot(x, y), Math.hypot(w - x, y), Math.hypot(x, h - y), Math.hypot(w - x, h - y))
    const reach = corner < 260 ? 1.35 : 1.08
    back += sprig(x, y, d + between(-44, 44), between(150, 205) * reach, 7, pick(greens)) + sprig(x, y, d + between(-60, 60), between(120, 165) * reach, 6, pick(greens), { w: 0.44, size: 0.4 })
    if (rnd() > 0.35) back += berries(x, y, d + between(-38, 38), between(150, 195) * reach, pick(['#d9534a', '#e9a23b', '#7a5aa6']), '#4a6b4a')
  }
  const put = (fn, list) => list.forEach(([x, y, r, c]) => { front += dot(x + 4, y + 9, r * 0.82, '#14213a', 'opacity=".2" filter="url(#soft)"') + fn(x, y, r, c) })
  put(cornflower, [[330, 70, 44, '#4c6fc4'], [985, 420, 46, '#4c6fc4'], [96, 905, 46, '#4c6fc4'], [735, 1268, 44, '#4c6fc4'], [232, 232, 36, '#6b86d8'], [850, 1120, 38, '#6b86d8']])
  put(daisy, [[455, 92, 62], [70, 420, 60], [1008, 600, 62], [98, 730, 54], [600, 1262, 62], [985, 985, 56], [800, 208, 44], [262, 1130, 46]])
  put(peony, [[140, 130, 112, '#ef8fa0'], [935, 1210, 118, '#ef8fa0'], [985, 780, 72, '#f3b08c'], [66, 575, 74, '#f3b08c'], [620, 66, 74, '#f3b08c'], [430, 1284, 78, '#ef8fa0']])
  put(poppy, [[925, 128, 112, '#e2513f'], [150, 1218, 116, '#e2513f'], [80, 268, 66, '#ee7d4b'], [1010, 265, 64, '#ee7d4b'], [770, 60, 62, '#e2513f'], [78, 1050, 62, '#ee7d4b'], [292, 1290, 60, '#ee7d4b']])
  page('thanks-wildflowers', w, h, `<rect width="${w}" height="${h}" fill="#fdf5e4"/>` + glow(540, 675, 700, '#fffefa', 1) + cut(back + front) + bee(735, 735, -14, 1.1) + line('M782 744 q30 24 56 0 t34 -30', '#2c2433', 3, 'stroke-dasharray="2 11" opacity=".55"'))
}

/* ---------- 4. New baby: the sleeping moon ---------- */
function baby() {
  seed = 51
  const [w, h] = [1080, 1080]
  const cloud = (x, y, k, c, flip = 1) => `<g transform="translate(${x} ${y}) scale(${k * flip} ${k})">` + shape('M-150 40 C-190 40 -196 -14 -152 -20 C-156 -66 -96 -84 -70 -52 C-50 -106 34 -104 46 -48 C82 -76 134 -48 122 -10 C168 -10 170 40 132 40Z', c) + shape('M-150 40 C-172 40 -182 26 -178 10 C-150 26 -100 8 -84 18 C-50 34 -10 10 24 20 C70 32 110 14 158 14 C160 30 150 40 132 40Z', dark(c, 0.1)) + line('M-118 -14 C-112 -42 -84 -46 -70 -26 M-22 -52 C-4 -72 26 -64 32 -40', '#fff', 5, 'opacity=".75"') + '</g>'
  const star = (x, y, r, c, deg = 0, face = false) => at(x, y, deg, shape('M' + Array.from({ length: 10 }, (_, i) => polar(i % 2 ? r * 0.52 : r, -90 + i * 36).map(n).join(' ')).join(' L') + 'Z', c, `stroke="${c}" stroke-width="${n(r * 0.28)}" stroke-linejoin="round"`) + (face ? line(`M${n(-r * 0.32)} 0 q${n(r * 0.1)} ${n(r * 0.12)} ${n(r * 0.2)} 0 M${n(r * 0.12)} 0 q${n(r * 0.1)} ${n(r * 0.12)} ${n(r * 0.2)} 0`, '#8a5a3c', 3) + dot(-r * 0.38, r * 0.2, r * 0.09, '#f29b8f') + dot(r * 0.38, r * 0.2, r * 0.09, '#f29b8f') : ''))
  const hang = (x, y, r, c, face) => line(`M${x} 40 V${y - r}`, '#fff8ea', 3, 'opacity=".9"') + star(x, y, r, c, between(-8, 8), face) + shape(`M${x} ${y - r - 6} c-6 -16 -24 -14 -20 -2 c2 8 14 6 20 2 c6 4 18 6 20 -2 c4 -12 -14 -14 -20 2z`, '#f29b8f')
  // A crescent looking right, asleep, with a nightcap.
  const moon = at(540, 392, -8, glow(-10, 0, 340, '#fff1b8', 0.7) +
    shape('M70 -196 A200 200 0 1 0 150 140 A158 158 0 0 1 58 52 C52 40 74 38 84 24 C92 12 66 -4 60 -22 C44 -84 40 -150 70 -196Z', '#ffe08a') +
    shape('M-120 -140 A200 200 0 0 0 150 140 A200 200 0 0 1 -62 92 A190 190 0 0 1 -120 -140Z', '#f4c667') +
    dot(-96, 6, 17, '#f4c667') + dot(-64, 112, 12, '#f0bb58') + dot(-118, -58, 10, '#f4c667') +
    line('M-22 -20 q20 22 44 2 M-18 -14 l-8 9 M-4 -6 l-4 11 M12 -8 l3 11', '#8a5a3c', 6) + dot(-14, 34, 20, '#f29b8f', 'opacity=".75"') + line('M30 70 q16 14 32 2', '#8a5a3c', 6) +
    shape('M-84 -286 C-178 -330 -262 -276 -272 -166 C-236 -206 -186 -212 -126 -176Z', '#4b79b4') +
    shape('M-128 -116 C-158 -224 -92 -312 6 -300 C82 -290 112 -236 96 -176 C20 -206 -70 -184 -128 -116Z', '#5e8fc9') +
    shape('M-128 -116 C-158 -224 -92 -312 6 -300 C-66 -270 -104 -210 -100 -146Z', '#4b79b4', 'opacity=".55"') +
    [[-40, -250, 11], [18, -262, 9], [48, -222, 10], [-8, -218, 8], [-66, -210, 9], [-190, -262, 9], [-232, -222, 8]].map(([x, y, r]) => star(x, y, r, '#ffe08a', x)).join('') +
    line('M-124 -114 C-70 -186 22 -212 94 -176', '#fff8ea', 38) + dot(-272, -152, 27, '#fff8ea') + times(9, (i) => { const [a, b] = polar(23, i * 40); return dot(-272 + a, -152 + b, 9, '#fffdf6') }), 0.9)
  const scallop = (() => {
    const step = 60
    let holes = ''
    for (let i = 0; i <= 16; i++) { const p = 60 + i * step; for (const [x, y] of [[p, 60], [p, 1020], [60, p], [1020, p]]) holes += dot(x, y, 34, '#000') }
    return `<mask id="sc"><rect width="1080" height="1080" fill="#fff"/><rect x="60" y="60" width="960" height="960" fill="#000"/>${holes}</mask><g filter="url(#drop)"><rect width="1080" height="1080" fill="#fffaf0" mask="url(#sc)"/></g>` + times(17, (i) => { const p = 60 + i * step; return [[p, 13], [p, 1067], [13, p], [1067, p]].map(([x, y]) => dot(x, y, 5, '#f2a89c')).join('') })
  })()
  page('new-baby-moon', w, h, `<defs><linearGradient id="bb" x2="0" y2="1"><stop stop-color="#4d7fb8"/><stop offset=".6" stop-color="#6f9fd0"/><stop offset="1" stop-color="#a7c3e4"/></linearGradient></defs><rect width="${w}" height="${h}" fill="url(#bb)"/>` + wash(w, h, 0.14) +
    times(60, () => dot(between(70, 1010), between(70, 720), between(1.5, 4), '#fff8ea', `opacity="${n(between(0.45, 0.95))}"`)) +
    cut(hang(170, 250, 34, '#ffe08a', true) + hang(108, 440, 20, '#fff8ea') + hang(905, 300, 38, '#ffe08a', true) + hang(800, 190, 22, '#fff8ea') + hang(985, 450, 20, '#fff8ea') + moon + cloud(760, 560, 0.68, '#ffffff') + cloud(318, 570, 0.58, '#f3f7fc', -1) +
      cloud(150, 965, 1.25, '#dfeaf6') + cloud(930, 970, 1.3, '#dfeaf6', -1) + cloud(540, 990, 1.6, '#ffffff') + cloud(300, 1035, 1.05, '#f6e6ea') + cloud(800, 1040, 1.05, '#f6e6ea', -1)) + scallop)
}

/* ---------- 5. Quote: lemons and painted tiles ---------- */
function lemons() {
  seed = 77
  const [w, h, t] = [1080, 1350, 90]
  const blue = '#2450a6'
  const tile = (x, y, i) => {
    const q = (d) => at(45, 45, d, line('M-45 -13 A32 32 0 0 0 -13 -45', blue, 5) + shape('M-45 -45 h19 a19 19 0 0 1 -19 19z', '#f2b72e') + shape('M-6 -6 C-34 -10 -34 -34 -10 -34 C-12 -22 -4 -16 -6 -6Z', '#5b86d6'))
    const flower = [0, 90, 180, 270].map(q).join('') + dot(45, 45, 8, '#f2b72e')
    const star = [0, 45, 90, 135, 180, 225, 270, 315].map((d) => at(45, 45, d, shape('M0 -5 C-11 -16 -8 -28 0 -36 C8 -28 11 -16 0 -5Z', d % 90 ? '#5b86d6' : blue))).join('') + dot(45, 45, 7, '#f2b72e') + [[0, 0], [90, 0], [0, 90], [90, 90]].map(([a, b]) => `<path d="M${a} ${b - 17} L${a + 17} ${b} L${a} ${b + 17} L${a - 17} ${b}Z" fill="${blue}"/>`).join('')
    return `<svg x="${x}" y="${y}" width="${t}" height="${t}"><rect width="${t}" height="${t}" fill="${pick(['#fbfaf3', '#f6f4ea', '#fdfcf7'])}"/>${i % 2 ? star : flower}<rect x="1" y="1" width="88" height="88" fill="none" stroke="#cbd3e0" stroke-width="2.500"/><path d="M4 86 V4 H86" fill="none" stroke="#fff" stroke-width="2.500" opacity=".9"/></svg>`
  }
  let border = ''
  for (let c = 0; c < 12; c++) for (let r = 0; r < 15; r++) if (!c || !r || c === 11 || r === 14) border += tile(c * t, r * t, c + r)
  const lemon = (x, y, r, deg) => at(x, y, deg, shape(`M${n(-r * 1.32)} 0 C${n(-r * 1.2)} ${n(-r * 0.16)} ${n(-r * 1.04)} ${n(-r * 0.36)} ${n(-r * 0.82)} ${n(-r * 0.62)} C${n(-r * 0.4)} ${n(-r * 1.04)} ${n(r * 0.42)} ${n(-r * 1.04)} ${n(r * 0.84)} ${n(-r * 0.58)} C${n(r * 1.02)} ${n(-r * 0.38)} ${n(r * 1.14)} ${n(-r * 0.24)} ${n(r * 1.3)} ${n(-r * 0.18)} C${n(r * 1.44)} ${n(-r * 0.08)} ${n(r * 1.42)} ${n(r * 0.14)} ${n(r * 1.28)} ${n(r * 0.18)} C${n(r * 1.1)} ${n(r * 0.26)} ${n(r * 1.02)} ${n(r * 0.42)} ${n(r * 0.84)} ${n(r * 0.6)} C${n(r * 0.4)} ${n(r * 1.04)} ${n(-r * 0.42)} ${n(r * 1.04)} ${n(-r * 0.82)} ${n(r * 0.62)} C${n(-r * 1.04)} ${n(r * 0.36)} ${n(-r * 1.2)} ${n(r * 0.16)} ${n(-r * 1.32)} 0Z`, '#fbd23f') +
    shape(`M${n(-r * 0.92)} ${n(r * 0.5)} C${n(-r * 0.4)} ${n(r * 1.06)} ${n(r * 0.42)} ${n(r * 1.04)} ${n(r * 0.84)} ${n(r * 0.6)} C${n(r * 1.02)} ${n(r * 0.42)} ${n(r * 1.1)} ${n(r * 0.26)} ${n(r * 1.28)} ${n(r * 0.18)} C${n(r * 0.8)} ${n(r * 0.3)} ${n(r * 0.5)} ${n(r * 0.62)} ${n(-r * 0.1)} ${n(r * 0.66)} C${n(-r * 0.5)} ${n(r * 0.68)} ${n(-r * 0.72)} ${n(r * 0.6)} ${n(-r * 0.92)} ${n(r * 0.5)}Z`, '#eda92c') +
    line(`M${n(-r * 0.62)} ${n(-r * 0.46)} C${n(-r * 0.3)} ${n(-r * 0.76)} ${n(r * 0.14)} ${n(-r * 0.78)} ${n(r * 0.4)} ${n(-r * 0.64)}`, '#fff3b4', n(r * 0.13)) + times(26, () => { const [a, b] = polar(r * 0.8 * Math.sqrt(rnd()), between(0, 360)); return dot(a, b * 0.9, r * 0.022, pick(['#e3a02a', '#fff0a0'])) }) + dot(-r * 1.26, 0, r * 0.1, '#6d8a3f'))
  const blossom = (x, y, r) => at(x, y, between(0, 70), times(5, (i) => at(0, 0, i * 72, shape(`M0 0 C${n(r * 0.3)} ${n(-r * 0.42)} ${n(r * 0.85)} ${n(-r * 0.4)} ${n(r)} 0 C${n(r * 0.85)} ${n(r * 0.4)} ${n(r * 0.3)} ${n(r * 0.42)} 0 0Z`, '#ffffff', 'stroke="#d9dfe9" stroke-width="2"') + line(`M${n(r * 0.3)} 0 L${n(r * 0.7)} 0`, '#e7bfcb', 2))) + times(8, (i) => { const [a, b] = polar(r * 0.3, i * 45); return line(`M0 0 L${n(a)} ${n(b)}`, '#e9c766', 2) + dot(a, b, r * 0.07, '#f2b72e') }))
  const greens = ['#4c7f45', '#38694a', '#6f9a4a']
  const bough = (x, y, deg, k) => {
    let s = line('M-30 6 C90 -30 220 -20 420 40', '#7a5a3c', 11) + line('M120 -16 C160 40 190 70 240 104', '#7a5a3c', 7)
    for (const [a, b, d, L] of [[20, 0, -70, 118], [40, 0, 62, 122], [105, -16, -38, 136], [150, -16, -98, 104], [150, 26, 128, 108], [215, -14, -48, 134], [240, 100, 20, 116], [235, 100, 92, 104], [290, 2, -66, 122], [300, 6, 58, 118], [365, 22, -30, 124], [385, 28, 72, 104], [420, 40, 14, 122]]) s += leaf(a, b, L, L * 0.34, d, pick(greens))
    s += lemon(92, 92, 62, 72) + lemon(306, 104, 66, 104) + lemon(208, 168, 58, 84)
    return at(x, y, deg, s + blossom(178, -40, 34) + blossom(352, -26, 30) + blossom(30, -36, 27), k)
  }
  page('quote-lemons', w, h, `<rect width="${w}" height="${h}" fill="#fff6d9"/>` + glow(540, 700, 680, '#fffef8', 1) + wash(w, h, 0.2) +
    `<g filter="url(#drop)">` + cut(bough(110, 150, 12, 1) + `<g transform="translate(1080 0) scale(-1 1)">${bough(110, 150, 12, 1)}</g>` + `<g transform="translate(0 1350) scale(1 -1)">${bough(110, 130, 6, 0.86)}</g><g transform="translate(1080 1350) scale(-1 -1)">${bough(110, 130, 6, 0.86)}</g>`) + '</g>' +
    `<g filter="url(#drop)">${border}</g><rect x="90" y="90" width="900" height="1170" fill="none" stroke="${blue}" stroke-width="7"/><rect x="102" y="102" width="876" height="1146" fill="none" stroke="#f2b72e" stroke-width="3"/>`)
}

newYear(); birthday(); flowers(); baby(); lemons()
