// Self-check for untrusted #letter= links. Run (no extra deps, Node 18+):
//   npx esbuild src/utils/shareLink.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/share-check.mjs && node node_modules/.cache/share-check.mjs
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

  // Decompression bomb: tiny hash, >5 MB of JSON once inflated.
  const bomb = await encodeLetterToHash({ v: 1, t: 'clean-white', wx: false, st: false, b: [], to: 'a'.repeat(6_000_000) })
  assert(bomb.length < MAX_HASH_BODY, `bomb hash is small (${bomb.length})`)
  assert((await decodeLetterFromHash(bomb)) === null, 'inflated output over 5 MB rejected')

  console.log('shareLink.check: all assertions passed')
}

// A failed assertion rejects; Node exits non-zero on the unhandled rejection.
void run()
