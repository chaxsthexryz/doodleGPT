import { createRandom } from "../random.js";
import { createPenPath } from "./pen-path.js";

/** Sweeps over a few neighbouring words at a time, as someone marking up notes would. */
export function layOutHighlights(words, settings, seed) {
  const random = createRandom(seed + 401);
  const sweeps = [];
  let next = words.length > 4 ? 1 : 0;

  while (next < words.length) {
    const first = words[next];
    const wanted = words.length > 4 ? Math.round(random.between(2, 3.4)) : words.length;
    let last = first;
    let taken = 1;

    while (taken < wanted && words[next + taken]?.line === first.line) {
      last = words[next + taken];
      taken += 1;
    }

    const from = { x: first.left - random.between(0.4, 1.4), y: first.baseline + first.xHeight * random.between(0.48, 0.6) };
    const to = { x: last.right + random.between(0.2, 1.6), y: last.baseline + last.xHeight * random.between(0.48, 0.6) };
    const points = [from];

    for (const share of [0.25, 0.5, 0.75]) {
      points.push({
        x: from.x + (to.x - from.x) * share,
        y: from.y + (to.y - from.y) * share + random.between(-0.05, 0.05) * settings.highlightWidth,
      });
    }

    points.push(to);

    sweeps.push(createPenPath(points, { pressureSeed: seed + next, pauseBefore: 0.3, detail: settings.highlightWidth }));
    next += taken + Math.round(words.length > 20 ? random.between(8, 16) : random.between(2, 4));
  }

  return sweeps;
}
