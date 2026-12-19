/*
   The page side of the SVG compositor worker. The visible canvas is transferred once; after that the worker
   owns its pixels. Here the page sends only frame inputs (time, view, reached strokes and their state) and
   the pictures, decoded once and transferred as ImageBitmaps.
*/

/** Whether this canvas and browser can hand the SVG compositor's canvas to a worker. */
export function supportsCompositor(canvas, environment = globalThis) {
  return Boolean(
    canvas &&
    typeof canvas.transferControlToOffscreen === "function" &&
    typeof environment.Worker === "function" &&
    typeof environment.OffscreenCanvas === "function" &&
    typeof environment.createImageBitmap === "function"
  );
}

export class SvgCompositorClient {
  constructor(canvas, { createWorker } = {}) {
    this.worker = createWorker
      ? createWorker()
      : new Worker(new URL("./svg-compositor-worker.js", import.meta.url), { type: "module" });
    this.sent = 0;
    this.drawn = 0;
    // Off by default: the page does not need an answer to every frame. Tools and tests turn it on to wait
    // until the pixels they are about to look at are the frame they asked for.
    this.ack = false;
    this.worker.onmessage = ({ data }) => {
      if (data?.type === "drawn") {
        this.drawn = data.seq;
      }
    };
    this.worker.onerror = (event) => {
      // The canvas has already been transferred, so there is no main-thread canvas to fall back to. Report it
      // clearly rather than silently freezing.
      console.error("SVG compositor worker failed:", event?.message ?? event);
    };

    const offscreen = canvas.transferControlToOffscreen();

    this.worker.postMessage({ type: "init", canvas: offscreen }, [offscreen]);
  }

  /** A mark's decoded pictures and the centreline the wet stage reads. */
  pictures({ id, picture, mark, lines, transmittance, whole, strokes }) {
    this.worker.postMessage({ type: "pictures", id, picture, mark, lines, transmittance, whole, strokes }, [whole, ...strokes]);
  }

  /** One frame's inputs. */
  frame(frame) {
    this.sent += 1;
    this.worker.postMessage({ type: "frame", ...frame, seq: this.sent, ack: this.ack });
  }

  reset() {
    this.worker.postMessage({ type: "reset" });
  }
}
