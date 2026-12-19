import { createPenPath } from "../pen-path.js";
import { drawEllipse, drawLine, drawLines, hatch, hideBehind, keepInside } from "./pen-lines.js";

const TWO_PI = Math.PI * 2;

const GABLES = {
  step(left, right, top) {
    const step = (right - left) / 7;

    return `${left},${top}! ${left + step},${top}! ${left + step},${top + 3}! ${left + step * 2},${top + 3}! ${left + step * 2},${top + 6}! ${left + step * 3},${top + 6}! ${left + step * 3},${top + 9}! ${right - step * 3},${top + 9}! ${right - step * 3},${top + 6}! ${right - step * 2},${top + 6}! ${right - step * 2},${top + 3}! ${right - step},${top + 3}! ${right - step},${top}! ${right},${top}!`;
  },
  bell(left, right, top) {
    const middle = (left + right) / 2;

    return `${left},${top}! ${left + 2.4},${top + 2} ${left + 3.4},${top + 6}! ${middle - 2},${top + 8} ${middle},${top + 10} ${middle + 2},${top + 8} ${right - 3.4},${top + 6}! ${right - 2.4},${top + 2} ${right},${top}!`;
  },
  point(left, right, top) {
    return `${left},${top}! ${(left + right) / 2},${top + 10}! ${right},${top}!`;
  },
  flat(left, right, top) {
    return `${left - 0.8},${top}! ${left - 0.8},${top + 2}! ${right + 0.8},${top + 2}! ${right + 0.8},${top}! ${right},${top}!`;
  },
};

export function drawCanalHouses(random) {
  const paths = [];
  const ground = -20;
  const shapes = ["step", "bell", "point", "flat", "bell", "step", "point"];
  let left = -57;

  for (const shape of shapes) {
    const width = random.between(14.6, 17);
    const right = left + width;
    const top = ground + random.between(37, 46);
    const floors = 4;
    const floorHeight = (top - ground - 3) / floors;
    const windowWidth = (width - 5) / 3;

    paths.push(drawLine(`${left},${ground} ${left},${top}! ${GABLES[shape](left, right, top)} ${right},${ground}`));
    paths.push(drawLine(`${left + 0.6},${top - 0.4} ${right - 0.6},${top - 0.2}`));

    if (shape !== "flat") {
      paths.push(drawEllipse({ x: (left + right) / 2, y: top + 3.4, across: 1.1 }));
    }

    for (let floor = 0; floor < floors; floor += 1) {
      const base = ground + floor * floorHeight + 1.8;
      const height = floorHeight * (0.74 - floor * 0.05);

      for (let column = 0; column < 3; column += 1) {
        const x = left + 1.3 + column * (windowWidth + 1.2);
        const isDoor = floor === 0 && column === 1;
        const foot = isDoor ? ground : base;

        paths.push(
          drawLine(
            `${x},${foot} ${x},${base + height}! ${x + windowWidth},${base + height + 0.1}! ${x + windowWidth},${foot}! ${x},${foot}`,
            { detail: 4 },
          ),
        );

        if (isDoor) {
          paths.push(drawEllipse({ x: x + windowWidth * 0.8, y: base + height * 0.4, across: 0.25 }));
        } else {
          paths.push(drawLine(`${x + windowWidth / 2},${base + height} ${x + windowWidth / 2 + 0.1},${base}`));
        }
      }
    }

    left = right;
  }

  paths.push(drawLine(`-60,${ground - 0.6} 0,${ground - 0.9} 60,${ground - 0.5}`, { detail: 20 }));
  paths.push(drawLine(`-60,${ground - 3} 0,${ground - 3.2} 60,${ground - 2.9}`, { detail: 20 }));

  // Reflections loosen as they come nearer.
  for (let row = 0; row < 6; row += 1) {
    const y = ground - 6 - row * 2.7;

    for (let index = 0; index < 8 - row; index += 1) {
      const x = -54 + ((index + random.between(0.1, 0.8)) / (8 - row)) * 104;
      const length = random.between(4, 8) + row;
      const points = [];

      for (let bump = 0; bump <= 5; bump += 1) {
        points.push({ x: Math.min(60, x + (length * bump) / 5), y: y + (bump % 2 === 0 ? 0 : 0.35 + row * 0.1) });
      }

      paths.push(createPenPath(points, { pressureSeed: row * 10 + index, detail: 3 }));
    }
  }

  return paths;
}

export function drawLighthouse(random) {
  const tower = drawLine("-29,-18 -25,20! -13,20! -9,-18! -29,-18");
  const rocks = drawLine("-58,-27 -50,-20 -42,-21! -36,-15 -29,-17! -20,-19 -9,-17! -3,-21 4,-20! 10,-27 18,-29 -20,-32 -58,-27");
  const paths = [tower];

  for (const [low, high] of [[-8, 1], [10, 18]]) {
    const inset = (height) => ((height + 18) / 38) * 4;
    const band = drawLine(
      `${-29 + inset(low)},${low}! ${-29 + inset(high)},${high}! ${-9 - inset(high)},${high}! ${-9 - inset(low)},${low}! ${-29 + inset(low)},${low}`,
    );

    paths.push(band, ...hatch(band, { angle: 82, spacing: 0.9, random }));
  }

  paths.push(
    ...drawLines([
      "-27.5,20 -27.5,22! -10.5,22! -10.5,20! -27.5,20",
      "-27,22 -27,25! -11,25.2! -11,22",
      "-23.4,22 -23.4,25",
      "-14.6,22 -14.6,25",
      "-23,25 -23,32! -15,32! -15,25",
      "-20.4,25 -20.4,32",
      "-17.6,25 -17.6,32",
      "-24.6,32 -19,38! -13.4,32! -24.6,32",
      "-19,38 -19,41.5",
      "-21.4,-18 -21.4,-12.4 -19,-11 -16.6,-12.4 -16.6,-18",
      "-20,4 -20,7.4! -18,7.4! -18,4! -20,4",
    ]),
  );

  for (const [from, to] of [["-12,30", "54,40"], ["-12,29", "56,31"], ["-12,28", "54,21"], ["-26,30", "-58,36"], ["-26,28.6", "-58,27"]]) {
    paths.push(drawLine(`${from} ${to}`, { detail: 20 }));
  }

  paths.push(rocks);
  paths.push(...drawLines(["-42,-21 -40,-25 -43,-28", "-29,-17 -26,-23 -30,-28", "-9,-17 -10,-23 -6,-28", "4,-20 3,-24 7,-28"]));
  paths.push(...hatch(drawLine("-3,-21 4,-20! 10,-27 -4,-29 -3,-21"), { angle: -50, spacing: 1.2, random }));

  const sea = [drawLine("-60,-14 0,-14.2 60,-14", { detail: 20 })];

  for (let row = 0; row < 8; row += 1) {
    const y = -17 - row * 3.2;

    for (let index = 0; index < 4; index += 1) {
      const x = -58 + index * 30 + random.between(0, 12);
      const length = random.between(9, 15) + row;

      sea.push(drawLine(`${x},${y} ${x + length * 0.3},${y + 1.1} ${x + length * 0.6},${y - 0.2} ${Math.min(60, x + length)},${y + 0.7}`));
    }
  }

  paths.push(...hideBehind(sea, [rocks, tower]));
  paths.push(...drawLines(["20,8 23,11 25.4,8.4! 28,11.4 31.4,9", "36,0 38.4,2.4 40.2,0.4! 42.4,2.6 45,0.8", "42,12 44,14 45.6,12.4! 47.4,14.2 49.6,12.8"], { detail: 4 }));

  return paths;
}

export function drawSailingBoat(random) {
  const hull = drawLine("-34,-17 -20,-19 8,-19 34,-13! 27,-22 18,-29 -24,-29 -31,-24 -34,-17");
  const mainsail = drawLine("-1,38 -10,22 -23,2 -32,-11! -16,-13.4 -1.4,-12! -1,38");
  const jib = drawLine("1.6,36 12,20 24,1 33,-11! 20,-9.6 5,-12! 4,10 1.6,36");
  const paths = [
    ...drawLines(["0,-18 0.4,12 0.2,42", "0.2,42 -4,40.6 -9,42 -9,39 -4,37.8 0.2,39", "0.6,37 18,12 34,-12.6", "-1,-14 -17,-15.4 -33,-13"]),
    mainsail,
    jib,
    ...keepInside(
      drawLines(["-40,-4 -18,-7 2,-5", "-34,5 -14,2 2,4", "-26,14 -10,12 2,13", "-18,24 -8,21 2,22"]),
      mainsail,
    ),
    ...keepInside(drawLines(["0,-2 14,-4 34,-1", "0,10 10,8 28,12", "0,21 8,19 20,23"]), jib),
    hull,
    drawLine("-33,-19.6 -18,-21.4 8,-21.4 31,-16"),
    ...hatch(drawLine("-30,-23 0,-24 26,-23 18,-29 -24,-29 -30,-23"), { angle: 4, spacing: 1.3, random }),
  ];

  for (let row = 0; row < 5; row += 1) {
    const y = -29.5 - row * 3;
    const reach = 58 - row * 5;
    const points = [];

    for (let step = 0; step <= 22; step += 1) {
      const x = -reach + (step / 22) * reach * 2;
      const isCrest = step % 2 === 1;

      points.push({ x, y: y + (isCrest ? 1.5 : 0) + random.normal() * 0.2 });
    }

    paths.push(createPenPath(points, { pressureSeed: row + 4, detail: 6 }));
  }

  paths.push(
    drawEllipse({ x: 44, y: 28, across: 7, from: 1 }),
    ...drawLines(["-50,24 -47,27 -44.6,24.4! -42,27.4 -38.6,25", "-40,33 -37.6,35.4 -35.8,33.4! -33.6,35.6 -31,33.8"], { detail: 4 }),
  );

  return paths;
}

export function drawTeacup(random) {
  const cup = drawLine("-26,10 -25,-4 -17,-18 -8,-23 8,-23 17,-18 25,-4 26,10 -26,10");
  const shade = drawLine("25.4,6 24.4,-5 17,-18 8,-23 0,-23 9,-17 15,-6 17,3 25.4,6");
  const rim = drawEllipse({ x: 0, y: 10, across: 26, up: 6.4, from: 2 });
  const saucer = [
    drawEllipse({ x: 0, y: -24, across: 46, up: 9.6, from: 2.6 }),
    drawEllipse({ x: 0, y: -23.4, across: 31, up: 5.6, from: 2.4 }),
    drawEllipse({ x: 0, y: -26.4, across: 45, up: 9.8, from: Math.PI + 0.1, turn: Math.PI - 0.2 }),
  ];
  const steam = ["-9,18 -13,24 -6,30 -10,37 -7,42", "0,17 -4,23 4,29 0,36 4,41", "10,18 6,24 13,30 9,36 12,40"];

  return [
    rim,
    drawEllipse({ x: 0, y: 8.4, across: 22.6, up: 4.4, from: 2 }),
    drawLine("-26,10 -25,-4 -17,-18 -8,-23 8,-23 17,-18 25,-4 26,10"),
    ...drawLines(["25.6,5 33,8 40,4 39,-5 30,-12 20.6,-13", "25,1 32,4 36,1.4 35,-4 29,-8.6 22.4,-9.4"]),
    ...hideBehind(saucer, [cup]),
    ...hideBehind(hatch(shade, { angle: 58, spacing: 1.35, random }), [rim]),
    ...hideBehind(hatch(shade, { angle: -35, spacing: 1.6, random }), [rim]),
    ...drawLines(steam, { detail: 10 }),
    ...hatch(drawLine("10,-34 40,-36 58,-32 48,-27 44,-30 30,-33 10,-34"), { angle: 3, spacing: 1.1, random }),
    ...drawLines(["-25.6,1 -18,-3.4 -4,-5.4 12,-4.2", "-25.2,-2 -17,-6.2 -3,-8.2 12,-7.2"]),
  ];
}

export function drawFace() {
  // The first line runs from the forehead to the shoulder without lifting the pen.
  return [
    drawLine(
      "-30,20 -24,34 -6,41 12,37 20,26 18,15 20,11 17.6,9.4 22,2 26,-5 23,-8 18.6,-7.4 21.4,-10.6 24,-12.4 20,-14.4! 23,-16.6 20.4,-19.6 17,-20 19,-24 15,-29.6 6,-28 -4,-22 -10,-12 -13,0 -19,5 -23,0 -20,-7 -14,-6 -16,0 -10,8 -2,14 6,16.6 14,15! 8,12.4 13,9.6 17,11! 13.6,12.4 12,10.4 8,12 2,18 -8,28 -22,24 -30,10 -32,-8 -28,-24 -32,-36 -44,-41 -58,-42",
      { detail: 7 },
    ),
    drawLine("-7,-20 -5,-30 2,-38 18,-42", { detail: 12 }),
  ];
}

export function drawNautilus() {
  const growth = Math.log(3.1) / TWO_PI;
  const centre = { x: 12, y: 9 };
  const end = 0.35;
  const start = end - TWO_PI * 2.9;

  function wall(angle) {
    const radius = 58 * Math.exp(growth * (angle - end));

    return { x: centre.x - Math.cos(angle) * radius, y: centre.y + Math.sin(angle) * radius };
  }

  const spiral = [];

  for (let step = 0; step <= 110; step += 1) {
    spiral.push(wall(start + ((end - start) * step) / 110));
  }

  const paths = [createPenPath(spiral, { pressureSeed: 6, detail: 12 })];
  const opening = end - TWO_PI;

  function drawSeptum(angle, bulge, detail) {
    const outer = wall(angle);
    const inner = wall(angle - TWO_PI);
    const ahead = wall(angle - 0.2);
    const behindX = ahead.x - outer.x;
    const behindY = ahead.y - outer.y;
    const size = Math.hypot(behindX, behindY) || 1;
    const depth = Math.hypot(outer.x - inner.x, outer.y - inner.y) * bulge;

    return createPenPath(
      [
        outer,
        { x: outer.x * 0.7 + inner.x * 0.3 + (behindX / size) * depth, y: outer.y * 0.7 + inner.y * 0.3 + (behindY / size) * depth },
        { x: outer.x * 0.25 + inner.x * 0.75 + (behindX / size) * depth * 0.8, y: outer.y * 0.25 + inner.y * 0.75 + (behindY / size) * depth * 0.8 },
        inner,
      ],
      { pressureSeed: Math.round(angle * 100) + 4000, detail },
    );
  }

  paths.push(drawSeptum(end, -0.12, 12));

  for (let index = 0; index < 30; index += 1) {
    const angle = end - 2 - index * 0.29;

    paths.push(drawSeptum(angle, 0.3, 6));
  }

  // Stripes on the outside of the living chamber.
  for (let index = 0; index < 12; index += 1) {
    const angle = end - 0.14 - index * 0.15;
    const outer = wall(angle);
    const inner = wall(angle - TWO_PI);
    const reach = index % 2 === 0 ? 0.34 : 0.22;

    paths.push(
      createPenPath(
        [
          outer,
          { x: outer.x + (inner.x - outer.x) * reach * 0.5 + 0.6, y: outer.y + (inner.y - outer.y) * reach * 0.5 },
          { x: outer.x + (inner.x - outer.x) * reach, y: outer.y + (inner.y - outer.y) * reach },
        ],
        { pressureSeed: index + Math.round(opening) + 30, detail: 5 },
      ),
    );
  }

  return paths;
}
