// The eight example pages that move under Text to Handwriting (madePictures.ts): words, photos and freehand drawings.
// Run: node tools/ready-art/letters.mjs <folder with the cut photos as <name>.jpg> <folder for the pages>
// It writes one saved letter per page. Put it in the editor's own storage (IndexedDB `tackii` > `drafts` > `letter`, as
// { v: 1, data }), open /text-to-handwriting/, let it finish writing and download the PNG (public/art/letters/<id>.webp, 760 px high).
// Photos: pexels.com/photo/ 7966867 (poem), 17744632 (cake), 36881511 (leaf), 17888759 (sea), 15093258 (flowers), 12486414 (card)
import { readFileSync, writeFileSync } from 'node:fs'

const [photos, out] = process.argv.slice(2)
const rad = (deg) => (deg * Math.PI) / 180
const times = (count, fn) => Array.from({ length: count }, (_, i) => fn(i))
const NUM = /(-?[\d.]+)[ ,]+(-?[\d.]+)/g

/* ---------- lines: M, L and C with absolute places only ---------- */
const put = (paths, x, y, k = 1, deg = 0, flip = 1) => {
  const [c, s] = [Math.cos(rad(deg)) * k, Math.sin(rad(deg)) * k]
  return paths.map((d) => d.replace(NUM, (_, a, b) => `${(x + a * flip * c - b * s).toFixed(2)} ${(y + a * flip * s + b * c).toFixed(2)}`))
}
/** A path as the points a pen would leave, about 3 px apart. */
const points = (d) => {
  const res = []
  for (const [, cmd, rest] of d.matchAll(/([MLC])([^MLC]*)/g)) {
    const p = [...rest.matchAll(NUM)].map((m) => [+m[1], +m[2]])
    if (cmd === 'M') res.push(p[0])
    else if (cmd === 'L') for (const q of p) { const a = res.at(-1), m = Math.max(1, Math.round(Math.hypot(q[0] - a[0], q[1] - a[1]) / 6)); for (let i = 1; i <= m; i++) res.push([a[0] + ((q[0] - a[0]) * i) / m, a[1] + ((q[1] - a[1]) * i) / m]) }
    else for (let i = 0; i + 2 < p.length; i += 3) {
      const [a, b, c, e] = [res.at(-1), p[i], p[i + 1], p[i + 2]]
      const m = Math.max(4, Math.round((Math.hypot(b[0] - a[0], b[1] - a[1]) + Math.hypot(c[0] - b[0], c[1] - b[1]) + Math.hypot(e[0] - c[0], e[1] - c[1])) / 3))
      for (let j = 1; j <= m; j++) { const t = j / m, u = 1 - t; res.push([0, 1].map((k) => u * u * u * a[k] + 3 * u * u * t * b[k] + 3 * u * t * t * c[k] + t * t * t * e[k])) }
    }
  }
  return res
}
const poly = (pts) => 'M' + pts.map((p) => `${p[0].toFixed(2)} ${p[1].toFixed(2)}`).join(' L')
const ring = (x, y, rx, ry = rx, deg = 0) => {
  const [a, b] = [rx * 0.552, ry * 0.552]
  return put([`M${rx} 0 C${rx} ${b} ${a} ${ry} 0 ${ry} C${-a} ${ry} ${-rx} ${b} ${-rx} 0 C${-rx} ${-b} ${-a} ${-ry} 0 ${-ry} C${a} ${-ry} ${rx} ${-b} ${rx} 0`], x, y, 1, deg)
}
/** Colors a closed shape in, the way a hand does it: back and forth without lifting the pen. */
const color = (paths, gap = 5, deg = -38, inset = 2) => {
  const shapes = paths.map((d) => points(put([d], 0, 0, 1, -deg)[0]))
  const ys = shapes.flat().map((p) => p[1])
  const strokes = []
  let open = null
  for (let y = Math.min(...ys) + gap / 2, side = 0; y < Math.max(...ys); y += gap, side ^= 1) {
    const xs = shapes.flatMap((s) => s.flatMap((p, i) => { const q = s[(i + 1) % s.length]; return p[1] > y !== q[1] > y ? [p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1])] : [] })).sort((a, b) => a - b)
    if (xs.length !== 2) open = null
    for (let i = 0; i + 1 < xs.length; i += 2) {
      const [a, b] = [xs[i] + inset, xs[i + 1] - inset]
      if (b - a < 2) { open = null; continue }
      const row = side ? [[b, y], [a, y]] : [[a, y], [b, y]]
      if (xs.length === 2 && open && Math.abs(open.at(-1)[0] - row[0][0]) < gap * 5) open.push(...row)
      else { const s = [...row]; strokes.push(s); open = xs.length === 2 ? s : null }
    }
  }
  return strokes.map((s) => put([poly(s)], 0, 0, 1, deg)[0])
}

/* ---------- things ---------- */
const star = (x, y, r, deg = 0) => put([poly([...times(10, (i) => { const a = rad(-90 + i * 36), q = i % 2 ? 0.45 : 1; return [Math.cos(a) * q * 10, Math.sin(a) * q * 10] }), [0, -10]])], x, y, r / 10, deg)
const sparkle = (x, y, r) => put(['M0 -10 C1 -3 3 -1 10 0 C3 1 1 3 0 10 C-1 3 -3 1 -10 0 C-3 -1 -1 -3 0 -10'], x, y, r / 10)
const heart = (x, y, r, deg = 0) => put(['M0 10 C-7 4 -12 0 -12 -5 C-12 -10 -8 -12 -5 -12 C-2 -12 0 -10 0 -7 C0 -10 2 -12 5 -12 C8 -12 12 -10 12 -5 C12 0 7 4 0 10'], x, y, r / 12, deg)
const leaf = (x, y, L, deg, W = 0.34) => put([`M0 0 C${L * 0.25} ${-L * W} ${L * 0.75} ${-L * W} ${L} 0 C${L * 0.75} ${L * W} ${L * 0.25} ${L * W} 0 0`], x, y, 1, deg)
const vein = (x, y, L, deg) => put([`M0 0 L${L * 0.78} 0`], x, y, 1, deg)
const petals = (x, y, r, count = 8, deg = 0) => times(count, (i) => put([`M${r * 0.22} 0 C${r * 0.4} ${-r * 0.34} ${r} ${-r * 0.3} ${r} 0 C${r} ${r * 0.3} ${r * 0.4} ${r * 0.34} ${r * 0.22} 0`], x, y, 1, deg + (i * 360) / count)[0])
const tulip = ['M-26 -22 C-30 10 -18 30 0 30 C18 30 30 10 26 -22 C18 -16 12 -12 9 -8 C6 -18 3 -26 0 -32 C-3 -26 -6 -18 -9 -8 C-12 -12 -18 -16 -26 -22']
const drop = ['M0 -30 C10 -12 20 0 20 12 C20 24 11 32 0 32 C-11 32 -20 24 -20 12 C-20 0 -10 -12 0 -30']
const arrow = (d, size = 13) => { const p = points(d), [x, y] = p.at(-1), [a, b] = p.at(-6), t = (Math.atan2(y - b, x - a) * 180) / Math.PI; return [d, ...put([`M${-size} ${-size * 0.62} L0 0 L${-size} ${size * 0.62}`], x, y, 1, t)] }
const tape = (x, y, deg, w = 92) => put([`M${-w / 2} -14 L${w / 2} -14 L${w / 2} 14 L${-w / 2} 14 L${-w / 2} -14`], x, y, 1, deg)
const bow = ['M0 0 C-12 -26 -46 -30 -44 -6 C-42 14 -14 10 0 0', 'M0 0 C12 -26 46 -30 44 -6 C42 14 14 10 0 0']

/* ---------- pages ---------- */
const block = (pen, ink, width, paths) => ({ kind: 'freehand', penType: pen, inkColor: ink, strokeWidth: width, strokes: paths.map((d) => points(d).flatMap(([x, y]) => [+x.toFixed(1), +y.toFixed(1)])) })
/** Colored in with crayon, gap 5 and a wide tip, so the paper still shows through a little. */
const fill = (ink, paths, deg, gap = 5) => block('crayon', ink, 4.2, color(paths, gap, deg))
const size = (name) => { const b = readFileSync(`${photos}/${name}.jpg`); for (let i = 2; i < b.length; ) { const m = b[i + 1], l = b.readUInt16BE(i + 2); if (m >= 0xc0 && m <= 0xc3) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)]; i += 2 + l } }
const url = (name) => `data:image/jpeg;base64,${readFileSync(`${photos}/${name}.jpg`).toString('base64')}`
const photo = (name, x, y, width, rotation = 0) => { const [w, h] = size(name); return { kind: 'image', x, y, width, height: Math.round((width * h) / w), naturalWidth: w, naturalHeight: h, name, dataUrl: url(name), opacity: 1, rotation } }

function page(id, { paper, own, hand, ink, pen = 'gel', seal = false, stamp = false, temperature = 0.12, nib = 2.4 }, items) {
  const [pw, ph] = own ? size(own) : []
  const blocks = items.flat().map((b, i) => {
    if (!Array.isArray(b.write)) return { id: `${id}-${i}`, ...b }
    const [text, x, y, width, scale, more = {}] = b.write
    return { id: `${id}-${i}`, kind: 'handwriting', role: 'paragraph', floating: true, x, y, width, text, scale, writer: hand, temperature, inkColor: ink, strokeWidth: nib, penType: pen, seed: 11 + i, items: [], status: 'idle', ...more }
  })
  const state = { text: '', blocks, minPages: 1, letterOffset: { x: 0, y: 0 }, hand: { writer: hand, scale: 62, temperature }, penType: pen, inkColor: ink, strokeWidth: nib, templateId: paper, customPaper: own ? { name: own, dataUrl: url(own), width: pw, height: ph } : null, showWaxSeal: seal, showStamp: stamp }
  writeFileSync(`${out}/${id}.json`, JSON.stringify({ state, title: id }))
}
const write = (...a) => ({ write: a })

/* 1. Poem on a real sheet that lies on a newspaper */
{
  const NAVY = '#22358C', GOLD = '#E9B44C'
  const moon = put(['M30 -95 C-30 -114 -100 -66 -100 0 C-100 66 -30 114 30 95 C-20 75 -45 40 -45 0 C-45 -40 -20 -75 30 -95'], 618, 190, 0.82, -14)
  const stars = [star(500, 118, 15, 8), star(690, 118, 11, -10), star(662, 214, 17, 14), star(476, 214, 10, 0)].flat()
  const cat = (d) => put(d, 566, 900, 1.05)
  const body = cat(['M-46 -20 C-14 -80 104 -82 122 8 C130 44 112 62 82 62 L-66 62 C-100 58 -112 34 -108 8 L-112 -34 L-84 -18 C-76 -22 -66 -22 -58 -19 L-36 -38 L-32 -6'])
  page('poem', { paper: 'cream-cotton', own: 'poem', hand: 'sam', ink: NAVY }, [
    fill(GOLD, moon), fill(GOLD, stars, -30, 4.5), fill('#F0C9A0', body, -30),
    fill('#8FB3DC', cat(['M-150 60 C-160 76 -150 92 -120 94 C-20 100 90 100 134 92 C160 86 156 66 142 60 L-150 60']), 8),
    block('gel', NAVY, 2.4, [...moon, ...stars, ...put(['M-84 -10 C-80 -3 -70 -3 -66 -10', 'M-80 24 C-74 34 -64 33 -58 24'], 618, 190, 0.82, -14)]),
    block('gel', NAVY, 2.6, cat([
      'M-46 -20 C-14 -80 104 -82 122 8 C130 44 112 60 82 60', 'M-104 -4 L-112 -36 L-86 -20', 'M-58 -20 L-36 -40 L-33 -8',
      'M-86 -20 C-76 -24 -66 -23 -58 -20', 'M-104 -4 C-116 30 -100 58 -68 58 C-38 58 -20 28 -33 -8',
      'M-94 14 C-90 21 -82 21 -78 14', 'M-60 14 C-56 21 -48 21 -44 14', 'M-73 26 L-65 26 L-69 31 L-73 26', 'M-69 31 C-70 38 -78 38 -80 34', 'M-69 31 C-68 38 -60 38 -58 34',
      'M-104 28 L-126 24', 'M-103 35 L-124 38', 'M-34 28 L-14 24', 'M-35 35 L-16 39',
      'M82 60 C40 62 0 62 -34 60 C-50 58 -48 44 -32 45 C10 47 60 48 92 34', 'M22 -62 C24 -52 23 -46 20 -38', 'M46 -62 C49 -52 48 -44 45 -36', 'M70 -56 C74 -46 74 -40 71 -31',
      'M-150 60 C-160 76 -150 92 -120 94 C-20 100 90 100 134 92 C160 86 156 66 142 60', 'M-150 60 L-96 60', 'M112 60 L142 60',
    ])),
    block('gel', NAVY, 2.2, [...put(['M0 0 L16 0 L0 20 L17 20'], 508, 846, 0.8, -6), ...put(['M0 0 L16 0 L0 20 L17 20'], 524, 812, 1.1, 4), ...put(['M0 0 L16 0 L0 20 L17 20'], 548, 768, 1.45, 8)]),
    write('Half Past Nine', 112, 104, 420, 150),
    write('The moon came by at half past nine\nand tapped upon this window of mine.\nShe left a little silver light\nto keep me company all night.', 112, 282, 620, 92),
    write('The garden wore a silver glow,\nthe cat slept on, the stars hung low,\nand when I woke, the sky was new.\nShe left one star. I kept it for you.', 112, 514, 620, 92),
  ])
}

/* 2. Letter to an old pal */
{
  const INK = '#1B2B65', ROSE = '#D6457A', GREEN = '#4E8F5B'
  const stems = ['M0 0 C6 -60 -4 -120 6 -176', 'M0 0 C24 -40 44 -84 52 -128', 'M0 0 C-20 -44 -42 -76 -54 -116']
  const at = (d) => put(d, 128, 984, 0.92)
  const blooms = [...at(put(tulip, 8, -200, 0.95, 4)), ...at(put(tulip, 56, -150, 0.8, 18)), ...at(put(tulip, -60, -136, 0.8, -20))]
  const leaves = [...at(leaf(4, -40, 78, -48)), ...at(leaf(-2, -34, 72, 226))]
  const env = (d) => put(d, 560, 98, 1.05, 7)
  page('letter', { paper: 'cream-cotton', hand: '1xbo4', ink: INK, pen: 'fountain', seal: true }, [
    fill('#F3A6BE', blooms, -40), fill('#A9D3A5', leaves, -30), fill('#E2506F', env(heart(70, 54, 17)), -38, 4),
    fill('#F5DFB8', env(['M0 0 L70 54 L140 0 L0 0']), 12),
    block('gel', GREEN, 2.6, [...at(stems), ...leaves, ...at([...vein(4, -40, 78, -48), ...vein(-2, -34, 72, 226)])]),
    block('gel', ROSE, 2.6, blooms),
    block('gel', INK, 2.6, env(['M0 0 L140 0 L140 92 L0 92 L0 0', 'M0 0 L56 43', 'M140 0 L84 43', 'M0 92 L50 48', 'M140 92 L90 48', ...heart(70, 54, 17)])),
    write('Dear old pal,', 72, 78, 460, 130, { seed: 3 }),
    write('I found our photo from the lake today and laughed out loud in the kitchen. You had one shoe on and a fish in your hat.', 72, 206, 670, 94),
    write('The apple tree is taller than the roof now. The first apple of the year is always for you, and then it goes in a cake.', 72, 424, 670, 94, { seed: 8 }),
    write('Come and visit. The kettle is on, and I kept your good chair.', 72, 642, 670, 94),
    write('With love\nfrom next door', 320, 800, 400, 112),
  ])
}

/* 3. Recipe */
{
  const INK = '#2B2B30', Y = '#F6CF3F', DK = '#7A4B2A'
  const lemon = put(['M-60 0 C-52 -34 -24 -44 0 -44 C26 -44 50 -32 58 -10 C66 -8 76 -4 76 3 C74 10 66 11 58 12 C48 34 24 44 0 44 C-26 44 -52 32 -60 0'], 90, 0)
  const L = (d) => put(d, 520, 118, 0.9, -10)
  const slice = [...ring(0, 0, 40), ...ring(0, 0, 33)]
  const bowl = (d) => put(d, 646, 880, 1.12)
  const whisk = (d) => put(d, 716, 826, 1.0, 32)
  page('recipe', { paper: 'clean-white', hand: 'zxy14', ink: INK }, [
    photo('cake', 420, 214, 312, 3),
    fill('#F3DE8C', [...tape(478, 214, -20)], 80), fill('#F3DE8C', [...tape(690, 226, 26)], 80),
    fill(Y, L(lemon), -30), fill('#FBE58A', L([ring(0, 0, 33)[0]]), 40), fill('#8CC084', L(leaf(150, -34, 46, -34)), -20),
    fill('#9CC7E8', bowl(['M-80 4 C-76 52 -46 74 0 74 C46 74 76 52 80 4 C44 20 -44 20 -80 4']), -30), fill('#F8E7A6', bowl(ring(0, 0, 76, 12)), 4),
    block('gel', INK, 2.4, [...L([...lemon, ...slice, ...times(8, (i) => put(['M5 0 L31 0'], 0, 0, 1, i * 45)[0]), ...leaf(150, -34, 46, -34), ...vein(150, -34, 46, -34)]),
      ...bowl([...ring(0, 0, 80, 14), 'M-80 0 C-78 50 -46 74 0 74 C46 74 78 50 80 0', 'M-28 73 L-32 86 L32 86 L28 73', 'M-52 2 C-34 -6 -16 10 4 2 C20 -4 36 6 50 0']),
      ...whisk(['M-7 -40 L-7 -112 C-7 -122 7 -122 7 -112 L7 -40 L-7 -40', 'M-6 -40 C-28 -20 -30 18 -18 38', 'M6 -40 C28 -20 30 18 18 38', 'M-2 -40 C-10 -14 -10 20 -6 40', 'M2 -40 C10 -14 10 20 6 40'])]),
    block('crayon', '#E0A800', 3, ['M64 186 C150 178 260 192 366 182']),
    write('Lemon Cakes', 60, 62, 420, 190),
    write('You need', 64, 206, 300, 104, { inkColor: '#C0392B' }),
    write('2 lemons\n3 eggs\n150 g butter\n200 g sugar\n200 g flour\n2 spoons of yogurt', 98, 276, 320, 88),
    block('gel', INK, 2.2, times(6, (i) => ring(77, 300 + i * 48.4, 6.5)[0])),
    write('How to make them', 64, 578, 420, 104, { inkColor: '#C0392B' }),
    write('1. Beat the butter and sugar until pale.\n2. Add the eggs, one at a time.\n3. Fold in the flour, yogurt and lemon zest.\n4. Fill twelve small tins.\n5. Bake for 20 minutes.', 64, 646, 560, 88),
    write('Best eaten warm, standing up.', 64, 910, 460, 92, { inkColor: DK }),
  ])
}

/* 4. Class notes on lined paper */
{
  const INK = '#1B2B65', RED = '#C0392B'
  const sun = (d) => put(d, 186, 402, 0.95)
  const rule = (n) => 78 + n * 34
  const on = (n, s) => rule(n) - 0.36 * s
  /** One text box per line, so big writing still sits on every rule. */
  const lines = (n, x, s, inkColor, ...rows) => rows.map((t, i) => write(t, x, on(n + i, s), 660, s, { inkColor }))
  page('notes', { paper: 'lined-notebook', hand: '5ta4r', ink: INK }, [
    photo('leaf', 318, 348, 210),
    fill('#F3DE8C', [...tape(330, 352, -38, 74)], 80), fill('#F3DE8C', [...tape(518, 352, 38, 74)], 80),
    fill('#F7C948', sun(ring(0, 0, 36))), fill('#7DB7E8', put(drop, 214, 640, 1.05)),
    block('gel', '#C77F00', 2.6, sun([...ring(0, 0, 36), ...times(12, (i) => put([i % 2 ? 'M46 0 L62 0' : 'M46 0 L70 0'], 0, 0, 1, i * 30)[0]), 'M-14 -8 L-14 -2', 'M12 -8 L12 -2', 'M-14 10 C-6 20 6 20 13 10'])),
    block('gel', '#2B5FD9', 2.6, [...put(drop, 214, 640, 1.05), ...put(['M-9 12 C-9 18 -5 22 0 23'], 214, 640, 1.05)]),
    block('gel', RED, 2.6, [...arrow('M262 420 C290 420 312 430 344 444'), ...arrow('M246 640 C300 652 380 640 402 588'), ...arrow('M500 420 C530 400 552 398 584 402'), ...arrow('M606 560 C570 556 540 540 500 520')]),
    block('crayon', '#FFD84D', 9, ['M106 124 L560 121']),
    write('How a leaf makes food', 106, on(1, 132), 640, 132),
    ...lines(3, 106, 86, INK, 'Plants make their own food from', 'light, water and air.'),
    ...lines(12, 134, 84, RED, 'sunlight'), ...lines(18, 108, 84, RED, 'water from', 'the roots'),
    ...lines(9, 596, 84, RED, 'oxygen', 'goes out'), ...lines(15, 578, 76, RED, 'air comes in', '(carbon dioxide)'),
    ...lines(21, 106, 104, INK, 'Remember'),
    ...lines(23, 106, 84, INK, '1. The green part is called chlorophyll.', '2. Sugar is the food. The leaf keeps it.', '3. No light means no food.'),
  ])
}

/* 5. Postcard */
{
  const INK = '#1B2B65', B = '#2B5FD9'
  const boat = (d) => put(d, 424, 494, 0.92)
  page('postcard', { paper: 'postcard-airmail', hand: 'gvrbu', ink: INK, stamp: true }, [
    photo('sea', 48, 48, 456, -1.5),
    fill('#E2574C', boat(['M-70 20 C-60 52 -40 58 0 58 C40 58 62 50 74 20 L-70 20'])), fill('#F7D679', boat(['M6 -92 C50 -60 62 -20 60 8 L6 8 L6 -92']), 60),
    block('gel', INK, 2.5, [...boat(['M-70 20 C-60 52 -40 58 0 58 C40 58 62 50 74 20 L-70 20', 'M0 20 L0 -100', 'M6 -92 C50 -60 62 -20 60 8 L6 8 L6 -92', 'M-6 -80 C-30 -50 -48 -20 -52 8 L-6 8 L-6 -80', 'M0 -100 L-20 -92 L0 -85']),
      ...put(['M-26 0 C-20 -14 -8 -14 0 0 C8 -14 20 -14 26 0'], 300, 432, 0.9, -6), ...put(['M-26 0 C-20 -14 -8 -14 0 0 C8 -14 20 -14 26 0'], 344, 404, 0.62, 8)]),
    block('crayon', B, 3, [poly(times(120, (i) => [60 + i * 3.75, 560 + Math.sin(i / 3.1) * 6])), poly(times(96, (i) => [100 + i * 3.75, 580 + Math.sin(i / 3.1 + 1.4) * 6]))]),
    write('Hello', 62, 388, 280, 124, { seed: 5 }),
    write('The waves are loud,', 575, 275 - 0.36 * 100, 350, 100), write('the chips are hot,', 575, 345 - 0.36 * 100, 350, 100), write('and I found you', 575, 415 - 0.36 * 100, 350, 100), write('a very good shell.', 575, 485 - 0.36 * 100, 350, 100),
    ...(() => {
      const shell = (d) => put(d, 800, 556, 0.62)
      const edge = 'M-14 44 C-50 24 -62 -10 -50 -34 C-42 -46 -32 -46 -26 -40 C-18 -54 -6 -54 0 -46 C6 -54 18 -54 26 -40 C32 -46 42 -46 50 -34 C62 -10 50 24 14 44 L18 56 L-18 56 L-14 44'
      return [fill('#F7B7A3', shell([edge]), -30), block('gel', INK, 2.4, shell([edge, 'M0 42 L0 -44', 'M-6 42 C-18 10 -26 -14 -26 -38', 'M6 42 C18 10 26 -14 26 -38', 'M-10 42 C-34 18 -46 -4 -49 -30', 'M10 42 C34 18 46 -4 49 -30']))]
    })(),
    write('from the sea!', 62, 454, 280, 108, { seed: 5 }),
  ])
}

/* 6. Birthday card in crayon */
{
  const INK = '#6B3FA0', DK = '#7A4B2A'
  const c = (d) => put(d, 400, 640, 1.3)
  const balloon = ['M0 -50 C32 -50 42 -22 36 2 C30 26 12 40 0 48 C-12 40 -30 26 -36 2 C-42 -22 -32 -50 0 -50']
  const string = ['M-6 56 L0 48 L6 56 L-6 56', 'M0 56 C-14 90 14 120 0 170']
  const bal = [[112, 470, '#E2574C', -8], [196, 398, '#F2B632', 4], [690, 470, '#3D8FD1', 8], [606, 398, '#5BAF62', -4]]
  const drip = 'M-104 -10 C-104 12 -86 12 -84 -2 C-80 26 -60 26 -56 2 C-50 14 -34 14 -30 0 C-26 34 -4 34 0 2 C6 16 22 16 28 0 C34 28 54 28 58 2 C64 14 80 12 84 -2 C88 14 104 10 104 -10'
  const flags = times(9, (i) => { const t = (i + 0.5) / 9, x = 60 + t * 680, y = 60 + Math.sin(t * Math.PI) * 62; return poly([[x - 24, y - 4], [x + 24, y - 4], [x, y + 44], [x - 24, y - 4]]) })
  const hues = ['#E2574C', '#F2B632', '#3D8FD1', '#5BAF62', '#D6457A']
  const gift = (d) => put(d, 634, 838, 1)
  page('birthday', { paper: 'clean-white', hand: 'y1i73', ink: INK, pen: 'crayon' }, [
    ...hues.map((h, k) => fill(h, flags.filter((_, i) => i % 5 === k), 70)), ...bal.map(([x, y, h, d]) => fill(h, put(balloon, x, y, 1.15, d))),
    fill('#F6A9C0', c([`${drip} L104 -26 L-104 -26 L-104 -10`]), -30), fill('#F7DDA6', c([`${drip} L104 74 L-104 74 L-104 -10`]), 40),
    fill('#BFE0F2', c(['M-66 -86 L66 -86 L66 -28 L-66 -28 L-66 -86']), -30),
    fill('#F28B3C', c([-40, -13, 13, 40].flatMap((x) => put(['M0 -16 C8 -6 8 6 0 8 C-8 6 -8 -6 0 -16'], x, -136))), 60, 3.5),
    fill('#7DBE86', gift(['M-70 -20 L70 -20 L70 4 L62 4 L62 66 L-62 66 L-62 4 L-70 4 L-70 -20']), -40), fill('#E2574C', gift(bow.flatMap((d) => put([d], 0, -20, 1.05))), 30),
    block('crayon', DK, 3, [...bal.flatMap(([x, y, , d]) => put([...balloon, ...string], x, y, 1.15, d)), 'M56 52 C240 152 560 152 744 52', ...flags,
      ...c([drip, 'M-104 -26 L104 -26', 'M-104 -26 L-104 74 L104 74 L104 -26', 'M-66 -86 L66 -86', 'M-66 -86 L-66 -26', 'M66 -86 L66 -26', 'M-128 76 L128 76 C120 90 -120 90 -128 76',
        ...[-40, -13, 13, 40].flatMap((x) => [`M${x - 5} -88 L${x - 5} -120 L${x + 5} -120 L${x + 5} -88`, `M${x} -120 L${x} -127`]), 'M-66 -58 C-50 -46 -34 -70 -16 -58 C0 -46 16 -70 34 -58 C46 -48 56 -62 66 -58']),
      ...gift(['M-62 -16 L62 -16 L62 66 L-62 66 L-62 -16', 'M-70 -20 L70 -20 L70 4 L-70 4 L-70 -20', 'M-9 -20 L-9 66', 'M9 -20 L9 66', ...bow.flatMap((d) => put([d], 0, -20, 1.05))])]),
    block('crayon', '#D6457A', 3, [...sparkle(330, 408, 14), ...sparkle(470, 392, 12), ...heart(92, 790, 20, -14), ...heart(148, 818, 14, 10)]),
    write('Happy Birthday!', 126, 176, 660, 268, { inkColor: '#D6457A' }),
    write('Today you may have cake\nfor breakfast, lunch and dinner.', 96, 856, 660, 128),
  ])
}

/* 7. Nature journal in pencil */
{
  const INK = '#4A3423'
  const m = (d, x, y, k) => put(d, x, y, k)
  const cap = 'M-60 0 C-60 -50 -30 -76 0 -76 C30 -76 60 -50 60 0 C40 12 -40 12 -60 0'
  const stem = 'M-19 7 C-15 40 -20 58 -26 78 C-10 88 12 88 26 78 C19 58 15 40 19 7'
  const wings = ['M3 -10 C20 -62 72 -72 78 -42 C82 -14 40 6 4 4', 'M4 6 C42 8 62 28 52 50 C38 68 12 42 3 18']
  const both = [...wings, ...put(wings, 0, 0, 1, 0, -1)]
  const fly = (d) => put(d, 588, 520, 1.08, 14)
  const spiral = poly(times(130, (i) => { const a = i / 7.4, r = 52 - i * 0.375; return [Math.cos(a) * r, 2 - Math.sin(a) * r] }))
  const snail = (d) => put(d, 580, 882, 0.95)
  const foot = 'M-86 52 C-62 40 -50 40 -40 36 L42 36 C64 34 70 6 80 -16 C90 -30 108 -20 104 -2 C100 26 92 50 66 54 L-86 52'
  page('journal', { paper: 'vintage-parchment', hand: '6m45t', ink: INK, pen: 'pencil', nib: 3.4 }, [
    photo('flowers', 74, 212, 310, -3),
    fill('#D9C08A', [...tape(120, 214, -40, 80)], 60), fill('#D9C08A', [...tape(352, 206, 34, 80)], 60),
    fill('#D0674F', [...m([cap], 170, 884, 0.95), ...m([cap], 262, 916, 0.56)], -30), fill('#E3A34F', fly(both), -30), fill('#C99B6B', snail(ring(0, 4, 46)), 20), fill('#E2CFA6', snail([foot]), 6),
    block('pencil', INK, 3.8, [
      ...m([cap, stem, ...ring(-24, -36, 9), ...ring(10, -52, 10, 8), ...ring(32, -22, 8), ...ring(-2, -18, 6), 'M-19 20 C-6 26 8 26 18 20'], 170, 884, 0.95), ...m([cap, stem, ...ring(-20, -34, 9), ...ring(18, -40, 9)], 262, 916, 0.56),
      ...times(9, (i) => `M${108 + i * 23} ${964 + (i % 2) * 3} L${104 + i * 23} ${944 - (i % 3) * 6}`), 'M96 966 C160 960 240 970 312 964',
      ...fly([...both, 'M0 -20 C6 -10 6 26 0 40 C-6 26 -6 -10 0 -20', 'M0 -20 C6 -40 16 -52 26 -56', 'M0 -20 C-6 -40 -16 -52 -26 -56', ...ring(50, -38, 11), ...ring(-50, -38, 11), ...ring(32, 32, 8), ...ring(-32, 32, 8)]),
      ...snail([foot, spiral, 'M86 -22 L80 -48', 'M98 -20 L104 -46', ...ring(79, -52, 4), ...ring(105, -50, 4), 'M-118 60 C-40 54 60 64 136 58']),
    ]),
    write('A Walk in the Woods', 74, 66, 660, 172),
    write('Rain in the night, sun by nine. The path was soft and smelled of pine.', 424, 176, 312, 102),
    write('orange butterfly,\nsat still for a whole minute', 446, 592, 300, 94),
    write('Pressed: daisies, ferns and one mystery leaf.', 78, 664, 350, 94),
    write('two red caps\nunder the oak', 318, 836, 190, 88),
    write('slow neighbour', 494, 934, 230, 88),
  ])
}

/* 8. Thank-you card on a table: everything on the card turns with it */
{
  const INK = '#7A4B2A', GREEN = '#4E8F5B', T = 6.8
  const [cx, cy] = [473, 392] // the middle of the card
  const on = (d) => put(d, cx, cy, 1, T)
  /** A text box whose middle is at u,v on the card. */
  const say = (text, u, v, width, scale, lines) => { const h = (0.36 + (lines - 1 + 0.55) * 0.55) * scale, [a, b] = [Math.cos(rad(T)), Math.sin(rad(T))]; return write(text, cx + u * a - v * b - width / 2, cy + u * b + v * a - h / 2, width, scale, { rotation: T }) }
  const f = [[-222, -88, 40, '#E98BA5'], [-278, -34, 36, '#F2B632'], [-164, -32, 36, '#8AA8E0'], [-222, -14, 32, '#EE8A5C']]
  const lv = [[-264, -84, 44, 218], [-180, -88, 44, -38], [-304, 0, 40, 170], [-140, 0, 40, 10]]
  const wrap = 'M-282 0 C-250 22 -194 22 -160 0 L-206 128 C-214 134 -230 134 -238 128 L-282 0'
  page('thanks', { paper: 'postcard-airmail', own: 'card', hand: 's864n', ink: INK, pen: 'fountain' }, [
    fill('#A9D3A5', on(lv.flatMap(([x, y, l, d]) => leaf(x, y, l, d)))), ...f.map(([x, y, r, h]) => fill(h, on(petals(x, y, r)), -30, 4)), fill('#F3E3C3', on([wrap]), 70), fill('#E2574C', on(put(bow, -221, 62, 0.75)), 20, 4),
    block('gel', INK, 2.2, on([...lv.flatMap(([x, y, l, d]) => [...leaf(x, y, l, d), ...vein(x, y, l, d)]), ...f.flatMap(([x, y, r]) => [...petals(x, y, r), ...ring(x, y, r * 0.2)]), wrap, ...put([...bow, 'M-2 4 L-16 34', 'M2 4 L14 36'], -221, 62, 0.75)])),
    say('Thank you', 128, -72, 500, 172, 1),
    say('for the flowers, the soup\nand the long talk.', 220, 46, 630, 92, 2),
  ])
}
