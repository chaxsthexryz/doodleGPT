import { SAMPLES_PER_SECOND } from "../hand/pen-motion.js";
import { PAPER_PRESETS, PAPER_PRESET_KEYS } from "../presets/paper-presets.js";
import { DEFAULT_PARAMETERS } from "../presets/default-parameters.js";
import { findFootprint, outlineFootprint } from "../simulation/pen-contact.js";
import { highlighter } from "../simulation/highlighter.js";
import { PENS } from "../simulation/pens.js";

/** The XML namespace of the drawing data, beside SVG's own. */
export const PEN_NAMESPACE = "https://github.com/public/pen/ns/1";

/**
 * Traces are stored at this rate rather than the performance's 500 Hz. At 125 Hz an 8 Hz tremor has 15.6
 * samples a cycle, and the 19 Hz drift in createTremor 6.6, enough to keep their shape; 100 Hz leaves only
 * 12.5 and 5.3. The pen's own path is smoother than that, so this is a quarter of the trace text without
 * losing the motion a reader replays.
 */
export const TRACE_SAMPLE_RATE = 125;

const SVG_NAMESPACE = "http://www.w3.org/2000/svg";
const SVG_VERSION = "1";
/** Samples are rounded to these units before being made into deltas: hundredths of a millimetre, 1/255 of a pressure, tenths of a degree. */
const UNITS = { x: 100, y: 100, pressure: 255, turn: 10 };
/** How far a simplified outline may stray from the swept footprints, in mm. */
const SIMPLIFY_MM = 0.015;
/** Footprints are placed this far apart when the swept outline is worked out. */
const DENSIFY_MM = 0.08;
/** Enough stops to show where the pen hurried and where it lingered, without a keyframe for every sample. */
const MOST_REVEAL_STOPS = 24;
/** The pen's outline is never thinner than this in the mask, so even a dot appears. */
const THINNEST_MASK_MM = 0.2;
/**
 * How far into its own animation a stroke's mask turns opaque. It is a hair after the stroke's start rather
 * than the start itself, so the delay shows nothing at all; the fade is far too short to see.
 */
const APPEAR_PERCENT = 0.01;
/** Room around the page in the mask, where a nib reaches past the edge. */
const MASK_MARGIN_MM = 4;

/** The settings that decide a pen's footprint and ink, kept with each tool in the metadata. */
export const TOOL_SETTING_KEYS = [
  "pen", "nibWidth", "stub", "nibAngle", "flex", "flow", "feedSpeed", "pressureFlow", "layering", "skipping", "impression",
  "inkColor", "strength", "opacity", "deepening", "thickColor", "recedingAngle", "edgeDarkening", "dyeSplit", "sheen", "sheenColor", "shimmer",
  "highlightColor", "highlightWidth", "fluorescence", "smearing",
  "pressure", "pressureVariation", "downstrokes",
];

function clamp(value, lowest, highest) {
  return Math.min(highest, Math.max(lowest, value));
}

/** A number in millimetres or degrees, without the exponent and trailing zeros a plain String would keep. */
function mm(value) {
  return String(Number(value.toFixed(2)));
}

function precise(value, digits = 4) {
  return String(Number(value.toPrecision(digits)));
}

function idPart(text) {
  return String(text).toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "") || "ink";
}

function escapeXml(text) {
  return String(text).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** The paper preset whose values are closest to these settings, so an export says where its sheet came from. */
export function describePaper(settings) {
  let nearest = PAPER_PRESETS[0];
  let fewest = Infinity;

  for (const preset of PAPER_PRESETS) {
    let differs = 0;

    for (const key of PAPER_PRESET_KEYS) {
      const expected = Object.hasOwn(preset.values, key) ? preset.values[key] : DEFAULT_PARAMETERS[key];

      if (settings[key] !== expected) {
        differs += 1;
      }
    }

    if (differs < fewest) {
      fewest = differs;
      nearest = preset;
    }
  }

  return { preset: nearest.name, colour: settings.paperColor ?? DEFAULT_PARAMETERS.paperColor };
}

/** The pen and its settings at this moment of the performance. */
function toolAt(performance, settings, time) {
  let held = null;

  for (const entry of performance.tools ?? []) {
    if (entry.from > time) {
      break;
    }

    held = entry.tool;
  }

  const toolSettings = held ? { ...settings, ...held } : { ...settings };
  const highlighting = performance.highlightFrom !== undefined && time >= performance.highlightFrom;
  const medium = highlighting ? highlighter : (PENS[toolSettings.pen] ?? PENS[DEFAULT_PARAMETERS.pen]);

  return { medium, toolSettings };
}

function inkOf(medium, toolSettings) {
  return medium.id === "highlighter"
    ? (toolSettings.highlightColor ?? DEFAULT_PARAMETERS.highlightColor)
    : (toolSettings.inkColor ?? DEFAULT_PARAMETERS.inkColor);
}

function groupIdOf(medium, ink) {
  return `ink-${idPart(medium.id)}-${idPart(String(ink).replace(/^#/, ""))}`;
}

function centrelineOf(samples) {
  const points = [];

  for (let index = 0; index < samples.x.length; index += 1) {
    points.push({ x: samples.x[index], y: samples.y[index] });
  }

  return points;
}

function distancesAlong(points) {
  const distances = new Float64Array(points.length);

  for (let index = 1; index < points.length; index += 1) {
    distances[index] = distances[index - 1] + Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y);
  }

  return distances;
}

/**
 * Splits a performance at the pen lifting, and keeps the samples where it touched the paper.
 * The tool is the one in force where the stroke starts, which is when the nib picked up its ink.
 */
export function strokesFromPerformance(performance, settings = DEFAULT_PARAMETERS) {
  const rate = SAMPLES_PER_SECOND;
  const runs = [];
  let run = null;

  for (let index = 0; index < performance.height.length; index += 1) {
    if (performance.height[index] === 0) {
      run ??= { first: index, samples: { x: [], y: [], pressure: [], turn: [] } };
      run.samples.x.push(performance.x[index]);
      run.samples.y.push(performance.y[index]);
      run.samples.pressure.push(performance.pressure[index]);
      run.samples.turn.push(performance.turn[index]);
    } else if (run) {
      runs.push(run);
      run = null;
    }
  }

  if (run) {
    runs.push(run);
  }

  return runs.map(({ first, samples }, order) => {
    const start = first / rate;
    const { medium, toolSettings } = toolAt(performance, settings, start);
    const ink = inkOf(medium, toolSettings);

    return {
      id: `s${order + 1}`,
      start,
      rate,
      medium,
      toolSettings,
      ink,
      samples,
    };
  });
}

/**
 * Makes a stroke out of the segments that a pointer drew, sampled at the usual rate.
 * A drawn segment carries one pressure, which is what the playground already gives each piece of a line.
 */
export function strokeFromSegments({ start = 0, segments, settings = DEFAULT_PARAMETERS, medium = null, id = null }) {
  if (!segments || segments.length === 0) {
    return null;
  }

  const rate = SAMPLES_PER_SECOND;
  const sorted = [...segments].sort((a, b) => a.at - b.at);
  const finish = sorted.reduce((end, segment) => Math.max(end, segment.at + segment.seconds), start);
  const count = Math.max(2, Math.ceil((finish - start) * rate) + 1);
  const samples = { x: [], y: [], pressure: [], turn: [] };
  let segmentIndex = 0;

  for (let index = 0; index < count; index += 1) {
    const time = start + index / rate;

    while (segmentIndex < sorted.length - 1 && time > sorted[segmentIndex].at + sorted[segmentIndex].seconds) {
      segmentIndex += 1;
    }

    const segment = sorted[Math.min(segmentIndex, sorted.length - 1)];
    const share = segment.seconds > 0 ? clamp((time - segment.at) / segment.seconds, 0, 1) : 1;
    const chosen = time < segment.at && segmentIndex === 0 ? 0 : share;

    samples.x.push(segment.from.x + (segment.to.x - segment.from.x) * chosen);
    samples.y.push(segment.from.y + (segment.to.y - segment.from.y) * chosen);
    samples.pressure.push(segment.pressure ?? 0);
    samples.turn.push(segment.turn ?? 0);
  }

  const chosenMedium = typeof medium === "string" ? (PENS[medium] ?? PENS[DEFAULT_PARAMETERS.pen]) : (medium ?? PENS[settings.pen] ?? PENS[DEFAULT_PARAMETERS.pen]);
  const toolSettings = { ...settings };

  return {
    id,
    start,
    rate,
    medium: chosenMedium,
    toolSettings,
    ink: inkOf(chosenMedium, toolSettings),
    samples,
  };
}

/** Puts a footprint every fraction of a millimetre, so a fast sweep still has smooth sides. */
function densify(samples) {
  const out = [{ x: samples.x[0], y: samples.y[0], pressure: samples.pressure[0], turn: samples.turn[0] }];

  for (let index = 1; index < samples.x.length; index += 1) {
    const from = { x: samples.x[index - 1], y: samples.y[index - 1], pressure: samples.pressure[index - 1], turn: samples.turn[index - 1] };
    const to = { x: samples.x[index], y: samples.y[index], pressure: samples.pressure[index], turn: samples.turn[index] };
    const steps = Math.max(1, Math.min(64, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / DENSIFY_MM)));

    for (let step = 1; step <= steps; step += 1) {
      const share = step / steps;

      out.push({
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share,
        pressure: from.pressure + (to.pressure - from.pressure) * share,
        turn: from.turn + (to.turn - from.turn) * share,
      });
    }
  }

  return out;
}

function distanceToSegment(point, start, end) {
  const dx = end.x - start.x;
  const dy = end.y - start.y;
  const lengthSquared = dx * dx + dy * dy;

  if (lengthSquared === 0) {
    return Math.hypot(point.x - start.x, point.y - start.y);
  }

  const share = clamp(((point.x - start.x) * dx + (point.y - start.y) * dy) / lengthSquared, 0, 1);

  return Math.hypot(point.x - (start.x + dx * share), point.y - (start.y + dy * share));
}

/** Ramer-Douglas-Peucker, keeping the ends and every point that the straight run would miss by more than `tolerance`. */
function simplify(points, tolerance) {
  if (points.length < 3) {
    return points.slice();
  }

  const keep = new Uint8Array(points.length);
  const stack = [[0, points.length - 1]];

  keep[0] = 1;
  keep[points.length - 1] = 1;

  while (stack.length > 0) {
    const [first, last] = stack.pop();
    let worst = 0;
    let at = -1;

    for (let index = first + 1; index < last; index += 1) {
      const distance = distanceToSegment(points[index], points[first], points[last]);

      if (distance > worst) {
        worst = distance;
        at = index;
      }
    }

    if (worst > tolerance && at > 0) {
      keep[at] = 1;
      stack.push([first, at], [at, last]);
    }
  }

  return points.filter((_, index) => keep[index] === 1);
}

/** The part of a footprint at one end of the stroke, ordered from its right side to its left. */
function capPoints(outline, centre, normal, tangent, forward) {
  const points = [];

  for (const point of outline) {
    const x = point.x;
    const y = point.y;
    const across = x * normal.x + y * normal.y;
    const along = x * tangent.x + y * tangent.y;

    if (forward ? along >= -1e-6 : along <= 1e-6) {
      const angle = forward ? Math.atan2(across, along) : Math.atan2(across, -along);

      points.push({ x: centre.x + x, y: centre.y + y, angle });
    }
  }

  points.sort((a, b) => (forward ? a.angle - b.angle : b.angle - a.angle));

  return points;
}

function tangentAt(points, index) {
  const radius = 3;
  const before = points[Math.max(0, index - radius)];
  const after = points[Math.min(points.length - 1, index + radius)];
  let dx = after.x - before.x;
  let dy = after.y - before.y;
  let length = Math.hypot(dx, dy);

  if (length <= 1e-9) {
    const prev = points[Math.max(0, index - 1)];
    const next = points[Math.min(points.length - 1, index + 1)];
    dx = next.x - prev.x;
    dy = next.y - prev.y;
    length = Math.hypot(dx, dy);
  }

  return length > 1e-9 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 };
}

function smoothRail(points, passes = 2) {
  if (points.length < 3) return points;
  let current = points;

  for (let pass = 0; pass < passes; pass += 1) {
    const next = [current[0]];

    for (let index = 1; index < current.length - 1; index += 1) {
      const prevPt = current[index - 1];
      const curPt = current[index];
      const nextPt = current[index + 1];

      next.push({
        x: 0.25 * prevPt.x + 0.5 * curPt.x + 0.25 * nextPt.x,
        y: 0.25 * prevPt.y + 0.5 * curPt.y + 0.25 * nextPt.y,
      });
    }

    next.push(current[current.length - 1]);
    current = next;
  }

  return current;
}

/**
 * The union of the nib's footprints along a stroke, as one ring: the support of each footprint on either side
 * of the line, with the first and last footprint closing the ends. It is simplified to within SIMPLIFY_MM.
 */
function sweptOutline(samples, medium, toolSettings) {
  const dense = densify(samples);
  const footprints = [];
  const normals = [];
  const rawLeft = [];
  const rawRight = [];
  let reach = 0;

  for (let index = 0; index < dense.length; index += 1) {
    const point = dense[index];
    const tangent = tangentAt(dense, index);
    const normal = { x: -tangent.y, y: tangent.x };
    const outline = outlineFootprint(findFootprint(medium, toolSettings, point.pressure, point.turn));
    let mostLeft = -Infinity;
    let mostRight = Infinity;

    for (const corner of outline) {
      const projection = corner.x * normal.x + corner.y * normal.y;

      mostLeft = Math.max(mostLeft, projection);
      mostRight = Math.min(mostRight, projection);
      reach = Math.max(reach, Math.hypot(corner.x, corner.y));
    }

    rawLeft.push({ x: point.x + normal.x * mostLeft, y: point.y + normal.y * mostLeft });
    rawRight.push({ x: point.x + normal.x * mostRight, y: point.y + normal.y * mostRight });
    footprints.push(outline);
    normals.push({ normal, tangent });
  }

  const left = smoothRail(rawLeft, 2);
  const right = smoothRail(rawRight, 2);

  const ring = [...right];
  const last = dense.length - 1;
  const endCap = capPoints(footprints[last], dense[last], normals[last].normal, normals[last].tangent, true);

  ring.push(...endCap.map(({ x, y }) => ({ x, y })));

  for (let index = last; index >= 0; index -= 1) {
    ring.push(left[index]);
  }

  const startCap = capPoints(footprints[0], dense[0], normals[0].normal, normals[0].tangent, false);

  ring.push(...startCap.map(({ x, y }) => ({ x, y })));

  // A corner that ended up on both sides of the line would make a zero-length step.
  const cleaned = ring.filter((point, index) => index === 0 || Math.hypot(point.x - ring[index - 1].x, point.y - ring[index - 1].y) > 1e-6);
  const simplified = simplify(cleaned, SIMPLIFY_MM);

  return { points: simplified, reach };
}

export function outlinePathsFromPerformance(performance, settings = DEFAULT_PARAMETERS) {
  const strokes = strokesFromPerformance(performance, settings);
  const paths = [];
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;

  for (const stroke of strokes) {
    if (!stroke.samples?.x?.length) continue;
    const outline = sweptOutline(stroke.samples, stroke.medium, stroke.toolSettings);
    if (!outline.points?.length) continue;
    const flipped = outline.points.map((pt) => {
      const y = -pt.y;
      if (pt.x < minX) minX = pt.x;
      if (pt.x > maxX) maxX = pt.x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      return { x: pt.x, y };
    });
    const d = pathData(flipped, true);
    if (d) paths.push(d);
  }

  return {
    paths,
    bounds: paths.length && Number.isFinite(minX) ? { minX, maxX, minY, maxY } : null,
  };
}

function pathData(points, close = true) {
  if (points.length === 0) {
    return "";
  }

  let data = `M${mm(points[0].x)} ${mm(points[0].y)}`;

  for (let index = 1; index < points.length; index += 1) {
    data += `L${mm(points[index].x)} ${mm(points[index].y)}`;
  }

  return close ? `${data}Z` : data;
}

/** Where the mask's revealing stroke starts at each stop, so its speed follows the pen's. */
function revealStops(centre, distances) {
  const count = distances.length;
  const total = distances[count - 1];
  const wanted = Math.min(MOST_REVEAL_STOPS, count);
  const indices = new Set([0, count - 1]);

  for (let step = 1; step < wanted - 1; step += 1) {
    indices.add(Math.round((step * (count - 1)) / (wanted - 1)));
  }

  const stops = [...indices].sort((a, b) => a - b).map((index) => ({
    percent: count > 1 ? (index / (count - 1)) * 100 : 0,
    // The reveal is a fraction of the pen's distance, and the mask's own length may be a little shorter.
    way: total > 0 ? distances[index] / total : index === 0 ? 0 : 1,
  }));

  return stops;
}

function prepareStroke(stroke, page) {
  const { medium, toolSettings, samples } = stroke;
  const outline = sweptOutline(samples, medium, toolSettings);
  const centre = centrelineOf(samples);
  const distances = distancesAlong(centre);
  const simplifiedCentre = simplify(centre, 0.01);
  let maskPoints = simplifiedCentre;
  let maskLength = distancesAlong(maskPoints).at(-1) ?? 0;

  if (maskPoints.length === 1 || maskLength < 1e-6) {
    const point = maskPoints[0] ?? { x: 0, y: 0 };

    maskPoints = [point, { x: point.x + 0.01, y: point.y }];
    maskLength = 0.01;
  }

  const stops = revealStops(centre, distances);
  const duration = Math.max(1 / stroke.rate, (samples.x.length - 1) / stroke.rate);
  const maskWidth = Math.max(THINNEST_MASK_MM, outline.reach * 2 + 0.1);

  return {
    ...stroke,
    duration,
    outlinePath: pathData(outline.points),
    centrePath: pathData(maskPoints, false),
    maskLength,
    maskWidth,
    stops,
    hasLength: distances.at(-1) > 1e-6,
    // A dash cannot hide a line shorter than the wide stroke that draws it: a dot shows from the first frame.
    short: maskLength < maskWidth,
    groupId: groupIdOf(medium, stroke.ink),
  };
}

function number(value, digits = 4) {
  return String(Number(value.toPrecision(digits)));
}

function traceText(samples) {
  let previousX = 0;
  let previousY = 0;
  let previousPressure = 0;
  let previousTurn = 0;
  const encoded = [];

  for (let index = 0; index < samples.x.length; index += 1) {
    const x = Math.round(samples.x[index] * UNITS.x);
    const y = Math.round(samples.y[index] * UNITS.y);
    const pressure = Math.round(clamp(samples.pressure[index], 0, 1) * UNITS.pressure);
    const turn = Math.round(samples.turn[index] * UNITS.turn);

    encoded.push(`${x - previousX},${y - previousY},${pressure - previousPressure},${turn - previousTurn}`);
    previousX = x;
    previousY = y;
    previousPressure = pressure;
    previousTurn = turn;
  }

  return encoded.join(";");
}

/**
 * Keeps every stride-th sample at the target rate, then the last sample, so the stroke still ends where the pen
 * lifted. The final interval can be shorter than the others; a reader that replays by time keeps the real end.
 */
export function reduceSamples(samples, rate, targetRate = TRACE_SAMPLE_RATE) {
  const count = samples.x.length;

  if (count <= 2 || targetRate >= rate) {
    return { x: [...samples.x], y: [...samples.y], pressure: [...samples.pressure], turn: [...samples.turn] };
  }

  const stride = rate / targetRate;
  const reduced = { x: [], y: [], pressure: [], turn: [] };

  function keep(source) {
    reduced.x.push(samples.x[source]);
    reduced.y.push(samples.y[source]);
    reduced.pressure.push(samples.pressure[source]);
    reduced.turn.push(samples.turn[source]);
  }

  let last = -1;

  for (let index = 0; index < count; index += stride) {
    const source = Math.round(index);

    if (source !== last) {
      keep(source);
      last = source;
    }
  }

  if (last !== count - 1) {
    keep(count - 1);
  }

  return reduced;
}

/** The rounded deltas as compact text: each sample is dx,dy,dp,dt from the one before, with no time column. */
export function encodeSamples(samples) {
  return traceText(samples);
}

/** Turns the metadata's delta text back into millimetres, pressures and degrees. */
export function decodeSamples(text) {
  const samples = { x: [], y: [], pressure: [], turn: [] };
  let x = 0;
  let y = 0;
  let pressure = 0;
  let turn = 0;

  for (const sample of String(text).split(";")) {
    if (sample.trim() === "") {
      continue;
    }

    const [dx = 0, dy = 0, dp = 0, dt = 0] = sample.split(",").map((value) => Number(value) || 0);

    x += dx;
    y += dy;
    pressure += dp;
    turn += dt;
    samples.x.push(x / UNITS.x);
    samples.y.push(y / UNITS.y);
    samples.pressure.push(pressure / UNITS.pressure);
    samples.turn.push(turn / UNITS.turn);
  }

  return samples;
}

function toolAttributes(settings, medium, ink) {
  const attributes = [`medium="${escapeXml(medium.id)}"`, `ink="${escapeXml(ink)}"`];

  for (const key of TOOL_SETTING_KEYS) {
    const value = settings[key];

    if (typeof value === "number") {
      attributes.push(`${key}="${number(value)}"`);
    } else if (typeof value === "string") {
      attributes.push(`${key}="${escapeXml(value)}"`);
    }
  }

  return attributes.join(" ");
}

/** One rule for each stroke, with the stops at the times where the pen covered a share of the line. */
function revealStyles(strokes) {
  const rules = [
    ".pen-reveal{fill:none;stroke:#fff;stroke-linecap:round;stroke-linejoin:round}",
    ".ink-highlighter{fill-opacity:.55;mix-blend-mode:multiply}",
    "@media (prefers-reduced-motion: reduce){.pen-reveal{animation:none!important}}",
  ];

  for (const stroke of strokes) {
    if (stroke.short) {
      // A short stroke has no room for a dash, so its opacity waits out the delay and turns on at its start.
      rules.push(`@keyframes reveal-${stroke.id}{from{opacity:0}${APPEAR_PERCENT}%{opacity:1}to{opacity:1}}`);
      rules.push(
        `.pen-reveal-${stroke.id}{animation:reveal-${stroke.id} ${number(stroke.duration)}s linear ${number(stroke.start)}s both}`,
      );
      continue;
    }

    // A round cap draws a dot for a dash of zero length, and the reveal is exactly that before its start: the
    // offset already equals the dash array. So the mask turns opaque a hair after the stroke begins, and the
    // fill's own mode (both) keeps it empty until then, whatever the dash does.
    rules.push(
      `@keyframes reveal-${stroke.id}{from{stroke-dashoffset:${number(stroke.maskLength)};opacity:0}${APPEAR_PERCENT}%{opacity:1}`,
    );

    for (const stop of stroke.stops) {
      if (stop.percent > 0 && stop.percent < 100) {
        rules.push(`${number(stop.percent, 5)}%{stroke-dashoffset:${number(stroke.maskLength * (1 - stop.way))}}`);
      }
    }

    rules.push("to{stroke-dashoffset:0}}");
    rules.push(
      `.pen-reveal-${stroke.id}{stroke-dasharray:${number(stroke.maskLength)};animation:reveal-${stroke.id} ${number(stroke.duration)}s linear ${number(stroke.start)}s both}`,
    );
  }

  return rules.join("\n");
}

/**
 * The whole drawing as one SVG file: the filled outlines, their reveal animation, and the rounded samples in
 * the pen namespace's metadata.
 */
export function exportPenSvg({ strokes, page, paper }) {
  const width = page.width;
  const height = page.height;
  const ordered = strokes.map((stroke, index) => ({ ...stroke, id: stroke.id ?? `s${index + 1}` }));
  const prepared = ordered.map((stroke) => prepareStroke(stroke, page));
  const groups = [];
  const byGroup = new Map();

  for (const stroke of prepared) {
    let group = byGroup.get(stroke.groupId);

    if (!group) {
      group = {
        id: stroke.groupId,
        medium: stroke.medium,
        toolSettings: stroke.toolSettings,
        ink: stroke.ink,
        strokes: [],
      };
      byGroup.set(stroke.groupId, group);
      groups.push(group);
    }

    group.strokes.push(stroke);
  }

  const maskX = -(width / 2 + MASK_MARGIN_MM);
  const maskY = -(height / 2 + MASK_MARGIN_MM);
  const maskWidth = width + MASK_MARGIN_MM * 2;
  const maskHeight = height + MASK_MARGIN_MM * 2;
  const parts = [];

  parts.push(
    `<svg xmlns="${SVG_NAMESPACE}" xmlns:pen="${PEN_NAMESPACE}" viewBox="0 0 ${mm(width)} ${mm(height)}" width="${mm(width)}mm" height="${mm(height)}mm">`,
  );
  parts.push(`<style>\n${revealStyles(prepared)}\n</style>`);
  parts.push(`<metadata><pen:drawing version="${SVG_VERSION}" width="${mm(width)}" height="${mm(height)}" rate="${TRACE_SAMPLE_RATE}">`);
  parts.push(`<pen:paper preset="${escapeXml(paper.preset)}" colour="${escapeXml(paper.colour)}"/>`);

  for (const group of groups) {
    parts.push(`<pen:tool id="${group.id}" ${toolAttributes(group.toolSettings, group.medium, group.ink)}/>`);
  }

  for (const stroke of prepared) {
    const samples = reduceSamples(stroke.samples, stroke.rate ?? SAMPLES_PER_SECOND);

    parts.push(
      `<pen:trace id="${stroke.id}" tool="${stroke.groupId}" ink="${escapeXml(stroke.ink)}" start="${number(stroke.start, 8)}" rate="${TRACE_SAMPLE_RATE}">${traceText(samples)}</pen:trace>`,
    );
  }

  parts.push("</pen:drawing></metadata>");
  parts.push(`<rect id="paper" x="0" y="0" width="${mm(width)}" height="${mm(height)}" fill="${escapeXml(paper.colour)}"/>`);
  parts.push(`<g transform="translate(${mm(width / 2)} ${mm(height / 2)}) scale(1 -1)">`);

  for (const group of groups) {
    const highlighting = group.medium.id === "highlighter";
    const className = highlighting ? "ink-highlighter" : "ink-pen";

    parts.push(`<g id="${group.id}" class="${className}" fill="${escapeXml(group.ink)}">`);

    for (const stroke of group.strokes) {
      parts.push(
        `<mask id="mask-${stroke.id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="${mm(maskX)}" y="${mm(maskY)}" width="${mm(maskWidth)}" height="${mm(maskHeight)}">` +
          `<path class="pen-reveal pen-reveal-${stroke.id}" d="${stroke.centrePath}" stroke-width="${number(stroke.maskWidth)}"/></mask>`,
      );
      parts.push(`<path id="${stroke.id}" d="${stroke.outlinePath}" mask="url(#mask-${stroke.id})"/>`);
    }

    parts.push("</g>");
  }

  parts.push("</g></svg>");

  return `${parts.join("\n")}\n`;
}

function attributes(text) {
  const found = {};

  for (const [, name, value] of text.matchAll(/([a-zA-Z:-]+)="([^"]*)"/g)) {
    found[name] = value;
  }

  return found;
}

/**
 * Reads back what exportPenSvg wrote: the decoded traces, their tools and start times, and the paper.
 * It only looks at the metadata, so it runs in Node as well as in a browser.
 */
export function readPenSvg(svgText) {
  const paperMatch = svgText.match(/<pen:paper\b([^>]*)\/>/);
  const paper = paperMatch
    ? { preset: attributes(paperMatch[1]).preset ?? "", colour: attributes(paperMatch[1]).colour ?? "" }
    : null;
  const tools = [...svgText.matchAll(/<pen:tool\b([^>]*)\/>/g)].map(([, text]) => {
    const found = attributes(text);
    const values = {};

    for (const [key, value] of Object.entries(found)) {
      const numeric = Number(value);

      values[key] = key !== "id" && key !== "medium" && key !== "ink" && value !== "" && Number.isFinite(numeric) ? numeric : value;
    }

    return values;
  });
  const strokes = [...svgText.matchAll(/<pen:trace\b([^>]*)>([\s\S]*?)<\/pen:trace>/g)].map(([, text, body]) => {
    const found = attributes(text);

    return {
      id: found.id ?? "",
      tool: found.tool ?? "",
      ink: found.ink ?? "",
      start: Number(found.start ?? 0),
      rate: Number(found.rate ?? TRACE_SAMPLE_RATE),
      samples: decodeSamples(body),
    };
  });
  const drawing = svgText.match(/<pen:drawing\b([^>]*)>/);
  const header = drawing ? attributes(drawing[1]) : {};

  return {
    version: Number(header.version ?? SVG_VERSION),
    width: Number(header.width ?? 0),
    height: Number(header.height ?? 0),
    rate: Number(header.rate ?? TRACE_SAMPLE_RATE),
    paper,
    tools,
    strokes,
  };
}
