import { createPenPath } from "../pen-path.js";
import { drawEllipse, drawLine, hideBehind, keepInside } from "./pen-lines.js";

const TWO_PI = Math.PI * 2;

/** The Japanese wave pattern: rows of nested arcs, each row in front of the one above. */
export function drawWaves() {
  const radius = 14;
  const paths = [];
  const rows = 10;

  function findWave(row, column) {
    return { x: column * radius * 2 + (row % 2 === 0 ? 0 : radius), y: 23 - row * radius * 0.5 };
  }

  for (let row = 0; row < rows; row += 1) {
    const columns = row % 2 === 0 ? [-1, 0, 1] : [-2, -1, 0, 1];

    for (const column of columns) {
      const wave = findWave(row, column);
      const inFront = [];

      for (const [across, down] of [[-radius, 1], [radius, 1], [0, 2]]) {
        if (row + down < rows && Math.abs(wave.x + across) <= radius * 3) {
          inFront.push(drawEllipse({ x: wave.x + across, y: wave.y - (down * radius) / 2, across: radius, turn: TWO_PI }));
        }
      }

      for (const share of [1, 0.78, 0.56, 0.34]) {
        const arc = drawEllipse({ ...wave, across: radius * share, from: Math.PI, turn: -Math.PI }, { detail: 9 });

        paths.push(...hideBehind([arc], inFront));
      }
    }
  }

  return paths;
}

/** One endless ribbon that goes over and under itself in turn. */
export function drawKnot() {
  const turns = 3;
  const lobes = 8;
  const halfWidth = 1.9;
  const steps = 1600;

  function centreLine(t) {
    const angle = t * TWO_PI * turns;
    const radius = 27 + 13 * Math.cos((lobes / turns) * angle);

    return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
  }

  function beside(t, across) {
    const here = centreLine(t);
    const ahead = centreLine(t + 1e-4);
    const heading = Math.atan2(ahead.y - here.y, ahead.x - here.x);

    return { x: here.x - Math.sin(heading) * across, y: here.y + Math.cos(heading) * across };
  }

  const crossings = findCrossings(centreLine, steps);
  const passes = [];

  for (const { first, second } of crossings) {
    passes.push({ at: first, other: second }, { at: second, other: first });
  }

  passes.sort((a, b) => a.at - b.at);

  const paths = [];

  for (let index = 0; index < passes.length; index += 2) {
    const start = passes[index];
    const end = passes[(index + 2) % passes.length];
    const until = end.at > start.at ? end.at : end.at + 1;
    const covers = [];

    for (const under of [start, end]) {
      covers.push(outlineRibbon(beside, under.other, halfWidth + 0.7));
    }

    for (const side of [1, -1]) {
      const points = [];

      for (let step = 0; step <= 24; step += 1) {
        points.push(beside(start.at + ((until - start.at) * step) / 24, side * halfWidth));
      }

      paths.push(...hideBehind([createPenPath(points, { pressureSeed: index + 10, detail: 9 })], covers));
    }
  }

  return paths;
}

function outlineRibbon(beside, middle, halfWidth) {
  const points = [];
  const reach = 0.016;

  for (let step = 0; step <= 8; step += 1) {
    points.push(beside(middle - reach + (reach * step) / 4, halfWidth));
  }

  for (let step = 8; step >= 0; step -= 1) {
    points.push(beside(middle - reach + (reach * step) / 4, -halfWidth));
  }

  return createPenPath(points);
}

function findCrossings(curve, steps) {
  const points = [];
  const crossings = [];

  for (let step = 0; step <= steps; step += 1) {
    points.push(curve(step / steps));
  }

  for (let first = 0; first < steps; first += 1) {
    for (let second = first + 2; second < steps; second += 1) {
      const a = points[first];
      const b = points[first + 1];
      const c = points[second];
      const d = points[second + 1];
      const cross = (b.x - a.x) * (d.y - c.y) - (b.y - a.y) * (d.x - c.x);
      const along = ((c.x - a.x) * (d.y - c.y) - (c.y - a.y) * (d.x - c.x)) / cross;
      const over = ((c.x - a.x) * (b.y - a.y) - (c.y - a.y) * (b.x - a.x)) / cross;
      const joinsItself = first === 0 && second === steps - 1;

      if (!joinsItself && along >= 0 && along < 1 && over >= 0 && over < 1) {
        crossings.push({ first: (first + along) / steps, second: (second + over) / steps });
      }
    }
  }

  return crossings;
}

/** A page of the marks used for shading, from light to dark. */
export function drawHatchingSampler(random) {
  const paths = [];
  const size = 25;

  function addStrokes(left, bottom, angle, spacing, curve = 0) {
    const radians = (angle * Math.PI) / 180;
    const strokes = [];

    for (let over = -size; over <= size; over += spacing) {
      const points = [];

      for (let step = 0; step <= 10; step += 1) {
        const along = -size + (step / 10) * size * 2;
        const offset = over + random.normal() * 0.05 + Math.sin((along / size) * Math.PI * 2) * curve;

        points.push({
          x: left + size / 2 + along * Math.cos(radians) - offset * Math.sin(radians),
          y: bottom + size / 2 + along * Math.sin(radians) + offset * Math.cos(radians),
        });
      }

      strokes.push(createPenPath(points, { pressureSeed: Math.round(over * 10) + 500, detail: 8 }));
    }

    return strokes;
  }

  function scribble(left, bottom) {
    const points = [];

    for (let step = 0; step <= 260; step += 1) {
      const row = Math.floor(step / 52);
      const across = (step % 52) / 52;
      const forward = row % 2 === 0 ? across : 1 - across;

      points.push({
        x: left + 2.6 + forward * (size - 5.2) + Math.cos(step * 1.1) * 2,
        y: bottom + size - 3 - (row + across * 0.2) * 4.6 + Math.sin(step * 1.1) * 2.2,
      });
    }

    return [createPenPath(points, { pressureSeed: 77, detail: 3 })];
  }

  const tiles = [
    (left, bottom) => addStrokes(left, bottom, 45, 2.2),
    (left, bottom) => [...addStrokes(left, bottom, 45, 2.2), ...addStrokes(left, bottom, -45, 2.2)],
    (left, bottom) => [...addStrokes(left, bottom, 45, 2), ...addStrokes(left, bottom, -45, 2), ...addStrokes(left, bottom, 0, 2)],
    (left, bottom) => addStrokes(left, bottom, 0, 1.5, 1.2),
    (left, bottom) => addStrokes(left, bottom, 90, 1.5),
    scribble,
    (left, bottom) => {
      const rings = [];

      for (let across = 1.5; across < 18; across += 1.5) {
        rings.push(drawEllipse({ x: left + size / 2, y: bottom + size / 2, across, from: across }));
      }

      return rings;
    },
    (left, bottom) => {
      const weave = [];

      for (let row = 0; row < 5; row += 1) {
        for (let column = 0; column < 5; column += 1) {
          for (let line = 0; line < 4; line += 1) {
            const x = left + column * 5;
            const y = bottom + row * 5;
            const offset = 0.9 + line * 1.1;
            const isUpright = (row + column) % 2 === 0;

            weave.push(
              isUpright
                ? drawLine(`${x + offset},${y + 4.7} ${x + offset},${y + 0.3}`)
                : drawLine(`${x + 0.3},${y + offset} ${x + 4.7},${y + offset}`),
            );
          }
        }
      }

      return weave;
    },
  ];

  for (let index = 0; index < tiles.length; index += 1) {
    const left = -57 + (index % 4) * 29.6;
    const bottom = index < 4 ? 3 : -28;
    const frame = drawLine(
      `${left},${bottom}! ${left},${bottom + size}! ${left + size},${bottom + size}! ${left + size},${bottom}! ${left},${bottom}`,
    );

    paths.push(frame, ...keepInside(tiles[index](left, bottom), frame));
  }

  return paths;
}
