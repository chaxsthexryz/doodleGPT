import { fontBitmapScale, fontCss, textFont, TEXT_FONTS } from './textFonts'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`textFonts.check failed: ${msg}`)
}

// Drafts saved before the font list open as they did.
assert(fontCss(textFont('serif')) === '500 66px Georgia, "Times New Roman", serif', 'old serif')
assert(fontCss(textFont('sans')) === '600 60px Inter, system-ui, sans-serif', 'old clean')
assert(fontCss(textFont('hand')) === '700 84px Caveat, cursive', 'old stand-in')

// Saved ids are untrusted.
for (const bad of ['canva-sans', 'constructor', '__proto__', '', undefined, null, 7, {}]) assert(textFont(bad).id === 'sans', `unknown id ${String(bad)}`)

assert(new Set(TEXT_FONTS.map((f) => f.id)).size === TEXT_FONTS.length, 'ids are unique')
const offered = TEXT_FONTS.filter((f) => !f.hidden).length
assert(offered >= 12 && offered <= 15, `${offered} fonts offered`)

// Sharp for short words, bounded for long text, never below the old size.
assert(fontBitmapScale(300, 115) * 300 >= 3000, 'short text is sharp')
assert(fontBitmapScale(900, 700) ** 2 * 900 * 700 <= 6e6 + 1, 'long text is bounded')
assert(fontBitmapScale(9000, 600) === 1, 'never below layout size')

console.log('textFonts: ok')
