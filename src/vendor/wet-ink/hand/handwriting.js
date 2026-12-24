import { createRandom, createSmoothNoise, hashText } from "../random.js";
import { findLetterform } from "./letterforms.js";
import { createPenPath } from "./pen-path.js";

const WORD_GAP = 0.78;
/** Our letters have space built in at their sides and learned words do not, so this leaves the same gap between the ink. */
const LEARNED_WORD_GAP = 0.95;
export const HANDWRITING_MARGIN_MM = 12;

function measureWord(word) {
  let width = 0;

  for (const character of word) {
    width += findLetterform(character)?.width ?? 0;
  }

  return width;
}

function measureGap(shape) {
  return shape ? LEARNED_WORD_GAP : WORD_GAP;
}

function breakIntoLines(text, maxWidth, learnedWords) {
  const lines = [];
  let wordIndex = 0;

  for (const paragraph of text.normalize("NFC").split("\n")) {
    let words = [];
    let width = 0;

    for (const word of paragraph.split(/\s+/)) {
      const shape = (word && learnedWords?.[wordIndex]) || null;
      const wordWidth = shape ? shape.width : measureWord(word);
      const gap = measureGap(words.at(-1)?.shape);

      if (word) {
        wordIndex += 1;
      }

      if (words.length > 0 && width + gap + wordWidth > maxWidth) {
        lines.push({ words, width });
        words = [];
        width = 0;
      }

      width += wordWidth + (words.length > 0 ? gap : 0);
      words.push({ word, shape });
    }

    lines.push({ words, width });
  }

  return lines;
}

/** Widest word and widest line of the text, in letter heights: how narrow a box can get, and what one line needs. */
export function measureText(text, learnedWords = null) {
  const widest = (maxWidth) => Math.max(...breakIntoLines(text, maxWidth, learnedWords).map(({ width }) => width));
  return { word: widest(0), line: widest(Infinity) };
}

export function listWords(paths) {
  const words = new Set();

  for (const path of paths) {
    words.add(path.word);
  }

  return [...words];
}

/** The letter height and the lines this text gets on this page. */
function fitLines(text, settings, page, learnedWords) {
  const usableWidth =
    Number.isFinite(settings.wrapWidthMm) && settings.wrapWidthMm > 0
      ? Math.max(18, Math.min(page.width - 4, settings.wrapWidthMm))
      : page.width - HANDWRITING_MARGIN_MM * 2;
  const usableHeight = page.height - HANDWRITING_MARGIN_MM * 2;

  // Shrink long text, or a word too long for its line, until it fits on the sheet.
  let xHeight = settings.letterSize;
  let lines = breakIntoLines(text, usableWidth / xHeight, learnedWords);
  const isTooBig = () =>
    lines.length * xHeight * settings.lineSpacing > usableHeight || lines.some(({ width }) => width * xHeight > usableWidth);

  while (isTooBig() && xHeight > 1) {
    xHeight *= 0.94;
    lines = breakIntoLines(text, usableWidth / xHeight, learnedWords);
  }

  return { xHeight, lines };
}

/** `text` with a line break wherever the pen starts a new line. */
export function handwritingText(text, settings, page) {
  // shortcut: measured with our own letters, so a learned hand may break a long line one word earlier or later.
  return fitLines(text, settings, page, null)
    .lines.map(({ words }) => words.map(({ word }) => word).join(" "))
    .join("\n");
}

/**
 * Turns text into pen paths laid out on the page, with no two letters quite alike. Learned words come from a hand in
 * learned-hands.js, in the order of the text. Without one, a word is put together from our own letters.
 */
export function layOutHandwriting(text, settings, page, seed, learnedWords = null) {
  const random = createRandom(seed);
  const baselineDrift = createSmoothNoise(seed + 11);
  const wander = createSmoothNoise(seed + 23);
  const variation = settings.variation;
  const slant = Math.tan((settings.slant * Math.PI) / 180);

  const { xHeight, lines } = fitLines(text, settings, page, learnedWords);

  const lineHeight = xHeight * settings.lineSpacing;
  const paths = [];
  let widestLine = 0;

  for (const line of lines) {
    widestLine = Math.max(widestLine, line.width * xHeight);
  }

  const left = -widestLine / 2;
  let baseline = ((lines.length - 1) * lineHeight) / 2 - xHeight * 0.5;
  let lineIndex = 0;
  // Position of each written word in the text, so a player can tell which strokes belong to unchanged words.
  let wordOrder = 0;

  for (const line of lines) {
    const lineSlope = random.normal() * 0.008 * variation;
    let penX = left + random.normal() * 0.6 * variation;

    for (const { word, shape } of line.words) {
      const wordLeft = penX;
      const wordPaths = [];
      const latePaths = [];
      let joined = [];

      function finishJoinedRun() {
        if (joined.length > 1) {
          wordPaths.push(joined);
        }

        joined = [];
      }

      /** Gives each letter, or each learned word, its own size, tilt and height. */
      function startPlacing() {
        const size = xHeight * (1 + random.normal() * 0.045 * variation);
        const stretch = 1 + random.normal() * 0.05 * variation;
        const rotation = random.normal() * 0.03 * variation;
        const lift =
          baselineDrift(penX * 0.06 + lineIndex * 17) * 0.5 * variation + random.normal() * 0.035 * xHeight * variation;
        const letterX = penX;

        function place(point) {
          const wobbleX = wander(point.x * 1.3 + letterX * 0.9) * 0.035 * variation;
          const wobbleY = wander(point.y * 1.3 + letterX * 0.7 + 50) * 0.035 * variation;
          const localX = (point.x * stretch + wobbleX) * size;
          const localY = (point.y + wobbleY) * size;
          const turnedX = localX - localY * rotation;
          const turnedY = localY + localX * rotation;

          return {
            x: letterX + turnedX + turnedY * slant,
            y: baseline + lift + turnedY + (letterX - left) * lineSlope,
            corner: point.corner,
          };
        }

        return { place, advance: size * stretch };
      }

      if (shape) {
        const { place, advance } = startPlacing();

        for (const stroke of shape.strokes) {
          wordPaths.push(stroke.map(place));
        }

        penX += shape.width * advance;
      }

      const letters = shape ? "" : word;

      for (const character of letters) {
        const form = findLetterform(character);

        if (!form) {
          continue;
        }

        const { place, advance } = startPlacing();
        const joinsHere = form.joins && settings.joined;

        if (!joinsHere) {
          finishJoinedRun();
        }

        for (const stroke of form.strokes) {
          const placed = [];

          for (const point of stroke) {
            placed.push(place(point));
          }

          if (joinsHere) {
            joined.push(...placed);
          } else {
            wordPaths.push(placed);
          }
        }

        for (const stroke of form.late) {
          const placed = [];

          for (const point of stroke) {
            placed.push(place(point));
          }

          latePaths.push(placed);
        }

        penX += form.width * advance;
      }

      finishJoinedRun();

      const placedWord = {
        order: word ? wordOrder++ : wordOrder,
        line: lineIndex,
        left: wordLeft,
        right: penX,
        baseline: baseline + ((wordLeft + penX) / 2 - left) * lineSlope,
        xHeight,
      };
      let pathIndex = 0;

      for (const points of [...wordPaths, ...latePaths]) {
        // Seeding pressure from the word makes a writer press the same word the same way each time.
        const path = createPenPath(points, {
          pressureSeed: hashText(`${word}:${pathIndex}`),
          pauseBefore: pathIndex === 0 ? 0.12 + Math.abs(random.normal()) * 0.22 * settings.hesitation : 0,
          detail: xHeight,
        });

        path.word = placedWord;
        paths.push(path);
        pathIndex += 1;
      }

      penX += measureGap(shape) * xHeight * (1 + random.normal() * 0.12 * variation);
    }

    baseline -= lineHeight;
    lineIndex += 1;
  }

  return paths;
}
