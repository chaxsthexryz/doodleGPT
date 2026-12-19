import { hashText } from "../../random.js";
import { createPenPath } from "../pen-path.js";

const SHORTEST_PIECE_MM = 0.6;

/**
 * Reads "x,y x,y! x,y@20" in millimetres. "!" marks a sharp corner. "@" turns the pen itself by that many degrees from how it is usually held,
 * anticlockwise, and it turns smoothly between the points that say so.
 */
export function readPoints(source) {
  const points = [];

  for (const token of source.trim().split(/\s+/)) {
    const corner = token.endsWith("!");
    const [place, turn] = (corner ? token.slice(0, -1) : token).split("@");
    const [x, y] = place.split(",");

    points.push({ x: Number(x), y: Number(y), corner, turn: turn === undefined ? undefined : Number(turn) });
  }

  return points;
}

export function drawLine(source, options = {}) {
  return createPenPath(readPoints(source), { pressureSeed: hashText(source), detail: 8, ...options });
}

export function drawLines(sources, options = {}) {
  const paths = [];

  for (const source of sources) {
    paths.push(drawLine(source, options));
  }

  return paths;
}

export function pathFromCurve(curve, steps, options) {
  const points = [];

  for (let step = 0; step <= steps; step += 1) {
    points.push(curve(step / steps));
  }

  return createPenPath(points, options);
}

/** Angles are in radians. A turn above 2π overlaps its own start, as a hand does. */
export function drawEllipse({ x, y, across, up = across, from = 0, turn = 6.6 }, options = {}) {
  const steps = Math.max(8, Math.ceil(Math.abs(turn) * 5));

  return pathFromCurve(
    (t) => ({ x: x + Math.cos(from + turn * t) * across, y: y + Math.sin(from + turn * t) * up }),
    steps,
    { pressureSeed: hashText(`${x},${y},${across}`), detail: Math.max(1, Math.min(14, across * 0.7)), ...options },
  );
}

export function mirror(paths) {
  const mirrored = [];

  for (const path of paths) {
    mirrored.push({ ...path, xs: path.xs.map((x) => -x), pressureSeed: path.pressureSeed + 1 });
  }

  return mirrored;
}

function isInside({ xs, ys }, x, y) {
  let inside = false;

  for (let index = 0, previous = xs.length - 1; index < xs.length; previous = index, index += 1) {
    const crosses = ys[index] > y !== ys[previous] > y;

    if (crosses && x < ((xs[previous] - xs[index]) * (y - ys[index])) / (ys[previous] - ys[index]) + xs[index]) {
      inside = !inside;
    }
  }

  return inside;
}

function slicePath(path, from, to) {
  const corners = [];

  for (const corner of path.corners) {
    if (corner > from && corner < to) {
      corners.push(corner - from);
    }
  }

  return {
    ...path,
    xs: path.xs.slice(from, to + 1),
    ys: path.ys.slice(from, to + 1),
    length: (path.length * (to - from)) / (path.xs.length - 1),
    corners,
  };
}

function cutPaths(paths, isVisible) {
  const pieces = [];

  for (const path of paths) {
    const spacing = path.length / (path.xs.length - 1);
    let start = -1;

    for (let index = 0; index <= path.xs.length; index += 1) {
      const visible = index < path.xs.length && isVisible(path.xs[index], path.ys[index]);

      if (visible && start < 0) {
        start = index;
      }

      if (!visible && start >= 0) {
        if ((index - 1 - start) * spacing >= SHORTEST_PIECE_MM) {
          pieces.push(slicePath(path, start, index - 1));
        }

        start = -1;
      }
    }
  }

  return pieces;
}

/** Leaves out what lies behind any of these outlines, which count as closed. */
export function hideBehind(paths, outlines) {
  return cutPaths(paths, (x, y) => !outlines.some((outline) => isInside(outline, x, y)));
}

export function keepInside(paths, outline) {
  return cutPaths(paths, (x, y) => isInside(outline, x, y));
}

/** Draws these lines with their own ink or nib. */
export function drawWith(tool, paths) {
  const changed = [];

  for (const path of paths) {
    changed.push({ ...path, tool });
  }

  return changed;
}

function isNear({ xs, ys }, x, y, distance) {
  for (let index = 0; index < xs.length; index += 3) {
    if (Math.hypot(xs[index] - x, ys[index] - y) < distance) {
      return true;
    }
  }

  return false;
}

/** Parallel strokes that fill an outline. The angle is in degrees. `inset` keeps a broad nib from spilling over the edge. */
export function hatch(outline, { angle, spacing, random, inset = 0 }) {
  const radians = (angle * Math.PI) / 180;
  const alongX = Math.cos(radians);
  const alongY = Math.sin(radians);
  let nearest = Infinity;
  let furthest = -Infinity;
  let lowest = Infinity;
  let highest = -Infinity;

  for (let index = 0; index < outline.xs.length; index += 1) {
    const along = outline.xs[index] * alongX + outline.ys[index] * alongY;
    const over = outline.ys[index] * alongX - outline.xs[index] * alongY;

    nearest = Math.min(nearest, along);
    furthest = Math.max(furthest, along);
    lowest = Math.min(lowest, over);
    highest = Math.max(highest, over);
  }

  const strokes = [];

  for (let over = lowest + spacing / 2; over < highest; over += spacing) {
    const start = over + random.normal() * spacing * 0.12;
    const end = over + random.normal() * spacing * 0.12;

    strokes.push(
      pathFromCurve(
        (t) => {
          const along = nearest + (furthest - nearest) * t;
          const offset = start + (end - start) * t;

          return { x: along * alongX - offset * alongY, y: along * alongY + offset * alongX };
        },
        4,
        { pressureSeed: strokes.length + 300, detail: 10 },
      ),
    );
  }

  const filling = keepInside(strokes, outline);

  return inset > 0 ? cutPaths(filling, (x, y) => !isNear(outline, x, y, inset)) : filling;
}
