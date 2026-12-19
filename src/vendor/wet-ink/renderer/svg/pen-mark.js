import { SAMPLES_PER_SECOND } from "../../hand/pen-motion.js";
import { describeLine, findFootprint } from "../../simulation/pen-contact.js";
import { PENS } from "../../simulation/pens.js";
import { highlighter } from "../../simulation/highlighter.js";
import { rgbOf, toLin } from "./lite-svg.js";

/*
   The adapter from pen's own drawing to light ink (lite-svg.js and lite.js).

   Pen works in millimetres on a sheet, with time in seconds and the pen's pressure from 0 to 1. Light ink works
   in CSS pixels on a canvas. So the adapter is mostly one scale, one flip of y, and the unit change on speed.
   The nib's width, the flex of a fountain pen and the highlighter's tip come from the same medium and settings
   that the simulation stamps with, so the SVG strokes are the same strokes at the same times.
*/

/** A point of a pen stroke, in the sheet's millimetres, with its own time in the stroke and its ink width. */
/**
 * @typedef {object} PenPoint
 * @property {number} x mm
 * @property {number} y mm
 * @property {number} t s from the stroke's start
 * @property {number} v mm/s
 * @property {number} p pressure, 0-1
 * @property {number} w the line's width, mm
 */

/**
 * One pen-down stroke, as the hand drew it.
 * @typedef {object} PenStroke
 * @property {number} start when the pen landed, s in the sheet's time
 * @property {number} duration s
 * @property {PenPoint[]} points
 * @property {'stroke' | 'band'} kind
 * @property {string} ink
 * @property {string} surface
 * @property {string} key what must stay the same to keep one stroke
 * @property {number} index
 */

/** CSS pixels across the sheet for the view shown: the canvas is page.width / zoom mm wide. */
export function findPixelsPerMillimetre(pageWidth, canvasWidth, zoom) {
  return (canvasWidth * zoom) / pageWidth;
}

/** A place on the sheet, in mm from its middle and y up, as CSS px from the canvas's top-left corner. */
export function pageToPixels(point, view, width, height, pixelsPerMillimetre) {
  return {
    x: width / 2 + (point.x - view.x) * pixelsPerMillimetre,
    y: height / 2 - (point.y - view.y) * pixelsPerMillimetre,
  };
}

/** The paper under the ink: the sheet's colour, or white for a page. */
export function surfaceOf(settings) {
  return settings.surface === "web" ? "#ffffff" : settings.paperColor;
}

/** Whether ink on this surface is covering pigment (light ink's dark theme), by the sheet's reflected light. */
export function isDarkSurface(colour) {
  const [red, green, blue] = rgbOf(colour).map(toLin);

  return 0.2126 * red + 0.7152 * green + 0.0722 * blue < 0.18;
}

/** The tool in use at a time in the performance: the last one that has started. */
export function toolAt(tools, time) {
  let held = null;

  for (const entry of tools) {
    if (entry.from > time) {
      break;
    }

    held = entry.tool;
  }

  return held;
}

/** The pen that lays the ink at a time: the highlighter once the highlight sweep has begun, else the tool's pen. */
export function mediumAt(performance, settings, time) {
  const tool = toolAt(performance.tools ?? [], time);
  const toolSettings = { ...settings, ...tool };
  const highlighting = time >= (performance.highlightFrom ?? Infinity);

  return { toolSettings, medium: highlighting ? highlighter : PENS[toolSettings.pen] };
}

/** The line a nib leaves here: `describeLine`'s width in mm, from the same footprint the simulation stamps. */
export function findPenWidth(medium, settings, pressure, direction, turn = 0) {
  const footprint = findFootprint(medium, settings, pressure, turn);
  const { width } = describeLine(footprint, medium.delivery(settings), { ...direction, speed: 1, pressure });

  return width;
}

/** The highlighter's band is its tip's width, whatever the pressure. */
function findWidth(medium, settings, pressure, direction, turn) {
  return medium === highlighter ? settings.highlightWidth : findPenWidth(medium, settings, pressure, direction, turn);
}

/** The part of a style that makes one stroke: change pen, ink or nib, and the next stroke is drawn separately. */
function findStyle(performance, settings, time) {
  const { toolSettings, medium } = mediumAt(performance, settings, time);

  if (!medium || !(medium.delivery(toolSettings).fullFilm > 0)) {
    // an embossing tool, or a pen run dry, leaves no ink for this renderer
    return null;
  }

  const kind = medium === highlighter ? "band" : "stroke";
  const ink = kind === "band" ? toolSettings.highlightColor : toolSettings.inkColor;

  return {
    key: [medium.id, kind, ink, toolSettings.nibWidth, toolSettings.flex, toolSettings.stub, toolSettings.nibAngle, toolSettings.highlightWidth].join("|"),
    kind,
    ink,
    medium,
    toolSettings,
  };
}

/**
 * Splits a performance (`performPaths`, possibly `joinPerformances`) into pen-down strokes in mm: the same
 * segments the simulation stamps, each with its own start in the performance's time. A stroke ends when the
 * pen lifts or another pen or ink takes over.
 */
export function planPenStrokes(performance, settings) {
  const { x, y, height, pressure, turn } = performance;
  const surface = surfaceOf(settings);
  const strokes = [];
  let open = null;

  function finish() {
    if (!open) {
      return;
    }

    open.duration = Math.max(open.duration, open.points.at(-1)?.t ?? 0, 1 / SAMPLES_PER_SECOND);
    open.index = strokes.length;
    strokes.push(open);
    open = null;
  }

  for (let index = 0; index < x.length - 1; index += 1) {
    // the simulation stamps a segment only when the pen is on the paper at both ends
    if (height[index] !== 0 || height[index + 1] !== 0) {
      finish();
      continue;
    }

    const time = index / SAMPLES_PER_SECOND;
    const style = findStyle(performance, settings, time);

    if (!style) {
      finish();
      continue;
    }

    const dx = x[index + 1] - x[index], dy = y[index + 1] - y[index];
    const length = Math.hypot(dx, dy);
    const direction = length > 1e-9 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 };
    const speed = length * SAMPLES_PER_SECOND;
    const penPressure = Math.max(0, Math.min(1, pressure[index]));
    const width = findWidth(style.medium, style.toolSettings, penPressure, direction, turn?.[index] ?? 0);

    if (!open || open.key !== style.key) {
      finish();
      open = {
        start: time,
        duration: 0,
        points: [{ x: x[index], y: y[index], t: 0, v: speed, p: penPressure, w: width }],
        kind: style.kind,
        ink: style.ink,
        surface,
        key: style.key,
        index: strokes.length,
      };
    }

    open.points.push({ x: x[index + 1], y: y[index + 1], t: time + 1 / SAMPLES_PER_SECOND - open.start, v: speed, p: Math.max(0, Math.min(1, pressure[index + 1])), w: width });
  }

  finish();

  return strokes;
}

/**
 * One pen stroke as a light-ink mark: the stroke's own cropped picture, in CSS and device pixels, with its
 * `origin` on the canvas so the caller can put it back. `view` is pen's {x, y} in mm from the middle of the
 * sheet, at `zoom`; the canvas is `width` by `height` CSS px.
 */
export function markFromPenStroke(stroke, { page, view, width, height, dpr, seed = 0 }) {
  if (!stroke.points.length) {
    return null;
  }

  const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);
  const places = stroke.points.map((p) => ({ ...pageToPixels(p, view, width, height, pixelsPerMillimetre), t: p.t, v: p.v * pixelsPerMillimetre, p: p.p, w: p.w }));
  const widths = stroke.points.map((p) => Math.max(.05, p.w * pixelsPerMillimetre));
  // a band's ink fills the tip's whole width, whatever the pressure
  const widest = Math.max(...widths);
  const narrowest = stroke.kind === "band" ? widest : Math.min(...widths);
  // Keep only the stroke's own picture, with room for its edge, halo and rim. A whole page for every stroke
  // would cost more memory than the drawing is worth.
  const pad = Math.max(widest * .6, 4) + 2;
  const left = Math.min(...places.map((p) => p.x)) - pad, right = Math.max(...places.map((p) => p.x)) + pad;
  const top = Math.min(...places.map((p) => p.y)) - pad, bottom = Math.max(...places.map((p) => p.y)) + pad;
  const points = places.map((p) => ({ x: p.x - left, y: p.y - top, t: p.t, v: p.v, p: p.p, w: p.w * pixelsPerMillimetre }));
  const markSeed = (Math.imul((seed ^ 0x9e3779b9) >>> 0, 2654435761) + Math.imul((stroke.index ?? 0) + 1, 40503)) >>> 0;

  return {
    kind: stroke.kind,
    colour: stroke.ink,
    surface: stroke.surface,
    strokes: [{ points, start: 0, duration: stroke.duration, width: widest, min: narrowest }],
    duration: stroke.duration,
    width: right - left,
    height: bottom - top,
    origin: { x: left, y: top },
    dpr,
    theme: isDarkSurface(stroke.surface) ? "dark" : "light",
    seed: markSeed,
  };
}

/**
 * A recorder for strokes the playground draws live (freehand and calligraphy): each `penDown` is one segment,
 * and consecutive segments of one pen become one stroke.
 */
export function createPenRecorder() {
  let clock = 0;
  let open = null;
  const strokes = [];

  function finish() {
    if (!open) {
      return;
    }

    open.duration = Math.max(open.duration, open.points.at(-1)?.t ?? 0, 1 / SAMPLES_PER_SECOND);
    open.index = strokes.length;
    strokes.push(open);
    open = null;
  }

  function penDown(from, to, seconds, penPressure, toolSettings, medium, turn = 0) {
    if (!medium || !(medium.delivery(toolSettings).fullFilm > 0) || seconds <= 0) {
      return;
    }

    const dx = to.x - from.x, dy = to.y - from.y;
    const length = Math.hypot(dx, dy);
    const direction = length > 1e-9 ? { x: dx / length, y: dy / length } : { x: 1, y: 0 };
    const pressure = Math.max(0, Math.min(1, penPressure));
    const kind = medium === highlighter ? "band" : "stroke";
    const ink = kind === "band" ? toolSettings.highlightColor : toolSettings.inkColor;
    const key = [medium.id, kind, ink, toolSettings.nibWidth, toolSettings.flex, toolSettings.stub, toolSettings.nibAngle, toolSettings.highlightWidth].join("|");
    const width = findWidth(medium, toolSettings, pressure, direction, turn);
    const speed = length / seconds;
    const apart = open ? Math.hypot(open.points.at(-1).x - from.x, open.points.at(-1).y - from.y) : Infinity;

    // a lifted pen (it jumped) or another ink starts another stroke
    if (!open || open.key !== key || apart > .01) {
      finish();
      open = {
        start: clock,
        duration: 0,
        points: [{ x: from.x, y: from.y, t: 0, v: speed, p: pressure, w: width }],
        kind,
        ink,
        surface: surfaceOf(toolSettings),
        key,
        index: strokes.length,
        lastClock: clock,
        wrote: false,
        version: 0,
      };
    }

    // times follow the sheet's clock, so ink written in one go is not held back until the clock catches up
    open.points.push({ x: to.x, y: to.y, t: clock - open.start, v: speed, p: pressure, w: width });
    open.duration = clock - open.start;
    open.lastClock = clock;
    open.wrote = true;
    open.version += 1;
  }

  return {
    penDown,
    finish,
    strokes,
    /** The stroke the pen is still on, or null once it has lifted. */
    get current() {
      return open;
    },
    get clock() {
      return clock;
    },
    advance(seconds) {
      // Whether the pen wrote since the last advance: a long frame during a stroke must not look like a
      // lifted pen, or a laptop's slow frame would cut every stroke into pieces.
      const written = open !== null && open.wrote;

      clock += seconds;

      if (open) {
        open.duration = clock - open.start;
        open.wrote = false;

        // the pen has been off the paper for longer than a frame: the stroke is finished
        if (!written && clock - open.lastClock > .05) {
          finish();
        }
      }
    },
    reset() {
      open = null;
      strokes.length = 0;
      clock = 0;
    },
  };
}
