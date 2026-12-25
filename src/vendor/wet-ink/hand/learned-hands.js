import { canDraw, drawAccents, measureLetter, replacesDot, splitAccents } from "./accents.js";
import { findLetterform } from "./letterforms.js";

/**
 * Hands that PenGPT learned from real writing, picked for dotting most of their i's and drawing strokes in a natural
 * order. Letter height is in the model's units and slant in degrees, both from visual-tests/measure-hands.js.
 */
export const LEARNED_HANDS = {
  sam: { height: 0.089, slant: 12.4 },
  "6djta": { height: 0.096, slant: 2.5 },
  "26h2y": { height: 0.094, slant: 29.1 },
  p8m7r: { height: 0.101, slant: 16.7 },
  v9xbz: { height: 0.124, slant: 15.5 },
  j323n: { height: 0.1, slant: 24.7 },
};

/**
 * The model drops or swaps punctuation and symbols, so it writes only the runs of letters and digits between them. It turns
 * accented letters into others, so it writes them plain and we add the accents.
 */
const RUN = /[A-Za-z0-9](?:[A-Za-z0-9']*[A-Za-z0-9])?/g;
/** The model loses its place in longer words, so it writes them in even parts of at most this many letters. */
const MOST_LETTERS = 11;
// In letter heights.
const DOT_LENGTH = 0.03;
const MARK_GAP = 0.2;
const MOST_DRIFT = 0.45;
const LONGEST_DOT = 0.5;
const LOWEST_DOT = 1.05;
const FURTHEST_DOT = 1;
/** Joined up, these look much the same as the two letters. */
const WRITTEN_AS_TWO = { æ: "ae", Æ: "AE", œ: "oe", Œ: "OE" };
const TALL = /[A-Z0-9bdfhklt]/;

function listWordsOf(text) {
  return text.normalize("NFC").replace(/[‘’]/g, "'").replace(/[“”]/g, '"').split(/\s+/).filter(Boolean);
}

function isMark(character) {
  return !/[\p{L}\p{M}\p{N}]/u.test(character) && findLetterform(character) !== undefined;
}

/** The word without its accents, and the accents by the place of their letter in it. */
function takeAccents(word) {
  const accents = new Map();
  let plain = "";

  for (const character of word) {
    const { letter, marks } = /\p{L}/u.test(character) ? splitAccents(character) : { letter: character, marks: [] };
    const drawable = marks.filter(canDraw);

    if (drawable.length > 0) {
      accents.set(plain.length, drawable);
    }

    plain += WRITTEN_AS_TWO[letter] ?? letter;
  }

  return { plain, accents };
}

function splitRun({ 0: letters, index }) {
  const parts = Math.ceil(letters.length / MOST_LETTERS);

  return Array.from({ length: parts }, (_, part) => {
    const from = Math.round((part * letters.length) / parts);

    return { letters: letters.slice(from, Math.round(((part + 1) * letters.length) / parts)), index: index + from };
  });
}

/** The word as runs for the model to write, each with the marks before it, and the marks at the end. Null if the model cannot write it. */
function splitWord(word) {
  const { plain, accents } = takeAccents(word);
  const runs = [];
  let end = 0;

  for (const { letters, index } of [...plain.matchAll(RUN)].flatMap(splitRun)) {
    const accented = [];

    for (let place = 0; place < letters.length; place += 1) {
      if (accents.has(index + place)) {
        accented.push({ place, marks: accents.get(index + place) });
      }
    }

    runs.push({ before: plain.slice(end, index), letters, accented });
    end = index + letters.length;
  }

  const after = plain.slice(end);
  const marks = runs.map(({ before }) => before).join("") + after;
  const writable = runs.length > 0 && [...marks].every(isMark);

  return writable ? { runs, after } : null;
}

/** Turns the model's points into upright strokes measured in letter heights, starting at x = 0 on the baseline. */
function shapeWord({ points: written, letters }, { height, slant }) {
  const lean = Math.tan((slant * Math.PI) / 180);
  const strokes = [];
  let stroke = [];
  let left = Infinity;
  let right = -Infinity;

  for (let index = 0; index < written.length; index += 3) {
    if (written[index + 2] === 1) {
      const y = -written[index + 1] / height;
      const x = written[index] / height - y * lean;

      stroke.push({ x, y, letter: letters[index / 3] });
      left = Math.min(left, x);
      right = Math.max(right, x);
    } else if (stroke.length > 0) {
      strokes.push(stroke);
      stroke = [];
    }
  }

  if (stroke.length > 0) {
    strokes.push(stroke);
  }

  for (const points of strokes) {
    for (const point of points) {
      point.x -= left;
    }

    // A dot is a single point, but a pen path needs somewhere to go.
    if (points.length === 1) {
      points.push({ ...points[0], x: points[0].x + DOT_LENGTH, y: points[0].y - DOT_LENGTH });
    }
  }

  return { strokes, width: right - left };
}

function isDot(stroke) {
  const xs = stroke.map(({ x }) => x);
  const ys = stroke.map(({ y }) => y);

  return Math.min(...ys) > LOWEST_DOT && Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < LONGEST_DOT;
}

/** Finds a letter in a written word. Its height is the usual one, as the strokes that join letters can reach higher. */
function findLetter({ strokes }, letter, place) {
  const points = strokes.filter((stroke) => !isDot(stroke)).flat().filter((point) => point.letter === place);

  if (points.length === 0) {
    return null;
  }

  const ys = points.map(({ y }) => y);
  const highest = Math.max(...ys);
  const top = TALL.test(letter) ? Math.max(1.5, Math.min(2.6, highest)) : Math.max(0.8, Math.min(1.35, highest));
  const lowest = Math.min(...ys);

  return { ...measureLetter(points, Math.min(top, highest)), top, foot: Math.abs(lowest) < MOST_DRIFT ? lowest : 0 };
}

/** The dots come after the word, when the model no longer looks at their letters, so this goes by place. */
function findDot(strokes, { middle }) {
  let nearest = null;
  let distance = FURTHEST_DOT;

  for (const stroke of strokes.filter(isDot)) {
    const away = Math.abs(stroke[0].x - middle);

    if (away < distance) {
      nearest = stroke;
      distance = away;
    }
  }

  return nearest;
}

function accentWord(shape, { letters, accented }) {
  let { strokes } = shape;

  for (const { place, marks } of accented) {
    const letter = letters[place];
    const found = findLetter(shape, letter, place);

    if (!found) {
      continue;
    }

    if ("ij".includes(letter) && replacesDot(marks)) {
      const dot = findDot(strokes, found);

      strokes = strokes.filter((stroke) => stroke !== dot);
    }

    strokes = [...strokes, ...drawAccents(letter, marks, found)];
  }

  return { ...shape, strokes };
}

/** How far the last letter sits above or below the line, as the model's words drift. */
function findLastLetterFoot({ strokes, width }) {
  let foot = Infinity;

  for (const stroke of strokes) {
    for (const { x, y } of stroke) {
      if (x > width - 1) {
        foot = Math.min(foot, y);
      }
    }
  }

  // Further off than this it is a tail or a raised stroke, not a letter standing on the line.
  return Math.abs(foot) < MOST_DRIFT ? foot : 0;
}

/** Puts our own marks around and between the runs the model wrote. */
function joinRuns({ runs, after }, shapes) {
  const strokes = [];
  let width = 0;
  let foot = 0;

  function append(part, lift = 0) {
    for (const stroke of part.strokes) {
      strokes.push(stroke.map((point) => ({ ...point, x: point.x + width, y: point.y + lift })));
    }

    width += part.width;
  }

  function appendMarks(marks) {
    if (marks && width > 0) {
      width += MARK_GAP;
    }

    for (const mark of marks) {
      append(findLetterform(mark), foot);
    }
  }

  for (const [index, { before }] of runs.entries()) {
    appendMarks(before);
    append(shapes[index]);
    foot = findLastLetterFoot(shapes[index]);
  }

  appendMarks(after);

  return { strokes, width };
}

/** One entry for each word of the text, or null where our own letters are needed. */
export function shapeWords(text, writtenWords, hand) {
  const shapes = [];
  let next = 0;

  for (const word of listWordsOf(text)) {
    const parts = splitWord(word);

    if (!parts) {
      shapes.push(null);
      continue;
    }

    const written = writtenWords.slice(next, next + parts.runs.length);

    next += parts.runs.length;

    const complete = written.length === parts.runs.length && written.every((run) => run?.points.length > 0);

    shapes.push(complete ? joinRuns(parts, written.map((run, index) => accentWord(shapeWord(run, LEARNED_HANDS[hand]), parts.runs[index]))) : null);
  }

  return shapes;
}

/** What to ask the model for. */
export function listWritableWords(text) {
  const runs = [];

  for (const word of listWordsOf(text)) {
    for (const { letters } of splitWord(word)?.runs ?? []) {
      runs.push(letters);
    }
  }

  return runs;
}

const MAX_ANSWER_CACHE = 32;

/** Asks the model for words without holding up the page, and remembers the last answer. */
export class LearnedHandwriting {
  constructor(onAnswer) {
    this.onAnswer = onAnswer;
    /** Called with 0 to 99 while the model downloads for the first time. */
    this.onProgress = null;
    this.asked = null;
    this.answer = null;
    this.worker = null;
    this.requests = 0;
    this.cache = new Map();
  }

  /** The shapes of the words, or null while the model is still writing them. */
  find(text, hand) {
    const key = `${hand}:${text}`;

    if (this.cache.has(key)) {
      const hit = this.cache.get(key);
      this.cache.delete(key);
      this.cache.set(key, hit);
      this.asked = key;
      this.answer = hit;
      return hit;
    }

    if (this.asked !== key) {
      this.asked = key;
      this.answer = null;
      this.ask(text, hand, key);
    }

    return this.answer;
  }

  ask(text, hand, key = `${hand}:${text}`) {
    const writable = listWritableWords(text);

    if (writable.length === 0) {
      this.answer = shapeWords(text, [], hand);
      return;
    }

    this.requests += 1;
    const id = this.requests;

    if (!this.worker) {
      this.worker = new Worker(new URL("./pengpt/worker.js", import.meta.url), { type: "module" });
    }

    const finish = (words, problem) => {
      if (id !== this.requests) {
        return;
      }

      if (problem) {
        console.warn(`Writing with our own letters instead: ${problem}`);
      }

      const shaped = shapeWords(text, words, hand);
      if (!problem) {
        this.cache.set(key, shaped);
        if (this.cache.size > MAX_ANSWER_CACHE) {
          const oldest = this.cache.keys().next().value;
          if (oldest !== undefined) this.cache.delete(oldest);
        }
      }

      this.answer = shaped;
      this.onAnswer();
    };

    this.worker.onmessage = ({ data }) => {
      if (data.percent !== undefined) {
        this.onProgress?.(data.percent);
      } else if (data.id === id) {
        finish(data.words ?? [], data.problem);
      }
    };
    this.worker.onerror = (event) => finish([], event.message || "the model could not start");
    this.worker.postMessage({ id, text: writable.join(" "), hand, look: LEARNED_HANDS[hand] });
  }
}
