import { hashText } from "../../random.js";
import { createPenPath } from "../pen-path.js";
import { drawEllipse, drawLine, drawLines, mirror, pathFromCurve, readPoints } from "./pen-lines.js";

/**
 * Only the letters these pieces use. Baseline 0, x-height 1. `width` is the step to the next letter, and each string is one
 * stroke, pulled in the order and direction a scribe would.
 */
const ITALIC = {
  a: { width: 0.84, strokes: [".58,.88 .36,.93 .13,.62 .1,.24 .22,.07 .42,.28 .58,.88! .57,.2 .64,.07 .78,.2"] },
  e: { width: 0.68, strokes: [".1,.46 .38,.58 .48,.8 .32,.93 .13,.64 .1,.25 .26,.07 .5,.2"] },
  h: { width: 0.86, strokes: ["0,1.72 .1,1.84! .1,.05", ".1,.45 .28,.82 .46,.93 .56,.76 .55,.2 .63,.07 .78,.2"] },
  k: { width: 0.78, strokes: ["0,1.72 .1,1.84! .1,.05", ".1,.45 .32,.88 .5,.84 .42,.58 .16,.46! .4,.28 .56,.07 .72,.16"] },
  l: { width: 0.4, strokes: ["0,1.72 .1,1.84! .1,.2 .18,.07 .33,.2"] },
  m: { width: 1.28, strokes: ["0,.82 .1,.93! .1,.05", ".1,.45 .28,.82 .44,.93 .53,.76 .53,.05", ".53,.45 .71,.82 .88,.93 .97,.76 .96,.2 1.04,.07 1.19,.2"] },
  o: { width: 0.72, strokes: [".36,.93 .13,.65 .1,.25 .27,.07 .5,.35 .51,.74 .36,.93"] },
  s: { width: 0.6, strokes: [".48,.82 .3,.93 .14,.76 .28,.54 .42,.34 .36,.12 .2,.07 .02,.17"] },
  t: { width: 0.56, strokes: [".16,1.28 .14,.22 .23,.07 .42,.2", "-.06,.93 .42,.93"] },
  w: { width: 1.04, strokes: ["0,.82 .09,.93! .12,.25 .21,.07 .4,.3 .49,.93! .5,.25 .6,.07 .82,.4 .87,.8 .78,.93"] },
  y: { width: 0.8, strokes: ["0,.82 .09,.93! .09,.25 .2,.07 .38,.2 .57,.93! .56,.1 .46,-.6 .16,-.9 -.5,-.86 -1.3,-.6 -2.1,-.8"] },
};

const UNCIAL = {
  a: { width: 1.06, strokes: [".28,.95 .5,.84 .78,.16 .96,.04", ".58,.56 .16,.36 .1,.12 .34,.07 .68,.34"] },
  c: { width: 0.94, strokes: [".8,.86 .5,.97 .16,.76 .07,.42 .24,.08 .54,.03 .82,.2"] },
  e: { width: 0.96, strokes: [".8,.86 .5,.97 .16,.76 .07,.42 .24,.08 .54,.03 .82,.2", ".1,.5 .74,.52"] },
  i: { width: 0.44, strokes: [".14,.97 .14,.03"] },
  m: { width: 1.56, strokes: [".7,.8 .46,.96 .16,.78 .08,.4 .22,.06", ".7,.97 .7,.03", ".7,.8 .96,.96 1.26,.78 1.34,.4 1.2,.06"] },
  n: { width: 1.06, strokes: [".1,.97 .1,.03", ".06,.97 .5,.5 .84,.06", ".86,.97 .86,.03"] },
  o: { width: 1.1, strokes: [".48,.97 .14,.78 .07,.42 .24,.08 .5,.03", ".48,.97 .84,.82 .92,.48 .76,.12 .5,.03"] },
  p: { width: 0.98, strokes: [".14,.97 .14,-.7", ".14,.82 .46,.97 .8,.78 .82,.36 .52,.05 .2,.1"] },
  t: { width: 0.92, strokes: [".0,.88 .1,.95 .76,.95", ".42,.94 .13,.62 .1,.26 .34,.03 .7,.18"] },
  u: { width: 1.04, strokes: [".08,.97 .1,.3 .3,.04 .58,.1 .8,.34", ".8,.97 .8,.18 .94,.04"] },
};

const MINIM = "0,.92! .12,.8! .12,.2! .25,.07";
const BLACKLETTER = {
  a: { width: 0.72, strokes: [".06,.78 .24,.94! .46,.76! .46,.2! .6,.07", ".46,.54! .2,.5! .08,.36! .08,.2! .22,.06! .46,.26"] },
  b: { width: 0.7, strokes: ["0,1.62! .12,1.5! .12,.18! .3,.04", ".14,.72 .34,.94! .5,.78! .5,.22! .3,.04"] },
  c: { width: 0.58, strokes: [".28,.94! .1,.78! .1,.2! .27,.05 .48,.22", ".26,.94! .42,.8"] },
  i: { width: 0.42, strokes: [MINIM, ".06,1.3! .19,1.17"] },
  k: { width: 0.68, strokes: ["0,1.62! .12,1.5! .12,.2! .22,.08", ".14,.64 .34,.94! .48,.78! .18,.5! .42,.38! .42,.2! .56,.06"] },
  l: { width: 0.4, strokes: ["0,1.62! .12,1.5! .12,.2! .25,.07"] },
  n: { width: 0.84, strokes: [MINIM, ".14,.7! .42,.92! .54,.8! .54,.2! .67,.07"] },
};

/**
 * The pen turns as a scribe's does. It is steeper for diagonals, so that the thin ones stay thin, flat at the ends of stems, and nearly upright
 * at the ends of arms. How far it turns was chosen by eye.
 */
const STEM = ".1,1@-28 .1,.75@8 .1,.25@8 .1,0@-28";
const ROMAN = {
  A: { width: 0.86, strokes: [".4,1@18 .13,.25@18 .04,0@-28", ".38,1@12 .68,.25@12 .78,0@-28", ".17,.34 .63,.34"] },
  F: { width: 0.58, strokes: [STEM, ".11,.97@0 .344,.97@0 .5,.97@46", ".1,.53@0 .298,.53@0 .43,.53@46"] },
  I: { width: 0.3, strokes: [STEM] },
  L: { width: 0.6, strokes: [STEM, ".12,.03@0 .372,.03@0 .54,.03@46"] },
  T: { width: 0.8, strokes: ["0,.97@46 .18,.97@0 .54,.97@0 .72,.97@46", ".36,.97@8 .36,.242@8 .36,0@-28"] },
  V: { width: 0.84, strokes: [".04,1@-28 .135,.75@12 .42,0@12", ".42,0@18 .682,.75@18 .77,1@-28"] },
  X: { width: 0.8, strokes: [".06,1@-28 .225,.75@12 .555,.25@12 .72,0@-28", ".7,1@-28 .532,.75@6 .198,.25@6 .03,0@-28"] },
};

const COPPERPLATE = {
  a: { width: 1.06, strokes: ["0,.2 .36,.74 .74,.9! .52,1 .2,.72 .12,.3 .3,0 .56,.25 .78,.98! .76,.25 .88,0 1.06,.2"] },
  h: { width: 1.1, strokes: ["0,.2 .34,1.1 .56,2 .48,2.5 .34,2.4 .3,2 .3,0! .42,.62 .64,1 .8,.78 .8,.25 .92,0 1.1,.2"] },
  k: { width: 1.06, strokes: ["0,.2 .34,1.1 .56,2 .48,2.5 .34,2.4 .3,2 .3,0! .42,.62 .66,1 .76,.8 .62,.58 .38,.5! .64,.4 .72,.12 .86,0 1.06,.2"] },
  n: { width: 1.16, strokes: ["0,.2 .18,.82 .28,1 .36,.82 .36,0! .48,.62 .7,1 .86,.78 .86,.25 .98,0 1.16,.2"] },
  o: { width: 0.94, strokes: ["0,.2 .3,.78 .56,1! .24,.76 .14,.32 .36,0 .68,.3 .74,.74 .54,1 .64,.84 .94,.86"] },
  t: { width: 0.72, strokes: ["-.3,-.1 0,.4 .34,1.6! .34,.25 .48,0 .72,.2"] },
  u: { width: 1.1, strokes: ["0,.86 .2,.8 .36,.98! .34,.25 .5,0 .72,.25 .92,.98! .9,.25 1.06,0 1.4,.1 1.9,.6"] },
  y: { width: 1.1, strokes: ["0,.2 .14,.82 .24,1 .34,.82 .34,.25 .5,0 .74,.3 .88,.98! .88,0 .86,-1 .7,-1.45 .46,-1.2 .62,-.6 1.1,.2"] },
};

function measureLine(text, letters, wordGap) {
  let width = 0;

  for (const character of text) {
    width += character === " " ? wordGap : letters[character].width;
  }

  return width;
}

/** Sets one line about the middle of the page. `xHeight` and `baseline` are in millimetres, `slant` in degrees. */
function letterLine(text, letters, { xHeight, baseline, slant = 0, wordGap = 0.6, joined = false, random }) {
  const lean = Math.tan((slant * Math.PI) / 180);
  const strokes = [];
  let penX = (-measureLine(text, letters, wordGap) * xHeight) / 2;
  let run = [];

  function finishRun() {
    if (run.length > 1) {
      strokes.push(run);
    }

    run = [];
  }

  for (const character of text) {
    if (character === " ") {
      finishRun();
      penX += wordGap * xHeight;
      continue;
    }

    const lift = random.normal() * 0.008;
    const nudge = random.normal() * 0.008;

    for (const source of letters[character].strokes) {
      const placed = [];

      for (const point of readPoints(source)) {
        const y = (point.y + lift) * xHeight;

        placed.push({ x: penX + (point.x + nudge) * xHeight + (y - xHeight / 2) * lean, y: baseline + y, corner: point.corner, turn: point.turn });
      }

      if (joined) {
        // The last point of one letter and the first of the next are the same place.
        run.push(...(run.length > 0 ? placed.slice(1) : placed));
      } else {
        strokes.push(placed);
      }
    }

    penX += letters[character].width * xHeight;
  }

  finishRun();

  const paths = [];

  for (const points of strokes) {
    paths.push(createPenPath(points, { pressureSeed: hashText(`${text}:${paths.length}`), detail: xHeight }));
  }

  return paths;
}

export function drawItalic(random) {
  return [
    ...letterLine("make haste", ITALIC, { xHeight: 12.5, baseline: 7, slant: 7, random }),
    ...letterLine("slowly", ITALIC, { xHeight: 12.5, baseline: -22, slant: 7, random }),
  ];
}

export function drawUncial(random) {
  return [
    ...letterLine("once upon", UNCIAL, { xHeight: 12, baseline: 8, random }),
    ...letterLine("a time", UNCIAL, { xHeight: 12, baseline: -19, random }),
  ];
}

export function drawBlackletter(random) {
  const paths = letterLine("black ink", BLACKLETTER, { xHeight: 19, baseline: -6, wordGap: 0.4, random });

  for (let index = 0; index < 13; index += 1) {
    const x = -48 + index * 8;

    paths.push(drawLine(`${x - 1.6},-20.4 ${x + 1.6},-23.6`));
  }

  return paths;
}

export function drawRomanCapitals(random) {
  return [
    ...letterLine("FIAT", ROMAN, { xHeight: 27, baseline: 5, random }),
    ...letterLine("LVX", ROMAN, { xHeight: 27, baseline: -32, random }),
  ];
}

export function drawCopperplate(random) {
  return [
    ...letterLine("thank you", COPPERPLATE, { xHeight: 11, baseline: -6, slant: 32, wordGap: 0.35, joined: true, random }),
    // The crossbar of the t becomes the flourish above the word, and another one closes it below.
    drawLine("-52,7 -58,12 -54,18 -45,15 -38,9 -28,10 -16,20 2,31 22,32 40,27 50,28 53,35 46,38 40,34 45,28 59,30"),
    drawLine("-56,-36 -42,-31 -37,-23 -44,-18 -50,-23 -44,-30 -24,-32 2,-28 28,-27 46,-25 56,-17"),
  ];
}

export function drawAmpersand() {
  return [
    drawLine(
      "48,-34 36,-30 22,-18 6,0 -8,17 -9,29 0,36 10,31 9,20 -4,9 -20,-2 -28,-15 -22,-29 -6,-34 12,-27 25,-11 31,3 40,8 49,3 46,-6 38,-4",
      { detail: 14 },
    ),
    drawLine("-20,-2 -38,7 -54,3 -56,-9 -47,-14 -41,-7 -47,-1", { detail: 12 }),
  ];
}

/** The character for "forever", which is used to practise all the basic strokes. */
export function drawYong() {
  return drawLines(
    [
      "-6,37 -1,34 4,28.6",
      "-12,18 -4,19.6 4,21.6! 3.4,14 3,-12 2.6,-32! -2,-29.6 -8,-26",
      "-34,3 -24,4.6 -12,8! -16,-5 -24,-17 -37,-27",
      "28,17 22,11 8,3",
      "5,7 12,-8 24,-21 34,-27 43,-28",
    ],
    { detail: 14 },
  );
}

export function drawEnso(random) {
  const start = -2 + random.normal() * 0.1;

  return [
    pathFromCurve(
      (t) => {
        const angle = start - t * 5.95;
        const radius = 33 + Math.sin(t * 5 + 1) * 1.5 - t * 2;

        return { x: Math.cos(angle) * radius * 1.04, y: Math.sin(angle) * radius };
      },
      40,
      { pressureSeed: 12, detail: 24 },
    ),
  ];
}

export function drawScrollwork() {
  const oneSide = [
    drawLine("2,-2 12,10 27,18 43,15 50,4 45,-7 34,-9 27,-2 30,6 38,6 40,0 36,-2.6", { detail: 10 }),
    drawLine("3,4 8,18 20,30 34,32 41,26 37,20 31,22 32,27", { detail: 8 }),
    drawLine("3,-5 10,-16 24,-24 40,-23 48,-28 44,-34 37,-31 40,-26", { detail: 8 }),
    drawLine("1,9 4,20 12,33 20,40 15,40 7,30 1.4,18", { detail: 8 }),
    drawLine("1,-9 6,-20 14,-32 19,-39 12,-37 5,-27 1.4,-17", { detail: 8 }),
    drawLine("49,8 54,15 59,17 57,11 50,5", { detail: 5 }),
    drawLine("48,-6 54,-12 59,-12 55,-7 49,-3", { detail: 5 }),
    drawLine("18,15.6 18,22 22,26 23,21 20,16.6", { detail: 5 }),
    drawLine("19,-21.6 22,-15 28,-12 27,-18 21,-22", { detail: 5 }),
  ];

  return [
    drawEllipse({ x: 0, y: 0, across: 2.2, up: 4, from: Math.PI / 2 }),
    drawLine("0,40 -1.4,30 0,14 1.4,30 0,40"),
    drawLine("0,-12 -1.4,-28 0,-40 1.4,-28 0,-12"),
    ...oneSide,
    ...mirror(oneSide),
  ];
}
