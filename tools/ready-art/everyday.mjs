// Designs the Everyday ready-made pages of Wet Ink: the background picture of each page, and its line drawings,
// which the editor inks on top so they stay editable. Every line and signature is drawn by hand in code.
// Run: node tools/ready-art/everyday.mjs <folder with the Pexels photos as <number>.jpg> <folder for the SVGs>
// bread-cut.png and plant-cut.png there are photos 209206 and 2266845 without their backgrounds.
// It writes src/data/everydayLines.ts. Save each SVG as public/art/ready/<id>-photo.jpg.
import { readFileSync, writeFileSync } from 'node:fs'

const [photos, out] = process.argv.slice(2)
const n = (v) => Math.round(v * 10) / 10
const times = (count, fn) => Array.from({ length: count }, (_, i) => fn(i))
const rad = (deg) => (deg * Math.PI) / 180

/* ---------- pictures ---------- */
const photo = (file, x, y, w, h, more = '') => {
  const type = file.endsWith('.png') ? 'png' : 'jpeg'
  return `<image href="data:image/${type};base64,${readFileSync(`${photos}/${file}`).toString('base64')}" x="${x}" y="${y}" width="${w}" height="${h}" preserveAspectRatio="none" ${more}/>`
}
const rect = (x, y, w, h, c, more = '') => `<rect x="${n(x)}" y="${n(y)}" width="${n(w)}" height="${n(h)}" fill="${c}" ${more}/>`
const disc = (x, y, r, c, more = '') => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${c}" ${more}/>`
const shape = (d, c, more = '') => `<path d="${d}" fill="${c}" ${more}/>`
const clip = (id, inner) => `<clipPath id="${id}">${inner}</clipPath>`
const shadow = (id, dy, blur, o) => `<filter id="${id}" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="${dy}" stdDeviation="${blur}" flood-color="#1a1420" flood-opacity="${o}"/></filter>`
/** Turns a photo into two colors: its shadows and its lights. */
const duotone = (id, dark, light) => {
  const c = (hex) => [1, 3, 5].map((i) => n((parseInt(hex.slice(i, i + 2), 16) / 255) * 1000) / 1000)
  const [a, b] = [c(dark), c(light)]
  return `<filter id="${id}" color-interpolation-filters="sRGB"><feColorMatrix type="saturate" values="0"/><feComponentTransfer>${['R', 'G', 'B'].map((k, i) => `<feFunc${k} type="table" tableValues="${a[i]} ${b[i]}"/>`).join('')}</feComponentTransfer></filter>`
}
/** A little paper grain, so flat colors do not look like plastic. */
const grain = (w, h) =>
  `<filter id="grain"><feTurbulence type="fractalNoise" baseFrequency=".8" numOctaves="2" seed="4"/><feColorMatrix values="0 0 0 0 .2  0 0 0 0 .15  0 0 0 0 .1  0 0 0 .5 -.2"/></filter><rect width="${w}" height="${h}" filter="url(#grain)" opacity=".22"/>`

/* ---------- lines: M, L, C and Q with absolute places only ---------- */
/** Moves a drawing: turns and scales it around 0,0, then puts it at x,y. */
const put = (paths, x, y, k = 1, deg = 0) => {
  const [c, s] = [Math.cos(rad(deg)) * k, Math.sin(rad(deg)) * k]
  return paths.map((d) => d.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, a, b) => `${n(x + a * c - b * s)} ${n(y + a * s + b * c)}`))
}
const flip = (paths) => paths.map((d) => d.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, a, b) => `${n(-a)} ${b}`))
/** A ring as a pen draws it: the end runs a little past the start. */
const ring = (x, y, rx, ry = rx, deg = 0) => {
  const k = 0.552
  return put([`M${rx} 0 C${rx} ${n(ry * k)} ${n(rx * k)} ${ry} 0 ${ry} C${n(-rx * k)} ${ry} ${-rx} ${n(ry * k)} ${-rx} 0 C${-rx} ${n(-ry * k)} ${n(-rx * k)} ${-ry} 0 ${-ry} C${n(rx * k)} ${-ry} ${rx} ${n(-ry * k)} ${n(rx * 0.99)} ${n(ry * 0.08)}`], x, y, 1, deg)
}
const rays = (x, y, r0, r1, count, from = 0, to = 360) =>
  times(count, (i) => {
    const a = rad(from + ((to - from) * i) / (to - from === 360 ? count : count - 1))
    const far = i % 2 ? r1 : r0 + (r1 - r0) * 0.62
    return `M${n(x + Math.cos(a) * r0)} ${n(y + Math.sin(a) * r0)} L${n(x + Math.cos(a) * far)} ${n(y + Math.sin(a) * far)}`
  })
const sparkle = (x, y, r) => put(['M0 -10 C1 -3 3 -1 10 0 C3 1 1 3 0 10 C-1 3 -3 1 -10 0 C-3 -1 -1 -3 0 -10'], x, y, r / 10)
const cross = (x, y, r) => [`M${x - r} ${y} L${x + r} ${y}`, `M${x} ${y - r} L${x} ${y + r}`]
const leaf = (x, y, L, deg, W = 0.3) => put([`M0 0 C${n(L * 0.25)} ${n(-L * W)} ${n(L * 0.75)} ${n(-L * W)} ${L} 0 C${n(L * 0.75)} ${n(L * W)} ${n(L * 0.25)} ${n(L * W)} 0 0`, `M${n(L * 0.12)} 0 L${n(L * 0.72)} 0`], x, y, 1, deg)
const drop = (x, y, r) => put(['M0 -14 C5 -5 9 0 9 5 C9 11 5 14 0 14 C-5 14 -9 11 -9 5 C-9 0 -5 -5 0 -14'], x, y, r / 14)
const heart = (x, y, r, deg = 0) => put(['M0 10 C-7 4 -12 0 -12 -5 C-12 -10 -8 -12 -5 -12 C-2 -12 0 -10 0 -7 C0 -10 2 -12 5 -12 C8 -12 12 -10 12 -5 C12 0 7 4 0 10'], x, y, r / 12, deg)
/** Dashes along a curve through the given points. */
const dashes = (points, on = 26, off = 20) => {
  const at = (t) => {
    const i = Math.min(points.length - 2, Math.floor(t))
    const [p0, p1, p2, p3] = [points[Math.max(0, i - 1)], points[i], points[i + 1], points[Math.min(points.length - 1, i + 2)]]
    const u = t - i
    return [0, 1].map((k) => 0.5 * (2 * p1[k] + (p2[k] - p0[k]) * u + (2 * p0[k] - 5 * p1[k] + 4 * p2[k] - p3[k]) * u * u + (3 * p1[k] - p0[k] - 3 * p2[k] + p3[k]) * u * u * u))
  }
  const res = []
  let [walked, last, cur] = [0, at(0), [at(0)]]
  for (let t = 0.004; t <= points.length - 1; t += 0.004) {
    const p = at(t)
    walked += Math.hypot(p[0] - last[0], p[1] - last[1])
    last = p
    const drawing = walked % (on + off) < on
    if (drawing) cur.push(p)
    else if (cur.length) {
      if (cur.length > 2) res.push(`M${n(cur[0][0])} ${n(cur[0][1])} Q${n(cur[cur.length >> 1][0])} ${n(cur[cur.length >> 1][1])} ${n(cur.at(-1)[0])} ${n(cur.at(-1)[1])}`)
      cur = []
    }
  }
  return res
}
const wheat = (deg) =>
  put(
    ['M0 0 C6 -120 2 -240 26 -350', ...times(6, (i) => [-1, 1].map((s) => put(['M0 0 C10 -16 12 -40 0 -58 C-12 -40 -10 -16 0 0'], 4 + i * 3.4, -150 - i * 34, 1, s * 34)[0])).flat(), ...put(['M0 0 C10 -16 12 -40 0 -60 C-12 -40 -10 -16 0 0'], 26, -350), 'M4 -60 C-30 -90 -60 -92 -84 -70 C-56 -52 -26 -48 4 -60'],
    0, 0, 1, deg
  )
const daisy = (x, y, r) => [...times(8, (i) => put([`M4 0 C${r * 0.4} ${-r * 0.32} ${r} ${-r * 0.26} ${r} 0 C${r} ${r * 0.26} ${r * 0.4} ${r * 0.32} 4 0`], x, y, 1, i * 45)[0]), ...ring(x, y, r * 0.2)]

/** Signature scribbles. They spell nothing. */
const SIGN = [
  ['M6 58 C20 20 38 2 46 10 C54 20 26 60 22 74 C40 40 54 34 58 42 C62 50 48 62 54 62 C64 60 70 40 78 42 C84 46 72 60 80 60 C90 58 94 38 102 42 C108 46 98 62 110 58 C126 50 140 34 196 30', 'M30 84 C80 70 140 66 190 72'],
  ['M10 70 C40 70 80 20 62 8 C44 0 24 50 40 66 C56 78 84 40 92 38 C100 40 84 64 94 64 C106 62 110 44 118 46 C124 50 114 64 124 62 C140 56 150 10 162 8 C170 12 146 70 150 84 C158 96 176 60 206 50'],
  ['M4 60 L30 12 L34 66 L58 26 L62 62 C70 40 80 36 84 44 C86 56 96 56 102 42 C110 30 118 60 130 46 C150 30 170 44 206 24', 'M20 80 L182 64'],
  ['M30 10 C0 30 4 78 36 70 C60 62 66 20 48 14 C30 14 40 56 70 54 C86 52 88 38 96 40 C102 44 94 56 104 54 C116 50 118 36 126 40 C130 48 126 56 138 50 C160 40 176 50 208 38', 'M106 22 L111 18'],
  ['M8 30 C40 0 70 10 52 40 C40 60 18 72 14 60 C14 46 60 40 84 44 C96 48 84 62 96 60 C110 54 112 14 124 8 C132 10 110 60 120 62 C132 60 136 42 146 44 C154 50 144 62 158 58 C172 52 180 44 210 50', 'M60 80 C100 68 160 72 200 68'],
  ['M10 68 C22 36 36 6 42 8 C50 16 46 50 50 68', 'M18 46 C50 34 70 40 82 46 C92 52 84 64 94 62 C108 56 112 36 120 40 C126 46 118 62 130 60 C146 54 150 44 158 48 C164 56 176 56 206 34', 'M40 86 C90 78 140 80 190 72'],
  ['M6 48 C30 10 56 8 48 34 C40 62 16 66 22 50 C30 34 68 30 74 44 C78 60 60 66 64 52 C70 36 104 30 108 44 C110 60 94 64 98 50 C106 34 136 32 140 44 C142 56 156 52 208 26'],
]

/* ---------- pages ---------- */
const lines = {}
/** `groups` are [name, ink, pen width, paths], drawn in the page's own units. */
function page(id, w, h, back, groups) {
  writeFileSync(`${out}/${id}.svg`, `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${back}${grain(w, h)}</svg>`)
  const area = {}
  lines[id] = groups.map(([prompt, ink, pen, paths]) => {
    const nums = paths.flatMap((d) => [...d.matchAll(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g)].map((m) => [+m[1], +m[2]]))
    const [xs, ys] = [0, 1].map((k) => nums.map((p) => p[k]))
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
    const long = Math.max(x1 - x0, y1 - y0)
    const k = 700 / long
    const line = {
      art: paths.map((d) => d.replace(/(-?[\d.]+)[ ,]+(-?[\d.]+)/g, (_, a, b) => `${Math.round((a - x0) * k)} ${Math.round((b - y0) * k)}`)),
      prompt,
      ink,
      // The editor draws a doodle 112 mm long, then scales it to its place.
      line: n(Math.min(5, Math.max(0.8, (pen * 112) / long))),
      x: n(((x0 + x1) / 2 / w) * 100),
      y: n(((y0 + y1) / 2 / h) * 100),
      width: n(((x1 - x0 + pen) / w) * 100),
    }
    area[line.art] = (x1 - x0) * (y1 - y0)
    return line
  })
  // Biggest at the bottom, so a click always reaches the small ones.
  lines[id].sort((a, b) => area[b.art] - area[a.art])
}
const sign = (i, ink, x, y, k = 1, deg = -5) => ['signature', ink, 5.5 * k, put(SIGN[i], x, y, k, deg)]

/* 1. Coffee: an arched window on cream paper */
{
  const [w, h] = [1080, 1920]
  const arch = (l, r, top) => `M${l} 1920 L${l} ${top + (r - l) / 2} A${(r - l) / 2} ${(r - l) / 2} 0 0 1 ${r} ${top + (r - l) / 2} L${r} 1920 Z`
  const curl = 'M0 0 C-46 -44 40 -84 4 -132 C-28 -172 26 -204 8 -250'
  page('everyday-coffee', w, h, `<defs>${clip('a', shape(arch(150, 930, 800), '#000'))}</defs>${rect(0, 0, w, h, '#f4e6d0')}${disc(892, 176, 98, '#d9673a')}<g clip-path="url(#a)">${photo('13523793.jpg', -107, 147, 1347, 2020)}</g>`, [
    ['sun rays', '#3b2418', 8, rays(892, 176, 122, 160, 18)],
    ['arch', '#d9673a', 7, ['M104 1912 L104 1190 C104 930 300 756 540 756 C780 756 976 930 976 1190 L976 1912']],
    ['steam', '#fff3dc', 10, [...put([curl], 440, 1236), ...put([curl], 540, 1200, 1.15), ...put([curl], 640, 1236)]],
    sign(0, '#fff3dc', 650, 1770, 1.1),
  ])
}

/* 2. Rain: deep blue with one yellow umbrella, printed a little beside its lines */
{
  const [w, h] = [1920, 1080]
  const canopy = 'M1090 520 C1110 300 1250 186 1400 186 C1550 186 1690 300 1710 520 C1670 466 1610 466 1556 520 C1510 462 1452 462 1400 520 C1348 462 1290 462 1244 520 C1190 466 1130 466 1090 520'
  page('everyday-rain', w, h, `${rect(0, 0, w, h, '#16324f')}<g opacity=".5" style="mix-blend-mode:screen"><filter id="soft"><feColorMatrix type="saturate" values=".2"/></filter>${photo('5135437.jpg', 0, -110, 1920, 1280, 'filter="url(#soft)"')}</g>${rect(0, 0, w, h, '#12395f', 'opacity=".45"')}<g transform="translate(24 20)">${shape(`${canopy} Z`, '#ffc93c')}</g>`, [
    ['umbrella', '#ffffff', 9, [canopy, 'M1400 186 C1300 270 1252 390 1244 520', 'M1400 186 C1500 270 1548 390 1556 520', 'M1400 150 L1400 520', 'M1400 520 L1400 836 C1400 900 1310 900 1312 834']],
    ['rain', '#bfe1ff', 8, [[1010, 250], [1060, 120], [1190, 90], [1000, 420], [1040, 620], [1150, 690], [1230, 800], [1540, 640], [1620, 760], [1690, 620], [1790, 480], [1770, 280], [1650, 120], [1530, 90], [1830, 700], [1110, 860]].map(([x, y]) => `M${x} ${y} L${x - 22} ${y + 62}`)],
    ['puddles', '#bfe1ff', 7, [...ring(1390, 960, 190, 26), ...ring(1400, 962, 110, 13), ...ring(1640, 1000, 70, 10)]],
    sign(1, '#ffc93c', 130, 930, 1.15),
  ])
}

/* 3. Book: two colors, with a story flying out of the pages */
{
  const [w, h] = [1080, 1080]
  page('everyday-book', w, h, `<defs>${duotone('duo', '#0c2f36', '#ffe9c4')}<linearGradient id="fade" x2="0" y2="1"><stop offset=".02" stop-color="#000"/><stop offset=".3" stop-color="#fff"/></linearGradient><mask id="m"><rect y="360" width="1080" height="720" fill="url(#fade)"/></mask></defs>${rect(0, 0, w, h, '#205058')}<g mask="url(#m)">${photo('34260873.jpg', -70, 340, 1200, 800, 'filter="url(#duo)"')}</g>`, [
    ['moon', '#ffcf6b', 8, ['M934 96 C856 110 818 176 838 240 C858 304 930 330 990 298 C930 292 890 250 888 200 C886 158 904 122 934 96']],
    ['stars', '#ffcf6b', 7, [...sparkle(752, 110, 30), ...sparkle(1010, 400, 24), ...sparkle(720, 440, 20), ...sparkle(786, 316, 14), ...cross(1012, 88, 12), ...cross(740, 214, 10)]],
    ['flying story', '#fff1d6', 7, [...dashes([[700, 690], [742, 600], [840, 560], [900, 600], [862, 660], [800, 610], [840, 500], [900, 440]], 22, 16), 'M880 452 L968 396 L928 482 L910 444 L880 452', 'M910 444 L968 396']],
    sign(2, '#ffcf6b', 70, 980, 0.95),
  ])
}

/* 4. Bread: a bakery poster, with the loaves cut out */
{
  const [w, h] = [1080, 1350]
  const beam = times(16, (i) => {
    const [a, b] = [rad(i * 22.5), rad(i * 22.5 + 11)]
    return shape(`M540 830 L${n(540 + Math.cos(a) * 1500)} ${n(830 + Math.sin(a) * 1500)} L${n(540 + Math.cos(b) * 1500)} ${n(830 + Math.sin(b) * 1500)} Z`, '#fbd774')
  }).join('')
  const cloth = times(21, (i) => rect(i * 108 - 54, 1130, 54, 220, '#c8341f', 'opacity=".55"')).join('') + times(4, (i) => rect(0, 1130 + i * 108 + 27, w, 54, '#c8341f', 'opacity=".55"')).join('')
  page('everyday-bread', w, h, `<defs>${shadow('s', 26, 18, 0.32)}${shadow('t', 6, 6, 0.25)}</defs>${rect(0, 0, w, h, '#f6bf3f')}${beam}${rect(0, 1130, w, 220, '#fff6e6')}<svg y="1130" width="1080" height="220" viewBox="0 1130 1080 220">${cloth}</svg><g filter="url(#s)">${photo('bread-cut.png', 120, 548, 860, 591)}</g><rect x="170" y="1176" width="740" height="128" rx="64" fill="#fff6e6" filter="url(#t)"/>`, [
    ['wheat', '#7a3512', 8, put(wheat(0), 118, 560, 1.15, -8)],
    ['wheat', '#7a3512', 8, put(flip(wheat(0)), 962, 560, 1.15, 8)],
    ['label line', '#c8341f', 5, ['M226 1192 L854 1192 C912 1192 912 1288 854 1288 L226 1288 C168 1288 168 1192 226 1191']],
    sign(3, '#7a3512', 850, 1062, 0.95),
  ])
}

/* 5. Plant: a happy pot in front of a big pale sun */
{
  const [w, h] = [1080, 1350]
  page('everyday-plant', w, h, `<defs>${shadow('s', 10, 16, 0.18)}</defs>${rect(0, 0, w, h, '#f7c4b4')}${disc(546, 770, 400, '#fff1d8')}${rect(0, 1240, w, 110, '#e78d6b')}<g filter="url(#s)">${photo('plant-cut.png', 0, 689, 1080, 661)}</g>`, [
    ['watering can', '#1f5a3c', 9, ['M706 470 C704 560 704 610 716 650 C770 664 860 664 912 650 C924 610 924 560 920 470', ...ring(813, 470, 107, 22), 'M708 620 C650 610 610 560 578 506', 'M596 486 C584 492 570 502 560 514', 'M548 498 C556 488 580 474 596 470 L604 492 C588 498 572 508 562 522 L548 498', 'M918 500 C990 480 1010 590 916 624', 'M742 450 C760 380 870 380 886 450']],
    ['water', '#2f7fb5', 7, [...drop(540, 570, 15), ...drop(500, 610, 17), ...drop(548, 650, 17), ...drop(494, 690, 15), ...drop(456, 560, 12)]],
    ['face', '#fff1d8', 10, ['M420 1190 C434 1222 470 1222 484 1190', 'M608 1190 C622 1222 658 1222 672 1190', 'M506 1228 C520 1262 572 1262 586 1228', 'M392 1246 L424 1246', 'M668 1246 L700 1246']],
    sign(4, '#1f5a3c', 54, 1276, 0.75, -3),
  ])
}

/* 6. Market: under a striped awning, with a price tag */
{
  const [w, h] = [1080, 1350]
  const awning = times(9, (i) => shape(`M${i * 120} 0 H${i * 120 + 120} V150 A60 60 0 0 1 ${i * 120} 150 Z`, i % 2 ? '#fffaf0' : '#2f7d4f')).join('')
  page('everyday-market', w, h, `<defs>${shadow('s', 10, 9, 0.25)}${clip('a', '<rect x="80" y="640" width="920" height="640" rx="34"/>')}</defs>${rect(0, 0, w, h, '#fdf1d6')}<g filter="url(#s)">${awning}</g>${rect(0, 0, w, 26, '#1f5a3c')}<g clip-path="url(#a)">${photo('40728713.jpg', 80, 60, 920, 1227)}</g><g filter="url(#s)" transform="rotate(8 850 1160)"><path d="M700 1160 L752 1096 H1000 V1224 H752 Z" fill="#ffd23f"/><circle cx="752" cy="1160" r="13" fill="#fdf1d6"/></g>`, [
    ['tomato', '#c8341f', 8, [...ring(880, 610, 76, 66), 'M880 556 C866 536 846 530 828 536 C842 552 858 560 880 556 C872 574 874 586 884 596 C894 582 894 568 880 556 C900 562 920 556 932 542 C912 534 894 540 880 556', 'M880 556 C880 536 886 522 898 512', 'M836 640 C842 652 852 660 864 664']],
    ['carrot', '#1f5a3c', 8, put(['M0 0 C30 -26 60 -20 66 6 C70 34 20 110 -40 190 C-50 200 -58 194 -54 182 C-40 100 -26 24 0 0', 'M30 -16 C20 -60 30 -90 52 -112 C62 -80 56 -46 40 -18', 'M46 -14 C70 -50 96 -62 124 -62 C112 -32 86 -12 54 -6', 'M22 -14 C-6 -44 -14 -70 -8 -96 C16 -80 28 -50 32 -18', 'M2 42 L30 50', 'M-14 92 L6 98', 'M50 40 L30 34'], 176, 612, 0.86, 14)],
    ['bunting', '#1f5a3c', 6, ['M80 1314 C260 1330 380 1300 520 1314 C680 1328 820 1300 1000 1314']],
    sign(5, '#fff6e6', 116, 1186, 0.95, -4),
  ])
}

/* 7. Train: a ticket home */
{
  const [w, h] = [1920, 1080]
  const bars = times(34, (i) => rect(1376 + i * 11.4, 806, [3, 6, 2, 8, 4, 3, 7][i % 7], 86, '#1b2a49')).join('')
  page('everyday-train', w, h, `<defs>${shadow('s', 18, 22, 0.45)}${clip('a', '<rect x="124" y="154" width="1120" height="772" rx="18"/>')}<mask id="m"><rect x="80" y="110" width="1760" height="860" rx="40" fill="#fff"/><circle cx="1300" cy="110" r="42" fill="#000"/><circle cx="1300" cy="970" r="42" fill="#000"/>${times(19, (i) => `<circle cx="1300" cy="${190 + i * 39}" r="7" fill="#000"/>`).join('')}</mask></defs>${rect(0, 0, w, h, '#e4572e')}${times(24, (i) => rect(i * 160 - 900, -300, 40, 1900, '#ea6a43', 'transform="rotate(28 960 540)"')).join('')}<g filter="url(#s)"><rect x="80" y="110" width="1760" height="860" rx="40" fill="#fbf0da" mask="url(#m)"/></g><g clip-path="url(#a)">${photo('9669201.jpg', 100, 140, 1200, 801)}</g>${bars}`, [
    ['way home', '#fff3dc', 8, [...ring(236, 420, 18), ...dashes([[270, 410], [420, 300], [610, 260], [760, 330], [700, 400], [650, 330], [780, 240], [930, 250]], 26, 18), 'M968 290 L968 220 L1036 164 L1104 220 L1104 290 L968 290', 'M950 234 L1036 164 L1122 234', 'M1020 290 L1020 246 L1052 246 L1052 290', 'M1080 200 L1080 168']],
    ['stub lines', '#1b2a49', 5, ['M1370 508 L1770 508', 'M1370 770 L1770 770']],
    sign(6, '#2450a6', 1450, 652, 1.15, -4),
  ])
}

/* 8. Slow morning: an instant photo taped to the wall */
{
  const [w, h] = [1920, 1080]
  page('everyday-morning', w, h, `<defs>${shadow('s', 18, 20, 0.28)}${clip('a', '<rect x="206" y="146" width="668" height="640"/>')}</defs>${rect(0, 0, w, h, '#cfd8bf')}${disc(1440, 430, 306, '#f8e3a0')}<g transform="rotate(-5 540 540)"><rect x="160" y="100" width="760" height="880" rx="8" fill="#fffdf6" filter="url(#s)"/><g clip-path="url(#a)">${photo('41340969.jpg', 180, 130, 1010, 675)}</g><rect x="440" y="62" width="200" height="66" fill="#f0a868" opacity=".82" transform="rotate(3 540 95)"/></g>`, [
    ['sun rays', '#e07a3a', 9, [...rays(1440, 430, 338, 404, 13, 200, 340), ...rays(1440, 430, 338, 404, 11, 35, 145)]],
    ['sleepy z', '#2d4632', 9, ['M924 300 L980 292 L932 356 L990 348', 'M966 202 L1008 196 L972 244 L1016 238', 'M1016 122 L1046 118 L1020 152 L1052 148']],
    sign(0, '#2d4632', 1610, 940, 1.1),
  ])
}

/* 9. Bike: riding over the edge of the photo */
{
  const [w, h] = [1080, 1920]
  const hill = 'M0 1130 C180 1050 330 1064 520 1110 C720 1158 900 1150 1080 1070'
  const wheel = (x) => [...ring(x, 0, 92), ...ring(x, 0, 14), ...times(6, (i) => `M${n(x + Math.cos(rad(i * 60 + 15)) * 16)} ${n(Math.sin(rad(i * 60 + 15)) * 16)} L${n(x + Math.cos(rad(i * 60 + 15)) * 88)} ${n(Math.sin(rad(i * 60 + 15)) * 88)}`)]
  const bike = [...wheel(-150), ...wheel(150), 'M-150 0 L-78 -136 L78 -140 L-6 0 L-150 0', 'M-6 0 L-86 -160', 'M150 0 L84 -128 L70 -176 C92 -192 116 -186 128 -168', 'M-122 -166 C-104 -176 -70 -174 -52 -160', ...ring(-6, 0, 22), 'M-6 0 L18 34', 'M4 40 L34 28', 'M86 -120 L150 -120 L142 -72 L98 -72 L86 -120']
  page('everyday-bike', w, h, `<defs>${clip('a', shape(`${hill} V1920 H0 Z`, '#000'))}</defs>${rect(0, 0, w, h, '#a8d5d3')}${disc(900, 230, 116, '#fff0c9')}${shape(`${hill} V1920 H0 Z`, '#fffaf0', 'transform="translate(0 -26)"')}<g clip-path="url(#a)">${photo('16859174.jpg', -60, 420, 1200, 1800)}</g>`, [
    ['bicycle', '#e4572e', 9, put(bike, 640, 1006, 0.98, 7)],
    ['wind', '#17324d', 7, ['M150 930 C230 910 290 950 370 928', 'M90 986 C170 966 240 1006 330 984', 'M210 1036 C260 1024 300 1048 350 1036']],
    ['birds', '#17324d', 7, put(['M740 210 C756 188 776 190 786 210 C798 188 818 188 832 206', 'M846 300 C858 284 874 286 882 300 C892 284 906 284 918 298', 'M892 176 C902 162 914 164 920 176 C928 162 940 164 948 174'], 54, -20)],
    sign(1, '#fffaf0', 690, 1770, 1.2),
  ])
}

/* 10. Sofa: a soft cut-out shape on warm orange */
{
  const [w, h] = [1080, 1080]
  const blob = 'M120 640 C90 470 190 370 340 372 C470 374 520 330 660 340 C850 352 984 450 976 640 C970 820 880 916 700 912 C560 908 500 944 360 926 C210 908 140 800 120 640'
  page('everyday-sofa', w, h, `<defs>${clip('a', shape(`${blob} Z`, '#000'))}</defs>${rect(0, 0, w, h, '#f08a4b')}${shape(`${blob} Z`, '#ffd9a0', 'transform="translate(26 26)"')}<g clip-path="url(#a)">${photo('6633533.jpg', 40, 326, 960, 640)}</g>`, [
    ['blob', '#14424a', 8, put([blob], -18, -16)],
    ['lamp', '#14424a', 8, ['M914 0 L914 150', 'M914 150 C860 156 826 200 818 256 C880 268 950 268 1012 256 C1004 200 968 156 914 150', 'M886 262 C888 290 940 290 942 262', 'M846 306 L826 346', 'M914 314 L914 356', 'M982 306 L1002 346']],
    ['sparkles', '#fff3dc', 8, [...sparkle(66, 392, 32), ...sparkle(64, 316, 16), ...sparkle(1006, 930, 30), ...cross(60, 930, 14), ...cross(720, 300, 10)]],
    sign(2, '#fff3dc', 770, 960, 0.9),
  ])
}

/* 11. Pasta: a trattoria card, one noodle runs around the plate */
{
  const [w, h] = [1080, 1080]
  const checks = times(48, (i) => (Math.floor(i / 24) + i) % 2 ? '' : rect((i % 24) * 45, Math.floor(i / 24) * 45, 45, 45, '#fff3dc')).join('')
  page('everyday-pasta', w, h, `<defs>${clip('a', '<circle cx="560" cy="736" r="330"/>')}${shadow('s', 16, 18, 0.35)}</defs>${rect(0, 0, w, h, '#b92b1c')}${checks}<circle cx="560" cy="736" r="350" fill="#fff3dc" filter="url(#s)"/><g clip-path="url(#a)">${photo('31637793.jpg', 6, 372, 1108, 730)}</g>`, [
    ['noodle', '#ffd98a', 11, ['M1090 420 C1020 380 930 392 930 450 C930 506 1010 500 1000 446 C988 388 880 372 900 470 C930 590 962 640 958 760 C950 960 760 1112 540 1108 C330 1104 168 950 160 740 C156 620 190 560 150 500 C120 450 50 470 66 520 C80 562 142 540 126 490 C108 440 30 420 -10 450']],
    ['basil', '#fff3dc', 7, [...leaf(120, 900, 96, 200, 0.32), ...leaf(128, 890, 104, 128, 0.32), ...leaf(140, 906, 92, 268, 0.32)]],
    ['tomato', '#fff3dc', 7, [...ring(1022, 640, 46, 40), 'M1022 608 C1008 594 994 594 984 602 C996 612 1008 614 1022 608 C1020 620 1024 628 1030 634 C1034 622 1032 614 1022 608 C1034 612 1048 606 1056 596 C1042 590 1030 596 1022 608']],
    sign(3, '#ffd98a', 830, 1000, 0.95),
  ])
}

/* 12. Flowers: calm, a thin frame that turns into flowers */
{
  const [w, h] = [1080, 1920]
  const stem = [...daisy(134, 190, 92), 'M134 284 C146 400 84 500 60 640', ...leaf(118, 420, 104, 20), ...leaf(92, 500, 96, 28)]
  page('everyday-flowers', w, h, `<defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#f3dcd2"/><stop offset=".5" stop-color="#f3dcd2" stop-opacity="0"/></linearGradient></defs><g transform="translate(0 740) scale(1 -1)">${photo('40167789.jpg', 0, 370, 1080, 1620)}</g>${photo('40167789.jpg', 0, 370, 1080, 1620)}${rect(0, 0, w, h, 'url(#g)', 'opacity=".75"')}`, [
    ['frame', '#fffaf2', 7, ['M60 640 L60 1830 C60 1852 72 1864 94 1864 L986 1864 C1008 1864 1020 1852 1020 1830 L1020 790', 'M230 56 L986 56 C1008 56 1020 68 1020 90 L1020 500']],
    ['daisy', '#fffaf2', 7, stem],
    ['tulip', '#fffaf2', 7, ['M1020 790 C1024 730 1010 690 996 640', 'M956 530 C936 590 956 642 996 642 C1038 642 1056 590 1034 530 C1024 554 1014 564 1008 572 C1002 550 996 530 994 510 C986 536 976 556 970 570 C964 560 960 546 956 530', ...leaf(1016, 726, 104, 205)]],
    sign(4, '#7a3044', 700, 960, 1),
  ])
}

/* 13. Dog: a bright photo booth, with the fun drawn on */
{
  const [w, h] = [1080, 1350]
  const dots = times(9 * 11, (i) => disc((i % 9) * 128 + (Math.floor(i / 9) % 2) * 64 + 20, Math.floor(i / 9) * 128 + 20, 13, '#4a73f0')).join('')
  page('everyday-dog', w, h, `<defs>${clip('a', '<rect x="150" y="238" width="780" height="850" rx="60"/>')}</defs>${rect(0, 0, w, h, '#2f5be0')}${dots}<rect x="176" y="264" width="780" height="850" rx="60" fill="#ff7f6a"/><g clip-path="url(#a)">${photo('3658120.jpg', 150, 148, 780, 1170)}</g>`, [
    ['crown', '#ffe14d', 11, ['M404 470 L372 316 L458 392 L532 280 L604 392 L694 316 L664 470 C580 446 488 446 404 470', 'M410 440 C490 418 580 418 660 440', ...ring(372, 300, 13), ...ring(532, 262, 14), ...ring(694, 300, 13)]],
    ['glasses', '#ffffff', 11, [...ring(361, 733, 100, 92), ...ring(751, 733, 100, 92), 'M460 716 C500 684 612 684 652 716', 'M262 716 L196 690', 'M850 716 L904 690']],
    ['confetti', '#ffe14d', 9, [...heart(86, 420, 34, -14), ...heart(1010, 640, 32, 12), ...sparkle(90, 860, 36), ...sparkle(1006, 300, 32), 'M60 610 C84 590 96 636 120 616', 'M984 900 C1006 880 1020 926 1044 906', ...cross(996, 1046, 16), ...cross(104, 1040, 14)]],
    sign(5, '#ffffff', 650, 1016, 1, -5),
  ])
}

/* 14. Record: seventies stripes and a tune */
{
  const [w, h] = [1920, 1080]
  const bands = [['#e4572e', 720], ['#f3a712', 640], ['#fbe3b5', 560], ['#2a9d8f', 480]].map(([c, r]) => disc(1400, 540, r, c)).join('')
  const note = ['M0 0 C-14 -12 -44 -4 -44 14 C-42 32 -8 28 0 6 L0 -110 C16 -84 46 -84 44 -46']
  page('everyday-record', w, h, `<defs>${duotone('duo', '#2a0f22', '#ffd9b0')}${clip('a', '<circle cx="1400" cy="540" r="400"/>')}</defs>${rect(0, 0, w, h, '#2f1326')}${bands}<g clip-path="url(#a)">${photo('6521626.jpg', 900, 100, 1520, 1010, 'filter="url(#duo)"')}</g>`, [
    ['tune', '#ffd9b0', 7, [...times(3, (i) => `M-10 ${846 + i * 34} C160 ${776 + i * 34} 300 ${936 + i * 34} 480 ${866 + i * 34} C560 ${832 + i * 34} 620 ${850 + i * 34} 730 ${880 + i * 34}`)]],
    ['notes', '#f3a712', 9, [...put(note, 300, 940, 1.1, 8), ...put(note, 690, 900, 1.1, -6), ...put(['M0 0 C-14 -12 -44 -4 -44 14 C-42 32 -8 28 0 6 L0 -110 L84 -128 L84 -14', 'M84 -14 C70 -26 40 -18 40 0 C42 18 76 14 84 -8', 'M0 -84 L84 -102'], 460, 936, 1, 4)]],
    sign(6, '#fbe3b5', 70, 985, 1),
  ])
}

writeFileSync(
  'src/data/everydayLines.ts',
  `// Made by tools/ready-art/everyday.mjs: change the drawing there and run it again.\nimport type { ReadyDoodle } from './readyPages'\n\nexport const EVERYDAY_LINES = {\n${Object.entries(lines)
    .map(([id, list]) => `  '${id}': [\n${list.map((d) => `    ${JSON.stringify(d).replace(/"(\w+)":/g, '$1: ').replace(/"/g, "'").replace(/,(?=\w+: )/g, ', ')},`).join('\n')}\n  ],`)
    .join('\n')}\n} satisfies Record<string, ReadyDoodle[]>\n`
)
