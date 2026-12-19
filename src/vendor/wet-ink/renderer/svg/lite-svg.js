/* Light ink's picture of a mark: one SVG at the frame's device-pixel size. Plain JavaScript, no WebGL.

   What a pen, ink and paper would do is painted on, from the mark's centreline:
   - shading along the line: the centreline is cut into short runs, each painted (opaque, in order) in
     the colour its ink density gives. Density rises where the pen is slow or presses (pooling), where it
     starts and stops, and where the line crosses itself, and falls where it runs fast. On a light surface
     the ink is a dye, a filter over the surface in linear light (surface × transmittance^density), so a
     thin pass shifts hue as dye does; on a dark surface it covers, as a pigment pen's ink does.
   - texture that follows the stroke: a few broken channels along a pen line; fine streaks along a
     highlighter band, with a darker strip where the chisel rested.
   - the edge: the line's own shape, blurred by about a device pixel, plus fibre-scale noise, through an
     alpha ramp: it follows the paper and stays one or two device pixels wide, with no stepping. A faint
     halo outside it is the ink wicked into the paper; a rim inside it is dye carried to the edge.
   - inside the ink only: grain at one or two device pixels and density variation over a few, both along
     the colour's own density axis, sparse darker specks, an uneven soak and the paper's lit grain.
   Every colour comes from the mark's colour and surface; the picture is baked over the surface. */

/** CSS px in a millimetre: pens are sized in millimetres, as on paper (a CSS px is 1/96 inch) */
export const PX_PER_MM = 96 / 25.4;

/** A colour as 0-1 sRGB channels. */
/** @typedef {[number, number, number]} RGB */
/** A point of a stroke's centreline: where, how fast (CSS px/s), how hard (0-1), with arc length and normal. */
/** @typedef {{x: number, y: number, t: number, v: number, p: number, s: number, nx: number, ny: number}} Point */
/**
 * A mark as this renderer wants it, in CSS px and seconds.
 * @typedef {object} InkMark
 * @property {'stroke' | 'band' | 'progress'} kind
 * @property {string} colour the ink's colour, as CSS
 * @property {string} surface the paper's colour under it, as CSS
 * @property {{points: {x: number, y: number, t: number, v: number, p: number, w?: number}[], start: number, duration: number, width: number, min: number}[]} strokes
 * @property {number} duration the whole mark's time, s
 * @property {number} width CSS px
 * @property {number} height CSS px
 * @property {number} dpr device pixels per CSS px
 * @property {'light' | 'dark'} theme
 * @property {number} seed
 */

const NS = "http://www.w3.org/2000/svg";
/** fine noise, periods in device px and gains [light, dark] by kind */
const NOISE = {
  fine: 2.2, mid: 6, speckGate: 4,
  progress: [{ fine: .55, mid: .9 }, { fine: .1, mid: .35 }],
  pen: [{ fine: .45, mid: .3, speck: .12 }, { fine: 2.2, mid: .3, speck: 0 }],
  band: [{ fine: .3, mid: .12, speck: 0 }, { fine: .3, mid: .12, speck: .02 }],
};

export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const f2 = (x) => (Math.round(x * 100) / 100).toString();

/* ── colour ── */
let probe = null;
/** any CSS colour as 0-1 sRGB channels */
export function rgbOf(css) {
  const text = String(css).trim();
  const short = /^#([0-9a-f])([0-9a-f])([0-9a-f])$/i.exec(text);

  if (short) {
    return short.slice(1).map((digit) => parseInt(digit + digit, 16) / 255);
  }

  const long = /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(text);

  if (long) {
    return long.slice(1).map((pair) => parseInt(pair, 16) / 255);
  }

  const rgb = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(text);

  if (rgb) {
    return rgb.slice(1, 4).map((channel) => Number(channel) / 255);
  }

  // Named colours need a browser to read.
  if (typeof document === "undefined") {
    return [0, 0, 0];
  }

  probe ??= document.createElement("canvas").getContext("2d");

  if (!probe) {
    return [0, 0, 0];
  }

  probe.fillStyle = "#000";
  probe.fillStyle = text;

  const value = String(probe.fillStyle);

  if (value[0] === "#") {
    return [1, 3, 5].map((index) => parseInt(value.slice(index, index + 2), 16) / 255);
  }

  return (value.match(/[\d.]+/g) ?? ["0", "0", "0"]).slice(0, 3).map((channel) => Number(channel) / 255);
}

export const toLin = (c) => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4);
export const toSrgb = (c) => (c <= .0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - .055);

function hsl([r, g, b]) {
  const M = Math.max(r, g, b), m = Math.min(r, g, b), l = (M + m) / 2, d = M - m;

  if (!d) {
    return [0, 0, l];
  }

  const s = d / (1 - Math.abs(2 * l - 1));
  const h = M === r ? ((g - b) / d + 6) % 6 : M === g ? (b - r) / d + 2 : (r - g) / d + 4;

  return [h * 60, s, l];
}

function fromHsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * clamp(s), x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];

  return [r + m, g + m, b + m];
}

export const hex = (rgb) => "#" + rgb.map((c) => Math.round(clamp(c) * 255).toString(16).padStart(2, "0")).join("");

/** a dye's transmittance per channel: the role colour over the surface, in linear light, never quite nothing (dye scatters a little) */
export const transmittance = (S, C) => C.map((c, i) => clamp(toLin(c) / Math.max(toLin(S[i]), 1e-3), .03, 1));

/** The seen colour of ink at density d (1: the role's colour), over the surface. */
function inkColours(mark, covering, dull) {
  const S = rgbOf(mark.surface), C = rgbOf(mark.colour);

  if (mark.theme === "dark") {
    // covering pigment: the role colour laid over the surface, a touch more opaque and brighter where thick
    return (d) => hex(S.map((s, i) => {
      const c = clamp(C[i] * (1 + .1 * (d - 1))), o = covering < .7 ? clamp(.84 * d) : clamp(covering + (1 - covering) * d);

      return s + (c - s) * o;
    }));
  }

  const Sl = S.map(toLin), T = transmittance(S, C), satC = hsl(C)[1];

  return (d) => {
    const c = Sl.map((s, i) => toSrgb(s * T[i] ** Math.max(d, .05)));
    const [h, sa, l] = hsl(c);

    // thick ink (pools, crossings) goes deeper and duller, as overlapping dye does, not more saturated
    if (d >= 1) {
      return hex(fromHsl(h, sa * (1 - dull * clamp(d - 1)), l));
    }

    // a filter alone greys as it thins; thin dye keeps more of its chroma, and a blue one leans to teal
    const teal = h > 170 && h < 250 ? 12 * (1 - d) / (1 - .36) : 0;

    return hex(fromHsl(h - teal, sa + (satC - sa) * .3 * (1 - d) / (1 - .36), l));
  };
}

/* ── geometry ── */
export function prng(seed) {
  let a = seed >>> 0;

  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** smooth 1D value noise along arc length, -1..1 */
function noise1(rand, period) {
  const knots = Array.from({ length: 512 }, () => rand() * 2 - 1);

  return (s) => {
    const x = s / period, i = Math.floor(x), u = x - i, w = u * u * (3 - 2 * u);

    return knots[i & 511] * (1 - w) + knots[(i + 1) & 511] * w;
  };
}

/** the centreline filled in along a Catmull-Rom curve every `step` CSS px, with time, speed, pressure, arc length and normal */
export function fillIn(points, step) {
  if (points.length === 0) {
    return [];
  }

  const out = [{ ...points[0] }];

  for (let i = 1; i < points.length; i++) {
    const p0 = points[Math.max(0, i - 2)], p1 = points[i - 1], p2 = points[i], p3 = points[Math.min(points.length - 1, i + 1)];
    const n = Math.max(1, Math.ceil(Math.hypot(p2.x - p1.x, p2.y - p1.y) / step));

    for (let k = 1; k <= n; k++) {
      const u = k / n, u2 = u * u, u3 = u2 * u;
      const cr = (a, b, c, d) => .5 * (2 * b + (-a + c) * u + (2 * a - 5 * b + 4 * c - d) * u2 + (-a + 3 * b - 3 * c + d) * u3);
      // a measured width, when the caller has one, is carried through the curve too
      const w = p1.w !== undefined && p2.w !== undefined ? p1.w + (p2.w - p1.w) * u : undefined;

      out.push({ x: cr(p0.x, p1.x, p2.x, p3.x), y: cr(p0.y, p1.y, p2.y, p3.y), t: p1.t + (p2.t - p1.t) * u, v: p1.v + (p2.v - p1.v) * u, p: p1.p + (p2.p - p1.p) * u, ...(w !== undefined ? { w } : {}) });
    }
  }

  let s = 0;

  return out.map((q, i) => {
    if (i) {
      s += Math.hypot(q.x - out[i - 1].x, q.y - out[i - 1].y);
    }

    const a = out[Math.max(0, i - 1)], b = out[Math.min(out.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.y - a.y) || 1;

    return { ...q, s, nx: -(b.y - a.y) / l, ny: (b.x - a.x) / l };
  });
}

/**
 * Ink density along a stroke: slow and pressed is deep, fast is thin; ends pool; crossings add up.
 * @param {Point[]} q
 * @param {{width: number, min: number}} st
 */
export function densities(q, st, { gamma, ends, cross, base = 1, startPool = 1, most = 1.25, least = .36, uneven = 0, rand = Math.random }) {
  // speed relative to the stroke's own median: shading follows how the hand slows, whatever its pace
  const vs = q.map((p) => Math.max(p.v, 0)).sort((a, b) => a - b), med = Math.max(vs[vs.length >> 1], 1);
  const L = q[q.length - 1].s || 1, w = st.width;
  // does the pen stop at the end (the ink pools) or flick off (it thins)? its speed over the last few widths says
  const tail = q.filter((p) => L - p.s < w * 4 && L - p.s > w * .5), vEnd = tail.length ? tail.reduce((a, p) => a + Math.max(p.v, 0), 0) / tail.length : 0;
  const flick = startPool < 1 ? clamp(vEnd / med - .35) : 0;
  const d = q.map((p) => {
    const r = (Math.max(p.v, 0) + .08 * med) / med;
    const endPool = startPool * Math.exp(-p.s / (w * 1.2)) + (1 - flick) * Math.exp(-(L - p.s) / (w * 1.2));
    const lift = startPool < 1 ? 1 - flick * (1 - clamp((L - p.s) / (w * 4))) : 1;
    const slow = r ** -gamma;

    return base * (lift * slow + (1 - lift) * Math.min(slow, .75)) * (1 + .12 * (p.p - .6)) + ends * endPool;
  });
  // smooth over about a width, so the shading flows
  const k = Math.max(1, Math.round(w / .5));
  const sm = d.map((_, i) => {
    let a = 0, n = 0;

    for (let j = Math.max(0, i - k); j <= Math.min(d.length - 1, i + k); j++) {
      a += d[j];
      n++;
    }

    return a / n;
  });
  // the nib does not lay ink evenly: the deposit wanders along the line over a few widths
  const wander = uneven ? noise1(rand, w * 2.5) : null, wander2 = uneven ? noise1(rand, w * .9) : null;
  const out = sm.map((x, i) => clamp(x * (wander && wander2 ? 1 + uneven * (.7 * wander(q[i].s) + .3 * wander2(q[i].s)) : 1), least, most));

  if (cross) {
    // where the line truly crosses itself (not where a pass runs alongside), the two films add up
    const cell = Math.max(w, 1), grid = new Map(), key = (x, y) => `${Math.floor(x / cell)},${Math.floor(y / cell)}`;

    q.forEach((p, i) => {
      const kk = key(p.x, p.y);
      const g = grid.get(kk);

      if (g) {
        g.push(i);
      } else {
        grid.set(kk, [i]);
      }
    });

    q.forEach((p, i) => {
      const cx = Math.floor(p.x / cell), cy = Math.floor(p.y / cell);
      let over = 0;

      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          for (const j of grid.get(`${cx + dx},${cy + dy}`) ?? []) {
            if (Math.abs(q[j].s - p.s) < w * 3) {
              continue;
            }

            const r = Math.hypot(q[j].x - p.x, q[j].y - p.y) / (w * .65), sin = Math.abs(p.nx * q[j].ny - p.ny * q[j].nx);

            if (r < 1) {
              over = Math.max(over, (1 - r * r) * clamp(sin * 1.6));
            }
          }
        }
      }

      out[i] = Math.min(out[i] + cross * over, 2);
    });
  }

  return out;
}

/** runs of the centreline with one quantised value, sharing their end points: fewer SVG elements */
export function runs(n, value) {
  const out = [];
  let a = 0, va = value(0);

  for (let i = 1; i < n; i++) {
    const v = value(i);

    if (v !== va || i === n - 1) {
      out.push([a, i, va]);
      a = i;
      va = v;
    }
  }

  if (!out.length) {
    out.push([0, n - 1, va]);
  }

  return out;
}

const poly = (q, a, b, off = () => [0, 0]) => {
  let d = "";

  for (let i = a; i <= b; i++) {
    const [ox, oy] = off(i);

    d += (i === a ? "M" : "L") + f2(q[i].x + ox) + " " + f2(q[i].y + oy);
  }

  return d;
};

/* ── the SVG ── */
/**
 * A pen line's centreline as drawn: where, when the pen passed (s, in the stroke's own time), how wide, how
 * thick its ink is against the stroke's median, and how fast the pen went, CSS px/s (the film a fast pen leaves
 * is thin, and dries first).
 * @typedef {{x: number, y: number, t: number, w: number, rel: number, speed: number}} LitePoint
 */

/** The finished mark as an SVG document, width·dpr by height·dpr pixels, its user units CSS px. */
export const markSvg = (mark) => markPicture(mark).svg;

/**
 * The SVG, and each pen stroke's centreline with its ink (empty for a band), for the reveal's wet ink, and,
 * for a mark of more than one pen stroke, each stroke's own picture: the same ink, made in the same pass (the
 * same randomness and filters), so a reveal can uncover each stroke from its own picture and a later stroke
 * that starts on an earlier one doesn't show before the pen reaches it.
 */
export function markPicture(mark) {
  const lines = [];
  const own = [];
  const { width: W, height: H, dpr } = mark;
  const dev = 1 / dpr; // one device pixel, in CSS px
  const rand = prng(mark.seed ^ 0x9e3779b9);
  const dark = mark.theme === "dark", band = mark.kind === "band", progress = mark.kind === "progress";
  // a highlighter's pooled dye stays vivid (it fluoresces); a pen's thick ink dulls
  const colourAt = inkColours(mark, band ? .55 : .8, band ? 0 : .6);
  let cov = "", paint = "", marks = "", streaks = "", streakBlur = 0, channels = "", widest = 0;
  // One pen per mark, sized from the widest and narrowest line: its nib is the middle of the two. A fountain
  // pen's nib flexes with pressure across that range; a ball (rollerball, or the covering gel pen on dark) barely does.
  const widths = mark.strokes.map((s) => s.width), mins = mark.strokes.map((s) => s.min);
  const markWidest = widths.length ? Math.max(...widths) : 1, markNarrowest = mins.length ? Math.min(...mins) : markWidest;
  const nib = (markWidest + markNarrowest) / 2;
  const flex = clamp((markWidest - markNarrowest) / Math.max(markWidest + markNarrowest, 1e-3) / 1.1, 0, 1.35);

  for (const st of mark.strokes) {
    const from = { cov: cov.length, paint: paint.length, channels: channels.length, marks: marks.length };

    try {
      if (st.points?.length) {
        drawStroke(st);
      }
    } finally {
      own.push({ cov: cov.slice(from.cov), paint: paint.slice(from.paint), channels: channels.slice(from.channels), marks: marks.slice(from.marks) });
    }
  }

  function drawStroke(st) {
    widest = Math.max(widest, st.width);

    const q = fillIn(st.points, band ? .6 : .3);
    const n1 = noise1(rand, band ? 9 : 6), n2 = noise1(rand, 1.6);

    if (band) {
      // A highlighter as tall as the band, the same height whatever the pressure, drawn as narrow lanes side by
      // side along the line: each lane half a device pixel soft at most, their edges overlapping so the ink
      // between them is as deep as on them, each holding up to 15% less ink than the fullest (a worn felt's
      // streaks). Its ends are square to the line; where the tip rested before and after, the felt went on
      // seeping, so each end has a darker block.
      const d = densities(q, st, { gamma: .16, ends: .2, cross: 0, base: dark ? .9 : 1.3, most: 2.1 });
      const a0 = q[0], a1 = q[q.length - 1], al = Math.hypot(a1.x - a0.x, a1.y - a0.y) || 1;
      const tx = (a1.x - a0.x) / al, ty = (a1.y - a0.y) / al, nx = -ty, ny = tx;
      const halfBand = markWidest / 2;
      const at = (i, f) => [q[i].x + nx * halfBand * f, q[i].y + ny * halfBand * f];
      const bottom = [];

      for (let i = q.length - 1; i >= 0; i--) {
        bottom.push(at(i, -1).map(f2).join(" "));
      }

      cov += `<path d="${poly(q, 0, q.length - 1, () => [nx * halfBand, ny * halfBand])}L${bottom.join("L")}Z"/>`;
      // a base coat, then slices of the sweep, each in its density's colour
      paint += `<path stroke="${colourAt(1.3)}" stroke-width="${f2(markWidest * 1.5)}" d="${poly(q, 0, q.length - 1)}"/>`;

      for (const [a, b, dq] of runs(q.length, (i) => Math.round(d[i] * 60) / 60)) {
        const e = Math.min(q.length - 1, b + 1), pad = 1.2;

        paint += `<path fill="${colourAt(dq)}" d="M${[at(a, pad), at(e, pad), at(e, -pad), at(a, -pad)].map((p) => p.map(f2).join(" ")).join("L")}Z"/>`;
      }

      // the lanes: half a lane is 0.35 mm, or one device pixel's softness, whichever is wider; 1.7 half-lanes apart
      const halfLane = Math.min(halfBand, Math.max(.35 * PX_PER_MM, dev / .36));
      const lanes = markWidest <= 2 * halfLane ? 1 : Math.ceil((markWidest - 2 * halfLane) / (1.7 * halfLane)) + 1;
      const spacing = lanes > 1 ? (markWidest - 2 * halfLane) / (lanes - 1) : 0;

      streakBlur = Math.max(dev * .6, spacing * .3);

      for (let k = 0; k < lanes; k++) {
        const off = (k - (lanes - 1) / 2) * spacing, short = .15 * rand();

        // a lane holding less ink is paler; the fullest are as deep as the band
        if (short < .02) {
          continue;
        }

        streaks += `<path fill="none" stroke="${colourAt(.4)}" stroke-opacity="${f2(short * 2.2)}" stroke-width="${f2(halfLane * 1.4)}" d="${poly(q, 0, q.length - 1, () => [nx * off, ny * off])}"/>`;
      }

      for (const i of [0, q.length - 1]) {
        const inward = i ? -1 : 1, depth = markWidest * (.16 + rand() * .05), wob = noise1(rand, 4), pts = [];

        for (let k = 0; k <= 12; k++) {
          pts.push(at(i, -1.05 + 2.1 * k / 12));
        }

        for (let k = 12; k >= 0; k--) {
          const [x, y] = at(i, -1.05 + 2.1 * k / 12), dd = depth * (1 + .1 * wob(k * 1.5));

          pts.push([x + inward * dd * tx, y + inward * dd * ty]);
        }

        marks += `<path fill="${colourAt(2.1)}" fill-opacity="${f2(.8 + rand() * .1)}" d="M${pts.map((p) => p.map(f2).join(" ")).join("L")}Z"/>`;
      }

      return;
    }

    // A pen: a fountain pen for coachmarks (shading, pooled ends, a dried ring where it lifts), a rollerball for progress (even, pooled ends).
    const d = densities(q, st, progress ? { gamma: .12, ends: .3, cross: 0, base: dark ? 1 : 1.2 }
      : dark ? { gamma: .25, ends: .2, cross: .2, startPool: .2, uneven: .06, rand }
        : { gamma: .58, ends: .22, cross: .45, base: .84, startPool: .9, least: .4, uneven: .12, rand });
    // does the pen flick off at the end (fast: the line thins out) or stop?
    const L = q[q.length - 1].s || 1, vSorted = q.map((p) => Math.max(p.v, 0)).sort((a, b) => a - b), vMed = Math.max(vSorted[vSorted.length >> 1], 1);
    const tailPts = q.filter((p) => L - p.s < st.width * 4 && L - p.s > st.width * .5);
    const flickOff = progress || !tailPts.length ? 0 : clamp(tailPts.reduce((a, p) => a + Math.max(p.v, 0), 0) / tailPts.length / vMed - .35);
    const dSorted = [...d].sort((a, b) => a - b), dMed = dSorted[dSorted.length >> 1] || 1;
    const ws = q.map((p) => {
      // a ball (rollerball, or the covering gel pen on dark at 0.9 of the nib) barely spreads with pressure;
      // a fountain pen's flexible nib spreads across the range
      const pr = clamp(p.p);
      const base = progress ? nib * (.94 + .12 * pr) : dark ? nib * .9 * (.94 + .12 * pr) : nib * Math.max(.35, 1 + flex * (pr - .5) * 2.2);
      const lift = progress ? 1 : 1 - flickOff * .45 * (1 - clamp((L - p.s) / (st.width * 5)));
      // a caller that knows the line's measured width (pen's stamp of the nib) keeps it
      const width = p.w ?? base;

      return Math.max(dev * 1.2, width * lift * (1 + .008 * n1(p.s) + .004 * n2(p.s)));
    });

    // every third point (about a CSS px apart) is enough for the wet ink
    lines.push(q.filter((_, i) => i % 3 === 0 || i === q.length - 1).map((p, index, kept) => {
      const i = q.indexOf(p);

      return { x: p.x, y: p.y, t: p.t, w: ws[i], rel: d[i] / dMed, speed: Math.max(p.v, 0) };
    }));

    // the shape: runs of near-equal width, round caps and joins
    for (const [a, b, w] of runs(q.length, (i) => Math.round(ws[i] / (dev * .12)) * dev * .12)) {
      cov += `<path stroke-width="${f2(w)}" d="${poly(q, a, b)}"/>`;
    }

    // colour: runs of near-equal density, a little wider than the shape (the mask trims them)
    for (const [a, b, dq] of runs(q.length, (i) => Math.round(d[i] * 48) / 48)) {
      paint += `<path stroke="${colourAt(dq)}" stroke-width="${f2(Math.max(...ws.slice(a, b + 1)) + dev * 2.5)}" d="${poly(q, a, Math.min(q.length - 1, b + 1))}"/>`;
    }

    // the ink's texture runs along the stroke: a few channels across the nib, each broken and uneven along its length
    const lanes = progress ? 3 : 4;

    for (let k = 0; k < lanes; k++) {
      const f = -.75 + 1.5 * (k + .5) / lanes + (rand() - .5) * .15, deep = rand() < .5, wob = noise1(rand, st.width * (2 + rand() * 2));
      const lv = q.map((p) => clamp(.5 + .7 * wob(p.s)));

      for (const [a, b, o] of runs(q.length, (i) => Math.round(lv[i] * 5) / 5)) {
        if (o < .3) {
          continue;
        }

        channels += `<path stroke="${deep ? colourAt(1.35) : colourAt(.6)}" stroke-opacity="${f2((dark ? .08 : .11) * o)}" stroke-width="${f2(ws[a] / lanes * .9)}" d="${poly(q, a, Math.min(q.length - 1, b + 1), (i) => [q[i].nx * ws[i] * .5 * f, q[i].ny * ws[i] * .5 * f])}"/>`;
      }
    }

    if (!progress && !dark) {
      // where the pen lifts the last of the ink dries as a ring: dye carried to its edge, paler inside
      const e = q[q.length - 1], r = ws[q.length - 1] * .5;

      marks += `<circle cx="${f2(e.x)}" cy="${f2(e.y)}" r="${f2(r * .78)}" fill="none" stroke="${colourAt(1.45)}" stroke-opacity=".5" stroke-width="${f2(r * .3)}"/>`;
      marks += `<circle cx="${f2(e.x)}" cy="${f2(e.y)}" r="${f2(r * .5)}" fill="${colourAt(.75)}" fill-opacity=".3"/>`;
    }
  }

  // Filters, in CSS px (the SVG's user units); device-pixel sizes are divided by dpr.
  const seed = (mark.seed % 997) + 1;
  // paper grain and edge noise run slightly along the sheet (x): fibres lie mostly one way
  const grainF = `${f2(.62 * dpr)} ${f2(.95 * dpr)}`, edgeF = `${f2(.36 * dpr)} ${f2(.6 * dpr)}`, mottleF = band ? ".05 .3" : ".55";
  const rimR = f2(band ? 1.2 : Math.max(widest * .12, dev * .7)), rimK = dark ? .3 : band ? .5 : progress ? .9 : .35;
  // edge alpha = slope·(blurred − .5) + rough·slope·(noise − .5) + .5
  const edgeBlur = f2(dev * 1.25), rough = band ? .06 : .03, slope = 2;
  const k2 = slope, k3 = slope * rough, k4 = .5 - .5 * slope - .5 * slope * rough;
  const mottleAmp = band ? .07 : dark ? .05 : progress ? 0 : .03, grainAmp = dark ? .05 : band ? .1 : .04;
  const deep = dark ? colourAt(.55) : colourAt(band ? 1.3 : 1.35);
  // grain along the colour's own density axis (thin → deep), so a dye's absorbed channels vary most
  const S = rgbOf(mark.surface), C = rgbOf(mark.colour), T = transmittance(S, C), Sl = S.map(toLin);
  const along = dark ? C.map((c, i) => c - S[i]) : Sl.map((v, i) => toSrgb(v * T[i] ** .8) - toSrgb(v * T[i] ** 1.25));
  const n = Math.hypot(...along) || 1, axis = along.map((x) => x / n * .25);
  // specks are ink caught in fibres: the same ink, deeper
  const speckColour = dark ? colourAt(.4) : hex(Sl.map((v, i) => toSrgb(v * T[i] ** 2)));
  const G0 = NOISE[band ? "band" : "pen"][dark ? 1 : 0], P = NOISE.progress[dark ? 1 : 0];
  const G = progress ? { ...G0, fine: G0.fine * P.fine, mid: G0.mid * P.mid } : G0;
  const fineF = `${f2(dpr / NOISE.fine * .8)} ${f2(dpr / NOISE.fine * 1.2)}`, midF = `${f2(dpr / NOISE.mid * .75)} ${f2(dpr / NOISE.mid * 1.25)}`;
  const toAxis = axis.map((v) => `${f2(v)} 0 0 0 ${f2(.5 - .5 * v)}`).join(" ") + " 0 0 0 0 1";
  const grey = "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 0 0 0 0 1", redToAlpha = "0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 1 0 0 0 0";
  const fr = `filterUnits="userSpaceOnUse" x="0" y="0" width="${f2(W)}" height="${f2(H)}" color-interpolation-filters="sRGB"`;
  const defs = (cov) => `<defs>
<filter id="edge" ${fr}><feGaussianBlur in="SourceAlpha" stdDeviation="${edgeBlur}" result="b"/><feTurbulence type="fractalNoise" baseFrequency="${edgeF}" numOctaves="2" seed="${seed}"/><feColorMatrix type="matrix" values="${redToAlpha}" result="n"/><feComposite in="b" in2="n" operator="arithmetic" k1="0" k2="${f2(k2)}" k3="${f2(k3)}" k4="${f2(k4)}"/><feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>
<filter id="chan" ${fr}><feGaussianBlur stdDeviation="${f2(dev * .6)}"/></filter>
<filter id="soft" ${fr}><feGaussianBlur stdDeviation="${f2(streakBlur)}"/></filter>
<filter id="speck" ${fr}><feTurbulence type="fractalNoise" baseFrequency="${f2(.9 * dpr)}" numOctaves="1" seed="${seed + 29}"/><feColorMatrix type="matrix" values="${redToAlpha}"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 0 0 0 0 0 .1 .55"/></feComponentTransfer><feComposite in2="SourceAlpha" operator="in" result="s"/><feFlood flood-color="${dark ? "#000" : colourAt(1.8)}" flood-opacity="${dark ? .6 : .35}"/><feComposite in2="s" operator="in"/></filter>
<filter id="halo" ${fr}><feGaussianBlur in="SourceAlpha" stdDeviation="${f2(dev * 1.6)}"/><feComponentTransfer result="b0"><feFuncA type="linear" slope="${dark ? .18 : .32}"/></feComponentTransfer><feFlood flood-color="${colourAt(.55)}"/><feComposite in2="b0" operator="in"/></filter>
<filter id="rim" ${fr}><feGaussianBlur in="SourceAlpha" stdDeviation="${rimR}" result="b"/><feComposite in="SourceAlpha" in2="b" operator="arithmetic" k2="${f2(rimK)}" k3="${f2(-rimK)}" result="r"/><feFlood flood-color="${deep}"/><feComposite in2="r" operator="in"/></filter>
<filter id="tex" ${fr}><feTurbulence type="fractalNoise" baseFrequency="${mottleF}" numOctaves="2" seed="${seed + 7}"/><feColorMatrix type="matrix" values="${redToAlpha}"/><feComponentTransfer><feFuncA type="table" tableValues="0 0 .35 1"/></feComponentTransfer><feColorMatrix type="matrix" values="0 0 0 -${mottleAmp} 1 0 0 0 -${mottleAmp} 1 0 0 0 -${mottleAmp} 1 0 0 0 0 1" result="m"/>
<feTurbulence type="fractalNoise" baseFrequency="${grainF}" numOctaves="3" seed="${seed + 13}"/><feColorMatrix type="matrix" values="${redToAlpha}"/><feDiffuseLighting surfaceScale="${f2(grainAmp * 8)}" diffuseConstant="1" lighting-color="#fff"><feDistantLight azimuth="235" elevation="58"/></feDiffuseLighting><feComponentTransfer><feFuncR type="linear" slope="${f2(grainAmp)}" intercept="${f2(1.02 - grainAmp * .85)}"/><feFuncG type="linear" slope="${f2(grainAmp)}" intercept="${f2(1.02 - grainAmp * .85)}"/><feFuncB type="linear" slope="${f2(grainAmp)}" intercept="${f2(1.02 - grainAmp * .85)}"/></feComponentTransfer><feBlend in2="m" mode="multiply" result="g"/>
<feBlend in="SourceGraphic" in2="g" mode="multiply" result="t"/>
<feTurbulence type="fractalNoise" baseFrequency="${fineF}" numOctaves="1" seed="${seed + 41}"/><feColorMatrix type="matrix" values="${grey}" result="nf"/>
<feTurbulence type="fractalNoise" baseFrequency="${midF}" numOctaves="2" seed="${seed + 43}"/><feColorMatrix type="matrix" values="${grey}" result="nm"/>
<feComposite in="nf" in2="nm" operator="arithmetic" k2="${f2(G.fine)}" k3="${f2(G.mid)}" k4="${f2(.5 - .5 * (G.fine + G.mid))}"/><feColorMatrix type="matrix" values="${toAxis}"/>
<feComposite in="t" operator="arithmetic" k2="1" k3="1" k4="-.5" result="tn"/>
<feComponentTransfer in="nf"><feFuncR type="table" tableValues="${"0 ".repeat(NOISE.speckGate)}${f2(G.speck)}"/></feComponentTransfer><feColorMatrix type="matrix" values="${redToAlpha}" result="sp"/>
<feFlood flood-color="${speckColour}"/><feComposite in2="sp" operator="in"/><feComposite in2="tn" operator="over"/>
<feComposite in2="SourceAlpha" operator="in"/></filter>
<g id="cov" fill="#fff" stroke="${band ? "none" : "#fff"}" stroke-linecap="round" stroke-linejoin="round">${band ? cov : cov.replaceAll("<path ", "<path fill=\"none\" ")}</g>
<mask id="m" maskUnits="userSpaceOnUse" x="0" y="0" width="${f2(W)}" height="${f2(H)}"><use href="#cov" filter="url(#edge)"/></mask>
</defs>`;
  const body = (paint, streaks, channels, marks) => `<use href="#cov" filter="url(#halo)"/><g mask="url(#m)"><g filter="url(#tex)"><g fill="none" stroke-linecap="round" stroke-linejoin="round">${paint}${streaks ? `<g filter="url(#soft)">${streaks}</g>` : ""}${channels ? `<g filter="url(#chan)">${channels}</g>` : ""}${marks}</g>${band ? `<rect width="${f2(W)}" height="${f2(H)}" fill="#fff" filter="url(#speck)"/>` : ""}</g><use href="#cov" filter="url(#rim)"/></g>`;
  const svgOf = (cv, pt, sk, ch, mk) =>
    `<svg xmlns="${NS}" width="${Math.ceil(W * dpr)}" height="${Math.ceil(H * dpr)}" viewBox="0 0 ${f2(W)} ${f2(H)}">${defs(cv)}${body(pt, sk, ch, mk)}</svg>`;
  const strokeSvgs = mark.kind === "stroke" && own.length > 1 ? own.map((o) => svgOf(o.cov, o.paint, "", o.channels, o.marks)) : [];

  return { svg: svgOf(cov, paint, streaks, channels, marks), lines, strokeSvgs };
}
