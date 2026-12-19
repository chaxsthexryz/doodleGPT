import { SETTLE } from "./ink-drying.js";
import { newCanvas, reveal } from "./ink-render.js";

/*
   The worker's half of the SVG scene: the settled layer and its moves, each reached stroke's reveal through
   its mask, the wet stage's readback, and the final blit. It never asks the page for pixels; pictures arrive
   once as ImageBitmaps and are kept by stroke id and picture number.
*/
export class SvgCompositor {
  constructor(canvas, { canvasFactory = newCanvas } = {}) {
    this.canvas = canvas;
    this.context = canvas.getContext("2d");
    this.canvasFactory = canvasFactory;
    this.entries = new Map();
    this.baked = new Set();
    this.key = null;
    this.width = 0;
    this.height = 0;
    this.dpr = 0;
    this.settled = null;
    this.settledView = null;
    this.standIn = null;
    this.last = null;
  }

  entry(id, picture) {
    return this.entries.get(`${id}:${picture}`);
  }

  handle(message) {
    if (message.type === "pictures") {
      this.pictures(message);
    } else if (message.type === "frame") {
      this.frame(message);
    } else if (message.type === "reset") {
      this.reset();
    }
  }

  pictures({ id, picture, mark, lines, transmittance, whole, strokes }) {
    const key = `${id}:${picture}`;

    // The page only wants the newest picture for a stroke once it is ready; older ones were its fallbacks.
    for (const known of this.entries.keys()) {
      if (known !== key && known.startsWith(`${id}:`)) {
        this.entries.delete(known);
      }
    }

    this.entries.set(key, {
      mark, lines, transmittance,
      canvas: whole,
      strokes: strokes ?? [],
      scratch: {},
    });
  }

  reset() {
    this.entries.clear();
    this.baked.clear();
    this.key = null;
    this.settled = null;
    this.settledView = null;
    this.standIn = null;
    this.last = null;
  }

  fail() {
    // Nothing on the page can draw into a transferred canvas, but at least let a bad frame be seen.
    throw new Error("the SVG compositor has no canvas");
  }

  /** A copy of the visible canvas, kept while a zoom or resize settles. */
  keepStandIn() {
    if (this.standIn || !this.last || !this.canvas) {
      return;
    }

    const { width, height } = this.canvas;
    const canvas = this.canvasFactory(width, height);

    canvas.getContext("2d").drawImage(this.canvas, 0, 0);

    this.standIn = {
      canvas,
      view: this.last.view,
      width: this.last.width,
      height: this.last.height,
      dpr: this.last.dpr,
      pixelsPerMillimetre: this.last.pixelsPerMillimetre,
    };
  }

  placeStandIn(context, { page, view, width, height, dpr, settings }) {
    const from = this.standIn;
    const pixelsPerMillimetre = width * view.zoom / page.width;
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (dpr / from.dpr);
    const x = width / 2 + ((0 - from.width / 2) / from.pixelsPerMillimetre + from.view.x - view.x) * pixelsPerMillimetre;
    const y = height / 2 - ((from.height / 2 - 0) / from.pixelsPerMillimetre + from.view.y - view.y) * pixelsPerMillimetre;
    const left = x * dpr, top = y * dpr;
    const drawWidth = from.canvas.width * scale, drawHeight = from.canvas.height * scale;

    if (settings.surface === "web") {
      context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (!(left <= 0 && top <= 0 && left + drawWidth >= this.canvas.width && top + drawHeight >= this.canvas.height)) {
      // Zooming out shows sheet the old frame did not: paper around it. Zooming in, the frame covers all.
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    context.drawImage(from.canvas, left, top, drawWidth, drawHeight);
  }

  /** Draw a whole mark picture, with the highlighter's dye multiplying over what is there. */
  place(context, picture, mark, kind, origin, moved = { x: 0, y: 0 }, target = null) {
    const scale = mark.dpr;

    context.globalCompositeOperation = kind === "band" ? "multiply" : "source-over";

    if (target) {
      context.drawImage(picture, target.x, target.y, target.width, target.height);

      return;
    }

    context.drawImage(picture, Math.round(origin.x * scale + moved.x * scale), Math.round(origin.y * scale + moved.y * scale));
  }

  /** Add a finished, dry stroke to the settled layer. The page has already checked that it fits. */
  bake({ id, picture, origin, moved, kind }, { view, settings }) {
    const entry = this.entry(id, picture);

    if (!entry) {
      return;
    }

    if (!this.settled) {
      this.settled = this.canvasFactory(this.canvas.width, this.canvas.height);
      this.settledView = { x: view.x, y: view.y };

      if (settings.surface !== "web") {
        // opaque: the layer is paper and ink all the way across, so it can be drawn without blending
        const context = this.settled.getContext("2d", { alpha: false });

        context.fillStyle = settings.paperColor;
        context.fillRect(0, 0, this.settled.width, this.settled.height);
      }
    }

    const context = this.settled.getContext("2d");

    this.place(context, entry.canvas, entry.mark, kind, origin, moved);
    context.globalCompositeOperation = "source-over";
    this.baked.add(id);
  }

  /** The mark's reveal at the sheet's clock, from its finished picture and its centreline. */
  picture(item, time) {
    const entry = this.entry(item.id, item.picture);

    if (!entry) {
      return null;
    }

    const mark = entry.mark;
    const local = time - item.start;

    if (!entry.frame) {
      entry.frame = this.canvasFactory(Math.ceil(mark.width * mark.dpr), Math.ceil(mark.height * mark.dpr));
      entry.frameContext = entry.frame.getContext("2d");
    }

    const frame = {
      t: Math.min(local, mark.duration + SETTLE.seconds),
      final: local >= mark.duration + SETTLE.seconds,
      canvas: entry.frame,
      context: entry.frameContext,
      signal: new AbortController().signal,
    };

    return reveal(mark, frame, entry.canvas, entry);
  }

  frame(message) {
    if (!this.canvas) {
      this.fail();
    }

    const { key, time, page, view, width, height, dpr, settings, standIn, bakes = [], items = [] } = message;

    if (key !== this.key) {
      const sameCanvas = this.key !== null && this.width === width && this.height === height && this.dpr === dpr;

      if (sameCanvas) {
        // Keep the last frame (not a newer stand-in) as the one picture a moving zoom draws.
        if (!this.standIn) {
          this.keepStandIn();
        }
      } else {
        this.standIn = null;
      }

      this.key = key;
      this.width = width;
      this.height = height;
      this.dpr = dpr;
      this.settled = null;
      this.settledView = null;
      this.baked.clear();
    }

    const context = this.context;

    context.setTransform(1, 0, 0, 1, 0, 0);

    if (standIn && this.standIn && this.last) {
      this.placeStandIn(context, { page, view, width, height, dpr, settings });

      // The writable ink is not in the old finished frame for long: draw the strokes still being written or
      // drying over the stand-in, so writing carries on during the zoom rather than waiting for it to settle.
      for (const item of items) {
        if (this.baked.has(item.id)) {
          continue;
        }

        const entry = this.entry(item.id, item.picture);
        const picture = this.picture(item, time);

        if (entry && picture) {
          this.place(context, picture, entry.mark, item.kind, item.origin, { x: 0, y: 0 }, item.target);
        }
      }

      this.last = { view: { ...view }, width, height, dpr, page, pixelsPerMillimetre: width * view.zoom / page.width };
      this.context.globalCompositeOperation = "source-over";

      return;
    }

    if (!standIn) {
      this.standIn = null;
    }

    // The page has already decided which dry strokes fit and should bake; do that before this frame's blit.
    for (const bake of bakes) {
      this.bake(bake, { view, settings });
    }

    context.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (settings.surface !== "web") {
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    if (this.settled) {
      const pixelsPerMillimetre = width * view.zoom / page.width;

      // the settled layer is kept where it was made; a pan only moves it. It is a device-pixel canvas, so
      // the CSS-pixel pan is scaled to device pixels as every mark origin is.
      context.drawImage(this.settled, (this.settledView.x - view.x) * pixelsPerMillimetre * dpr, (view.y - this.settledView.y) * pixelsPerMillimetre * dpr);
    }

    for (const item of items) {
      if (this.baked.has(item.id)) {
        continue;
      }

      const entry = this.entry(item.id, item.picture);
      const picture = this.picture(item, time);

      if (!entry || !picture) {
        continue;
      }

      this.place(context, picture, entry.mark, item.kind, item.origin, { x: 0, y: 0 }, item.target);
    }

    context.globalCompositeOperation = "source-over";
    this.last = { view: { ...view }, width, height, dpr, page, pixelsPerMillimetre: width * view.zoom / page.width };
  }
}
