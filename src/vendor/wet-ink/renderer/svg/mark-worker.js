import { markPicture } from "./lite-svg.js";

/* Making a mark's SVG is a burst of pure JavaScript: doing it on the page's main thread is the long task that
   makes writing stutter. The worker makes the same picture from the same mark, and the page only waits for it. */
self.onmessage = ({ data }) => {
  const { id, mark } = data;

  try {
    self.postMessage({ id, picture: markPicture(mark) });
  } catch (error) {
    self.postMessage({ id, error: String(error?.message ?? error) });
  }
};
