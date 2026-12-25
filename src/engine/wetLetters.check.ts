// @ts-ignore run with tsx; the app build has no node types
import { readFileSync } from 'node:fs'
// @ts-ignore plain JS
import { Pen, npz, mulberry } from '../vendor/wet-ink/hand/pengpt/pen.js'
// @ts-ignore plain JS
import { completeWord, countFlaws } from '../vendor/wet-ink/hand/pengpt/write-word.js'
import { LEARNED_HANDS } from '../vendor/wet-ink/hand/learned-hands.js'

// The Signature hand passes over a repeated letter: "hii" came out as "hi".
const pen = new Pen(await npz(new Uint8Array(readFileSync('public/models/hand.npz'))))
const hand = 'j323n'
const look = LEARNED_HANDS[hand]
const flaws = (word: string, written: unknown) => countFlaws(word, written, look.height)
for (const word of ['hii', 'Hawaii', 'hi']) {
  const tokens = pen.tokens(word, hand, [], 0, null, mulberry(0))[0]
  const first = { tokens, points: pen.decode(tokens), letters: pen.owners(tokens, 0) }
  const full = completeWord(pen, word, first, hand, look)
  if (flaws(word, full)) throw new Error(`${word}: a letter is still missing`)
  if (word === 'hi' && (flaws(word, first) || full.points !== first.points)) throw new Error('hi was fine and must stay as it was')
  if (word !== 'hi' && !flaws(word, first)) throw new Error(`${word}: the skipped letter was not noticed`)
}
console.log('wetLetters.check: all assertions passed')
