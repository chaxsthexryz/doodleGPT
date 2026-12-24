# tackii (drawgpt) Project Guide

Studio & marketing codebase for **tackii** (`https://tackii.com`), a handwriting, signature, calligraphy, cursive, and single-line sketch generator suite.

- **Stack**: Vite 5 multi-page app (17 HTML entrypoints), React 18, TypeScript 5.6, WebGL2 liquid wet-ink simulation, and Web Worker stroke synthesis (`src/engine/drawEngine.worker.ts`).
- **Git & Hosting**: Branch `revamp-c` (`origin: https://github.com/chaxsthexryz/doodleGPT.git`), deployed on Cloudflare Pages. Large `.npz` models live on Cloudflare R2 (`https://models.tackii.com`; Vite plugin `strip-prod-models` removes `dist/models` during `npm run build` to stay under Cloudflare's 25 MiB per-file limit).

---

## 1. Workflow & Brand Rules

1. **Local preview first**: Develop and verify on `http://localhost:5185/` before committing or pushing. Never commit or push unless explicitly requested.
2. **Copy hygiene**:
   - Use plain, direct human wording.
   - **Never** use em-dashes (`—`) in user-facing copy or static HTML.
   - **Never** include standalone `"AI"` labels or hype claims in HTML/UI copy.
   - **Never** add `"Free"`, `"No account"`, `"Runs in your browser"`, `"Flagship"`, or `"New"` badges/eyebrows to hero sections, tool cards, or footers.
3. **Brand mark & UI feedback**:
   - Wordmark (`src/components/site/siteChrome.ts`): black Caveat Bold `"tackii"` SVG with an orange (`#f25c05`) dot on the final `i`.
   - Toast notifications (`ToastStack` / `toast()`): always anchored in the **lower-right corner**.

---

## 2. Design Tokens & Critical CSS Rules

Tokens are defined in `src/styles/tokens.css`:
- **Surfaces**: `#ffffff` (`--color-bg`), `#f5f5f5` (`--color-canvas`), `#f2f2f2` (`--color-panel`), `#e5e5e5` (`--color-border`)
- **Text & Ink**: `#1d1d20` (`--color-ink`), `#6e6e6e` (`--color-muted`), `#fbf7ee` (`--color-paper`)
- **Accents**: `#f25c05` (`--color-accent` CTA/brand dot), `#3898ff` (`--color-select` selection frames & magenta/blue center guides — **never** purple)
- **Radii & Fonts**: `--radius-sm: 6px`, `--radius-md: 8px`, `--radius-lg: 12px`; `Inter` sans + `Caveat` handwritten display

### CSS Pitfalls (Read Before Styling)
- **Bundle isolation (`src/main.tsx`)**: `/text-to-handwriting/` (`src/main.tsx`) does **not** import `src/styles/tools.css`. Styles for shared components used in Text to Handwriting (`ColorPickerBar`, `LayersPopover`, `.selection-bar`, `.sheet-ctx-menu`) MUST live in `src/styles/canvas.css`, `shell.css`, or `ui.css` — never only in `tools.css`.
- **Docked selection bar**: `.canva-float-bar` (`tools.css`) and `.selection-bar` (`canvas.css`) stay in one fixed spot at the top of the canvas, in the gray strip above the paper (58px top padding of the scroll area), never next to the item. Wet Ink, Signature and Cursive render it with `StageBar` (`src/components/ui/StageBar.tsx`) into `.stage-bar-dock`. It keeps `var(--radius-lg)`, one row (`flex-wrap: nowrap; width: max-content`), and on narrow canvases scrolls sideways with Trash pinned.
- **Ghost button specificity**: `.ui-btn[data-tone='ghost']:hover:not(:disabled)` in `src/styles/ui.css` has `(0,4,0)` specificity. Active overrides on `Button` (such as `.ui-btn.ed-dry-toggle[aria-pressed='true'], .ui-btn.ed-dry-toggle[aria-pressed='true']:hover:not(:disabled)`) must include `.ui-btn` and `:hover:not(:disabled)` or hovered active buttons will lose their background fill.

---

## 3. Repository Architecture & File Map

### Entrypoints (`vite.config.ts`)
- Landing & docs: `index.html`, `how-it-works/index.html`, `guides/index.html`, 6 guide articles under `guides/*/index.html`, `about.html`, `privacy.html`, `terms.html`.
- Tools:
  - `/text-to-handwriting/` -> `src/main.tsx` -> `src/App.tsx` + `src/components/LetterCanvas.tsx`
  - `/wet-ink/` -> `src/pages/wetInkMain.tsx` -> `src/components/WetInkStudio.tsx` (`preset="calligraphy"`)
  - `/signature-generator/` -> `src/pages/signatureMain.tsx` -> `src/components/SignatureStudio.tsx` + embedded `WetInkStudio` (`preset="signature"`)
  - `/cursive-generator/` -> `src/pages/cursiveMain.tsx` -> `src/components/CursiveStudio.tsx`
  - `/doodle-generator/` -> `src/pages/doodleMain.tsx` -> `src/components/DoodleStudio.tsx`

### Core Modules
- `src/components/site/siteChrome.ts`: Single source of truth for header (`focusout`-closing Tools dropdown), footer (`[data-cookie-settings]` link), logo wordmark, and build-time injection (`injectSiteChrome`).
- `src/components/CookieBanner.tsx` & `src/components/PeekingBird.tsx`: Consent Mode v2 dialog (default switches reflect regional default) plus lazy-loaded `PeekingBird` (`requestIdleCallback`, or immediately on Feedback click) with `overflow-x: clip` in `src/styles/pages.css` so initial shared chunks stay small.
- `src/components/ui/`: Shared primitives — `ColorPickerBar.tsx` (native `EyeDropper` + canvas pixel fallback + hex input/copy), `LayersPopover.tsx` (drag-to-reorder stack UI), `CroppedOverlayImage.tsx` (4-corner resize, 4-edge crop, double-click pan), `StudioPageRail.tsx`, `Button.tsx`, `Chip.tsx`, `Popover.tsx`, `Panel.tsx`, `Swatch.tsx`, `Toast.tsx`.
- `src/utils/canvasOverlays.ts`: Crop geometry (`normalizeImageCrop`, `applyEdgeCropDelta`, `applyCropPanDelta`), layer stacking (`buildImageInkLayers`, `moveImageInkLayer`, `reorderImageInkLayers`), `extractAlphaCanvasWithBox` (WebGL2 alpha crop), `extractInkLayerWithBox` (SVG fallback), and `readImageFileAsDataUrl` (`maxEdge = 3840`).
- `src/utils/wetInkThumbRenderer.ts`: Offscreen WebGL2 renderer (`WetInkSignatureRenderer`; `render(..., targetLongEdge)` draws downloads at `2400 px` or `3840 px`), plus `startInk` / `warmUpInk`.
- `src/utils/exportLetter.ts` & `src/components/DownloadDialog.tsx`: Text-to-Handwriting SVG, PNG, PDF (`1280` HD / `1920` Full HD / `3840` 4K), and video exports.
- `src/vendor/wet-ink/renderer/scene-renderer.js`: WebGL2 shader pipeline. `u_layer == 3` (`'cutout'`) performs linear-light unpremultiplication + coverage-masked specular sheen for zero white halo over dark photos.
- `src/engine/engineClient.ts`: Synthesis job queue loading `hand.npz`, `sketch.npz?v=9q5b`, and `words.npz`.

---

## 4. Editor UX & Technical Contracts (Do Not Regress)

### Shared Across All 4 Canvas Editors
- Top left toolbar (`.ed-toolbar`): `Undo`, `Redo`, draggable `T Text` (spawns directly on canvas without blocking modal), `Image`, plus `Doodle` or `Draw`.
- Right rail: `StudioPageRail` (`+` new page, duplicate, reorder, context menu).
- Bottom controls: `LayersPopover` (`Layers`, left-click drag-to-reorder rows top-to-bottom) and bottom-right `SheetZoom` (`Ctrl+wheel` zoom supported).
- Keyboard shortcuts: `Ctrl+Z` / `Ctrl+Y` (undo/redo), `Ctrl+D` (duplicate), `Delete`/`Backspace` (delete overlay), `Escape` (deselect). Right-click uses the MotionBrew frosted `.sheet-ctx-menu`.
- Selection & framing:
  - Text selection boxes must hug actual ink strokes tightly (never oversized square pads): `getNoteVisualBox` / `mainInkStats` in `LetterCanvas.tsx`, `padX = 6, padY = 6` in `wetInkThumbRenderer.ts`, `tightCrop: true` in `CursiveStudio.tsx`.
  - Items are cut at the paper edge but the selection box and handles stay visible past it (Canva style): content goes inside `.stage-clip`, selection UI outside it; Text to Handwriting uses `pageEdgeClip`. `useStage` treats any press that moved as a drag, so releasing never deselects, and sets `data-fit` so a box past the page adds no scrollbars.
  - When a floating `T Text` box is selected, all style/nib sliders (`Letter height`, `Nib width`, `Nib flex`, `Size`, `Neat to flowing`, `Nib thickness`) remain visible and adjust that box directly.
- Several items at once (`useMultiSelect` in `src/components/ui/MultiSelect.tsx`, shared by Text to Handwriting, Wet Ink, the Signature draw pad and Cursive; mouse only): left-drag from an empty spot draws a blue select box, Shift+click adds or removes, `Ctrl+G` / `Ctrl+Shift+G` group and ungroup, and moving, duplicating or deleting a selection is one undo step. The group is a `groupId` on each item (on `inkTransform` / `letterOffset` for the main writing); copies always get a new one (`regroupCopies`). Its CSS lives in `canvas.css`.
- Side handles are text-box handles (Wet Ink, Signature draw pad, Cursive; `src/components/ui/TextReflow.tsx`): the words re-wrap live while dragging, never narrower than the longest word, with the letters at the same size and the other side fixed. On release the words settle at once (no rewriting). Corners scale; a corner-shrunk text is turned back into a smaller `Size` when a side handle is used, so one line can use the whole page width.
- `SidePanelToggle` folds the side panel into a 52px strip of icons (`data-panel='hidden'` on `.ed-body`, `shell.css`; not on phones, not in Doodle). Anything that needs the text field (`Edit`, double-click, adding a text box) opens it again.
- Typing happens only in the side panel: double-click or `Edit` on a text box focuses the side panel textarea (cursor at end, one orange `is-flash`); there is no in-canvas text input. In Text to Handwriting one click selects the whole letter with a light outline (no fill, normal cursor; the grab hand shows only while dragging).
- Top toolbar (`.ed-settings`, compact rules in `shell.css`): in Wet Ink and Cursive the hand pill comes first (it reads `Font` on desktop, `Hand` on phones), then `Size`, `Neat`, dice, `Pen`, `Ink`, `Paper`. Text to Handwriting keeps the order below: `Size`, `Neat` (slider popovers, `.ed-popover-slim`; they adjust the selected text box when one is selected), dice, `Hand`, then Pen / Ink / Paper. `Speed` is not in this bar: it is the `SpeedButton` right after `Replay` in the top row (`.ed-top-speed`, hidden on mobile). Pills have fixed widths (`.ed-pill-size/-neat/-hand/-pen/-ink/-paper`; Text to Handwriting adds `.ed-settings-roomy`): long names end in `…` with the full name in the hover title, so nothing shifts. Must fit one row at 1440 px in all four editors. A text box whose text is cleared shows nothing (`EMPTY_TEXT_SRC`, never a placeholder word) and is removed once deselected. Cursive keeps alignment and nib thickness in the Pen popover.
- Floating bar sliders use `.float-range` (`canvas.css`), the same thin track + white round handle as the Nib width slider, laid out `Opacity ━━● 100%`, with `.selection-sep` dividers between button groups.
- Background photos & transparency:
  - Paper labels stay single-line (`Upload photo`, `Replace photo`, `Remove photo`).
  - Uploaded background photos dynamically resize the canvas/export aspect ratio cleanly (`has-bg-photo` in `WetInkStudio` & `computeCursiveStageGeometry` in `CursiveStudio`).
  - In Wet Ink and Cursive, clicking an empty part of a photo background selects it (`selectedId === 'bg'`): a solid blue frame (`.wet-select-box.is-bg`, no handles, `pointer-events: none`) plus the bar, but it never moves. Dragging there draws the select box.
  - Background photo Opacity, Brightness and Blur: the screen uses `BgPhotoLayer`, PNGs and thumbnails use `drawBgPhoto`, and each SVG export builds its own filter. Blur is a share of the page width (`bgBlurRadius`) and the photo overshoots the page so its edges never fade. Change all of them together.
  - Hand samples on white panels use `previewInk()` (`src/data/templates.ts`) so near-white inks stay readable there.
  - `Transparent` mode has no checkerboard pattern in the canvas stage.

### Phones (under 768px): Dock and sheet
- All five editors share `src/components/ui/Dock.tsx` (`usePhone`, `Dock`, `SheetPanel`, `TopUndo`, `TopMore`), `PageSwipe.tsx` and `src/styles/dock.css` (imported last in every tool entry). Desktop never uses them: `SheetPanel` renders its children as they are there.
- The dock (Write, Style, Ink, Paper, Add; Doodle and Signature have their own five and four) opens one bottom sheet at a time. `Popover` opens in that sheet on phones, so a new pill only needs an entry in `dockItems`. The paper stays usable above an open sheet and moves up to stay in view; tapping empty paper or pulling the sheet down closes it.
- The look follows Canva's phone app: the dock is a floating white card (`.dock`, 64px, 8px margins), the page sits on plain gray, and page dots (`PagePill`) sit in the 48px strip between page and dock.
- While an item is selected, or while drawing, its tools take over the dock (`ItemTools`, used by `StageBar`; `.dock[data-tools]`) until the round check mark, which ends a crop first, then deselects. Tools are an icon over a name (`BarIcon`, phones only), sliders last. `ItemStyle` puts Style and Ink (dock items marked `shared`) among them; `ItemQuick` puts Duplicate and Delete in a small pill above the item (`useItemPill`), hidden while the item moves or a sheet is open. On desktop all of these render as the plain item bar.
- Pages: swipe left or right turns the page (`usePageSwipe`), tapping the dots opens all pages, `+` adds one, two fingers zoom (off while drawing). With two or more pages an item must be tapped before it can be dragged (`usePageSwipe` holds the press back and replays it when it was a tap). Doodle swipes between takes, Signature between styles.
- The page picture that slides in must look exactly like the page: Wet Ink's `drawPageThumb` draws the ink with its `inkTransform`, and `loadSnapshotIntoWorkspace` freezes moved ink at once, or the text jumps after a swipe. Signature opens with the Name sheet up.
- A sheet's panel must not render before the sheet exists (`SheetPanel` returns null for that one render), or Wet Ink measures a page with no height and crashes.
- Motion uses the Motion Brew springs `--spring-glide`, `--spring-sheet`, `--spring-pop` in `dock.css`, with a `prefers-reduced-motion` fallback.

- `mobile.css` and `dock.css` must load after every other style. In the build, `vite.config.ts` puts them in one `phone-*.css` file and moves it last (`phone-styles-last`); localhost does not show it when this breaks, so check phone changes on a build too.
- The `dev` branch is the test link `https://dev.tackii.pages.dev`. It has one extra commit (`.env.production`, `functions/models/`) because `models.tackii.com` only answers tackii.com. Merge into `dev`, never merge `dev` into `main`.

### Studio-Specific Behavior
- **Text to Handwriting (`App.tsx`, `LetterCanvas.tsx`)**: Defaults to `Casual` hand and `Untitled` doc title; precomputes `STARTER_DOODLE` (`buildStarterDoodlePoints()`) to avoid an initial `sketch.npz` download (`penEngine.ensureDrawReady()` loads on Doodle intent); reads `sessionStorage` `tackii.doodle.handoff` for exact doodle sketch transfer; main flowing letter (`__handwriting__`) is selectable, draggable (`letterOffset`, in undo/redo & exports), and double-click focuses editing.
- **Doodle Generator (`DoodleStudio.tsx`, `WetInkDoodleCanvas.tsx`)**: Generates 4 takes by default with `useAutosave('doodle', 1)`, `Loading model XX%` progress + error `Retry`, `Ctrl+wheel` zoom, `1600×1600` plain PNG, `2400×2400` WebGL2 `'cutout'`/`'everything'` Wet Ink PNG exports, mobile default `'text'` (Prompts) tab, and exact `"In Handwriting"` sketch handoff via `tackii.doodle.handoff`.
- **Reserved tool heights (`src/styles/pages.css`)**: `--tool-body-h`, `--tool-h`, and `--sig-h` reserve editor/gallery heights (`--sig-h` is `1751px` / `1781px` at `<=1099px`; at `<=767px` every editor reserves one screen, `100svh`; the page title is hidden there but stays in the HTML) so guides below editors avoid layout shift.
- **Home & Guide card art (`index.html`, `public/art/*.webp`)**: Card corner artwork uses `.webp` assets rather than large `.png` files.
- **Wet Ink & Signature Draw Pad (`WetInkStudio.tsx`)**:
  - Defaults: calligraphy defaults to Geometric Cursive + Bright Teal + Broad Stub; Speed is one `SpeedButton` (`src/components/ui/SpeedButton.tsx`) that steps `1× → 2× → 3× → 4× → 1×` per click (`speedMultiplier`: `0.5 / 1 / 2 / 4`), **`3×`** by default across Wet Ink, Signature, and Cursive. There is no Clear button.
  - Never use the ink programs right after making them: it freezes the page for up to 2.5 s. Every ink canvas goes `startInk` -> `warmUpInk` (or `renderer.ready()`) and draws after. In Wet Ink the controller exists only once `gpuReady` is true; a page opened earlier waits in `waitingPageRef`, and pen strokes in `lastStrokesRef`.
  - WebGL2 context MUST use `{ alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true }`. Over `photo` or `transparent` backdrops, `drawFrame()` renders `'cutout'` directly so ink writes without flashing opaque paper.
  - `Dry now` is a 1-press **ON/OFF toggle** (`aria-pressed`: no fill or border in either state; a dot is always present (gray off, glowing pulsing orange on, steady glow under `prefers-reduced-motion`) so the width never changes and Replay never shifts; label turns `--color-accent-hover` when on; no extra ON/OFF text). **OFF by default**: initial load, `Replay`, and style edits animate smoothly at Speed. **ON**: completes/dries immediately and makes subsequent Hand/Pen/Ink/slider edits instant. Adding a text box or image while the pen is still writing with Dry now OFF never dries the writing mid-word (`freezeInkSoon` + `freezeWhenDoneRef`): it finishes at Speed, then freezes.
  - Changing Hand, Pen, Ink, finishes, or sliders (`refreshInkInPlace` + `pendingAnchorRef`) **never** resets user-dragged `inkTransform` position/scale/rotation back to center. Changing `Ink` (`applyInk`) re-runs planned/freehand ink rather than leaving stale dye baked into `simulation`.
  - Text boxes can use a normal font (Wet Ink, the Signature draw pad and Cursive). The main text can too: picking one turns it into a text box in the same place with the same line breaks (`mainToFontBox`, `textData.wasMain`), and picking a hand on that box turns it back into the main writing, so Replay and video work again (`restoreMain`, `src/utils/mainTextBox.ts`), unless new main text was typed meanwhile. The list is `src/utils/textFonts.ts`: Google Fonts under the OFL, ids saved in drafts, unknown ids drawn in Inter, `serif` kept for old drafts. Never add a Canva font. On desktop they are the `Normal fonts` section of the top bar's `Hand` pill (`FontList`, which reads `Font` while a text box is selected); phones keep the `FontPicker` button among the box's tools. Fonts load only when one of those lists opens or one is picked. Never draw a font before it is ready: `awaitsFont` leaves the box `pending` and `useFontRedraw` draws it. A font box's picture holds more pixels than its `naturalWidth`/`naturalHeight` (layout units). While one is selected on desktop, the top bar swaps in place (`src/components/ui/FontTools.tsx`): `Size` is a font size number (`widthPct * 300 / naturalWidth`, so it stays when the font changes), Bold and Italic take the `Neat` pill's place, Underline the dice's and Left/Center/Right the `Pen` pill's, at the same widths so the `Font` pill never moves. Phones get the same tools among the box's buttons. Bold and Italic are on only for fonts that list `bold` / `italic` in `textFonts.ts`; Align needs a second line. A font box has no side handles (they re-wrap handwriting only).
- The main text and text boxes get the same controls (Edit, front/behind, Opacity, Duplicate, Delete). New take lives in one place (top toolbar here, the side panel's `New take` in Cursive, whose dice picks a random hand) and text color only in the `Ink` pill; do not add copies to the side panel or floating bar. `newTake` renders only the first and last take of a burst of clicks. While any item sits behind the ink (`hasBehind`), the ink canvas draws `'cutout'` so its paper never covers that item.
  - Pan & zoom match Text to Handwriting: `Ctrl+wheel`/pinch zooms toward the mouse (`setZoom(next, clientX, clientY)` + `zoomAnchorRef`), plain wheel scrolls, wheel-button drag or Space + left-drag pans (`handleStagePointerDown`); a plain left-drag on an empty spot draws the select box. `.tool-stage-scroll` uses `safe center` so zoomed pages scroll to every edge.
  - Canvas size (`CANVAS_SIZES`: Fit, Square, Post 4:5, Story, Wide, A4, Custom) sets `frameAspect`, which drives both the frame and `composeExportCanvas`. `Solid color` is a one-color generated photo (`SOLID_BG_NAME`) so it reuses the photo cutout/export path.
  - `Polish in Wet Ink` from the Signature Generator opens on one line (`fitHandoff` lowers Size and nib width together).
  - Text edits: never snapshot (`captureInkLayer`) while `changePending`; the draw loop freezes the new ink. While the pen model works, the old ink stays on screen. Text edits keep unchanged leading words (`sameLeadingWords` + plan `wordStarts` from `performPaths`) dry and animate only from the first changed word; style edits and Replay still animate everything.
  - Vector SVG (`handleExportSvg`) holds everything on screen: background photo/paper/solid color, images and text boxes as embedded `<image>` in layer order, and the main writing as `exportPenSvg` vector paths (its own paper `<rect>` removed), sized to `frameAspect`. Its paths animate the pen reveal when opened in a browser.
  - The Doodle tool is hidden until released (`DOODLE_TOOL` in `WetInkStudio.tsx`); ready-made pages keep their drawings.
  - Doodle items (`kind: 'doodle'`, calligraphy preset only, never in the Signature draw pad): an item that behaves like an image, except it is redrawn instead of cropped. `doodleData` keeps its lines, ink and `lineWidth`, so Ink, Thickness and Redraw draw it again (`editDoodle` -> `putDoodle` -> controller `renderDoodle`, the same offscreen ink as text boxes; always after `warmFloating()`). `WetDoodlePad` is loaded with `lazy()` only when Doodle opens, because importing `engineClient` starts two workers: never import the engine from `WetInkStudio`. Phone sheets stay mounted while closed, so the pad renders only once `doodleOpen` is true.
  - Ready-made pages are hidden (`READY_MADE_TOOL` in `WetInkStudio.tsx`); their pictures are examples now (`madePictures.ts`, `public/art/made/*.webp` 520 px high): two drifting rows on the home page right after the hero (`<!--made-strip-->`) and all of them in one row moving left to right under Wet Ink (`<!--made-row-->`). Text to Handwriting has the same moving row (`<!--letter-row-->`, taller, `public/art/letters/*.webp` 760 px high) with 8 pages written in its own editor: `tools/ready-art/letters.mjs` draws the doodles and writes one draft per page. The owner wants them plain: no frame, link, button or stop on hover. We made them, so never call them customer work. While the tool is on (calligraphy preset only): the `Ready-made` tile under `+` in the page rail, and a tab in the phone `Add` sheet. `ReadyPageGallery` (lazy, with its previews) asks `buildReadyPage` for an ordinary page and `placeReadyPage` puts it down: an untouched page is replaced (Ctrl+Z brings it back), anything else stays and the page is added after it. To add one: an entry in `src/data/readyPages.ts` (sizes in mm on a page 132 mm wide, places in percent; give names and dates their own text box so longer words fit; `fonts` holds words in a normal font from `textFonts.ts`), for a photo background `paper: 'photo'` and `public/art/ready/<id>-photo.jpg` cut to the page's shape (under 300 KB, calm behind the words; either a Pexels photo with no faces and its link in a comment, or a picture drawn as SVG in `tools/ready-art/draw.mjs`), a drawing as SVG paths in `readyDoodles.ts` (never the 60 MB model; the Everyday pages get their pictures, line drawings and signatures from `tools/ready-art/everyday.mjs`, biggest drawing first so the small ones stay clickable), then open it, download `Full Sheet PNG` and save it at 420 px on the long side as `public/art/ready/<id>.webp`. The `id` is also the analytics name, so never change it.
  - `loadSheet` with a page's `bgMode` takes that page's shape first (`takeShape`); without it, moved ink is frozen in the shape of the page before. A text box still being written is saved with `pending`, and is written again when the draft opens.
  - Changing canvas size goes through `refreshInkInPlace`; while `pendingAnchorRef` is set, `drawFrame` renders `'cutout'` over the fixed `wet-bg-layer` paper image so moved ink never drags the paper with it.
  - Exports: PNG downloads support **Full HD (`2400 px`)** and **4K (`3840 px`)** (`captureExportInk`), never exporting screen-resolution thumbnails. In `SignatureStudio`, `getExportCanvas` renders again with a `targetLongEdge` (never the `960×306` gallery cache).
  - Video (`Download` > `Video`, not in the Signature draw pad): `WetInkVideoDialog` + `src/utils/wetInkVideo.ts`, loaded only when picked. A second hidden ink canvas replays a copy of the main writing (`getInkTake`, order and timing in `penMoves.ts`) between two still pictures (`composeExportCanvas(..., 'under' | 'over')`), so the editor is never touched. It records in real time at the chosen Speed, longest side 1920 px or less on slow devices, MP4 first, then WebM. Keep the recorded canvas opaque (`alpha: false`), or Chrome's MP4 looks washed out, and keep the short throwaway recording first (`warmUpRecorder`), or the clip starts with about 1 s frozen. Both rules also hold for the Text to Handwriting video, which shares `src/utils/canvasRecorder.ts`.
  - Phones: the Wet Ink Download sheet starts with `Share` (`shareFile` in `src/utils/shareFile.ts`, any `File`) when the browser can share files: the same PNG as Full Sheet PNG. If the browser wants a fresh tap, the made file waits for `Tap again to share`, and any touch elsewhere drops it so it is never old.

---

## 5. SEO, AEO & Analytics Guardrails

- Static SEO sections (`#guide-static`) and `<!--site-footer-->` live **outside** `<div id="root">` on tool pages so crawlers receive full HTML without JS hydration wiping them; never hide SEO blocks behind `data-reveal` `opacity: 0`.
- Each tool page ships a single consolidated `@graph` JSON-LD (`WebApplication` + `BreadcrumbList` + `FAQPage` matching visible `<details>` FAQs 1:1). Guides stay focused on distinct sub-topics to avoid keyword cannibalization with tool pages.
- PostHog lives in `src/utils/analytics.ts` (loads only on tackii.com, follows the Analytics consent). Send fixed names only (`trackFeature('replay')`, `useToolChoices({ hand, pen, ink, paper })`), never text, prompts, titles or file names. Uncaught errors go to PostHog as `$exception`, cleaned by `cleanException` (quoted text, links and file addresses cut out, only our own scripts, at most 10 per page view); report failures the app catches with `trackError('fixed_name', error)`. New exports pass their format as `detail` on `tackii:export-complete`. Bird feedback posts straight to PostHog (`sendFeedback`), with no email field. Links between tools carry text after `#`, never `?`. If what is collected changes, update `privacy.html`. The tab title never holds the letter's title (Google sends it with events), and the head script in `siteChrome.ts` applies a saved cookie choice before Google's script. Share links are untrusted: numbers, colors and page count are limited in `shareLink.ts` and `App.tsx`.
- Preserve multi-size square `<link rel="icon">` tags (`32x32`, `48x48`, `96x96`, `favicon.ico`, `favicon.svg`), `public/llms.txt`, `public/robots.txt`, `public/sitemap.xml`, and GTM Consent Mode v2 across all pages.

---

## 6. Dev, Build & Verification Commands

- Start local dev server: `npm run dev -- --port 5185 --strictPort`
- Unit checks: `npx tsx src/utils/penText.check.ts`, `npx tsx src/engine/penEngine.check.ts`, `npx tsx src/utils/wetSheet.check.ts`, `npx tsx src/utils/cursiveText.check.ts`, `npx tsx src/utils/letterState.check.ts`, `npx tsx src/utils/shareLink.check.ts`, `npx tsx src/utils/analytics.check.ts`, `npx tsx src/engine/writeCancel.check.ts`, `npx tsx src/utils/penMoves.check.ts`, `npx tsx src/data/readyPages.check.ts`, `npx tsx src/utils/textFonts.check.ts`, `npx tsx src/utils/mainTextBox.check.ts`
- Production typecheck & bundle: `npm run build` (`tsc -b && vite build`)
- Note: Automated preview on `127.0.0.1` blocks `https://models.tackii.com` via CORS when testing `dist/` because `dist/models` is stripped for R2; test live runtime features against `npm run dev` on `http://localhost:5185/`.
