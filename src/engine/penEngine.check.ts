import { cutPoint, flaw, partCuts } from './drawEngine'
import { glyphPoints } from './penGlyphs'

function ok(cond: unknown, msg: string) {
  if (!cond) throw new Error(msg)
}

function deepEq(a: unknown, b: unknown, msg: string) {
  if (JSON.stringify(a) !== JSON.stringify(b)) {
    throw new Error(`${msg}: expected ${JSON.stringify(b)}, got ${JSON.stringify(a)}`)
  }
}

function rng(seed: number) {
  let s = seed | 0
  return () => {
    s = (s + 0x6d2b79f5) | 0
    let t = Math.imul(s ^ (s >>> 15), 1 | s)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// 1. flaw(): clean ended word returns 0; early end, skipped letter, or stuck letter scores > 0.
ok(flaw('hello', [0, 1, 2, 3, 4, 5], true) === 0, 'clean word should score 0')
ok(flaw('hello', [0, 1, 2], true) > 0, 'cut word should have flaw > 0')
ok(flaw('hello', [0, 1, 2, 3, 4, 5], false) > 0, 'unended word should have flaw > 0')
ok(flaw('hello', [0, 2, 3, 4, 5], true) > 0, 'skipped letter should have flaw > 0')
ok(flaw('hello', [...Array(26).fill(1), 0, 2, 3, 4, 5], true) > 0, 'stuck letter should have flaw > 0')

// 2. partCuts(): short words stay uncut; hyphenated long words cut right after hyphen.
deepEq(partCuts('handwriting'), [0, 11], 'short word stays single part')
deepEq(partCuts('Montgomery-Fitzgerald'), [0, 7, 14, 21], '21-char word cuts into 3 parts')
deepEq(partCuts('Congratul-ations'), [0, 10, 16], 'hyphen within 2 chars shifts cut right after hyphen')
const longCuts = partCuts('Pneumonoultramicroscopicsilicovolcanoconiosis')
ok(longCuts[0] === 0 && longCuts[longCuts.length - 1] === 45 && longCuts.length >= 5, '45-char word splits cleanly')

// 3. cutPoint(): locates boundary between < c and >= c owners.
ok(cutPoint([0, 0, 1, 1, 2, 2, 2], 2) === 4, 'cutPoint before letter 2')
ok(cutPoint([0, 1, 1, 2], 1) === 1, 'cutPoint before letter 1')

// 4. glyphPoints(): seeded determinism + distinct random organic wobble across seeds.
const a1 = glyphPoints('&', 0.32, 0.15, rng(7))
const a2 = glyphPoints('&', 0.32, 0.15, rng(7))
const b1 = glyphPoints('&', 0.32, 0.15, rng(42))
deepEq(a1, a2, 'same seed must produce identical symbol points')
ok(JSON.stringify(a1) !== JSON.stringify(b1), 'different seeds must produce distinct random symbol wobble')
ok(a1.length >= 9 && a1.length % 3 === 0, 'valid point triplet array')

console.log('penEngine.check: all assertions passed')
