import { CURATED_DOODLES, curatedStrokesToPoints } from './curatedDoodles'
import type { DrawingBlock, HandwritingBlock, HandwritingRole, LetterBlock, PaperTemplate, PaperTemplateId } from '../types/letter'

export interface InkPreset {
  id: string
  name: string
  color: string
}

export const INK_PRESETS: InkPreset[] = [
  { id: 'indigo', name: 'Fountain Indigo', color: '#1B2B65' },
  { id: 'black', name: 'Classic Black', color: '#181A1F' },
  { id: 'sepia', name: 'Vintage Sepia', color: '#5C3A21' },
  { id: 'pine', name: 'Forest Pine', color: '#1E4D3B' },
  { id: 'plum', name: 'Burgundy Plum', color: '#6B1D3B' },
  { id: 'graphite', name: 'Graphite', color: '#4B525E' },
]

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
  PAPER_TEMPLATES['cream-cotton'],
  PAPER_TEMPLATES['clean-white'],
  PAPER_TEMPLATES['lined-notebook'],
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
  { id: 'sam', label: 'Sam — Flowing Cursive' },
  { id: '1xbo4', label: 'Clara — Classic Letter' },
  { id: 's864n', label: 'Sweep — Expressive Script' },
  { id: 'gvrbu', label: 'Journal — Warm Semi-Cursive' },
  { id: '54psw', label: 'Pocket — Compact Script' },
  { id: '5ta4r', label: 'Notebook — Relaxed Print' },
  { id: 'zxy14', label: 'Everyday — Clean Print' },
  { id: 'daqvk', label: 'Narrow — Tidy Print' },
  { id: '6m45t', label: 'Open — Crisp Print' },
  { id: 'enxz9', label: 'Broad — Wide Print' },
  { id: '9uis5', label: 'Crisp — Neat Print' },
  { id: 'y1i73', label: 'Casual — Light Print' },
]

export interface PalettePreset {
  id: string
  kind: 'handwriting' | 'drawing'
  role?: HandwritingRole
  title: string
  description: string
  defaultText: string
  defaultWidth: number
  defaultHeight?: number
  defaultScale?: number
}

export const PALETTE_PRESETS: PalettePreset[] = [
  {
    id: 'preset-date',
    kind: 'handwriting',
    role: 'date',
    title: 'Date & place',
    description: 'Top corner date line',
    defaultText: 'December 12, 2026',
    defaultWidth: 260,
    defaultScale: 58,
  },
  {
    id: 'preset-greeting',
    kind: 'handwriting',
    role: 'greeting',
    title: 'Greeting',
    description: 'Salutation line',
    defaultText: 'Dear Clara,',
    defaultWidth: 300,
    defaultScale: 64,
  },
  {
    id: 'preset-paragraph',
    kind: 'handwriting',
    role: 'paragraph',
    title: 'Letter paragraph',
    description: 'Multi-line handwritten note',
    defaultText:
      'I found a quiet table by the window this afternoon and wanted to write you a proper note by hand.',
    defaultWidth: 580,
    defaultScale: 62,
  },
  {
    id: 'preset-signature',
    kind: 'handwriting',
    role: 'signature',
    title: 'Sign-off',
    description: 'Closing and signature',
    defaultText: 'Warmly,\nAlex',
    defaultWidth: 240,
    defaultScale: 64,
  },
  {
    id: 'preset-drawing',
    kind: 'drawing',
    title: 'AI pen drawing',
    description: 'Type anything to sketch on the letter',
    defaultText: 'a coffee cup',
    defaultWidth: 200,
    defaultHeight: 200,
  },
]

let idCounter = 1
export function nextBlockId(prefix = 'blk'): string {
  return `${prefix}-${Date.now().toString(36)}-${idCounter++}`
}

export function createBlockFromPreset(
  preset: PalettePreset,
  x: number,
  y: number,
  inkColor: string,
  writer = 'sam'
): LetterBlock {
  if (preset.kind === 'drawing') {
    const block: DrawingBlock = {
      id: nextBlockId('draw'),
      kind: 'drawing',
      x,
      y,
      width: preset.defaultWidth,
      height: preset.defaultHeight ?? 200,
      prompt: preset.defaultText,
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
    return block
  }

  const block: HandwritingBlock = {
    id: nextBlockId('write'),
    kind: 'handwriting',
    role: preset.role ?? 'paragraph',
    x,
    y,
    width: preset.defaultWidth,
    text: preset.defaultText,
    writer,
    temperature: 0.15,
    scale: preset.defaultScale ?? 62,
    inkColor,
    strokeWidth: 1.55,
    nibStyle: 'fountain',
    seed: Math.floor(Math.random() * 10000),
    items: [],
    status: 'idle',
  }
  return block
}

export function createStarterBlocks(template: PaperTemplate): LetterBlock[] {
  const isPostcard = template.id === 'postcard-airmail'
  const ink = template.defaultInk

  if (isPostcard) {
    return [
      {
        id: nextBlockId('write'),
        kind: 'handwriting',
        role: 'greeting',
        x: 62,
        y: 64,
        width: 440,
        text: 'Greetings from Kyoto,',
        writer: 'sam',
        temperature: 0.12,
        scale: 60,
        inkColor: ink,
        strokeWidth: 1.55,
        nibStyle: 'fountain',
        seed: 1,
        items: [],
        status: 'idle',
      },
      {
        id: nextBlockId('write'),
        kind: 'handwriting',
        role: 'paragraph',
        x: 62,
        y: 130,
        width: 440,
        text: 'The rain cleared right before sunset and the lanterns along the river came on one by one. Wish you were walking here with us.',
        writer: 'sam',
        temperature: 0.15,
        scale: 56,
        inkColor: ink,
        strokeWidth: 1.55,
        nibStyle: 'fountain',
        seed: 2,
        items: [],
        status: 'idle',
      },
      {
        id: nextBlockId('write'),
        kind: 'handwriting',
        role: 'signature',
        x: 62,
        y: 392,
        width: 280,
        text: 'See you soon,\nSam',
        writer: 'sam',
        temperature: 0.12,
        scale: 58,
        inkColor: ink,
        strokeWidth: 1.55,
        nibStyle: 'fountain',
        seed: 3,
        items: [],
        status: 'idle',
      },
    ]
  }

  return [
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'date',
      x: 470,
      y: 72,
      width: 260,
      text: 'December 12, 2026',
      writer: 'sam',
      temperature: 0.1,
      scale: 56,
      inkColor: ink,
      strokeWidth: 1.5,
      nibStyle: 'fountain',
      seed: 1,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'greeting',
      x: 96,
      y: 146,
      width: 340,
      text: 'Dear Clara,',
      writer: 'sam',
      temperature: 0.12,
      scale: 64,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 2,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'paragraph',
      x: 96,
      y: 224,
      width: 604,
      text: 'I promised I would write you a real letter before winter settles in. Drag any new section from the left panel onto this page and watch the pen write it out stroke by stroke.\n\nYou can switch paper styles, pick from over a thousand distinct handwriting hands, or drop an AI sketch right beside your words.',
      writer: 'sam',
      temperature: 0.15,
      scale: 62,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 3,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'signature',
      x: 460,
      y: 720,
      width: 240,
      text: 'Yours truly,\nSam',
      writer: 'sam',
      temperature: 0.12,
      scale: 62,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 4,
      items: [],
      status: 'idle',
    },
  ]
}

export type OccasionId = 'classic' | 'love' | 'birthday' | 'thankyou'

export const OCCASION_PRESETS: Array<{ id: OccasionId; label: string }> = [
  { id: 'classic', label: 'Classic Note' },
  { id: 'love', label: 'Love Letter' },
  { id: 'birthday', label: 'Birthday Card' },
  { id: 'thankyou', label: 'Thank-You' },
]

export function createOccasionBlocks(occasion: OccasionId, template: PaperTemplate): LetterBlock[] {
  if (occasion === 'classic') return createStarterBlocks(template)
  const ink = template.defaultInk

  const copyMap: Record<
    Exclude<OccasionId, 'classic'>,
    { date: string; greeting: string; body: string; sign: string; doodleId: string }
  > = {
    love: {
      date: 'December 13, 2026',
      greeting: 'My Dearest,',
      body: 'Every quiet morning feels brighter just knowing you are part of my days. I wanted to put this down in real ink so you could keep it forever.',
      sign: 'All my love,\nYours',
      doodleId: 'curated-rose',
    },
    birthday: {
      date: 'Happy Birthday!',
      greeting: 'Dear Friend,',
      body: 'Wishing you a year filled with warm coffee, quiet joy, and bold adventures. May every week bring something worth celebrating.',
      sign: 'Cheers,\nAlex',
      doodleId: 'curated-birthday-cake',
    },
    thankyou: {
      date: 'With Gratitude',
      greeting: 'Dear Sam,',
      body: 'Thank you so much for your kindness and help this week. Thoughtful gestures like yours stay with people far longer than you know.',
      sign: 'Warmly,\nClara',
      doodleId: 'curated-bouquet',
    },
  }

  const cfg = copyMap[occasion]
  const doodle = CURATED_DOODLES.find((d) => d.id === cfg.doodleId)

  const list: LetterBlock[] = [
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'date',
      x: Math.max(40, template.width - 310),
      y: 68,
      width: 240,
      text: cfg.date,
      writer: 'sam',
      temperature: 0.1,
      scale: 54,
      inkColor: ink,
      strokeWidth: 1.5,
      nibStyle: 'fountain',
      seed: 1,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'greeting',
      x: 92,
      y: 138,
      width: 340,
      text: cfg.greeting,
      writer: 'sam',
      temperature: 0.12,
      scale: 64,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 2,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'paragraph',
      x: 92,
      y: 220,
      width: Math.min(580, template.width - 150),
      text: cfg.body,
      writer: 'sam',
      temperature: 0.15,
      scale: 62,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 3,
      items: [],
      status: 'idle',
    },
    {
      id: nextBlockId('write'),
      kind: 'handwriting',
      role: 'signature',
      x: Math.max(92, template.width - 340),
      y: Math.min(template.height - 200, 680),
      width: 240,
      text: cfg.sign,
      writer: 'sam',
      temperature: 0.12,
      scale: 62,
      inkColor: ink,
      strokeWidth: 1.55,
      nibStyle: 'fountain',
      seed: 4,
      items: [],
      status: 'idle',
    },
  ]

  if (doodle) {
    list.push({
      id: nextBlockId('doodle'),
      kind: 'drawing',
      x: 96,
      y: Math.min(template.height - 230, 650),
      width: 175,
      height: 175,
      prompt: doodle.label.toLowerCase(),
      source: 'icons',
      isCurated: true,
      curatedId: doodle.id,
      guidance: 2.5,
      inkDensity: 0,
      inkColor: ink,
      strokeWidth: 1.9,
      nibStyle: 'fountain',
      seed: 0,
      points: curatedStrokesToPoints(doodle.strokes),
      candidates: [],
      selectedCandidateIndex: 0,
      status: 'done',
    })
  }
  return list
}
