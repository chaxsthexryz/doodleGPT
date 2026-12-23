export type PaperTemplateId =
  | 'clean-white'
  | 'cream-cotton'
  | 'lined-notebook'
  | 'vintage-parchment'
  | 'postcard-airmail'

export type HandwritingRole = 'date' | 'greeting' | 'paragraph' | 'signature'

/** select moves doodles; pen/eraser draw freehand (the Draw toggle). */
export type EditorTool = 'select' | 'pen' | 'eraser'

/** Pen look. Legacy `nibStyle`: monoline ≈ gel, fountain = fountain. */
export type PenType = 'gel' | 'fountain' | 'crayon' | 'pencil'

export type BlockStatus = 'idle' | 'queued' | 'generating' | 'done' | 'error'

export type WordItem =
  | { kind: 'word'; points: Float32Array }
  | { kind: 'newline' }

export interface HandwritingBlock {
  id: string
  kind: 'handwriting'
  role: HandwritingRole
  x: number
  y: number
  width: number
  text: string
  writer: string
  temperature: number
  scale: number
  inkColor: string
  strokeWidth: number
  nibStyle?: 'fountain' | 'monoline'
  penType?: PenType
  hidden?: boolean
  rotation?: number
  groupId?: string
  /** Marks a free-placed draggable text note instead of a flowing letter paragraph. */
  floating?: boolean
  /** Paragraph starts on a new page (a `---` line before it in the letter text). */
  pageBreakBefore?: boolean
  /** Number of explicit `---` page breaks before this paragraph (allows blank pages). */
  pageBreakCount?: number
  /** Exact blank lines between the previous paragraph/page-top and this block. */
  blankLinesBefore?: number
  seed: number
  items: WordItem[]
  status: BlockStatus
  error?: string
}

export interface DrawingCandidate {
  seed: number
  points: Float32Array | null
}

export interface DrawingBlock {
  id: string
  kind: 'drawing'
  x: number
  y: number
  width: number
  height: number
  prompt: string
  source: string
  guidance: number
  inkDensity: number
  strokeHint?: number | null
  inkColor: string
  strokeWidth: number
  nibStyle?: 'fountain' | 'monoline'
  penType?: PenType
  hidden?: boolean
  rotation?: number
  groupId?: string
  seed: number
  points: Float32Array | null
  candidates: DrawingCandidate[]
  selectedCandidateIndex: number
  status: BlockStatus
  error?: string
}

export interface FreehandBlock {
  id: string
  kind: 'freehand'
  /** One array per stroke: flat x,y pairs in paper coords. */
  strokes: number[][]
  inkColor: string
  penType: PenType
  strokeWidth: number
  hidden?: boolean
}

export interface ImageCrop {
  top: number
  right: number
  bottom: number
  left: number
}

export interface ImageBlock {
  id: string
  kind: 'image'
  x: number
  y: number
  width: number
  height: number
  naturalWidth: number
  naturalHeight: number
  name: string
  dataUrl: string
  opacity?: number
  hidden?: boolean
  rotation?: number
  groupId?: string
  crop?: ImageCrop
}

export type LetterBlock = HandwritingBlock | DrawingBlock | FreehandBlock | ImageBlock

export interface PaperTemplate {
  id: PaperTemplateId
  name: string
  subtitle: string
  width: number
  height: number
  orientation: 'portrait' | 'landscape'
  paperColor: string
  accentColor: string
  defaultInk: string
  lineSpacing?: number
  marginX?: number
  supportsWaxSeal?: boolean
  supportsStamp?: boolean
}

export interface CustomPaper {
  name: string
  dataUrl: string
  width: number
  height: number
}

export type PlaybackSpeed = 0.5 | 1 | 2 | 'instant'

export interface ModelState {
  status: 'idle' | 'loading' | 'ready' | 'error'
  gotBytes: number
  totalBytes: number
  customName: string | null
  fast: boolean
  writers: string[]
  error?: string
}
