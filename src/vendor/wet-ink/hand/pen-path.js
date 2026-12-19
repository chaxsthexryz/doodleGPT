/**
 * A pen path is one pen-down line: evenly spaced points in millimetres, plus the
 * indexes where the pen turns sharply.
 */
const SAMPLE_SPACING_MM = 0.08;

function appendSplineRun(run, output) {
  if (run.length === 1) {
    output.push({ x: run[0].x, y: run[0].y, turn: run[0].turn });
    return;
  }

  for (let index = 0; index < run.length - 1; index += 1) {
    const start = run[index];
    const end = run[index + 1];
    const before = run[index - 1] ?? { x: 2 * start.x - end.x, y: 2 * start.y - end.y };
    const after = run[index + 2] ?? { x: 2 * end.x - start.x, y: 2 * end.y - start.y };

    // Centripetal spacing keeps tight letter loops from overshooting.
    const gapBefore = Math.max(Math.sqrt(Math.hypot(start.x - before.x, start.y - before.y)), 1e-4);
    const gap = Math.max(Math.sqrt(Math.hypot(end.x - start.x, end.y - start.y)), 1e-4);
    const gapAfter = Math.max(Math.sqrt(Math.hypot(after.x - end.x, after.y - end.y)), 1e-4);

    const tangentStart = {
      x: gap * ((start.x - before.x) / gapBefore - (end.x - before.x) / (gapBefore + gap) + (end.x - start.x) / gap),
      y: gap * ((start.y - before.y) / gapBefore - (end.y - before.y) / (gapBefore + gap) + (end.y - start.y) / gap),
    };
    const tangentEnd = {
      x: gap * ((end.x - start.x) / gap - (after.x - start.x) / (gap + gapAfter) + (after.x - end.x) / gapAfter),
      y: gap * ((end.y - start.y) / gap - (after.y - start.y) / (gap + gapAfter) + (after.y - end.y) / gapAfter),
    };

    const steps = Math.max(4, Math.ceil(Math.hypot(end.x - start.x, end.y - start.y) / (SAMPLE_SPACING_MM * 0.5)));

    for (let step = index === 0 ? 0 : 1; step <= steps; step += 1) {
      const t = step / steps;
      const t2 = t * t;
      const t3 = t2 * t;
      const a = 2 * t3 - 3 * t2 + 1;
      const b = t3 - 2 * t2 + t;
      const c = -2 * t3 + 3 * t2;
      const d = t3 - t2;

      output.push({
        x: a * start.x + b * tangentStart.x + c * end.x + d * tangentEnd.x,
        y: a * start.y + b * tangentStart.y + c * end.y + d * tangentEnd.y,
        turn: step === 0 ? start.turn : step === steps ? end.turn : undefined,
      });
    }
  }
}

/** Points with x, y in millimetres, an optional `corner` flag, and an optional `turn` of the pen in degrees. */
export function createPenPath(controlPoints, options = {}) {
  const dense = [];
  let run = [];

  for (let index = 0; index < controlPoints.length; index += 1) {
    const point = controlPoints[index];
    run.push(point);

    const endsRun = index === controlPoints.length - 1 || (point.corner && run.length > 1);

    if (endsRun) {
      const runPoints = [];
      appendSplineRun(run, runPoints);

      if (dense.length > 0) {
        runPoints.shift();
      }

      dense.push(...runPoints);

      if (dense.length > 0 && point.corner && index < controlPoints.length - 1) {
        dense[dense.length - 1].corner = true;
      }

      run = [point];
    }
  }

  return resamplePath(dense, options);
}

function resamplePath(dense, options) {
  const distances = [0];

  for (let index = 1; index < dense.length; index += 1) {
    const step = Math.hypot(dense[index].x - dense[index - 1].x, dense[index].y - dense[index - 1].y);
    distances.push(distances[index - 1] + step);
  }

  const length = distances[distances.length - 1];
  const count = Math.max(2, Math.ceil(length / SAMPLE_SPACING_MM) + 1);
  const xs = new Float32Array(count);
  const ys = new Float32Array(count);
  const corners = [];
  const turns = [];
  let cursor = 0;

  for (let index = 0; index < count; index += 1) {
    const target = (length * index) / (count - 1);

    while (cursor < distances.length - 2 && distances[cursor + 1] < target) {
      cursor += 1;
    }

    const span = Math.max(distances[cursor + 1] - distances[cursor], 1e-6);
    const fraction = Math.min(1, Math.max(0, (target - distances[cursor]) / span));

    xs[index] = dense[cursor].x + (dense[cursor + 1].x - dense[cursor].x) * fraction;
    ys[index] = dense[cursor].y + (dense[cursor + 1].y - dense[cursor].y) * fraction;
  }

  for (let index = 0; index < dense.length; index += 1) {
    if (dense[index].corner) {
      corners.push(Math.round((distances[index] / Math.max(length, 1e-6)) * (count - 1)));
    }

    if (dense[index].turn !== undefined) {
      turns.push({ at: distances[index] / Math.max(length, 1e-6), turn: dense[index].turn });
    }
  }

  return {
    xs,
    ys,
    length,
    corners,
    // How far the pen is turned from its usual angle, in degrees, at shares of the length.
    turns,
    pauseBefore: options.pauseBefore ?? 0,
    pressureSeed: options.pressureSeed ?? 1,
    detail: options.detail ?? 3,
    // Drawn lines have their own looseness and fluency. Letters, and lines you drew yourself, use the writing hand.
    isDrawing: options.isDrawing ?? false,
    // Settings for this line alone, such as another ink or nib.
    tool: options.tool ?? null,
  };
}
