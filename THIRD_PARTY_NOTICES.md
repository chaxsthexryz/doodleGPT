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

## 4. Informative Drawings (`carolineec/informative-drawings`)
- **Copyright:** Caroline Chan and contributors (Chan, Durand, Isola, "Learning to generate line drawings that convey geometry and semantics", CVPR 2022)
- **License:** MIT License
- **Source:** https://github.com/carolineec/informative-drawings
- **Usage:** Photo to line drawing model, converted to ONNX (`line-art.onnx`, served from models.tackii.com) and run in the browser for the Detailed mode of Photo to Line Drawing (`/photo-to-line-drawing/`).

## 5. ONNX Runtime Web (`microsoft/onnxruntime`)
- **Copyright:** Microsoft Corporation
- **License:** MIT License
- **Source:** https://github.com/microsoft/onnxruntime
- **Usage:** WebAssembly runtime (`onnxruntime-web`) that runs the line drawing model inside a Web Worker on the user's device.

## 6. MODNet (`ZHKKKe/MODNet`)
- **Copyright:** Zhanghan Ke and contributors (Ke et al., "MODNet: Real-Time Trimap-Free Portrait Matting via Objective Decomposition", AAAI 2022)
- **License:** Apache License, Version 2.0
- **Source:** https://github.com/ZHKKKe/MODNet (ONNX conversion: https://huggingface.co/Xenova/modnet, Apache-2.0)
- **Usage:** Portrait matting model (quantized ONNX, downloaded from Hugging Face) run in the browser by Photo to Line Drawing's Remove background option to drop the room behind a person before tracing.
