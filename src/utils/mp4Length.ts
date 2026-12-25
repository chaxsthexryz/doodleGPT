const pack = (type: string, ...parts: Uint8Array[]) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 8))
  new DataView(out.buffer).setUint32(0, out.length)
  for (let i = 0; i < 4; i++) out[4 + i] = type.charCodeAt(i)
  let at = 8
  for (const p of parts) {
    out.set(p, at)
    at += p.length
  }
  return out
}
const ints = (...values: number[]) => {
  const out = new Uint8Array(values.length * 4)
  const v = new DataView(out.buffer)
  values.forEach((n, i) => v.setUint32(i * 4, n))
  return out
}

/**
 * Browsers record MP4 in pieces and never write down how long the clip is, so Windows shows a made-up length.
 * This puts the pieces together as an ordinary MP4. The pictures are copied as they are.
 */
export function joinMp4(file: Uint8Array): Uint8Array<ArrayBuffer>[] {
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  const u32 = (at: number) => view.getUint32(at)
  const u64 = (at: number) => u32(at) * 2 ** 32 + u32(at + 4)

  type Box = { type: string; at: number; body: number; end: number }
  const boxes = (from: number, to: number): Box[] => {
    const found: Box[] = []
    for (let at = from; at + 8 <= to; ) {
      const long = u32(at) === 1
      const size = long ? u64(at + 8) : u32(at) || to - at
      if (size < 8 || at + size > to) throw new Error('Cut MP4')
      found.push({ type: String.fromCharCode(...file.subarray(at + 4, at + 8)), at, body: at + (long ? 16 : 8), end: at + size })
      at += size
    }
    return found
  }
  const inside = (box: Box) => boxes(box.body, box.end)
  const need = (list: Box[], type: string) => {
    const hits = list.filter((b) => b.type === type)
    if (hits.length !== 1) throw new Error(`Expected one ${type}`)
    return hits[0]
  }
  const bytes = (box: Box) => file.slice(box.at, box.end)

  const top = boxes(0, file.length)
  const moov = inside(need(top, 'moov'))
  const trex = need(inside(need(moov, 'mvex')), 'trex').body
  const trak = inside(need(moov, 'trak'))
  const mdia = inside(need(trak, 'mdia'))
  const minf = inside(need(mdia, 'minf'))
  const stbl = inside(need(minf, 'stbl'))

  const durations: number[] = []
  const sizes: number[] = []
  const shifts: number[] = []
  const keys: number[] = []
  const pieces: { count: number; data: Uint8Array<ArrayBuffer> }[] = []
  let clock = 0
  for (const moof of top.filter((b) => b.type === 'moof')) {
    const traf = inside(need(inside(moof), 'traf'))
    const tfhd = need(traf, 'tfhd').body
    const has = u32(tfhd)
    let at = tfhd + 8
    let base = moof.at
    if (has & 0x1) {
      base = u64(at)
      at += 8
    }
    if (has & 0x2) at += 4
    const duration = has & 0x8 ? u32((at += 4) - 4) : u32(trex + 12)
    const size = has & 0x10 ? u32((at += 4) - 4) : u32(trex + 16)
    const flags = has & 0x20 ? u32(at) : u32(trex + 20)
    const tfdt = traf.find((b) => b.type === 'tfdt')
    if (tfdt) {
      const start = file[tfdt.body] ? u64(tfdt.body + 4) : u32(tfdt.body + 4)
      // A gap before this piece belongs to the last picture of the piece before.
      if (durations.length && start > clock) durations[durations.length - 1] += start - clock
      clock = Math.max(clock, start)
    }
    let data = base
    for (const { body } of traf.filter((b) => b.type === 'trun')) {
      const run = u32(body)
      const count = u32(body + 4)
      let p = body + 8
      if (run & 0x1) data = base + view.getInt32((p += 4) - 4)
      const first = run & 0x4 ? u32((p += 4) - 4) : null
      const from = data
      for (let i = 0; i < count; i++) {
        const d = run & 0x100 ? u32((p += 4) - 4) : duration
        const s = run & 0x200 ? u32((p += 4) - 4) : size
        const f = run & 0x400 ? u32((p += 4) - 4) : flags
        shifts.push(run & 0x800 ? view.getInt32((p += 4) - 4) : 0)
        durations.push(d)
        sizes.push(s)
        if (!((i === 0 && first !== null ? first : f) & 0x10000)) keys.push(sizes.length)
        clock += d
        data += s
      }
      if (data > file.length) throw new Error('Cut MP4')
      pieces.push({ count, data: file.slice(from, data) })
    }
  }
  if (!sizes.length) throw new Error('No pictures')

  const length = durations.reduce((a, b) => a + b, 0)
  const withLength = (box: Box, offset: { short: number; long: number }, value: number) => {
    const out = bytes(box)
    const v = new DataView(out.buffer)
    if (out[8]) {
      v.setUint32(offset.long, Math.floor(value / 2 ** 32))
      v.setUint32(offset.long + 4, value >>> 0)
    } else v.setUint32(offset.short, value)
    return out
  }
  const mvhd = need(moov, 'mvhd')
  const mdhd = need(mdia, 'mdhd')
  const scaleOf = (box: Box) => u32(box.body + (file[box.body] ? 20 : 12))
  const shown = Math.round((length * scaleOf(mvhd)) / scaleOf(mdhd))

  const ftyp = bytes(need(top, 'ftyp'))
  const shifted = shifts.some(Boolean)
  const build = (dataAt: number) => {
    let at = dataAt
    const chunks = pieces.map(({ data }) => (at += data.length) - data.length)
    const table = pack(
      'stbl',
      bytes(need(stbl, 'stsd')),
      pack('stts', ints(0, durations.length, ...durations.flatMap((d) => [1, d]))),
      ...(shifted ? [pack('ctts', ints(0x01000000, shifts.length, ...shifts.flatMap((s) => [1, s])))] : []),
      pack('stss', ints(0, keys.length, ...keys)),
      pack('stsc', ints(0, pieces.length, ...pieces.flatMap(({ count }, i) => [i + 1, count, 1]))),
      pack('stsz', ints(0, 0, sizes.length, ...sizes)),
      pack('stco', ints(0, chunks.length, ...chunks))
    )
    // The recorder's edit list, if any, was written before it knew the length.
    const media = pack(
      'mdia',
      ...mdia.map((b) =>
        b === mdhd
          ? withLength(b, { short: 24, long: 32 }, length)
          : b.type === 'minf'
            ? pack('minf', ...minf.map((m) => (m.type === 'stbl' ? table : bytes(m))))
            : bytes(b)
      )
    )
    const track = trak
      .filter((b) => b.type !== 'edts')
      .map((b) => (b.type === 'tkhd' ? withLength(b, { short: 28, long: 36 }, shown) : b.type === 'mdia' ? media : bytes(b)))
    return pack(
      'moov',
      ...moov
        .filter((b) => b.type !== 'mvex')
        .map((b) => (b === mvhd ? withLength(b, { short: 24, long: 32 }, shown) : b.type === 'trak' ? pack('trak', ...track) : bytes(b)))
    )
  }
  const headLength = ftyp.length + build(0).length + 8
  const dataLength = pieces.reduce((n, { data }) => n + data.length, 0)
  const mdat = pack('mdat')
  new DataView(mdat.buffer).setUint32(0, dataLength + 8)
  return [ftyp, build(headLength), mdat, ...pieces.map(({ data }) => data)]
}

/** One encoded picture. `at` is its place in the clip, counted in pictures. */
export interface Mp4Picture {
  data: Uint8Array<ArrayBuffer>
  at: number
  key: boolean
}

const shorts = (...values: number[]) => new Uint8Array(values.flatMap((n) => [(n >> 8) & 255, n & 255]))
const text = (letters: string) => Uint8Array.from(letters, (c) => c.charCodeAt(0))
const MATRIX = [0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000]

/** An ordinary MP4 from H.264 pictures in the order they are shown. `avcC` is the encoder's own description of them. */
export function writeMp4(pictures: Mp4Picture[], avcC: Uint8Array, width: number, height: number, perSecond: number): Uint8Array<ArrayBuffer>[] {
  if (!pictures.length) throw new Error('No pictures')
  const length = pictures[pictures.length - 1].at + 1
  // A picture the encoder left out is covered by the one before it, so the clip keeps its length.
  const lasts = pictures.map(({ at }, i) => (i + 1 < pictures.length ? pictures[i + 1].at : length) - at)
  const keys = pictures.flatMap(({ key }, i) => (key ? [i + 1] : []))
  const avc1 = pack(
    'avc1',
    ints(0, 1, 0, 0, 0, 0),
    shorts(width, height),
    ints(0x480000, 0x480000, 0),
    shorts(1),
    new Uint8Array(32),
    shorts(24, 0xffff),
    pack('avcC', avcC)
  )
  const ftyp = pack('ftyp', text('isom'), ints(0x200), text('isomiso2avc1mp41'))
  const build = (dataAt: number) =>
    pack(
      'moov',
      pack('mvhd', ints(0, 0, 0, perSecond, length, 0x10000, 0x1000000, 0, 0, ...MATRIX, 0, 0, 0, 0, 0, 0, 2)),
      pack(
        'trak',
        pack('tkhd', ints(3, 0, 0, 1, 0, length, 0, 0, 0, 0, ...MATRIX, width * 0x10000, height * 0x10000)),
        pack(
          'mdia',
          pack('mdhd', ints(0, 0, 0, perSecond, length, 0x55c40000)),
          pack('hdlr', ints(0, 0), text('vide'), ints(0, 0, 0), new Uint8Array(1)),
          pack(
            'minf',
            pack('vmhd', ints(1, 0, 0)),
            pack('dinf', pack('dref', ints(0, 1), pack('url ', ints(1)))),
            pack(
              'stbl',
              pack('stsd', ints(0, 1), avc1),
              pack('stts', ints(0, lasts.length, ...lasts.flatMap((n) => [1, n]))),
              pack('stss', ints(0, keys.length, ...keys)),
              pack('stsc', ints(0, 1, 1, pictures.length, 1)),
              pack('stsz', ints(0, 0, pictures.length, ...pictures.map(({ data }) => data.length))),
              pack('stco', ints(0, 1, dataAt))
            )
          )
        )
      )
    )
  const mdat = pack('mdat')
  new DataView(mdat.buffer).setUint32(0, pictures.reduce((n, { data }) => n + data.length, 8))
  return [ftyp, build(ftyp.length + build(0).length + 8), mdat, ...pictures.map(({ data }) => data)]
}
