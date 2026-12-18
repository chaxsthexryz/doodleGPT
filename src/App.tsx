import { useCallback, useEffect, useRef, useState } from 'react'
import { AdSlot } from './components/AdSlot'
import { CookieBanner } from './components/CookieBanner'
import { CustomModelModal } from './components/CustomModelModal'
import { DownloadDialog, type DownloadOptions } from './components/DownloadDialog'
import { EnvelopeModal } from './components/EnvelopeModal'
import { FirstVisitTips } from './components/FirstVisitTips'
import { GuideSection } from './components/GuideSection'
import { LeftPalette } from './components/LeftPalette'
import { LetterCanvas } from './components/LetterCanvas'
import { LoadingCard } from './components/LoadingCard'
import { PlaybackBar } from './components/PlaybackBar'
import { RecipientView } from './components/RecipientView'
import { RightInspector } from './components/RightInspector'
import { MobileSheet } from './components/MobileSheet'
import { SEAL_COLORS, ShareDialog, type ShareEnvelope } from './components/ShareDialog'
import { ToolDock } from './components/ToolDock'
import { TopBar } from './components/TopBar'
import { ToastStack, toast } from './components/ui/Toast'
import {
  INK_PRESETS,
  PALETTE_PRESETS,
  PAPER_TEMPLATES,
  createBlockFromPreset,
  createOccasionBlocks,
  createStarterBlocks,
  nextBlockId,
  type OccasionId,
  type PalettePreset,
} from './data/templates'
import { penEngine, type EngineSnapshot } from './engine/engineClient'
import type {
  FreehandBlock,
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

function App() {
  const [engine, setEngine] = useState<EngineSnapshot>(() => penEngine.getSnapshot())
  const [templateId, setTemplateId] = useState<PaperTemplateId>('cream-cotton')
  const [showWaxSeal, setShowWaxSeal] = useState(true)
  const [showStamp, setShowStamp] = useState(false)
  const [blocks, setBlocks] = useState<LetterBlock[]>(() =>
    createStarterBlocks(PAPER_TEMPLATES['cream-cotton'])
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
  const [activePenType, setActivePenType] = useState<PenType>('gel')
  const [activeInk, setActiveInk] = useState(INK_PRESETS[0].color)
  const [downloadOpen, setDownloadOpen] = useState(false)
  const [shareOpen, setShareOpen] = useState(false)

  const svgRef = useRef<SVGSVGElement>(null)
  const editorInputRef = useRef<HTMLTextAreaElement | HTMLInputElement>(null)
  const debounceTimersRef = useRef<Record<string, number>>({})
  const blocksRef = useRef(blocks)
  blocksRef.current = blocks

  const template = PAPER_TEMPLATES[templateId]
  const selectedBlock = blocks.find((b) => b.id === selectedBlockId) ?? null

  const runHandwritingBlock = useCallback((block: HandwritingBlock) => {
    const trimmed = block.text.trim()
    if (!trimmed) {
      penEngine.cancelBlockJobs(block.id)
      setBlocks((prev) =>
        prev.map((b) =>
          b.id === block.id && b.kind === 'handwriting'
            ? { ...b, items: [], status: 'done', error: undefined }
            : b
        )
      )
      return
    }

    setBlocks((prev) =>
      prev.map((b) =>
        b.id === block.id && b.kind === 'handwriting'
          ? { ...b, items: [], status: 'queued', error: undefined }
          : b
      )
    )

    let started = false
    penEngine.enqueueWrite({
      blockId: block.id,
      text: block.text,
      writer: block.writer,
      temperature: block.temperature,
      seed: block.seed,
      onItem: (item) => {
        setBlocks((prev) =>
          prev.map((b) => {
            if (b.id !== block.id || b.kind !== 'handwriting') return b
            started = true
            return { ...b, status: 'generating', items: [...b.items, item] }
          })
        )
      },
      onDone: () => {
        setBlocks((prev) =>
          prev.map((b) =>
            b.id === block.id && b.kind === 'handwriting'
              ? { ...b, status: started ? 'done' : 'done' }
              : b
          )
        )
      },
      onError: (message) => {
        setBlocks((prev) =>
          prev.map((b) =>
            b.id === block.id && b.kind === 'handwriting'
              ? { ...b, status: 'error', error: message }
              : b
          )
        )
      },
    })
  }, [])

  const runDrawingBlock = useCallback((block: DrawingBlock) => {
    const prompt = block.prompt.trim()
    if (!prompt) return

    const initialCandidates = Array.from({ length: 4 }, (_, k) => ({
      seed: block.seed + k,
      points: null as Float32Array | null,
    }))

    setBlocks((prev) =>
      prev.map((b) =>
        b.id === block.id && b.kind === 'drawing'
          ? {
              ...b,
              points: null,
              candidates: initialCandidates,
              selectedCandidateIndex: 0,
              status: 'queued',
              error: undefined,
            }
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
            const nextCandidates = b.candidates.length
              ? [...b.candidates]
              : Array.from({ length: 4 }, (_, idx) => ({ seed: b.seed + idx, points: null }))
            nextCandidates[k] = { seed, points }
            return {
              ...b,
              status: 'generating',
              candidates: nextCandidates,
              points: k === b.selectedCandidateIndex ? points : b.points,
            }
          })
        )
      },
      onDone: () => {
        setBlocks((prev) =>
          prev.map((b) =>
            b.id === block.id && b.kind === 'drawing' ? { ...b, status: 'done' } : b
          )
        )
      },
      onError: (message) => {
        setBlocks((prev) =>
          prev.map((b) =>
            b.id === block.id && b.kind === 'drawing'
              ? { ...b, status: 'error', error: message }
              : b
          )
        )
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

  // Subscribe to engine & auto-synthesize initial starter letter (or hydrate shared #letter= link)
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
            setTemplateId(shared.t)
            setShowWaxSeal(Boolean(shared.wx))
            setShowStamp(Boolean(shared.st))
            setBlocks(hydrated)
            setIsSharedView(true)
            setEnvelopeInfo(readEnvelope(shared))
            setEnvelopeOpen(true)
            setIsPaused(true)
            hydrated.forEach(runBlock)
            return
          }
        } catch {
          // Malformed shared link: fall through to the normal starter letter.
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
  }, [runBlock])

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

  const handleRedrawBlock = (id: string) => {
    setIsPaused(false)
    penEngine.setPaused(false)
    setRedrawBlockNonce((prev) => ({ ...prev, [id]: (prev[id] ?? 0) + 1 }))
  }

  const handleSelectTemplate = (nextId: PaperTemplateId) => {
    const prevTpl = PAPER_TEMPLATES[templateId]
    const nextTpl = PAPER_TEMPLATES[nextId]
    setTemplateId(nextId)
    setShowWaxSeal(Boolean(nextTpl.supportsWaxSeal))
    setShowStamp(Boolean(nextTpl.supportsStamp && nextId === 'postcard-airmail'))
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.kind === 'freehand') return b
        const nextInk = b.inkColor === prevTpl.defaultInk ? nextTpl.defaultInk : b.inkColor
        const clampedX = Math.max(24, Math.min(nextTpl.width - 140, b.x))
        const clampedY = Math.max(24, Math.min(nextTpl.height - 80, b.y))
        const clampedW = Math.min(b.width, nextTpl.width - clampedX - 24)
        return { ...b, inkColor: nextInk, x: clampedX, y: clampedY, width: Math.max(120, clampedW) }
      })
    )
  }

  const handleDropPreset = (preset: PalettePreset, x: number, y: number) => {
    const activeWriter =
      selectedBlock?.kind === 'handwriting'
        ? selectedBlock.writer
        : engine.hand.writers[0] || 'sam'
    const newBlock = createBlockFromPreset(preset, x, y, template.defaultInk, activeWriter)
    setBlocks((prev) => [...prev, newBlock])
    setSelectedBlockId(newBlock.id)
    runBlock(newBlock)
  }

  const findOpenDrawingSpot = (w: number, h: number, tpl: PaperTemplate, list: LetterBlock[]) => {
    const pad = 14
    const boxes = list.flatMap((b) => {
      if (b.kind === 'freehand') return []
      if (b.kind === 'drawing') {
        return { x1: b.x - pad, y1: b.y - pad, x2: b.x + b.width + pad, y2: b.y + b.height + pad }
      }
      const lines = Math.max(1, b.text.split('\n').length)
      const charsPerLine = Math.max(18, Math.floor(b.width / 12))
      const wrappedLines = Math.max(lines, Math.ceil(b.text.length / charsPerLine))
      const estH = Math.max(64, wrappedLines * (b.scale * 0.62) + 18)
      return { x1: b.x - pad, y1: b.y - pad, x2: b.x + b.width + pad, y2: b.y + estH + pad }
    })

    const maxX = Math.max(56, tpl.width - w - 56)
    const maxY = Math.max(56, tpl.height - h - 48)
    const xs = [64, Math.round(maxX * 0.45), maxX, Math.round(maxX * 0.25), Math.round(maxX * 0.7)]
    const ys = [maxY, Math.max(56, maxY - 210), Math.max(56, Math.round(maxY * 0.55)), 96]

    let bestSpot = { x: xs[0], y: ys[0] }
    let bestOverlap = Infinity
    for (const cy of ys) {
      for (const cx of xs) {
        let overlap = 0
        for (const box of boxes) {
          const ox = Math.max(0, Math.min(cx + w, box.x2) - Math.max(cx, box.x1))
          const oy = Math.max(0, Math.min(cy + h, box.y2) - Math.max(cy, box.y1))
          overlap += ox * oy
        }
        if (overlap === 0) return { x: cx, y: cy }
        if (overlap < bestOverlap) {
          bestOverlap = overlap
          bestSpot = { x: cx, y: cy }
        }
      }
    }
    return bestSpot
  }

  const handleDeleteBlockRef = useRef<(id: string) => void>(() => {})

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
      // Keys belong to an open dialog, not the canvas behind it.
      if ((e.target as Element | null)?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
      if (e.key === 'Escape' && selectedBlockId) {
        setSelectedBlockId(null)
      } else if ((e.key === 'Delete' || e.key === 'Backspace') && selectedBlockId) {
        e.preventDefault()
        handleDeleteBlockRef.current(selectedBlockId)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [selectedBlockId])

  const handleAddPreset = (preset: PalettePreset) => {
    const maxBottom = blocks.reduce((maxY, b) => {
      if (b.kind === 'freehand') return maxY
      const approxH =
        b.kind === 'drawing'
          ? b.height
          : Math.max(70, Math.ceil((b.text.length * 14) / Math.max(180, b.width)) * 34)
      return Math.max(maxY, b.y + approxH)
    }, 64)

    if (preset.kind === 'drawing') {
      const h = preset.defaultHeight ?? 200
      const { x, y } = findOpenDrawingSpot(preset.defaultWidth, h, template, blocks)
      handleDropPreset(preset, x, y)
      return
    }

    const x = preset.role === 'date' || preset.role === 'signature'
      ? Math.max(48, template.width - preset.defaultWidth - 80)
      : 96
    const y = Math.min(template.height - 140, maxBottom + 24)
    handleDropPreset(preset, x, y)
  }

  const handleSelectDrawingCandidate = (blockId: string, index: number) => {
    setIsPaused(false)
    penEngine.setPaused(false)
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || b.kind !== 'drawing') return b
        const chosen = b.candidates[index]
        if (!chosen?.points) return b
        return {
          ...b,
          selectedCandidateIndex: index,
          points: chosen.points,
        }
      })
    )
    setRedrawBlockNonce((prev) => ({ ...prev, [blockId]: (prev[blockId] ?? 0) + 1 }))
  }

  const handleDuplicateBlock = (id: string) => {
    const orig = blocks.find((b) => b.id === id)
    if (!orig) return
    if (orig.kind === 'freehand') {
      const copy: LetterBlock = { ...orig, id: nextBlockId('pen'), strokes: orig.strokes.map((st) => [...st]) }
      setBlocks((prev) => [...prev, copy])
      setSelectedBlockId(copy.id)
      return
    }
    const copy: LetterBlock =
      orig.kind === 'handwriting'
        ? {
            ...orig,
            id: nextBlockId('write'),
            x: Math.min(template.width - 160, orig.x + 28),
            y: Math.min(template.height - 80, orig.y + 32),
            items: orig.items.map((it) =>
              it.kind === 'word' ? { kind: 'word', points: new Float32Array(it.points) } : it
            ),
          }
        : {
            ...orig,
            id: nextBlockId('draw'),
            x: Math.min(template.width - 160, orig.x + 28),
            y: Math.min(template.height - 120, orig.y + 32),
            points: orig.points ? new Float32Array(orig.points) : null,
            candidates: orig.candidates.map((c) => ({
              seed: c.seed,
              points: c.points ? new Float32Array(c.points) : null,
            })),
          }
    setBlocks((prev) => [...prev, copy])
    setSelectedBlockId(copy.id)
  }

  const handleDeleteBlock = (id: string) => {
    penEngine.cancelBlockJobs(id)
    window.clearTimeout(debounceTimersRef.current[id])
    setBlocks((prev) => prev.filter((b) => b.id !== id))
    if (selectedBlockId === id) setSelectedBlockId(null)
  }
  handleDeleteBlockRef.current = handleDeleteBlock

  const handleUpdatePosition = useCallback((id: string, x: number, y: number) => {
    setBlocks((prev) => prev.map((b) => (b.id === id && b.kind !== 'freehand' ? { ...b, x, y } : b)))
  }, [])

  const handleUpdateSize = useCallback((id: string, width: number, height?: number) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id || b.kind === 'freehand') return b
        if (b.kind === 'drawing' && height !== undefined) {
          return { ...b, width, height }
        }
        return { ...b, width }
      })
    )
  }, [])

  const handleUpdateHandwriting = (
    id: string,
    patch: Partial<HandwritingBlock>,
    regenerate = false
  ) => {
    let updatedBlock: HandwritingBlock | null = null
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id || b.kind !== 'handwriting') return b
        updatedBlock = { ...b, ...patch }
        return updatedBlock
      })
    )

    if (!regenerate) return
    window.clearTimeout(debounceTimersRef.current[id])
    const delay = 'text' in patch ? 340 : 120
    debounceTimersRef.current[id] = window.setTimeout(() => {
      const latest = blocksRef.current.find((b) => b.id === id)
      if (latest && latest.kind === 'handwriting') {
        runHandwritingBlock(latest)
      }
    }, delay)
  }

  const handleUpdateDrawing = (
    id: string,
    patch: Partial<DrawingBlock>,
    regenerate = false,
    liveTune = false
  ) => {
    let latestBlock: DrawingBlock | null = null
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id || b.kind !== 'drawing') return b
        latestBlock = { ...b, ...patch }
        return latestBlock
      })
    )

    if (liveTune && latestBlock) {
      penEngine.updateLiveTune(
        (latestBlock as DrawingBlock).guidance,
        (latestBlock as DrawingBlock).inkDensity
      )
      return
    }
    if (!regenerate) return
    window.clearTimeout(debounceTimersRef.current[id])
    debounceTimersRef.current[id] = window.setTimeout(() => {
      const latest = blocksRef.current.find((b) => b.id === id)
      if (latest && latest.kind === 'drawing') {
        runDrawingBlock(latest)
      }
    }, 60)
  }

  const handleResetSample = () => {
    for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
    const starter = createStarterBlocks(template)
    setBlocks(starter)
    setSelectedBlockId(null)
    setIsSharedView(false)
    if (window.location.hash.startsWith('#letter=')) {
      window.history.replaceState(null, '', window.location.pathname + window.location.search)
    }
    starter.forEach(runBlock)
  }

  const handleApplyOccasion = (occasion: OccasionId) => {
    for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
    setIsPaused(false)
    penEngine.setPaused(false)
    const starter = createOccasionBlocks(occasion, template)
    setBlocks(starter)
    setSelectedBlockId(null)
    setIsSharedView(false)
    starter.forEach(runBlock)
  }

  const handleClearLetter = () => {
    for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
    setBlocks([])
    setSelectedBlockId(null)
  }

  const handleUploadCustomModel = async (target: 'hand' | 'sketch', file: File) => {
    await penEngine.loadCustomModel(target, file)
    const snap = penEngine.getSnapshot()
    for (const b of blocksRef.current) {
      if (target === 'hand' && b.kind === 'handwriting') {
        const writer = snap.hand.writers.includes(b.writer)
          ? b.writer
          : snap.hand.writers[0] || b.writer
        const updated: HandwritingBlock = { ...b, writer }
        setBlocks((prev) => prev.map((x) => (x.id === b.id ? updated : x)))
        runHandwritingBlock(updated)
      } else if (target === 'sketch' && b.kind === 'drawing') {
        runDrawingBlock(b)
      }
    }
  }

  const handleSetTool = (next: EditorTool) => setTool(next)

  const handleAddFreehandStroke = (points: number[]) => {
    setBlocks((prev) => addFreehandStroke(prev, points, activeInk, activePenType))
  }

  const handleEraseAt = (x: number, y: number, radius: number) => {
    setBlocks((prev) => eraseFreehandAt(prev, x, y, radius))
  }

  const handleCreateTextAt = (x: number, y: number) => {
    const preset = PALETTE_PRESETS.find((p) => p.role === 'paragraph')
    if (!preset) return
    const w = Math.min(preset.defaultWidth, template.width - 48)
    const cx = Math.round(Math.max(24, Math.min(template.width - w - 24, x)))
    const cy = Math.round(Math.max(24, Math.min(template.height - 80, y)))
    handleDropPreset({ ...preset, defaultWidth: w }, cx, cy)
    setTool('select')
  }

  /** Doodle tool: drop the AI-drawing preset centred on the click, then hand back to Select so the prompt is editable. */
  const handleCreateDoodleAt = (x: number, y: number) => {
    const preset = PALETTE_PRESETS.find((p) => p.kind === 'drawing')
    if (!preset) return
    const h = preset.defaultHeight ?? 200
    const cx = Math.round(Math.max(24, Math.min(template.width - preset.defaultWidth - 24, x - preset.defaultWidth / 2)))
    const cy = Math.round(Math.max(24, Math.min(template.height - h - 24, y - h / 2)))
    handleDropPreset(preset, cx, cy)
    setTool('select')
  }

  const handleUpdateFreehand = (id: string, patch: Partial<Pick<FreehandBlock, 'inkColor' | 'strokeWidth'>>) =>
    setBlocks((prev) => prev.map((b) => (b.id === id && b.kind === 'freehand' ? { ...b, ...patch } : b)))

  /** 'up' moves a layer one step toward the front (later in `blocks`, drawn on top). */
  const handleReorderLayer = (id: string, dir: 'up' | 'down') => {
    setBlocks((prev) => {
      const i = prev.findIndex((b) => b.id === id)
      const j = dir === 'up' ? i + 1 : i - 1
      if (i < 0 || j < 0 || j >= prev.length) return prev
      const next = [...prev]
      ;[next[i], next[j]] = [next[j], next[i]]
      return next
    })
  }

  const handleToggleLayerVisible = (id: string) => {
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, hidden: !b.hidden } : b)))
  }

  /** id=null sets the pen for new strokes; otherwise restyles that block (nibStyle kept in sync). */
  const handleSetPenType = (id: string | null, penType: PenType) => {
    if (id === null) {
      setActivePenType(penType)
      return
    }
    const nibStyle = penType === 'fountain' ? 'fountain' : 'monoline'
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b
        return b.kind === 'freehand' ? { ...b, penType } : { ...b, penType, nibStyle }
      })
    )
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

  const handleExportPng = (opts?: DownloadOptions) =>
    exportWithToast('PNG', async (svg) => {
      setExporting('png')
      try {
        await exportLetterAsPng(svg, template.width, template.height, `drawgpt-${template.id}.png`, opts?.pixels)
      } finally {
        setExporting(null)
      }
    })

  const handleExportPdf = (opts?: DownloadOptions) =>
    exportWithToast('PDF', async (svg) => {
      setExporting('pdf')
      try {
        await exportLetterAsPdf(
          svg,
          template.width,
          template.height,
          template.orientation,
          `drawgpt-${template.id}.pdf`,
          opts?.pixels
        )
      } finally {
        setExporting(null)
      }
    })

  const handleExportSvg = () =>
    exportWithToast('SVG', (svg) => exportLetterAsSvg(svg, template.width, template.height, `drawgpt-${template.id}.svg`))

  const handleExportVideo = () =>
    exportWithToast('video', async (svg) => {
      setExporting('video')
      setVideoProgress(0)
      try {
        await exportLetterAsVideo({
          svgEl: svg,
          template,
          blocks,
          onProgress: (pct) => setVideoProgress(pct),
        })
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
    const fullUrl = window.location.href
    try {
      await navigator.clipboard.writeText(fullUrl)
      toast('Link copied')
    } catch {
      // Clipboard may be unavailable in non-secure contexts; hash is still updated in URL bar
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

  return (
    <div className={`app-shell${isSharedView && !envelopeOpen ? ' is-recipient' : ''}`}>
      <TopBar
        handState={engine.hand}
        drawState={engine.draw}
        showAdSlot={showAdSlot}
        exporting={exporting}
        videoProgress={videoProgress}
        onReplayAll={handleReplayAll}
        onOpenModels={() => setModelsOpen(true)}
        onToggleAdSlot={() => setShowAdSlot((v) => !v)}
        onOpenDownload={() => setDownloadOpen(true)}
        onOpenShare={() => setShareOpen(true)}
      />

      <div className="studio-workspace">
        <LeftPalette
          blocks={blocks}
          selectedBlockId={selectedBlockId}
          onSelectBlock={setSelectedBlockId}
          onReorderLayer={handleReorderLayer}
          onToggleLayerVisible={handleToggleLayerVisible}
          onDeleteBlock={handleDeleteBlock}
          onUpdateHandwriting={handleUpdateHandwriting}
          editorInputRef={editorInputRef}
          activeTemplateId={templateId}
          showWaxSeal={showWaxSeal}
          showStamp={showStamp}
          onSelectTemplate={handleSelectTemplate}
          onToggleWaxSeal={() => setShowWaxSeal((v) => !v)}
          onToggleStamp={() => setShowStamp((v) => !v)}
          onAddPreset={handleAddPreset}
          onApplyOccasion={handleApplyOccasion}
          onResetSample={handleResetSample}
          onClearLetter={handleClearLetter}
        />

        <LetterCanvas
          svgRef={svgRef}
          template={template}
          blocks={blocks}
          selectedBlockId={selectedBlockId}
          showWaxSeal={showWaxSeal}
          showStamp={showStamp}
          isPaused={isPaused}
          speed={speed}
          replayAllNonce={replayAllNonce}
          redrawBlockNonce={redrawBlockNonce}
          handState={engine.hand}
          drawState={engine.draw}
          onSelectBlock={setSelectedBlockId}
          onUpdateBlockPosition={handleUpdatePosition}
          onUpdateBlockSize={handleUpdateSize}
          onDropPreset={handleDropPreset}
          onRedrawBlock={handleRedrawBlock}
          onDuplicateBlock={handleDuplicateBlock}
          onDeleteBlock={handleDeleteBlock}
          onFocusEditor={() => editorInputRef.current?.focus()}
          onAnimatingChange={setIsAnimating}
          tool={tool}
          onAddFreehandStroke={handleAddFreehandStroke}
          onEraseAt={handleEraseAt}
          onCreateTextAt={handleCreateTextAt}
          onCreateDoodleAt={handleCreateDoodleAt}
          activeInk={activeInk}
          activePenType={activePenType}
        />

        <RightInspector
          selectedBlock={selectedBlock}
          handState={engine.hand}
          drawState={engine.draw}
          editorInputRef={editorInputRef}
          onUpdateHandwriting={handleUpdateHandwriting}
          onUpdateDrawing={handleUpdateDrawing}
          onSelectDrawingCandidate={handleSelectDrawingCandidate}
          onDeleteBlock={handleDeleteBlock}
          onUpdateFreehand={handleUpdateFreehand}
          activePenType={activePenType}
          onSetPenType={handleSetPenType}
          activeInk={activeInk}
          onSetActiveInk={setActiveInk}
        />

        <MobileSheet tool={tool} />
      </div>

      <ToolDock
        tool={tool}
        onSetTool={handleSetTool}
        speed={speed}
        onChangeSpeed={setSpeed}
        isPaused={isPaused}
        onTogglePause={handleTogglePause}
        isAnimating={isAnimating}
      />
      <AdSlot visible={showAdSlot} onHide={() => setShowAdSlot(false)} />
      <PlaybackBar
        isAnimating={isAnimating}
        isPaused={isPaused}
        speed={speed}
        onTogglePause={handleTogglePause}
        onReplayAll={handleReplayAll}
        onChangeSpeed={setSpeed}
      />
      <LoadingCard hand={engine.hand} draw={engine.draw} />
      <FirstVisitTips disabled={isSharedView || engine.hand.status === 'loading'} />
      <RecipientView
        active={isSharedView && !envelopeOpen}
        onStartOwnLetter={handleResetSample}
        to={envelopeInfo?.to}
        from={envelopeInfo?.from}
        sealColor={sealHex(envelopeInfo)}
        onWatchAgain={handleReplayAll}
        onSaveImage={() => void handleExportPng().catch(() => {})}
      />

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
      />

      <ShareDialog
        open={shareOpen}
        onClose={() => setShareOpen(false)}
        onCopyShareLink={handleCopyShareLink}
        shareCopied={shareCopied}
      />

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

export default App
