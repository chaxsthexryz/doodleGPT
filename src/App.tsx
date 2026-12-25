import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  ArrowLeft,
  ChevronDown,
  CirclePlus,
  Copy,
  Dices,
  Droplet,
  Eraser,
  ImagePlus,
  PenLine,
  Redo2,
  RotateCw,
  Signature,
  Sparkles,
  StickyNote,
  TextCursorInput,
  Trash2,
  Type,
  Undo2,
} from 'lucide-react'
import { CookieBanner } from './components/CookieBanner'
import { DownloadDialog, type DownloadOptions } from './components/DownloadDialog'
import { DoodlePanel, HandPanel, InkPanel, NeatPanel, PaperPanel, PenPanel, SizePanel, inkName, neatPercent, writerMeta, PEN_OPTIONS, type HandStyle } from './components/EditorPanels'
import { EnvelopeModal } from './components/EnvelopeModal'
import { GuideSection } from './components/GuideSection'
import { HeroHandwritten } from './components/HeroHandwritten'
import { DOODLE_DRAG_TYPE, LetterCanvas, TEXT_NOTE_DRAG_TYPE } from './components/LetterCanvas'
import { RecipientView } from './components/RecipientView'
import { SEAL_COLORS, ShareDialog, type ShareEnvelope } from './components/ShareDialog'
import { TopBar } from './components/TopBar'
import { SiteHeader } from './components/site/SiteHeader'
import { ChipTrack } from './components/ui/Chip'
import { ItemStyle, ItemTools, Dock, SheetPanel, usePhone, type DockItem } from './components/ui/Dock'
import { Popover } from './components/ui/Popover'
import { ToastStack, toast } from './components/ui/Toast'
import { SidePanelToggle } from './components/ui/SidePanelToggle'
import { ToolButton } from './components/ui/ToolButton'
import { DRAWING_IDEAS, FEATURED_WRITERS, INK_PRESETS, PAPER_TEMPLATES, SAMPLE_LETTER, createDoodleBlock, nextBlockId, previewInk } from './data/templates'
import { DOODLE_SHOWCASE_PATHS } from './data/demoShowcase'
import { WRITER_PREVIEWS } from './data/writerPreviews'
import { penEngine, type EngineSnapshot } from './engine/engineClient'
import type {
  CustomPaper,
  DrawingBlock,
  EditorTool,
  HandwritingBlock,
  ImageBlock,
  LetterBlock,
  PaperTemplate,
  PaperTemplateId,
  PenType,
  PlaybackSpeed,
} from './types/letter'
import { extractDocumentText, loadCustomPaperFile, loadPageImageFile } from './utils/customUpload'
import { trackFeature, useToolChoices } from './utils/analytics'
import { exportLetterAsPdf, exportLetterAsPng, exportLetterAsSvg } from './utils/exportLetter'
import { exportLetterAsVideo } from './utils/exportVideo'
import { clearDraft, loadDraft, useAutosave } from './utils/autosave'
import { DRAFT_KEY, DRAFT_VERSION, customPaperSize, readLetterDraft, type EditorState, type LetterDraft } from './utils/editorState'
import { addFreehandStroke, eraseFreehandAt } from './utils/freehand'
import {
  MAX_LETTER_CHARS,
  countWords,
  paragraphRange,
  syncBlocksFromText,
  textFromBlocks,
  type LetterStyle,
} from './utils/letterText'
import { findFreeSpot } from './utils/freeSpot'
import { regroupCopies, sanitizeDownloadName } from './utils/canvasOverlays'
import { pageAt, pageTop, paginate } from './utils/paginate'
import { toPenText } from './utils/penText'
import { clonePageSnapshot, rebuildFromPages, snapshotPages, type PageSnapshot } from './utils/pageOps'
import {
  decodeLetterFromHash,
  encodeLetterToHash,
  hydrateSharedBlocks,
  isSafeNumber,
  serializeLetterPayload,
  type SharedLetterPayload,
} from './utils/shareLink'

export /** Share links are untrusted: keep only short strings and a known seal id. */
function readEnvelope(p: SharedLetterPayload): ShareEnvelope | null {
  const clean = (v: unknown) => (typeof v === 'string' ? v.slice(0, 40) : '')
  const to = clean(p.to)
  const from = clean(p.fr)
  const seal = SEAL_COLORS.find((s) => s.id === p.sl)?.id ?? 'red'
  return to || from || p.sl ? { to, from, seal } : null
}

const sealHex = (env: ShareEnvelope | null) => (env ? SEAL_COLORS.find((s) => s.id === env.seal)?.color : undefined)

type PanelId = 'size' | 'neat' | 'hand' | 'ink' | 'pen' | 'paper' | 'text' | 'add' | 'pages'

/** Pause in typing before the pen starts, so it writes finished words instead of restarting on every letter. */
const TEXT_SYNC_MS = 800
const HISTORY_LIMIT = 40
const DOODLE = 200
/** More than any real letter has. */
const MAX_SHARED_PAGES = 200
const newSeed = () => Math.floor(Math.random() * 10000)
const isPhone = () => window.matchMedia('(max-width: 767px)').matches
const DEFAULT_SEO_TITLE = 'Text to Handwriting Converter | Free Online | tackii'
const CURSIVE_SEO_TITLE = 'Cursive Handwriting Generator | Free Online | tackii'
const DEFAULT_HAND: HandStyle = { writer: 'y1i73', scale: 62, temperature: 0.15 }
const CURSIVE_HAND: HandStyle = { writer: 'sam', scale: 64, temperature: 0.2 }
const CURSIVE_WRITER_IDS = ['sam', '1xbo4', 's864n', 'gvrbu', '54psw']
const DEFAULT_STROKE = 1.55

const CURSIVE_SAMPLE = `Dear Friend,

Good cursive carries rhythm from one letter into the next. Every loop, slant, and pen lift shifts slightly as you write, giving each line a natural flow that static fonts never match.

Try switching between Sam, Clara, Sweep, Journal, and Pocket above, or adjust the pen and ink to match your stationery.

Warmly,
Elena`

/** What the editor starts with. */
const BLACK_INK = INK_PRESETS[1].color

const INITIAL_STYLE: LetterStyle = {
  ...DEFAULT_HAND,
  inkColor: BLACK_INK,
  penType: 'gel',
  strokeWidth: DEFAULT_STROKE,
}
const CURSIVE_INITIAL_STYLE: LetterStyle = {
  ...CURSIVE_HAND,
  inkColor: BLACK_INK,
  penType: 'fountain',
  strokeWidth: DEFAULT_STROKE,
}

/** Normalizes precomputed SVG doodle showcase paths into [-0.48, 0.48] pen-triplet coordinates (zero model download). */
function buildStarterDoodlePoints(): Float32Array {
  const strokes: Array<Array<[number, number]>> = []
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const s of DOODLE_SHOWCASE_PATHS) {
    const pts: Array<[number, number]> = []
    const re = /(-?\d+(?:\.\d+)?)\s+(-?\d+(?:\.\d+)?)/g
    let m: RegExpExecArray | null
    while ((m = re.exec(s.d)) !== null) {
      const x = Number(m[1])
      const y = Number(m[2])
      if (x < minX) minX = x
      if (x > maxX) maxX = x
      if (y < minY) minY = y
      if (y > maxY) maxY = y
      pts.push([x, y])
    }
    if (pts.length) strokes.push(pts)
  }
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  const span = Math.max(maxX - minX, maxY - minY, 1)
  const flat: number[] = []
  for (const pts of strokes) {
    let lx = 0
    let ly = 0
    for (const [x, y] of pts) {
      lx = ((x - cx) / span) * 0.96
      ly = ((y - cy) / span) * 0.96
      flat.push(lx, ly, 1)
    }
    flat.push(lx, ly, 0)
  }
  return new Float32Array(flat)
}

const STARTER_DOODLE_POINTS = buildStarterDoodlePoints()
const STARTER_DOODLE: DrawingBlock = {
  ...createDoodleBlock(545, 725, 'a coffee cup', BLACK_INK, 185),
  id: 'draw-starter-1',
  source: 'icons',
  strokeHint: 12,
  penType: 'gel',
  nibStyle: 'monoline',
  strokeWidth: 1.9,
  seed: 42,
  points: STARTER_DOODLE_POINTS,
  candidates: [{ seed: 42, points: STARTER_DOODLE_POINTS }],
  selectedCandidateIndex: 0,
  status: 'done',
}
const INITIAL_BLOCKS: LetterBlock[] = [...syncBlocksFromText(SAMPLE_LETTER, [], INITIAL_STYLE).blocks, STARTER_DOODLE]
const CURSIVE_INITIAL_BLOCKS: LetterBlock[] = syncBlocksFromText(CURSIVE_SAMPLE, [], CURSIVE_INITIAL_STYLE).blocks

/** What the editor opens with. */
const initialState = (isCursive: boolean): EditorState => ({
  text: isCursive ? CURSIVE_SAMPLE : SAMPLE_LETTER,
  blocks: isCursive ? CURSIVE_INITIAL_BLOCKS : INITIAL_BLOCKS,
  minPages: 1,
  letterOffset: { x: 0, y: 0 },
  hand: isCursive ? CURSIVE_HAND : DEFAULT_HAND,
  penType: isCursive ? 'fountain' : 'gel',
  inkColor: BLACK_INK,
  strokeWidth: DEFAULT_STROKE,
  templateId: 'lined-notebook',
  customPaper: null,
  showWaxSeal: false,
  showStamp: false,
})

const isFlowing = (b: LetterBlock): b is HandwritingBlock => b.kind === 'handwriting' && !b.floating

/** Still being written or sketched by the model (or about to be). */
const isPending = (b: LetterBlock) =>
  !b.hidden &&
  ((b.kind === 'handwriting' && Boolean(b.text.trim())) || (b.kind === 'drawing' && Boolean(b.prompt.trim()))) &&
  b.status !== 'done' &&
  b.status !== 'error'

function customTemplate(base: PaperTemplate, paper: CustomPaper): PaperTemplate {
  const size = customPaperSize(paper)
  return {
    ...base,
    ...size,
    name: paper.name,
    subtitle: 'Uploaded paper',
    orientation: size.width === 960 ? 'landscape' : 'portrait',
    paperColor: '#FFFFFF',
    lineSpacing: undefined,
    marginX: undefined,
    supportsWaxSeal: false,
    supportsStamp: false,
  }
}

const DEFAULT_DOC_TITLE = 'Untitled'

function App({ preset = 'default' }: { preset?: 'default' | 'cursive' } = {}) {
  const isCursive = preset === 'cursive'
  const [engine, setEngine] = useState<EngineSnapshot>(() => penEngine.getSnapshot())
  const [templateId, setTemplateId] = useState<PaperTemplateId>('lined-notebook')
  const [customPaper, setCustomPaper] = useState<CustomPaper | null>(null)
  const [customPaperLoading, setCustomPaperLoading] = useState(false)
  const [customTitle, setCustomTitle] = useState<string | null>(null)
  const [minPages, setMinPages] = useState(1)
  const [showWaxSeal, setShowWaxSeal] = useState(false)
  const [showStamp, setShowStamp] = useState(false)
  const [hand, setHand] = useState<HandStyle>(() => (isCursive ? CURSIVE_HAND : DEFAULT_HAND))
  const [activePenType, setActivePenType] = useState<PenType>(() => (isCursive ? 'fountain' : 'gel'))
  const [activeInk, setActiveInk] = useState(BLACK_INK)
  const [strokeWidth, setStrokeWidth] = useState(DEFAULT_STROKE)
  const [text, setText] = useState(() => (isCursive ? CURSIVE_SAMPLE : SAMPLE_LETTER))
  const [blocks, setBlocks] = useState<LetterBlock[]>(() => (isCursive ? CURSIVE_INITIAL_BLOCKS : INITIAL_BLOCKS))
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  const [letterOffset, setLetterOffset] = useState<EditorState['letterOffset']>({ x: 0, y: 0 })
  const [isPaused, setIsPaused] = useState(false)
  const [draftReady, setDraftReady] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const [copiedPage, setCopiedPage] = useState<PageSnapshot | null>(null)
  const [exporting, setExporting] = useState<string | null>(null)
  const [videoProgress, setVideoProgress] = useState<number | null>(null)
  const [shareCopied, setShareCopied] = useState(false)
  const [envelopeOpen, setEnvelopeOpen] = useState(false)
  const [isSharedView, setIsSharedView] = useState(false)
  const [envelopeInfo, setEnvelopeInfo] = useState<ShareEnvelope | null>(null)
  const [replayAllNonce, setReplayAllNonce] = useState(0)
  const [redrawBlockNonce, setRedrawBlockNonce] = useState<Record<string, number>>({})
  const [tool, setTool] = useState<EditorTool>('select')
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)
  const [currentPage, setCurrentPage] = useState(0)
  const [scrollRequest, setScrollRequest] = useState<{ page: number; nonce: number }>()
  const [panelHidden, setPanelHidden] = useState(false)
  const [leftMode, setLeftMode] = useState<'write' | 'doodle'>(() =>
    new URLSearchParams(window.location.search).get('mode') === 'doodle' ? 'doodle' : 'write'
  )
  const [historyTick, setHistoryTick] = useState(0)
  const [diceTick, setDiceTick] = useState(0)
  const phone = usePhone()
  const [openPanel, setOpenPanel] = useState<PanelId | null>(() => {
    const params = new URLSearchParams(window.location.search)
    return params.get('paper') === 'upload' ? 'paper' : isPhone() && params.get('mode') === 'doodle' ? 'text' : null
  })

  const svgRef = useRef<SVGSVGElement>(null)
  const textAreaRef = useRef<HTMLTextAreaElement>(null)
  const docInputRef = useRef<HTMLInputElement>(null)
  const imageInputRef = useRef<HTMLInputElement>(null)
  const pendingImageTargetRef = useRef<{ mode: 'add'; at?: { x: number; y: number } } | { mode: 'replace'; blockId: string }>({ mode: 'add' })
  const debounceTimersRef = useRef<Record<string, number>>({})
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks
  const textRef = useRef(text)
  textRef.current = text
  const copiedPageRef = useRef(copiedPage)
  copiedPageRef.current = copiedPage
  const undoStackRef = useRef<EditorState[]>([])
  const redoStackRef = useRef<EditorState[]>([])
  const lastTextHistoryAtRef = useRef(0)
  /** Counts presses (mouse, touch, key), so a whole drag or swipe can be one undo step. */
  const pressRef = useRef(0)
  const pushedPressRef = useRef(-1)
  /** False until the first edit: an untouched sample or link is never saved as a draft. */
  const editedRef = useRef(false)
  const starterCupUntouchedRef = useRef(false)
  const tabEscapedRef = useRef(false)
  const pendingTextSyncRef = useRef(false)
  const exportAbortRef = useRef<AbortController | null>(null)

  const baseTemplate = PAPER_TEMPLATES[templateId]
  const template: PaperTemplate = useMemo(() => {
    if (!customPaper) return baseTemplate
    return customTemplate(baseTemplate, customPaper)
  }, [baseTemplate, customPaper])
  const pages = useMemo(() => paginate(blocks, template, minPages), [blocks, template, minPages])
  const pageCount = pages.pageCount
  const page = Math.min(currentPage, pageCount - 1)
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId && !b.hidden) ?? null
  const selectedFloatingNote = selectedBlock?.kind === 'handwriting' && selectedBlock.floating ? selectedBlock : null
  const selectedDoodle = selectedBlock?.kind === 'drawing' ? selectedBlock : null
  const selectedImage = selectedBlock?.kind === 'image' ? selectedBlock : null
  const selectedOverlay = selectedDoodle ?? selectedFloatingNote
  /** The text box worked on last; new text looks like it. Null: the letter was. */
  const lastNoteRef = useRef<HandwritingBlock | null>(null)
  useEffect(() => {
    if (selectedFloatingNote) lastNoteRef.current = selectedFloatingNote
    else if (selectedBlockId === '__handwriting__') lastNoteRef.current = null
  }, [selectedFloatingNote, selectedBlockId])
  const letterStyle: LetterStyle = { ...hand, inkColor: activeInk, penType: activePenType, strokeWidth }
  const letterStyleRef = useRef(letterStyle)
  letterStyleRef.current = letterStyle

  const runHandwritingBlock = useCallback((block: HandwritingBlock) => {
    if (!block.text.trim()) {
      penEngine.cancelBlockJobs(block.id)
      setBlocks((prev) =>
        prev.map((b) => (b.id === block.id && b.kind === 'handwriting' ? { ...b, items: [], status: 'done', error: undefined } : b))
      )
      return
    }
    setBlocks((prev) =>
      prev.map((b) => (b.id === block.id && b.kind === 'handwriting' ? { ...b, items: [], status: 'queued', error: undefined } : b))
    )
    penEngine.enqueueWrite({
      blockId: block.id,
      text: block.text,
      writer: block.writer,
      temperature: block.temperature,
      seed: block.seed,
      onItem: (item) => {
        setBlocks((prev) =>
          prev.map((b) => (b.id === block.id && b.kind === 'handwriting' ? { ...b, status: 'generating', items: [...b.items, item] } : b))
        )
      },
      onDone: () => {
        setBlocks((prev) => prev.map((b) => (b.id === block.id && b.kind === 'handwriting' ? { ...b, status: 'done' } : b)))
      },
      onError: (message) => {
        setBlocks((prev) =>
          prev.map((b) => (b.id === block.id && b.kind === 'handwriting' ? { ...b, status: 'error', error: message } : b))
        )
      },
    })
  }, [])

  const runDrawingBlock = useCallback((block: DrawingBlock) => {
    const prompt = block.prompt.trim()
    if (!prompt) return
    const initialCandidates = Array.from({ length: 4 }, (_, k) => ({ seed: block.seed + k, points: null as Float32Array | null }))
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === block.id && b.kind === 'drawing'
          ? { ...b, points: null, candidates: initialCandidates, selectedCandidateIndex: 0, status: 'queued', error: undefined }
          : b
      )
    )
    penEngine.enqueueDraw({
      blockId: block.id,
      prompt,
      source: block.source,
      guidance: block.guidance,
      ink: block.inkDensity,
      strokes: block.strokeHint ?? null,
      seed: block.seed,
      count: 4,
      onFrame: (k, seed, points) => {
        setBlocks((prev) =>
          prev.map((b) => {
            if (b.id !== block.id || b.kind !== 'drawing') return b
            const next = b.candidates.length ? [...b.candidates] : Array.from({ length: 4 }, (_, i) => ({ seed: b.seed + i, points: null }))
            next[k] = { seed, points }
            return { ...b, status: 'generating', candidates: next, points: k === b.selectedCandidateIndex ? points : b.points }
          })
        )
      },
      onDone: () => {
        setBlocks((prev) => prev.map((b) => (b.id === block.id && b.kind === 'drawing' ? { ...b, status: 'done' } : b)))
      },
      onError: (message) => {
        setBlocks((prev) => prev.map((b) => (b.id === block.id && b.kind === 'drawing' ? { ...b, status: 'error', error: message } : b)))
      },
    })
  }, [])

  /** Starts model generation for a block; freehand blocks have nothing to generate. */
  const runBlock = useCallback(
    (b: LetterBlock) => {
      if (b.kind === 'handwriting') runHandwritingBlock(b)
      else if (b.kind === 'drawing') runDrawingBlock(b)
    },
    [runDrawingBlock, runHandwritingBlock]
  )

  /** Replaces the whole letter (sample, shared link, import, clear) and writes it from scratch. */
  const loadLetter = useCallback(
    (nextText: string, nextBlocks: LetterBlock[]) => {
      for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
      window.clearTimeout(debounceTimersRef.current.text)
      blocksRef.current = nextBlocks
      setText(nextText)
      setBlocks(nextBlocks)
      setSelectedBlockId(null)
      nextBlocks.forEach(runBlock)
    },
    [runBlock]
  )

  useEffect(() => {
    document.body.classList.toggle('is-shared-view', isSharedView)
    return () => {
      document.body.classList.remove('is-shared-view')
    }
  }, [isSharedView])

  const stateRef = useRef<EditorState>(null!)
  stateRef.current = {
    text,
    blocks,
    minPages,
    letterOffset,
    hand,
    penType: activePenType,
    inkColor: activeInk,
    strokeWidth,
    templateId,
    customPaper,
    showWaxSeal,
    showStamp,
  }
  // Text and blocks can be ahead of the last render. Edits always replace blocks, never change them, so sharing them is safe.
  const readState = useCallback((): EditorState => ({ ...stateRef.current, text: textRef.current, blocks: blocksRef.current }), [])

  useEffect(() => {
    const onPress = (e: Event) => {
      if (!(e as KeyboardEvent).repeat) pressRef.current += 1
    }
    window.addEventListener('pointerdown', onPress, true)
    window.addEventListener('keydown', onPress, true)
    return () => {
      window.removeEventListener('pointerdown', onPress, true)
      window.removeEventListener('keydown', onPress, true)
    }
  }, [])

  /** Remembers the editor as it is now. With `oncePerPress`, later calls from the same drag, swipe or held key add nothing. */
  const pushHistory = useCallback(
    (oncePerPress = false) => {
      editedRef.current = true
      lastTextHistoryAtRef.current = 0
      if (oncePerPress && pushedPressRef.current === pressRef.current) return
      pushedPressRef.current = pressRef.current
      undoStackRef.current.push(readState())
      if (undoStackRef.current.length > HISTORY_LIMIT) undoStackRef.current.shift()
      redoStackRef.current = []
      setHistoryTick((t) => t + 1)
    },
    [readState]
  )

  /** Puts a remembered state back (undo, redo, saved draft, fresh start) and finishes any writing it was cut off in. */
  const applyState = useCallback(
    (s: EditorState) => {
      Object.values(debounceTimersRef.current).forEach((t) => window.clearTimeout(t))
      for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
      // The text can be a few letters ahead of its blocks, so they are matched up again.
      const synced = syncBlocksFromText(s.text, s.blocks, {
        ...s.hand,
        inkColor: s.inkColor,
        penType: s.penType,
        strokeWidth: s.strokeWidth,
      }).blocks
      blocksRef.current = synced
      textRef.current = s.text
      lastTextHistoryAtRef.current = 0
      setText(s.text)
      setBlocks(synced)
      setMinPages(s.minPages)
      setLetterOffset(s.letterOffset)
      setHand(s.hand)
      setActivePenType(s.penType)
      setActiveInk(s.inkColor)
      setStrokeWidth(s.strokeWidth)
      setTemplateId(s.templateId)
      setCustomPaper(s.customPaper)
      setShowWaxSeal(s.showWaxSeal)
      setShowStamp(s.showStamp)
      setSelectedBlockId(null)
      for (const b of synced) if (b.kind !== 'image' && b.kind !== 'freehand' && b.status !== 'done') runBlock(b)
    },
    [runBlock]
  )

  const stepHistory = useCallback(
    (from: EditorState[], to: EditorState[]) => {
      const next = from.pop()
      if (!next) return
      editedRef.current = true
      to.push(readState())
      applyState(next)
      setHistoryTick((t) => t + 1)
    },
    [applyState, readState]
  )
  const handleUndo = useCallback(() => stepHistory(undoStackRef.current, redoStackRef.current), [stepHistory])
  const handleRedo = useCallback(() => stepHistory(redoStackRef.current, undoStackRef.current), [stepHistory])

  /** Empties the editor's memory and shows the sample letter in its starting style. */
  const startFresh = useCallback(() => {
    void clearDraft(DRAFT_KEY)
    editedRef.current = false
    starterCupUntouchedRef.current = !isCursive
    undoStackRef.current = []
    redoStackRef.current = []
    setHistoryTick((t) => t + 1)
    setCustomTitle(null)
    setLeftMode('write')
    lastNoteRef.current = null
    applyState(initialState(isCursive))
  }, [applyState, isCursive])

  /** The normal way in: the saved letter if there is one, else the sample. */
  const openEditor = useCallback(
    async (isCancelled?: () => boolean) => {
      const draft = isCursive ? null : readLetterDraft(await loadDraft(DRAFT_KEY, DRAFT_VERSION))
      // Someone already typing while the draft loads keeps what they typed.
      if (isCancelled?.() || editedRef.current) return
      if (!draft) {
        starterCupUntouchedRef.current = !isCursive
        return applyState(initialState(isCursive))
      }
      starterCupUntouchedRef.current = false
      setCustomTitle(draft.title)
      applyState(draft.state)
      toast('Picked up where you left off', undefined, { label: 'Start fresh', onClick: startFresh })
    },
    [applyState, isCursive, startFresh]
  )

  useAutosave(
    DRAFT_KEY,
    DRAFT_VERSION,
    draftReady && !isCursive,
    () => (editedRef.current ? ({ state: readState(), title: customTitle } satisfies LetterDraft) : null),
    [text, blocks, minPages, letterOffset, hand, activePenType, activeInk, strokeWidth, templateId, customPaper, showWaxSeal, showStamp, customTitle]
  )

  // Subscribe to the engine and write the sample letter (or hydrate a shared #letter= link).
  useEffect(() => {
    const unsub = penEngine.subscribe(setEngine)
    let cancelled = false

    const init = async () => {
      const start = async () => {
        await openEditor(() => cancelled)
        if (!cancelled) setDraftReady(true)
      }
      const hash = window.location.hash
      if (hash.startsWith('#letter=')) {
        try {
          const shared = await decodeLetterFromHash(hash)
          if (!cancelled && shared && typeof shared.t === 'string' && Object.hasOwn(PAPER_TEMPLATES, shared.t)) {
            const hydrated = hydrateSharedBlocks(shared)
            // A made-up link could ask for so many pages that the tab freezes.
            if (paginate(hydrated, PAPER_TEMPLATES[shared.t]).pageCount > MAX_SHARED_PAGES) throw new Error('Too many pages')
            const hw = hydrated.filter((b): b is HandwritingBlock => b.kind === 'handwriting' && !b.floating)
            if (!shared.pg) hw.sort((a, b) => a.y - b.y || a.x - b.x)
            const first = hw[0] ?? hydrated.find((b): b is HandwritingBlock => b.kind === 'handwriting')
            if (first) {
              setHand({ writer: first.writer, scale: first.scale, temperature: first.temperature })
              setActiveInk(first.inkColor)
              setActivePenType(first.penType ?? (first.nibStyle === 'monoline' ? 'gel' : 'fountain'))
              setStrokeWidth(first.strokeWidth)
            }
            const sharedText = textFromBlocks(hw).slice(0, MAX_LETTER_CHARS)
            const { blocks: synced } = syncBlocksFromText(
              sharedText,
              shared.pg ? hydrated : [...hw, ...hydrated.filter((b) => !isFlowing(b))],
              letterStyleRef.current
            )
            const num = (v: unknown) => (isSafeNumber(v) ? v : 0)
            setLetterOffset({ x: num(shared.ox), y: num(shared.oy) })
            setMinPages(Math.max(1, Math.min(50, Math.floor(num(shared.mp)))))
            setTemplateId(shared.t)
            setShowWaxSeal(Boolean(shared.wx))
            setShowStamp(Boolean(shared.st))
            setIsSharedView(true)
            setEnvelopeInfo(readEnvelope(shared))
            setEnvelopeOpen(true)
            setIsPaused(true)
            loadLetter(sharedText, synced)
            return
          }
        } catch {
          // Malformed shared link: same as an unreadable one, below.
        }
        if (cancelled) return
        window.history.replaceState(null, '', window.location.pathname + window.location.search)
        toast("This letter link is broken or was cut off. Ask for it again.", 'error')
      }
      const params = new URLSearchParams(`${window.location.search.slice(1)}&${window.location.hash.slice(1)}`)
      // Hand-off from Cursive's "Full Letters" link: start the letter with that text.
      const handoffText = params.get('text')?.trim().slice(0, MAX_LETTER_CHARS)
      if (handoffText) {
        window.history.replaceState(null, '', window.location.pathname)
        loadLetter(handoffText, syncBlocksFromText(handoffText, [], letterStyleRef.current).blocks)
        setDraftReady(true)
        return
      }
      const handoffDoodle = params.get('doodle')?.trim()
      if (handoffDoodle) {
        let savedHandoff: {
          prompt?: string
          points?: number[] | null
          ink?: string
          penType?: PenType
          seed?: number
          strokes?: number | null
          source?: string
        } | null = null
        try {
          const raw = sessionStorage.getItem('tackii.doodle.handoff')
          sessionStorage.removeItem('tackii.doodle.handoff')
          if (raw) savedHandoff = JSON.parse(raw)
        } catch {
          savedHandoff = null
        }
        const inkParam = params.get('ink')
        const seedParam = Number(params.get('seed'))
        const strokesParam = Number(params.get('strokes'))
        const hasExactPoints =
          savedHandoff &&
          savedHandoff.prompt === handoffDoodle &&
          Array.isArray(savedHandoff.points) &&
          savedHandoff.points.length >= 6
        const exactPts = hasExactPoints ? Float32Array.from(savedHandoff!.points!) : null
        const resolvedSeed =
          hasExactPoints && typeof savedHandoff?.seed === 'number'
            ? Math.floor(savedHandoff.seed)
            : Number.isFinite(seedParam) && seedParam > 0
              ? Math.floor(seedParam)
              : newSeed()
        const extraBlock: DrawingBlock = {
          ...createDoodleBlock(
            290,
            660,
            handoffDoodle.slice(0, 80),
            inkParam && /^#[0-9a-f]{6}$/i.test(inkParam) ? inkParam : INITIAL_STYLE.inkColor,
            DOODLE
          ),
          penType: savedHandoff?.penType ?? INITIAL_STYLE.penType,
          seed: resolvedSeed,
          strokeHint: Number.isFinite(strokesParam) && strokesParam > 0 ? Math.floor(strokesParam) : null,
          source:
            typeof savedHandoff?.source === 'string'
              ? savedHandoff.source
              : Number.isFinite(strokesParam) && strokesParam === 12
                ? 'icons'
                : '',
          ...(exactPts
            ? {
                points: exactPts,
                candidates: [{ seed: resolvedSeed, points: exactPts }],
                selectedCandidateIndex: 0,
                status: 'done' as const,
              }
            : {}),
        }
        const nextBlocks = [...blocksRef.current, extraBlock]
        blocksRef.current = nextBlocks
        setBlocks(nextBlocks)
        setSelectedBlockId(extraBlock.id)
        setLeftMode('doodle')
        window.history.replaceState(null, '', window.location.pathname)
        if (!exactPts) {
          void penEngine.ensureDrawReady()
          blocksRef.current.filter(isPending).forEach(runBlock)
        }
        setDraftReady(true)
        return
      }

      await start()
    }

    void init()
    return () => {
      cancelled = true
      unsub()
      exportAbortRef.current?.abort()
      Object.values(debounceTimersRef.current).forEach((t) => window.clearTimeout(t))
    }
  }, [runBlock, loadLetter, openEditor])

  /** Text area → blocks: keep unchanged paragraphs, write new or edited ones. */
  const applyText = useCallback(
    (next: string) => {
      pendingTextSyncRef.current = false
      const res = syncBlocksFromText(next, blocksRef.current, letterStyleRef.current)
      res.removed.forEach((id) => penEngine.cancelBlockJobs(id))
      const staleIds = new Set(res.stale.map((b) => b.id))
      setBlocks((prev) => {
        const byId = new Map(prev.map((b) => [b.id, b]))
        const out = res.blocks.map((b) => {
          const live = byId.get(b.id)
          if (!live || staleIds.has(b.id)) return b
          return b.kind === 'handwriting' && live.kind === 'handwriting'
            ? {
                ...live,
                role: b.role,
                text: b.text,
                blankLinesBefore: b.blankLinesBefore,
                pageBreakBefore: b.pageBreakBefore,
                pageBreakCount: b.pageBreakCount,
              }
            : live
        })
        const ids = new Set(out.map((b) => b.id))
        return [...out, ...prev.filter((b) => (b.kind !== 'handwriting' || b.floating) && !ids.has(b.id))]
      })
      res.stale.forEach(runHandwritingBlock)
    },
    [runHandwritingBlock]
  )

  const handleTextChange = (value: string) => {
    const now = performance.now()
    if (now - lastTextHistoryAtRef.current > 1000) {
      pushHistory()
    }
    lastTextHistoryAtRef.current = now
    const next = value.slice(0, MAX_LETTER_CHARS)
    if (starterCupUntouchedRef.current && (!next.trim() || !next.includes('Welcome to tackii'))) {
      starterCupUntouchedRef.current = false
      penEngine.cancelBlockJobs('draw-starter-1')
      const cleaned = blocksRef.current.filter((b) => b.id !== 'draw-starter-1')
      blocksRef.current = cleaned
      setBlocks(cleaned)
    }
    setText(next)
    pendingTextSyncRef.current = true
    window.clearTimeout(debounceTimersRef.current.text)
    debounceTimersRef.current.text = window.setTimeout(() => applyText(next), TEXT_SYNC_MS)
  }

  /** Click on written text: focus that paragraph in the letter textarea. */
  const handleFocusParagraph = useCallback((id: string) => {
    setSelectedBlockId(null)
    setLeftMode('write')
    const n = blocksRef.current.filter((b) => b.kind === 'handwriting' && !b.floating).findIndex((b) => b.id === id)
    const range = n >= 0 ? paragraphRange(textRef.current, n) : null
    if (!range) return
    setPanelHidden(false)
    setOpenPanel('text')
    requestAnimationFrame(() => {
      const ta = textAreaRef.current
      if (!ta) return
      ta.setSelectionRange(range.start, range.start)
      ta.focus()
      ta.setSelectionRange(range.start, range.end)
    })
  }, [])

  const handleReplayAll = () => {
    trackFeature('replay')
    setIsPaused(false)
    penEngine.setPaused(false)
    setSpeed(1)
    setReplayAllNonce((n) => n + 1)
  }

  /** Re-runs every flowing handwriting block after a letter-wide style change (debounced). */
  const rewriteAll = () => {
    window.clearTimeout(debounceTimersRef.current.rewrite)
    debounceTimersRef.current.rewrite = window.setTimeout(() => {
      for (const b of blocksRef.current) if (b.kind === 'handwriting' && !b.floating) runHandwritingBlock(b)
    }, 250)
  }

  const updateAllFlowing = (patch: Partial<HandwritingBlock>) => {
    lastNoteRef.current = null
    setBlocks((prev) => prev.map((b) => (b.kind === 'handwriting' && !b.floating ? { ...b, ...patch } : b)))
  }

  const handleHandChange = (patch: Partial<HandStyle>, regenerate: boolean) => {
    pushHistory(true)
    setHand((h) => ({ ...h, ...patch }))
    if (selectedFloatingNote) {
      handleUpdateFloatingNote(selectedFloatingNote.id, patch, regenerate)
      return
    }
    updateAllFlowing(regenerate ? { ...patch, status: 'queued' } : patch)
    if (regenerate) rewriteAll()
  }

  const handleApplyHandToAll = () => {
    pushHistory()
    const sourceHand = selectedFloatingNote
      ? { writer: selectedFloatingNote.writer, scale: selectedFloatingNote.scale, temperature: selectedFloatingNote.temperature }
      : hand
    setHand(sourceHand)
    setBlocks((prev) =>
      prev.map((b) => (b.kind === 'handwriting' ? { ...b, ...sourceHand, status: b.hidden ? b.status : 'queued' } : b))
    )
    window.clearTimeout(debounceTimersRef.current.rewrite)
    debounceTimersRef.current.rewrite = window.setTimeout(() => {
      for (const b of blocksRef.current) if (b.kind === 'handwriting' && !b.hidden) runHandwritingBlock(b)
    }, 100)
    toast('Applied style to all text')
  }

  const handleRandomizeHand = () => {
    trackFeature('random hand')
    const avail = FEATURED_WRITERS.filter((w) => engine.hand.writers.length === 0 || engine.hand.writers.includes(w.id))
    const basePool = (avail.length > 1 ? avail : FEATURED_WRITERS).map((w) => w.id)
    const cursivePool = isCursive ? basePool.filter((id) => CURSIVE_WRITER_IDS.includes(id)) : []
    const pool = cursivePool.length > 1 ? cursivePool : basePool
    const others = pool.filter((id) => id !== pillHand.writer)
    const pickPool = others.length ? others : pool
    const nextWriter = pickPool[Math.floor(Math.random() * pickPool.length)]
    setDiceTick((t) => t + 1)
    handleHandChange({ writer: nextWriter }, true)
  }

  const handleNewTake = () => {
    trackFeature('new take')
    pushHistory()
    if (selectedFloatingNote) {
      handleUpdateFloatingNote(selectedFloatingNote.id, { seed: newSeed() }, true)
      return
    }
    setBlocks((prev) => prev.map((b) => (b.kind === 'handwriting' && !b.floating ? { ...b, seed: newSeed(), status: 'queued' } : b)))
    rewriteAll()
  }

  // Ink, pen and stroke width restyle the selected floating text box / doodle, or else the main letter + new strokes.
  const handleSetInk = (color: string) => {
    pushHistory(true)
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { inkColor: color })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { inkColor: color })
    setActiveInk(color)
    updateAllFlowing({ inkColor: color })
  }

  const handleSetPen = (penType: PenType) => {
    pushHistory(true)
    const nibStyle = penType === 'fountain' ? 'fountain' : 'monoline'
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { penType, nibStyle })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { penType, nibStyle })
    setActivePenType(penType)
    updateAllFlowing({ penType, nibStyle })
  }

  const handleSetStrokeWidth = (w: number) => {
    pushHistory(true)
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { strokeWidth: w })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { strokeWidth: w })
    setStrokeWidth(w)
    updateAllFlowing({ strokeWidth: w })
  }

  const reflowBoxesForTemplate = (prevTpl: PaperTemplate, nextTpl: PaperTemplate, recolor: boolean) => {
    const move = (y: number) => {
      const k = pageAt(y, prevTpl)
      return pageTop(k, nextTpl) + Math.min(y - pageTop(k, prevTpl), nextTpl.height - 24)
    }
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.kind === 'freehand') {
          return { ...b, strokes: b.strokes.map((st) => st.map((v, i) => (i % 2 ? move(v) : Math.min(v, nextTpl.width - 8)))) }
        }
        if (b.kind === 'image') {
          const width = Math.min(b.width, nextTpl.width - 48)
          const height = Math.min(b.height, nextTpl.height - 48)
          const k = pageAt(b.y + b.height / 2, prevTpl)
          const top = pageTop(k, nextTpl)
          const y = Math.max(top + 16, Math.min(top + nextTpl.height - height - 16, move(b.y)))
          return { ...b, width, height, x: Math.max(16, Math.min(nextTpl.width - width - 16, b.x)), y }
        }
        const inkColor = recolor && b.inkColor === activeInk ? nextTpl.defaultInk : b.inkColor
        if (b.kind === 'handwriting' && !b.floating) return { ...b, inkColor }
        if (b.kind === 'handwriting') {
          const width = Math.min(b.width || 280, nextTpl.width - 48)
          const k = pageAt(b.y + 40, prevTpl)
          const top = pageTop(k, nextTpl)
          const y = Math.max(top + 16, Math.min(top + nextTpl.height - 96, move(b.y)))
          return { ...b, inkColor, width, x: Math.max(16, Math.min(nextTpl.width - width - 16, b.x)), y }
        }
        const width = Math.min(b.width, nextTpl.width - 48)
        const height = Math.min(b.height, nextTpl.height - 48)
        const k = pageAt(b.y + b.height / 2, prevTpl)
        const top = pageTop(k, nextTpl)
        const y = Math.max(top + 16, Math.min(top + nextTpl.height - height - 16, move(b.y)))
        return { ...b, inkColor, width, height, x: Math.max(16, Math.min(nextTpl.width - width - 16, b.x)), y }
      })
    )
  }

  const handleSelectTemplate = (nextId: PaperTemplateId) => {
    pushHistory()
    const prevTpl = template
    const nextTpl = PAPER_TEMPLATES[nextId]
    setCustomPaper(null)
    setTemplateId(nextId)
    setShowWaxSeal(Boolean(nextTpl.supportsWaxSeal))
    setShowStamp(Boolean(nextTpl.supportsStamp && nextId === 'postcard-airmail'))
    const recolor = !customPaper && activeInk.toLowerCase() === prevTpl.defaultInk.toLowerCase()
    if (recolor) setActiveInk(nextTpl.defaultInk)
    reflowBoxesForTemplate(prevTpl, nextTpl, recolor)
  }

  const handleUploadPaper = async (file: File) => {
    setCustomPaperLoading(true)
    try {
      const uploaded = await loadCustomPaperFile(file)
      const prevTpl = template
      const nextTpl = customTemplate(baseTemplate, uploaded)
      pushHistory()
      setCustomPaper(uploaded)
      setShowWaxSeal(false)
      setShowStamp(false)
      reflowBoxesForTemplate(prevTpl, nextTpl, false)
      toast(`Loaded "${uploaded.name}"`)
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't load this paper file.", 'error')
    } finally {
      setCustomPaperLoading(false)
    }
  }

  const handleClearCustomPaper = () => {
    if (!customPaper) return
    pushHistory()
    const prevTpl = template
    const nextTpl = PAPER_TEMPLATES[templateId]
    setCustomPaper(null)
    setShowWaxSeal(Boolean(nextTpl.supportsWaxSeal))
    setShowStamp(Boolean(nextTpl.supportsStamp && templateId === 'postcard-airmail'))
    reflowBoxesForTemplate(prevTpl, nextTpl, false)
  }

  /** Spawn new overlays (doodles, floating text notes, images) in an open spot on page k, away from existing text and items. */
  const findCenterSpot = (k: number, tpl: PaperTemplate, itemW: number, itemH: number) => {
    const top = pageTop(k, tpl)
    const pageBottom = top + tpl.height
    const area = {
      x: 16,
      y: top + 16,
      w: Math.max(itemW, tpl.width - 32),
      h: Math.max(itemH, tpl.height - 32),
    }
    const taken: Array<{ x: number; y: number; w: number; h: number }> = []
    for (const b of blocksRef.current) {
      if (b.hidden) continue
      if (b.kind === 'handwriting' && !b.floating) {
        const p = pages.blocks[b.id]
        if (p) {
          for (const box of p.boxes) {
            if (box.y + box.h > top && box.y < pageBottom) {
              taken.push({
                x: box.x + letterOffset.x,
                y: box.y + letterOffset.y,
                w: box.w,
                h: box.h,
              })
            }
          }
        }
      } else if (b.kind === 'drawing' || b.kind === 'image') {
        if (b.y + b.height > top && b.y < pageBottom) {
          taken.push({ x: b.x, y: b.y, w: b.width, h: b.height })
        }
      } else if (b.kind === 'handwriting' && b.floating) {
        const w = b.width || 280
        const h = Math.max(80, Math.ceil(b.text.length / 26) * 34 + 28)
        if (b.y + h > top && b.y < pageBottom) {
          taken.push({ x: b.x, y: b.y, w, h })
        }
      }
    }
    return findFreeSpot(itemW, itemH, area, taken)
  }

  const addDoodle = (prompt: string, at?: { x: number; y: number }) => {
    trackFeature('doodle')
    pushHistory()
    const spot = at ?? findCenterSpot(page, template, DOODLE, DOODLE)
    const block: DrawingBlock = { ...createDoodleBlock(spot.x, spot.y, prompt, activeInk, DOODLE), penType: activePenType }
    setBlocks((prev) => [...prev, block])
    setSelectedBlockId(block.id)
    setLeftMode('doodle')
    setTool('select')
    runDrawingBlock(block)
    return block
  }

  const handleDropDoodle = (x: number, y: number) => {
    addDoodle(DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)], { x, y })
    setPanelHidden(false)
    if (isPhone()) setOpenPanel('text')
  }

  const addTextNote = (noteText: string, at?: { x: number; y: number }) => {
    trackFeature('text box')
    pushHistory()
    const spot = at ?? findCenterSpot(page, template, 280, 96)
    const last = lastNoteRef.current ?? { ...hand, inkColor: activeInk, strokeWidth, penType: activePenType }
    const block: HandwritingBlock = {
      id: nextBlockId('note'),
      kind: 'handwriting',
      floating: true,
      role: 'paragraph',
      x: Math.round(Math.max(16, Math.min(template.width - 296, spot.x))),
      y: spot.y,
      width: 280,
      text: noteText,
      writer: last.writer,
      temperature: last.temperature,
      scale: last.scale,
      inkColor: last.inkColor,
      strokeWidth: last.strokeWidth,
      nibStyle: last.penType === 'fountain' ? 'fountain' : 'monoline',
      penType: last.penType,
      seed: newSeed(),
      items: [],
      status: 'idle',
    }
    setBlocks((prev) => [...prev, block])
    setSelectedBlockId(block.id)
    setLeftMode('write')
    setTool('select')
    runHandwritingBlock(block)
    requestAnimationFrame(() => {
      textAreaRef.current?.focus()
      textAreaRef.current?.select()
    })
    return block
  }

  const applyPageSnapshots = (nextSnapshots: PageSnapshot[], focusPage: number) => {
    pushHistory()
    window.clearTimeout(debounceTimersRef.current.text)
    const rebuilt = rebuildFromPages(nextSnapshots, blocksRef.current, template, letterStyleRef.current)
    rebuilt.removed.forEach((id) => penEngine.cancelBlockJobs(id))
    blocksRef.current = rebuilt.blocks
    setText(rebuilt.text)
    setBlocks(rebuilt.blocks)
    setMinPages(rebuilt.minPages)
    setSelectedBlockId(null)
    rebuilt.stale.forEach(runHandwritingBlock)
    const clampedFocus = Math.max(0, Math.min(nextSnapshots.length - 1, focusPage))
    setCurrentPage(clampedFocus)
    setScrollRequest((r) => ({ page: clampedFocus, nonce: (r?.nonce ?? 0) + 1 }))
  }

  const handleAddPage = (afterPage?: number) => {
    trackFeature('new page')
    if (afterPage == null) {
      pushHistory()
      const nextIdx = pageCount
      setMinPages((p) => Math.max(p, pageCount) + 1)
      setCurrentPage(nextIdx)
      setScrollRequest((r) => ({ page: nextIdx, nonce: (r?.nonce ?? 0) + 1 }))
      return
    }
    const snaps = snapshotPages(blocksRef.current, pages, template)
    const idx = Math.max(0, Math.min(snaps.length - 1, afterPage))
    snaps.splice(idx + 1, 0, { paragraphs: [], overlays: [] })
    applyPageSnapshots(snaps, idx + 1)
  }

  const handleDuplicatePage = (k: number) => {
    const snaps = snapshotPages(blocksRef.current, pages, template)
    if (k < 0 || k >= snaps.length) return
    snaps.splice(k + 1, 0, clonePageSnapshot(snaps[k]))
    applyPageSnapshots(snaps, k + 1)
    toast('Page duplicated')
  }

  const handleCopyPage = (k: number) => {
    const snaps = snapshotPages(blocksRef.current, pages, template)
    if (k < 0 || k >= snaps.length) return
    setCopiedPage(clonePageSnapshot(snaps[k]))
    toast('Page copied')
  }

  const handlePastePage = (afterPage: number) => {
    const clip = copiedPageRef.current
    if (!clip) return
    const snaps = snapshotPages(blocksRef.current, pages, template)
    const idx = Math.max(0, Math.min(snaps.length - 1, afterPage))
    snaps.splice(idx + 1, 0, clonePageSnapshot(clip))
    applyPageSnapshots(snaps, idx + 1)
    toast('Page pasted')
  }

  const handleReorderPage = (fromPage: number, toPage: number) => {
    const snaps = snapshotPages(blocksRef.current, pages, template)
    if (fromPage === toPage || fromPage < 0 || fromPage >= snaps.length || toPage < 0 || toPage >= snaps.length) return
    const [moved] = snaps.splice(fromPage, 1)
    snaps.splice(toPage, 0, moved)
    applyPageSnapshots(snaps, toPage)
  }

  const handleDeletePage = (k: number) => {
    const snaps = snapshotPages(blocksRef.current, pages, template)
    if (snaps.length <= 1 || k < 0 || k >= snaps.length) return
    snaps.splice(k, 1)
    applyPageSnapshots(snaps, Math.min(k, snaps.length - 1))
    toast('Page deleted')
  }

  const handleDropTextNote = (x: number, y: number) => {
    addTextNote("P.S. Don't forget!", { x, y })
    setPanelHidden(false)
    if (isPhone()) setOpenPanel('text')
  }

  const addImageFromFile = async (file: File, at?: { x: number; y: number }) => {
    try {
      const img = await loadPageImageFile(file)
      const maxSide = 220
      const scale = Math.min(1, maxSide / Math.max(img.width, img.height))
      const width = Math.max(80, Math.round(img.width * scale))
      const height = Math.max(80, Math.round(img.height * scale))
      const rawSpot = at ?? findCenterSpot(page, template, width, height)
      const targetPage = at ? pageAt(at.y + height / 2, template) : page
      const top = pageTop(targetPage, template)
      const x = Math.round(Math.max(16, Math.min(template.width - width - 16, rawSpot.x)))
      const y = Math.round(Math.max(top + 16, Math.min(top + template.height - height - 16, rawSpot.y)))
      const block: ImageBlock = {
        id: nextBlockId('img'),
        kind: 'image',
        x,
        y,
        width,
        height,
        naturalWidth: img.width,
        naturalHeight: img.height,
        name: img.name,
        dataUrl: img.dataUrl,
        opacity: 1,
      }
      trackFeature('image')
      pushHistory()
      setBlocks((prev) => [...prev, block])
      setSelectedBlockId(block.id)
      setLeftMode('write')
      setTool('select')
      toast(`Added "${img.name}"`)
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't load this image.", 'error')
    }
  }

  const replaceImageFromFile = async (blockId: string, file: File) => {
    try {
      const img = await loadPageImageFile(file)
      pushHistory()
      setBlocks((prev) =>
        prev.map((b) => {
          if (b.id !== blockId || b.kind !== 'image') return b
          const ratio = img.height / Math.max(1, img.width)
          const nextH = Math.max(60, Math.min(template.height - 32, Math.round(b.width * ratio)))
          return {
            ...b,
            name: img.name,
            dataUrl: img.dataUrl,
            naturalWidth: img.width,
            naturalHeight: img.height,
            height: nextH,
            crop: undefined,
          }
        })
      )
      toast(`Replaced with "${img.name}"`)
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't load this image.", 'error')
    }
  }

  const handleUpdateImage = (id: string, patch: Partial<ImageBlock>) => {
    setBlocks((prev) => prev.map((b) => (b.id === id && b.kind === 'image' ? { ...b, ...patch } : b)))
  }

  const handleUpdateFloatingNote = (id: string, patch: Partial<HandwritingBlock>, regenerate = false, delayMs = 240) => {
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === id && b.kind === 'handwriting' && b.floating
          ? { ...b, ...patch, ...(regenerate ? { status: 'queued' as const } : {}) }
          : b
      )
    )
    if (!regenerate) return
    window.clearTimeout(debounceTimersRef.current[id])
    debounceTimersRef.current[id] = window.setTimeout(() => {
      const b = blocksRef.current.find((x) => x.id === id)
      if (b && b.kind === 'handwriting' && b.floating) runHandwritingBlock(b)
    }, delayMs)
  }

  const handleImportDocument = async (file: File) => {
    try {
      const doc = await extractDocumentText(file)
      trackFeature('import')
      const imported = doc.text.slice(0, MAX_LETTER_CHARS)
      const nextBlocks = syncBlocksFromText(imported, [], letterStyleRef.current).blocks
      starterCupUntouchedRef.current = false
      pushHistory()
      setCustomTitle(doc.title)
      setMinPages(1)
      setLeftMode('write')
      loadLetter(imported, nextBlocks)
      if (doc.text.length > MAX_LETTER_CHARS) {
        toast(`Imported "${doc.title}" (first ${MAX_LETTER_CHARS.toLocaleString()} characters)`)
      } else {
        toast(`Imported "${doc.title}"`)
      }
    } catch (err) {
      toast(err instanceof Error ? err.message : "Couldn't import this document.", 'error')
    }
  }

  const handleSelectDrawingCandidate = (blockId: string, index: number) => {
    setIsPaused(false)
    penEngine.setPaused(false)
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || b.kind !== 'drawing') return b
        const chosen = b.candidates[index]
        return chosen?.points ? { ...b, selectedCandidateIndex: index, points: chosen.points } : b
      })
    )
    setRedrawBlockNonce((prev) => ({ ...prev, [blockId]: (prev[blockId] ?? 0) + 1 }))
  }

  const handleDeleteBlock = (id: string) => {
    if (id === 'draw-starter-1') starterCupUntouchedRef.current = false
    pushHistory()
    penEngine.cancelBlockJobs(id)
    window.clearTimeout(debounceTimersRef.current[id])
    setBlocks((prev) => prev.filter((b) => b.id !== id))
    setSelectedBlockId((cur) => (cur === id ? null : cur))
  }
  const handleStartMoveItems = (ids: string[]) => {
    pushHistory()
    if (ids.includes('draw-starter-1')) starterCupUntouchedRef.current = false
    const from = new Map(blocksRef.current.filter((b) => ids.includes(b.id)).map((b) => [b.id, b]))
    const letterFrom = letterOffset
    return (dx: number, dy: number) => {
      setBlocks((prev) =>
        prev.map((b) => {
          const s = from.get(b.id)
          return s && s.kind !== 'freehand' && b.kind !== 'freehand' ? { ...b, x: Math.round(s.x + dx), y: Math.round(s.y + dy) } : b
        })
      )
      if (ids.includes('__handwriting__')) {
        setLetterOffset((o) => ({ ...o, x: Math.round(letterFrom.x + dx), y: Math.round(letterFrom.y + dy) }))
      }
    }
  }

  const handleGroupItems = (ids: string[], groupId: string | undefined) => {
    pushHistory()
    setBlocks((prev) => prev.map((b) => (ids.includes(b.id) && b.kind !== 'freehand' ? { ...b, groupId } : b)))
    if (ids.includes('__handwriting__')) setLetterOffset((o) => ({ ...o, groupId }))
  }

  // The letter itself comes from the text field, so it is never copied or deleted from the canvas.
  const handleDeleteItems = (ids: string[]) => {
    const gone = blocksRef.current.filter((b) => ids.includes(b.id))
    if (!gone.length) return
    pushHistory()
    if (ids.includes('draw-starter-1')) starterCupUntouchedRef.current = false
    for (const b of gone) {
      penEngine.cancelBlockJobs(b.id)
      window.clearTimeout(debounceTimersRef.current[b.id])
    }
    setBlocks((prev) => prev.filter((b) => !ids.includes(b.id)))
  }
  const handleDeleteBlockRef = useRef(handleDeleteBlock)
  handleDeleteBlockRef.current = handleDeleteBlock

  const handleDuplicateItems = useCallback(
    (ids: string[]): string[] => {
      const copies = blocksRef.current.flatMap((src): Array<DrawingBlock | ImageBlock | HandwritingBlock> => {
        if (!ids.includes(src.id)) return []
        if (src.kind === 'drawing') {
          return [{ ...src, id: nextBlockId('draw'), x: src.x + 24, y: src.y + 24, candidates: src.candidates.map((c) => ({ ...c })) }]
        }
        if (src.kind === 'image') return [{ ...src, id: nextBlockId('img'), x: src.x + 24, y: src.y + 24 }]
        if (src.kind === 'handwriting' && src.floating) {
          return [{ ...src, id: nextBlockId('note'), x: src.x + 24, y: src.y + 24, items: src.items.map((it) => ({ ...it })) }]
        }
        return []
      })
      if (!copies.length) return []
      if (copies.length === 1) {
        const c = copies[0]
        const isNote = c.kind === 'handwriting'
        const top = pageTop(pageAt(c.y - 24 + (isNote ? 40 : c.height / 2), template), template)
        c.x = Math.min(template.width - (isNote ? Math.max(120, c.width || 280) : c.width) - 16, c.x)
        c.y = Math.min(top + template.height - (isNote ? 96 : c.height + 16), c.y)
      }
      pushHistory()
      setBlocks((prev) => [...prev, ...regroupCopies(copies)])
      return copies.map((c) => c.id)
    },
    [pushHistory, template]
  )

  const handleDuplicateBlock = useCallback(
    (id: string) => {
      const [copyId] = handleDuplicateItems([id])
      if (copyId) setSelectedBlockId(copyId)
    },
    [handleDuplicateItems]
  )

  const handleReorderBlock = useCallback(
    (id: string, to: 'front' | 'back' | 'up' | 'down') => {
      pushHistory()
      setBlocks((prev) => {
        const isFlowing = (b: LetterBlock) => b.kind === 'handwriting' && !b.floating
        type StackGroup = { id: string; blocks: LetterBlock[] }
        const groups: StackGroup[] = []
        let flowingGroup: StackGroup | null = null
        for (const b of prev) {
          if (isFlowing(b)) {
            if (!flowingGroup) {
              flowingGroup = { id: '__handwriting__', blocks: [] }
              groups.push(flowingGroup)
            }
            flowingGroup.blocks.push(b)
          } else {
            groups.push({ id: b.id, blocks: [b] })
          }
        }
        const idx = groups.findIndex((g) => g.id === id)
        if (idx < 0) return prev
        const next = [...groups]
        if (to === 'front') {
          const [g] = next.splice(idx, 1)
          next.push(g)
        } else if (to === 'back') {
          const [g] = next.splice(idx, 1)
          next.unshift(g)
        } else if (to === 'up' && idx < next.length - 1) {
          ;[next[idx], next[idx + 1]] = [next[idx + 1], next[idx]]
        } else if (to === 'down' && idx > 0) {
          ;[next[idx - 1], next[idx]] = [next[idx], next[idx - 1]]
        }
        return next.flatMap((g) => g.blocks)
      })
    },
    [pushHistory]
  )

  const handleReorderLayer = useCallback(
    (fromId: string, toTopDownIndex: number) => {
      pushHistory()
      setBlocks((prev) => {
        const isFlowing = (b: LetterBlock) => b.kind === 'handwriting' && !b.floating
        type StackGroup = { id: string; blocks: LetterBlock[] }
        const groups: StackGroup[] = []
        let flowingGroup: StackGroup | null = null
        for (const b of prev) {
          if (isFlowing(b)) {
            if (!flowingGroup) {
              flowingGroup = { id: '__handwriting__', blocks: [] }
              groups.push(flowingGroup)
            }
            flowingGroup.blocks.push(b)
          } else {
            groups.push({ id: b.id, blocks: [b] })
          }
        }
        const topDown = [...groups].reverse()
        const fromIdx = topDown.findIndex((g) => g.id === fromId)
        if (fromIdx < 0 || toTopDownIndex < 0 || toTopDownIndex >= topDown.length || fromIdx === toTopDownIndex) return prev
        const [moved] = topDown.splice(fromIdx, 1)
        topDown.splice(toTopDownIndex, 0, moved)
        return topDown.reverse().flatMap((g) => g.blocks)
      })
    },
    [pushHistory]
  )

  const handleToggleBlockHidden = useCallback(
    (id: string) => {
      pushHistory()
      setBlocks((prev) => {
        if (id === '__handwriting__') {
          const anyVisible = prev.some((b) => b.kind === 'handwriting' && !b.floating && !b.hidden)
          return prev.map((b) =>
            b.kind === 'handwriting' && !b.floating ? { ...b, hidden: anyVisible } : b
          )
        }
        return prev.map((b) => (b.id === id ? { ...b, hidden: !b.hidden } : b))
      })
    },
    [pushHistory]
  )

  const handleDuplicateBlockRef = useRef(handleDuplicateBlock)
  handleDuplicateBlockRef.current = handleDuplicateBlock
  const undoRef = useRef(handleUndo)
  undoRef.current = handleUndo
  const redoRef = useRef(handleRedo)
  redoRef.current = handleRedo
  const pageOpsRef = useRef({
    page,
    duplicatePage: handleDuplicatePage,
    copyPage: handleCopyPage,
    pastePage: handlePastePage,
  })
  pageOpsRef.current = {
    page,
    duplicatePage: handleDuplicatePage,
    copyPage: handleCopyPage,
    pastePage: handlePastePage,
  }

  // Esc exits Draw / deselects; Delete removes block; Arrows nudge; Ctrl/Cmd+Z/Y undo/redo; Ctrl/Cmd+D/C/V duplicate or copy/paste.
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      const mod = e.ctrlKey || e.metaKey
      const key = e.key.toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') {
        if (mod && !e.altKey && (key === 'z' || key === 'y') && document.activeElement === textAreaRef.current) {
          if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
          e.preventDefault()
          if (key === 'y' || e.shiftKey) redoRef.current()
          else undoRef.current()
        }
        return
      }
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
      if (e.key === 'Escape' && tool !== 'select') {
        setTool('select')
        return
      }
      if (e.key === 'Escape' && selectedBlockId) {
        setSelectedBlockId(null)
        return
      }
      const editableBlockId = selectedBlockId && selectedBlockId !== '__handwriting__' ? selectedBlockId : null
      if ((e.key === 'Delete' || e.key === 'Backspace') && editableBlockId) {
        e.preventDefault()
        handleDeleteBlockRef.current(editableBlockId)
        return
      }
      if (!mod && !e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
        const step = e.shiftKey ? 10 : 2
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0
        if (selectedBlockId === '__handwriting__') {
          e.preventDefault()
          pushHistory(true)
          setLetterOffset((o) => ({ ...o, x: Math.round(o.x + dx), y: Math.round(o.y + dy) }))
          return
        }
        if (editableBlockId) {
          const target = blocksRef.current.find((b) => b.id === editableBlockId)
          if (target && (target.kind === 'drawing' || target.kind === 'image' || (target.kind === 'handwriting' && target.floating))) {
            e.preventDefault()
            pushHistory(true)
            if (target.id === 'draw-starter-1') starterCupUntouchedRef.current = false
            setBlocks((prev) =>
              prev.map((b) =>
                b.id === editableBlockId && (b.kind === 'drawing' || b.kind === 'image' || (b.kind === 'handwriting' && b.floating))
                  ? { ...b, x: Math.round(b.x + dx), y: Math.round(b.y + dy) }
                  : b
              )
            )
            return
          }
        }
      }
      if (!mod || e.altKey) return
      if (key === 'z') {
        e.preventDefault()
        if (e.shiftKey) redoRef.current()
        else undoRef.current()
      } else if (key === 'y') {
        e.preventDefault()
        redoRef.current()
      } else if (key === 'd') {
        e.preventDefault()
        if (editableBlockId) handleDuplicateBlockRef.current(editableBlockId)
        else if (selectedBlockId !== '__handwriting__') pageOpsRef.current.duplicatePage(pageOpsRef.current.page)
      } else if (key === 'c' && !editableBlockId && selectedBlockId !== '__handwriting__') {
        if (window.getSelection()?.toString()) return
        e.preventDefault()
        pageOpsRef.current.copyPage(pageOpsRef.current.page)
      } else if (key === 'v' && !editableBlockId && selectedBlockId !== '__handwriting__' && copiedPageRef.current) {
        e.preventDefault()
        pageOpsRef.current.pastePage(pageOpsRef.current.page)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedBlockId, tool, pushHistory])

  const handleUpdatePosition = useCallback((id: string, x: number, y: number) => {
    if (id === 'draw-starter-1') starterCupUntouchedRef.current = false
    setBlocks((prev) =>
      prev.map((b) =>
        b.id === id && (b.kind === 'drawing' || b.kind === 'image' || (b.kind === 'handwriting' && b.floating)) ? { ...b, x, y } : b
      )
    )
  }, [])

  const handleUpdateSize = useCallback((id: string, width: number, height?: number) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b
        if (b.kind === 'drawing' || b.kind === 'image') return { ...b, width, height: height ?? b.height }
        if (b.kind === 'handwriting' && b.floating) return { ...b, width }
        return b
      })
    )
  }, [])

  const handleUpdateRotation = useCallback((id: string, rotation: number) => {
    setBlocks((prev) => prev.map((b) => (b.id === id && b.kind !== 'freehand' ? { ...b, rotation } : b)))
  }, [])

  // A text box whose text was cleared shows nothing, and goes away once deselected.
  useEffect(() => {
    const gone = (b: LetterBlock) => b.id !== selectedBlockId && b.kind === 'handwriting' && b.floating && !b.text.trim()
    if (blocks.some(gone)) setBlocks((prev) => prev.filter((b) => !gone(b)))
  }, [blocks, selectedBlockId])

  const handleSelectBlock = useCallback((id: string | null) => {
    setSelectedBlockId(id)
    if (!id) return
    const target = blocksRef.current.find((b) => b.id === id)
    if (target?.kind === 'drawing') setLeftMode('doodle')
    else if (target?.kind === 'image' || (target?.kind === 'handwriting' && target.floating)) setLeftMode('write')
  }, [])

  const handleUpdateDrawing = (id: string, patch: Partial<DrawingBlock>, regenerate = false, liveTune = false) => {
    if (id === 'draw-starter-1') starterCupUntouchedRef.current = false
    if (regenerate || liveTune) {
      pushHistory(true)
    }
    let latest: DrawingBlock | null = null
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id || b.kind !== 'drawing') return b
        latest = { ...b, ...patch }
        return latest
      })
    )
    if (liveTune && latest) {
      penEngine.updateLiveTune((latest as DrawingBlock).guidance, (latest as DrawingBlock).inkDensity)
      return
    }
    if (!regenerate) return
    window.clearTimeout(debounceTimersRef.current[id])
    debounceTimersRef.current[id] = window.setTimeout(() => {
      const b = blocksRef.current.find((x) => x.id === id)
      if (b && b.kind === 'drawing') runDrawingBlock(b)
    }, 60)
  }

  const handleResetSample = () => {
    pushHistory()
    starterCupUntouchedRef.current = !isCursive
    setIsSharedView(false)
    if (window.location.hash.startsWith('#letter=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    setIsPaused(false)
    penEngine.setPaused(false)
    setCustomTitle(null)
    setMinPages(1)
    setLetterOffset({ x: 0, y: 0 })
    setLeftMode('write')
    const resetText = isCursive ? CURSIVE_SAMPLE : SAMPLE_LETTER
    loadLetter(
      resetText,
      isCursive
        ? syncBlocksFromText(resetText, [], letterStyleRef.current).blocks
        : [
            ...syncBlocksFromText(resetText, [], letterStyleRef.current).blocks,
            { ...STARTER_DOODLE },
          ]
    )
  }

  const handleClearLetter = () => {
    pushHistory()
    starterCupUntouchedRef.current = false
    setCustomTitle(null)
    setMinPages(1)
    setLetterOffset({ x: 0, y: 0 })
    setLeftMode('write')
    setPanelHidden(false)
    loadLetter('', [])
    textAreaRef.current?.focus()
  }

  const handleAddFreehandStroke = (points: number[]) => {
    trackFeature('draw')
    pushHistory()
    setBlocks((prev) => addFreehandStroke(prev, points, activeInk, activePenType))
  }

  const handleEraseAt = (x: number, y: number, radius: number) => {
    pushHistory(true)
    setBlocks((prev) => eraseFreehandAt(prev, x, y, radius))
  }

  /** Wait for pending generation to finish and snap playback to complete so exports contain every stroke. */
  const waitForWritingComplete = async () => {
    setIsPaused(false)
    penEngine.setPaused(false)
    setSpeed('instant')
    const start = performance.now()
    while (performance.now() - start < 45000) {
      if (!pendingTextSyncRef.current && !blocksRef.current.some(isPending)) break
      await new Promise((r) => window.setTimeout(r, 80))
    }
    await new Promise<void>((r) => requestAnimationFrame(() => requestAnimationFrame(() => r())))
  }

  /** Runs an export with the live SVG, then toasts the result. Rethrows so DownloadDialog can roll back. */
  const exportWithToast = async (name: string, job: (svg: SVGSVGElement) => void | Promise<void>) => {
    try {
      if (!svgRef.current) throw new Error('Letter not ready')
      await job(svgRef.current)
      toast(`Downloaded ${name}`)
    } catch (err) {
      if ((err as { name?: string } | null)?.name !== 'AbortError') {
        toast(`Couldn't save the ${name}. Try again.`, 'error')
      }
      throw err
    }
  }

  // Not template.name: an uploaded paper is named after the visitor's file.
  useToolChoices({
    hand: writerMeta(hand.writer).name,
    pen: PEN_OPTIONS.find((o) => o.value === activePenType)?.label ?? activePenType,
    ink: inkName(activeInk),
    paper: customPaper ? 'Uploaded' : PAPER_TEMPLATES[templateId].name,
  })

  const wordCount = countWords(text)
  const docTitle = customTitle !== null ? customTitle : DEFAULT_DOC_TITLE
  const base = sanitizeDownloadName(docTitle, 'tackii-letter')
  const pageSuffix = (k: number) => (pageCount > 1 ? `-p${k + 1}` : '')
  const allPages = Array.from({ length: pageCount }, (_, k) => k)
  const scope = (opts?: DownloadOptions) => (opts?.pages === 'current' ? [page] : allPages)

  useEffect(() => {
    // Never the letter's own title: Google Analytics sends the tab title with its events.
    document.title = isCursive ? CURSIVE_SEO_TITLE : DEFAULT_SEO_TITLE
  }, [isCursive])

  const handleExportPng = (opts?: DownloadOptions) => {
    const list = scope(opts)
    return exportWithToast(list.length > 1 ? `${list.length} PNGs` : 'PNG', async (svg) => {
      setExporting('png')
      try {
        await waitForWritingComplete()
        // shortcut: one download per page (no zip library); browsers may ask once to allow multiple downloads.
        for (const k of list) {
          await exportLetterAsPng(svg, template.width, template.height, `${base}${pageSuffix(k)}.png`, opts?.pixels, pageTop(k, template))
          if (list.length > 1) await new Promise((r) => setTimeout(r, 300))
        }
      } finally {
        setExporting(null)
      }
    })
  }

  const handleExportPdf = (opts?: DownloadOptions) =>
    exportWithToast('PDF', async (svg) => {
      setExporting('pdf')
      try {
        await waitForWritingComplete()
        const list = scope(opts)
        const name = list.length === 1 && pageCount > 1 ? `${base}${pageSuffix(list[0])}.pdf` : `${base}.pdf`
        await exportLetterAsPdf(svg, template.width, template.height, template.paperColor, name, opts?.pixels, list.map((k) => pageTop(k, template)))
      } finally {
        setExporting(null)
      }
    })

  const handleExportSvg = () =>
    exportWithToast('SVG', async (svg) => {
      setExporting('svg')
      try {
        await waitForWritingComplete()
        await exportLetterAsSvg(svg, template.width, template.height, `${base}${pageSuffix(page)}.svg`, pageTop(page, template))
      } finally {
        setExporting(null)
      }
    })

  const handleExportVideo = () =>
    exportWithToast('video', async (svg) => {
      const ac = new AbortController()
      exportAbortRef.current = ac
      setExporting('video')
      setVideoProgress(0)
      try {
        await waitForWritingComplete()
        if (ac.signal.aborted) throw new DOMException('Aborted', 'AbortError')
        await exportLetterAsVideo({
          svgEl: svg,
          template,
          blocks: blocksRef.current,
          pages,
          letterOffset,
          name: base,
          signal: ac.signal,
          onProgress: (pct) => setVideoProgress(pct),
        })
      } finally {
        if (exportAbortRef.current === ac) exportAbortRef.current = null
        setExporting(null)
        setVideoProgress(null)
      }
    })

  const handleCancelExport = () => {
    exportAbortRef.current?.abort()
  }

  const [shareUrl, setShareUrl] = useState('')
  const handleCopyShareLink = async (env?: ShareEnvelope) => {
    trackFeature('share link')
    const payload: SharedLetterPayload = serializeLetterPayload(templateId, showWaxSeal, showStamp, blocks, letterOffset, minPages)
    if (env?.to) payload.to = env.to.slice(0, 40)
    if (env?.from) payload.fr = env.from.slice(0, 40)
    if (env) payload.sl = env.seal
    const hash = await encodeLetterToHash(payload)
    // Copy only: leaving the editor's own address alone keeps a refresh in the editor, not the recipient view.
    const link = window.location.origin + window.location.pathname + hash
    setShareUrl(link)
    try {
      await navigator.clipboard.writeText(link)
      toast('Link copied')
    } catch {
      // Clipboard may be unavailable in non-secure contexts; fall back to showing the link in the address bar.
      window.history.replaceState(null, '', hash)
      toast("Couldn't copy. The link is in the address bar.", 'error')
    }
    setShareCopied(true)
    window.setTimeout(() => setShareCopied(false), 2600)
  }

  const handleOpenEnvelopeWatch = () => {
    setEnvelopeOpen(false)
    setIsPaused(false)
    penEngine.setPaused(false)
    setSpeed(1)
    setReplayAllNonce((n) => n + 1)
  }

  const handleOpenEnvelopeInstant = () => {
    setEnvelopeOpen(false)
    setIsPaused(false)
    penEngine.setPaused(false)
    setSpeed('instant')
  }

  const handleStartOwnLetter = useCallback(async () => {
    for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
    window.clearTimeout(debounceTimersRef.current.text)
    window.clearTimeout(debounceTimersRef.current.rewrite)
    setIsSharedView(false)
    setEnvelopeOpen(false)
    setEnvelopeInfo(null)
    setIsPaused(false)
    penEngine.setPaused(false)
    if (window.location.hash.startsWith('#letter=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    await openEditor()
    setDraftReady(true)
  }, [openEditor])

  void historyTick
  const canUndo = undoStackRef.current.length > 0
  const canRedo = redoStackRef.current.length > 0
  const doodleBlocks = blocks.filter((b): b is DrawingBlock => b.kind === 'drawing' && !b.hidden)
  const isWriting = blocks.some(
    (b) =>
      b.kind === 'handwriting' &&
      !b.hidden &&
      b.text.trim().length > 0 &&
      (b.status === 'generating' || ((b.status === 'queued' || b.status === 'idle') && b.items.length === 0))
  )

  const unsupportedChars = useMemo(
    () => toPenText(selectedFloatingNote ? selectedFloatingNote.text : text).unsupported,
    [selectedFloatingNote, text]
  )
  const hasLocalMedia = useMemo(
    () => Boolean(customPaper) || blocks.some((b) => b.kind === 'image' && !b.hidden),
    [blocks, customPaper]
  )
  const pillHand: HandStyle = selectedFloatingNote
    ? { writer: selectedFloatingNote.writer, scale: selectedFloatingNote.scale, temperature: selectedFloatingNote.temperature }
    : hand
  const pillInk = selectedOverlay ? selectedOverlay.inkColor : activeInk
  const pillPen = selectedOverlay ? (selectedOverlay.penType ?? (selectedOverlay.nibStyle === 'monoline' ? 'gel' : 'fountain')) : activePenType
  const pillStroke = selectedOverlay ? selectedOverlay.strokeWidth : strokeWidth
  const panelProps = (id: PanelId) => ({
    open: openPanel === id,
    onOpenChange: (o: boolean) => (o ? setOpenPanel(id) : closePanel(id)),
  })
  /** Close a phone sheet, unless another one has taken its place. */
  const closePanel = (id: PanelId) => setOpenPanel((p) => (p === id ? null : p))
  const dockItems: DockItem<PanelId>[] = [
    { label: 'Write', icon: TextCursorInput, panels: [{ value: 'text', label: 'Text' }] },
    {
      label: 'Style',
      shared: true,
      icon: Signature,
      panels: [
        { value: 'hand', label: 'Hand' },
        { value: 'pen', label: 'Pen' },
        { value: 'size', label: 'Size' },
        { value: 'neat', label: 'Neat' },
      ],
    },
    { label: 'Ink', shared: true, icon: Droplet, dot: pillInk, panels: [{ value: 'ink', label: 'Ink' }] },
    { label: 'Paper', icon: StickyNote, panels: [{ value: 'paper', label: 'Paper' }] },
    { label: 'Add', icon: CirclePlus, panels: [{ value: 'add', label: 'Add' }] },
  ]
  const pill = (label: string, value: ReactNode) => (
    <>
      <span className="ed-pill-label">{label}</span>
      <span className="ed-pill-value">{value}</span>
      <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" />
    </>
  )
  const doodlePanel = (
    <DoodlePanel
      block={selectedDoodle}
      drawState={engine.draw}
      pageLabel={`page ${page + 1}`}
      onAdd={(prompt) => addDoodle(prompt)}
      onUpdateDrawing={handleUpdateDrawing}
      onSelectDrawingCandidate={handleSelectDrawingCandidate}
    />
  )
  const drawTools = (
    <ChipTrack
      label="Drawing tool"
      className="ed-draw-tools"
      value={tool}
      options={[
        { value: 'pen', label: <span className="ed-tool-label"><PenLine size={14} aria-hidden="true" />Pen</span> },
        { value: 'eraser', label: <span className="ed-tool-label"><Eraser size={14} aria-hidden="true" />Eraser</span> },
      ]}
      onChange={setTool}
    />
  )
  const drawToggle = (
    <button
      type="button"
      className="ed-draw"
      aria-pressed={tool !== 'select'}
      onClick={() => setTool((t) => (t === 'select' ? 'pen' : 'select'))}
    >
      <PenLine size={15} aria-hidden="true" />
      <span>Draw</span>
    </button>
  )

  if (isSharedView) {
    return (
      <div className="app-shell">
        <RecipientView
          active
          onStartOwnLetter={() => void handleStartOwnLetter()}
          to={envelopeInfo?.to}
          from={envelopeInfo?.from}
          sealColor={sealHex(envelopeInfo)}
          onWatchAgain={handleReplayAll}
          onSaveImage={() => void handleExportPng({ size: 'large', pixels: 2400, pages: 'all' }).catch(() => {})}
        >
          <LetterCanvas
            readOnly
            svgRef={svgRef}
            template={template}
            customPaperUrl={customPaper?.dataUrl ?? null}
            blocks={blocks}
            pages={pages}
            selectedBlockId={null}
            letterOffset={letterOffset}
            showWaxSeal={showWaxSeal}
            showStamp={showStamp}
            isPaused={isPaused}
            speed={speed}
            replayAllNonce={replayAllNonce}
            redrawBlockNonce={redrawBlockNonce}
          />
        </RecipientView>
        <ToastStack />
        <EnvelopeModal
          open={envelopeOpen}
          to={envelopeInfo?.to}
          from={envelopeInfo?.from}
          sealColor={sealHex(envelopeInfo)}
          onOpenWatch={handleOpenEnvelopeWatch}
          onSkipInstant={handleOpenEnvelopeInstant}
        />
      </div>
    )
  }

  const hasStaticGuide = typeof document !== 'undefined' && Boolean(document.getElementById('guide-static'))
  const EditorWrap = isCursive ? 'div' : 'main'
  return (
    <div className="app-shell">
      {!isCursive && <SiteHeader />}

      <EditorWrap id={isCursive ? undefined : 'main'} className="ed-page">
        <section className="ed-hero" aria-labelledby="ed-hero-title">
          <h1 id="ed-hero-title" className="ed-hero-title">
            {isCursive ? (
              <>
                Cursive generator: turn typed text into <span className="ed-hero-hand">cursive</span>
              </>
            ) : (
              <>
                Text to handwriting: turn typed words into a <HeroHandwritten /> letter
              </>
            )}
          </h1>
          <p className="ed-hero-lede">
            {isCursive
              ? 'Write connected cursive letters, cards, and notes stroke by stroke. Choose flowing script hands, fountain or gel nibs, and export PNG, PDF, or single-line SVG.'
              : 'Write notes, cards, or letters on the left, and add pen doodles or images on the same page.'}
          </p>
        </section>

        <section className="ed-card" aria-label="Letter editor">
          <input
            ref={docInputRef}
            type="file"
            aria-label="Import document (.txt, .md, .docx)"
            accept=".txt,.md,.docx,text/plain,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            className="dlg-sr"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void handleImportDocument(file)
            }}
          />
          <input
            ref={imageInputRef}
            type="file"
            aria-label="Upload page image"
            accept="image/png,image/jpeg,image/webp,image/gif"
            className="dlg-sr"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (!file) return
              const pending = pendingImageTargetRef.current
              if (pending.mode === 'replace') void replaceImageFromFile(pending.blockId, file)
              else void addImageFromFile(file, pending.at)
            }}
          />
          <Dock open={openPanel} onOpen={setOpenPanel} items={dockItems}>
          <TopBar
            title={docTitle}
            onTitleChange={(next) => {
              editedRef.current = true
              setCustomTitle(next.trim() ? next.trim() : null)
            }}
            pageCount={pageCount}
            wordCount={wordCount}
            exporting={exporting}
            videoProgress={videoProgress}
            onImportDoc={() => docInputRef.current?.click()}
            onReplayAll={handleReplayAll}
            onOpenDownload={() => setDownloadOpen(true)}
            onOpenShare={() => setShareOpen(true)}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
          />

          <div className="ed-body" data-panel={panelHidden ? 'hidden' : undefined}>
            <SheetPanel open={openPanel === 'text'} label="Text" onClose={() => closePanel('text')}>
            <section className="ed-text" aria-label="Letter text">
              <div className="ed-toolbar">
                <SidePanelToggle hidden={panelHidden} onChange={setPanelHidden} />
                <ToolButton
                  label="Undo (Ctrl+Z)"
                  icon={<Undo2 size={17} strokeWidth={1.8} />}
                  aria-pressed={undefined}
                  disabled={!canUndo}
                  onClick={handleUndo}
                />
                <ToolButton
                  label="Redo (Ctrl+Y)"
                  icon={<Redo2 size={17} strokeWidth={1.8} />}
                  aria-pressed={undefined}
                  disabled={!canRedo}
                  onClick={handleRedo}
                />
                <div className="ed-toolbar-actions">
                  <button
                    type="button"
                    className="ed-doodle-btn"
                    draggable
                    title="Click to add a free-draggable text note, or drag it onto a page"
                    onClick={() => addTextNote('New text note')}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(TEXT_NOTE_DRAG_TYPE, '1')
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                  >
                    <Type size={14} aria-hidden="true" />
                    Text
                  </button>
                  <button
                    type="button"
                    className="ed-doodle-btn"
                    title="Upload an image (PNG, JPG, WEBP) onto a page"
                    onClick={() => {
                      pendingImageTargetRef.current = { mode: 'add' }
                      imageInputRef.current?.click()
                    }}
                  >
                    <ImagePlus size={14} aria-hidden="true" />
                    Image
                  </button>
                  <button
                    type="button"
                    className="ed-doodle-btn is-accent"
                    draggable
                    aria-pressed={leftMode === 'doodle'}
                    title="Open Doodle Pad, or drag onto a page"
                    onClick={() => {
                      setPanelHidden(false)
                      if (leftMode === 'doodle' && !selectedDoodle && !panelHidden) {
                        setLeftMode('write')
                      } else {
                        if (selectedFloatingNote || selectedImage) setSelectedBlockId(null)
                        setLeftMode('doodle')
                        void penEngine.ensureDrawReady()
                      }
                    }}
                    onDragStart={(e) => {
                      e.dataTransfer.setData(DOODLE_DRAG_TYPE, '1')
                      e.dataTransfer.effectAllowed = 'copy'
                    }}
                  >
                    <Sparkles size={14} aria-hidden="true" />
                    Doodle
                  </button>
                </div>
              </div>

              <div className="ed-mode-tabs" role="tablist" aria-label="Left pane mode">
                <button
                  type="button"
                  role="tab"
                  className="ed-mode-tab"
                  aria-selected={leftMode === 'write'}
                  onClick={() => {
                    if (selectedDoodle) setSelectedBlockId(null)
                    setLeftMode('write')
                  }}
                >
                  Write
                </button>
                <button
                  type="button"
                  role="tab"
                  className="ed-mode-tab"
                  aria-selected={leftMode === 'doodle'}
                  onClick={() => {
                    if (selectedFloatingNote || selectedImage) setSelectedBlockId(null)
                    setLeftMode('doodle')
                    void penEngine.ensureDrawReady()
                  }}
                >
                  <Sparkles size={12} aria-hidden="true" />
                  Doodle Pad{doodleBlocks.length ? ` (${doodleBlocks.length})` : ''}
                </button>
              </div>

              {leftMode === 'doodle' ? (
                <>
                  {selectedDoodle && (
                    <div className="ed-elem-bar">
                      <span className="ed-elem-badge">
                        <Sparkles size={13} aria-hidden="true" />
                        <span>Doodle</span>
                      </span>
                      <div className="ed-elem-actions">
                        <button
                          type="button"
                          className="ed-elem-action"
                          onClick={() => {
                            setSelectedBlockId(null)
                            setLeftMode('write')
                          }}
                          title="Back to full letter text"
                        >
                          <ArrowLeft size={13} aria-hidden="true" />
                          Letter
                        </button>
                        <button
                          type="button"
                          className="ed-elem-icon"
                          onClick={() => handleUpdateDrawing(selectedDoodle.id, { seed: newSeed() }, true)}
                          title="Redraw doodle"
                          aria-label="Redraw doodle"
                        >
                          <RotateCw size={14} aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          className="ed-elem-icon is-danger"
                          onClick={() => handleDeleteBlock(selectedDoodle.id)}
                          title="Delete doodle"
                          aria-label="Delete doodle"
                        >
                          <Trash2 size={14} aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  )}
                  {doodleBlocks.length > 0 && (
                    <div className="ed-doodle-chips" aria-label="Doodles on this letter">
                      {doodleBlocks.map((b) => (
                        <button
                          key={b.id}
                          type="button"
                          className="ed-doodle-chip"
                          aria-pressed={selectedDoodle?.id === b.id}
                          onClick={() => setSelectedBlockId(b.id)}
                        >
                          {b.prompt || 'Doodle'}
                        </button>
                      ))}
                      <button
                        type="button"
                        className="ed-doodle-chip"
                        aria-pressed={!selectedDoodle}
                        onClick={() => setSelectedBlockId(null)}
                      >
                        + New doodle
                      </button>
                    </div>
                  )}
                  <div className="ed-elem-panel">{doodlePanel}</div>
                </>
              ) : selectedFloatingNote ? (
                <>
                  <div className="ed-elem-bar">
                    <span className="ed-elem-badge">
                      <Type size={13} aria-hidden="true" />
                      <span>Text note</span>
                    </span>
                    <div className="ed-elem-actions">
                      <button
                        type="button"
                        className="ed-elem-action"
                        onClick={() => setSelectedBlockId(null)}
                        title="Back to full letter text"
                      >
                        <ArrowLeft size={13} aria-hidden="true" />
                        Letter
                      </button>
                      <button
                        type="button"
                        className="ed-elem-icon"
                        onClick={() => {
                          pushHistory()
                          handleUpdateFloatingNote(selectedFloatingNote.id, { seed: newSeed() }, true, 0)
                        }}
                        title="Rewrite this text note"
                        aria-label="Rewrite this text note"
                      >
                        <RotateCw size={14} aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="ed-elem-icon is-danger"
                        onClick={() => handleDeleteBlock(selectedFloatingNote.id)}
                        title="Delete text note"
                        aria-label="Delete text note"
                      >
                        <Trash2 size={14} aria-hidden="true" />
                      </button>
                    </div>
                  </div>
                  <label htmlFor="ed-textarea" className="dlg-sr">
                    Selected text note words
                  </label>
                  <textarea
                    id="ed-textarea"
                    ref={textAreaRef}
                    className="ed-textarea"
                    value={selectedFloatingNote.text}
                    maxLength={400}
                    spellCheck
                    placeholder="Type words for this text note…"
                onChange={(e) => {
                  const now = performance.now()
                  if (now - lastTextHistoryAtRef.current > 1000) pushHistory()
                  lastTextHistoryAtRef.current = now
                  handleUpdateFloatingNote(selectedFloatingNote.id, { text: e.target.value }, true, TEXT_SYNC_MS)
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                    e.preventDefault()
                    const el = e.currentTarget
                    const cur = selectedFloatingNote.text
                    const start = el.selectionStart ?? cur.length
                    const end = el.selectionEnd ?? start
                    const next = `${cur.slice(0, start)}    ${cur.slice(end)}`
                    handleUpdateFloatingNote(selectedFloatingNote.id, { text: next }, true, TEXT_SYNC_MS)
                    requestAnimationFrame(() => {
                      el.setSelectionRange(start + 4, start + 4)
                    })
                  }
                }}
              />
            </>
          ) : selectedImage ? (
            <>
              <div className="ed-elem-bar">
                <span className="ed-elem-badge">
                  <ImagePlus size={13} aria-hidden="true" />
                  <span>Image</span>
                </span>
                <div className="ed-elem-actions">
                  <button
                    type="button"
                    className="ed-elem-action"
                    onClick={() => setSelectedBlockId(null)}
                    title="Back to full letter text"
                  >
                    <ArrowLeft size={13} aria-hidden="true" />
                    Letter
                  </button>
                  <button
                    type="button"
                    className="ed-elem-icon"
                    onClick={() => handleDuplicateBlock(selectedImage.id)}
                    title="Duplicate image"
                    aria-label="Duplicate image"
                  >
                    <Copy size={14} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    className="ed-elem-icon is-danger"
                    onClick={() => handleDeleteBlock(selectedImage.id)}
                    title="Delete image"
                    aria-label="Delete image"
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </div>
              </div>
              <div className="ed-elem-panel">
                <div className="ed-image-inspector">
                  <div className="ed-image-preview">
                    <img src={selectedImage.dataUrl} alt={selectedImage.name} />
                  </div>
                  <p className="ed-image-name">{selectedImage.name}</p>
                  <div className="ed-image-field">
                    <label htmlFor="ed-image-opacity">
                      <span>Opacity</span>
                      <span>{Math.round((selectedImage.opacity ?? 1) * 100)}%</span>
                    </label>
                    <input
                      id="ed-image-opacity"
                      type="range"
                      min={20}
                      max={100}
                      value={Math.round((selectedImage.opacity ?? 1) * 100)}
                      onPointerDown={() => pushHistory(true)}
                      onChange={(e) => handleUpdateImage(selectedImage.id, { opacity: Number(e.target.value) / 100 })}
                    />
                  </div>
                  <div className="ed-image-actions">
                    <button
                      type="button"
                      className="ed-elem-action"
                      onClick={() => {
                        pendingImageTargetRef.current = { mode: 'replace', blockId: selectedImage.id }
                        imageInputRef.current?.click()
                      }}
                    >
                      <ImagePlus size={13} aria-hidden="true" />
                      Replace image
                    </button>
                  </div>
                  <p className="ri-muted">Drag corners to resize, pull side pills to crop, or double-click to adjust framing.</p>
                </div>
              </div>
            </>
          ) : (
                <>
                  <label htmlFor="ed-textarea" className="dlg-sr">
                    Letter text. Leave a blank line between paragraphs.
                  </label>
                  <textarea
                    id="ed-textarea"
                    ref={textAreaRef}
                    className="ed-textarea"
                    value={text}
                    maxLength={MAX_LETTER_CHARS}
                    spellCheck
                    placeholder={'Dear Clara,\n\nType or paste your letter here. Leave a blank line between paragraphs.'}
                    onFocus={() => {
                      tabEscapedRef.current = false
                    }}
                    onMouseDown={() => {
                      tabEscapedRef.current = false
                    }}
                    onBlur={() => {
                      // Leaving the box means done typing: catch up now, so Share, pages and downloads see every word.
                      if (!pendingTextSyncRef.current) return
                      window.clearTimeout(debounceTimersRef.current.text)
                      applyText(textRef.current)
                    }}
                    onPaste={(e) => {
                      const pasted = e.clipboardData?.getData('text/plain') ?? ''
                      if (!pasted) return
                      const el = e.currentTarget
                      const start = el.selectionStart ?? text.length
                      const end = el.selectionEnd ?? start
                      const totalLen = text.length - (end - start) + pasted.length
                      if (totalLen > MAX_LETTER_CHARS) {
                        toast(`Letters can be up to ${MAX_LETTER_CHARS.toLocaleString()} characters. Extra text was cut.`)
                      }
                    }}
                    onChange={(e) => handleTextChange(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        tabEscapedRef.current = true
                        return
                      }
                      if (e.key === 'Tab' && !e.ctrlKey && !e.metaKey && !e.altKey) {
                        if (tabEscapedRef.current) {
                          tabEscapedRef.current = false
                          return
                        }
                        if (e.shiftKey) return
                        e.preventDefault()
                        const el = e.currentTarget
                        const start = el.selectionStart ?? text.length
                        const end = el.selectionEnd ?? start
                        const next = `${text.slice(0, start)}    ${text.slice(end)}`
                        handleTextChange(next)
                        requestAnimationFrame(() => {
                          el.setSelectionRange(start + 4, start + 4)
                        })
                      } else if (e.key.length === 1 || e.key === 'Backspace' || e.key === 'Delete' || e.key === 'Enter') {
                        tabEscapedRef.current = false
                      }
                    }}
                  />
                </>
              )}

              {unsupportedChars.length > 0 && (
                <div className="ed-pen-warn" role="status">
                  The pen cannot write {unsupportedChars.slice(0, 6).join(' ')}
                  {unsupportedChars.length > 6 ? '…' : ''} yet, so those characters are left out.
                </div>
              )}

              <footer className="ed-text-foot">
                <span className="ed-text-foot-left">
                  <span>
                    {selectedFloatingNote
                      ? `${countWords(selectedFloatingNote.text).toLocaleString()} words in note · ${wordCount.toLocaleString()} in letter`
                      : `${wordCount.toLocaleString()} words · ${text.length.toLocaleString()} characters${text.length >= MAX_LETTER_CHARS ? ' (limit reached)' : ''}`}
                  </span>
                  {isWriting && (
                    <span className="ed-writing-status" role="status" aria-live="polite">
                      <span className="ed-writing-dot" aria-hidden="true" />
                      Writing…
                    </span>
                  )}
                </span>
                <span>
                  Fits on {pageCount} page{pageCount === 1 ? '' : 's'}
                </span>
              </footer>
            </section>
            </SheetPanel>

            <section className="ed-preview" aria-label="Handwritten preview">
              <div className="ed-settings ed-settings-roomy" role="toolbar" aria-label="Letter style">
                <div className="ed-settings-pills">
                  <Popover
                  label="Letter size"
                  {...panelProps('size')}
                  className="ed-popover ed-popover-slim"
                  triggerClassName="ed-pill ed-pill-size"
                  triggerProps={{ title: `Letter size: ${Math.round(pillHand.scale)}` }}
                  trigger={pill('Size', String(Math.round(pillHand.scale)))}
                >
                  <SizePanel hand={pillHand} onChange={handleHandChange} />
                </Popover>
                <Popover
                  label="Neatness"
                  {...panelProps('neat')}
                  className="ed-popover ed-popover-slim"
                  triggerClassName="ed-pill ed-pill-neat"
                  triggerProps={{ title: `Neatness: ${neatPercent(pillHand.temperature)}%` }}
                  trigger={pill('Neat', `${neatPercent(pillHand.temperature)}%`)}
                >
                  <NeatPanel hand={pillHand} onChange={handleHandChange} />
                </Popover>
                <button
                  type="button"
                  className="ed-pill ed-pill-dice"
                  onClick={handleRandomizeHand}
                  title="Randomize handwriting style"
                  aria-label="Randomize handwriting style"
                >
                  <Dices key={diceTick} size={15} className={diceTick ? 'ed-dice-spin' : undefined} aria-hidden="true" />
                </button>
                <Popover
                  label="Handwriting style"
                  {...panelProps('hand')}
                  className="ed-popover"
                  triggerClassName="ed-pill ed-pill-hand"
                  triggerProps={{ title: `Hand: ${writerMeta(pillHand.writer).name}` }}
                  trigger={pill(
                    'Hand',
                    (() => {
                      const hp = WRITER_PREVIEWS[pillHand.writer]
                      const meta = writerMeta(pillHand.writer)
                      return hp ? (
                        <>
                          <svg className="ed-pill-hand-svg" viewBox={hp.viewBox} style={{ color: previewInk(pillInk) }} aria-hidden="true">
                            <g fill="none" stroke="currentColor" strokeWidth={2.0} strokeLinecap="round" strokeLinejoin="round">
                              {hp.paths.map((d, idx) => (
                                <path key={idx} d={d} />
                              ))}
                            </g>
                          </svg>
                          {meta.style && <span className="ed-pill-hand-style">{meta.style}</span>}
                        </>
                      ) : (
                        meta.name
                      )
                    })()
                  )}
                >
                  <HandPanel
                    hand={pillHand}
                    inkColor={pillInk}
                    handState={engine.hand}
                    onChange={handleHandChange}
                    onNewTake={handleNewTake}
                    onApplyToAll={selectedFloatingNote ? handleApplyHandToAll : undefined}
                  />
                </Popover>
                <Popover
                  label={selectedDoodle ? 'Doodle ink' : 'Ink'}
                  {...panelProps('ink')}
                  className="ed-popover"
                  triggerClassName="ed-pill ed-pill-ink"
                  triggerProps={{ title: `Ink: ${inkName(pillInk)}` }}
                  trigger={pill(
                    'Ink',
                    <>
                      <span className="ed-pill-dot" style={{ background: pillInk }} aria-hidden="true" />
                      {inkName(pillInk)}
                    </>
                  )}
                >
                  <InkPanel value={pillInk} onChange={handleSetInk} />
                </Popover>
                <Popover
                  label={selectedDoodle ? 'Doodle pen' : 'Pen'}
                  {...panelProps('pen')}
                  className="ed-popover"
                  triggerClassName="ed-pill ed-pill-pen"
                  triggerProps={{ title: `Pen: ${PEN_OPTIONS.find((o) => o.value === pillPen)?.label ?? ''}` }}
                  trigger={pill('Pen', PEN_OPTIONS.find((o) => o.value === pillPen)?.label)}
                >
                  <PenPanel penType={pillPen} onPenType={handleSetPen} strokeWidth={pillStroke} onStrokeWidth={handleSetStrokeWidth} />
                </Popover>
                <Popover label="Paper" {...panelProps('paper')} className="ed-popover" triggerClassName="ed-pill ed-pill-paper" triggerProps={{ title: `Paper: ${template.name}` }} trigger={pill('Paper', template.name)}>
                  <PaperPanel
                    templateId={templateId}
                    customPaper={customPaper}
                    customPaperLoading={customPaperLoading}
                    showWaxSeal={showWaxSeal}
                    showStamp={showStamp}
                    canWaxSeal={Boolean(template.supportsWaxSeal)}
                    canStamp={Boolean(template.supportsStamp)}
                    onSelectTemplate={handleSelectTemplate}
                    onUploadPaper={(file) => void handleUploadPaper(file)}
                    onClearCustomPaper={handleClearCustomPaper}
                    onToggleWaxSeal={() => {
                      pushHistory()
                      setShowWaxSeal((v) => !v)
                    }}
                    onToggleStamp={() => {
                      pushHistory()
                      setShowStamp((v) => !v)
                    }}
                    onResetSample={handleResetSample}
                    onClearLetter={handleClearLetter}
                  />
                </Popover>
                </div>
                <span className="ed-settings-end">
                  {tool !== 'select' && drawTools}
                  {drawToggle}
                </span>
              </div>

              <LetterCanvas
                svgRef={svgRef}
                template={template}
                customPaperUrl={customPaper?.dataUrl ?? null}
                blocks={blocks}
                pages={pages}
                selectedBlockId={selectedBlockId}
                letterOffset={letterOffset}
                showWaxSeal={showWaxSeal}
                showStamp={showStamp}
                isPaused={isPaused}
                speed={speed}
                replayAllNonce={replayAllNonce}
                redrawBlockNonce={redrawBlockNonce}
                onSelectBlock={handleSelectBlock}
                onBlockTransformStart={() => pushHistory(true)}
                onUpdateBlockPosition={handleUpdatePosition}
                onUpdateBlockSize={handleUpdateSize}
                onUpdateBlockRotation={handleUpdateRotation}
                onDropDoodle={handleDropDoodle}
                onDropTextNote={handleDropTextNote}
                onDropImageFile={(file, x, y) => void addImageFromFile(file, { x, y })}
                onRequestAddImage={(x, y) => {
                  pendingImageTargetRef.current = { mode: 'add', at: { x, y } }
                  imageInputRef.current?.click()
                }}
                onReplaceImage={(id) => {
                  pendingImageTargetRef.current = { mode: 'replace', blockId: id }
                  imageInputRef.current?.click()
                }}
                onEditBlock={(id) => {
                  const target = blocksRef.current.find((b) => b.id === id)
                  setSelectedBlockId(id)
                  setLeftMode(target?.kind === 'drawing' ? 'doodle' : 'write')
                  setPanelHidden(false)
                  setOpenPanel('text')
                  if (target?.kind === 'handwriting') {
                    requestAnimationFrame(() => textAreaRef.current?.focus())
                  }
                }}
                onRedrawBlock={(id) => {
                  pushHistory()
                  const target = blocksRef.current.find((b) => b.id === id)
                  if (target?.kind === 'handwriting' && target.floating) handleUpdateFloatingNote(id, { seed: newSeed() }, true, 0)
                  else handleUpdateDrawing(id, { seed: newSeed() }, true)
                }}
                onDeleteBlock={handleDeleteBlock}
                onDuplicateBlock={handleDuplicateBlock}
                onReorderBlock={handleReorderBlock}
                onReorderLayer={handleReorderLayer}
                onToggleBlockHidden={handleToggleBlockHidden}
                onUpdateLetterOffset={(next) => setLetterOffset((o) => ({ ...o, ...next }))}
                onStartMoveItems={handleStartMoveItems}
                onGroupItems={handleGroupItems}
                onDuplicateItems={handleDuplicateItems}
                onDeleteItems={handleDeleteItems}
                onUpdateImageOpacity={(id, opacity) => handleUpdateImage(id, { opacity })}
                onUpdateImage={(id, patch) => handleUpdateImage(id, patch)}
                onFocusParagraph={handleFocusParagraph}
                tool={tool}
                onAddFreehandStroke={handleAddFreehandStroke}
                onEraseAt={handleEraseAt}
                activeInk={activeInk}
                activePenType={activePenType}
                onPageChange={setCurrentPage}
                hasCopiedPage={Boolean(copiedPage)}
                onAddPage={handleAddPage}
                onDuplicatePage={handleDuplicatePage}
                onCopyPage={handleCopyPage}
                onPastePage={handlePastePage}
                onReorderPage={handleReorderPage}
                onDeletePage={handleDeletePage}
                scrollRequest={scrollRequest}
                pagesOpen={openPanel === 'pages'}
                onPagesOpen={(o) => setOpenPanel(o ? 'pages' : null)}
              />

              {phone && tool !== 'select' && (
                <ItemTools onDone={() => setTool('select')}>
                  {drawTools}
                  <ItemStyle />
                </ItemTools>
              )}
              {phone && (
                <SheetPanel open={openPanel === 'add'} label="Add to the page" onClose={() => closePanel('add')}>
                  <div className="dock-add">
                    <button type="button" className="ed-doodle-btn" onClick={() => {
                      addTextNote('New text note')
                      setOpenPanel('text')
                    }}>
                      <Type aria-hidden="true" />
                      Text
                    </button>
                    <button type="button" className="ed-doodle-btn" onClick={() => {
                      closePanel('add')
                      pendingImageTargetRef.current = { mode: 'add' }
                      imageInputRef.current?.click()
                    }}>
                      <ImagePlus aria-hidden="true" />
                      Image
                    </button>
                    <button type="button" className="ed-doodle-btn" onClick={() => {
                      setSelectedBlockId(null)
                      setLeftMode('doodle')
                      void penEngine.ensureDrawReady()
                      setOpenPanel('text')
                    }}>
                      <Sparkles aria-hidden="true" />
                      Doodle
                    </button>
                    <button type="button" className="ed-doodle-btn" onClick={() => {
                      closePanel('add')
                      setSelectedBlockId(null)
                      setTool('pen')
                    }}>
                      <PenLine aria-hidden="true" />
                      Draw
                    </button>
                  </div>
                </SheetPanel>
              )}
            </section>
          </div>
          </Dock>
        </section>
      </EditorWrap>

      {!isCursive && !hasStaticGuide && <GuideSection />}
      {!isCursive && <CookieBanner />}

      <DownloadDialog
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
        onExportSvg={handleExportSvg}
        onExportVideo={handleExportVideo}
        onCancelExport={handleCancelExport}
        exporting={exporting}
        videoProgress={videoProgress}
        pageCount={pageCount}
        currentPage={page}
      />

      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        onCopyShareLink={handleCopyShareLink}
        shareCopied={shareCopied}
        shareUrl={shareUrl}
        hasLocalMedia={hasLocalMedia}
      />

      <ToastStack />
    </div>
  )
}

export default App
