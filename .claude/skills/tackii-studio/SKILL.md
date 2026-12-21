---
name: tackii-studio
description: Engineering and design workflow for the tackii handwriting, signature, calligraphy, cursive, and doodle web studio. Use when modifying any tackii editor, WebGL2 wet-ink shader, canvas overlay/layering tool, PNG/SVG/PDF exporter, shared UI styling, or SEO/AEO landing/guide page.
---

# tackii Studio Workflow

Before editing any code or styles in this repository, read root `CLAUDE.md` in full for the exact brand rules, design tokens, CSS bundle constraints, and WebGL2 contracts.

## Quick Pre-Edit Checklist

1. **Confirm bundle scope for CSS changes**:
   - `src/main.tsx` (`/text-to-handwriting/`) does **not** load `src/styles/tools.css`. Put shared component styles (`ColorPickerBar`, `LayersPopover`, `.selection-bar`, `.sheet-ctx-menu`) in `src/styles/canvas.css`, `shell.css`, or `ui.css`.
   - Any floating selection toolbar (`.canva-float-bar`, `.selection-bar`) must keep `border-radius: var(--radius-lg)` (`12px`), `flex-wrap: nowrap`, and single-row layout without wrapping Duplicate/Trash icons.
   - Any `Button` state override (`ui.css`) must out-specify `.ui-btn[data-tone='ghost']:hover:not(:disabled)`.

2. **Respect Wet Ink & Shader Invariants (`WetInkStudio.tsx`, `scene-renderer.js`)**:
   - Keep `u_layer == 3` linear unpremultiplication intact so transparent cutouts over dark backgrounds have zero white fringe.
   - Keep `Dry now` as an optional 1-press ON/OFF toggle (`dryNowOn`): animate in-place when OFF, render & dry immediately when ON. Never auto-reset `inkTransform` (`refreshInkInPlace` + `pendingAnchorRef`) on Hand, Pen, Ink, or slider edits.
   - Keep Speed as the one-click `SpeedButton` cycling `1× → 2× → 3× → 4×` (`0.5 / 1 / 2 / 4`), defaulting to `3×` across Wet Ink, Signature, and Cursive.
   - Export native high-res (`Full HD 2400 px` / `4K 3840 px`), never preview thumbnails.

3. **Respect Overlay, Layering & Copy Rules**:
   - Text selection boxes must tightly wrap rendered ink bounds; floating text box selection must keep all nib/size/flex/flow sliders visible.
   - Keep uploaded background photo aspect ratio adaptive and keep `Upload photo` / `Replace photo` / `Remove photo` single-line.
   - Keep copy plain and human: zero em-dashes, zero standalone `"AI"` labels, and no `"Free"` / `"No account"` / `"Runs in your browser"` / `"Flagship"` / `"New"` badges.

## Mandatory Verification Before Finishing

1. Run `npm run build` (`tsc -b && vite build`) and confirm exit code `0`.
2. Preview the changed flow(s) live on `http://localhost:5185/` (`npm run dev -- --port 5185 --strictPort`) at `1440×900` with `0` console errors and `0` page errors:
   - Check `/text-to-handwriting/`, `/wet-ink/`, `/signature-generator/`, `/cursive-generator/` as applicable.
   - For wet-ink alpha/cutout edits, verify transparent edges over a dark solid background have no white halo (`avgEdgeLum < 65`).
   - Visually inspect floating toolbars for single-row alignment and no clipping.
3. Keep changes local on `http://localhost:5185/` unless the user explicitly asks to commit and deploy to GitHub/Cloudflare.
