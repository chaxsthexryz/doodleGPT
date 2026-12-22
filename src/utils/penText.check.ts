// Self-check for text cleanup. Run (no extra deps):
//   npx esbuild src/utils/penText.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/pentext-check.mjs && node node_modules/.cache/pentext-check.mjs
import { toPenText } from './penText'

function eq(raw: string, text: string, unsupported = ''): void {
  const r = toPenText(raw)
  if (r.text !== text || r.unsupported.join('') !== unsupported)
    throw new Error(`penText.check failed: ${JSON.stringify(raw)} -> ${JSON.stringify(r)}`)
}

eq('Don’t stop… “love” – José Muñoz', `Don't stop... "love" - Jose Munoz`)
eq('plain ~ASCII~ 1,234.56 & co!', 'plain ~ASCII~ 1,234.56 & co!')
eq('a\r\nb\u2028c\td', 'a\nb\nc d')
eq('Zoë 李小龙 李', 'Zoe  ', '李小龙')
eq('hi ❤️🎂', 'hi ', '❤🎂')
eq('ﬁne ½ straße Łódź', 'fine 1/2 strasse Lodz')
eq('e\u0301 zero\u200bwidth', 'e zerowidth')
console.log('penText.check ok')
