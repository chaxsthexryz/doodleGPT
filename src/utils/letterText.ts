import type { HandwritingBlock, HandwritingRole, LetterBlock, PaperTemplate, PenType } from '../types/letter'
import { pageMargins, pageTop } from './paginate'
import { LINE_HEIGHT_UNITS } from './strokeLayout'

/** The text area caps the letter here; longer pastes are cut. */
export const MAX_LETTER_CHARS = 6000

/** A paragraph that is only this marker starts the next paragraph on a new page. */
export const PAGE_BREAK = '---'

export interface TextSpan {
  start: number
  end: number
  text: string
  blankLinesBefore: number
}

/** Splits typed text on blank lines while preserving exact blank-line counts and leading indentation. */
export function paragraphSpans(text: string): TextSpan[] {
  const out: TextSpan[] = []
  let pos = 0
  let pendingBlankLines = 0
  let activeStart = -1
  let activeEnd = -1
  let activeLines: string[] = []
  let activeBlankLines = 0

  const flush = () => {
    if (activeLines.length === 0) return
    out.push({
      start: activeStart,
      end: activeEnd,
      text: activeLines.join('\n'),
      blankLinesBefore: activeBlankLines,
    })
    activeLines = []
    activeStart = -1
    activeEnd = -1
    activeBlankLines = 0
  }

  while (pos <= text.length) {
    if (pos === text.length) {
      flush()
      break
    }
    const lf = text.indexOf('\n', pos)
    const rawEnd = lf === -1 ? text.length : lf
    const hasCr = rawEnd > pos && text[rawEnd - 1] === '\r'
    const lineEnd = hasCr ? rawEnd - 1 : rawEnd
    const line = text.slice(pos, lineEnd)

    if (line.trim() === '') {
      flush()
      pendingBlankLines += 1
    } else {
      if (activeLines.length === 0) {
        activeStart = pos
        activeBlankLines = pendingBlankLines
        pendingBlankLines = 0
      }
      activeEnd = lineEnd
      activeLines.push(line.trimEnd())
    }

    if (lf === -1) {
      flush()
      break
    }
    pos = lf + 1
  }

  return out
}

const wordsSignature = (s: string) =>
  s
    .split('\n')
    .map((l) => l.trim())
    .join('\n')

/** Role from position and shape (used only when spawning standalone floating notes). */
export function inferRoles(paragraphs: string[]): HandwritingRole[] {
  const MONTH = '(?:jan|feb|mar|apr|may|jun|jul|aug|sep|sept|oct|nov|dec)[a-z]*\\.?'
  const DATE_RES = [
    new RegExp(`^(?:[a-z]+day,?\\s+)?${MONTH}\\s+\\d{1,2}(?:st|nd|rd|th)?(?:,?\\s+\\d{4})?$`, 'i'),
    new RegExp(`^(?:[a-z]+day,?\\s+)?\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH}(?:,?\\s+\\d{4})?$`, 'i'),
    /^\d{1,2}[/.-]\d{1,2}[/.-]\d{2,4}$/,
    /^\d{4}-\d{2}-\d{2}$/,
  ]
  const looksLikeDate = (s: string) => DATE_RES.some((re) => re.test(s.trim()))
  const roles: HandwritingRole[] = paragraphs.map(() => 'paragraph')
  let i = 0
  if (paragraphs[0] && !paragraphs[0].includes('\n') && looksLikeDate(paragraphs[0])) roles[i++] = 'date'
  const g = paragraphs[i]
  if (g && !g.includes('\n') && g.length <= 48 && g.endsWith(',')) roles[i++] = 'greeting'
  const last = paragraphs.length - 1
  if (last >= i && last > 0) {
    const lines = paragraphs[last].split('\n')
    const short = lines.length <= 3 && lines.every((l) => l.trim().length <= 32)
    if (short && (lines.length >= 2 ? lines[0].trim().endsWith(',') : /^[-–—]/.test(lines[0].trim()))) roles[last] = 'signature'
  }
  return roles
}

/** Letter-wide handwriting style applied to new blocks. */
export interface LetterStyle {
  writer: string
  scale: number
  temperature: number
  inkColor: string
  penType: PenType
  strokeWidth: number
}

/** Stable per-text seed, so the same words come out the same way after a reload or share. */
export function textSeed(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  return (h >>> 0) % 10000
}

export interface SyncResult {
  blocks: LetterBlock[]
  /** Handwriting blocks that are new or whose text changed: generate these. */
  stale: HandwritingBlock[]
  /** Ids of handwriting blocks that no longer exist: cancel their jobs. */
  removed: string[]
}

let syncCounter = 0
const newId = () => `write-${Date.now().toString(36)}-t${syncCounter++}`

/**
 * Maps the letter text onto handwriting blocks, one per paragraph, in reading order.
 * A paragraph whose text is unchanged keeps its block (id, strokes, status); a changed paragraph
 * reuses the block at its position with fresh text; leftovers are removed. Doodles and freehand
 * blocks are kept as they are, on the side of the handwriting (behind or in front) they were on.
 */
export function syncBlocksFromText(text: string, blocks: LetterBlock[], style: LetterStyle): SyncResult {
  const spans = paragraphSpans(text.slice(0, MAX_LETTER_CHARS))
  const paras: Array<{ text: string; pageBreakCount: number; blankLinesBefore: number }> = []
  let pendingBreaks = 0
  let afterBreak = false
  for (const s of spans) {
    if (s.text.trim() === PAGE_BREAK) {
      pendingBreaks += 1
      afterBreak = true
      continue
    }
    const blankLinesBefore = afterBreak ? Math.max(0, s.blankLinesBefore - 1) : s.blankLinesBefore
    paras.push({ text: s.text, pageBreakCount: pendingBreaks, blankLinesBefore })
    pendingBreaks = 0
    afterBreak = false
  }

  const existing = blocks.filter((b): b is HandwritingBlock => b.kind === 'handwriting' && !b.floating)
  // Hiding applies to the whole letter, so new paragraphs follow it.
  const hidden = (existing.length > 0 && existing.every((b) => b.hidden)) || undefined
  const used = new Set<string>()
  const matched: Array<HandwritingBlock | null> = paras.map((p) => {
    const sig = wordsSignature(p.text)
    const hit = existing.find((b) => !used.has(b.id) && wordsSignature(b.text) === sig)
    if (hit) used.add(hit.id)
    return hit ?? null
  })

  const stale: HandwritingBlock[] = []
  const out: HandwritingBlock[] = paras.map((p, i) => {
    const kept = matched[i]
    const hasBreak = p.pageBreakCount > 0
    if (kept) {
      const keptCount = kept.pageBreakCount ?? (kept.pageBreakBefore ? 1 : 0)
      const keptBlanks = kept.blankLinesBefore ?? (i === 0 ? 0 : 1)
      return kept.role === 'paragraph' &&
        kept.text === p.text &&
        keptBlanks === p.blankLinesBefore &&
        Boolean(kept.pageBreakBefore) === hasBreak &&
        keptCount === p.pageBreakCount
        ? kept
        : {
            ...kept,
            role: 'paragraph',
            text: p.text,
            blankLinesBefore: p.blankLinesBefore,
            pageBreakBefore: hasBreak || undefined,
            pageBreakCount: p.pageBreakCount || undefined,
          }
    }
    const reuse = existing[i] && !used.has(existing[i].id) ? existing[i] : null
    if (reuse) used.add(reuse.id)
    const block: HandwritingBlock = {
      id: reuse?.id ?? newId(),
      kind: 'handwriting',
      role: 'paragraph',
      x: 0,
      y: 0,
      width: 0,
      text: p.text,
      blankLinesBefore: p.blankLinesBefore,
      writer: reuse?.writer ?? style.writer,
      temperature: reuse?.temperature ?? style.temperature,
      scale: reuse?.scale ?? style.scale,
      inkColor: reuse?.inkColor ?? style.inkColor,
      strokeWidth: reuse?.strokeWidth ?? style.strokeWidth,
      nibStyle: (reuse?.penType ?? style.penType) === 'fountain' ? 'fountain' : 'monoline',
      penType: reuse?.penType ?? style.penType,
      seed: textSeed(wordsSignature(p.text)),
      pageBreakBefore: hasBreak || undefined,
      pageBreakCount: p.pageBreakCount || undefined,
      hidden,
      items: [],
      status: 'idle',
    }
    stale.push(block)
    return block
  })

  const removed = existing.filter((b) => !used.has(b.id)).map((b) => b.id)
  const isOverlay = (b: LetterBlock) => b.kind !== 'handwriting' || Boolean(b.floating)
  const firstFlowing = Math.max(0, blocks.findIndex((b) => !isOverlay(b)))
  return { blocks: [...blocks.slice(0, firstFlowing), ...out, ...blocks.slice(firstFlowing).filter(isOverlay)], stale, removed }
}

/** Letter text from handwriting blocks: preserves exact blank lines and indentation. */
export function textFromBlocks(blocks: LetterBlock[]): string {
  let out = ''
  let firstInSection = true
  for (const b of blocks) {
    if (b.kind !== 'handwriting' || b.floating) continue
    const breaks = b.pageBreakCount ?? (b.pageBreakBefore ? 1 : 0)
    for (let i = 0; i < breaks; i++) {
      out += (out ? '\n\n' : '') + PAGE_BREAK
      firstInSection = true
    }
    const blanks = b.blankLinesBefore ?? (firstInSection ? 0 : 1)
    if (out) {
      const minSep = breaks > 0 ? 2 : 1
      out += '\n'.repeat(minSep + blanks)
    } else if (blanks > 0) {
      out += '\n'.repeat(blanks)
    }
    out += b.text.trimEnd()
    firstInSection = false
  }
  return out
}

/** Character range of the n-th written paragraph (page-break markers skipped), for focusing the text area. */
export function paragraphRange(text: string, n: number): TextSpan | null {
  return paragraphSpans(text).filter((s) => s.text !== PAGE_BREAK)[n] ?? null
}

export function countWords(text: string): number {
  return text.split(/\s+/).filter((w) => w && w !== PAGE_BREAK).length
}

/** Splits raw text into independent draggable/selectable HandwritingBlocks laid out cleanly across pages. */
export function createFloatingBlocksFromText(
  rawText: string,
  template: PaperTemplate,
  style: LetterStyle
): HandwritingBlock[] {
  const spans = paragraphSpans(rawText.slice(0, MAX_LETTER_CHARS))
  const paras: Array<{ text: string; pageBreakBefore: boolean }> = []
  let pendingBreak = false
  for (const s of spans) {
    if (s.text === PAGE_BREAK) {
      pendingBreak = paras.length > 0 || pendingBreak
      continue
    }
    paras.push({ text: s.text, pageBreakBefore: pendingBreak })
    pendingBreak = false
  }
  if (!paras.length) return []

  const roles = inferRoles(paras.map((p) => p.text))
  const m = pageMargins(template, style.scale)
  const contentW = Math.max(140, template.width - m.left - m.right)
  const LH = LINE_HEIGHT_UNITS * style.scale
  const ls = template.lineSpacing
  const pitch = ls ? ls * Math.max(1, Math.round(LH / ls)) : LH
  const gap = ls ? ls : Math.round(pitch * 0.5)
  const charW = 0.2 * style.scale

  let page = 0
  let y = m.top

  return paras.map((p, idx) => {
    const role = roles[idx]
    if (p.pageBreakBefore && y > m.top) {
      page += 1
      y = m.top
    }

    let width = contentW
    let x = m.left
    if (role === 'date') {
      width = Math.min(250, contentW)
      x = Math.round(template.width - m.right - width)
    } else if (role === 'signature') {
      width = Math.min(280, Math.round(contentW * 0.52))
      x = Math.round(m.left + contentW * 0.45)
    }

    let lineCount = 0
    for (const hard of p.text.split('\n')) {
      const w = hard.trim().length * charW
      lineCount += w > 0 ? Math.max(1, Math.ceil(w / Math.max(80, width))) : 1
    }
    const estH = Math.max(1, lineCount) * pitch

    if (y + estH > template.height - m.bottom && y > m.top) {
      page += 1
      y = m.top
    }

    const block: HandwritingBlock = {
      id: newId(),
      kind: 'handwriting',
      floating: true,
      role,
      x,
      y: pageTop(page, template) + Math.round(y),
      width,
      text: p.text,
      writer: style.writer,
      temperature: style.temperature,
      scale: style.scale,
      inkColor: style.inkColor,
      strokeWidth: style.strokeWidth,
      nibStyle: style.penType === 'fountain' ? 'fountain' : 'monoline',
      penType: style.penType,
      seed: textSeed(p.text),
      items: [],
      status: 'idle',
    }

    y += estH + gap
    return block
  })
}
