/**
 * Redraws a finished line as the smoothest one that stays close to it. Boat builders call this fairing a curve.
 * Everything is in mm, with y pointing up.
 */
const SPACING_SHARE = 1 / 90;
const FINEST_SPACING_MM = 0.06;
const COARSEST_SPACING_MM = 0.4;

// A corner turns this far, in radians, within a short stretch. Anything rounder is a bend, and can be moved.
const CORNER_TURN = 1.3;
const CORNER_SHARE = 0.04;

// A hand or mouse often jerks as it lands or lifts, which leaves a tiny hook.
const HOOK_SHARE = 0.12;

const ROUNDS = 40;
const STIFFNESS = 2e7;
/** Far stronger than the stiffness, so the point stays where it is. */
const PINNED = 1e11;

/** From 0 to 1, starting and stopping gently. */
export function ease(value) {
  const share = Math.min(1, Math.max(0, value));

  return share * share * (3 - 2 * share);
}

/** How far along the line each point is. */
export function measureAlong(points) {
  const along = [0];

  for (let index = 1; index < points.length; index += 1) {
    along.push(along[index - 1] + Math.hypot(points[index].x - points[index - 1].x, points[index].y - points[index - 1].y));
  }

  return along;
}

/** The shorter side of a long word is the height of its letters, which is the size that matters. */
export function measureSize({ left, right, bottom, top }) {
  const width = right - left;
  const height = top - bottom;

  return Math.max(Math.min(width, height), Math.max(width, height) * 0.3);
}

function turnBetween(a, b, c) {
  const inX = b.x - a.x;
  const inY = b.y - a.y;
  const outX = c.x - b.x;
  const outY = c.y - b.y;

  return Math.atan2(inX * outY - inY * outX, inX * outX + inY * outY);
}

/** Indexes where the line turns sharply, with both ends. */
export function findCorners(points, reach) {
  const sharpness = points.map((point, index) => {
    if (index < reach || index >= points.length - reach) {
      return 0;
    }

    const near = Math.abs(turnBetween(points[index - reach], point, points[index + reach]));
    const wide = Math.min(reach * 2, index, points.length - 1 - index);
    const far = Math.abs(turnBetween(points[index - wide], point, points[index + wide]));

    // On a round bend the turn grows with the stretch looked at. At a corner it is all there already.
    return far > near * 1.45 ? 0 : near;
  });
  const corners = [0];

  for (let index = reach; index < points.length - reach; index += 1) {
    const around = sharpness.slice(index - reach, index + reach + 1);

    if (sharpness[index] > CORNER_TURN && sharpness[index] === Math.max(...around) && index - corners.at(-1) >= reach) {
      corners.push(index);
    }
  }

  corners.push(points.length - 1);

  return corners;
}

/** A hook at the start or end is left out, so the line starts or ends at the corner next to it. */
export function dropHooks(corners, longest, { start, end }) {
  const kept = [...corners];

  if (start && kept.length > 2 && kept[1] - kept[0] < longest) {
    kept.shift();
  }

  if (end && kept.length > 2 && kept.at(-1) - kept.at(-2) < longest) {
    kept.pop();
  }

  return kept;
}

/** Solves for the line with the least change in bend, where each point is held to its place by its weight. */
function relax(points, weights, stiffness) {
  const count = points.length;
  const third = [-1, 3, -3, 1];
  const bands = Array.from({ length: 4 }, () => new Float64Array(count));

  for (let index = 0; index < count; index += 1) {
    bands[0][index] = weights[index];
  }

  for (let start = 0; start + 3 < count; start += 1) {
    for (let row = 0; row < 4; row += 1) {
      for (let column = 0; column <= row; column += 1) {
        bands[row - column][start + row] += stiffness * third[row] * third[column];
      }
    }
  }

  const xs = points.map((point, index) => point.x * weights[index]);
  const ys = points.map((point, index) => point.y * weights[index]);

  // Banded Cholesky: bands[k][i] becomes row i, k places left of the diagonal.
  for (let row = 0; row < count; row += 1) {
    for (let back = Math.min(3, row); back >= 0; back -= 1) {
      const column = row - back;
      let sum = bands[back][row];

      for (let further = back + 1; further <= Math.min(3, row); further += 1) {
        sum -= bands[further][row] * (further - back <= column ? bands[further - back][column] : 0);
      }

      bands[back][row] = back === 0 ? Math.sqrt(Math.max(sum, 1e-12)) : sum / bands[0][column];
    }

    for (let back = 1; back <= Math.min(3, row); back += 1) {
      xs[row] -= bands[back][row] * xs[row - back];
      ys[row] -= bands[back][row] * ys[row - back];
    }

    xs[row] /= bands[0][row];
    ys[row] /= bands[0][row];
  }

  for (let row = count - 1; row >= 0; row -= 1) {
    for (let ahead = 1; ahead <= 3 && row + ahead < count; ahead += 1) {
      xs[row] -= bands[ahead][row + ahead] * xs[row + ahead];
      ys[row] -= bands[ahead][row + ahead] * ys[row + ahead];
    }

    xs[row] /= bands[0][row];
    ys[row] /= bands[0][row];
  }

  return points.map((_, index) => ({ x: xs[index], y: ys[index] }));
}

/** Pulls harder, round by round, only where the smooth line has strayed too far. Both ends stay put. */
function fairPiece(points, leeway) {
  if (points.length < 5) {
    return points;
  }

  const weights = new Float64Array(points.length).fill(1);
  let faired = points;

  weights[0] = PINNED;
  weights[points.length - 1] = PINNED;

  for (let round = 0; round < ROUNDS; round += 1) {
    faired = relax(points, weights, STIFFNESS);

    let furthest = 0;

    for (let index = 1; index < points.length - 1; index += 1) {
      const strayed = Math.hypot(faired[index].x - points[index].x, faired[index].y - points[index].y) / leeway;

      furthest = Math.max(furthest, strayed);
      weights[index] *= strayed > 1 ? Math.min(8, strayed ** 2) : 1;
    }

    if (furthest < 1.05) {
      break;
    }
  }

  return faired;
}

export function chooseSpacing(size) {
  return Math.min(COARSEST_SPACING_MM, Math.max(FINEST_SPACING_MM, size * SPACING_SHARE));
}

/** How many points either side show whether a place is a corner. */
export function chooseCornerReach(size, spacing) {
  return Math.max(2, Math.round((size * CORNER_SHARE) / spacing));
}

export function chooseLongestHook(size, spacing) {
  return (size * HOOK_SHARE) / spacing;
}

/** Smooths evenly spaced points between `corners`, which include both ends. `leeway` is how far the line may move, in mm. */
export function fairLine(points, corners, leeway) {
  const faired = [points[corners[0]]];

  for (let index = 1; index < corners.length; index += 1) {
    faired.push(...fairPiece(points.slice(corners[index - 1], corners[index] + 1), leeway).slice(1));
  }

  return faired;
}
