import { PAPER_TEMPLATES } from '../data/templates'
import type { CustomPaper, LetterBlock, PaperTemplateId, PenType } from '../types/letter'
import { paginate } from './paginate'
import { layoutDrawingBlock } from './strokeLayout'

/** Everything undo, redo and the saved draft put back. The document title is not an undo step, so it is kept apart. */
export interface EditorState {
  text: string
  blocks: LetterBlock[]
  minPages: number
  letterOffset: { x: number; y: number; groupId?: string }
  hand: { writer: string; scale: number; temperature: number }
  penType: PenType
  inkColor: string
  strokeWidth: number
  templateId: PaperTemplateId
  customPaper: CustomPaper | null
  showWaxSeal: boolean
  showStamp: boolean
}

export interface LetterDraft {
  state: EditorState
  title: string | null
}

export const DRAFT_KEY = 'letter'
export const DRAFT_VERSION = 1

/** Paper size for a custom upload: landscape keeps 960 wide, portrait 800, height follows the file within limits. */
export function customPaperSize(paper: { width: number; height: number }): { width: number; height: number } {
  const width = paper.width > paper.height ? 960 : 800
  return { width, height: Math.max(520, Math.min(1280, Math.round(width * (paper.height / Math.max(1, paper.width))))) }
}

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

/** A damaged draft must never reach the canvas, so its shape is checked and its pages laid out once here. */
export function readLetterDraft(raw: unknown): LetterDraft | null {
  try {
    const { state: s, title } = raw as LetterDraft
    const ok =
      typeof s.text === 'string' &&
      Object.hasOwn(PAPER_TEMPLATES, s.templateId) &&
      isNum(s.minPages) &&
      isNum(s.letterOffset.x) &&
      isNum(s.letterOffset.y) &&
      typeof s.hand.writer === 'string' &&
      isNum(s.hand.scale) &&
      isNum(s.hand.temperature) &&
      typeof s.penType === 'string' &&
      typeof s.inkColor === 'string' &&
      isNum(s.strokeWidth) &&
      (s.customPaper === null || (typeof s.customPaper.dataUrl === 'string' && isNum(s.customPaper.width) && isNum(s.customPaper.height))) &&
      s.blocks.every((b) => {
        if (typeof b.id !== 'string') return false
        if (b.kind === 'freehand') return b.strokes.every((st) => st.every(isNum))
        if (!isNum(b.x) || !isNum(b.y) || !isNum(b.width)) return false
        if (b.kind === 'handwriting') return typeof b.text === 'string' && Array.isArray(b.items)
        if (b.kind === 'image') return isNum(b.height) && typeof b.dataUrl === 'string'
        return b.kind === 'drawing' && isNum(b.height) && Array.isArray(b.candidates) && Boolean(layoutDrawingBlock(b.points, b.width, b.height))
      })
    if (!ok) return null
    paginate(s.blocks, PAPER_TEMPLATES[s.templateId], s.minPages)
    return { state: s, title: typeof title === 'string' ? title : null }
  } catch {
    return null
  }
}
