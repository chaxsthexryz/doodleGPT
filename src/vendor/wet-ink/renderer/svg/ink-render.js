import { drawnSoFar, dryingTime, afterLift, SETTLE, WET } from "./ink-drying.js";
import { hex, toSrgb } from "./lite-svg.js";

/*
   The per-frame pixels of a light-ink mark: its finished picture masked to the part of each stroke the pen
   has reached, then the wet stage multiplied over it. This runs on the page's canvas (lite.js) and, when the
   browser can transfer the canvas, inside the SVG compositor worker (svg-compositor-worker.js). Nothing here
   touches the DOM: it only needs a canvas-like surface, so an OffscreenCanvas in the worker is enough.
*/

/** A canvas, on the page or in a worker, at a device-pixel size. */
export function newCanvas(width, height) {
  let canvas;

  if (typeof document !== "undefined" && typeof document.createElement === "function") {
    canvas = document.createElement("canvas");
  } else if (typeof OffscreenCanvas !== "undefined") {
    canvas = new OffscreenCanvas(width, height);
  } else {
    throw new Error("no canvas available for the SVG renderer");
  }

  canvas.width = width;
  canvas.height = height;

  return canvas;
}

/** a canvas the size of another, kept on `entry` under `name`, and its context */
function spare(entry, name, of) {
  const kept = entry.scratch ??= {};
  let [canvas, context] = kept[name] ?? [];

  if (!canvas) {
    canvas = newCanvas(of.width, of.height);
    context = canvas.getContext("2d");
    kept[name] = [canvas, context];
  }

  if (canvas.width !== of.width || canvas.height !== of.height) {
    canvas.width = of.width;
    canvas.height = of.height;
  }

  return [canvas, context];
}

/** What the wet ink looks like at f.t, as the levels the wet stage would paint: equal levels mean an identical frame. Null once the ink is dry and there is no wet stage at all. */
function wetKeyOf(mark, frame, entry) {
  if (!entry.transmittance || frame.t >= mark.duration + SETTLE.dry) {
    return null;
  }

  const lifted = afterLift(frame.t - mark.duration);
  let key = "";

  // by this point the pen has finished every stroke of the mark, so every point counts
  mark.strokes.forEach((st, k) => {
    const local = frame.t - st.start;

    for (const p of entry.lines[k] ?? []) {
      const extra = WET.extra * p.rel * Math.exp(-(local - p.t) / dryingTime(p.speed)) * lifted;

      key += Math.round(extra / (WET.extra * 1.5) * WET.levels) + ",";
    }

    key += "|";
  });

  return key;
}

/** The finished picture masked to the part of each stroke the pen has reached by f.t, the newest ink wet. */
export function reveal(mark, frame, picture, entry) {
  if (frame.t >= mark.duration) {
    // the pen has finished: the whole picture, with what is still wet settling on it. Once the wet levels
    // stop changing, the frame made for the last one is still exactly right: no redraw and no readback.
    const key = wetKeyOf(mark, frame, entry);

    if (key === null) {
      return picture;
    }

    if (key === entry.wetKey && entry.wetCanvas === frame.canvas) {
      return frame.canvas;
    }

    const { context } = frame;

    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
    context.drawImage(picture, 0, 0, frame.canvas.width, frame.canvas.height);
    context.restore();

    wetStage(mark, frame, entry);
    entry.wetKey = key;
    entry.wetCanvas = frame.canvas;

    return frame.canvas;
  }

  const { context } = frame;

  if (entry.strokes.length) {
    // each stroke from its own picture, through its own mask, laid in stroke order: where a later stroke
    // starts on an earlier one, its ink shows only once its own pen gets there
    context.save();
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);

    const [one, o] = spare(entry, "one", frame.canvas), [mask, m] = spare(entry, "mask", frame.canvas);

    mark.strokes.forEach((st, k) => {
      const pts = drawnSoFar(entry.lines[k]?.length ? entry.lines[k] : st.points, frame.t - st.start);

      if (!pts.length || !entry.strokes[k]) {
        return;
      }

      // the stroke's mask on a canvas of its own, applied as an image: a path that draws nothing (the
      // instant the pen lands) would not mask at all if stroked straight onto the picture
      m.setTransform(1, 0, 0, 1, 0, 0);
      m.clearRect(0, 0, mask.width, mask.height);
      m.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
      m.lineCap = "round";
      m.lineJoin = "round";
      m.strokeStyle = "#000";
      m.lineWidth = st.width * 1.08 + 2 / mark.dpr;
      m.beginPath();
      pts.forEach((p, i) => (i ? m.lineTo(p.x, p.y) : m.moveTo(p.x, p.y)));
      m.stroke();
      o.globalCompositeOperation = "source-over";
      o.clearRect(0, 0, one.width, one.height);
      o.drawImage(entry.strokes[k], 0, 0, one.width, one.height);
      o.globalCompositeOperation = "destination-in";
      o.drawImage(mask, 0, 0);
      context.drawImage(one, 0, 0);
    });
    context.restore();

    if (entry.transmittance) {
      wetStage(mark, frame, entry);
    }

    return frame.canvas;
  }

  // one mask for every stroke the pen has reached (masking stroke by stroke would erase the earlier ones)
  const [mask, m] = spare(entry, "mask", frame.canvas);

  m.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
  m.lineCap = "round";
  m.lineJoin = "round";
  m.strokeStyle = "#000";

  mark.strokes.forEach((st, k) => {
    // the filled-in centreline: samples can be far apart where the pen is fast, and straight lines between
    // them would cut off the curve's ink
    const pts = drawnSoFar(entry.lines[k]?.length ? entry.lines[k] : st.points, frame.t - st.start);

    if (!pts.length) {
      return;
    }

    // the line's own width and two device pixels: any wider, and where a stroke passes near its start the
    // finished end would show before the pen gets there
    m.lineWidth = st.width * 1.08 + 2 / mark.dpr;
    m.beginPath();
    pts.forEach((p, i) => (i ? m.lineTo(p.x, p.y) : m.moveTo(p.x, p.y)));
    m.stroke();
  });

  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.clearRect(0, 0, frame.canvas.width, frame.canvas.height);
  context.drawImage(picture, 0, 0, frame.canvas.width, frame.canvas.height);
  context.globalCompositeOperation = "destination-in";
  context.drawImage(mask, 0, 0);
  context.restore();

  if (entry.transmittance) {
    wetStage(mark, frame, entry);
  }

  return frame.canvas;
}

/** The wet ink over a reveal frame: runs of the line drawn so far at one wetness each, multiplied into the frame's colour as more of the same dye. */
function wetStage(mark, frame, entry) {
  // after the lift the ink is dry by SETTLE.dry; past it there is no wet layer to make at all
  if (frame.t >= mark.duration + SETTLE.dry) {
    return;
  }

  const T = entry.transmittance;
  // the wet ink as its own layer: empty where dry, painted opaque where wet (later runs cover earlier ones,
  // so nothing is laid twice), then multiplied in once
  const [layer, w] = spare(entry, "wet", frame.canvas);
  let wet = false;
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;

  w.setTransform(1, 0, 0, 1, 0, 0);
  w.globalCompositeOperation = "source-over";
  w.clearRect(0, 0, layer.width, layer.height);
  w.setTransform(mark.dpr, 0, 0, mark.dpr, 0, 0);
  w.lineCap = "round";
  w.lineJoin = "round";

  mark.strokes.forEach((st, k) => {
    const local = frame.t - st.start, pts = [];

    for (const p of entry.lines[k] ?? []) {
      if (p.t > local) {
        const a = pts.at(-1);

        if (a) {
          const u = (local - a.t) / Math.max(p.t - a.t, 1e-6);

          pts.push({ ...p, x: a.x + (p.x - a.x) * u, y: a.y + (p.y - a.y) * u, t: local });
        }

        break;
      }

      pts.push(p);
    }

    if (!pts.length) {
      return;
    }

    // each point deeper by WET.extra of its own density, fading with its age over its drying time, and all of
    // it drying once the pen has lifted
    const lifted = afterLift(frame.t - mark.duration);
    const extra = pts.map((p) => WET.extra * p.rel * Math.exp(-(local - p.t) / dryingTime(p.speed)) * lifted);
    const level = extra.map((x) => Math.round(x / (WET.extra * 1.5) * WET.levels));

    for (let a = 0; a < pts.length;) {
      let b = a;

      while (b < pts.length - 1 && level[b + 1] === level[a]) {
        b++;
      }

      const x = level[a] / WET.levels * WET.extra * 1.5;

      if (x > .01) {
        wet = true;
        w.strokeStyle = hex(T.map((t) => toSrgb(t ** x)));
        // wet ink is deepest in the line's core, where the film is thickest; its edges are thin film already
        w.lineWidth = Math.max(...pts.slice(a, b + 1).map((p) => p.w)) * .7;

        const reach = w.lineWidth * .5;

        for (let i = a; i <= Math.min(b + 1, pts.length - 1); i++) {
          left = Math.min(left, pts[i].x - reach);
          right = Math.max(right, pts[i].x + reach);
          top = Math.min(top, pts[i].y - reach);
          bottom = Math.max(bottom, pts[i].y + reach);
        }

        w.beginPath();
        w.moveTo(pts[a].x, pts[a].y);

        for (let i = a + 1; i <= Math.min(b + 1, pts.length - 1); i++) {
          w.lineTo(pts[i].x, pts[i].y);
        }

        if (b === a) {
          w.lineTo(pts[a].x + .01, pts[a].y);
        }

        w.stroke();
      }

      a = b + 1;
    }
  });

  if (!wet) {
    return;
  }

  // multiply the colour where the layer is wet, leaving every pixel's opacity as it is (canvas compositing
  // cannot: it would change the edges' opacity or tint them). Any wet coverage counts in full, as it did
  // before; blending by the wet layer's antialiased alpha made its edges visibly lighter.
  const { context } = frame, scale = mark.dpr;
  const x = Math.max(0, Math.floor(left * scale) - 2), y = Math.max(0, Math.floor(top * scale) - 2);
  const width = Math.min(frame.canvas.width, Math.ceil(right * scale) + 2) - x;
  const height = Math.min(frame.canvas.height, Math.ceil(bottom * scale) + 2) - y;

  if (width <= 0 || height <= 0) {
    return;
  }

  const image = context.getImageData(x, y, width, height), px = image.data, wl = w.getImageData(x, y, width, height).data;

  for (let i = 0; i < px.length; i += 4) {
    if (!wl[i + 3] || !px[i + 3]) {
      continue;
    }

    px[i] = px[i] * wl[i] / 255;
    px[i + 1] = px[i + 1] * wl[i + 1] / 255;
    px[i + 2] = px[i + 2] * wl[i + 2] / 255;
  }

  context.putImageData(image, x, y);
}
