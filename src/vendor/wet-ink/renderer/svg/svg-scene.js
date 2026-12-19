import { inkLite, SETTLE } from "./lite.js";
import { rgbOf, transmittance } from "./lite-svg.js";
import { markBitmaps } from "./bitmap-pictures.js";
import { SvgCompositorClient, supportsCompositor } from "./svg-compositor-client.js";
import { createPenRecorder, findPixelsPerMillimetre, markFromPenStroke, planPenStrokes } from "./pen-mark.js";

/*
   The playground's SVG backend: it draws the same pen-down strokes as the WebGL renderer, at the same times,
   but with light ink's SVG and canvas picture instead of the simulation. Planned writing comes from the same
   performance the hand plays; freehand and calligraphy are recorded as they are drawn. The sheet's clock moves
   with the playground's, so a stroke is revealed only once its pen gets there.
*/

/** A live stroke is rebuilt after a pan this large, rather than sliding its antialiased picture; small moves translate. */
const PAN_REBUILD_PIXELS = 40;


/** The strokes whose pen has landed by `time`: only these are revealed, in the order they were drawn. */
export function strokesReached(strokes, time) {
  return strokes.filter((stroke) => time >= stroke.start);
}

/** A scratch canvas for one stroke's reveal, and a place to put the picture before it goes on the sheet. */
function createSurface(width, height) {
  const canvas = document.createElement("canvas");

  canvas.width = width;
  canvas.height = height;

  return { canvas, context: canvas.getContext("2d") };
}

export class SvgScene {
  constructor(canvas, onReady) {
    this.canvas = canvas;
    this.onReady = onReady;
    // The canvas is handed over on the first draw, after the page has sized it for this view. Once transferred
    // there is no way back, so browsers without the full set keep today's path.
    this.workerCapable = supportsCompositor(canvas);
    this.compositor = null;
    this.context = this.workerCapable ? null : canvas.getContext("2d");
    this.strokeIds = new WeakMap();
    this.nextStrokeId = 1;
    this.nextPicture = 1;
    this.ink = inkLite();
    this.recorder = createPenRecorder();
    this.planned = [];
    this.clock = 0;
    this.marks = new WeakMap();
    this.scratches = new WeakMap();
    this.ready = new WeakSet();
    this.settled = null;
    this.settledView = null;
    this.baked = new WeakSet();
    this.buildQueue = [];
    this.building = false;
    this.buildsLeft = 1;
    this.surfaceKey = "";
    this.stableKey = "";
    this.refineTimer = 0;
    this.generation = 0;
    this.rebuildQueue = [];
    this.rebuilding = false;
    this.rebuildTimer = 0;
    this.standIn = null;
    this.shown = null;
    this.environment = null;
  }

  /** The planned writing, then the lines drawn by hand, including the one still under the pen. */
  get strokes() {
    return [...this.planned, ...this.recorder.strokes, ...(this.recorder.current ? [this.recorder.current] : [])];
  }

  /** The sheet's clock, in the performance's seconds. */
  get time() {
    return this.clock;
  }

  /** Replaces the planned strokes with the ones in a performance (text, examples, highlighter sweeps). */
  setPlanned(performance, settings) {
    this.planned = planPenStrokes(performance, settings);
  }

  /** Records one live pen-down segment, in the sheet's millimetres. */
  penDown(from, to, seconds, pressure, settings, medium, turn = 0) {
    this.recorder.penDown(from, to, seconds, pressure, settings, medium, turn);
  }

  /** Moves the sheet's clock on, and lets the pen recorder finish a stroke the pen has left. */
  advance(seconds) {
    this.clock += seconds;
    this.recorder.advance(seconds);
  }

  /** Moves the sheet's clock to a time in the drawing, as when a saved drawing is opened. */
  seek(seconds) {
    const latest = this.strokes.reduce((last, stroke) => Math.max(last, stroke.start + stroke.duration + SETTLE.seconds), 0);

    this.clock = Number.isFinite(seconds) ? Math.max(0, seconds) : latest;
  }

  reset() {
    this.clock = 0;
    this.planned = [];
    this.recorder.reset();
    this.marks = new WeakMap();
    this.scratches = new WeakMap();
    this.ready = new WeakSet();
    this.settled = null;
    this.settledView = null;
    this.baked = new WeakSet();
    this.buildQueue = [];
    clearTimeout(this.refineTimer);
    clearTimeout(this.rebuildTimer);
    this.refineTimer = 0;
    this.rebuildTimer = 0;
    this.surfaceKey = "";
    this.stableKey = "";
    this.generation += 1;
    this.rebuildQueue = [];
    this.rebuilding = false;
    this.standIn = null;
    this.shown = null;
    this.environment = null;
    this.compositor?.reset();
  }

  /** True while a stroke is being drawn, or its ink is still settling. */
  get isAnimating() {
    let latest = 0;

    for (const stroke of this.strokes) {
      latest = Math.max(latest, stroke.start + stroke.duration + SETTLE.seconds);
    }

    return this.clock < latest;
  }

  /** The paper, and every stroke the pen has reached, at the sheet's clock. */
  draw(input) {
    if (!this.compositor && this.workerCapable) {
      try {
        this.compositor = new SvgCompositorClient(this.canvas);
      } catch {
        // The transfer did not happen; keep today's main-thread path on this canvas.
        this.workerCapable = false;
        this.context = this.canvas.getContext("2d");
      }
    }

    if (this.compositor) {
      this.drawInWorker(input);
      return;
    }

    const { page, view, width, height, dpr, settings, seed = 0 } = input;
    const { canvas, context } = this;
    // A picture depends on the zoom, but not on where the view is panned to: its origin does, and that is
    // cheap to move. Leaving x and y out of the key keeps following the pen from rebuilding every picture.
    // The eased zoom only ever approaches its goal, so its last digits must not keep changing the key.
    const key = [page.width, page.height, width, height, dpr, view.zoom.toFixed(6), settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      const old = this.shown;
      const sameCanvas = old && old.width === width && old.height === height && old.dpr === dpr;

      this.surfaceKey = key;
      this.generation += 1;
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = 0;
      this.rebuilding = false;
      this.rebuildQueue = [];

      // Keep the old pictures as stand-ins while a new view settles. The whole last frame is kept as one
      // picture for a zoom: drawing a hundred old marks scaled every frame costs more than drawing one
      // picture, and the sharp ones are built once the view stops. The settled layer is tied to one scale
      // and view, so it is dropped; its strokes fall back to their own pictures until they can bake again.
      if (sameCanvas && this.surfaceKey !== "") {
        this.keepStandIn(old);
      } else {
        this.standIn = null;
        this.stableKey = key;
      }

      this.settled = null;
      this.settledView = null;
      this.baked = new WeakSet();
      this.buildQueue = [];

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.refineAfterSettling();
    }

    // Build at most one new picture this frame: a long wait makes many strokes' pictures at once, and the
    // sheet fills in over the next few frames instead.
    this.buildsLeft = 1;

    const environment = { page, view, width, height, dpr, seed };

    this.environment = environment;

    const reached = strokesReached(this.strokes, this.clock);
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);

    if (this.standIn && this.stableKey !== this.surfaceKey) {
      // A zoom in progress: the last finished frame, scaled to the new view, stands in for the settled ink.
      // A stroke still being written or drying is drawn over it, so the writing goes on during the zoom
      // instead of freezing and jumping ahead when the view settles.
      context.setTransform(1, 0, 0, 1, 0, 0);
      this.placeStandIn(context, settings);

      for (const stroke of reached) {
        if (this.clock >= stroke.start + stroke.duration + SETTLE.seconds) {
          continue;
        }

        const mark = this.markFor(stroke, environment);

        if (!mark) {
          continue;
        }

        const drawn = this.pictureFor(stroke, mark, environment);

        if (drawn) {
          this.place(context, drawn, stroke, undefined, drawn.from ? this.targetOf(drawn.from, environment) : null);
        }
      }

      this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
      context.globalCompositeOperation = "source-over";

      return;
    }

    // Bake the run of finished, dry strokes into one layer, in order. Later frames draw that layer once
    // instead of every stroke again, and the pictures are not even asked for.
    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark || this.clock < stroke.start + stroke.duration + SETTLE.seconds) {
        break;
      }

      const drawn = this.pictureFor(stroke, mark, environment);

      // An old picture from a moving view is only a stand-in until its rebuilt mark is ready; baking it
      // would put it in the settled layer at the wrong scale for good.
      if (!drawn || drawn.from) {
        break;
      }

      const moved = this.settledView
        ? { x: (view.x - this.settledView.x) * pixelsPerMillimetre, y: (this.settledView.y - view.y) * pixelsPerMillimetre }
        : { x: 0, y: 0 };

      // Leave a stroke that does not fit completely inside the settled canvas in the frame layer: the
      // settled layer is clipped to its canvas, so baking a partly off-screen picture would lose the part
      // that a later pan brings into view. Keep the order too: no later stroke is baked past this one.
      if (!this.bake(drawn, stroke, settings, moved, view)) {
        break;
      }

      this.baked.add(stroke);
    }

    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, canvas.width, canvas.height);

    if (settings.surface !== "web") {
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, canvas.width, canvas.height);
    }

    if (this.settled) {
      // the settled layer is kept where it was made; a pan only moves it. Its canvas is in device pixels,
      // as the pictures' origins are, so the pan in CSS pixels is scaled too.
      context.drawImage(this.settled, (this.settledView.x - view.x) * pixelsPerMillimetre * dpr, (view.y - this.settledView.y) * pixelsPerMillimetre * dpr);
    }

    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark) {
        continue;
      }

      const drawn = this.pictureFor(stroke, mark, environment);

      if (!drawn) {
        continue;
      }

      this.place(context, drawn, stroke, undefined, drawn.from ? this.targetOf(drawn.from, environment) : null);
    }

    // start a queued picture even if no new stroke asked for one this frame
    this.startBuild();
    this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
    context.globalCompositeOperation = "source-over";
  }

  /**
   * The same scene when the canvas belongs to the compositor worker. The page still decides which strokes are
   * reached, builds their marks and pictures, and keeps the settled layer's bookkeeping; the worker does every
   * pixel of the frame. Only the frame's inputs cross the boundary.
   */
  drawInWorker({ page, view, width, height, dpr, settings, seed = 0 }) {
    // A picture depends on the zoom, but not on where the view is panned to (see draw).
    const key = [page.width, page.height, width, height, dpr, view.zoom.toFixed(6), settings.surface, settings.paperColor].join("|");

    if (key !== this.surfaceKey) {
      const old = this.shown;
      const sameCanvas = old && old.width === width && old.height === height && old.dpr === dpr;

      this.surfaceKey = key;
      this.generation += 1;
      clearTimeout(this.rebuildTimer);
      this.rebuildTimer = 0;
      this.rebuilding = false;
      this.rebuildQueue = [];

      if (sameCanvas && this.surfaceKey !== "") {
        // The worker keeps the pixels of the old frame; the page only records the view they were made at.
        this.keepStandIn(old);
      } else {
        this.standIn = null;
        this.stableKey = key;
      }

      this.settled = null;
      this.settledView = null;
      this.baked = new WeakSet();
      this.buildQueue = [];

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.refineAfterSettling();
    }

    // Build at most one new picture this frame, as on the page's own path.
    this.buildsLeft = 1;

    const environment = { page, view, width, height, dpr, seed };

    this.environment = environment;

    const reached = strokesReached(this.strokes, this.clock);
    const pixelsPerMillimetre = findPixelsPerMillimetre(page.width, width, view.zoom);

    if (this.standIn && this.stableKey !== this.surfaceKey) {
      // A zoom in progress: the worker scales its last finished frame, and the strokes still being written
      // or drying are drawn over it so the writing does not freeze until the view settles.
      const items = [];

      for (const stroke of reached) {
        if (this.clock >= stroke.start + stroke.duration + SETTLE.seconds) {
          continue;
        }

        const mark = this.markFor(stroke, environment);

        if (!mark) {
          continue;
        }

        const drawn = this.displayForWorker(stroke, mark, environment);

        if (drawn) {
          const item = {
            id: this.idFor(stroke),
            picture: drawn.picture,
            start: stroke.start,
            duration: stroke.duration,
            kind: stroke.kind,
            origin: { ...drawn.mark.origin },
          };

          if (drawn.from) {
            item.target = this.targetOf(drawn.from, environment);
          }

          items.push(item);
        }
      }

      this.compositor.frame({
        key, time: this.clock, page, view, width, height, dpr, settings,
        standIn: true, bakes: [], items,
      });
      this.startBuild();
      this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };

      return;
    }

    const bakes = [];

    // Bake the run of finished, dry strokes, in order. The page's own path breaks at the first one that is
    // not ready or would be clipped, and so does this one.
    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark || this.clock < stroke.start + stroke.duration + SETTLE.seconds) {
        break;
      }

      const drawn = this.displayForWorker(stroke, mark, environment);

      // As on the page's own path, an old stand-in must not be baked at the new view's scale.
      if (!drawn || drawn.from) {
        break;
      }

      const moved = this.settledView
        ? { x: (view.x - this.settledView.x) * pixelsPerMillimetre, y: (this.settledView.y - view.y) * pixelsPerMillimetre }
        : { x: 0, y: 0 };

      if (!this.fitsSettled(drawn.mark, moved)) {
        break;
      }

      if (!this.settled) {
        this.settled = { inWorker: true };
        this.settledView = { x: view.x, y: view.y };
      }

      bakes.push({
        id: this.idFor(stroke),
        picture: drawn.picture,
        origin: { ...drawn.mark.origin },
        moved,
        kind: stroke.kind,
      });
      this.baked.add(stroke);
    }

    const items = [];

    for (const stroke of reached) {
      if (this.baked.has(stroke)) {
        continue;
      }

      const mark = this.markFor(stroke, environment);

      if (!mark) {
        continue;
      }

      const drawn = this.displayForWorker(stroke, mark, environment);

      if (drawn) {
        const item = {
          id: this.idFor(stroke),
          picture: drawn.picture,
          start: stroke.start,
          duration: stroke.duration,
          kind: stroke.kind,
          origin: { ...drawn.mark.origin },
        };

        // A picture made for an older view is drawn into where that view now sits, not at its old origin.
        if (drawn.from) {
          item.target = this.targetOf(drawn.from, environment);
        }

        items.push(item);
      }
    }

    this.compositor.frame({
      key, time: this.clock, page, view, width, height, dpr, settings,
      standIn: false, bakes, items,
    });

    this.startBuild();
    this.shown = { view: { ...view }, width, height, dpr, key, page, pixelsPerMillimetre };
  }

  /** The newest ready picture in a mark entry's chain of stand-ins, if there is one. */
  shownEntry(entry) {
    for (let known = entry; known; known = known.fallback) {
      if (known.mark && this.ready.has(known.mark)) {
        return known;
      }
    }

    return null;
  }

  /** The mark version that would be shown for a stroke, without making its reveal pixels. */
  displayForWorker(stroke, mark, environment) {
    const entry = this.marks.get(stroke);

    if (this.ready.has(mark)) {
      // A ready picture made for an older view is still shown, scaled, until the rebuilt one is ready.
      return entry.key !== this.surfaceKey ? { mark, picture: entry.picture, from: entry } : { mark, picture: entry.picture };
    }

    const standIn = entry && entry.mark === mark && entry.key !== this.surfaceKey;

    if (!standIn) {
      this.warm(stroke, mark, environment);
    }

    const from = this.shownEntry(entry);

    if (!from) {
      return null;
    }

    return { mark: from.mark, picture: from.picture, from };
  }

  /** Whether a mark's whole picture can go into the settled layer without being clipped by its canvas. */
  fitsSettled(mark, moved) {
    const scale = mark.dpr;
    const x = Math.round(mark.origin.x * scale + moved.x * scale), y = Math.round(mark.origin.y * scale + moved.y * scale);
    const width = Math.ceil(mark.width * scale), height = Math.ceil(mark.height * scale);

    return !(x < 0 || y < 0 || x + width > this.canvas.width || y + height > this.canvas.height);
  }

  /** A stable number for one stroke, which the worker uses to keep its marks and pictures apart. */
  idFor(stroke) {
    let id = this.strokeIds.get(stroke);

    if (!id) {
      id = this.nextStrokeId++;
      this.strokeIds.set(stroke, id);
    }

    return id;
  }

  /**
   * Decode one mark's SVG pictures on the page, then hand them to the worker once. The entry is the one the
   * build was queued for: a live stroke may have moved on to a newer version meanwhile, and this picture is
   * still useful as its stand-in. Only a new view or sheet (a new generation) throws the work away.
   */
  async buildInWorker(stroke, mark, entry, generation) {
    if (!entry || entry.mark !== mark) {
      return false;
    }

    const { lines, whole, strokes } = await markBitmaps(mark);

    if (generation !== this.generation) {
      whole.close?.();
      strokes.forEach((strokePicture) => strokePicture.close?.());

      return false;
    }

    this.compositor.pictures({
      id: this.idFor(stroke),
      picture: entry.picture,
      mark,
      lines,
      transmittance: mark.theme === "dark" ? null : transmittance(rgbOf(mark.surface), rgbOf(mark.colour)),
      whole,
      strokes,
    });

    return true;
  }

  /** Keep the last finished frame as the one picture that stands in while a zoom settles. */
  keepStandIn(old) {
    if (this.standIn) {
      return;
    }

    if (this.compositor) {
      // The worker has the old frame's pixels and copies them itself when the key changes.
      this.standIn = { view: old.view, width: old.width, height: old.height, dpr: old.dpr, pixelsPerMillimetre: old.pixelsPerMillimetre };

      return;
    }

    const canvas = document.createElement("canvas");

    canvas.width = this.canvas.width;
    canvas.height = this.canvas.height;
    canvas.getContext("2d").drawImage(this.canvas, 0, 0);
    this.standIn = { canvas, view: old.view, width: old.width, height: old.height, dpr: old.dpr, pixelsPerMillimetre: old.pixelsPerMillimetre };
  }

  placeStandIn(context, settings) {
    const from = this.standIn, environment = this.environment;
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (environment.dpr / from.dpr);
    const x = environment.width / 2 + ((0 - from.width / 2) / from.pixelsPerMillimetre + from.view.x - environment.view.x) * pixelsPerMillimetre;
    const y = environment.height / 2 - ((from.height / 2 - 0) / from.pixelsPerMillimetre + from.view.y - environment.view.y) * pixelsPerMillimetre;
    const left = x * environment.dpr, top = y * environment.dpr;
    const width = from.canvas.width * scale, height = from.canvas.height * scale;

    if (settings.surface === "web") {
      context.clearRect(0, 0, this.canvas.width, this.canvas.height);
    } else if (!(left <= 0 && top <= 0 && left + width >= this.canvas.width && top + height >= this.canvas.height)) {
      // Zooming out shows sheet the old frame did not: paper around it. Zooming in, the frame covers all.
      context.fillStyle = settings.paperColor;
      context.fillRect(0, 0, this.canvas.width, this.canvas.height);
    }

    context.drawImage(from.canvas, left, top, width, height);
  }

  /** Where a picture made for an older view sits now, in device pixels. */
  targetOf(from, environment) {
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const scale = (pixelsPerMillimetre / from.pixelsPerMillimetre) * (environment.dpr / from.mark.dpr);
    const x = environment.width / 2 + ((from.mark.origin.x - from.width / 2) / from.pixelsPerMillimetre + from.view.x - environment.view.x) * pixelsPerMillimetre;
    const y = environment.height / 2 - ((from.height / 2 - from.mark.origin.y) / from.pixelsPerMillimetre + from.view.y - environment.view.y) * pixelsPerMillimetre;

    return { x: x * environment.dpr, y: y * environment.dpr, width: from.mark.width * from.mark.dpr * scale, height: from.mark.height * from.mark.dpr * scale };
  }

  onScreen(from, environment) {
    const target = this.targetOf(from, environment);

    return target.x < environment.width * environment.dpr && target.y < environment.height * environment.dpr && target.x + target.width > 0 && target.y + target.height > 0;
  }

  /** Replace one stroke's old picture with one for the settled view, a task at a time. */
  startRebuilds() {
    if (this.rebuilding || !this.rebuildQueue.length) {
      return;
    }

    this.rebuilding = true;

    const generation = this.generation;

    this.rebuildTimer = setTimeout(() => {
      this.rebuildTimer = 0;
      this.rebuilding = false;

      const stroke = this.rebuildQueue.shift();

      if (!stroke) {
        return;
      }

      stroke.rebuilding = false;

      if (generation !== this.generation || this.stableKey !== this.surfaceKey) {
        this.rebuildQueue = [];

        return;
      }

      const known = this.marks.get(stroke), environment = this.environment;

      if (!known || !environment || known.key === this.surfaceKey) {
        this.startRebuilds();

        return;
      }

      // Only what is on the sheet now: an off-screen stroke can wait until a pan brings it in.
      if (!this.onScreen(known, environment)) {
        this.startRebuilds();

        return;
      }

      const mark = markFromPenStroke(stroke, environment);
      const entry = {
        version: stroke.version ?? 0,
        picture: this.nextPicture++,
        mark,
        view: { x: environment.view.x, y: environment.view.y },
        key: this.surfaceKey,
        pixelsPerMillimetre: findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom),
        width: environment.width,
        height: environment.height,
        fallback: known,
      };

      this.marks.set(stroke, entry);

      if (mark) {
        this.warm(stroke, mark, environment);
      }

      this.startRebuilds();
    }, 0);
  }

  /** Put a picture on a canvas, with the highlighter's dye going over what is already there. */
  place(context, drawn, stroke, moved = { x: 0, y: 0 }, target = null) {
    const origin = drawn.mark.origin ?? { x: 0, y: 0 };
    const scale = drawn.mark.dpr;

    context.globalCompositeOperation = stroke.kind === "band" ? "multiply" : "source-over";

    if (target) {
      context.drawImage(drawn.picture, target.x, target.y, target.width, target.height);

      return;
    }

    context.drawImage(drawn.picture, Math.round(origin.x * scale + moved.x * scale), Math.round(origin.y * scale + moved.y * scale));
  }

  /**
   * Add one finished, dry stroke to the settled layer, at the view that layer was made for. Returns false,
   * without baking, when the picture would have to be clipped by the settled canvas.
   */
  bake(drawn, stroke, settings, moved, view) {
    const origin = drawn.mark.origin ?? { x: 0, y: 0 };
    const scale = drawn.mark.dpr;
    const x = Math.round(origin.x * scale + moved.x * scale), y = Math.round(origin.y * scale + moved.y * scale);
    const width = drawn.picture.width, height = drawn.picture.height;

    if (x < 0 || y < 0 || x + width > this.canvas.width || y + height > this.canvas.height) {
      return false;
    }

    if (!this.settled) {
      this.settled = document.createElement("canvas");
      this.settled.width = this.canvas.width;
      this.settled.height = this.canvas.height;
      this.settledView = { x: view.x, y: view.y };

      if (settings.surface !== "web") {
        // opaque: the layer is paper and ink all the way across, so it can be drawn without blending
        const context = this.settled.getContext("2d", { alpha: false });

        context.fillStyle = settings.paperColor;
        context.fillRect(0, 0, this.settled.width, this.settled.height);
      }
    }

    const context = this.settled.getContext("2d");

    this.place(context, drawn, stroke, moved);
    context.globalCompositeOperation = "source-over";

    return true;
  }

  /** A canvas the size of one mark's cropped picture, kept for its reveal frames. */
  scratchFor(mark) {
    let scratch = this.scratches.get(mark);

    if (!scratch) {
      scratch = createSurface(Math.ceil(mark.width * mark.dpr), Math.ceil(mark.height * mark.dpr));
      this.scratches.set(mark, scratch);
    }

    return scratch;
  }

  /** Once the view stops changing, rebuild its pictures at the final scale; until then old pictures stand in. */
  refineAfterSettling() {
    clearTimeout(this.refineTimer);
    this.refineTimer = setTimeout(() => {
      this.refineTimer = 0;

      if (this.stableKey === this.surfaceKey) {
        return;
      }

      this.stableKey = this.surfaceKey;
      this.buildQueue = [];
      this.standIn = null;

      for (const stroke of this.strokes) {
        stroke.warming = null;
        stroke.rebuilding = false;
      }

      this.onReady();
    }, 120);
  }

  /** One stroke as a light-ink mark for the view shown now. */
  markFor(stroke, environment) {
    const known = this.marks.get(stroke);
    const version = stroke.version ?? 0;
    const pixelsPerMillimetre = findPixelsPerMillimetre(environment.page.width, environment.width, environment.view.zoom);
    const view = { x: environment.view.x, y: environment.view.y };

    if (known && known.version === version) {
      if (!known.mark) {
        return null;
      }

      if (known.key !== this.surfaceKey) {
        // The view is still changing: the old picture, drawn scaled, is the best there is until it settles.
        if (this.stableKey !== this.surfaceKey) {
          return known.mark;
        }

        // Build one stroke's new picture per task, starting with what is on the sheet now. Mark creation
        // itself is work, so it is spread too: doing every reached stroke in this frame is a long task.
        if (!stroke.rebuilding && this.onScreen(known, environment)) {
          stroke.rebuilding = true;
          this.rebuildQueue.push(stroke);
          this.startRebuilds();
        }

        return known.mark;
      }

      // A baked stroke is in the settled layer, which is moved as a whole. A live stroke is rebuilt after a
      // large pan instead: reusing its picture can move an antialiased edge by less than a pixel but change
      // which side of a filter threshold a sample falls on. Small moves only translate, so following the
      // pen does not rebuild pictures every frame.
      const dry = this.clock >= stroke.start + stroke.duration + SETTLE.seconds;
      const moved = Math.hypot(known.view.x - environment.view.x, known.view.y - environment.view.y) * pixelsPerMillimetre;
      if (!this.baked.has(stroke) && !dry && moved > PAN_REBUILD_PIXELS) {
        // Keep the old picture in its new place while the rebuilt one is being made.
        known.mark.origin.x += (known.view.x - environment.view.x) * pixelsPerMillimetre;
        known.mark.origin.y += (environment.view.y - known.view.y) * pixelsPerMillimetre;

        const mark = markFromPenStroke(stroke, environment);
        const entry = { version, picture: this.nextPicture++, mark, view, key: this.surfaceKey, pixelsPerMillimetre, width: environment.width, height: environment.height, fallback: known };

        this.marks.set(stroke, entry);

        return mark;
      }

      // the same picture, moved by the pan since it was made
      known.mark.origin.x += (known.view.x - environment.view.x) * pixelsPerMillimetre;
      known.mark.origin.y += (environment.view.y - known.view.y) * pixelsPerMillimetre;
      known.view = view;

      return known.mark;
    }

    const mark = markFromPenStroke(stroke, environment);
    const entry = { version, picture: this.nextPicture++, mark, view, key: this.surfaceKey, pixelsPerMillimetre, width: environment.width, height: environment.height, fallback: known?.mark ? known : null };

    this.marks.set(stroke, entry);

    return mark;
  }

  /**
   * The stroke's picture at the sheet's clock: the whole picture once the pen has finished and the ink has
   * settled, else the finished picture masked to the part drawn so far. Null until the picture is ready;
   * warming it calls onReady, so the playground draws again. While the sharp picture is not ready, the
   * previous one is returned with its `from` view so it can stand in, scaled.
   */
  pictureFor(stroke, mark, environment) {
    const local = this.clock - stroke.start;
    const entry = this.marks.get(stroke);
    let from = null;

    if (!this.ready.has(mark)) {
      const standIn = entry && entry.mark === mark && entry.key !== this.surfaceKey;

      if (!standIn) {
        this.warm(stroke, mark, environment);
      }

      from = this.shownEntry(entry);

      if (!from) {
        return null;
      }

      mark = from.mark;
    } else if (entry && entry.key !== this.surfaceKey) {
      // It is ready, but for an older view: draw it where that view sits now until its rebuild arrives.
      from = entry;
    } else {
      stroke.readyMark = mark;
    }

    const scratch = this.scratchFor(mark);
    const frame = {
      t: Math.min(local, mark.duration + SETTLE.seconds),
      final: local >= mark.duration + SETTLE.seconds,
      canvas: scratch.canvas,
      context: scratch.context,
      signal: new AbortController().signal,
    };

    const picture = this.ink.frame(mark, frame);

    if (picture && typeof picture.then === "function") {
      picture.then((ready) => {
        if (ready) {
          this.onReady();
        }
      });

      return null;
    }

    return { picture, mark, ...(from ? { from } : {}) };
  }

  warm(stroke, mark, environment) {
    if (this.ready.has(mark) || stroke.warming === mark) {
      return;
    }

    // Queue every reached stroke that still needs a picture. `startBuild` starts at most one per frame while
    // frames keep coming; once they stop, each finished build starts the next one itself. A live stroke's
    // newer version replaces its older queued work, so a slow build never leaves a long queue of dead marks.
    const entry = this.marks.get(stroke);

    stroke.warming = mark;
    this.buildQueue = this.buildQueue.filter((item) => item.stroke !== stroke);
    this.buildQueue.push({ stroke, mark, entry, generation: this.generation });
    this.startBuild();
  }

  /**
   * Start the next queued picture in a task of its own. A frame gets one start; a finished build gets the
   * next one even if no frame follows, so a reached stroke can never be left waiting for a redraw that never
   * comes. Each completed build also asks for a redraw, which bakes the newly ready strokes.
   */
  startBuild(chained = false) {
    while (!this.building && this.buildQueue.length) {
      if (!chained && this.buildsLeft <= 0) {
        return;
      }

      const { stroke, mark, entry, generation } = this.buildQueue.shift();

      if (this.ready.has(mark) || !entry || entry.mark !== mark) {
        continue;
      }

      if (!chained) {
        this.buildsLeft -= 1;
      }

      this.building = true;

      const scratch = this.scratchFor(mark);
      const frame = {
        t: mark.duration + SETTLE.seconds,
        final: true,
        canvas: scratch.canvas,
        context: scratch.context,
        signal: new AbortController().signal,
      };

      // Build in a task of its own, after this frame: one big picture cannot then make a long task out of a
      // frame's drawing and motion graphs as well. A new view or sheet drops the work before it starts.
      setTimeout(() => {
        const done = () => {
          this.building = false;
          this.startBuild(true);
          this.onReady();
        };

        if (generation !== this.generation) {
          done();
          return;
        }

        if (this.compositor) {
          this.buildInWorker(stroke, mark, entry, generation).then((built) => {
            if (built) {
              this.ready.add(mark);

              if (stroke.warming === mark) {
                stroke.warming = null;
              }
            } else if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          }, () => {
            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          });

          return;
        }

        const picture = this.ink.frame(mark, frame);

        if (picture && typeof picture.then === "function") {
          picture.then(() => {
            this.ready.add(mark);

            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          }, () => {
            if (stroke.warming === mark) {
              stroke.warming = null;
            }

            done();
          });
        } else {
          this.ready.add(mark);
          stroke.warming = null;
          done();
        }
      }, 0);

      return;
    }
  }
}
