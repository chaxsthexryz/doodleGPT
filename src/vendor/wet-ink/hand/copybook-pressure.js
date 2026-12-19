import { ease } from "./fair-line.js";

/**
 * How a pointed pen was taught to press, from Payson, Dunton and Scribner's Manual of Penmanship (1873): only on the way down, growing and
 * fading gradually, heaviest in the middle, and let go before the turn at the bottom.
 */
const STARTS_PRESSING = 0.05;
const PRESSES_FULLY = 0.95;
// A short downstroke has no room to swell: full weight would make a blot of it.
const FULL_SWELL_MM = 9;
const FADE_AT_TURN = 0.5;
const FADE_AT_END = 0.35;
const LIGHTEST = 0.56;

/** From -1 straight up to 1 straight down, for the step that ends at each point. Down is along the stems of letters that lean by `slant` degrees. */
function findDownwardness(points, along, slant) {
  const lean = (slant * Math.PI) / 180;
  const downwardness = points.map((point, index) => {
    const length = index > 0 ? along[index] - along[index - 1] : 0;

    return length > 0 ? ((points[index - 1].y - point.y) * Math.cos(lean) + (points[index - 1].x - point.x) * Math.sin(lean)) / length : 0;
  });

  downwardness[0] = downwardness[1] ?? 0;

  return downwardness;
}

/**
 * How hard to press at each point. `corners` are indexes where the line turns sharply or ends. An unfinished downstroke is taken to go on, and
 * no fade is longer than `lookahead` in mm, because the pen only learns of a turn when it is that close. Downstrokes of `fullSwell` in mm get full weight.
 */
export function pressLikeCopybook(points, along, corners, { pressure, pressureVariation, stub, calligraphySwell }, { lookahead, finished, fullSwell = FULL_SWELL_MM, slant = 0 }) {
  const downwardness = findDownwardness(points, along, slant);
  const ends = new Set(corners);
  const swells = new Array(points.length).fill(0);
  let start = 0;

  while (start < points.length) {
    if (downwardness[start] <= STARTS_PRESSING) {
      start += 1;
      continue;
    }

    let end = start;

    while (end + 1 < points.length && downwardness[end + 1] > STARTS_PRESSING && (end === start || !ends.has(end))) {
      end += 1;
    }

    const from = along[Math.max(0, start - 1)];
    const length = along[end] - from;
    const fullness = Math.min(1, length / fullSwell);
    const fadeIn = Math.min(lookahead, length * (start <= 1 || ends.has(start - 1) ? FADE_AT_END : FADE_AT_TURN));
    const fadeOut = Math.min(lookahead, length * (ends.has(end) ? FADE_AT_END : FADE_AT_TURN));
    const goesOn = !finished && end === points.length - 1;

    for (let index = start; index <= end; index += 1) {
      const heading = ease((downwardness[index] - STARTS_PRESSING) / (PRESSES_FULLY - STARTS_PRESSING));
      const fading = goesOn ? 1 : ease((along[end] - along[index]) / fadeOut);

      swells[index] = fullness * heading * ease((along[index] - from) / fadeIn) * fading;
    }

    start = end + 1;
  }

  const lightest = pressure * LIGHTEST;
  const heaviest = Math.min(1, pressure * (1 + pressureVariation));

  // A broad pen is pressed evenly: its thick and thin come from its edge.
  const amount = calligraphySwell * (1 - stub);

  return swells.map((swell) => Math.min(1, Math.max(0.04, pressure + amount * (lightest + (heaviest - lightest) * swell - pressure))));
}
