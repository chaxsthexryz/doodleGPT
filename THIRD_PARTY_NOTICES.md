# Third-Party Notices

**DrawGPT** incorporates and builds upon the following open-source software and datasets:

## 1. PenGPT (`greydanus/pengpt`)
- **Copyright:** Sam Greydanus and contributors
- **License:** Apache License, Version 2.0 (see [LICENSE](LICENSE))
- **Source:** https://github.com/greydanus/pengpt
- **Usage:** Base stroke-transformer architecture, quantization/packing utilities, browser WebAssembly inference runtime, and base weights (`hand.npz`, `words.npz`, and the base `sketch` weights fine-tuned into DrawGPT's `sketch.npz`).

## 2. Wet Ink (`public/pen`)
- **Copyright:** Alex Stapleton
- **License:** MIT License (see `src/vendor/wet-ink/LICENSE`)
- **Source:** https://github.com/public/pen
- **Usage:** Real-time WebGL2 ink film, paper absorption/feathering, Kubelka–Munk pigment mixing, learned-hand motion engine, and light SVG renderer used in tackii's Wet Ink Pen & Signature Studio (`/wet-ink/`). Includes the CC0 Poly Haven `"Brown Photostudio 02"` room environment HDR (`public/rooms/brown_photostudio_02.hdr`).

## 3. OpenMoji
- **License:** Creative Commons Attribution-ShareAlike 4.0 International (CC BY-SA 4.0)
- **Source:** https://openmoji.org/ / https://github.com/hfg-gmuend/openmoji
- **Usage:** Curated hand-drawn doodle SVG outlines bundled in the app and outline SVGs used during sketch model fine-tuning.
