// Run: npx tsx src/utils/mainTextBox.check.ts
import { handwritingText } from '../vendor/wet-ink/hand/handwriting.js'
import { layoutHandwritingBlock } from './strokeLayout'
import { breakLikeInk, mainFromBox } from './mainTextBox'

function assert(ok: boolean, message: string) {
  if (!ok) throw new Error(message)
}

assert(breakLikeInk('Always yours,\nMeet me here', [0, 0, 1, 1, 2], 3) === 'Always yours,\nMeet me\nhere', 'breaks where the pen did')
assert(breakLikeInk('a\n\nb', [0, 2], 3) === 'a\n\nb', 'empty lines stay')
assert(breakLikeInk('a b c', [0], 1) === 'a b c', 'a word the pen skipped stays in')
assert(breakLikeInk('a b\nc', [], 0) === 'a b\nc', 'typed breaks stay while the pen is not done')

// A word the pen cannot write keeps its place, so the words after it do not move up a line.
const ink = { kind: 'word' as const, points: new Float32Array([0, 0, 0, 1, 0, 1]) }
const skipped = { kind: 'word' as const, points: new Float32Array(0) }
const layout = layoutHandwritingBlock([skipped, ink, { kind: 'newline' }, ink], 1000, 50)
assert(layout.wordLines!.join() === '0,0,1', 'one line number per word')

const was = { text: 'a b', lines: 'a\nb', unit: 0.5, x: 50, y: 40, ink: { dxPct: 1, dyPct: 2, scale: 1, rotation: 0, opacity: 1 }, wrap: null }
const box = { xPct: 50, yPct: 40, widthPct: 50, naturalWidth: 100, rotation: 0, opacity: 1, textData: { text: 'a\nb' } }

const same = mainFromBox(box, was)
assert(same.text === 'a b' && !same.moved && same.ink.dxPct === 1 && same.ink.scale === 1, 'untouched: back as it was')

const edited = mainFromBox({ ...box, xPct: 60, widthPct: 100, textData: { text: 'new' } }, was)
assert(edited.text === 'new' && edited.moved && edited.ink.dxPct === 11 && edited.ink.scale === 2, 'edited, moved and resized come along')

// Wet Ink breaks its lines the way the pen lays them out.
const sheet = { letterSize: 9, lineSpacing: 3.3 }
const page = { width: 120, height: 200 }
assert(handwritingText('one\n\ntwo', sheet, page) === 'one\n\ntwo', 'typed line breaks stay')
assert(handwritingText('a long line that cannot fit on so narrow a page', sheet, page).includes('\n'), 'a long line wraps')

console.log('mainTextBox: ok')
