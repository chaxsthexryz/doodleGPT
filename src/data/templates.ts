import type { DrawingBlock, PaperTemplate, PaperTemplateId } from '../types/letter'

export interface InkPreset {
  id: string
  name: string
  color: string
}

/** The Doop ink palette (tokens --color-ink-<id>); `id` doubles as the Swatch `ink` name. */
export const INK_PRESETS: InkPreset[] = [
  { id: 'navy', name: 'Navy', color: '#22358C' },
  { id: 'black', name: 'Black', color: '#1D1D20' },
  { id: 'blue', name: 'Blue', color: '#2B5FD9' },
  { id: 'teal', name: 'Teal', color: '#12808A' },
  { id: 'green', name: 'Green', color: '#2F7D4F' },
  { id: 'purple', name: 'Purple', color: '#6B3FA0' },
  { id: 'red', name: 'Red', color: '#C0392B' },
  { id: 'pink', name: 'Pink', color: '#D6457A' },
  { id: 'orange', name: 'Orange', color: '#E8731C' },
  { id: 'brown', name: 'Brown', color: '#7A4B2A' },
  { id: 'gold', name: 'Gold', color: '#B8892B' },
  { id: 'white', name: 'White', color: '#FFFFFF' },
]

/** Sample writing on the white panels: near-white inks would vanish there, so they show in the normal ink color. */
export const previewInk = (hex: string): string => {
  const n = parseInt(hex.slice(1), 16)
  const light = (0.299 * (n >> 16) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255
  return light > 0.85 ? 'var(--color-ink)' : hex
}

export const PAPER_TEMPLATES: Record<PaperTemplateId, PaperTemplate> = {
  'clean-white': {
    id: 'clean-white',
    name: 'Clean White',
    subtitle: 'Crisp cotton sheet',
    width: 800,
    height: 1040,
    orientation: 'portrait',
    paperColor: '#FFFFFF',
    accentColor: '#1E3A8A',
    defaultInk: '#181A1F',
  },
  'cream-cotton': {
    id: 'cream-cotton',
    name: 'Cream Cotton',
    subtitle: 'Warm correspondence paper',
    width: 800,
    height: 1040,
    orientation: 'portrait',
    paperColor: '#FBF7EE',
    accentColor: '#9A6B2F',
    defaultInk: '#1B2B65',
    supportsWaxSeal: true,
    supportsStamp: true,
  },
  'lined-notebook': {
    id: 'lined-notebook',
    name: 'Lined Notebook',
    subtitle: 'Ruled page & margin',
    width: 800,
    height: 1040,
    orientation: 'portrait',
    paperColor: '#FDFDF9',
    accentColor: '#C55A52',
    defaultInk: '#1B2B65',
    lineSpacing: 34,
    marginX: 88,
  },
  'vintage-parchment': {
    id: 'vintage-parchment',
    name: 'Vintage Parchment',
    subtitle: 'Aged framed stationery',
    width: 800,
    height: 1040,
    orientation: 'portrait',
    paperColor: '#F2E8D2',
    accentColor: '#7C582B',
    defaultInk: '#5C3A21',
    supportsWaxSeal: true,
  },
  'postcard-airmail': {
    id: 'postcard-airmail',
    name: 'Postcard Airmail',
    subtitle: 'Landscape card with border',
    width: 960,
    height: 640,
    orientation: 'landscape',
    paperColor: '#FCFBF7',
    accentColor: '#B8332A',
    defaultInk: '#1B2B65',
    supportsStamp: true,
  },
}

export const TEMPLATE_LIST: PaperTemplate[] = [
  PAPER_TEMPLATES['lined-notebook'],
  PAPER_TEMPLATES['cream-cotton'],
  PAPER_TEMPLATES['clean-white'],
  PAPER_TEMPLATES['vintage-parchment'],
  PAPER_TEMPLATES['postcard-airmail'],
]

export const DRAWING_STYLE_INFO: Record<string, { label: string; hint: string }> = {
  '': { label: 'Auto (mixed)', hint: 'Balanced mix of all sketch styles' },
  icons: { label: 'Clean Icons', hint: 'Crisp geometric icon & symbol lines' },
  tuberlin: { label: 'Detailed Line (TU-Berlin)', hint: 'Classic clean object sketches' },
  photosketch: { label: 'Photo Contour', hint: 'Fine contour outlines' },
  seva: { label: 'Minimalist (SEVA)', hint: 'Simple expressive line drawings' },
  sketchy: { label: 'Expressive (Sketchy)', hint: 'Natural hand-drawn proportions' },
  creative: { label: 'Creative Sketch', hint: 'Imaginative & playful doodles' },
  differsketching: { label: 'Vector Line', hint: 'Smooth artistic curves' },
  controlsketch: { label: 'Controlled Outline', hint: 'Structured line composition' },
  things: { label: 'Object Study', hint: 'Detailed everyday objects' },
  quickdraw: { label: 'Quick Doodle', hint: 'Fast 20-second scribbles' },
}

export const DRAWING_IDEAS: string[] = [
  'a rose',
  'a coffee cup',
  'a cat',
  'a sunflower',
  'a crescent moon',
  'a sailboat',
  'a butterfly',
  'a lighthouse',
  'a mushroom house',
  'a penguin wearing a top hat',
  'a teapot with a face',
  'an owl wearing glasses',
]

export const FEATURED_WRITERS: Array<{ id: string; label: string }> = [
  { id: 'sam', label: 'Sam · Flowing Cursive' },
  { id: '1xbo4', label: 'Clara · Classic Letter' },
  { id: 's864n', label: 'Sweep · Expressive Script' },
  { id: 'gvrbu', label: 'Journal · Warm Semi-Cursive' },
  { id: '54psw', label: 'Pocket · Compact Script' },
  { id: '5ta4r', label: 'Notebook · Relaxed Print' },
  { id: 'zxy14', label: 'Everyday · Clean Print' },
  { id: 'daqvk', label: 'Narrow · Tidy Print' },
  { id: '6m45t', label: 'Open · Crisp Print' },
  { id: 'enxz9', label: 'Broad · Wide Print' },
  { id: '9uis5', label: 'Crisp · Neat Print' },
  { id: 'y1i73', label: 'Casual · Light Print' },
]

let idCounter = 1
export function nextBlockId(prefix = 'blk'): string {
  return `${prefix}-${Date.now().toString(36)}-${idCounter++}`
}

/** A new AI doodle box (prompt runs through the sketch model). */
export function createDoodleBlock(x: number, y: number, prompt: string, inkColor: string, size = 200): DrawingBlock {
  return {
    id: nextBlockId('draw'),
    kind: 'drawing',
    x,
    y,
    width: size,
    height: size,
    prompt,
    source: 'icons',
    guidance: 2.5,
    inkDensity: 0,
    strokeHint: 12,
    inkColor,
    strokeWidth: 2.0,
    nibStyle: 'fountain',
    seed: Math.floor(Math.random() * 10000),
    points: null,
    candidates: [],
    selectedCandidateIndex: 0,
    status: 'idle',
  }
}

/** The letter the editor opens with. */
export const SAMPLE_LETTER = `Hi user,

Welcome to tackii, your text to handwriting converter!

Type or paste your text here, pick any handwriting style you like, and adjust the pen, ink, size, or paper until it feels just right.

Your typed words turn into natural human handwriting right on the page. When you are ready, click Download to save your image or PDF.

Happy writing,
tackii`
