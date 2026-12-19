import { createPenPath } from "../pen-path.js";
import { drawEllipse, drawLine, drawLines, hatch, hideBehind, keepInside, mirror, pathFromCurve } from "./pen-lines.js";

export function drawKoi(random) {
  function spine(t) {
    return { x: 40 - 74 * t, y: 8 + 12 * Math.sin(t * 5.2 + 0.5) - 8 * t };
  }

  function beside(t, across) {
    const here = spine(t);
    const behind = spine(t + 0.005);
    const heading = Math.atan2(behind.y - here.y, behind.x - here.x);

    return { x: here.x - Math.sin(heading) * across, y: here.y + Math.cos(heading) * across };
  }

  function halfWidth(t) {
    return 11.5 * Math.pow(Math.sin(Math.PI * Math.pow(Math.min(1, t * 0.93 + 0.015), 0.62)), 0.75) + 1.2 * t;
  }

  function drawRays({ root, from, spread, count, reach, curl }) {
    const rays = [];

    for (let ray = 0; ray < count; ray += 1) {
      const direction = from + (spread * ray) / (count - 1);
      const length = reach(ray / (count - 1));

      rays.push(
        createPenPath(
          [
            root,
            { x: root.x + Math.cos(direction) * length * 0.5, y: root.y + Math.sin(direction) * length * 0.5 },
            { x: root.x + Math.cos(direction + curl) * length, y: root.y + Math.sin(direction + curl) * length },
          ],
          { pressureSeed: ray + 40, detail: 8 },
        ),
      );
    }

    return rays;
  }

  const outline = [];

  for (let step = 0; step <= 20; step += 1) {
    outline.push(beside(step / 20, halfWidth(step / 20)));
  }

  for (let step = 20; step >= 0; step -= 1) {
    outline.push(beside(step / 20, -halfWidth(step / 20)));
  }

  outline.push(outline[0]);

  const body = createPenPath(outline, { pressureSeed: 7, detail: 12 });
  const scales = [];

  for (let row = 0; row < 19; row += 1) {
    const t = 0.27 + row * 0.036;
    const width = halfWidth(t);
    const count = Math.max(2, Math.round((width * 2) / 4));
    const size = (width * 2) / count;

    for (let index = 0; index <= count; index += 1) {
      const middle = -width + (index + (row % 2 === 0 ? 0.5 : 0)) * size;

      scales.push(
        pathFromCurve((s) => beside(t + Math.sin(Math.PI * s) * 0.03, middle + (s - 0.5) * size), 5, {
          pressureSeed: row * 10 + index,
          detail: 2.5,
        }),
      );
    }
  }

  const fins = [];

  for (const side of [1, -1]) {
    for (const [t, length, lean] of [[0.25, 17, 0.95], [0.62, 9, 0.8]]) {
      const here = spine(t);
      const behind = spine(t + 0.01);

      fins.push(
        ...drawRays({
          root: beside(t, side * halfWidth(t) * 0.95),
          from: Math.atan2(behind.y - here.y, behind.x - here.x) + side * lean,
          spread: -side * 0.85,
          count: 6,
          reach: (share) => length * (1 - Math.abs(share - 0.4) * 0.35),
          curl: -side * 0.16,
        }),
      );
    }
  }

  fins.push(
    ...drawRays({ root: spine(0.97), from: Math.PI - 0.75, spread: 1.6, count: 13, reach: (share) => 16 + Math.abs(share - 0.5) * 15, curl: 0.2 }),
  );

  const paths = [
    body,
    pathFromCurve((s) => beside(0.2 + Math.sin(Math.PI * s) * 0.04, (s - 0.5) * 1.9 * halfWidth(0.2)), 8, { pressureSeed: 4, detail: 8 }),
  ];

  for (const side of [1, -1]) {
    const eye = beside(0.1, side * halfWidth(0.1) * 0.7);
    const lip = beside(0.01, side * 2);

    paths.push(
      drawEllipse({ ...eye, across: 1.3 }),
      drawEllipse({ ...eye, across: 0.4, turn: 12 }),
      createPenPath([lip, { x: lip.x + 4, y: lip.y + side * 2 }, { x: lip.x + 5, y: lip.y + side * 6 }], { pressureSeed: 5, detail: 5 }),
    );
  }

  paths.push(...keepInside(scales, body), ...hideBehind(fins, [body]));

  for (const [x, y, across, from] of [[38, -26, 17, 0.4], [38, -26, 11, 2.6], [38, -26, 5, 0], [-36, 31, 14, 3.4], [-36, 31, 8, 0.2]]) {
    paths.push(drawEllipse({ x, y, across, up: across * 0.6, from: from + random.normal() * 0.1, turn: 5.2 }));
  }

  return paths;
}

export function drawButterfly() {
  const oneSide = [
    ...drawLines([
      "1.5,8 10,24 26,37 45,40 52,34 50,22 43,10 30,3 14,1 1.6,3",
      "2,6 14,16 28,22 33,17 24,9 3,5",
      "28,22 36,30 45,38",
      "31,21 41,28 50,31",
      "33,18 42,20 49,21",
      "31,15 38,12 43,10.5",
      "26,10 31,7 33,5",
      "18,18 25,28 30,37",
      "9,20 24,31.5 43,35 46,31 44,22 38,12 28,6",
      "1.6,2 14,0 29,0 38,-6 37,-16 31,-22 31,-27 27,-34! 24,-27 16,-27 8,-18 1.4,-4",
      "2,0 12,-3 20,-9 18,-15 10,-11 2,-1",
      "20,-8 28,-5 37,-7",
      "20,-11 28,-12 36,-16",
      "18,-14 24,-19 30,-25",
      "15,-14 18,-20 19,-26",
      "10,-12 11,-17 11,-21",
      "0.6,14.5 4,24 11,33 13,34 12.6,32.6",
    ]),
    drawEllipse({ x: 30, y: -14.5, across: 2.4 }),
    drawEllipse({ x: 30, y: -14.5, across: 0.9, turn: 12 }),
    drawEllipse({ x: 47.4, y: 34.5, across: 1.1 }),
    drawEllipse({ x: 47.6, y: 28, across: 1 }),
    drawEllipse({ x: 46, y: 21, across: 0.9 }),
  ];
  const body = [
    drawLine("0,15 1.8,13.5 1.4,11 2.3,7 1.6,2 1.7,-6 0.9,-16 0,-20 -0.9,-16 -1.7,-6 -1.6,2 -2.3,7 -1.4,11 -1.8,13.5 0,15", { detail: 4 }),
  ];

  for (let ring = 0; ring < 7; ring += 1) {
    body.push(drawLine(`-1.5,${1 - ring * 2.6} 0,${0.3 - ring * 2.6} 1.5,${1 - ring * 2.6}`, { detail: 3 }));
  }

  return [...body, ...oneSide, ...mirror(oneSide)];
}

export function drawOwl(random) {
  const body = drawLine("-16,15 -21,2 -20,-12 -13,-24 0,-28 13,-24 20,-12 21,2 16,15 0,9 -16,15");
  const wing = drawLine("16,14 22,4 23,-9 16,-25! 12,-12 12,2 16,14");
  const wings = [wing, ...mirror([wing])];
  const paths = [drawLine("-15,32 -19,39! -11,36 0,34.5 11,36 19,39! 15,32 18,24 16,14 0,8 -16,14 -18,24 -15,32")];

  for (const side of [1, -1]) {
    const eye = { x: side * 7.6, y: 24 };

    for (const across of [6.4, 3.9, 2, 1.4, 0.7]) {
      paths.push(drawEllipse({ ...eye, across }));
    }

    for (let ray = 0; ray < 18; ray += 1) {
      const angle = (ray / 18) * Math.PI * 2;

      paths.push(
        createPenPath(
          [
            { x: eye.x + Math.cos(angle) * 4.4, y: eye.y + Math.sin(angle) * 4.4 },
            { x: eye.x + Math.cos(angle + 0.1) * 6, y: eye.y + Math.sin(angle + 0.1) * 6 },
          ],
          { pressureSeed: ray, detail: 3 },
        ),
      );
    }
  }

  paths.push(...drawLines(["-1.8,21 0,22.5 1.8,21 0,14.5! -1.8,21", "0,22 0.2,17"], { detail: 4 }));
  paths.push(...hideBehind([body], wings), ...wings);

  const feathers = [];

  for (let row = 0; row < 8; row += 1) {
    for (let column = -4; column <= 4; column += 1) {
      const x = (column + (row % 2) / 2) * 4.4 + random.normal() * 0.2;
      const y = 5.5 - row * 4 + random.normal() * 0.2;

      feathers.push(
        createPenPath([{ x: x - 1.7, y: y + 1 }, { x: x - 1, y: y - 1.6 }, { x: x + 1, y: y - 1.6 }, { x: x + 1.7, y: y + 1 }], {
          pressureSeed: row * 10 + column + 5,
          detail: 3,
        }),
      );
    }
  }

  paths.push(...keepInside(hideBehind(feathers, wings), body));

  const quills = drawLines(["14,9 16,-4 16,-22", "16,11 18.5,-4 17.5,-20", "18,9 21,-3 19.5,-16", "13,3 14.2,-8 15,-19"]);
  const toes = drawLines(
    ["4,-26 3,-28 3.4,-31 4.6,-30 5,-26", "7,-26 6.4,-28 6.8,-31 8,-30 8.2,-25.5", "10,-25 9.6,-27 10,-30 11.2,-29 11.2,-25"],
    { detail: 4 },
  );
  const feet = [...toes, ...mirror(toes)];
  const branch = drawLines([
    "-58,-29 -30,-26 -5,-28 24,-25 58,-27",
    "-57,-33 -28,-31 2,-33.5 28,-30 57,-30",
    "-52,-31 -36,-29 -24,-29.5",
    "20,-28 36,-27.5 50,-29",
  ]);

  paths.push(...quills, ...mirror(quills), ...feet, ...hideBehind(branch, [...feet, body]));
  paths.push(
    ...drawLines([
      "34,-26 40,-20 46,-11",
      "46,-11 41,-14 41,-20 46,-11",
      "42,-18 50,-18 55,-13 48,-13 42,-18",
      "-40,-27.5 -46,-21 -48,-13",
      "-48,-13 -44,-15 -44,-21 -48,-13",
      "-45,-21 -53,-21 -58,-16 -51,-15 -45,-21",
    ]),
    drawEllipse({ x: -42, y: 24, across: 12, from: 1, turn: 6.5 }),
  );

  return paths;
}

export function drawCat(random) {
  const body = drawLine("-9,16 -15,5 -20,-10 -21,-25 -16,-34 0,-36 16,-34 21,-25 20,-10 15,5 9,16 0,12 -9,16");
  const head = drawLine("-13,24 -14.5,38! -6,33 0,33.6 6,33 14.5,38! 13,24 11,16 0,11 -11,16 -13,24");
  const tail = drawLine("19,-28 32,-35 45,-31 47,-20 40,-14 35,-18 38,-23 41.5,-21 39,-27 31,-29 20,-21");
  const features = drawLines(
    [
      "2.6,23.4 5.4,26 8.8,24 5.8,22 2.6,23.4",
      "5.7,25.6 5.1,24 5.7,22.4 6.3,24 5.7,25.6",
      "0,17 2,15.6 4.4,16.6",
      "6,18.5 15,20 24,19.5",
      "6,17.5 15,16.5 24,14",
      "6,16.5 14,13.5 21,9.5",
      "8,33 12.4,35.6 11.6,28",
      "1.5,32 1.4,29",
      "4,31.5 3.8,29",
    ],
    { detail: 4 },
  );
  const legs = drawLines([
    "6,8 7,-8 6,-28",
    "1.2,-6 1,-18 0.8,-29",
    "13,-8 19,-16 17,-27 9,-31",
    "0.6,-31 1,-35 6,-36.4 9,-34 7.6,-30",
    "3.6,-33 3.4,-35.6",
    "6,-33 6,-35.6",
  ]);
  const shade = drawLine("10,14 15,5 20,-10 21,-25 16,-34 14,-33 17,-25 15,-10 10,4 10,14");
  const ground = drawLines(["-52,-34 -36,-34.6 -20,-34.4", "22,-36.6 40,-37 58,-36.4", "-40,-37.4 -28,-37.6 -18,-37.3"]);

  return [
    head,
    ...features,
    ...mirror(features),
    drawLine("-1.5,19.6 1.5,19.6! 0,18! -1.5,19.6", { detail: 3 }),
    drawLine("0,18 0,17"),
    ...hideBehind([body], [head]),
    ...legs,
    ...mirror(legs),
    ...hideBehind([tail], [body]),
    ...hideBehind(hatch(shade, { angle: 35, spacing: 1.3, random }), [head]),
    ...drawLines(["-3,10 -2.7,6.6", "0,9 0,5.6", "3,10 2.7,6.6", "-4,5 -3.6,1.6", "-1,4 -0.9,0.6", "2,4.4 1.8,1", "-2,-1 -1.8,-4.4", "1.4,0 1.3,-3.4"], {
      detail: 3,
    }),
    ...hideBehind(ground, [body, tail]),
  ];
}
