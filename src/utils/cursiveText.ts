/** Plain text to Unicode look-alike letters (𝒜, 𝓐, 𝔸…) for the copy-and-paste styles. */

export interface TextStyle {
  id: string
  label: string
  /** Where it reads well, shown next to the name. */
  tag: string
  /** Code points of A, a and (when the style has digits) 0. */
  from: [upper: number, lower: number, digit?: number]
  /** Letters Unicode keeps somewhere else, e.g. ℬ and ℎ. */
  holes?: Record<string, string>
  underline?: boolean
  spaced?: boolean
}

const SCRIPT_HOLES = { B: 'ℬ', E: 'ℰ', F: 'ℱ', H: 'ℋ', I: 'ℐ', L: 'ℒ', M: 'ℳ', R: 'ℛ', e: 'ℯ', g: 'ℊ', o: 'ℴ' }
const SMALL_CAPS = Object.fromEntries(
  [...'abcdefghijklmnopqrstuvwxyz'].map((ch, i) => [ch, [...'ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘꞯʀꜱᴛᴜᴠᴡxʏᴢ'][i]])
)

/** Cursive looks first: the strip under the editor shows the first three. */
export const TEXT_STYLES: TextStyle[] = [
  { id: 'script', label: 'Cursive', tag: 'Bios & captions', from: [0x1d49c, 0x1d4b6], holes: SCRIPT_HOLES },
  { id: 'bold-script', label: 'Bold cursive', tag: 'Names & headings', from: [0x1d4d0, 0x1d4ea] },
  { id: 'bold-italic', label: 'Bold italic', tag: 'Strong emphasis', from: [0x1d468, 0x1d482] },
  { id: 'italic', label: 'Italic', tag: 'Quotes', from: [0x1d434, 0x1d44e], holes: { h: 'ℎ' } },
  { id: 'spaced-script', label: 'Spaced cursive', tag: 'Short names', from: [0x1d4d0, 0x1d4ea], spaced: true },
  { id: 'underlined-script', label: 'Underlined cursive', tag: 'Titles', from: [0x1d4d0, 0x1d4ea], underline: true },
  { id: 'sans-italic', label: 'Clean italic', tag: 'Longer text', from: [0x1d608, 0x1d622] },
  { id: 'sans-bold-italic', label: 'Clean bold italic', tag: 'Hooks & titles', from: [0x1d63c, 0x1d656] },
  { id: 'bold', label: 'Bold serif', tag: 'Headings', from: [0x1d400, 0x1d41a, 0x1d7ce] },
  { id: 'sans-bold', label: 'Clean bold', tag: 'Headings', from: [0x1d5d4, 0x1d5ee, 0x1d7ec] },
  { id: 'fraktur', label: 'Gothic', tag: 'Old English look', from: [0x1d504, 0x1d51e], holes: { C: 'ℭ', H: 'ℌ', I: 'ℑ', R: 'ℜ', Z: 'ℨ' } },
  { id: 'bold-fraktur', label: 'Bold gothic', tag: 'Old English look', from: [0x1d56c, 0x1d586] },
  { id: 'double', label: 'Outline', tag: 'Usernames', from: [0x1d538, 0x1d552, 0x1d7d8], holes: { C: 'ℂ', H: 'ℍ', N: 'ℕ', P: 'ℙ', Q: 'ℚ', R: 'ℝ', Z: 'ℤ' } },
  { id: 'small-caps', label: 'Small caps', tag: 'Subtitles', from: [0x41, 0x61], holes: SMALL_CAPS },
  { id: 'mono', label: 'Typewriter', tag: 'Notes', from: [0x1d670, 0x1d68a, 0x1d7f6] },
  { id: 'wide', label: 'Wide', tag: 'Short words', from: [0xff21, 0xff41, 0xff10] },
]

/** Letters are swapped one by one. An accent stays on its letter as a separate mark, so é becomes ℯ + ´ and not a plain é. */
export function styleText(text: string, style: TextStyle): string {
  const swap = (ch: string) => {
    const kind = /[A-Z]/.test(ch) ? 0 : /[a-z]/.test(ch) ? 1 : 2
    const from = /[A-Za-z0-9]/.test(ch) ? style.from[kind] : undefined
    return from === undefined ? ch : (style.holes?.[ch] ?? String.fromCodePoint(from + ch.charCodeAt(0) - 'Aa0'.charCodeAt(kind)))
  }
  return text
    .normalize('NFD')
    .replace(/(\S)(\p{M}*)(?=(\S)?)/gu, (_, ch: string, accents: string, next?: string) =>
      swap(ch) + accents + (style.underline ? '\u0332' : '') + (style.spaced && next ? '\u2009' : '')
    )
    .normalize('NFC')
}
