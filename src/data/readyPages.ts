import type { CanvasTextFont } from '../utils/textFonts'
import type { CanvasSizeId } from '../utils/wetSheet'
import { EVERYDAY_LINES } from './everydayLines'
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
  /** A name from READY_DOODLES, or its own SVG paths. */
  art: keyof typeof READY_DOODLES | string[]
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
  /** A paper from PAPER_PRESETS, a solid color as hex, or 'photo' for public/art/ready/<id>-photo.jpg, cut to the page's shape. Drawn ones come from tools/ready-art. */
  paper: string
  ruling?: 'none' | 'lines' | 'dots' | 'grid'
  /** The words in the side panel. They are written in the middle of the page, moved by `shift` percent. */
  main: ReadyWriting & { shift: [number, number]; turn?: number }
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

export const READY_PAGES: ReadyPage[] = [
  {
    // Photo: pexels.com/photo/13523793
    id: 'everyday-coffee',
    label: 'Coffee',
    kind: 'Everyday',
    size: 'story',
    paper: 'photo',
    main: { text: 'coffee first', hand: 'j323n', nib: 'fountain-flex', ink: '#d9673a', size: 5.4, nibWidth: 1, loose: 0.4, shift: [0, -16.5] },
    texts: [],
    fonts: [
      { text: 'Good', font: 'playfair', ink: '#3b2418', size: 27, x: 32, y: 11 },
      { text: 'Morning', font: 'playfair', ink: '#3b2418', size: 29, x: 50, y: 22 },
    ],
    doodles: EVERYDAY_LINES['everyday-coffee'],
  },
  {
    // Photo: pexels.com/photo/5135437
    id: 'everyday-rain',
    label: 'Rainy day',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'stay in a little longer', hand: 'v9xbz', nib: 'fountain-fine', ink: '#ffc93c', size: 2.8, nibWidth: 0.55, loose: 0.4, shift: [-23.5, 24] },
    texts: [],
    fonts: [
      { text: 'rainy', font: 'josefin', ink: '#ffffff', size: 32, x: 26, y: 24 },
      { text: 'day', font: 'josefin', ink: '#ffffff', size: 32, x: 20.5, y: 52 },
    ],
    doodles: EVERYDAY_LINES['everyday-rain'],
  },
  {
    // Photo: pexels.com/photo/209206
    id: 'everyday-bread',
    label: 'Fresh bread',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'come hungry', hand: '6djta', nib: 'fountain-stub', ink: '#7a3512', size: 3.3, nibWidth: 0.8, loose: 0.4, shift: [0, 42] },
    texts: [],
    fonts: [
      { text: 'FRESH\nBREAD', font: 'bagel', ink: '#c8341f', size: 26, x: 50, y: 19 },
      { text: 'BAKED THIS MORNING', font: 'poppins', ink: '#7a3512', size: 3.8, x: 50, y: 35.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-bread'],
  },
  {
    // Photo: pexels.com/photo/3658120
    id: 'everyday-dog',
    label: 'Good dog',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'who is a good dog?', hand: 'own', nib: 'fountain-flex', ink: '#ffe14d', size: 5.6, nibWidth: 1, loose: 0.4, shift: [0, -41] },
    texts: [],
    fonts: [
      { text: 'YOU ARE', font: 'titan', ink: '#ffffff', size: 25, x: 50, y: 90.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-dog'],
  },
  {
    // Photo: pexels.com/photo/40167789
    id: 'everyday-flowers',
    label: 'Flowers',
    kind: 'Everyday',
    size: 'story',
    paper: 'photo',
    main: { text: 'just because', hand: 'p8m7r', nib: 'fountain-flex', ink: '#7a3044', size: 3.4, nibWidth: 0.7, loose: 0.4, shift: [3, -13.5] },
    texts: [],
    fonts: [
      { text: 'Bring\nFlowers\nHome', font: 'italiana', ink: '#7a3044', size: 21, x: 54, y: 18.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-flowers'],
  },
  {
    // Photo: pexels.com/photo/6521626
    id: 'everyday-record',
    label: 'Record',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'turn it up', hand: '26h2y', nib: 'fountain-wet', ink: '#f3a712', size: 2.3, nibWidth: 0.7, loose: 0.4, shift: [-31.5, 15.5], turn: -3 },
    texts: [],
    fonts: [
      { text: 'ONE\nMORE\nSONG', font: 'monoton', ink: '#ffd9b0', size: 15, x: 19.5, y: 31 },
    ],
    doodles: EVERYDAY_LINES['everyday-record'],
  },
  {
    // Photo: pexels.com/photo/2266845
    id: 'everyday-plant',
    label: 'Plant',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'water the plants', hand: 'sam', nib: 'fountain-medium', ink: '#1f5a3c', size: 3.7, nibWidth: 0.75, loose: 0.4, shift: [0, -25] },
    texts: [],
    fonts: [
      { text: 'GROW SLOW', font: 'amatic', ink: '#1f5a3c', size: 35, x: 50, y: 12.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-plant'],
  },
  {
    // Photo: pexels.com/photo/34260873
    id: 'everyday-book',
    label: 'Reading',
    kind: 'Everyday',
    size: 'square',
    paper: 'photo',
    main: { text: 'tea and a book', hand: '26h2y', nib: 'gel', ink: '#fff1d6', size: 2.3, nibWidth: 0.5, loose: 0.4, shift: [-19, -6] },
    texts: [],
    fonts: [
      { text: 'quiet', font: 'cormorant', ink: '#ffe9c4', size: 33, x: 27, y: 13 },
      { text: 'hour', font: 'cormorant', ink: '#ffe9c4', size: 33, x: 40.5, y: 30.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-book'],
  },
  {
    // Photo: pexels.com/photo/40728713
    id: 'everyday-market',
    label: 'Market',
    kind: 'Everyday',
    size: 'portrait',
    paper: 'photo',
    main: { text: 'bring a basket', hand: 'p8m7r', nib: 'fountain-wet', ink: '#1f5a3c', size: 3.4, nibWidth: 0.75, loose: 0.4, shift: [0, -14] },
    texts: [],
    fonts: [
      { text: 'Market Day', font: 'shrikhand', ink: '#c8341f', size: 22, x: 50, y: 25.5 },
      { text: '8 AM\nTO NOON', font: 'oswald', ink: '#3b2418', size: 5.4, x: 81, y: 86, turn: 8 },
    ],
    doodles: EVERYDAY_LINES['everyday-market'],
  },
  {
    // Photo: pexels.com/photo/9669201
    id: 'everyday-train',
    label: 'Train home',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'save me a plate', hand: 'own', nib: 'rollerball', ink: '#fff3dc', size: 5.2, nibWidth: 0.75, loose: 0.4, shift: [-14.5, 24] },
    texts: [],
    fonts: [
      { text: 'ALMOST', font: 'bebas', ink: '#e4572e', size: 17, x: 81.8, y: 21 },
      { text: 'HOME', font: 'bebas', ink: '#e4572e', size: 21.5, x: 81.8, y: 37.5 },
      { text: 'SEAT 14A, 6:45 PM', font: 'courier', ink: '#1b2a49', size: 3.7, x: 81.8, y: 52 },
    ],
    doodles: EVERYDAY_LINES['everyday-train'],
  },
  {
    // Photo: pexels.com/photo/41340969
    id: 'everyday-morning',
    label: 'Slow morning',
    kind: 'Everyday',
    size: 'wide',
    paper: 'photo',
    main: { text: 'not yet', hand: 'sam', nib: 'fountain-medium', ink: '#2d4632', size: 3.8, nibWidth: 0.8, loose: 0.4, shift: [-20, 32], turn: -5 },
    texts: [],
    fonts: [
      { text: 'Slow\nMorning', font: 'abril', ink: '#2d4632', size: 18.5, x: 75, y: 39.5 },
      { text: 'NO ALARM TODAY', font: 'quicksand', ink: '#e07a3a', size: 4.2, x: 63, y: 89 },
    ],
    doodles: EVERYDAY_LINES['everyday-morning'],
  },
  {
    // Photo: pexels.com/photo/16859174
    id: 'everyday-bike',
    label: 'Bike ride',
    kind: 'Everyday',
    size: 'story',
    paper: 'photo',
    main: { text: 'home by dinner', hand: 'v9xbz', nib: 'fountain-stub', ink: '#e4572e', size: 4, nibWidth: 0.95, loose: 0.4, shift: [-6, -11.5] },
    texts: [],
    fonts: [
      { text: 'OUT\nFOR A\nRIDE', font: 'bungee', ink: '#17324d', size: 24.5, x: 37, y: 19.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-bike'],
  },
  {
    // Photo: pexels.com/photo/6633533
    id: 'everyday-sofa',
    label: 'Sofa day',
    kind: 'Everyday',
    size: 'square',
    paper: 'photo',
    main: { text: 'snacks are ready', hand: '6djta', nib: 'fountain-wet', ink: '#14424a', size: 2.9, nibWidth: 0.75, loose: 0.4, shift: [-14, 42.5] },
    texts: [],
    fonts: [
      { text: 'Stay in', font: 'pacifico', ink: '#fff3dc', size: 26, x: 38, y: 16 },
    ],
    doodles: EVERYDAY_LINES['everyday-sofa'],
  },
  {
    // Photo: pexels.com/photo/31637793
    id: 'everyday-pasta',
    label: 'Pasta night',
    kind: 'Everyday',
    size: 'square',
    paper: 'photo',
    main: { text: 'seconds, please', hand: 'j323n', nib: 'fountain-stub', ink: '#ffd98a', size: 2.9, nibWidth: 0.75, loose: 0.4, shift: [0, -20.5] },
    texts: [],
    fonts: [
      { text: 'Pasta Night', font: 'limelight', ink: '#fff3dc', size: 20, x: 50, y: 18.5 },
    ],
    doodles: EVERYDAY_LINES['everyday-pasta'],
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
