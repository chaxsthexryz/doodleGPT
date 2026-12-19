import { turnLikeScribe } from "./broad-pen-turning.js";
import { pressLikeCopybook } from "./copybook-pressure.js";
import { chooseCornerReach, fairLine, findCorners, measureAlong } from "./fair-line.js";

// In letter heights. A stem as tall as a small letter gets full weight, as in copperplate.
const FULL_SWELL = 0.8;
const LOOKAHEAD = 0.65;
const SHORTEST_LINE = 0.3;
const SETTLES = 0.05;

function listCorners(points, path) {
  const reach = chooseCornerReach(path.detail, path.length / (points.length - 1));

  return [...new Set([...findCorners(points, reach), ...path.corners])].sort((a, b) => a - b);
}

/** The hand takes a moment to follow, the same before a change as after it. */
function settle(values, along, distance) {
  const settled = [...values];

  for (let index = 1; index < settled.length; index += 1) {
    settled[index] = settled[index - 1] + (settled[index] - settled[index - 1]) * (1 - Math.exp((along[index - 1] - along[index]) / distance));
  }

  for (let index = settled.length - 2; index >= 0; index -= 1) {
    settled[index] = settled[index + 1] + (settled[index] - settled[index + 1]) * (1 - Math.exp((along[index] - along[index + 1]) / distance));
  }

  return settled;
}

/**
 * Writes a line as the handbooks taught: smooth, a pointed nib pressed on the way down, a broad one turned to suit the stroke.
 * Letters only come with a shape, so `pressures` and `turns` are added for each point. Dots stay as they are.
 */
export function writeLikeCalligrapher(path, settings) {
  const { detail, length } = path;

  if (length < detail * SHORTEST_LINE) {
    return path;
  }

  const drawn = Array.from(path.xs, (x, index) => ({ x, y: path.ys[index] }));
  const corners = listCorners(drawn, path);
  const leeway = (detail * settings.calligraphySmoothing) / 100;
  const points = leeway > 0 ? fairLine(drawn, corners, leeway) : drawn;
  const along = measureAlong(points);
  const turning = settings.pen === "fountain-pen" ? settings.calligraphyTurning * settings.stub : 0;
  const view = { lookahead: detail * LOOKAHEAD, fullSwell: detail * FULL_SWELL, slant: settings.slant, fromStart: true, finished: true };
  const pressures = pressLikeCopybook(points, along, corners, settings, view);
  const turns = turnLikeScribe(points, along, corners, settings, view).map((turn) => turn * turning);

  return {
    ...path,
    xs: Float32Array.from(points, ({ x }) => x),
    ys: Float32Array.from(points, ({ y }) => y),
    length: along.at(-1),
    hold: { pressures: settle(pressures, along, detail * SETTLES), turns: settle(turns, along, detail * SETTLES) },
  };
}
