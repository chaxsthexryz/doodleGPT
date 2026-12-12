import { curatedStrokesToPoints, type CuratedDoodle } from '../data/curatedDoodles'
import { nextBlockId } from '../data/templates'
import type { DrawingBlock, HandwritingBlock, HandwritingRole, LetterBlock, PaperTemplateId } from '../types/letter'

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
    }

export interface SharedLetterPayload {
  v: 1
  t: PaperTemplateId
  wx: boolean
  st: boolean
  b: CompactBlock[]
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

async function inflateBytes(input: Uint8Array): Promise<Uint8Array> {
  const copy = new Uint8Array(input.byteLength)
  copy.set(input)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

export function serializeLetterPayload(
  templateId: PaperTemplateId,
  showWaxSeal: boolean,
  showStamp: boolean,
  blocks: LetterBlock[]
): SharedLetterPayload {
  const compactBlocks: CompactBlock[] = blocks.map((b) => {
    if (b.kind === 'handwriting') {
      return {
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
      }
    }
    if (b.isCurated && b.curatedId) {
      return {
        k: 'c',
        x: Math.round(b.x),
        y: Math.round(b.y),
        w: Math.round(b.width),
        h: Math.round(b.height),
        id: b.curatedId,
        c: b.inkColor,
        sw: b.strokeWidth,
        nb: b.nibStyle ?? 'fountain',
      }
    }
    return {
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
      sd: b.seed,
    }
  })
  return { v: 1, t: templateId, wx: showWaxSeal, st: showStamp, b: compactBlocks }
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
    let jsonBytes: Uint8Array
    if (body.startsWith('z.') && typeof DecompressionStream !== 'undefined') {
      jsonBytes = await inflateBytes(base64UrlToBytes(body.slice(2)))
    } else if (body.startsWith('u.')) {
      jsonBytes = base64UrlToBytes(body.slice(2))
    } else {
      return null
    }
    const parsed = JSON.parse(new TextDecoder().decode(jsonBytes)) as SharedLetterPayload
    if (!parsed || parsed.v !== 1 || !Array.isArray(parsed.b)) return null
    return parsed
  } catch {
    return null
  }
}

export function hydrateSharedBlocks(
  payload: SharedLetterPayload,
  curatedDoodles: CuratedDoodle[]
): LetterBlock[] {
  return payload.b
    .map((item): LetterBlock | null => {
      if (item.k === 'h') {
        const block: HandwritingBlock = {
          id: nextBlockId('write'),
          kind: 'handwriting',
          role: item.r || 'paragraph',
          x: item.x,
          y: item.y,
          width: item.w,
          text: item.tx,
          writer: item.wr || 'sam',
          temperature: item.tm ?? 0.15,
          scale: item.sc || 62,
          inkColor: item.c || '#1B2B65',
          strokeWidth: item.sw ?? 1.55,
          nibStyle: item.nb ?? 'fountain',
          seed: item.sd ?? 1,
          items: [],
          status: 'idle',
        }
        return block
      }
      if (item.k === 'c') {
        const doodle = curatedDoodles.find((d) => d.id === item.id)
        if (!doodle) return null
        const block: DrawingBlock = {
          id: nextBlockId('doodle'),
          kind: 'drawing',
          x: item.x,
          y: item.y,
          width: item.w,
          height: item.h,
          prompt: doodle.label.toLowerCase(),
          source: 'icons',
          isCurated: true,
          curatedId: doodle.id,
          guidance: 2.5,
          inkDensity: 0,
          inkColor: item.c || '#1B2B65',
          strokeWidth: item.sw ?? 1.9,
          nibStyle: item.nb ?? 'fountain',
          seed: 0,
          points: curatedStrokesToPoints(doodle.strokes),
          candidates: [],
          selectedCandidateIndex: 0,
          status: 'done',
        }
        return block
      }
      if (item.k === 'd') {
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
          inkColor: item.c || '#1B2B65',
          strokeWidth: item.sw ?? 2.0,
          nibStyle: item.nb ?? 'fountain',
          seed: item.sd ?? 1,
          points: null,
          candidates: [],
          selectedCandidateIndex: 0,
          status: 'idle',
        }
        return block
      }
      return null
    })
    .filter((b): b is LetterBlock => b !== null)
}
