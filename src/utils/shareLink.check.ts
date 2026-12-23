// Self-check for untrusted #letter= links. Run (no extra deps, Node 18+):
//   npx esbuild src/utils/shareLink.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/share-check.mjs && node node_modules/.cache/share-check.mjs
import { createDoodleBlock } from '../data/templates'
import {
  MAX_HASH_BODY,
  decodeLetterFromHash,
  encodeLetterToHash,
  hydrateSharedBlocks,
  serializeLetterPayload,
} from './shareLink'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`shareLink.check failed: ${msg}`)
}

// ASCII-only test JSON, so btoa is enough.
const rawHash = (json: string) => '#letter=u.' + btoa(json).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')

const ok = '{"k":"h","x":10,"y":20,"w":300,"tx":"Dear you"}'
const malformed = [
  '{"k":"h","x":10,"y":20,"w":300}', // missing tx
  '{"k":"d","x":1,"y":1,"w":50,"h":50}', // missing p
  '{"k":"c","x":1,"y":1,"w":50,"h":50}', // missing id
  '{"k":"h","x":1e999,"y":20,"w":300,"tx":"hi"}', // non-finite x (parses to Infinity)
  '{"k":"h","x":"5","y":20,"w":300,"tx":"hi"}', // string where a number belongs
  '{"k":"d","x":1,"y":1,"w":50,"h":50,"p":{"a":1}}', // object where a string belongs
  '{"k":"f","s":[[1,2,"x"]]}', // freehand stroke with a non-number
  '{"k":"toString","x":1,"y":1,"w":1,"tx":"x"}', // unknown kind
  'null',
  '7',
]

const run = async () => {
  const p = await decodeLetterFromHash(rawHash(`{"v":1,"t":"clean-white","wx":false,"st":false,"b":[${[ok, ...malformed].join(',')}]}`))
  assert(p, 'malformed items do not reject the whole payload')
  const blocks = hydrateSharedBlocks(p!)
  assert(blocks.length === 1, `only the valid item survives (got ${blocks.length})`)
  assert(blocks[0].kind === 'handwriting' && blocks[0].text === 'Dear you', 'valid item hydrates')

  const role = await decodeLetterFromHash(rawHash('{"v":1,"t":"clean-white","b":[{"k":"h","r":"toString","x":1,"y":1,"w":100,"tx":"a"}]}'))
  const rb = hydrateSharedBlocks(role!)[0]
  assert(rb.kind === 'handwriting' && rb.role === 'paragraph', 'unknown role falls back to paragraph')

  assert((await decodeLetterFromHash(rawHash('{"v":2,"b":[]}'))) === null, 'wrong version rejected')
  assert((await decodeLetterFromHash('#letter=u.' + 'A'.repeat(MAX_HASH_BODY + 1))) === null, 'oversized hash rejected')
  assert((await decodeLetterFromHash('#letter=z.!!!')) === null, 'garbage body rejected')

  // Round trip through the real encoder.
  const hash = await encodeLetterToHash(serializeLetterPayload('clean-white', true, false, blocks))
  assert(hash.startsWith('#letter=z.'), 'encoder compresses')
  const back = await decodeLetterFromHash(hash)
  assert(back && hydrateSharedBlocks(back).length === 1, 'round trip keeps the block')

  // Paged letters: page breaks and the paged flag survive; old links (no pg) still decode.
  const paged = blocks.map((b) => (b.kind === 'handwriting' ? { ...b, pageBreakBefore: true } : b))
  const pagedBack = await decodeLetterFromHash(await encodeLetterToHash(serializeLetterPayload('clean-white', false, false, paged)))
  const pb = pagedBack && hydrateSharedBlocks(pagedBack)[0]
  assert(pagedBack?.pg === 1 && pb?.kind === 'handwriting' && pb.pageBreakBefore === true, 'page break round trips')
  assert(p!.pg === undefined, 'old links carry no paged flag')

  // Tilt, moved letter, blank lines and the exact doodle survive; bad values are refused or ignored.
  const doodle = {
    ...createDoodleBlock(50, 60, 'a cup', '#22358C'), rotation: 12, strokeHint: 12, status: 'done' as const,
    points: Float32Array.from([-0.25, 0.5, 1, 0.125, 0.25, 0]),
  }
  const moved = blocks.map((b) => (b.kind === 'handwriting' ? { ...b, floating: true, rotation: -7, blankLinesBefore: 3 } : b))
  const full = await decodeLetterFromHash(await encodeLetterToHash(serializeLetterPayload('clean-white', false, false, [...moved, doodle], { x: 40, y: -12 }, 3)))
  assert(full?.ox === 40 && full.oy === -12 && full.mp === 3, 'letter position and page count round trip')
  const [note, cup] = hydrateSharedBlocks(full!)
  assert(note.kind === 'handwriting' && note.rotation === -7 && note.blankLinesBefore === 3, 'note tilt and blank lines round trip')
  assert(cup.kind === 'drawing' && cup.rotation === 12 && cup.status === 'done' && cup.points?.join() === doodle.points.join(), 'the same doodle arrives')
  const bad = hydrateSharedBlocks({ v: 1, t: 'clean-white', wx: false, st: false, b: [{ k: 'd', x: 1, y: 1, w: 50, h: 50, p: 'a', pp: [1, 2, 'x'] }] } as never)[0]
  assert(bad.kind === 'drawing' && bad.points === null && bad.status === 'idle', 'bad strokes fall back to drawing it again')

  // Made-up links: numbers that would freeze the tab, and colors that would call another server.
  const h = { k: 'h', x: 1, y: 1, w: 50, tx: 'a' }
  const hydrate = (b: unknown[]) => hydrateSharedBlocks({ v: 1, t: 'clean-white', wx: false, st: false, b } as never)
  for (const evil of [{ sc: 1e300 }, { sc: 100_000 }, { sc: 1 }, { sc: -5 }, { y: 1e300 }, { y: NaN }, { w: -1e9 }]) {
    assert(hydrate([{ ...h, ...evil }]).length === 0, `refused ${Object.entries(evil)}`)
  }
  assert(hydrate([{ k: 'f', s: [[1, 1e300]] }]).length === 0, 'huge pen stroke refused')
  assert(hydrate([{ ...h, sc: 20 }, { ...h, sc: 100 }, h]).length === 3, 'real sizes kept')
  const evilInk = 'url(https://example.com/x.png)'
  const inked = hydrate([{ ...h, c: evilInk }, { k: 'c', x: 1, y: 1, w: 9, h: 9, id: 'a', c: evilInk }, { k: 'd', x: 1, y: 1, w: 9, h: 9, p: 'a', c: evilInk }, { k: 'f', s: [[1, 1]], c: evilInk }])
  assert(inked.length === 4 && inked.every((b) => 'inkColor' in b && b.inkColor === '#1B2B65'), 'only plain colors pass')

  // Decompression bomb: tiny hash, >5 MB of JSON once inflated.
  const bomb = await encodeLetterToHash({ v: 1, t: 'clean-white', wx: false, st: false, b: [], to: 'a'.repeat(6_000_000) })
  assert(bomb.length < MAX_HASH_BODY, `bomb hash is small (${bomb.length})`)
  assert((await decodeLetterFromHash(bomb)) === null, 'inflated output over 5 MB rejected')

  console.log('shareLink.check: all assertions passed')
}

// A failed assertion rejects; Node exits non-zero on the unhandled rejection.
void run()
