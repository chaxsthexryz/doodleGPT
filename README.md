# DrawGPT

A 100% client-side AI handwriting & pen-sketch studio that runs neural stroke synthesis directly inside the browser via WebAssembly — with zero backend GPU cost.

![DrawGPT v4 scoreboard](assets/samples/scoreboard_v4.jpg)

## Features

- **Neural Handwriting (`hand.npz`, ~5.8 MB):** Runs locally in a Web Worker using WebAssembly SIMD across 1,192 handwriting styles, rendered with a calligraphic fountain-pen nib or fine-liner.
- **AI Pen Drawing (`sketch.npz` v4 + `words.npz`, ~76 MB):** FLUX-distilled + Qwen-DPO 54M drawing model with 4 selectable variations across 10 styles and a `Simple (~12)` stroke control (0% loops across 640 eval tests).
- **160 Instant Curated Doodles:** Clean hand-picked OpenMoji & FLUX-traced vector outlines for letters, cards, and notes with zero wait time and drag-and-drop placement.
- **Drag-and-Drop Stationery:** Date, Greeting, Paragraph, Signature, and Drawing blocks across 5 paper templates (Cream Cotton, Clean White, Lined Notebook, Vintage Parchment, Postcard Airmail) with wax seal and stamp options.
- **Exports & Sealed-Envelope Sharing:** Download high-resolution PNG, printable PDF, plotter-ready SVG, 30fps writing timelapse video, or zero-backend compressed `#letter=...` share links.
- **Custom Model Hot-Swapping:** Click the model pill in the top bar to test any quantized `.npz` checkpoint directly in browser memory.

## Running Locally

```bash
npm install
npm run dev
```

Open `http://localhost:5185`.

To build the static production bundle into `dist/`:

```bash
npm run build
```

## License & Attribution

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream open-source and dataset attributions.
