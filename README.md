# DrawGPT

A 100% client-side AI handwriting & pen-sketch studio that runs neural stroke synthesis directly inside the browser via WebAssembly — with zero backend GPU cost.

![DrawGPT sketch comparison](assets/samples/after_samples.png)

## Features

- **Neural Handwriting (`hand.npz`, ~5.8 MB):** Runs locally in a Web Worker using WebAssembly SIMD across 1,192 handwriting styles, rendered with a calligraphic fountain-pen nib or fine-liner.
- **AI Pen Drawing (`sketch.npz` + `words.npz`, ~76 MB):** Lazy-loads in the browser and generates 4 selectable stroke-by-stroke drawings from any text prompt across 10 styles.
- **74 Instant Curated Doodles:** Clean outline doodles for letters, cards, and notes with zero wait time and drag-and-drop placement.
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

## Training Your Own DrawGPT Weights

Upload [colab/DrawGPT_Sketch_Distillation_v3.ipynb](colab/DrawGPT_Sketch_Distillation_v3.ipynb) to Google Colab (**L4 or A100 GPU**) and run top-to-bottom. It combines `svgelements`-parsed outline SVGs, Best-of-10 SigLIP 2 self-distillation, anti-forgetting style replay, and before/after visual checks to pack a custom `sketch.npz`.

Large training checkpoints (`*.pt`), datasets (`*.parquet`), and raw caches live in `local_checkpoints/` (excluded from Git via `.gitignore` to stay under GitHub's 100 MB file limit).

## License & Attribution

Licensed under the **Apache License, Version 2.0** — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md) for upstream open-source and dataset attributions.
