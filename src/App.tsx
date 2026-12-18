import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ChevronDown, ChevronLeft, ChevronRight, Eraser, Lock, PenLine, SeparatorHorizontal, Sparkles, Type } from 'lucide-react'
import { AdSlot } from './components/AdSlot'
import { CookieBanner } from './components/CookieBanner'
import { CustomModelModal } from './components/CustomModelModal'
import { DownloadDialog, type DownloadOptions } from './components/DownloadDialog'
import { DoodlePanel, HandPanel, InkPanel, PaperPanel, PenPanel, TextNotePanel, inkName, writerName, PEN_OPTIONS, type HandStyle } from './components/EditorPanels'
import { EnvelopeModal } from './components/EnvelopeModal'
import { GuideSection } from './components/GuideSection'
import { DOODLE_DRAG_TYPE, LetterCanvas, TEXT_NOTE_DRAG_TYPE } from './components/LetterCanvas'
import { LoadingCard } from './components/LoadingCard'
import { PlaybackBar } from './components/PlaybackBar'
import { RecipientView } from './components/RecipientView'
import { SEAL_COLORS, ShareDialog, type ShareEnvelope } from './components/ShareDialog'
import { TopBar } from './components/TopBar'
import { SiteHeader } from './components/site/SiteHeader'
import { ChipTrack } from './components/ui/Chip'
import { Popover } from './components/ui/Popover'
import { ToastStack, toast } from './components/ui/Toast'
import { ToolButton } from './components/ui/ToolButton'
import { DRAWING_IDEAS, INK_PRESETS, PAPER_TEMPLATES, SAMPLE_LETTER, createDoodleBlock, nextBlockId } from './data/templates'
import { penEngine, type EngineSnapshot } from './engine/engineClient'
import type {
  DrawingBlock,
  EditorTool,
  HandwritingBlock,
  LetterBlock,
  PaperTemplate,
  PaperTemplateId,
  PenType,
  PlaybackSpeed,
} from './types/letter'
import { exportLetterAsPdf, exportLetterAsPng, exportLetterAsSvg } from './utils/exportLetter'
import { exportLetterAsVideo } from './utils/exportVideo'
import { addFreehandStroke, eraseFreehandAt } from './utils/freehand'
import {
  MAX_LETTER_CHARS,
  PAGE_BREAK,
  countWords,
  paragraphRange,
  syncBlocksFromText,
  textFromBlocks,
  type LetterStyle,
} from './utils/letterText'
import { pageAt, pageMargins, pageTop, paginate } from './utils/paginate'
import {
  decodeLetterFromHash,
  encodeLetterToHash,
  hydrateSharedBlocks,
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

type PanelId = 'hand' | 'ink' | 'pen' | 'paper' | 'doodle' | 'doodle-bar' | 'note' | 'note-bar'

const TEXT_SYNC_MS = 600
const DOODLE = 200
const newSeed = () => Math.floor(Math.random() * 10000)
const isPhone = () => window.matchMedia('(max-width: 767px)').matches
const DEFAULT_HAND: HandStyle = { writer: 'sam', scale: 62, temperature: 0.15 }
const DEFAULT_STROKE = 1.55

/** "Letter to Clara" from a "Dear Clara," greeting. */
function letterTitle(text: string): string {
  const m = /^(?:dear(?:est)?|my dear(?:est)?|hi|hello|hey|to)\s+([^,\n]{1,30}),?\s*$/im.exec(text.split(/\n\s*\n/).slice(0, 2).join('\n'))
  return m ? `Letter to ${m[1].trim()}` : text.trim() ? 'Your letter' : 'New letter'
}

function App() {
  const [engine, setEngine] = useState<EngineSnapshot>(() => penEngine.getSnapshot())
  const [templateId, setTemplateId] = useState<PaperTemplateId>('cream-cotton')
  const [showWaxSeal, setShowWaxSeal] = useState(true)
  const [showStamp, setShowStamp] = useState(false)
  const [hand, setHand] = useState<HandStyle>(DEFAULT_HAND)
  const [activePenType, setActivePenType] = useState<PenType>('gel')
  const [activeInk, setActiveInk] = useState(INK_PRESETS[0].color)
  const [strokeWidth, setStrokeWidth] = useState(DEFAULT_STROKE)
  const [text, setText] = useState(SAMPLE_LETTER)
  const [blocks, setBlocks] = useState<LetterBlock[]>(
    () =>
      syncBlocksFromText(SAMPLE_LETTER, [], {
        ...DEFAULT_HAND,
        inkColor: INK_PRESETS[0].color,
        penType: 'gel',
        strokeWidth: DEFAULT_STROKE,
      }).blocks
  )
  const [selectedBlockId, setSelectedBlockId] = useState<string | null>(null)
  const [isPaused, setIsPaused] = useState(false)
  const [isAnimating, setIsAnimating] = useState(false)
  const [speed, setSpeed] = useState<PlaybackSpeed>(1)
  const [showAdSlot, setShowAdSlot] = useState(true)
  const [modelsOpen, setModelsOpen] = useState(false)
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
  const [tab, setTab] = useState<'text' | 'preview'>('text')
  const [openPanel, setOpenPanel] = useState<PanelId | null>(null)

  const svgRef = useRef<SVGSVGElement>(null)
  const textAreaRef = useRef<HTMLTextAreaElement>(null)
  const debounceTimersRef = useRef<Record<string, number>>({})
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks

  const template = PAPER_TEMPLATES[templateId]
  const pages = useMemo(() => paginate(blocks, template), [blocks, template])
  const pageCount = pages.pageCount
  const page = Math.min(currentPage, pageCount - 1)
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null
  const selectedDoodle = selectedBlock?.kind === 'drawing' ? selectedBlock : null
  const selectedFloatingNote = selectedBlock?.kind === 'handwriting' && selectedBlock.floating ? selectedBlock : null
  const selectedOverlay = selectedDoodle ?? selectedFloatingNote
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

  /** Replaces the whole letter (sample, shared link, clear) and writes it from scratch. */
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

  // Subscribe to the engine and write the sample letter (or hydrate a shared #letter= link).
  useEffect(() => {
    const unsub = penEngine.subscribe(setEngine)
    let cancelled = false

    const init = async () => {
      const hash = window.location.hash
      if (hash.startsWith('#letter=')) {
        try {
          const shared = await decodeLetterFromHash(hash)
          if (!cancelled && shared && typeof shared.t === 'string' && Object.hasOwn(PAPER_TEMPLATES, shared.t)) {
            const hydrated = hydrateSharedBlocks(shared)
            const hw = hydrated.filter((b): b is HandwritingBlock => b.kind === 'handwriting' && !b.floating)
            // Older links placed blocks freely on one page: read them top to bottom.
            if (!shared.pg) hw.sort((a, b) => a.y - b.y || a.x - b.x)
            const first = hw[0] ?? hydrated.find((b): b is HandwritingBlock => b.kind === 'handwriting')
            if (first) {
              setHand({ writer: first.writer, scale: first.scale, temperature: first.temperature })
              setActiveInk(first.inkColor)
              setActivePenType(first.penType ?? (first.nibStyle === 'monoline' ? 'gel' : 'fountain'))
              setStrokeWidth(first.strokeWidth)
            }
            const sharedText = textFromBlocks(hw)
            const { blocks: synced } = syncBlocksFromText(sharedText, [...hw, ...hydrated.filter((b) => b.kind !== 'handwriting' || b.floating)], letterStyleRef.current)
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
          // Malformed shared link: fall through to the sample letter.
        }
      }
      blocksRef.current.forEach(runBlock)
    }

    void init()
    return () => {
      cancelled = true
      unsub()
      Object.values(debounceTimersRef.current).forEach((t) => window.clearTimeout(t))
    }
  }, [runBlock, loadLetter])

  /** Text area → blocks: keep unchanged paragraphs, write new or edited ones. */
  const applyText = useCallback(
    (next: string) => {
      const res = syncBlocksFromText(next, blocksRef.current, letterStyleRef.current)
      res.removed.forEach((id) => penEngine.cancelBlockJobs(id))
      const staleIds = new Set(res.stale.map((b) => b.id))
      // Merge onto the live state so words streamed in since the last render are kept.
      setBlocks((prev) => {
        const byId = new Map(prev.map((b) => [b.id, b]))
        const out = res.blocks.map((b) => {
          const live = byId.get(b.id)
          if (!live || staleIds.has(b.id)) return b
          return b.kind === 'handwriting' && live.kind === 'handwriting'
            ? { ...live, role: b.role, pageBreakBefore: b.pageBreakBefore }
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
    const next = value.slice(0, MAX_LETTER_CHARS)
    setText(next)
    window.clearTimeout(debounceTimersRef.current.text)
    debounceTimersRef.current.text = window.setTimeout(() => applyText(next), TEXT_SYNC_MS)
  }

  const handleInsertPageBreak = () => {
    const ta = textAreaRef.current
    const at = ta ? ta.selectionEnd : text.length
    const before = text.slice(0, at).replace(/\s*$/, '')
    const after = text.slice(at).replace(/^\s*/, '')
    const insert = `${before ? '\n\n' : ''}${PAGE_BREAK}\n\n`
    const next = (before + insert + after).slice(0, MAX_LETTER_CHARS)
    handleTextChange(next)
    requestAnimationFrame(() => {
      const caret = before.length + insert.length
      ta?.focus()
      ta?.setSelectionRange(caret, caret)
    })
  }

  /** Click on written text: select that paragraph in the text area. */
  const handleFocusParagraph = (id: string) => {
    const n = blocksRef.current.filter((b) => b.kind === 'handwriting' && !b.floating).findIndex((b) => b.id === id)
    const range = n >= 0 ? paragraphRange(text, n) : null
    if (!range) return
    setTab('text')
    requestAnimationFrame(() => {
      const ta = textAreaRef.current
      if (!ta) return
      ta.setSelectionRange(range.start, range.start)
      ta.focus()
      ta.setSelectionRange(range.start, range.end)
    })
  }

  const handleTogglePause = () => {
    const next = !isPaused
    setIsPaused(next)
    penEngine.setPaused(next)
  }

  const handleReplayAll = () => {
    setIsPaused(false)
    penEngine.setPaused(false)
    setReplayAllNonce((n) => n + 1)
  }

  /** Re-runs every flowing handwriting block after a letter-wide style change (debounced). */
  const rewriteAll = () => {
    window.clearTimeout(debounceTimersRef.current.rewrite)
    debounceTimersRef.current.rewrite = window.setTimeout(() => {
      for (const b of blocksRef.current) if (b.kind === 'handwriting' && !b.floating) runHandwritingBlock(b)
    }, 250)
  }

  const updateAllHandwriting = (patch: Partial<HandwritingBlock>) =>
    setBlocks((prev) => prev.map((b) => (b.kind === 'handwriting' && !b.floating ? { ...b, ...patch } : b)))

  const handleHandChange = (patch: Partial<HandStyle>, regenerate: boolean) => {
    setHand((h) => ({ ...h, ...patch }))
    updateAllHandwriting(patch)
    if (regenerate) rewriteAll()
  }

  const handleNewTake = () => {
    setBlocks((prev) => prev.map((b) => (b.kind === 'handwriting' && !b.floating ? { ...b, seed: newSeed() } : b)))
    rewriteAll()
  }

  // Ink, pen and stroke width restyle the selected doodle/note, or else the whole letter (and new strokes).
  const handleSetInk = (color: string) => {
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { inkColor: color })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { inkColor: color })
    setActiveInk(color)
    updateAllHandwriting({ inkColor: color })
  }

  const handleSetPen = (penType: PenType) => {
    const nibStyle = penType === 'fountain' ? 'fountain' : 'monoline'
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { penType, nibStyle })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { penType, nibStyle })
    setActivePenType(penType)
    updateAllHandwriting({ penType, nibStyle })
  }

  const handleSetStrokeWidth = (w: number) => {
    if (selectedDoodle) return handleUpdateDrawing(selectedDoodle.id, { strokeWidth: w })
    if (selectedFloatingNote) return handleUpdateFloatingNote(selectedFloatingNote.id, { strokeWidth: w })
    setStrokeWidth(w)
    updateAllHandwriting({ strokeWidth: w })
  }

  const handleSelectTemplate = (nextId: PaperTemplateId) => {
    const prevTpl = PAPER_TEMPLATES[templateId]
    const nextTpl = PAPER_TEMPLATES[nextId]
    setTemplateId(nextId)
    setShowWaxSeal(Boolean(nextTpl.supportsWaxSeal))
    setShowStamp(Boolean(nextTpl.supportsStamp && nextId === 'postcard-airmail'))
    const recolor = activeInk.toLowerCase() === prevTpl.defaultInk.toLowerCase()
    if (recolor) setActiveInk(nextTpl.defaultInk)
    // Keep each doodle, floating note and pen stroke on the same page, at the same spot within it.
    const move = (y: number) => {
      const k = pageAt(y, prevTpl)
      return pageTop(k, nextTpl) + Math.min(y - pageTop(k, prevTpl), nextTpl.height - 24)
    }
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.kind === 'freehand') {
          return { ...b, strokes: b.strokes.map((st) => st.map((v, i) => (i % 2 ? move(v) : Math.min(v, nextTpl.width - 8)))) }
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

  /** A free spot for a new doodle on page k: away from written lines and other doodles. */
  const findDoodleSpot = (k: number, tpl: PaperTemplate) => {
    const m = pageMargins(tpl, hand.scale)
    const top = pageTop(k, tpl)
    const boxes = [
      ...pages.lines.filter((l) => l.page === k).map((l) => ({ x1: l.x, y1: top + l.y, x2: l.x + l.w, y2: top + l.y + 40 })),
      ...blocks.flatMap((b) => (b.kind === 'drawing' ? [{ x1: b.x, y1: b.y, x2: b.x + b.width, y2: b.y + b.height }] : [])),
    ]
    const right = tpl.width - m.right - DOODLE
    const xs = [right, m.left, Math.round((m.left + right) / 2)]
    const bottom = tpl.height - m.bottom - DOODLE
    const ys = [bottom, Math.round((m.top + bottom) / 2), m.top]
    let best = { x: xs[0], y: top + ys[0] }
    let bestOverlap = Infinity
    for (const y of ys)
      for (const x of xs) {
        let overlap = 0
        for (const bx of boxes) {
          overlap +=
            Math.max(0, Math.min(x + DOODLE, bx.x2) - Math.max(x, bx.x1)) * Math.max(0, Math.min(top + y + DOODLE, bx.y2) - Math.max(top + y, bx.y1))
        }
        if (overlap < bestOverlap) {
          bestOverlap = overlap
          best = { x, y: top + y }
        }
        if (overlap === 0) return best
      }
    return best
  }

  const addDoodle = (prompt: string, at?: { x: number; y: number }) => {
    const spot = at ?? findDoodleSpot(page, template)
    const block: DrawingBlock = { ...createDoodleBlock(spot.x, spot.y, prompt, activeInk, DOODLE), penType: activePenType }
    setBlocks((prev) => [...prev, block])
    setSelectedBlockId(block.id)
    setTool('select')
    runDrawingBlock(block)
    return block
  }

  const handleDropDoodle = (x: number, y: number) => {
    addDoodle(DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)], { x, y })
    setOpenPanel(isPhone() ? 'doodle-bar' : 'doodle')
  }

  const addTextNote = (noteText: string, at?: { x: number; y: number }) => {
    const spot = at ?? findDoodleSpot(page, template)
    const block: HandwritingBlock = {
      id: nextBlockId('note'),
      kind: 'handwriting',
      floating: true,
      role: 'paragraph',
      x: Math.round(Math.max(16, Math.min(template.width - 296, spot.x))),
      y: spot.y,
      width: 280,
      text: noteText,
      writer: hand.writer,
      temperature: hand.temperature,
      scale: hand.scale,
      inkColor: activeInk,
      strokeWidth,
      nibStyle: activePenType === 'fountain' ? 'fountain' : 'monoline',
      penType: activePenType,
      seed: newSeed(),
      items: [],
      status: 'idle',
    }
    setBlocks((prev) => [...prev, block])
    setSelectedBlockId(block.id)
    setTool('select')
    runHandwritingBlock(block)
    return block
  }

  const handleDropTextNote = (x: number, y: number) => {
    addTextNote("P.S. Don't forget!", { x, y })
    setOpenPanel(isPhone() ? 'note-bar' : 'note')
  }

  const handleUpdateFloatingNote = (id: string, patch: Partial<HandwritingBlock>, regenerate = false) => {
    setBlocks((prev) => prev.map((b) => (b.id === id && b.kind === 'handwriting' && b.floating ? { ...b, ...patch } : b)))
    if (!regenerate) return
    window.clearTimeout(debounceTimersRef.current[id])
    debounceTimersRef.current[id] = window.setTimeout(() => {
      const b = blocksRef.current.find((x) => x.id === id)
      if (b && b.kind === 'handwriting' && b.floating) runHandwritingBlock(b)
    }, 240)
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
    penEngine.cancelBlockJobs(id)
    window.clearTimeout(debounceTimersRef.current[id])
    setBlocks((prev) => prev.filter((b) => b.id !== id))
    setSelectedBlockId((cur) => (cur === id ? null : cur))
  }
  const handleDeleteBlockRef = useRef(handleDeleteBlock)
  handleDeleteBlockRef.current = handleDeleteBlock

  // Esc deselects; Delete/Backspace removes the selected doodle (never while typing or in a dialog).
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
      if (e.key === 'Escape' && selectedBlockId) setSelectedBlockId(null)
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockId) {
        e.preventDefault()
        handleDeleteBlockRef.current(selectedBlockId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedBlockId])

  const handleUpdatePosition = useCallback((id: string, x: number, y: number) => {
    setBlocks((prev) =>
      prev.map((b) => (b.id === id && (b.kind === 'drawing' || (b.kind === 'handwriting' && b.floating)) ? { ...b, x, y } : b))
    )
  }, [])

  const handleUpdateSize = useCallback((id: string, width: number, height?: number) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b
        if (b.kind === 'drawing') return { ...b, width, height: height ?? b.height }
        if (b.kind === 'handwriting' && b.floating) return { ...b, width }
        return b
      })
    )
  }, [])

  const handleUpdateDrawing = (id: string, patch: Partial<DrawingBlock>, regenerate = false, liveTune = false) => {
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

  const freshBlocks = (t: string) => syncBlocksFromText(t, [], letterStyleRef.current).blocks

  const handleResetSample = () => {
    setIsSharedView(false)
    if (window.location.hash.startsWith('#letter=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    setIsPaused(false)
    penEngine.setPaused(false)
    loadLetter(SAMPLE_LETTER, freshBlocks(SAMPLE_LETTER))
  }

  const handleClearLetter = () => {
    loadLetter('', [])
    textAreaRef.current?.focus()
  }

  const handleUploadCustomModel = async (target: 'hand' | 'sketch', file: File) => {
    await penEngine.loadCustomModel(target, file)
    const snap = penEngine.getSnapshot()
    if (target === 'hand') {
      const writer = snap.hand.writers.includes(hand.writer) ? hand.writer : snap.hand.writers[0] || hand.writer
      setHand((h) => ({ ...h, writer }))
      const updated = blocksRef.current.map((b) => (b.kind === 'handwriting' ? { ...b, writer } : b))
      blocksRef.current = updated
      setBlocks(updated)
      updated.forEach((b) => b.kind === 'handwriting' && runHandwritingBlock(b))
    } else {
      for (const b of blocksRef.current) if (b.kind === 'drawing') runDrawingBlock(b)
    }
  }

  const handleAddFreehandStroke = (points: number[]) =>
    setBlocks((prev) => addFreehandStroke(prev, points, activeInk, activePenType))

  const handleEraseAt = (x: number, y: number, radius: number) => setBlocks((prev) => eraseFreehandAt(prev, x, y, radius))

  const goToPage = (k: number) => {
    const target = Math.max(0, Math.min(pageCount - 1, k))
    setCurrentPage(target)
    setScrollRequest((r) => ({ page: target, nonce: (r?.nonce ?? 0) + 1 }))
  }

  /** Runs an export with the live SVG, then toasts the result. Rethrows so DownloadDialog can roll back. */
  const exportWithToast = async (name: string, job: (svg: SVGSVGElement) => void | Promise<void>) => {
    try {
      if (!svgRef.current) throw new Error('Letter not ready')
      await job(svgRef.current)
      toast(`Downloaded ${name}`)
    } catch (err) {
      toast(`Couldn't save the ${name}. Try again.`, 'error')
      throw err
    }
  }

  const base = `drawgpt-${template.id}`
  const pageSuffix = (k: number) => (pageCount > 1 ? `-p${k + 1}` : '')
  const allPages = Array.from({ length: pageCount }, (_, k) => k)
  const scope = (opts?: DownloadOptions) => (opts?.pages === 'current' ? [page] : allPages)

  const handleExportPng = (opts?: DownloadOptions) => {
    const list = scope(opts)
    return exportWithToast(list.length > 1 ? `${list.length} PNGs` : 'PNG', async (svg) => {
      setExporting('png')
      try {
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
        const list = scope(opts)
        const name = list.length === 1 && pageCount > 1 ? `${base}${pageSuffix(list[0])}.pdf` : `${base}.pdf`
        await exportLetterAsPdf(svg, template.width, template.height, template.orientation, name, opts?.pixels, list.map((k) => pageTop(k, template)))
      } finally {
        setExporting(null)
      }
    })

  const handleExportSvg = () =>
    exportWithToast('SVG', (svg) =>
      exportLetterAsSvg(svg, template.width, template.height, `${base}${pageSuffix(page)}.svg`, pageTop(page, template))
    )

  const handleExportVideo = () =>
    exportWithToast('video', async (svg) => {
      setExporting('video')
      setVideoProgress(0)
      try {
        await exportLetterAsVideo({ svgEl: svg, template, blocks, pages, onProgress: (pct) => setVideoProgress(pct) })
      } finally {
        setExporting(null)
        setVideoProgress(null)
      }
    })

  const handleCopyShareLink = async (env?: ShareEnvelope) => {
    const payload: SharedLetterPayload = serializeLetterPayload(templateId, showWaxSeal, showStamp, blocks)
    if (env?.to) payload.to = env.to.slice(0, 40)
    if (env?.from) payload.fr = env.from.slice(0, 40)
    if (env) payload.sl = env.seal
    const hash = await encodeLetterToHash(payload)
    window.history.replaceState(null, '', hash)
    try {
      await navigator.clipboard.writeText(window.location.href)
      toast('Link copied')
    } catch {
      // Clipboard may be unavailable in non-secure contexts; the hash is still in the address bar.
      toast("Couldn't copy — link is in the address bar", 'error')
    }
    setShareCopied(true)
    window.setTimeout(() => setShareCopied(false), 2600)
  }

  const handleOpenEnvelopeWatch = () => {
    setEnvelopeOpen(false)
    setIsPaused(false)
    penEngine.setPaused(false)
    setReplayAllNonce((n) => n + 1)
  }

  const handleOpenEnvelopeInstant = () => {
    setEnvelopeOpen(false)
    setIsPaused(false)
    penEngine.setPaused(false)
    setSpeed('instant')
  }

  const wordCount = countWords(text)
  const writing = isAnimating || blocks.some((b) => b.kind !== 'freehand' && (b.status === 'queued' || b.status === 'generating'))
  const step = !text.trim() ? 1 : writing ? 2 : 3
  const pillInk = selectedOverlay ? selectedOverlay.inkColor : activeInk
  const pillPen = selectedOverlay ? (selectedOverlay.penType ?? (selectedOverlay.nibStyle === 'monoline' ? 'gel' : 'fountain')) : activePenType
  const pillStroke = selectedOverlay ? selectedOverlay.strokeWidth : strokeWidth
  const panelProps = (id: PanelId) => ({
    open: openPanel === id,
    onOpenChange: (o: boolean) => setOpenPanel(o ? id : null),
  })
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
  const textNotePanel = (
    <TextNotePanel
      block={selectedFloatingNote}
      handState={engine.hand}
      pageLabel={`page ${page + 1}`}
      onAdd={(noteText) => addTextNote(noteText)}
      onUpdateNote={handleUpdateFloatingNote}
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
          onStartOwnLetter={handleResetSample}
          to={envelopeInfo?.to}
          from={envelopeInfo?.from}
          sealColor={sealHex(envelopeInfo)}
          onWatchAgain={handleReplayAll}
          onSaveImage={() => void handleExportPng({ size: 'large', pixels: 1600, pages: 'all' }).catch(() => {})}
        >
          <LetterCanvas
            readOnly
            svgRef={svgRef}
            template={template}
            blocks={blocks}
            pages={pages}
            selectedBlockId={null}
            showWaxSeal={showWaxSeal}
            showStamp={showStamp}
            isPaused={isPaused}
            speed={speed}
            replayAllNonce={replayAllNonce}
            redrawBlockNonce={redrawBlockNonce}
            onAnimatingChange={setIsAnimating}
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

  return (
    <div className="app-shell">
      <SiteHeader />

      <main id="main" className="ed-page">
        <section className="ed-hero" aria-labelledby="ed-hero-title">
          <h1 id="ed-hero-title" className="ed-hero-title">
            Turn typed words into a <span className="ed-hero-hand">handwritten</span> letter
          </h1>
          <div className="ed-hero-row">
            <p className="ed-hero-lede">
              Type or paste on the left. A pen model writes it out by hand on the right, page after page. Free, no account,
              and nothing leaves your browser.
            </p>
            <span className="ed-local">
              <Lock size={13} aria-hidden="true" />
              Runs on your device
            </span>
          </div>
        </section>

        <ol className="ed-steps" aria-label="How it works">
          {['Type or paste your text here', 'Handwriting appears here, one page at a time', 'Download all pages'].map((label, i) => (
            <li key={label} className="ed-step" data-state={i + 1 === step ? 'current' : i + 1 < step ? 'done' : 'todo'} aria-current={i + 1 === step ? 'step' : undefined}>
              <span className="ed-step-num" aria-hidden="true">
                {i + 1}
              </span>
              {label}
            </li>
          ))}
        </ol>

        <section className="ed-card" aria-label="Letter editor">
          <TopBar
            title={letterTitle(text)}
            pageCount={pageCount}
            wordCount={wordCount}
            showAdSlot={showAdSlot}
            exporting={exporting}
            videoProgress={videoProgress}
            onReplayAll={handleReplayAll}
            onOpenModels={() => setModelsOpen(true)}
            onToggleAdSlot={() => setShowAdSlot((v) => !v)}
            onOpenDownload={() => setDownloadOpen(true)}
            onOpenShare={() => setShareOpen(true)}
          />

          <ChipTrack
            label="Editor view"
            className="ed-tabs"
            value={tab}
            options={[
              { value: 'text', label: 'Text' },
              { value: 'preview', label: 'Preview' },
            ]}
            onChange={setTab}
          />

          <div className="ed-body" data-tab={tab}>
            <section className="ed-text" aria-label="Letter text">
              <div className="ed-toolbar">
                <ToolButton
                  label="Start a new page here"
                  icon={<SeparatorHorizontal size={17} strokeWidth={1.8} />}
                  aria-pressed={undefined}
                  onClick={handleInsertPageBreak}
                />
                <div className="ed-toolbar-actions">
                  <Popover
                    label="Draggable text note"
                    {...panelProps('note')}
                    className="ed-popover"
                    triggerClassName="ed-doodle-btn"
                    triggerProps={{
                      draggable: true,
                      title: 'Add a free-draggable handwritten note anywhere on a page',
                      onDragStart: (e) => {
                        e.dataTransfer.setData(TEXT_NOTE_DRAG_TYPE, '1')
                        e.dataTransfer.effectAllowed = 'copy'
                      },
                    }}
                    trigger={
                      <>
                        <Type size={14} aria-hidden="true" />
                        Add text
                      </>
                    }
                  >
                    {textNotePanel}
                  </Popover>
                  <Popover
                    label="AI doodle"
                    {...panelProps('doodle')}
                    className="ed-popover"
                    triggerClassName="ed-doodle-btn"
                    triggerProps={{
                      draggable: true,
                      title: 'Click to add a doodle, or drag it onto a page',
                      onDragStart: (e) => {
                        e.dataTransfer.setData(DOODLE_DRAG_TYPE, '1')
                        e.dataTransfer.effectAllowed = 'copy'
                      },
                    }}
                    trigger={
                      <>
                        <Sparkles size={14} aria-hidden="true" />
                        Add AI doodle
                      </>
                    }
                  >
                    {doodlePanel}
                  </Popover>
                </div>
              </div>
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
                onChange={(e) => handleTextChange(e.target.value)}
              />
              <footer className="ed-text-foot">
                <span>
                  {wordCount.toLocaleString()} words · {text.length.toLocaleString()} characters
                  {text.length >= MAX_LETTER_CHARS && ' (limit reached)'}
                </span>
                <span>
                  Fits on {pageCount} page{pageCount === 1 ? '' : 's'}
                </span>
              </footer>
            </section>

            <section className="ed-preview" aria-label="Handwritten preview">
              <div className="ed-settings" role="toolbar" aria-label="Letter style">
                <Popover label="Handwriting style" {...panelProps('hand')} className="ed-popover" triggerClassName="ed-pill" trigger={pill('Hand', writerName(hand.writer))}>
                  <HandPanel hand={hand} inkColor={activeInk} handState={engine.hand} onChange={handleHandChange} onNewTake={handleNewTake} />
                </Popover>
                <Popover
                  label={selectedDoodle ? 'Doodle ink' : 'Ink'}
                  {...panelProps('ink')}
                  className="ed-popover"
                  triggerClassName="ed-pill"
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
                  triggerClassName="ed-pill"
                  trigger={pill('Pen', PEN_OPTIONS.find((o) => o.value === pillPen)?.label)}
                >
                  <PenPanel penType={pillPen} onPenType={handleSetPen} strokeWidth={pillStroke} onStrokeWidth={handleSetStrokeWidth} />
                </Popover>
                <Popover label="Paper" {...panelProps('paper')} className="ed-popover" triggerClassName="ed-pill" trigger={pill('Paper', template.name)}>
                  <PaperPanel
                    templateId={templateId}
                    showWaxSeal={showWaxSeal}
                    showStamp={showStamp}
                    canWaxSeal={Boolean(template.supportsWaxSeal)}
                    canStamp={Boolean(template.supportsStamp)}
                    onSelectTemplate={handleSelectTemplate}
                    onToggleWaxSeal={() => setShowWaxSeal((v) => !v)}
                    onToggleStamp={() => setShowStamp((v) => !v)}
                    onResetSample={handleResetSample}
                    onClearLetter={handleClearLetter}
                  />
                </Popover>
                <span className="ed-settings-end">
                  {tool !== 'select' && (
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
                  )}
                  {drawToggle}
                </span>
              </div>

              <LetterCanvas
                svgRef={svgRef}
                template={template}
                blocks={blocks}
                pages={pages}
                selectedBlockId={selectedBlockId}
                showWaxSeal={showWaxSeal}
                showStamp={showStamp}
                isPaused={isPaused}
                speed={speed}
                replayAllNonce={replayAllNonce}
                redrawBlockNonce={redrawBlockNonce}
                onAnimatingChange={setIsAnimating}
                onSelectBlock={setSelectedBlockId}
                onUpdateBlockPosition={handleUpdatePosition}
                onUpdateBlockSize={handleUpdateSize}
                onDropDoodle={handleDropDoodle}
                onDropTextNote={handleDropTextNote}
                onEditBlock={(id) => {
                  const target = blocksRef.current.find((b) => b.id === id)
                  setSelectedBlockId(id)
                  const isNote = target?.kind === 'handwriting' && Boolean(target.floating)
                  setOpenPanel(isNote ? (isPhone() ? 'note-bar' : 'note') : (isPhone() ? 'doodle-bar' : 'doodle'))
                }}
                onRedrawBlock={(id) => {
                  const target = blocksRef.current.find((b) => b.id === id)
                  if (target?.kind === 'handwriting' && target.floating) handleUpdateFloatingNote(id, { seed: newSeed() }, true)
                  else handleUpdateDrawing(id, { seed: newSeed() }, true)
                }}
                onDeleteBlock={handleDeleteBlock}
                onFocusParagraph={handleFocusParagraph}
                tool={tool}
                onAddFreehandStroke={handleAddFreehandStroke}
                onEraseAt={handleEraseAt}
                activeInk={activeInk}
                activePenType={activePenType}
                onPageChange={setCurrentPage}
                scrollRequest={scrollRequest}
              />

              <PlaybackBar
                isAnimating={isAnimating}
                isPaused={isPaused}
                speed={speed}
                onTogglePause={handleTogglePause}
                onReplayAll={handleReplayAll}
                onChangeSpeed={setSpeed}
              />

              <nav className="ed-pagebar" aria-label="Page and tools">
                <button type="button" className="ed-pagebar-btn" aria-label="Previous page" disabled={page === 0} onClick={() => goToPage(page - 1)}>
                  <ChevronLeft size={18} aria-hidden="true" />
                </button>
                <span className="ed-pagebar-count" aria-live="polite">
                  Page {page + 1} of {pageCount}
                </span>
                <button
                  type="button"
                  className="ed-pagebar-btn"
                  aria-label="Next page"
                  disabled={page >= pageCount - 1}
                  onClick={() => goToPage(page + 1)}
                >
                  <ChevronRight size={18} aria-hidden="true" />
                </button>
                <span className="ed-pagebar-sep" aria-hidden="true" />
                <Popover
                  label="Draggable text note"
                  {...panelProps('note-bar')}
                  placement="up"
                  className="ed-popover"
                  triggerClassName="ed-doodle-btn"
                  trigger={
                    <>
                      <Type size={14} aria-hidden="true" />
                      Text
                    </>
                  }
                >
                  {textNotePanel}
                </Popover>
                <Popover
                  label="AI doodle"
                  {...panelProps('doodle-bar')}
                  placement="up"
                  className="ed-popover"
                  triggerClassName="ed-doodle-btn"
                  trigger={
                    <>
                      <Sparkles size={14} aria-hidden="true" />
                      Doodle
                    </>
                  }
                >
                  {doodlePanel}
                </Popover>
                <button
                  type="button"
                  className="ed-pagebar-btn"
                  aria-label={tool === 'select' ? 'Draw on the page' : tool === 'pen' ? 'Switch to eraser' : 'Stop drawing'}
                  aria-pressed={tool !== 'select'}
                  data-tool={tool}
                  onClick={() => setTool((t) => (t === 'select' ? 'pen' : t === 'pen' ? 'eraser' : 'select'))}
                >
                  {tool === 'eraser' ? <Eraser size={18} aria-hidden="true" /> : <PenLine size={18} aria-hidden="true" />}
                </button>
              </nav>
            </section>
          </div>
        </section>

        <AdSlot visible={showAdSlot} onHide={() => setShowAdSlot(false)} />
      </main>

      <LoadingCard hand={engine.hand} draw={engine.draw} />
      <GuideSection />
      <CookieBanner />

      <CustomModelModal
        open={modelsOpen}
        handState={engine.hand}
        drawState={engine.draw}
        onClose={() => setModelsOpen(false)}
        onUploadModel={handleUploadCustomModel}
      />

      <DownloadDialog
        open={downloadOpen}
        onClose={() => setDownloadOpen(false)}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
        onExportSvg={handleExportSvg}
        onExportVideo={handleExportVideo}
        exporting={exporting}
        videoProgress={videoProgress}
        pageCount={pageCount}
        currentPage={page}
      />

      <ShareDialog open={shareOpen} onClose={() => setShareOpen(false)} onCopyShareLink={handleCopyShareLink} shareCopied={shareCopied} />

      <ToastStack />
    </div>
  )
}

export default App
