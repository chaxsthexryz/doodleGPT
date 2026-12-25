import { lostEnding } from './canvasRecorder'
import { joinMp4, writeMp4 } from './mp4Length'

const ok = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg)
}
const bytes = (...parts: (string | number | number[])[]): number[] =>
  parts.flatMap((p) => (Array.isArray(p) ? p : typeof p === 'string' ? [...p].map((c) => c.charCodeAt(0)) : [p >>> 24, (p >>> 16) & 255, (p >>> 8) & 255, p & 255]))
const box = (type: string, ...parts: (string | number | number[])[]) => {
  const body = bytes(...parts)
  return bytes(body.length + 8, type, body)
}
const find = (file: Uint8Array, type: string) => {
  const at = Array.from(file.keys()).find((i) => type === String.fromCharCode(...file.subarray(i, i + 4)))
  ok(at, `${type} is there`)
  return at! + 4
}

// Two pieces of 2 and 1 pictures, with a gap of 50 before the second one.
const head = [
  ...box('ftyp', 'isom'),
  ...box(
    'moov',
    box('mvhd', 0, 0, 0, 1000, 0),
    box(
      'trak',
      box('tkhd', 0, 0, 0, 1, 0, 0),
      box('mdia', box('mdhd', 0, 0, 0, 500, 0), box('minf', box('stbl', box('stsd', 0, 0), box('stts', 0, 0))))
    ),
    box('mvex', box('trex', 0, 1, 1, 0, 0, 0))
  ),
]
const piece = (start: number, runs: number[][], data: string) => {
  const make = (offset: number) =>
    box(
      'moof',
      box('traf', box('tfhd', 0x020020, 1, 0x01010000), box('tfdt', 0, start), box('trun', 0x305, runs.length, offset, start ? 0x01010000 : 0x02000000, ...runs.flat()))
    )
  return [...make(make(0).length + 8), ...box('mdat', data)]
}
const file = new Uint8Array([...head, ...piece(0, [[100, 2], [100, 3]], 'AABBB'), ...piece(250, [[250, 4]], 'CCCC')])
const joined = new Uint8Array(joinMp4(file).flatMap((p) => [...p]))
const at = (n: number) => new DataView(joined.buffer).getUint32(n)

ok(at(find(joined, 'mdhd') + 16) === 500, 'the track is as long as its pictures and the gap')
ok(at(find(joined, 'mvhd') + 16) === 1000, 'the clip length is in its own time scale')
ok(at(find(joined, 'tkhd') + 20) === 1000, 'and so is the track header')
ok(at(find(joined, 'stss') + 4) === 1 && at(find(joined, 'stss') + 8) === 1, 'only the first picture is a key picture')
const chunks = find(joined, 'stco') + 8
ok(String.fromCharCode(...joined.subarray(at(chunks), at(chunks) + 5)) === 'AABBB', 'the first piece is where the table says')
ok(String.fromCharCode(...joined.subarray(at(chunks + 4), at(chunks + 4) + 4)) === 'CCCC', 'and the second')
ok(!String.fromCharCode(...joined).includes('mvex'), 'nothing says it is in pieces any more')
let failed = false
try {
  joinMp4(file.subarray(0, file.length - 2))
} catch {
  failed = true
}
ok(failed, 'a cut file is refused, so the original is kept')

// Four encoded pictures; the encoder left out number 2.
const picture = (at: number, data: string) => ({ at, data: new Uint8Array(bytes(data)), key: at === 0 })
const made = new Uint8Array(writeMp4([picture(0, 'AA'), picture(1, 'B'), picture(3, 'END')], new Uint8Array(4), 1920, 1080, 30).flatMap((p) => [...p]))
const of = (n: number) => new DataView(made.buffer).getUint32(n)
ok(of(find(made, 'mdhd') + 16) === 4 && of(find(made, 'mvhd') + 16) === 4, 'the clip lasts until the end of its last picture')
const lasts = find(made, 'stts') + 8
ok([0, 1, 2].map((i) => of(lasts + i * 8 + 4)).join() === '1,2,1', 'the picture before a missing one stays longer')
ok(String.fromCharCode(...made.subarray(of(find(made, 'stco') + 8))) === 'AABEND', 'every picture is in the file, the last one too')
ok(lostEnding(6.63, 11.5) && lostEnding(7.2, 8.02), 'a cut recording is noticed')
ok(!lostEnding(8, 8.03) && !lostEnding(NaN, 8), 'a complete one is saved')
console.log('mp4Length.check: all assertions passed')
