import { mulberry } from "./pen.js";

// In letter heights. A real "i" takes at least 1.2 of pen line, a skipped letter 0 to 0.5.
const LEAST_LINE = 0.6;
/** A letter this much shorter than the same letter just before it was cut off or skipped. */
const LEAST_SHARE = 0.35;
/** More than this and the pen got stuck on the letter, as in the last m of "minimum". */
const MOST_LINE = 16;
const LOWEST_DOT = 1.05;
const LONGEST_DOT = 0.5;
const DOT_HEIGHT = 1.6;
/** A tail (g, j, p, q, y) goes at least this far below the line. */
const TAIL = -0.5;
const TAILED = /[gjpqy]/g;
const MOST_TRIES = 5;

/** The strokes as letter heights, y up: the pen line each letter got, and the dots. */
function measure(word, { points, letters }, height) {
  const lines = new Array(word.length).fill(0);
  const dots = [];
  /** Where the pen goes below the line, once for each tail. */
  const tails = [];
  let below = false;

  for (let from = 0, to = 0; from < letters.length; from = to + 1) {
    const stroke = [];
    for (to = from; to < letters.length && points[3 * to + 2] === 1; to += 1) {
      stroke.push({ x: points[3 * to] / height, y: -points[3 * to + 1] / height, letter: letters[to] });
    }
    if (!stroke.length) continue;

    const [xs, ys] = [stroke.map(({ x }) => x), stroke.map(({ y }) => y)];
    if (Math.min(...ys) > LOWEST_DOT && Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) < LONGEST_DOT) {
      dots.push(stroke[0]);
      continue;
    }
    stroke.forEach(({ y }, i) => {
      if (y < TAIL && !below) tails.push(from + i);
      below = y < TAIL;
    });
    for (let i = 1; i < stroke.length; i += 1) {
      if (stroke[i].letter in lines) {
        lines[stroke[i].letter] += Math.hypot(stroke[i].x - stroke[i - 1].x, stroke[i].y - stroke[i - 1].y);
      }
    }
  }

  return { lines, dots, tails };
}

/** How many letters of the word have no real line of their own, or were written over and over. */
export function countFlaws(word, written, height) {
  const { lines, tails } = measure(word, written, height);
  // The letters a point belongs to can smear over a run like "ggg", so there the tails are counted too.
  const lost = /([gjpqy])\1/.test(word) ? Math.max(0, word.match(TAILED).length - tails.length) : 0;
  const flawed = lines.filter(
    (line, i) => /[A-Za-z0-9]/.test(word[i]) && (line < LEAST_LINE || line > MOST_LINE || (word[i] === word[i - 1] && line < LEAST_SHARE * lines[i - 1])),
  ).length;

  return Math.max(flawed, lost);
}

/** Repeats the pen line from one point to another right after itself, and moves the rest along. */
function insertCopy({ points, letters }, from, to, place) {
  const wide = points[3 * to] - points[3 * from];
  const move = (part) => Array.from(part, (value, i) => (i % 3 === 0 ? value + wide : value));

  return {
    points: Float32Array.from([...points.slice(0, 3 * to + 3), ...move(points.slice(3 * from + 3, 3 * to + 3)), ...move(points.slice(3 * to + 3))]),
    letters: [...letters.slice(0, to + 1), ...new Array(to - from).fill(place), ...letters.slice(to + 1)],
  };
}

/** A repeated letter that is still missing becomes a copy of the one before it, joined to its end. */
function repeatSkipped(word, written, { height }) {
  let { points, letters } = written;

  for (let place = 1; place < word.length; place += 1) {
    if (word[place] !== word[place - 1] || measure(word, { points, letters }, height).lines[place] >= LEAST_LINE) continue;

    // The longest unbroken piece of pen line of the letter before.
    let [from, to] = [0, 0];
    for (let i = 0, start = 0; i <= letters.length; i += 1) {
      if (letters[i] === place - 1 && points[3 * i + 2] === 1) continue;
      if (i - start > to - from) [from, to] = [start, i];
      start = i + 1;
    }
    if (to - from < 2) continue;

    ({ points, letters } = insertCopy({ points, letters }, from, to - 1, place));
  }

  // One tail short in a run of three or more: go once more from one tail of the run to the next.
  const run = word.match(/([gjpqy])\1{2,}/);
  for (let more = run ? run[0].length : 0; more > 0; more -= 1) {
    const { tails } = measure(word, { points, letters }, height);
    const first = (word.slice(0, run.index).match(TAILED) ?? []).length;
    if (tails.length >= word.match(TAILED).length || tails.length < first + 2) break;
    ({ points, letters } = insertCopy({ points, letters }, tails[first], tails[first + 1], run.index));
  }

  return { ...written, points, letters };
}

/** Without its dots "hii" reads as "hu", so every i of a word with a doubled one gets a dot. */
function dotDoubled(word, written, { height, slant }) {
  if (!/ii/.test(word)) return written;

  const lean = Math.tan((slant * Math.PI) / 180);
  const { dots } = measure(word, written, height);
  const places = [...word].flatMap((letter, place) => {
    if (letter !== "i") return [];
    // The stem is the highest point of the letter; the dot goes above it, along the slant.
    let top = null;
    written.letters.forEach((owner, i) => {
      const [x, y] = [written.points[3 * i] / height, -written.points[3 * i + 1] / height];
      if (owner === place && y < LOWEST_DOT + 0.3 && (!top || y > top.y)) top = { x, y };
    });
    return top ? [{ x: top.x + (DOT_HEIGHT - top.y) * lean, place }] : [];
  });

  // The closest pairs first, so two i's never share one dot.
  const pairs = places.flatMap((spot) => dots.map((dot) => ({ spot, dot, away: Math.abs(dot.x - spot.x) }))).sort((a, b) => a.away - b.away);
  const taken = new Set();
  for (const { spot, dot } of pairs) {
    if (!taken.has(spot) && !taken.has(dot)) taken.add(spot).add(dot);
  }

  const bare = places.filter((spot) => !taken.has(spot));
  const y = dots.length ? dots.reduce((sum, dot) => sum + dot.y, 0) / dots.length : DOT_HEIGHT;
  return {
    ...written,
    points: Float32Array.from([...written.points, ...bare.flatMap(({ x }) => [x * height, -y * height, 1, x * height, -y * height, 0])]),
    letters: [...written.letters, ...bare.flatMap(({ place }) => [place, place])],
  };
}

/** The model can pass over a repeated letter: a word with a letter missing is written again and the best try is kept. */
export function completeWord(pen, word, first, hand, look) {
  // The model never finished this word: our own letters take over.
  if (!first.letters.length) return first;

  let best = first;
  let fewest = countFlaws(word, first, look.height);

  for (let attempt = 1; attempt <= MOST_TRIES && fewest > 0; attempt += 1) {
    const tokens = pen.tokens(word, hand, [], 0.1 + 0.05 * attempt, null, mulberry(attempt))[0];
    if (!tokens) continue;
    const next = { tokens, points: pen.decode(tokens), letters: pen.owners(tokens, 0) };
    const flaws = countFlaws(word, next, look.height);

    if (flaws < fewest) {
      best = next;
      fewest = flaws;
    }
  }

  return dotDoubled(word, repeatSkipped(word, best, look), look);
}
