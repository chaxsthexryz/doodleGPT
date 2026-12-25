import { accelerate, mulberry, npz, Pen } from "./pen.js";
import { completeWord } from "./write-word.js";

let newest = 0;

const MODEL_BASE = (
  import.meta.env.VITE_MODEL_BASE_URL ||
  (import.meta.env.PROD ? "https://models.tackii.com" : "/models")
).replace(/\/+$/, "");
const HAND_URL = `${MODEL_BASE}/hand.npz`;
const MODEL_CACHE = "tackii-models-v1";
const MAX_CHUNK_CACHE = 160;
const chunkCache = new Map();
const encoder = new TextEncoder();

/** Tells the page how far a first download is, so it can show that something is happening. */
async function reportProgress(response) {
  const total = Number(response.headers.get("Content-Length"));
  if (!total || !response.body) return;
  let got = 0;
  let shown = -1;

  for (const reader = response.body.getReader(); ; ) {
    const { done, value } = await reader.read();
    if (done) return;
    got += value.length;
    const percent = Math.min(99, Math.floor((got / total) * 100));
    if (percent >= shown + 3) {
      shown = percent;
      self.postMessage({ percent });
    }
  }
}

async function fetchHandBytes() {
  try {
    if ("caches" in self) {
      const store = await caches.open(MODEL_CACHE);
      const cached = await store.match(HAND_URL);
      if (cached && cached.ok) {
        return cached.arrayBuffer();
      }
      const response = await fetch(HAND_URL);
      if (!response.ok) {
        throw new Error(`The handwriting model did not load (${response.status})`);
      }
      store.put(HAND_URL, response.clone()).catch(() => {});
      reportProgress(response.clone()).catch(() => {});
      return response.arrayBuffer();
    }
  } catch {
    // Fall back to uncached network fetch if Cache Storage is unavailable.
  }

  const response = await fetch(HAND_URL);
  if (!response.ok) {
    throw new Error(`The handwriting model did not load (${response.status})`);
  }
  return response.arrayBuffer();
}

async function loadPen() {
  const pen = new Pen(await npz(await fetchHandBytes()));

  // Without WebAssembly the model still writes, only more slowly.
  return accelerate(pen).catch(() => pen);
}

const loading = loadPen();
// Each request reports the failure itself.
loading.catch(() => {});

self.addEventListener("message", async ({ data: { id, text, hand, look } }) => {
  newest = id;

  try {
    const pen = await loading;
    const words = [];
    const texts = String(text || "").split(/\s+/).filter(Boolean);
    const rng = mulberry(0);
    let prior = [];
    let priorTokens = [];

    for (let i = 0; i < texts.length; i += 2) {
      if (id !== newest) {
        return;
      }

      const chunk = texts.slice(i, i + 2);
      if (encoder.encode([...prior, ...chunk].join(" ")).length > pen.max_text_length) {
        prior = [];
        priorTokens = [];
      }

      const key = `${hand}\0${prior.join(" ")}\0${chunk.join(" ")}`;
      const cached = chunkCache.get(key);

      if (cached) {
        chunkCache.delete(key);
        chunkCache.set(key, cached);
        words.push(...cached.words);
        prior = cached.nextPrior;
        priorTokens = cached.nextPriorTokens;
        continue;
      }

      let tokens = pen.tokens([...prior, ...chunk].join(" "), hand, priorTokens, 0, null, rng);
      const starts = chunk.map((_, k) => (k < tokens.length ? [...prior, ...chunk.slice(0, k), ""].join(" ").length : 0));
      for (const word of chunk.slice(tokens.length)) {
        tokens.push(pen.tokens(word, hand, [], 0, null, rng)[0] || []);
      }
      tokens = tokens.slice(0, chunk.length);

      const chunkWords = tokens.map((t, k) => {
        const { tokens: kept, points, letters } = completeWord(pen, chunk[k], { tokens: t, points: pen.decode(t), letters: t.length ? pen.owners(t, starts[k]) : [] }, hand, look);
        tokens[k] = kept;
        return { points, letters };
      });
      const nextPrior = tokens.every((t) => t.length) ? chunk.slice(-1) : [];
      const nextPriorTokens = tokens.every((t) => t.length) ? tokens.slice(-1) : [];

      chunkCache.set(key, { words: chunkWords, nextPrior, nextPriorTokens });
      if (chunkCache.size > MAX_CHUNK_CACHE) {
        const oldest = chunkCache.keys().next().value;
        if (oldest !== undefined) chunkCache.delete(oldest);
      }

      words.push(...chunkWords);
      prior = nextPrior;
      priorTokens = nextPriorTokens;

      await new Promise((resolve) => setTimeout(resolve, 0));
    }

    if (id === newest) {
      self.postMessage({ id, words });
    }
  } catch (error) {
    self.postMessage({ id, problem: error.message });
  }
});
