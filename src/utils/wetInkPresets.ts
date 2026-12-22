import { findLetterform } from '../vendor/wet-ink/hand/letterforms.js'
import { toPenText, type PenText } from './penText'

export interface WetNibPreset {
  id: string
  label: string
  detail: string
  pen: 'fountain-pen' | 'rollerball' | 'gel' | 'highlighter'
  nibWidth: number
  stub: number
  nibAngle: number
  flex: number
  flow: number
  opacity: number
  recedingAngle: number
  soaking: number
  spreading: number
  dryingTime: number
  pressureVariation: number
  pace: number
}

export interface WetInkColor {
  id: string
  label: string
  color: string
}

export interface WetSpecialInk {
  id: string
  label: string
  detail: string
  swatch: string
  sheen: number
  sheenColor: string
  shimmer: number
  dyeSplit: number
  edgeDarkening: number
  thickColor: string
  strength: number
  dryingTime?: number
  soaking?: number
  spreading?: number
}

export const WET_NIB_PRESETS: WetNibPreset[] = [
  {
    id: 'fountain-medium',
    label: 'Fountain Pen',
    detail: 'Balanced everyday nib',
    pen: 'fountain-pen',
    nibWidth: 0.6,
    stub: 0,
    nibAngle: 40,
    flex: 0.5,
    flow: 0.2,
    opacity: 0,
    recedingAngle: 10,
    soaking: 1,
    spreading: 1,
    dryingTime: 7,
    pressureVariation: 0.55,
    pace: 1,
  },
  {
    id: 'fountain-fine',
    label: 'Fine Nib',
    detail: 'Crisp hairline notes',
    pen: 'fountain-pen',
    nibWidth: 0.4,
    stub: 0,
    nibAngle: 40,
    flex: 0.25,
    flow: 0.18,
    opacity: 0,
    recedingAngle: 10,
    soaking: 1,
    spreading: 1,
    dryingTime: 7,
    pressureVariation: 0.45,
    pace: 1.05,
  },
  {
    id: 'fountain-stub',
    label: 'Broad Stub',
    detail: 'Chisel ribbon strokes',
    pen: 'fountain-pen',
    nibWidth: 1.6,
    stub: 1,
    nibAngle: 38,
    flex: 0.1,
    flow: 0.25,
    opacity: 0,
    recedingAngle: 10,
    soaking: 1,
    spreading: 1,
    dryingTime: 7,
    pressureVariation: 0.55,
    pace: 0.75,
  },
  {
    id: 'fountain-wet',
    label: 'Wet Broad',
    detail: 'Generous pooling & shading',
    pen: 'fountain-pen',
    nibWidth: 0.95,
    stub: 0,
    nibAngle: 40,
    flex: 0.3,
    flow: 0.45,
    opacity: 0,
    recedingAngle: 10,
    soaking: 1,
    spreading: 1,
    dryingTime: 7,
    pressureVariation: 0.55,
    pace: 1.2,
  },
  {
    id: 'fountain-flex',
    label: 'Flex Nib',
    detail: 'Expressive swell on curves',
    pen: 'fountain-pen',
    nibWidth: 0.5,
    stub: 0,
    nibAngle: 40,
    flex: 1.35,
    flow: 0.2,
    opacity: 0,
    recedingAngle: 10,
    soaking: 1,
    spreading: 1,
    dryingTime: 7,
    pressureVariation: 1,
    pace: 0.8,
  },
  {
    id: 'rollerball',
    label: 'Rollerball',
    detail: 'Even, steady wet line',
    pen: 'rollerball',
    nibWidth: 0.5,
    stub: 0,
    nibAngle: 40,
    flex: 0,
    flow: 0.4,
    opacity: 0,
    recedingAngle: 0,
    soaking: 1.6,
    spreading: 1,
    dryingTime: 4,
    pressureVariation: 0.35,
    pace: 1,
  },
  {
    id: 'gel',
    label: 'Gel Pen',
    detail: 'Dense opaque pigment',
    pen: 'gel',
    nibWidth: 0.55,
    stub: 0,
    nibAngle: 40,
    flex: 0,
    flow: 0.35,
    opacity: 0.92,
    recedingAngle: 0,
    soaking: 0.8,
    spreading: 0,
    dryingTime: 8,
    pressureVariation: 0.25,
    pace: 1,
  },
  {
    id: 'highlighter',
    label: 'Highlighter',
    detail: 'Wide translucent wash',
    pen: 'highlighter',
    nibWidth: 0.5,
    stub: 0,
    nibAngle: 40,
    flex: 0,
    flow: 0.4,
    opacity: 0,
    recedingAngle: 0,
    soaking: 1,
    spreading: 1,
    dryingTime: 3.5,
    pressureVariation: 0,
    pace: 0.6,
  },
]

export const WET_NIB_KEYS = WET_NIB_PRESETS.map((n) => n.id)

export const SIGNATURE_NIB_IDS = ['fountain-flex', 'fountain-medium', 'rollerball', 'gel'] as const
export const SIGNATURE_INK_IDS = ['black', 'midnight', 'iron-gall', 'teal', 'burgundy'] as const

export interface WetNibPreviewShape {
  d: string
  mode: 'fill' | 'stroke'
  strokeWidth?: number
  opacity?: number
  linecap?: 'round' | 'butt'
}

export const WET_NIB_PREVIEWS: Record<string, WetNibPreviewShape> = {
  'fountain-medium': {
    mode: 'fill',
    d: 'M 3 9.2 C 9 4.4, 15 4.2, 20 8 C 25 11.8, 31 11.2, 37 5.8 L 37.5 6.8 C 31.5 13.0, 24.5 13.4, 19.2 9.4 C 14.5 5.8, 9.2 5.6, 3.6 10.2 Z',
  },
  'fountain-fine': {
    mode: 'stroke',
    strokeWidth: 1.15,
    linecap: 'round',
    d: 'M 3 10 C 12 4, 24 13, 37 6',
  },
  'fountain-stub': {
    mode: 'fill',
    d: 'M 3 10.5 L 11 5.2 L 13.6 3.8 L 21.5 10.2 L 24 11.8 L 35.5 4.4 L 37 5.6 L 24.2 13.6 L 20.5 12.2 L 12.2 5.6 L 4.5 11.6 Z',
  },
  'fountain-wet': {
    mode: 'stroke',
    strokeWidth: 4.1,
    linecap: 'round',
    d: 'M 3 10 C 12 4, 24 13, 37 6',
  },
  'fountain-flex': {
    mode: 'fill',
    d: 'M 3 10.5 C 9 4.2, 13.5 3.6, 17 4.4 C 21 5.4, 23 11.6, 28 11.8 C 32 11.9, 35 8.2, 37.5 5.2 L 37.9 5.7 C 35.2 9.2, 31.8 13.2, 27 13.2 C 20.5 13.2, 18.8 7.4, 15.6 6.2 C 12.6 5.0, 8.8 5.2, 3.4 11.1 Z',
  },
  rollerball: {
    mode: 'stroke',
    strokeWidth: 2.0,
    linecap: 'round',
    d: 'M 3 9.5 C 12 4.8, 24 12.2, 37 6',
  },
  gel: {
    mode: 'stroke',
    strokeWidth: 2.9,
    linecap: 'round',
    d: 'M 3 9.5 C 12 4.8, 24 12.2, 37 6',
  },
  highlighter: {
    mode: 'stroke',
    strokeWidth: 7.5,
    opacity: 0.45,
    linecap: 'butt',
    d: 'M 4 8 L 36 8',
  },
}

export const WET_STANDARD_INKS: WetInkColor[] = [
  { id: 'midnight', label: 'Midnight Blue', color: '#1d429c' },
  { id: 'black', label: 'Carbon Black', color: '#17171c' },
  { id: 'iron-gall', label: 'Iron Gall', color: '#2b2a33' },
  { id: 'burgundy', label: 'Burgundy', color: '#7c1233' },
  { id: 'forest', label: 'Forest Green', color: '#2f7d4f' },
  { id: 'teal', label: 'Bright Teal', color: '#00aabf' },
  { id: 'plum', label: 'Deep Plum', color: '#4b2a86' },
  { id: 'vermilion', label: 'Vermilion', color: '#c2410c' },
  { id: 'white-gel', label: 'White Gel', color: '#f6f5f0' },
]

export const WET_SPECIAL_INKS: WetSpecialInk[] = [
  {
    id: 'red-sheen',
    label: 'Ruby Sheen',
    detail: 'Reddish metallic glint where ink pools',
    swatch: 'linear-gradient(135deg, #00aabf 45%, #e0284a 100%)',
    sheen: 0.95,
    sheenColor: '#e0284a',
    shimmer: 0,
    dyeSplit: 0.3,
    edgeDarkening: 0.15,
    thickColor: '#4f86a9',
    strength: 1.05,
    dryingTime: 13,
    soaking: 0.67,
    spreading: 0.67,
  },
  {
    id: 'gold-shimmer',
    label: 'Gold Shimmer',
    detail: 'Warm bronze shimmer on heavy pools',
    swatch: 'linear-gradient(135deg, #4b2a86 45%, #c79a3a 100%)',
    sheen: 0.35,
    sheenColor: '#c79a3a',
    shimmer: 0.85,
    dyeSplit: 0.3,
    edgeDarkening: 0.1,
    thickColor: '#8041be',
    strength: 1.15,
    dryingTime: 10,
  },
  {
    id: 'dye-split',
    label: 'Chromashading',
    detail: 'Subtle secondary halo as ink dries',
    swatch: 'linear-gradient(135deg, #15307e 45%, #ae5d73 100%)',
    sheen: 0,
    sheenColor: '#c8324e',
    shimmer: 0,
    dyeSplit: 0.85,
    edgeDarkening: 0.1,
    thickColor: '#ae5d73',
    strength: 1.0,
  },
  {
    id: 'iron-gall',
    label: 'Iron Gall Edge',
    detail: 'Crisp dark perimeter as strokes dry',
    swatch: 'linear-gradient(135deg, #2b2a33 45%, #808080 100%)',
    sheen: 0,
    sheenColor: '#c8324e',
    shimmer: 0,
    dyeSplit: 0.1,
    edgeDarkening: 0.32,
    thickColor: '#808080',
    strength: 0.9,
  },
]

export const WET_INK_KEYS = WET_STANDARD_INKS.map((i) => i.id)

/**
 * Apply ONLY nib hardware/physics onto an engine settings object.
 * Never mutates inkColor, highlightColor, sheen, shimmer, dyeSplit,
 * edgeDarkening, thickColor, or strength.
 */
export function applyWetNibToSettings(
  settings: Record<string, any>,
  nibId: string,
  activeSpecialInkId?: string | null
): WetNibPreset {
  const nib = WET_NIB_PRESETS.find((n) => n.id === nibId) ?? WET_NIB_PRESETS[0]
  settings.pen = nib.pen
  settings.nibWidth = nib.nibWidth
  settings.stub = nib.stub
  settings.nibAngle = nib.nibAngle
  settings.flex = nib.flex
  settings.flow = nib.flow
  settings.opacity = nib.opacity
  settings.recedingAngle = nib.recedingAngle
  settings.soaking = nib.soaking
  settings.spreading = nib.spreading
  settings.dryingTime = nib.dryingTime
  settings.pressureVariation = nib.pressureVariation
  settings.pace = nib.pace

  if (nib.pen === 'fountain-pen' && activeSpecialInkId) {
    const special = WET_SPECIAL_INKS.find((s) => s.id === activeSpecialInkId)
    if (special) {
      if (special.dryingTime !== undefined) settings.dryingTime = special.dryingTime
      if (special.soaking !== undefined) settings.soaking = special.soaking
      if (special.spreading !== undefined) settings.spreading = special.spreading
    }
  }

  if (typeof settings.inkColor === 'string' && !settings.highlightColor) {
    settings.highlightColor = settings.inkColor
  }
  return nib
}

/**
 * Apply ONLY ink color + optional optical finish onto an engine settings object.
 * Leaves active nib hardware untouched.
 */
export function applyWetInkToSettings(
  settings: Record<string, any>,
  inkColor: string,
  specialInkId?: string | null
): void {
  settings.inkColor = inkColor
  settings.highlightColor = inkColor
  const special = specialInkId
    ? WET_SPECIAL_INKS.find((s) => s.id === specialInkId) ?? null
    : null
  if (special) {
    settings.sheen = special.sheen
    settings.sheenColor = special.sheenColor
    settings.shimmer = special.shimmer
    settings.dyeSplit = special.dyeSplit
    settings.edgeDarkening = special.edgeDarkening
    settings.thickColor = special.thickColor
    settings.strength = special.strength
    if (settings.pen === 'fountain-pen') {
      if (special.dryingTime !== undefined) settings.dryingTime = special.dryingTime
      if (special.soaking !== undefined) settings.soaking = special.soaking
      if (special.spreading !== undefined) settings.spreading = special.spreading
    }
  } else {
    settings.sheen = 0.14
    settings.sheenColor = '#c8324e'
    settings.shimmer = 0
    settings.dyeSplit = 0.25
    settings.edgeDarkening = 0.08
    settings.thickColor = '#808080'
    settings.strength = 0.95
  }
}

export function mapLegacyPenPreset(presetName?: string | null): {
  nibId: string
  inkColor?: string
  specialInkId: string | null
} {
  const name = (presetName ?? '').toLowerCase()
  let nibId = 'fountain-medium'
  if (name.includes('flex')) nibId = 'fountain-flex'
  else if (name.includes('stub') || name.includes('broad')) nibId = 'fountain-stub'
  else if (name.includes('wet')) nibId = 'fountain-wet'
  else if (name.includes('fine')) nibId = 'fountain-fine'
  else if (name.includes('rollerball')) nibId = 'rollerball'
  else if (name.includes('gel')) nibId = 'gel'
  else if (name.includes('highlighter')) nibId = 'highlighter'

  let inkColor: string | undefined
  let specialInkId: string | null = null
  if (name.includes('teal')) {
    inkColor = '#00aabf'
    if (name.includes('sheen')) specialInkId = 'red-sheen'
  } else if (name.includes('burgundy')) {
    inkColor = '#7c1233'
  } else if (name.includes('iron gall')) {
    inkColor = '#2b2a33'
    specialInkId = 'iron-gall'
  } else if (name.includes('blue-black') || name.includes('blue')) {
    inkColor = '#1d429c'
  } else if (name.includes('violet')) {
    inkColor = '#4b2a86'
    if (name.includes('shimmer')) specialInkId = 'gold-shimmer'
  } else if (name.includes('black')) {
    inkColor = '#17171c'
  } else if (name.includes('white')) {
    inkColor = '#f6f5f0'
  }

  return { nibId, inkColor, specialInkId }
}

/**
 * Text as the wet pen can write it: letters it has a shape for stay as typed (é, ñ), look-alikes are swapped, and
 * characters it cannot write are listed so the editor can say so instead of dropping them quietly.
 */
export function toWetText(raw: string): PenText {
  const unsupported = new Set<string>()
  let text = ''
  for (const ch of raw.replace(/\r\n?/g, '\n').normalize('NFC')) {
    if (/\s/.test(ch) || findLetterform(ch)) {
      text += ch
      continue
    }
    const plain = toPenText(ch)
    const writable = [...plain.text].every((c) => c === ' ' || findLetterform(c))
    if (writable) text += plain.text
    if (!writable || plain.unsupported.length) unsupported.add(ch)
  }
  return { text, unsupported: [...unsupported] }
}
