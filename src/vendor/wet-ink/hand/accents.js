import { parseStroke } from "./stroke-notation.js";

/** Drawn from the middle of the letter, just above its top. In letter heights, as in letterforms.js. */
const ABOVE = {
  "̀": ["-.2,.5 .12,.1"],
  "́": [".2,.5 -.1,.1"],
  "̂": ["-.25,.1 0,.42! .25,.1"],
  "̃": ["-.3,.15 -.12,.34 .08,.22 .3,.38"],
  "̄": ["-.28,.25 .28,.27"],
  "̆": ["-.25,.42 -.15,.18 .15,.18 .25,.42"],
  "̇": ["0,.26 .03,.2"],
  "̈": ["-.2,.28 -.17,.22", ".18,.28 .21,.22"],
  "̉": ["-.1,.42 .06,.52 .14,.36 0,.22 0,.08"],
  "̊": ["0,.46 -.12,.41 -.17,.28 -.12,.15 0,.1 .12,.15 .17,.28 .12,.41 0,.46"],
  "̋": ["-.02,.5 -.2,.1", ".28,.5 .1,.1"],
  "̌": ["-.25,.42 0,.1! .25,.42"],
};
/** Drawn from the middle of the letter, on the line. */
const BELOW = {
  "̣": ["0,-.28 .03,-.34"],
  "̦": [".04,-.2 .04,-.32 -.06,-.5"],
  "̧": ["0,0 -.04,-.15! .14,-.28 .04,-.45 -.16,-.42"],
  "̨": [".25,.02 .1,-.2 .2,-.4 .36,-.34"],
};
const SLASH = "̸";
const BAR = "̵";
const HORN = "̛";
const CARON = "̌";
const DOTLESS = "dotless";
const STACKED = 0.42;
/** A small o is no wider than this. The rest is the stroke to the next letter. */
const WIDEST_SMALL_LETTER = 0.75;

/** Unicode keeps these whole, though they are written as a letter and a mark. */
const WITH_STROKE = { ø: ["o", SLASH], Ø: ["O", SLASH], ł: ["l", BAR], Ł: ["L", BAR], đ: ["d", BAR], Đ: ["D", BAR], ı: ["i", DOTLESS] };

/** "é" as the letter "e" and its marks. */
export function splitAccents(character) {
  const [letter, ...marks] = WITH_STROKE[character] ?? [...character.normalize("NFD")];

  return { letter, marks };
}

export function canDraw(mark) {
  return mark in ABOVE || mark in BELOW || [SLASH, BAR, HORN, DOTLESS].includes(mark);
}

/** An i or j loses its dot to a mark above it. */
export function replacesDot(marks) {
  return marks.some((mark) => mark in ABOVE || mark === DOTLESS);
}

/** Where a line of points passes a height. */
function findCrossings(points, height) {
  const crossings = [];

  for (let index = 1; index < points.length; index += 1) {
    const from = points[index - 1];
    const to = points[index];

    if (from.y !== to.y && (from.y - height) * (to.y - height) <= 0) {
      crossings.push(from.x + ((to.x - from.x) * (height - from.y)) / (to.y - from.y));
    }
  }

  return crossings;
}

/** Where a letter's ink is. Marks go by the sides and middle near its top, as letters lean on their neighbours lower down. */
export function measureLetter(points, height) {
  const xs = points.filter(({ y }) => y >= height / 2).map(({ x }) => x);
  const left = Math.min(...xs);
  const right = Math.max(...xs);

  return { points, left, right, middle: (left + right) / 2, top: height, foot: 0 };
}

function moveStrokes(sources, x, y) {
  return sources.map((source) => parseStroke(source).map((point) => ({ ...point, x: point.x + x, y: point.y + y })));
}

/** The bar of đ crosses the tall stroke on its right. The others have theirs on the left. */
function drawBar(letter, { points, middle, top, foot }) {
  const height = foot + (top - foot) * (letter === "d" ? 0.8 : 0.5);
  const crossings = findCrossings(points, height);
  const sides = crossings.length > 0 ? crossings : [middle];
  const stem = letter === "d" ? Math.max(...sides) : Math.min(...sides);

  return moveStrokes([letter === "l" || letter === "L" ? "-.24,-.14 .3,.16" : "-.3,0 .32,.03"], stem, height);
}

export function drawAccents(letter, marks, place) {
  const { left, right, middle, top, foot } = place;
  const isSmall = letter !== letter.toUpperCase();
  const bodyRight = isSmall ? Math.min(right, left + WIDEST_SMALL_LETTER) : right;
  const strokes = [];
  let above = top + 0.12;

  for (const mark of marks) {
    if (mark === CARON && "dltL".includes(letter)) {
      // Czech and Slovak write it as an apostrophe beside tall letters.
      strokes.push(...moveStrokes([".36,.1 .28,-.28"], letter === "L" ? middle + 0.3 : right, top));
    } else if (mark in ABOVE) {
      strokes.push(...moveStrokes(ABOVE[mark], middle, above));
      above += STACKED;
    } else if (mark in BELOW) {
      strokes.push(...moveStrokes(BELOW[mark], middle, foot));
    } else if (mark === SLASH) {
      strokes.push([{ x: bodyRight + 0.02, y: top + 0.18, corner: false }, { x: left - 0.02, y: foot - 0.18, corner: false }]);
    } else if (mark === BAR) {
      strokes.push(...drawBar(letter, place));
    } else if (mark === HORN) {
      strokes.push(...moveStrokes(["-.06,-.04 .16,.1 .18,.4"], bodyRight, top));
    }
  }

  return strokes;
}
