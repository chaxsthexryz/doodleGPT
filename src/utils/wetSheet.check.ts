// Self-check for Wet Ink & Signature drafts, stroke cloning, filename slugs, and unsupported-character detection.
// Run:
//   npx esbuild src/utils/wetSheet.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/wet-check.mjs && node node_modules/.cache/wet-check.mjs
import { DEFAULT_INK_TRANSFORM, sanitizeDownloadName } from './canvasOverlays'
import { toWetText } from './wetInkPresets'
import { cloneStrokes, readSignatureDraft, readWetDraft, slugifySignatureName, type WetDraft } from './wetSheet'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`wetSheet.check failed: ${msg}`)
}

const sampleStyle = {
  hand: 'own',
  nibId: 'fountain-stub',
  specialInkId: null,
  inkColor: '#00aabf',
  nibWidth: 1.1,
  letterSize: 8.5,
  variation: 0.75,
  flex: 0.3,
  paperPreset: 'Cream office',
  ruling: 'none',
  canvasSize: 'fit' as const,
  customSize: { w: 1080, h: 1350 },
  bgColor: '#fde7ef',
}

const strokes = cloneStrokes([
  {
    start: 0,
    medium: () => 'strip me',
    settings: { inkColor: '#17171c', pen: 'fountain-pen', badFn: () => 1 },
    segments: [{ at: 0, seconds: 0.02, from: { x: 1, y: 2 }, to: { x: 3, y: 4 }, pressure: 0.5, turn: 0 }],
  },
])
assert(strokes.length === 1, 'valid stroke keeps 1 run')
assert(!('medium' in (strokes[0] as any)) && !('badFn' in strokes[0].settings), 'cloneStrokes strips function fields')
assert(strokes[0].segments[0].to.x === 3 && strokes[0].settings.pen === 'fountain-pen', 'cloneStrokes keeps geometry & settings')

const validDraft: WetDraft = {
  docTitle: 'Studio Note',
  activePageIdx: 0,
  pages: [
    {
      id: 'page-1',
      text: 'Hello',
      freehandStrokes: strokes,
      images: [],
      inkTransform: { ...DEFAULT_INK_TRANSFORM },
      inkHidden: false,
      bgMode: 'paper',
      bgPhoto: null,
      style: sampleStyle,
    },
  ],
  dryNowOn: false,
  speedId: '3',
  exportRes: 'hd',
}

assert(readWetDraft(validDraft)?.docTitle === 'Studio Note', 'valid WetDraft loads')
const badWet: unknown[] = [
  null,
  {},
  { ...validDraft, pages: [] },
  { ...validDraft, speedId: '9' },
  { ...validDraft, pages: [{ ...validDraft.pages[0], bgMode: 'video' }] },
  { ...validDraft, pages: [{ ...validDraft.pages[0], inkTransform: { dxPct: NaN } }] },
  { ...validDraft, pages: [{ ...validDraft.pages[0], freehandStrokes: 'bad' }] },
]
badWet.forEach((b, i) => assert(readWetDraft(b) === null, `broken wet draft ${i} refused`))

const sigDraft = { name: 'Claire', inkColor: '#17171c', weightId: 'bold', exportRes: '4k', speedId: '3', slantOffset: 2 }
assert(readSignatureDraft(sigDraft)?.name === 'Claire', 'valid SignatureGalleryDraft loads')
assert(readSignatureDraft({ ...sigDraft, weightId: 'heavy' }) === null, 'broken signature draft refused')

assert(slugifySignatureName('José Muñoz') === 'jose-munoz', 'accents fold cleanly in filename slug')
assert(slugifySignatureName('   ') === 'signature', 'empty name falls back to signature')
assert(sanitizeDownloadName('Strawberry Matcha', 'tackii-wet-ink') === 'Strawberry Matcha', 'title download keeps clean name')
assert(sanitizeDownloadName('  a<b>c:d/e\\f|g?h*  ', 'fallback') === 'abcdefgh', 'invalid path chars stripped')
assert(sanitizeDownloadName('   ...', 'tackii-wet-ink') === 'tackii-wet-ink', 'empty/dot title falls back safely')

const bgDraft: WetDraft = {
  ...validDraft,
  pages: [
    {
      ...validDraft.pages[0],
      bgMode: 'photo',
      bgPhoto: { src: 'data:image/png;base64,AA==', name: 'bg.png', width: 800, height: 600, opacity: 0.55, brightness: 0.8, blur: 0.4 },
    },
  ],
}
const readBgDraft = readWetDraft(bgDraft)
assert(
  readBgDraft?.pages[0].bgPhoto?.opacity === 0.55 && readBgDraft.pages[0].bgPhoto.brightness === 0.8 && readBgDraft.pages[0].bgPhoto.blur === 0.4,
  'readWetDraft preserves optional bgPhoto opacity, brightness & blur'
)

const doodleData = { prompt: 'a cat', strokes: [[[0, 1], [2, 3]]] as Array<Array<[number, number]>>, color: '#00aabf', specialInkId: null, lineWidth: 2.2, seed: 7 }
const doodleDraft: WetDraft = {
  ...validDraft,
  pages: [
    {
      ...validDraft.pages[0],
      images: [
        { id: 'dood-1', kind: 'doodle', doodleData, name: 'a cat', src: 'data:image/png;base64,AA==', naturalWidth: 10, naturalHeight: 10, xPct: 50, yPct: 50, widthPct: 20, rotation: 0, opacity: 1, zOrder: 'front' },
      ],
    },
  ],
}
const readDoodle = readWetDraft(JSON.parse(JSON.stringify(doodleDraft)))?.pages[0].images[0]
assert(readDoodle?.kind === 'doodle' && JSON.stringify(readDoodle.doodleData) === JSON.stringify(doodleData), 'a doodle in a saved draft can still be recolored')

const mixed = toWetText('Zoë 李')
assert(mixed.unsupported.length === 1 && mixed.unsupported[0] === '李', 'toWetText flags CJK char')
assert(mixed.text.startsWith('Zo') && !mixed.text.includes('李'), 'toWetText keeps supported letters')
const nonLatin = toWetText('李小龙')
assert(!nonLatin.text.trim() && nonLatin.unsupported.length === 3, 'toWetText lists all unsupported chars')

console.log('wetSheet.check: all assertions passed')
