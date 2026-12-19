import { drawEllipse, drawLine, drawLines, drawWith, hatch, hideBehind } from "./pen-lines.js";

const REAR_HUB = { x: -27, y: -23 };
const FRONT_HUB = { x: 27, y: -23 };
const WHEEL_RADIUS = 15.5;
const TOP = Math.PI / 2;

const BODY =
  "10,37 8,31 10,24 7,18 -3,15.5 -17,13 -29,8 -16,3.6 -4,2.2 9,5 17,12 18,20 15.5,27 17,32 20,38 15,41 10,37";

/** A pointed nib only swells going down, so thick lines here are drawn downwards and hairlines upwards. */
function drawWheel(hub) {
  const paths = [
    drawEllipse({ ...hub, across: WHEEL_RADIUS, from: TOP, turn: 6.5 }),
    drawEllipse({ ...hub, across: WHEEL_RADIUS - 1.7, from: TOP, turn: -6.4 }),
    drawEllipse({ ...hub, across: 1.5, from: TOP }),
  ];

  for (let index = 0; index < 14; index += 1) {
    const angle = ((index + 0.5) / 14) * Math.PI * 2;
    const near = { x: hub.x + Math.cos(angle) * 1.6, y: hub.y + Math.sin(angle) * 1.6 };
    const far = { x: hub.x + Math.cos(angle + 0.1) * 13.6, y: hub.y + Math.sin(angle + 0.1) * 13.6 };
    const [from, to] = far.y > near.y ? [near, far] : [far, near];

    paths.push(drawLine(`${from.x},${from.y} ${to.x},${to.y}`));
  }

  return paths;
}

const POUCH = "20,35 32,32.8 44,28.4 53.4,24 43,18.6 33,16 24,17.6 18.4,24 17,32 20,35";
const WASH = { pen: "fountain-pen", stub: 0, flex: 0.2, flow: 0.12, pressure: 0.5, pressureVariation: 0.2, drawingDownstrokes: 0, skipping: 0, strength: 0.7 };

function drawParts() {
  const body = drawLine(BODY);
  const plumes = drawLines([
    "5,15 -4,26 -12,38 -17,42 -18,37 -11,26 2,12",
    "2,15 -10,26 -22,36 -28,38.5 -27,33.5 -17,23 0,11",
    "-1,14 -16,24 -30,31 -37,32 -35,27 -22,19 -2,10",
    "-5,13 -21,20 -37,24 -45,23.5 -42,19 -26,14 -4,9",
    "-9,12 -25,15.5 -41,16.5 -50,14.5 -45,11 -29,9.5 -7,8",
  ]);
  const arm = drawLine("6,14.5 13,13 20,10 25,7.5 21,6 13,6.5 5,9");
  const saddle = drawLine("-17,2.4 -10,2 -2,1.2 -3,-0.4 -9,-0.6 -14,-0.8 -17,2.4");
  const nearLeg = drawLines(["-3,2.4 3,-5 4.6,-12 0,-21 -3.6,-30.4", "-3.6,-30.4 0.6,-31.6 5.4,-34! 0,-33.6 -7,-34.2! -3.6,-30.4"]);
  const farLeg = drawLines(["5,3.4 11,-1 12.6,-4.6 7,-8 2.4,-11", "2.4,-11 6,-12 10,-14! 5,-13.8 -1,-14.4! 2.4,-11"]);
  const front = [body, arm, ...plumes];

  return {
    // Head and bill come first, as a penman would start the bird.
    bill: drawLines([
      "19.5,38.4 31,36 45,30.5 55,25 57,22 54.6,21.6 53.6,24.4",
      "20,35.2 32,32.8 44,28.4 53.6,24.2",
      "17,32 18.4,24 24,17.6 33,16 43,18.6 53.4,24",
      "21.5,30.5 23.5,24.5 28,20.6",
      "26.5,30 29,25 33,21.6",
      "32.5,29 35,25.6 38.4,23",
    ]),
    bird: [
      drawEllipse({ x: 16.4, y: 36.4, across: 1.7, from: TOP }),
      drawEllipse({ x: 16.6, y: 36.4, across: 0.6, from: TOP, turn: 12 }),
      ...drawLines(["12,40 6,43 0,41.6 -3,37.4", "10.6,38.6 5,40 1,37.6 0,34.6", "9.8,36 6,36.4 3.4,34"]),
      drawLine("19.6,38.4 15,41 10.4,37.6 8,31 10,24 6.5,17.6 0,12 -9,8.4 -17,7.6"),
      ...hideBehind([drawLine("16.8,32 15.4,27 18,20 17,12 9,5 -4,2.2 -16,3.6 -28,8")], [arm]),
      ...plumes,
      arm,
      ...drawLines(["10,11.6 16,10.2 22,7.6", "8,10 14,8.4 20,7"]),
      ...hideBehind(drawLines(["-25,10 -36,8 -45,3 -39,2.4 -26,7", "-25,7.4 -34,3 -40,-3 -33,-1 -22,5.4"]), front),
    ],
    legs: [...nearLeg, ...farLeg],
    wheels: [...drawWheel(REAR_HUB), ...drawWheel(FRONT_HUB)],
    frame: [
      saddle,
      ...drawLines([
        "-9,-1 -7,-9 -3,-23",
        "-8,-4 -17,-13 -27,-23",
        "-27,-23 -15,-23.4 -3,-23",
        "-8,-4 4,-2.6 17,-1.4",
        "18,-5 8,-13 -3,-23",
        "16.4,2 18,-5 21,-14 27,-23",
        "17,-1 15.6,4 18,7.6 24,7.6 28,4.6 27,0.6 23.4,0.4 23.6,3",
      ]),
      drawEllipse({ x: -3, y: -23, across: 3.6, from: TOP }),
      ...drawLines(["0.4,-15 -3,-23 -5.4,-34.6", "-9,-35.4 0,-35.2", "-3,-15.4 6,-15.2"]),
    ],
    ground: drawLines([
      "-51.6,-35 -49.4,-37.4 -47,-34.6 -49.6,-30.6 -55,-31 -58,-36 -54,-41.4 -44,-42 -20,-40.4 8,-42 34,-40.6 48,-42.4 57,-39 59.6,-32.6 55,-28 49.4,-30 49.6,-35.4 53.6,-36 54,-33",
    ]),
  };
}

export function drawPelicanOnBicycle() {
  const { bill, bird, legs, wheels, frame, ground } = drawParts();

  return [...bill, ...bird, ...legs, ...frame, ...wheels, ...ground];
}

/** Pale washes first, then the same lines in their own inks. */
export function drawColouredPelicanOnBicycle(random) {
  const { bill, bird, legs, wheels, frame, ground } = drawParts();

  function wash(inkColor, nibWidth, paths) {
    return drawWith({ ...WASH, inkColor, nibWidth }, paths);
  }

  return [
    ...wash("#f6c443", 2.4, hatch(drawLine(POUCH), { angle: -22, spacing: 1.7, random, inset: 1 })),
    ...wash("#f08a3c", 2, drawLines(["21,36.6 32,34 44,29.4 53,25"])),
    ...wash("#f6cdbd", 2.6, hatch(drawLine(BODY), { angle: -60, spacing: 1.8, random, inset: 1.2 })),
    ...wash("#8fd0cf", 3, drawLines(["-15,38 -9,28 0,17.6"])),
    ...wash("#7fbfdc", 3, drawLines(["-25.6,35 -15,25 -3,15"])),
    ...wash("#86a8e0", 3, drawLines(["-34,29 -21,21.6 -6,13.4"])),
    ...wash("#a097dc", 3, drawLines(["-41.4,21.4 -25,17 -9,11.6"])),
    ...wash("#c596cf", 3, drawLines(["-46,13.4 -29,12.4 -12,10.2"])),
    ...wash("#bfdc9a", 3, drawLines(["-46,-41 -20,-39.4 8,-41 34,-39.6 47,-41"])),
    ...drawWith({ inkColor: "#b9481a" }, bill),
    ...drawWith({ inkColor: "#27365e" }, bird),
    ...drawWith({ inkColor: "#d0611f" }, legs),
    ...drawWith({ inkColor: "#c01f35" }, frame),
    ...drawWith({ inkColor: "#2d3a44" }, wheels),
    ...drawWith({ inkColor: "#3d7a45" }, ground),
  ];
}
