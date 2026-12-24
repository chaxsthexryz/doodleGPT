import type { CanvasTextFont } from '../utils/textFonts'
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

/** Words in a normal font. */
export interface ReadyFontText {
  text: string
  /** One of TEXT_FONTS. */
  font: CanvasTextFont
  ink: string
  /** Font size in millimetres. */
  size: number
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
  kind: 'New Year' | 'Birthday' | 'New baby' | 'Christmas' | 'Love' | 'Get well' | 'Thank you' | 'Wedding' | 'Party' | 'Travel' | 'Summer' | 'Everyday' | 'Quote'
  size: Exclude<CanvasSizeId, 'fit' | 'custom'>
  /** A paper from PAPER_PRESETS, a solid color as hex, or 'photo' for public/art/ready/<id>-photo.jpg, cut to the page's shape. Drawn ones come from tools/ready-art/draw.mjs. */
  paper: string
  ruling?: 'none' | 'lines' | 'dots' | 'grid'
  /** The words in the side panel. They are written in the middle of the page, moved by `shift` percent. */
  main: ReadyWriting & { shift: [number, number] }
  texts: ReadyText[]
  fonts?: ReadyFontText[]
  doodles: ReadyDoodle[]
}

const MIDNIGHT = '#1d429c'
const IRON = '#2b2a33'
const FOREST = '#2f7d4f'
const VERMILION = '#c2410c'
const WHITE = '#ffffff'
const GOLD = '#f0c987'
const CREAM = '#f6f0d2'
const NEON = '#dcff2e'
const BUTTER = '#ffdf9a'

export const READY_PAGES: ReadyPage[] = [
  {
    // Photo: pexels.com/photo/13523793
    id: 'everyday-coffee',
    label: 'Coffee',
    kind: 'Everyday',
    size: 'story',
    paper: 'photo',
    main: { text: 'coffee first', hand: 'j323n', nib: 'fountain-flex', ink: CREAM, size: 6, nibWidth: 1.05, loose: 0.4, shift: [0, -9] },
    texts: [],
    fonts: [
      { text: 'Good\nMorning', font: 'berkshire', ink: CREAM, size: 30, x: 50, y: 22 },
      { text: 'BEFORE ANYTHING ELSE', font: 'montserrat', ink: CREAM, size: 4, x: 50, y: 8 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/5135437
    id: 'everyday-rain',
    label: 'Rainy day',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'stay in a little longer', hand: 'v9xbz', nib: 'fountain-medium', ink: WHITE, size: 3.8, nibWidth: 0.65, loose: 0.4, shift: [-15, 17] },
    texts: [],
    fonts: [
      { text: 'Rainy Day', font: 'abril', ink: WHITE, size: 22.5, x: 35, y: 44 },
      { text: 'SUNDAY, ALL DAY', font: 'josefin', ink: WHITE, size: 4, x: 35, y: 25 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/34260873
    id: 'everyday-book',
    label: 'Reading',
    kind: 'Everyday',
    size: 'square',
    paper: 'photo',
    main: { text: 'tea and a book', hand: '26h2y', nib: 'gel', ink: CREAM, size: 3.2, nibWidth: 0.65, loose: 0.4, shift: [0, -11] },
    texts: [],
    fonts: [
      { text: 'Quiet Hour', font: 'elsie', ink: CREAM, size: 21, x: 50, y: 23 },
      { text: 'PHONE OFF, LAMP ON', font: 'lora', ink: CREAM, size: 4, x: 50, y: 10 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/209206
    id: 'everyday-bread',
    label: 'Fresh bread',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'come hungry', hand: '6djta', nib: 'fountain-wet', ink: BUTTER, size: 4.6, nibWidth: 0.95, loose: 0.4, shift: [0, -42] },
    texts: [],
    fonts: [
      { text: 'Fresh\nBread', font: 'sansita', ink: BUTTER, size: 25, x: 50, y: 30 },
      { text: 'BAKED THIS MORNING', font: 'poppins', ink: BUTTER, size: 4, x: 50, y: 48.5 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/2266845
    id: 'everyday-plant',
    label: 'Plant',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'water the plants', hand: 'sam', nib: 'fountain-medium', ink: FOREST, size: 4.2, nibWidth: 0.75, loose: 0.4, shift: [0, -3] },
    texts: [],
    fonts: [
      { text: 'Grow\nSlow', font: 'mystery', ink: FOREST, size: 28, x: 50, y: 26.5 },
      { text: 'EVERY SUNDAY', font: 'quicksand', ink: FOREST, size: 4.2, x: 50, y: 5.5 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/8858881
    id: 'everyday-cat',
    label: 'Cat nap',
    kind: 'Everyday',
    size: 'square',
    paper: 'photo',
    main: { text: 'nap in progress', hand: 'p8m7r', nib: 'fountain-medium', ink: CREAM, size: 4, nibWidth: 0.7, loose: 0.4, shift: [0, -5.5] },
    texts: [],
    fonts: [
      { text: 'Do Not\nDisturb', font: 'berkshire', ink: CREAM, size: 23, x: 50, y: 21 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/40728713
    id: 'everyday-market',
    label: 'Market',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'bring a basket', hand: 'j323n', nib: 'fountain-wet', ink: WHITE, size: 4.4, nibWidth: 1.05, loose: 0.4, shift: [0, -0.5] },
    texts: [],
    fonts: [
      { text: 'Market\nDay', font: 'abril', ink: WHITE, size: 28, x: 50, y: 25 },
      { text: 'SATURDAY, 8 AM TO NOON', font: 'montserrat', ink: WHITE, size: 4, x: 50, y: 6.5 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/9669201
    id: 'everyday-train',
    label: 'Train home',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'save me a plate', hand: 'p8m7r', nib: 'fountain-flex', ink: BUTTER, size: 4.2, nibWidth: 0.75, loose: 0.4, shift: [0, 32] },
    texts: [],
    fonts: [
      { text: 'Almost Home', font: 'elsie', ink: WHITE, size: 24, x: 50, y: 25 },
      { text: 'THE 6:45 TRAIN', font: 'josefin', ink: WHITE, size: 4, x: 50, y: 8 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/41340969
    id: 'everyday-morning',
    label: 'Slow morning',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'five more minutes', hand: 'sam', nib: 'fountain-wet', ink: WHITE, size: 4, nibWidth: 0.8, loose: 0.4, shift: [0, 35] },
    texts: [],
    fonts: [
      { text: 'Slow\nMorning', font: 'sansita', ink: WHITE, size: 26, x: 50, y: 43 },
      { text: 'NO ALARM TODAY', font: 'poppins', ink: WHITE, size: 3.8, x: 50, y: 9 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/16859174
    id: 'everyday-bike',
    label: 'Bike ride',
    kind: 'Everyday',
    size: 'story',
    paper: 'photo',
    main: { text: 'home by dinner', hand: 'v9xbz', nib: 'fountain-wet', ink: WHITE, size: 4.8, nibWidth: 1, loose: 0.4, shift: [0, -9.5] },
    texts: [],
    fonts: [
      { text: 'Out for\na Ride', font: 'elsie', ink: WHITE, size: 30, x: 50, y: 23 },
      { text: 'SATURDAY MORNING', font: 'montserrat', ink: WHITE, size: 4, x: 50, y: 8 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/38086531
    id: 'travel-rome',
    label: 'Rome',
    kind: 'Travel',
    size: 'wide',
    paper: 'photo',
    main: { text: 'wish you were here', hand: 'own', nib: 'fountain-medium', ink: WHITE, size: 4.6, nibWidth: 0.65, loose: 0.4, shift: [0, 35] },
    texts: [],
    fonts: [
      { text: 'Ciao,\nRoma', font: 'berkshire', ink: WHITE, size: 32, x: 50, y: 40 },
      { text: 'TRAVEL DIARY', font: 'montserrat', ink: WHITE, size: 3.6, x: 18, y: 27 },
      { text: 'SPRING 2027', font: 'montserrat', ink: WHITE, size: 3.6, x: 82, y: 27 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/14013575
    id: 'quote-forest',
    label: 'Forest',
    kind: 'Quote',
    size: 'square',
    paper: 'photo',
    main: { text: 'one thing at a time', hand: 'own', nib: 'fountain-medium', ink: CREAM, size: 5.4, nibWidth: 0.75, loose: 0.4, shift: [0, 27] },
    texts: [],
    fonts: [
      { text: 'Take it\nslow', font: 'mystery', ink: CREAM, size: 35, x: 50, y: 44 },
      { text: 'A NOTE TO SELF', font: 'josefin', ink: CREAM, size: 3.6, x: 50, y: 92 },
    ],
    doodles: [
      { art: 'star', prompt: 'star', ink: CREAM, line: 4, x: 8.5, y: 9, width: 8, turn: -12 },
      { art: 'star', prompt: 'star', ink: CREAM, line: 4, x: 92, y: 9, width: 6.5, turn: 14 },
      { art: 'star', prompt: 'star', ink: CREAM, line: 4, x: 88, y: 60, width: 8, turn: 8 },
      { art: 'heart', prompt: 'heart', ink: CREAM, line: 4, x: 13, y: 61, width: 6.5, turn: -14 },
    ],
  },
  {
    // Photo: pexels.com/photo/7526808
    id: 'travel-kyoto',
    label: 'Kyoto vlog',
    kind: 'Travel',
    size: 'wide',
    paper: 'photo',
    main: { text: 'four slow days in', hand: 'own', nib: 'fountain-medium', ink: NEON, size: 6, nibWidth: 0.85, loose: 0.4, shift: [0, -30] },
    texts: [],
    fonts: [
      { text: 'Kyoto', font: 'sansita', ink: NEON, size: 52, x: 50, y: 48 },
      { text: 'JAPAN VLOG, EPISODE 1', font: 'poppins', ink: NEON, size: 5, x: 64, y: 73 },
      { text: 'Filmed\non foot', font: 'poppins', ink: NEON, size: 4, x: 12, y: 89 },
      { text: 'October\n12 to 16', font: 'poppins', ink: NEON, size: 4, x: 89, y: 89 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/36669581
    id: 'garden-party',
    label: 'Garden',
    kind: 'Party',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'you are invited to a', hand: 'own', nib: 'fountain-medium', ink: CREAM, size: 5.4, nibWidth: 0.75, loose: 0.4, shift: [0, -41.5] },
    texts: [],
    fonts: [
      { text: 'Garden\nParty', font: 'elsie', ink: CREAM, size: 28, x: 50, y: 30 },
      { text: 'SATURDAY, JUNE 12 AT 3 PM', font: 'montserrat', ink: CREAM, size: 3.8, x: 50, y: 50 },
      { text: '24 ROSE LANE', font: 'montserrat', ink: CREAM, size: 3.8, x: 50, y: 54.5 },
    ],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/17034836
    id: 'summer-sea',
    label: 'By the sea',
    kind: 'Summer',
    size: 'story',
    paper: 'photo',
    main: { text: 'see you by the sea', hand: 'own', nib: 'fountain-medium', ink: WHITE, size: 6, nibWidth: 0.85, loose: 0.4, shift: [0, -10] },
    texts: [],
    fonts: [
      { text: 'Hello\nSummer', font: 'sansita', ink: WHITE, size: 32, x: 50, y: 24 },
      { text: 'JUNE TO AUGUST', font: 'montserrat', ink: WHITE, size: 4.2, x: 50, y: 10 },
    ],
    doodles: [],
  },
  {
    id: 'new-year-village',
    label: 'Village',
    kind: 'New Year',
    size: 'story',
    paper: 'photo',
    main: { text: 'Happy\nNew Year', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 11, nibWidth: 1.7, loose: 0.4, shift: [0, -2.5] },
    texts: [{ text: 'Love, the Parkers', hand: 'own', nib: 'fountain-medium', ink: GOLD, size: 5.6, nibWidth: 0.8, loose: 0.4, x: 50, y: 64 }],
    doodles: [],
  },
  {
    id: 'birthday-party',
    label: 'Party',
    kind: 'Birthday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Happy\nbirthday', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 8.4, nibWidth: 1.4, loose: 0.4, shift: [0, -7] },
    texts: [{ text: 'Sofia!', hand: 'own', nib: 'fountain-flex', ink: '#ffe08a', size: 7.5, nibWidth: 1.2, loose: 0.4, x: 50, y: 65 }],
    doodles: [],
  },
  {
    id: 'thanks-wildflowers',
    label: 'Wildflowers',
    kind: 'Thank you',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Thank\nyou', hand: 'own', nib: 'fountain-flex', ink: FOREST, size: 11, nibWidth: 1.7, loose: 0.4, shift: [0, -5] },
    texts: [{ text: 'Love, Ivy', hand: 'own', nib: 'fountain-medium', ink: VERMILION, size: 6, nibWidth: 0.9, loose: 0.4, x: 50, y: 70.5 }],
    doodles: [],
  },
  {
    id: 'new-baby-moon',
    label: 'Sleepy moon',
    kind: 'New baby',
    size: 'square',
    paper: 'photo',
    main: { text: 'Hello, little one', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 6.4, nibWidth: 1.1, loose: 0.4, shift: [0, 14] },
    texts: [{ text: 'Baby Noah', hand: 'own', nib: 'fountain-medium', ink: MIDNIGHT, size: 5.4, nibWidth: 0.85, loose: 0.4, x: 50, y: 86.5 }],
    doodles: [],
  },
  {
    id: 'quote-lemons',
    label: 'Lemons',
    kind: 'Quote',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Enjoy\nthe little\nthings', hand: 'own', nib: 'fountain-flex', ink: MIDNIGHT, size: 7.4, nibWidth: 1.25, loose: 0.4, shift: [0, 2.5] },
    texts: [],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/3091115
    id: 'birthday-balloons',
    label: 'Balloons',
    kind: 'Birthday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Happy\nbirthday', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 11.5, nibWidth: 1.7, loose: 0.4, shift: [0, 15] },
    texts: [{ text: 'Mia!', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 8, nibWidth: 1.2, loose: 0.4, x: 50, y: 90 }],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/4303015
    id: 'birthday-confetti',
    label: 'Confetti',
    kind: 'Birthday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Happy\nbirthday', hand: 'j323n', nib: 'fountain-flex', ink: WHITE, size: 7.6, nibWidth: 1.2, loose: 0.4, shift: [0, 15] },
    texts: [{ text: 'have the best day, Leo', hand: 'own', nib: 'fountain-medium', ink: GOLD, size: 5, nibWidth: 0.7, loose: 0.4, x: 50, y: 90 }],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/10168284
    id: 'christmas-stars',
    label: 'Stars',
    kind: 'Christmas',
    size: 'wide',
    paper: 'photo',
    main: { text: 'Merry\nChristmas', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 8, nibWidth: 1.3, loose: 0.4, shift: [-23, -6] },
    texts: [{ text: 'Love, the Riveras', hand: 'own', nib: 'fountain-medium', ink: WHITE, size: 4.4, nibWidth: 0.65, loose: 0.4, x: 27, y: 80 }],
    doodles: [],
  },
  {
    // Photo: pexels.com/photo/30786493
    id: 'love-sunset',
    label: 'Pink sunset',
    kind: 'Love',
    size: 'story',
    paper: 'photo',
    main: { text: 'I love\nyou', hand: 'j323n', nib: 'fountain-flex', ink: WHITE, size: 9.5, nibWidth: 1.5, loose: 0.4, shift: [0, -12] },
    texts: [{ text: 'more every day', hand: 'j323n', nib: 'fountain-medium', ink: WHITE, size: 4, nibWidth: 0.65, loose: 0.4, x: 50, y: 58 }],
    doodles: [{ art: 'heart', prompt: 'heart', ink: WHITE, line: 1.8, x: 50, y: 15, width: 16 }],
  },
  {
    // Photo: pexels.com/photo/13101143
    id: 'get-well-sunflowers',
    label: 'Sunflowers',
    kind: 'Get well',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'Get well\nsoon', hand: 'own', nib: 'fountain-flex', ink: WHITE, size: 10.5, nibWidth: 1.6, loose: 0.4, shift: [0, -25] },
    texts: [{ text: 'Love, Nora', hand: 'own', nib: 'fountain-medium', ink: WHITE, size: 5.5, nibWidth: 0.8, loose: 0.4, x: 50, y: 46 }],
    doodles: [],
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
