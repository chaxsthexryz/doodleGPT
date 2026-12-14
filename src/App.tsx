import { useCallback, useEffect, useRef, useState } from 'react'
import { CustomModelModal } from './components/CustomModelModal'
import { EnvelopeModal } from './components/EnvelopeModal'
import { GuideSection } from './components/GuideSection'
import { LeftPalette } from './components/LeftPalette'
import { LetterCanvas } from './components/LetterCanvas'
import { RightInspector } from './components/RightInspector'
import { TopBar } from './components/TopBar'
import {
  CURATED_DOODLES,
  curatedStrokesToPoints,
  type CuratedDoodle,
} from './data/curatedDoodles'
import {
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
  DrawingBlock,
  HandwritingBlock,
  LetterBlock,
  PaperTemplate,
  PaperTemplateId,
  PlaybackSpeed,
} from './types/letter'
import { exportLetterAsPdf, exportLetterAsPng, exportLetterAsSvg } from './utils/exportLetter'
import { exportLetterAsVideo } from './utils/exportVideo'
import {
  decodeLetterFromHash,
  encodeLetterToHash,
  hydrateSharedBlocks,
  serializeLetterPayload,
} from './utils/shareLink'

export function App() {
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
  const [replayAllNonce, setReplayAllNonce] = useState(0)
  const [redrawBlockNonce, setRedrawBlockNonce] = useState<Record<string, number>>({})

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

  // Subscribe to engine & auto-synthesize initial starter letter (or hydrate shared #letter= link)
  useEffect(() => {
    const unsub = penEngine.subscribe(setEngine)
    let cancelled = false

    const init = async () => {
      const hash = window.location.hash
      if (hash.startsWith('#letter=')) {
        const shared = await decodeLetterFromHash(hash)
        if (!cancelled && shared && PAPER_TEMPLATES[shared.t]) {
          const hydrated = hydrateSharedBlocks(shared, CURATED_DOODLES)
          setTemplateId(shared.t)
          setShowWaxSeal(Boolean(shared.wx))
          setShowStamp(Boolean(shared.st))
          setBlocks(hydrated)
          setIsSharedView(true)
          setEnvelopeOpen(true)
          setIsPaused(true)
          for (const b of hydrated) {
            if (b.kind === 'handwriting') runHandwritingBlock(b)
            else if (!b.isCurated) runDrawingBlock(b)
          }
          return
        }
      }

      for (const block of blocksRef.current) {
        if (block.kind === 'handwriting') runHandwritingBlock(block)
        else if (!block.isCurated) runDrawingBlock(block)
      }
    }

    void init()
    return () => {
      cancelled = true
      unsub()
      Object.values(debounceTimersRef.current).forEach((t) => window.clearTimeout(t))
    }
  }, [runDrawingBlock, runHandwritingBlock])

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
    if (newBlock.kind === 'handwriting') runHandwritingBlock(newBlock)
    else runDrawingBlock(newBlock)
  }

  const handleDropCuratedDoodle = (doodle: CuratedDoodle, x: number, y: number) => {
    setIsPaused(false)
    penEngine.setPaused(false)
    const newBlock: DrawingBlock = {
      id: nextBlockId('doodle'),
      kind: 'drawing',
      x,
      y,
      width: 170,
      height: 170,
      prompt: doodle.label.toLowerCase(),
      source: 'icons',
      isCurated: true,
      curatedId: doodle.id,
      guidance: 2.5,
      inkDensity: 0,
      inkColor: template.defaultInk,
      strokeWidth: 1.9,
      seed: 0,
      points: curatedStrokesToPoints(doodle.strokes),
      candidates: [],
      selectedCandidateIndex: 0,
      status: 'done',
    }
    setBlocks((prev) => [...prev, newBlock])
    setSelectedBlockId(newBlock.id)
    setRedrawBlockNonce((prev) => ({ ...prev, [newBlock.id]: 1 }))
  }

  const findOpenDrawingSpot = (w: number, h: number, tpl: PaperTemplate, list: LetterBlock[]) => {
    const pad = 14
    const boxes = list.map((b) => {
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

  const handleAddCuratedDoodle = (doodle: CuratedDoodle) => {
    const { x, y } = findOpenDrawingSpot(170, 170, template, blocks)
    handleDropCuratedDoodle(doodle, x, y)
  }

  const handleConvertCuratedToAi = (blockId: string) => {
    const target = blocks.find((b) => b.id === blockId)
    if (!target || target.kind !== 'drawing') return
    const updated: DrawingBlock = {
      ...target,
      isCurated: false,
      curatedId: undefined,
      source: 'icons',
      strokeHint: target.strokeHint ?? 12,
      seed: Math.floor(Math.random() * 10000),
      points: null,
      candidates: [],
      selectedCandidateIndex: 0,
      status: 'queued',
    }
    setBlocks((prev) => prev.map((b) => (b.id === blockId ? updated : b)))
    runDrawingBlock(updated)
  }

  const handleApplyCuratedMatch = (blockId: string, doodle: CuratedDoodle) => {
    penEngine.cancelBlockJobs(blockId)
    setIsPaused(false)
    penEngine.setPaused(false)
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== blockId || b.kind !== 'drawing') return b
        return {
          ...b,
          isCurated: true,
          curatedId: doodle.id,
          prompt: doodle.label.toLowerCase(),
          points: curatedStrokesToPoints(doodle.strokes),
          candidates: [],
          selectedCandidateIndex: 0,
          status: 'done',
          error: undefined,
        }
      })
    )
    setRedrawBlockNonce((prev) => ({ ...prev, [blockId]: (prev[blockId] ?? 0) + 1 }))
  }

  const handleDeleteBlockRef = useRef<(id: string) => void>(() => {})

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (document.activeElement?.tagName || '').toLowerCase()
      if (tag === 'input' || tag === 'textarea' || tag === 'select') return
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
    setBlocks((prev) => prev.map((b) => (b.id === id ? { ...b, x, y } : b)))
  }, [])

  const handleUpdateSize = useCallback((id: string, width: number, height?: number) => {
    setBlocks((prev) =>
      prev.map((b) => {
        if (b.id !== id) return b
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
    for (const b of starter) {
      if (b.kind === 'handwriting') runHandwritingBlock(b)
    }
  }

  const handleApplyOccasion = (occasion: OccasionId) => {
    for (const b of blocksRef.current) penEngine.cancelBlockJobs(b.id)
    setIsPaused(false)
    penEngine.setPaused(false)
    const starter = createOccasionBlocks(occasion, template)
    setBlocks(starter)
    setSelectedBlockId(null)
    setIsSharedView(false)
    for (const b of starter) {
      if (b.kind === 'handwriting') runHandwritingBlock(b)
    }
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

  const handleExportPng = async () => {
    if (!svgRef.current) return
    setExporting('png')
    try {
      await exportLetterAsPng(svgRef.current, template.width, template.height, `drawgpt-${template.id}.png`)
    } finally {
      setExporting(null)
    }
  }

  const handleExportPdf = async () => {
    if (!svgRef.current) return
    setExporting('pdf')
    try {
      await exportLetterAsPdf(
        svgRef.current,
        template.width,
        template.height,
        template.orientation,
        `drawgpt-${template.id}.pdf`
      )
    } finally {
      setExporting(null)
    }
  }

  const handleExportSvg = () => {
    if (!svgRef.current) return
    exportLetterAsSvg(svgRef.current, template.width, template.height, `drawgpt-${template.id}.svg`)
  }

  const handleExportVideo = async () => {
    if (!svgRef.current) return
    setExporting('video')
    setVideoProgress(0)
    try {
      await exportLetterAsVideo({
        svgEl: svgRef.current,
        template,
        blocks,
        onProgress: (pct) => setVideoProgress(pct),
      })
    } finally {
      setExporting(null)
      setVideoProgress(null)
    }
  }

  const handleCopyShareLink = async () => {
    const payload = serializeLetterPayload(templateId, showWaxSeal, showStamp, blocks)
    const hash = await encodeLetterToHash(payload)
    window.history.replaceState(null, '', hash)
    const fullUrl = window.location.href
    try {
      await navigator.clipboard.writeText(fullUrl)
    } catch {
      // Clipboard may be unavailable in non-secure contexts; hash is still updated in URL bar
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
    <div className="app-shell">
      <TopBar
        handState={engine.hand}
        drawState={engine.draw}
        isAnimating={isAnimating}
        isPaused={isPaused}
        speed={speed}
        showAdSlot={showAdSlot}
        exporting={exporting}
        videoProgress={videoProgress}
        shareCopied={shareCopied}
        onTogglePause={handleTogglePause}
        onReplayAll={handleReplayAll}
        onChangeSpeed={setSpeed}
        onExportPng={handleExportPng}
        onExportPdf={handleExportPdf}
        onExportSvg={handleExportSvg}
        onExportVideo={handleExportVideo}
        onCopyShareLink={handleCopyShareLink}
        onOpenModels={() => setModelsOpen(true)}
        onToggleAdSlot={() => setShowAdSlot((v) => !v)}
      />

      {isSharedView && !envelopeOpen && (
        <div className="shared-banner">
          <span>Viewing a shared letter — edit anything or export your copy.</span>
          <button type="button" className="btn btn-secondary btn-sm" onClick={handleResetSample}>
            Start my own letter
          </button>
        </div>
      )}

      <div className="studio-workspace">
        <LeftPalette
          activeTemplateId={templateId}
          showWaxSeal={showWaxSeal}
          showStamp={showStamp}
          onSelectTemplate={handleSelectTemplate}
          onToggleWaxSeal={() => setShowWaxSeal((v) => !v)}
          onToggleStamp={() => setShowStamp((v) => !v)}
          onAddPreset={handleAddPreset}
          onAddCuratedDoodle={handleAddCuratedDoodle}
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
          onDropCuratedDoodle={handleDropCuratedDoodle}
          onRedrawBlock={handleRedrawBlock}
          onDuplicateBlock={handleDuplicateBlock}
          onDeleteBlock={handleDeleteBlock}
          onFocusEditor={() => editorInputRef.current?.focus()}
          onAnimatingChange={setIsAnimating}
        />

        <RightInspector
          selectedBlock={selectedBlock}
          handState={engine.hand}
          drawState={engine.draw}
          showAdSlot={showAdSlot}
          editorInputRef={editorInputRef}
          onUpdateHandwriting={handleUpdateHandwriting}
          onUpdateDrawing={handleUpdateDrawing}
          onSelectDrawingCandidate={handleSelectDrawingCandidate}
          onConvertCuratedToAi={handleConvertCuratedToAi}
          onApplyCuratedMatch={handleApplyCuratedMatch}
          onRedrawBlock={handleRedrawBlock}
          onDeleteBlock={handleDeleteBlock}
          onHideAdSlot={() => setShowAdSlot(false)}
        />
      </div>

      <GuideSection />

      <CustomModelModal
        open={modelsOpen}
        handState={engine.hand}
        drawState={engine.draw}
        onClose={() => setModelsOpen(false)}
        onUploadModel={handleUploadCustomModel}
      />

      <EnvelopeModal
        open={envelopeOpen}
        onOpenWatch={handleOpenEnvelopeWatch}
        onSkipInstant={handleOpenEnvelopeInstant}
      />
    </div>
  )
}

export default App
