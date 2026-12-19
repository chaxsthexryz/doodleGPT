import { SvgCompositor } from "./svg-compositor.js";

/* The page's SVG canvas lives here once transferred. The worker owns the settled layer, the reveals, the wet
   stage and the final blit; the page sends only frame inputs and already-decoded pictures. */
let compositor = null;

self.onmessage = ({ data }) => {
  try {
    if (data.type === "init") {
      compositor = new SvgCompositor(data.canvas);
    } else {
      compositor?.handle(data);

      if (data.type === "frame" && data.ack) {
        self.postMessage({ type: "drawn", seq: data.seq });
      }
    }
  } catch (error) {
    // A thrown frame must not leave the page waiting forever with no clue.
    console.error("SVG compositor:", error);
    self.postMessage({ type: "error", error: String(error?.message ?? error) });
  }
};
