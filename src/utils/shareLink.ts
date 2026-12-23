import { nextBlockId } from '../data/templates'
import type {
  DrawingBlock,
  FreehandBlock,
  HandwritingBlock,
  HandwritingRole,
  LetterBlock,
  PaperTemplateId,
  PenType,
} from '../types/letter'

const PEN_TYPES: PenType[] = ['gel', 'fountain', 'crayon', 'pencil']
const asPenType = (v: unknown): PenType | undefined =>
  PEN_TYPES.includes(v as PenType) ? (v as PenType) : undefined
const ROLES: HandwritingRole[] = ['date', 'greeting', 'paragraph', 'signature']

/** Hash bodies longer than this are rejected before decoding; inflated JSON is capped at MAX_INFLATED. */
export const MAX_HASH_BODY = 200_000
const MAX_INFLATED = 5_000_000
const MAX_ITEMS = 5_000

// Untrusted input: required fields must be present, and any field present must have the right type.
const STR_FIELDS = ['tx', 'p', 'id', 'c', 'wr', 'r', 'sr', 'nb', 'pt']
const NUM_FIELDS = ['x', 'y', 'w', 'h', 'sc', 'sw', 'tm', 'g', 'in', 'sd', 'ro', 'bl', 'pc', 'sh']
const REQUIRED: Record<string, string[]> = {
  h: ['x', 'y', 'w', 'tx'],
  c: ['x', 'y', 'w', 'h', 'id'],
  d: ['x', 'y', 'w', 'h', 'p'],
  f: ['s'],
}
/** Far past any real page position; bigger numbers could freeze or blank the reader's tab. */
export const isSafeNumber = (v: unknown): v is number => typeof v === 'number' && Math.abs(v) <= 100_000
/** A color could otherwise be `url(...)`, which would make the reader's browser contact that server. */
const asInk = (v: unknown) => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : '#1B2B65')
function isValidItem(item: unknown): item is CompactBlock {
  if (!item || typeof item !== 'object') return false
  const o = item as Record<string, unknown>
  const req = typeof o.k === 'string' && Object.hasOwn(REQUIRED, o.k) ? REQUIRED[o.k] : null
  if (!req || !req.every((f) => o[f] != null)) return false
  return (
    STR_FIELDS.every((f) => o[f] == null || typeof o[f] === 'string') &&
    NUM_FIELDS.every((f) => o[f] == null || isSafeNumber(o[f])) &&
    // The size sliders stay within 20 to 100.
    (o.k !== 'h' || !o.sc || ((o.sc as number) >= 10 && (o.sc as number) <= 200))
  )
}

/** Doodle strokes as whole numbers (x and y × 1000, then pen down), so the link shows the very same doodle. */
const packPoints = (pts: Float32Array | null) => (pts?.length ? Array.from(pts, (v, i) => (i % 3 === 2 ? v : Math.round(v * 1000))) : undefined)
function unpackPoints(v: unknown): Float32Array | null {
  if (!Array.isArray(v) || !v.length || v.length % 3 || v.length > 60_000 || !v.every(isSafeNumber)) return null
  return Float32Array.from(v, (n, i) => (i % 3 === 2 ? n : n / 1000))
}

type CompactBlock =
  | {
      k: 'h'
      r: HandwritingRole
      x: number
      y: number
      w: number
      tx: string
      wr: string
      tm: number
      sc: number
      c: string
      sw: number
      nb: 'fountain' | 'monoline'
      sd: number
      pt?: PenType
      hd?: 1
      /** Free-placed draggable text note. */
      fl?: 1
      /** Paragraph starts a new page. */
      pb?: 1
      /** Page breaks before it when more than one, and blank lines before it. */
      pc?: number
      bl?: number
      /** Tilt in degrees. */
      ro?: number
    }
  | {
      k: 'c'
      x: number
      y: number
      w: number
      h: number
      id: string
      c: string
      sw: number
      nb: 'fountain' | 'monoline'
    }
  | {
      k: 'd'
      x: number
      y: number
      w: number
      h: number
      p: string
      sr: string
      g: number
      in: number
      c: string
      sw: number
      nb: 'fountain' | 'monoline'
      sd: number
      pt?: PenType
      hd?: 1
      ro?: number
      /** Stroke detail hint, and the drawn strokes when there are any. */
      sh?: number
      pp?: number[]
    }
  | {
      k: 'f'
      /** strokes: flat x,y pairs, rounded to 0.1px */
      s: number[][]
      c: string
      pt: PenType
      sw: number
      hd?: 1
    }

export interface SharedLetterPayload {
  v: 1
  t: PaperTemplateId
  wx: boolean
  st: boolean
  b: CompactBlock[]
  /** 1 = paged letter: handwriting items are paragraphs in reading order. Absent on older links (free-placed blocks). */
  pg?: 1
  /** How far the whole letter was moved, and the page count when blank pages were added. */
  ox?: number
  oy?: number
  mp?: number
  /** Optional envelope: recipient, sender, seal color id. Untrusted on decode. */
  to?: string
  fr?: string
  sl?: string
}

function bytesToBase64Url(bytes: Uint8Array): string {
  let bin = ''
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i])
  return btoa(bin).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function base64UrlToBytes(b64: string): Uint8Array {
  const padded = b64.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((b64.length + 3) % 4)
  const bin = atob(padded)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i)
  return out
}

async function deflateBytes(input: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(input.byteLength)
  copy.set(input)
  const stream = new Blob([copy]).stream().pipeThrough(new CompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

async function inflateBytes(input: Uint8Array): Promise<Uint8Array | null> {
  const copy = new Uint8Array(input.byteLength)
  copy.set(input)
  const reader = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw')).getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_INFLATED) {
      void reader.cancel()
      return null
    }
    chunks.push(value)
  }
  const out = new Uint8Array(total)
  let off = 0
  for (const c of chunks) {
    out.set(c, off)
    off += c.byteLength
  }
  return out
}

export function serializeLetterPayload(
  templateId: PaperTemplateId,
  showWaxSeal: boolean,
  showStamp: boolean,
  blocks: LetterBlock[],
  letterOffset = { x: 0, y: 0 },
  minPages = 1
): SharedLetterPayload {
  const compactBlocks: CompactBlock[] = blocks.flatMap((b): CompactBlock[] => {
    if (b.kind === 'image') return []
    if (b.kind === 'handwriting') {
      return [
        {
          k: 'h',
          r: b.role,
          x: Math.round(b.x),
          y: Math.round(b.y),
          w: Math.round(b.width),
          tx: b.text,
          wr: b.writer,
          tm: b.temperature,
          sc: Math.round(b.scale),
          c: b.inkColor,
          sw: b.strokeWidth,
          nb: b.nibStyle ?? 'fountain',
          sd: b.seed,
          pt: b.penType,
          hd: b.hidden ? 1 : undefined,
          fl: b.floating ? 1 : undefined,
          pb: b.pageBreakBefore ? 1 : undefined,
          pc: b.pageBreakCount && b.pageBreakCount > 1 ? b.pageBreakCount : undefined,
          bl: b.blankLinesBefore,
          ro: b.rotation || undefined,
        },
      ]
    }
    if (b.kind === 'freehand') {
      return [
        {
          k: 'f',
          s: b.strokes.map((st) => st.map((v) => Math.round(v * 10) / 10)),
          c: b.inkColor,
          pt: b.penType,
          sw: b.strokeWidth,
          hd: b.hidden ? 1 : undefined,
        },
      ]
    }
    return [
      {
        k: 'd',
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.width),
        h: Math.round(b.height),
        p: b.prompt,
        sr: b.source,
        g: b.guidance,
        in: b.inkDensity,
        c: b.inkColor,
        sw: b.strokeWidth,
        nb: b.nibStyle ?? 'fountain',
        sd: b.candidates[b.selectedCandidateIndex]?.seed ?? b.seed,
        pt: b.penType,
        hd: b.hidden ? 1 : undefined,
        ro: b.rotation || undefined,
        sh: b.strokeHint ?? undefined,
        pp: packPoints(b.points),
      },
    ]
  })
  return {
    v: 1,
    t: templateId,
    wx: showWaxSeal,
    st: showStamp,
    pg: 1,
    ox: letterOffset.x || undefined,
    oy: letterOffset.y || undefined,
    mp: minPages > 1 ? minPages : undefined,
    b: compactBlocks,
  }
}

export async function encodeLetterToHash(payload: SharedLetterPayload): Promise<string> {
  const raw = new TextEncoder().encode(JSON.stringify(payload))
  if (typeof CompressionStream !== 'undefined') {
    const zipped = await deflateBytes(raw)
    return `#letter=z.${bytesToBase64Url(zipped)}`
  }
  return `#letter=u.${bytesToBase64Url(raw)}`
}

export async function decodeLetterFromHash(hash: string): Promise<SharedLetterPayload | null> {
  if (!hash.startsWith('#letter=')) return null
  try {
    const body = hash.slice('#letter='.length)
    if (body.length > MAX_HASH_BODY) return null
    let jsonBytes: Uint8Array | null
    if (body.startsWith('z.') && typeof DecompressionStream !== 'undefined') {
      jsonBytes = await inflateBytes(base64UrlToBytes(body.slice(2)))
      if (!jsonBytes) return null
    } else if (body.startsWith('u.')) {
      jsonBytes = base64UrlToBytes(body.slice(2))
    } else {
      return null
    }
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as SharedLetterPayload
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.b) || parsed.b.length > MAX_ITEMS) return null
    return parsed
  } catch {
    return null
  }
}

export function hydrateSharedBlocks(payload: SharedLetterPayload): LetterBlock[] {
  return payload.b
    .filter(isValidItem)
    .map((item): LetterBlock | null => {
      if (item.k === 'h') {
        const block: HandwritingBlock = {
          id: nextBlockId('write'),
          kind: 'handwriting',
          role: ROLES.includes(item.r) ? item.r : 'paragraph',
          x: item.x,
          y: item.y,
          width: item.w,
          text: item.tx,
          writer: item.wr || 'sam',
          temperature: item.tm ?? 0.15,
          scale: item.sc || 62,
          inkColor: asInk(item.c),
          strokeWidth: item.sw ?? 1.55,
          nibStyle: item.nb ?? 'fountain',
          penType: asPenType(item.pt),
          hidden: item.hd === 1 || undefined,
          floating: item.fl === 1 || undefined,
          pageBreakBefore: item.pb === 1 || undefined,
          pageBreakCount: item.pc ? Math.max(1, Math.min(50, Math.floor(item.pc))) : undefined,
          blankLinesBefore: item.bl == null ? undefined : Math.max(0, Math.min(200, Math.floor(item.bl))),
          rotation: item.ro,
          seed: item.sd ?? 1,
          items: [],
          status: 'idle',
        }
        return block
      }
      if (item.k === 'c') {
        const label = item.id.replace(/^curated-/, '').replace(/-/g, ' ').trim() || 'a flower'
        const block: DrawingBlock = {
          id: nextBlockId('draw'),
          kind: 'drawing',
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
          prompt: `a ${label}`,
          source: '',
          guidance: 2.5,
          inkDensity: 0,
          strokeHint: 12,
          inkColor: asInk(item.c),
          strokeWidth: item.sw ?? 1.9,
          nibStyle: item.nb ?? 'fountain',
          seed: 1,
          points: null,
          candidates: [],
          selectedCandidateIndex: 0,
          status: 'idle',
        }
        return block
      }
      if (item.k === 'd') {
        const points = unpackPoints(item.pp)
        const block: DrawingBlock = {
          id: nextBlockId('draw'),
          kind: 'drawing',
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
          prompt: item.p,
          source: item.sr ?? 'icons',
          guidance: item.g ?? 2.5,
          inkDensity: item.in ?? 0,
          inkColor: asInk(item.c),
          strokeWidth: item.sw ?? 2.0,
          nibStyle: item.nb ?? 'fountain',
          penType: asPenType(item.pt),
          hidden: item.hd === 1 || undefined,
          rotation: item.ro,
          strokeHint: item.sh ?? null,
          seed: item.sd ?? 1,
          points,
          candidates: points ? [{ seed: item.sd ?? 1, points }] : [],
          selectedCandidateIndex: 0,
          status: points ? 'done' : 'idle',
        }
        return block
      }
      if (item.k === 'f') {
        // Untrusted input: keep only arrays of finite numbers with at least one x,y pair.
        const strokes = (Array.isArray(item.s) ? item.s : [])
          .filter((st): st is number[] => Array.isArray(st) && st.every(isSafeNumber))
          .map((st) => st.slice(0, st.length - (st.length % 2)))
          .filter((st) => st.length >= 2)
        if (!strokes.length) return null
        const block: FreehandBlock = {
          id: nextBlockId('pen'),
          kind: 'freehand',
          strokes,
          inkColor: asInk(item.c),
          penType: asPenType(item.pt) ?? 'gel',
          strokeWidth: item.sw ?? 2,
          hidden: item.hd === 1 || undefined,
        }
        return block
      }
      return null
    })
    .filter((b): b is LetterBlock => b !== null)
}
