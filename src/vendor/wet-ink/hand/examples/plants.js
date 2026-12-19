import { createSmoothNoise } from "../../random.js";
import { createPenPath } from "../pen-path.js";
import { drawEllipse, drawLine, drawLines, pathFromCurve } from "./pen-lines.js";

function growBranch({ x, y, heading, length, bend, seed }) {
  const wander = createSmoothNoise(seed);
  const steps = Math.max(4, Math.round(length / 2.5));
  const points = [{ x, y, heading }];

  for (let step = 1; step <= steps; step += 1) {
    const last = points[points.length - 1];
    const turned = last.heading + bend / steps + wander(step * 0.6) * 0.2;

    points.push({
      x: last.x + (Math.cos(turned) * length) / steps,
      y: last.y + (Math.sin(turned) * length) / steps,
      heading: turned,
    });
  }

  return points;
}

export function drawWinterTree(random, seed) {
  const paths = [];
  const limbs = 9;
  let nextSeed = seed * 100;

  function addShoots(branch, length, depth) {
    const count = depth === 0 ? 6 : 3;

    for (let index = 0; index < count; index += 1) {
      const along = 0.28 + ((index + random.between(0, 0.7)) / count) * 0.7;
      const root = branch[Math.min(branch.length - 1, Math.round(along * (branch.length - 1)))];
      const side = index % 2 === 0 ? 1 : -1;
      const shootLength = length * random.between(0.36, 0.52) * (1.15 - along * 0.5);

      nextSeed += 1;

      const shoot = growBranch({
        x: root.x,
        y: root.y,
        heading: root.heading + side * random.between(0.45, 0.85),
        length: shootLength,
        bend: -side * 0.3,
        seed: nextSeed,
      });

      paths.push(createPenPath(shoot, { pressureSeed: nextSeed, detail: 5 }));

      if (depth === 0) {
        addShoots(shoot, shootLength, 1);
      }
    }
  }

  // Every limb starts at the ground, so together they make the trunk and its bark.
  for (let index = 0; index < limbs; index += 1) {
    const across = index / (limbs - 1) - 0.5;
    const fork = -18 + (0.5 - Math.abs(across)) * 14 + random.normal() * 1.2;
    const length = 43 - Math.abs(across) * 4;

    nextSeed += 1;

    const crown = growBranch({
      x: across * 6 + random.normal() * 0.2,
      y: fork,
      heading: Math.PI / 2 - across * 2.1,
      length,
      bend: across * 0.5,
      seed: nextSeed,
    });
    const trunk = [
      { x: across * 17, y: -40.5 + Math.abs(across) * 1.5 },
      { x: across * 9.5, y: -37 },
      { x: across * 7 + random.normal() * 0.25, y: (fork - 37) / 2 },
    ];

    paths.push(createPenPath([...trunk, ...crown], { pressureSeed: nextSeed, detail: 8, pauseBefore: 0.06 }));
    addShoots(crown, length, 0);
  }

  for (let index = 0; index < 12; index += 1) {
    const x = index < 6 ? -42 + index * 5.5 : 12 + (index - 6) * 5.5;
    const y = -40.5 + random.normal() * 0.6;

    paths.push(createPenPath([{ x, y }, { x: x + 3, y: y + 0.5 }, { x: x + random.between(4, 8), y: y - 0.2 }], { pressureSeed: index, detail: 8 }));
  }

  return paths;
}

export function drawFern(random) {
  function stem(t) {
    return { x: -46 + 98 * t, y: -38 + 78 * Math.sin(t * 1.45) - 14 * t * t * t };
  }

  const paths = [pathFromCurve(stem, 16, { pressureSeed: 3, detail: 10 })];
  const pairs = 16;

  for (let index = 0; index < pairs; index += 1) {
    const along = 0.14 + (index / pairs) * 0.85;
    const root = stem(along);
    const ahead = stem(along + 0.01);
    const heading = Math.atan2(ahead.y - root.y, ahead.x - root.x);
    const length = 22 * Math.pow(Math.sin(Math.PI * Math.pow(along, 0.62)), 0.8) + 1.5;

    for (const side of [1, -1]) {
      const direction = heading + side * (1.12 - along * 0.35) + random.normal() * 0.04;
      const reach = length * random.between(0.92, 1.06);
      const lobes = Math.max(3, Math.round(reach / 2.9));
      const outward = [];
      const back = [];

      function place(forward, across) {
        const drift = across - (side * 0.1 * forward * forward) / reach;

        return {
          x: root.x + Math.cos(direction) * forward - Math.sin(direction) * drift,
          y: root.y + Math.sin(direction) * forward + Math.cos(direction) * drift,
        };
      }

      // Out along one edge and back along the other, one bump for each leaflet.
      for (let lobe = 0; lobe < lobes; lobe += 1) {
        const start = (lobe + 0.15) / lobes;
        const width = (1 - start * 0.85) * Math.min(2.6, reach * 0.18) + 0.3;

        outward.push(place(start * reach, width * 0.2), place((start + 0.45 / lobes) * reach, width), place((start + 0.75 / lobes) * reach, width * 0.8));
        back.unshift(place((start + 0.75 / lobes) * reach, -width * 0.8), place((start + 0.45 / lobes) * reach, -width), place(start * reach, -width * 0.2));
      }

      paths.push(
        createPenPath([{ x: root.x, y: root.y }, ...outward, place(reach * 1.05, 0), ...back], {
          pressureSeed: index * 2 + side + 1,
          detail: 2.5,
        }),
      );
    }
  }

  return paths;
}

function drawSeed(root, direction, length, random, index) {
  const tip = { x: root.x + Math.cos(direction) * length, y: root.y + Math.sin(direction) * length, corner: true };
  const points = [root, tip];

  // One stroke: out along the thread, then each hair of the tuft without lifting.
  for (let hair = 0; hair < 4; hair += 1) {
    const spread = direction + (hair - 1.5) * 0.5 + random.normal() * 0.08;
    const reach = random.between(3.6, 5);

    points.push({ x: tip.x + Math.cos(spread) * reach, y: tip.y + Math.sin(spread) * reach, corner: true }, tip);
  }

  points.pop();

  return createPenPath(points, { pressureSeed: index, detail: 4 });
}

export function drawDandelion(random) {
  const centre = { x: -18, y: 16 };
  const paths = [
    ...drawLines(["-17.2,13 -15,-6 -16,-24 -20,-42", "-18.8,13 -16.6,-6 -17.6,-24 -21.6,-42"]),
    drawEllipse({ ...centre, across: 2.6, up: 2.2 }),
  ];
  const seeds = 46;

  for (let index = 0; index < seeds; index += 1) {
    const direction = (index / seeds) * Math.PI * 2 + random.normal() * 0.04;

    // The wind has already taken the seeds from this side.
    if (Math.abs(direction - 0.45) < 0.34) {
      continue;
    }

    const root = { x: centre.x + Math.cos(direction) * 2.6, y: centre.y + Math.sin(direction) * 2.3 };
    const length = (index % 2 === 1 ? 11 : 18) + random.normal() * 0.7;

    paths.push(drawSeed(root, direction, length, random, index));
  }

  for (const [x, y, lean] of [[16, 20, 0.9], [26, 31, 0.6], [33, 12, 1.1], [42, 25, 0.7], [49, 34, 0.5], [50, 6, 1]]) {
    paths.push(drawSeed({ x, y }, lean + random.normal() * 0.1, 7, random, 80 + x));
  }

  paths.push(
    ...drawLines([
      "-21,-42 -34,-39 -44,-30 -42,-34! -50,-31 -47,-36! -54,-37 -44,-42 -22,-42.5",
      "-20,-42 -6,-40 4,-33 3,-36! 12,-32 10,-36! 18,-37 6,-42 -19,-42.6",
      "-22,-42 -34,-40 -47,-35",
      "-19,-42 -6,-41 10,-36.5",
    ]),
  );

  return paths;
}

/** Dots only. They crowd together where the light does not reach. */
export function drawStippledPear(random) {
  const outline = drawLine("2,27 8,22 11,12 19,0 24,-14 20,-28 8,-36 -6,-36 -18,-28 -22,-14 -17,0 -9,12 -6,22 2,27");
  const dots = [];

  function tryDot(x, y, dark) {
    const gap = 1.25 + (1 - dark) * (1 - dark) * 5;

    if (dots.every((dot) => Math.hypot(dot.x - x, dot.y - y) > gap)) {
      dots.push({ x, y });
    }
  }

  for (let attempt = 0; attempt < 9000; attempt += 1) {
    const edge = Math.floor(random.next() * outline.xs.length);
    const outwards = Math.sqrt(random.next());
    const x = 1 + (outline.xs[edge] - 1) * outwards;
    const y = -12 + (outline.ys[edge] + 12) * outwards;
    const awayFromLight = Math.hypot(x + 9, (y + 9) * 0.8) / 30;

    tryDot(x, y, Math.min(1, Math.max(0.1, awayFromLight * 1.05 - 0.2) + Math.pow(outwards, 14) * 0.35));
  }

  for (let attempt = 0; attempt < 1500; attempt += 1) {
    const angle = random.next() * Math.PI * 2;
    const outwards = Math.sqrt(random.next());

    tryDot(34 + Math.cos(angle) * 21 * outwards, -35 + Math.sin(angle) * 4 * outwards, 0.95 - outwards * 0.6);
  }

  const paths = drawLines([
    "2,26 3,32 7,38 9,38 6,32 4.5,26",
    "5,33 14,39 27,38 36,31 24,27 12,28 5,33",
    "5,33 16,33.5 34,31.5",
  ]);
  let hand = { x: 2, y: 26 };

  // A hand works through neighbouring dots instead of hopping across the page.
  while (dots.length > 0) {
    let nearest = 0;
    let nearestDistance = Infinity;

    for (let index = 0; index < dots.length; index += 1) {
      const distance = Math.hypot(dots[index].x - hand.x, dots[index].y - hand.y);

      if (distance < nearestDistance) {
        nearest = index;
        nearestDistance = distance;
      }
    }

    [hand] = dots.splice(nearest, 1);
    paths.push(createPenPath([hand, { x: hand.x + 0.12, y: hand.y - 0.14 }], { pressureSeed: dots.length, detail: 1 }));
  }

  return paths;
}
