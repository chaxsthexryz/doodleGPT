import { ease } from "./fair-line.js";

/**
 * How a broad pen is turned along a line, after Johnston's Writing & Illuminating, & Lettering (1906): steeper for diagonals, so that they do not
 * look heavy, and turned to finish the ends. Curves keep the usual angle. How far it turns is ours, from the Roman capitals example.
 */
const RISING_DIAGONAL = 18;
const FALLING_DIAGONAL = 12;
// The stroke down the middle of a z is made flatter, or it would be thin.
const Z_DIAGONAL = -10;
const ARM_END = 46;
const END_SHARE = 0.25;

const STRAIGHT = { from: 0.975, to: 0.995 };
const DIAGONAL = { from: 25, to: 38 };
const LEVEL = { from: 25, to: 12 };

function rate(value, { from, to }) {
  return ease((value - from) / (to - from));
}

function findIndex(along, index, distance, first, last) {
  let found = index;

  while (distance < 0 && found > first && along[found] > along[index] + distance) {
    found -= 1;
  }

  while (distance > 0 && found < last && along[found] < along[index] + distance) {
    found += 1;
  }

  return found;
}

/** The direction around a point in degrees from level, and how straight the line is there, from 0 to 1. */
function look(points, along, index, reach, first, last) {
  const before = findIndex(along, index, -reach, first, last);
  const after = findIndex(along, index, reach, first, last);
  const x = points[after].x - points[before].x;
  const y = points[after].y - points[before].y;
  const length = along[after] - along[before];

  return { x, y, slope: (Math.atan2(Math.abs(y), Math.abs(x)) * 180) / Math.PI, straightness: length > 0 ? rate(Math.hypot(x, y) / length, STRAIGHT) : 0 };
}

/**
 * Degrees to turn the pen at each point, anticlockwise from how it is usually held. `corners` are indexes where the line turns sharply or ends.
 * The end of an unfinished line is not known yet.
 */
export function turnLikeScribe(points, along, corners, { nibAngle }, { lookahead, fromStart, finished }) {
  const lastIndex = points.length - 1;
  const bounds = [...new Set([0, ...corners, lastIndex])].sort((a, b) => a - b);
  const turns = new Array(points.length).fill(0);
  let cameFromLevel = false;

  for (let piece = 1; piece < bounds.length; piece += 1) {
    const first = bounds[piece - 1];
    const last = bounds[piece];
    const length = along[last] - along[first];
    const reach = Math.min(lookahead / 2, length / 2);
    const fade = Math.min(lookahead, length * END_SHARE);
    let level = 0;

    for (let index = first; index <= last; index += 1) {
      const { x, y, slope, straightness } = look(points, along, index, reach, first, last);
      const rising = x * y > 0;
      const isZ = cameFromLevel && rising && y < 0;
      const diagonal = rate(slope, DIAGONAL) * (1 - rate(90 - slope, { from: 25, to: 12 }));
      const turned = diagonal * (isZ ? Z_DIAGONAL : rising ? RISING_DIAGONAL : FALLING_DIAGONAL);

      const toStart = first === 0 && fromStart ? 1 - ease((along[index] - along[first]) / fade) : 0;
      const toEnd = last === lastIndex && finished ? 1 - ease((along[last] - along[index]) / fade) : 0;
      const isLevel = rate(slope, LEVEL);
      // Level edges for the ends of stems, and nearly upright ones for the ends of arms.
      const ending = isLevel * ARM_END - (1 - isLevel) * nibAngle;
      const atEnd = Math.max(toStart * (1 - isLevel), toEnd);

      turns[index] = straightness * (turned + (ending - turned) * atEnd);
      level += isLevel * straightness;
    }

    cameFromLevel = level > (last - first) / 2;
  }

  return turns;
}
