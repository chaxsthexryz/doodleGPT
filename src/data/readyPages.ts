import type { CanvasSizeId } from '../utils/wetSheet'
import type { READY_DOODLES } from './readyDoodles'

interface ReadyInk {
  /** Hex color of the ink. */
  ink: string
  /** One of WET_SPECIAL_INKS, e.g. 'gold-shimmer'. */
  finish?: string
}

interface ReadyWriting extends ReadyInk {
  text: string
  hand: string
  /** One of WET_NIB_PRESETS. */
  nib: string
  /** Letter height and nib width in millimetres on a page 132 mm wide (169 mm for Wide 16:9). */
  size: number
  nibWidth: number
  /** Pen jitter: 0.2 is very neat, 0.75 is the usual. */
  loose?: number
}

export interface ReadyText extends ReadyWriting {
  /** Middle of the text box, in percent of the page. */
  x: number
  y: number
  turn?: number
}

export interface ReadyDoodle extends ReadyInk {
  art: keyof typeof READY_DOODLES
  /** What Redraw starts from. */
  prompt: string
  line: number
  /** Middle and width, in percent of the page. */
  x: number
  y: number
  width: number
  turn?: number
}

export interface ReadyPage {
  /** Also the name of its preview (public/art/ready/<id>.webp) and of its analytics feature. Never change one that is live. */
  id: string
  label: string
  kind: 'Birthday' | 'Thank you' | 'Wedding' | 'Quote'
  size: Exclude<CanvasSizeId, 'fit' | 'custom'>
  /** A paper from PAPER_PRESETS, a solid color as hex, or 'photo' for public/art/ready/<id>-photo.jpg, cut to the page's shape. */
  paper: string
  ruling?: 'none' | 'lines' | 'dots' | 'grid'
  /** The words in the side panel. They are written in the middle of the page, moved by `shift` percent. */
  main: ReadyWriting & { shift: [number, number] }
  texts: ReadyText[]
  doodles: ReadyDoodle[]
}

const MIDNIGHT = '#1d429c'
const IRON = '#2b2a33'
const FOREST = '#2f7d4f'
const TEAL = '#00aabf'
const PLUM = '#4b2a86'
const VERMILION = '#c2410c'
const WHITE = '#ffffff'
const GOLD = '#f0c987'

export const READY_PAGES: ReadyPage[] = [
  {
    // Photo: pexels.com/photo/14116941
    id: 'birthday-candles',
    label: 'Candles',
    kind: 'Birthday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Happy\nbirthday', hand: 'j323n', nib: 'fountain-flex', ink: WHITE, size: 7.6, nibWidth: 1.2, loose: 0.4, shift: [0, -29] },
    texts: [{ text: 'Mia', hand: 'j323n', nib: 'fountain-flex', ink: GOLD, size: 6, nibWidth: 0.9, loose: 0.4, x: 50, y: 49 }],
    doodles: [],
  },
  {
    id: 'birthday-cake',
    label: 'Make a wish',
    kind: 'Birthday',
    size: 'square',
    paper: 'Smooth notebook',
    ruling: 'dots',
    main: { text: 'Make a wish,', hand: 'v9xbz', nib: 'fountain-wet', ink: TEAL, size: 6.2, nibWidth: 1.1, shift: [0, 21] },
    texts: [{ text: 'Leo!', hand: 'v9xbz', nib: 'fountain-wet', ink: TEAL, size: 7, nibWidth: 1.2, x: 50, y: 87 }],
    doodles: [
      { art: 'cake', prompt: 'birthday cake', ink: PLUM, line: 1.7, x: 50, y: 34, width: 47 },
      { art: 'sparkle', prompt: 'sparkles', ink: VERMILION, line: 2, x: 15, y: 24, width: 13 },
      { art: 'sparkle', prompt: 'sparkles', ink: VERMILION, line: 2, x: 86, y: 44, width: 10, turn: 180 },
    ],
  },
  {
    // Photo: pexels.com/photo/6397133
    id: 'thanks-flowers',
    label: 'Flowers',
    kind: 'Thank you',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Thank you', hand: 'j323n', nib: 'fountain-flex', ink: WHITE, size: 6.4, nibWidth: 1, loose: 0.4, shift: [0, 18] },
    texts: [
      { text: 'for everything', hand: 'j323n', nib: 'fountain-medium', ink: WHITE, size: 3.9, nibWidth: 0.6, loose: 0.4, x: 50, y: 80 },
      { text: 'Love, Ana', hand: 'j323n', nib: 'fountain-medium', ink: GOLD, size: 3.9, nibWidth: 0.6, loose: 0.4, x: 50, y: 91 },
    ],
    doodles: [],
  },
  {
    id: 'thanks-note',
    label: 'Coffee note',
    kind: 'Thank you',
    size: 'wide',
    paper: '#e4f0ea',
    main: {
      text: 'Dear Sam,\nthank you for\nthe coffee and\nthe walk home.',
      hand: 'sam',
      nib: 'fountain-medium',
      ink: MIDNIGHT,
      size: 4.5,
      nibWidth: 0.7,
      shift: [-15, -8],
    },
    texts: [{ text: 'Love, Mina', hand: 'sam', nib: 'fountain-medium', ink: MIDNIGHT, size: 4.5, nibWidth: 0.7, x: 26, y: 84 }],
    doodles: [{ art: 'cup', prompt: 'cup of coffee', ink: VERMILION, line: 1.8, x: 81, y: 50, width: 24 }],
  },
  {
    id: 'wedding-invite',
    label: 'Invitation',
    kind: 'Wedding',
    size: 'a4',
    paper: 'Cream office',
    main: { text: 'Ella', hand: 'p8m7r', nib: 'fountain-flex', ink: IRON, size: 5.6, nibWidth: 0.65, loose: 0.4, shift: [0, -23.5] },
    texts: [
      { text: '& James', hand: 'p8m7r', nib: 'fountain-flex', ink: IRON, size: 5.6, nibWidth: 0.65, loose: 0.4, x: 51, y: 37 },
      { text: 'are getting married', hand: 'own', nib: 'fountain-fine', ink: IRON, size: 4.6, nibWidth: 0.5, loose: 0.4, x: 50, y: 72 },
      { text: 'Saturday, 14 June', hand: 'own', nib: 'fountain-medium', ink: FOREST, size: 5.6, nibWidth: 0.7, loose: 0.4, x: 50, y: 82 },
      { text: 'four o\'clock at the Old Orchard', hand: 'own', nib: 'fountain-fine', ink: IRON, size: 3.4, nibWidth: 0.45, loose: 0.4, x: 50, y: 90 },
    ],
    doodles: [{ art: 'laurel', prompt: 'laurel wreath', ink: FOREST, line: 1.1, x: 50, y: 35, width: 92 }],
  },
  {
    // Photo: pexels.com/photo/1334146
    id: 'wedding-save-the-date',
    label: 'Save the date',
    kind: 'Wedding',
    size: 'story',
    paper: 'photo',
    main: { text: 'Save\nthe date', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 12.5, nibWidth: 1.7, loose: 0.4, shift: [0, -4] },
    texts: [
      { text: 'Priya & Tom', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 7.5, nibWidth: 0.9, loose: 0.4, x: 50, y: 69 },
      { text: '20 September', hand: 'own', nib: 'fountain-medium', ink: GOLD, size: 6, nibWidth: 0.75, loose: 0.4, x: 50, y: 79.5 },
    ],
    doodles: [{ art: 'rings', prompt: 'two wedding rings', ink: GOLD, line: 1.6, x: 50, y: 16, width: 36 }],
  },
  {
    // Photo: pexels.com/photo/11605699
    id: 'quote-sunrise',
    label: 'Sunrise',
    kind: 'Quote',
    size: 'square',
    paper: 'photo',
    main: { text: 'One day\nat a time', hand: 'sam', nib: 'fountain-flex', ink: WHITE, size: 7, nibWidth: 1.15, loose: 0.4, shift: [0, 28] },
    texts: [],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/27771787
    id: 'quote-night',
    label: 'Good night',
    kind: 'Quote',
    size: 'story',
    paper: 'photo',
    main: { text: 'You did\nenough\ntoday', hand: 'sam', nib: 'fountain-flex', ink: WHITE, size: 8, nibWidth: 1.2, loose: 0.4, shift: [0, -12] },
    texts: [{ text: 'good night', hand: 'sam', nib: 'fountain-medium', ink: GOLD, size: 5, nibWidth: 0.7, loose: 0.4, x: 50, y: 68 }],
    doodles: [],
  },
]
