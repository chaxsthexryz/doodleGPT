import { fitLetters, fontBitmapScale, fontCss, FONT_LETTER, keepLetters, sameLetterWidth, textFont, TEXT_FONTS, type KeptLetters } from './textFonts'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`textFonts.check failed: ${msg}`)
}

// Drafts saved before the font list open as they did.
assert(fontCss(textFont('serif')) === '500 66px Georgia, "Times New Roman", serif', 'old serif')
assert(fontCss(textFont('sans')) === '600 60px Inter, system-ui, sans-serif', 'old clean')
assert(fontCss(textFont('hand')) === '700 84px Caveat, cursive', 'old stand-in')

// Bold and italic only where the font has them.
assert(fontCss(textFont('montserrat'), { bold: true, italic: true }) === 'italic 800 60px "Montserrat", sans-serif', 'bold italic')
assert(fontCss(textFont('bebas'), { bold: true, italic: true }) === fontCss(textFont('bebas')), 'a font without them')

// Saved ids are untrusted.
for (const bad of ['canva-sans', 'constructor', '__proto__', '', undefined, null, 7, {}]) assert(textFont(bad).id === 'sans', `unknown id ${String(bad)}`)

assert(new Set(TEXT_FONTS.map((f) => f.id)).size === TEXT_FONTS.length, 'ids are unique')
const offered = TEXT_FONTS.filter((f) => !f.hidden).length
assert(offered >= 12 && offered <= 26, `${offered} fonts offered`)

// Sharp for short words, bounded for long text, never below the old size.
assert(fontBitmapScale(300, 115) * 300 >= 3000, 'short text is sharp')
assert(fontBitmapScale(900, 700) ** 2 * 900 * 700 <= 6e6 + 1, 'long text is bounded')
assert(fontBitmapScale(9000, 600) === 1, 'never below layout size')

// Switching between handwriting and a font keeps the letters' size on the page, however often.
const ink = { naturalWidth: 1251, letter: 100, data: { renderMode: 'wet-ink', font: 'hand' } }
const font = { naturalWidth: 532, letter: FONT_LETTER, data: { renderMode: 'font', font: 'montserrat' } }
type Box = { widthPct: number; naturalWidth: number; textData: { renderMode: string; font: string; keptLetters?: KeptLetters } }
const to = (box: Box, next: typeof ink, now: typeof ink): Box => {
  const { widthPct, keptLetters } = fitLetters(keepLetters(box, next.data, now.letter)!, next.naturalWidth, next.letter)
  return { widthPct, naturalWidth: next.naturalWidth, textData: { ...next.data, keptLetters } }
}
const letterPct = (box: Box, of: typeof ink) => (box.widthPct * of.letter) / box.naturalWidth
const near = (a: number, b: number) => Math.abs(a - b) < 1e-9

for (const widthPct of [20, 74.5 /* too wide for the page as a font */]) {
  const start: Box = { widthPct, naturalWidth: ink.naturalWidth, textData: { ...ink.data } }
  let box = start
  for (let i = 0; i < 5; i++) {
    box = to(box, font, ink)
    assert(box.widthPct <= 100, 'never wider than the page')
    assert(box.widthPct === 100 || near(letterPct(box, font), letterPct(start, ink)), 'the font letters match')
    box = to(box, ink, font)
    assert(near(box.widthPct, widthPct), `no drift from ${widthPct}, got ${box.widthPct}`)
  }
}
// A corner resize of the new face stands through the switch back, also after the size was held at the page width.
for (const widthPct of [20, 74.5]) {
  const inFont = to({ widthPct, naturalWidth: ink.naturalWidth, textData: { ...ink.data } }, font, ink)
  const resized = { ...inFont, widthPct: inFont.widthPct / 2 }
  assert(near(letterPct(to(resized, ink, font), ink), letterPct(resized, font)), 'a resize is kept')
}

// Typing a short word letter by letter over a small box keeps the letter size.
{
  let box = { widthPct: 15, naturalWidth: 300 }
  for (const width of [18, 60, 180]) box = { widthPct: sameLetterWidth(box, width, 86), naturalWidth: width }
  assert(near(box.widthPct, 9), `a short word keeps its size, got ${box.widthPct}`)
  assert(sameLetterWidth(box, 9000, 86) === 86, 'long text still fits the page')
}

console.log('textFonts: ok')
