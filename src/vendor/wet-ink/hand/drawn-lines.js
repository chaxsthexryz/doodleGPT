/**
 * Remembers where drawn lines were meant to go and where they went. Someone drawing looks at the ink on the page, so a line that should
 * meet an earlier one is aimed at where that one really is.
 */
const REMEMBERED_EVERY_MM = 0.5;
// How far away a line still guides the pen, and how close it must be to decide alone. Chosen by eye: no measurements found.
const SEEN_WITHIN_MM = 6;
const TOUCHING_MM = 0.4;
// Short lines move as a whole. On longer ones, an end with no ink near it goes back to where it was meant to be.
const MOVED_TOGETHER_MM = 20;

function cellOf(x, y) {
  return `${Math.floor(x / SEEN_WITHIN_MM)},${Math.floor(y / SEEN_WITHIN_MM)}`;
}

export class DrawnLines {
  constructor() {
    this.cells = new Map();
  }

  /** `meant` and `drawn` are the same moments of one line, each with xs and ys. */
  remember(meant, drawn) {
    let lastX = Infinity;
    let lastY = Infinity;

    for (let index = 0; index < meant.xs.length; index += 1) {
      const x = meant.xs[index];
      const y = meant.ys[index];
      const isEnd = index === meant.xs.length - 1;

      if (!isEnd && Math.hypot(x - lastX, y - lastY) < REMEMBERED_EVERY_MM) {
        continue;
      }

      const cell = cellOf(x, y);

      if (!this.cells.has(cell)) {
        this.cells.set(cell, []);
      }

      this.cells.get(cell).push({ x, y, missX: drawn.xs[index] - x, missY: drawn.ys[index] - y });
      lastX = x;
      lastY = y;
    }
  }

  /** How far the ink near a point is from where it should be, and how much to trust that, from 0 to 1. Nearer ink counts for more. */
  missNear(x, y) {
    let missX = 0;
    let missY = 0;
    let total = 0;
    let trust = 0;

    for (const stepX of [-SEEN_WITHIN_MM, 0, SEEN_WITHIN_MM]) {
      for (const stepY of [-SEEN_WITHIN_MM, 0, SEEN_WITHIN_MM]) {
        for (const place of this.cells.get(cellOf(x + stepX, y + stepY)) ?? []) {
          const squared = (place.x - x) ** 2 + (place.y - y) ** 2;
          const fade = Math.max(0, 1 - squared / (SEEN_WITHIN_MM * SEEN_WITHIN_MM)) ** 2;
          const weight = fade / (squared + TOUCHING_MM * TOUCHING_MM) ** 2;

          missX += place.missX * weight;
          missY += place.missY * weight;
          total += weight;
          trust = Math.max(trust, fade);
        }
      }
    }

    return total > 0 ? { missX: missX / total, missY: missY / total, trust } : { missX: 0, missY: 0, trust: 0 };
  }

  /**
   * The same path, moved to suit the ink already there. The hand picks new places for the ends and bends, given by `targets`, and
   * draws as smoothly between them as before.
   */
  aimAtInk(path, targets) {
    if (this.cells.size === 0) {
      return path;
    }

    const spacing = path.length / Math.max(1, path.xs.length - 1);
    const seen = targets.map((index) => ({ at: index * spacing, index, ...this.missNear(path.xs[index], path.ys[index]) }));
    const moves = seen.map((target) => ({ index: target.index, ...chooseMove(target, seen) }));
    const xs = Float32Array.from(path.xs);
    const ys = Float32Array.from(path.ys);
    let next = 1;

    for (let index = 0; index < xs.length; index += 1) {
      while (next < moves.length - 1 && moves[next].index < index) {
        next += 1;
      }

      const from = moves[next - 1];
      const to = moves[next];
      const share = (index - from.index) / Math.max(1, to.index - from.index);

      xs[index] += from.x + (to.x - from.x) * share;
      ys[index] += from.y + (to.y - from.y) * share;
    }

    return { ...path, xs, ys };
  }
}

/** Trusts the ink beside a target first, then what the line's other targets go by. */
function chooseMove(target, seen) {
  let x = 0;
  let y = 0;
  let total = 0;
  let trust = 0;

  for (const other of seen) {
    const weight = other.trust * Math.exp(-Math.abs(other.at - target.at) / MOVED_TOGETHER_MM);

    if (other !== target && weight > 0) {
      x += other.missX * weight;
      y += other.missY * weight;
      total += weight;
      trust = Math.max(trust, weight);
    }
  }

  const borrowed = total > 0 ? ((1 - target.trust) * trust) / total : 0;

  return { x: target.missX * target.trust + x * borrowed, y: target.missY * target.trust + y * borrowed };
}
