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
  /** A paper from PAPER_PRESETS, or a solid color as hex. */
  paper: string
  ruling?: 'none' | 'lines' | 'dots' | 'grid'
  /** The words in the side panel. They are written in the middle of the page, moved by `shift` percent. */
  main: ReadyWriting & { shift: [number, number] }
  texts: ReadyText[]
  doodles: ReadyDoodle[]
}

const MIDNIGHT = '#1d429c'
const BLACK = '#17171c'
const IRON = '#2b2a33'
const BURGUNDY = '#7c1233'
const FOREST = '#2f7d4f'
const TEAL = '#00aabf'
const PLUM = '#4b2a86'
const VERMILION = '#c2410c'
const WHITE = '#ffffff'
const GOLD = '#f0c987'

export const READY_PAGES: ReadyPage[] = [
  {
    id: 'birthday-balloons',
    label: 'Balloons',
    kind: 'Birthday',
    size: 'portrait',
    paper: '#fde7ef',
    main: { text: 'Happy\nbirthday', hand: 'own', nib: 'fountain-stub', ink: VERMILION, size: 11.5, nibWidth: 1.9, shift: [0, 13] },
    texts: [{ text: 'to you, Mia!', hand: 'own', nib: 'fountain-medium', ink: MIDNIGHT, size: 6, nibWidth: 0.8, x: 47, y: 90 }],
    doodles: [{ art: 'balloons', prompt: 'three balloons', ink: MIDNIGHT, line: 1.6, x: 50, y: 25, width: 38 }],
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
    id: 'thanks-flowers',
    label: 'Flowers',
    kind: 'Thank you',
    size: 'portrait',
    paper: 'Antique laid',
    main: { text: 'Thank you', hand: 'j323n', nib: 'fountain-flex', ink: BURGUNDY, size: 6.1, nibWidth: 0.75, shift: [0, 15] },
    texts: [
      { text: 'for everything', hand: 'j323n', nib: 'fountain-medium', ink: IRON, size: 3.8, nibWidth: 0.55, x: 50, y: 78 },
      { text: 'Love, Ana', hand: 'j323n', nib: 'fountain-medium', ink: IRON, size: 3.8, nibWidth: 0.55, x: 50, y: 89 },
    ],
    doodles: [{ art: 'bouquet', prompt: 'bouquet of daisies', ink: FOREST, line: 1.3, x: 50, y: 30, width: 46 }],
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
    id: 'wedding-save-the-date',
    label: 'Save the date',
    kind: 'Wedding',
    size: 'story',
    paper: '#234238',
    main: { text: 'Save\nthe date', hand: 'own', nib: 'fountain-stub', ink: WHITE, size: 12.5, nibWidth: 1.6, shift: [0, -4] },
    texts: [
      { text: 'Priya & Tom', hand: 'own', nib: 'fountain-medium', ink: WHITE, size: 7.5, nibWidth: 0.8, x: 50, y: 68.5 },
      { text: '20 September', hand: 'own', nib: 'fountain-medium', ink: GOLD, size: 6, nibWidth: 0.7, x: 50, y: 78.5 },
    ],
    doodles: [
      { art: 'rings', prompt: 'two wedding rings', ink: GOLD, line: 1.6, x: 50, y: 18, width: 42 },
      { art: 'sprig', prompt: 'leafy branch', ink: GOLD, line: 1.3, x: 50, y: 90, width: 44, turn: 10 },
    ],
  },
  {
    id: 'quote-sunrise',
    label: 'Sunrise',
    kind: 'Quote',
    size: 'square',
    paper: '#ffe9c9',
    main: { text: 'Small steps\nstill count', hand: 'v9xbz', nib: 'fountain-wet', ink: BLACK, size: 7.8, nibWidth: 1.2, shift: [0, 22] },
    texts: [],
    doodles: [{ art: 'sunrise', prompt: 'sunrise over hills', ink: VERMILION, line: 1.3, x: 50, y: 30, width: 68 }],
  },
  {
    id: 'quote-night',
    label: 'Good night',
    kind: 'Quote',
    size: 'story',
    paper: 'Navy',
    main: { text: 'Rest is\npart of\nthe work', hand: 'sam', nib: 'gel', ink: WHITE, size: 8, nibWidth: 1, shift: [0, 5] },
    texts: [{ text: 'good night', hand: 'sam', nib: 'gel', ink: GOLD, size: 5, nibWidth: 0.65, x: 50, y: 84 }],
    doodles: [{ art: 'night', prompt: 'moon and stars', ink: GOLD, line: 1.6, x: 52, y: 20, width: 52 }],
  },
]
