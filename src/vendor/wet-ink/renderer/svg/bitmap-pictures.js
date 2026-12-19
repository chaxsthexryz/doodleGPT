import { markPictureInWorker } from "./lite.js";

/*
   A mark's pictures for the worker compositor. The SVG text is still built by mark-worker.js; SVG decoding
   stays on the page because Chrome cannot decode an SVG in a worker (a worker has no Image). The decoded
   ImageBitmap is transferred to the worker once, and the page never sees the picture's pixels again.
*/

/** One SVG document as an ImageBitmap, decoded on the page. */
export async function svgBitmap(svg) {
  if (typeof createImageBitmap !== "function") {
    throw new Error("createImageBitmap is not available");
  }

  const url = URL.createObjectURL(new Blob([svg], { type: "image/svg+xml" }));
  const image = new Image();

  try {
    image.src = url;
    await image.decode();

    // createImageBitmap(blob with SVG) does not work in every browser's worker; the page's decoded image is
    // the reliable source, and its bitmap is transferable.
    return await createImageBitmap(image);
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The whole mark's picture, and each pen stroke's own picture when a reveal needs to uncover them separately. */
export async function markBitmaps(mark) {
  const { svg, lines, strokeSvgs } = await markPictureInWorker(mark);
  const own = strokeSvgs.length > 1 ? await Promise.all(strokeSvgs.map(svgBitmap)) : [];

  return { lines, whole: await svgBitmap(svg), strokes: own };
}
