import { drawnSoFar, dryingTime, afterLift, SETTLE } from "./ink-drying.js";
import { reveal } from "./ink-render.js";
import { markPicture, markSvg, rgbOf, transmittance } from "./lite-svg.js";
import { plainOnCanvas, plainSvg, svgEntry, svgFrame } from "./svg-frames.js";

export { drawnSoFar, dryingTime, SETTLE, afterLift };

/* Light ink: an ink renderer for pen strokes made of SVG filters, with no WebGL.

   Each mark is drawn once: its SVG (see lite-svg.js), at the frame's device-pixel size, goes through an
   <img> (a data: URL) into a canvas, which is kept. A stroke's reveal is that finished picture masked to
   the part of the stroke the pen has reached, with the newest ink still wet: deeper and even, as dye is
   before it soaks in. Every frame after the first is drawn at once. The picture is a data: image drawn into
   a canvas, so the canvas is not tainted. */

/* Making a mark's SVG off the main thread: the worker returns the same picture, and the page is free for
   frames while a long stroke's filters and paths are built. Tests and old browsers without Worker fall back
   to the plain function. */
let pictureWorker = null, pictureId = 0, noWorker = false;
const pictureWaiters = new Map();

/**
 * What a mark's picture is made from, and nothing else: a caller's mark may carry more (ma's carries the
 * element it is drawn for), which could not be sent to a worker.
 */
function pictureFields(mark) {
  const { kind, colour, surface, duration, width, height, dpr, theme, seed } = mark;
  const strokes = mark.strokes.map(({ points, start, duration, width, min, box }) => ({ points, start, duration, width, min, box }));

  return { kind, colour, surface, strokes, duration, width, height, dpr, theme, seed };
}

export function markPictureInWorker(mark) {
  if (typeof Worker === "undefined" || noWorker) {
    return Promise.resolve(markPicture(mark));
  }

  if (!pictureWorker) {
    try {
      pictureWorker = new Worker(new URL("./mark-worker.js", import.meta.url), { type: "module" });
      pictureWorker.onmessage = ({ data }) => {
        const waiter = pictureWaiters.get(data.id);

        if (!waiter) {
          return;
        }

        pictureWaiters.delete(data.id);
        data.error ? waiter.reject(new Error(data.error)) : waiter.resolve(data.picture);
      };
      // a worker that fails (its file missing, as when a bundler leaves it out) is not tried again: its
      // pictures, and every later one, are made on the main thread instead
      pictureWorker.onerror = () => {
        for (const waiter of pictureWaiters.values()) {
          try {
            waiter.resolve(markPicture(waiter.mark));
          } catch (error) {
            waiter.reject(error);
          }
        }

        pictureWaiters.clear();
        pictureWorker?.terminate?.();
        pictureWorker = null;
        noWorker = true;
      };
    } catch {
      pictureWorker = null;
    }
  }

  if (!pictureWorker) {
    return Promise.resolve(markPicture(mark));
  }

  return new Promise((resolve, reject) => {
    const id = ++pictureId;

    pictureWaiters.set(id, { resolve, reject, mark });
    pictureWorker.postMessage({ id, mark: pictureFields(mark) });
  });
}

/**
 * A light ink renderer: one per page is enough (each mark's picture is kept while the mark is shown).
 * @typedef {object} Entry
 * @property {HTMLCanvasElement | null} canvas
 * @property {HTMLCanvasElement[]} strokes
 * @property {Promise<HTMLCanvasElement>} ready
 * @property {[number, number, number] | null} transmittance
 * @property {object[]} lines
 * @property {number} ms
 */

/**
 * A light ink renderer, keeping each mark's finished picture while the mark is shown. It answers each frame
 * in one of two ways (output):
 * - 'canvas' (the default): pixels on the frame's canvas, composited from the kept picture;
 * - 'svg': an SVG element and no canvas, the picture frozen as an image and the reveal and wet ink as masks
 *   (see svg-frames.js).
 * A mark with forcedColors is a plain line in its colour; one with reducedMotion, or of a kind listed in
 * `still` (none by default; ma lists 'band' and 'progress'), is only ever its finished picture. The canvas
 * output loads each picture as a blob: image (images: 'blob', the default, quicker for long strokes) or a
 * data: one (images: 'data', for a Content Security Policy that allows only data: images).
 * @param {{output?: 'canvas' | 'svg', still?: string[], images?: 'blob' | 'data'}} [options]
 */
export function inkLite({ output = "canvas", still = [], images = "blob" } = {}) {
  if (output !== "svg" && output !== "canvas") {
    throw new TypeError(`inkLite: output is 'canvas' or 'svg', not ${String(output)}`);
  }

  if (images !== "blob" && images !== "data") {
    throw new TypeError(`inkLite: images is 'blob' or 'data', not ${String(images)}`);
  }

  const cache = new WeakMap();
  const svgCache = new WeakMap();

  function svgFinished(mark) {
    const known = svgCache.get(mark);

    if (known) {
      return known;
    }

    const entry = svgEntry(mark, still.includes(mark.kind));

    entry.ready.catch(() => {
      if (svgCache.get(mark) === entry) {
        svgCache.delete(mark);
      }
    });
    svgCache.set(mark, entry);

    return entry;
  }

  function finished(mark) {
    const known = cache.get(mark);

    if (known) {
      return known;
    }

    const started = performance.now();
    const draw = (src) => {
      const image = new Image();
      // A blob URL hands the SVG straight to the image loader; a data URL first percent-encodes the whole
      // document on the main thread, which a long stroke's paths and filters make expensive. A page whose
      // Content Security Policy allows data: images and not blob: ones asks for images: 'data'.
      const url = images === "blob" && typeof URL.createObjectURL === "function" && typeof Blob !== "undefined"
        ? URL.createObjectURL(new Blob([src], { type: "image/svg+xml" }))
        : "data:image/svg+xml;charset=utf-8," + encodeURIComponent(src);

      image.src = url;

      return image.decode().then(() => {
        const canvas = document.createElement("canvas");

        canvas.width = Math.ceil(mark.width * mark.dpr);
        canvas.height = Math.ceil(mark.height * mark.dpr);
        canvas.getContext("2d").drawImage(image, 0, 0, canvas.width, canvas.height);

        return canvas;
      }).finally(() => {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      });
    };
    const entry = {
      canvas: null,
      strokes: [],
      scratch: {},
      ms: 0,
      lines: [],
      transmittance: mark.theme === "dark" ? null : transmittance(rgbOf(mark.surface), rgbOf(mark.colour)),
      ready: markPictureInWorker(mark).then(({ svg, lines, strokeSvgs }) => {
        entry.lines = lines;

        // the strokes' own pictures are only for a reveal: a finished or still mark needs the whole one alone
        const reveals = !still.includes(mark.kind) && !mark.reducedMotion && strokeSvgs.length > 1;

        return Promise.all([draw(svg), ...(reveals ? strokeSvgs.map(draw) : [])]).then(([canvas, ...own]) => {
          entry.canvas = canvas;
          entry.strokes = own;
          entry.ms = performance.now() - started;

          return canvas;
        });
      }),
    };

    entry.ready.catch(() => {
      if (cache.get(mark) === entry) {
        cache.delete(mark);
      }
    });
    cache.set(mark, entry);

    return entry;
  }

  return {
    output,
    timeout: 3000,
    settle: SETTLE.seconds,
    frame(mark, frame) {
      if (output === "svg") {
        if (mark.forcedColors) {
          return plainSvg(mark);
        }

        const entry = svgFinished(mark);

        if (entry.done) {
          return svgFrame(mark, frame, entry);
        }

        return entry.ready.then(() => (frame.signal?.aborted ? null : svgFrame(mark, frame, entry)));
      }

      if (mark.forcedColors) {
        plainOnCanvas(mark, frame.context);

        return frame.canvas;
      }

      const entry = finished(mark);
      const whole = Boolean(frame.final || mark.reducedMotion || still.includes(mark.kind));

      if (entry.canvas) {
        return whole ? entry.canvas : reveal(mark, frame, entry.canvas, entry);
      }

      // an aborted frame answers nothing usable
      return entry.ready.then((canvas) => (frame.signal?.aborted ? null : whole ? canvas : reveal(mark, frame, canvas, entry)));
    },
    release(mark) {
      cache.delete(mark);
      svgCache.delete(mark);
    },
    timings(mark) {
      if (output === "svg") {
        const entry = svgCache.get(mark);

        return entry?.done ? { ms: entry.ms } : null;
      }

      const entry = cache.get(mark);

      return entry?.canvas ? { ms: entry.ms } : null;
    },
    svgOf: (mark) => markSvg(mark),
  };
}
