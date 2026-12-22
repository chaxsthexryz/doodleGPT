// Self-check for the copy-and-paste styles. Run (no extra deps):
//   npx esbuild src/utils/cursiveText.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/cursivetext-check.mjs && node node_modules/.cache/cursivetext-check.mjs
import { TEXT_STYLES, styleText } from './cursiveText'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`cursiveText.check failed: ${msg}`)
}

const abc = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ abcdefghijklmnopqrstuvwxyz 0123456789'
for (const style of TEXT_STYLES) {
  const out = styleText(abc, style)
  const lower = [...styleText('abcdefghijklmnopqrstuvwxyz', { ...style, underline: false, spaced: false })]
  assert(new Set(lower).size === 26, `${style.id} has 26 different small letters`)
  assert(!/\p{Cn}/u.test(out), `${style.id} only uses assigned characters`)
  // NFKC turns every look-alike back into the letter it stands for (small caps are letters of their own).
  if (style.id !== 'small-caps') {
    const back = styleText(`${abc} José, 猫!`, { ...style, underline: false, spaced: false }).normalize('NFKC')
    assert(back === `${abc} José, 猫!`, `${style.id} reads back as the same text: ${back}`)
  }
}
const byId = (id: string) => TEXT_STYLES.find((s) => s.id === id)!
assert(styleText('José\nb', byId('script')) === '𝒥ℴ𝓈ℯ\u0301\n𝒷', 'the accent stays on its letter')
assert(styleText('é a', byId('underlined-script')) === '𝓮\u0301\u0332 𝓪\u0332'.normalize('NFC'), 'letters are underlined, spaces are not')
assert(styleText('ab c', byId('spaced-script')) === '𝓪\u2009𝓫 𝓬', 'thin space between letters only')
assert(styleText('한글 Å', byId('script')) === '한글 𝒜\u030a', 'other alphabets pass through whole')
console.log('cursiveText.check ok')
