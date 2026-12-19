import { createRandom } from "../random.js";

/**
 * A hand does not run along a curve as if on rails. It aims each stroke at the next bend, misses a little, and starts the next stroke
 * before the last one ends. The line is whatever those strokes add up to, so fast bends flatten and circles do not quite close.
 *
 * Each error is for a hand at looseness 1, a quick one, as a share of the stroke's length. At 0.8 lines and boxes stray about as
 * far as people's do with a stylus: see visual-tests/measure-stylus-shapes.py. Curves are smoother than that, which looked better.
 */
const MISSES_ALONG = 0.03;
const MISSES_ACROSS = 0.022;
// Corners have nothing to steer by but the eye, so boxes come out less square than curves come out smooth.
const CORNER_MISSES = 0.07;
// How much of the last miss is still there at the next bend. The eye corrects the rest.
const KEPT_MISS = 0.4;
// A line strays sideways in waves that fit its length: a bow, an S, then finer ones. In 991 straight edges by 42 people, each wave's size
// was the bow's divided by its number to the power 1.5, within 9%. Slower lines had more of the fine ones.
const BOW = 0.019;
const WAVES = 8;
const FALLOFF = 1.5;
const FALLOFF_WITH_PACE = 0.4;
const ROUNDNESS = 0.25;
// Flat and bulging parts within one bend, as a share of how far it bulges. Straight lines have none.
const LUMPS = [0.038, 0.038, 0.03];
// People stop short of closing a shape about as often as they run past its start.
const CLOSING_SPREAD = 0.1;

// Errors grow in proportion up to this length, then slowly: people's closing gaps are 1.8, 2.2 and 2.6 mm on shapes 15, 30 and 45 mm
// across (Tu 2012), and long pencil lines drift no further than short ones (AlMeraj 2009).
const STEADY_FROM_MM = 30;
const GROWTH_BEYOND = 0.35;

// The eye keeps a line clear of the one beside it, as in a spiral. A stroke's end and its middle may each use this much of the gap.
const SHARE_OF_GAP = 0.2;
const RETRACED_MM = 0.3;
const MOST_PLACES_CHECKED = 240;

function boundedNormal(random) {
  return Math.max(-2, Math.min(2, random.normal()));
}

function chooseFalloff(pace) {
  return Math.max(1.2, Math.min(2, FALLOFF + FALLOFF_WITH_PACE * Math.log(pace)));
}

function lengthForErrors(distance) {
  return distance > STEADY_FROM_MM ? STEADY_FROM_MM * Math.pow(distance / STEADY_FROM_MM, GROWTH_BEYOND) : distance;
}

function isClosed({ xs, ys, length }) {
  const last = xs.length - 1;

  return last >= 19 && Math.hypot(xs[last] - xs[0], ys[last] - ys[0]) <= length * 0.04;
}

/** A curve that goes round many times is no harder to close than one turn of it. */
function lengthAround({ xs, ys, length }) {
  let furthest = 0;

  for (let index = 0; index < xs.length; index += 1) {
    furthest = Math.max(furthest, Math.hypot(xs[index] - xs[0], ys[index] - ys[0]));
  }

  return Math.min(length, furthest * Math.PI);
}

/** Runs a closed path on past its start, or stops it short. Leaves open paths as they are. */
export function closeLoosely(path, looseness, random) {
  const { xs, ys } = path;
  const count = xs.length;

  if (!isClosed(path)) {
    return path;
  }

  const overrun = (boundedNormal(random) * CLOSING_SPREAD * looseness * lengthForErrors(lengthAround(path))) / path.length;
  const turns = turnsSharply(path);
  const extra = Math.round(overrun * (turns ? 0.4 : 1) * (count - 1));
  const newCount = count + extra;
  const newXs = new Float32Array(newCount);
  const newYs = new Float32Array(newCount);

  for (let index = 0; index < newCount; index += 1) {
    const past = index - count + 1;

    if (past <= 0) {
      newXs[index] = xs[index];
      newYs[index] = ys[index];
    } else if (turns) {
      // At the last corner of a box the hand carries straight on.
      newXs[index] = xs[count - 1] + (xs[count - 1] - xs[count - 2]) * past;
      newYs[index] = ys[count - 1] + (ys[count - 1] - ys[count - 2]) * past;
    } else {
      newXs[index] = xs[past];
      newYs[index] = ys[past];
    }
  }

  return {
    ...path,
    endsAtCorner: turns,
    xs: newXs,
    ys: newYs,
    corners: path.corners.filter((corner) => corner < newCount - 1),
    length: (path.length * (newCount - 1)) / (count - 1),
  };
}

/** Looks only at the very ends, so that a narrow loop does not pass for a corner. */
function turnsSharply({ xs, ys }) {
  const last = xs.length - 1;
  const arriving = Math.atan2(ys[last] - ys[last - 1], xs[last] - xs[last - 1]);
  const leaving = Math.atan2(ys[1] - ys[0], xs[1] - xs[0]);

  return Math.cos(arriving - leaving) < 0.7;
}

/** The gap in millimetres from each part of a path to the nearest other part that runs beside it. Crossings do not count. */
function findGaps({ xs, ys, length }) {
  const count = xs.length;
  const step = Math.max(1, Math.ceil(count / MOST_PLACES_CHECKED));
  const spacing = length / Math.max(1, count - 1);
  const places = [];

  for (let index = 0; index < count; index += step) {
    const before = Math.max(0, index - 1);
    const after = Math.min(count - 1, index + 1);
    const size = Math.hypot(xs[after] - xs[before], ys[after] - ys[before]) || 1;

    places.push({ index, x: xs[index], y: ys[index], headingX: (xs[after] - xs[before]) / size, headingY: (ys[after] - ys[before]) / size, gap: Infinity });
  }

  for (const place of places) {
    for (const other of places) {
      const x = other.x - place.x;
      const y = other.y - place.y;
      const gap = Math.hypot(x, y);
      const apartAlongPath = Math.abs(other.index - place.index) * spacing;

      if (gap < RETRACED_MM || gap >= place.gap || apartAlongPath < gap * 1.5) {
        continue;
      }

      const parallel = Math.abs(place.headingX * other.headingX + place.headingY * other.headingY) > 0.8;
      const beside = Math.abs(x * place.headingX + y * place.headingY) < gap * 0.5;

      if (parallel && beside) {
        place.gap = gap;
      }
    }
  }

  return places;
}

function narrowestGap(gaps, first, last) {
  let narrowest = Infinity;

  for (const { index, gap } of gaps) {
    if (index >= first && index <= last) {
      narrowest = Math.min(narrowest, gap);
    }
  }

  return narrowest;
}

/** How far the curve between two points bulges from the straight line joining them. */
function measureBulge({ xs, ys }, first, last) {
  const chordX = xs[last] - xs[first];
  const chordY = ys[last] - ys[first];
  const chord = Math.hypot(chordX, chordY) || 1;
  let most = 0;

  for (let index = first; index <= last; index += 1) {
    most = Math.max(most, Math.abs((ys[index] - ys[first]) * chordX - (xs[index] - xs[first]) * chordY) / chord);
  }

  return most;
}

/** What to multiply an error by to keep it within a limit. */
function shrinkToFit(error, limit) {
  return error > limit ? limit / error : 1;
}

/**
 * Plans where each stroke goes. The boundaries are where one stroke hands over to the next. A path's `mayStray` limits how
 * many millimetres the hand may miss by, for marks that must stay clear of something else on the page.
 */
export function aimStrokes(path, boundaries, { looseness, pace }, random, seed) {
  const { xs, ys } = path;
  const spacing = path.length / Math.max(1, xs.length - 1);
  // Someone who draws one side of a circle too flat tends to draw the other side flat too.
  const habit = boundedNormal(random);
  const falloff = chooseFalloff(pace);
  const fineRandom = createRandom(seed + 907);
  const gaps = findGaps(path);
  const corners = new Set(path.corners);
  const aimed = [];
  let fromX = xs[0];
  let fromY = ys[0];
  let missX = 0;
  let missY = 0;

  for (let index = 1; index < boundaries.length; index += 1) {
    const first = boundaries[index - 1].index;
    const last = boundaries[index].index;

    if (last <= first) {
      continue;
    }

    const strokeLength = (last - first) * spacing;
    const distance = lengthForErrors(strokeLength);
    const steadiness = distance / strokeLength;
    const atCorner = corners.has(last) || (path.endsAtCorner && last === xs.length - 1);
    const reach = Math.min(3, last - first);
    const heading = Math.atan2(ys[last] - ys[last - reach], xs[last] - xs[last - reach]);
    const along = boundedNormal(random) * (atCorner ? CORNER_MISSES : MISSES_ALONG) * looseness * distance;
    const across = boundedNormal(random) * (atCorner ? CORNER_MISSES : MISSES_ACROSS) * looseness * distance;

    missX = missX * KEPT_MISS + Math.cos(heading) * along - Math.sin(heading) * across;
    missY = missY * KEPT_MISS + Math.sin(heading) * along + Math.cos(heading) * across;

    const limit = Math.min(narrowestGap(gaps, first, last) * SHARE_OF_GAP, (path.mayStray ?? Infinity) / 2);
    const keptMiss = shrinkToFit(Math.hypot(missX, missY), limit);

    missX *= keptMiss;
    missY *= keptMiss;

    const toX = xs[last] + missX;
    const toY = ys[last] + missY;

    const rounder = (habit * 0.7 + boundedNormal(random) * 0.7) * ROUNDNESS * looseness * steadiness;
    const waves = [];

    for (let wave = 1; wave <= WAVES; wave += 1) {
      const size = (BOW * looseness * distance) / Math.pow(wave, falloff);

      waves.push(boundedNormal(wave <= 2 ? random : fineRandom) * size);
    }

    const bulge = measureBulge(path, first, last);

    for (const [index, size] of LUMPS.entries()) {
      waves[index + 1] += boundedNormal(random) * size * looseness * steadiness * bulge;
    }

    const bend = Math.abs(rounder) * bulge + Math.abs(waves[0]) + Math.abs(waves[1]) + Math.hypot(...waves.slice(2));
    const keptBend = shrinkToFit(bend, limit);

    aimed.push({
      first,
      last,
      moveX: toX - fromX,
      moveY: toY - fromY,
      roundness: 1 + rounder * keptBend,
      waves: waves.map((size) => size * keptBend),
    });

    fromX = toX;
    fromY = toY;
  }

  return aimed;
}

/** How far a stroke has moved the pen once it has covered `progress` of its length, from 0 to 1. */
export function moveAlongStroke({ xs, ys }, stroke, progress) {
  const { first, last, moveX, moveY } = stroke;
  const { x, y } = moveWithoutErrors({ xs, ys }, stroke, progress);
  const chordX = xs[last] - xs[first];
  const chordY = ys[last] - ys[first];
  const chord = Math.hypot(chordX, chordY);

  if (chord < 1e-4) {
    return { x: x + moveX * progress, y: y + moveY * progress };
  }

  // The part of the curve along the line to its end, and the part that bulges away from it.
  const forward = (x * chordX + y * chordY) / chord;
  const bulge = (y * chordX - x * chordY) / chord;
  let bent = bulge * stroke.roundness;

  // Each sine follows from the two before it, which is quicker than asking for every one.
  const twiceCosine = 2 * Math.cos(Math.PI * progress);
  let previous = 0;
  let sine = Math.sin(Math.PI * progress);

  for (const size of stroke.waves) {
    bent += size * sine;
    [previous, sine] = [sine, twiceCosine * sine - previous];
  }

  const straightX = (forward * chordX - bent * chordY) / chord;
  const straightY = (forward * chordY + bent * chordX) / chord;

  // Shift it steadily on the way, so that it arrives where the hand was aiming.
  return { x: straightX + (moveX - chordX) * progress, y: straightY + (moveY - chordY) * progress };
}

/** The same for a stroke that goes exactly where it was meant to. */
export function moveWithoutErrors({ xs, ys }, { first, last }, progress) {
  const position = first + (last - first) * progress;
  const cell = Math.min(last - 1, Math.floor(position));
  const fraction = position - cell;

  return {
    x: xs[cell] + (xs[cell + 1] - xs[cell]) * fraction - xs[first],
    y: ys[cell] + (ys[cell + 1] - ys[cell]) * fraction - ys[first],
  };
}
