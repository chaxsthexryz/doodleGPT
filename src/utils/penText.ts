/** Turns typed or pasted text into the plain characters the pen model was trained on, and says what it can't write. */

const SWAPS: Record<string, string> = {
  '‘': "'", '’': "'", '‚': "'", '‛': "'", '′': "'", '´': "'", '`': "'",
  '“': '"', '”': '"', '„': '"', '‟': '"', '″': '"', '«': '"', '»': '"',
  '‐': '-', '‑': '-', '‒': '-', '–': '-', '—': '-', '―': '-', '−': '-',
  '…': '...', '•': '-', '·': '-', '×': 'x', '÷': '/', '⁄': '/',
  'ß': 'ss', 'æ': 'ae', 'Æ': 'Ae', 'œ': 'oe', 'Œ': 'Oe', 'ø': 'o', 'Ø': 'O', 'ł': 'l', 'Ł': 'L',
  'đ': 'd', 'Đ': 'D', 'ð': 'd', 'Ð': 'D', 'þ': 'th', 'Þ': 'Th', 'ı': 'i', '¡': '', '¿': '',
}

export interface PenText {
  /** Safe to hand to the pen: printable ASCII and line breaks only. Line count never changes. */
  text: string
  /** Characters that were left out (each once, in order), for "can't write 猫 yet" notices. */
  unsupported: string[]
}

export function toPenText(raw: string): PenText {
  const unsupported = new Set<string>()
  let text = ''
  for (const ch of raw.replace(/\r\n?|[\u2028\u2029]/g, '\n').normalize('NFC')) {
    if (ch === '\n' || (ch >= ' ' && ch <= '~' && ch !== '`')) text += ch
    else if (ch in SWAPS) text += SWAPS[ch]
    else if (/\s/.test(ch)) text += ' '
    else {
      // é -> e, ﬁ -> fi, ½ -> 1/2. Joiners, stray accents and emoji variation marks vanish without a notice.
      const plain = [...ch.normalize('NFKD')].map((c) => SWAPS[c] ?? c).join('').replace(/\p{M}/gu, '')
      if (/^[ -~]*$/.test(plain)) text += plain
      else if (!/^[\p{M}\p{Cf}\p{Cc}]+$/u.test(ch)) unsupported.add(ch)
    }
  }
  return { text, unsupported: [...unsupported] }
}
