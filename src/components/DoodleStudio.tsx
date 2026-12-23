import { Suspense, lazy, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { ArrowRight, Check, ChevronDown, Copy, Dices, Download, Droplets, FastForward, FileCode2, MoreHorizontal, RotateCw, Sparkles, Wand2 } from 'lucide-react'
import { SheetZoom } from './ui/SheetZoom'
import { DRAWING_IDEAS, INK_PRESETS } from '../data/templates'
import { penEngine, type EngineSnapshot } from '../engine/engineClient'
import type { PenType } from '../types/letter'
import { trackFeature, useToolChoices } from '../utils/analytics'
import { clearDraft, loadDraft, useAutosave } from '../utils/autosave'
import { penGroupAttrs, penLook, penStrokePath, slicePenStrokes } from '../utils/penTypes'
import { layoutDrawingBlock } from '../utils/strokeLayout'
import { WET_QUALITY_OPTIONS, copyCanvasPngToClipboard, detectDefaultWetQuality, type WetQuality } from '../utils/wetInkExport'
import { WET_NIB_PRESETS, WET_SPECIAL_INKS, WET_STANDARD_INKS } from '../utils/wetInkPresets'
import type { WetInkDoodleHandle } from './WetInkDoodleCanvas'
import { WetNibPreview } from './WetNibPreview'
import { PEN_OPTIONS, inkName } from './EditorPanels'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'

const WetInkDoodleCanvas = lazy(() => import('./WetInkDoodleCanvas'))

export const DOODLE_HANDOFF_KEY = 'tackii.doodle.handoff'
const DRAFT_KEY = 'doodle'
const DRAFT_VERSION = 1

const clampZoom = (v: number) => Math.max(0.4, Math.min(2.4, Math.round(v * 100) / 100))

interface DoodleDraft {
  prompt: string
  activePrompt: string
  detailId: string
  seed: number
  selectedIdx: number
  inkColor: string
  penType: PenType
  strokeWidth: number
  bgMode: 'checker' | 'white' | 'cream'
  polishLines: boolean
  wetInkMode: boolean
  wetNibId: string
  wetSpecialInkId: string | null
  wetPaperPreset: string
  wetInkColor: string
  candidates: Array<{ seed: number; points: number[] | null }>
}

interface CandidateTake {
  seed: number
  points: Float32Array | null
}

type DetailPreset = { id: string; label: string; short: string; strokes: number | null; defaultSource: string }
type PopId = 'detail' | 'ink' | 'pen' | 'bg' | 'paper' | 'download'

const WET_DOODLE_PAPERS = ['Cream office', 'Smooth notebook', 'Antique laid', 'Washi', 'Navy'] as const

const DETAIL_PRESETS: DetailPreset[] = [
  { id: 'icons', label: 'Clean Icon', short: 'Clean Icon', strokes: 12, defaultSource: 'icons' },
  { id: 'sketch', label: 'Hand Sketch', short: 'Sketch', strokes: 16, defaultSource: 'tuberlin' },
  { id: 'auto', label: 'Balanced (Auto)', short: 'Auto', strokes: null, defaultSource: '' },
  { id: 'simple', label: 'Minimal', short: 'Minimal', strokes: 8, defaultSource: 'seva' },
  { id: 'detailed', label: 'Detailed', short: 'Detailed', strokes: 18, defaultSource: 'tuberlin' },
]

const BG_MODES = [
  { id: 'checker', label: 'Transparent' },
  { id: 'white', label: 'White' },
  { id: 'cream', label: 'Cream' },
] as const

const CANVAS_SIZE = 520

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function buildStandaloneSvg(
  strokes: Array<Array<[number, number]>>,
  inkColor: string,
  penType: PenType,
  strokeWidth: number,
  forceSingleLine = false
): string {
  const effectivePen = forceSingleLine ? 'gel' : penType
  const look = penLook(effectivePen, strokeWidth, inkColor)
  const attrs = penGroupAttrs(look)
  const strokeAttr =
    attrs.stroke === 'none'
      ? ''
      : ` stroke="${attrs.stroke}" stroke-width="${attrs.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
  const fillAttr = `fill="${attrs.fill}"`
  const opacityAttr = attrs.opacity !== undefined ? ` opacity="${attrs.opacity}"` : ''
  const paths = strokes
    .map((pts, idx) => `  <path d="${penStrokePath(pts, effectivePen, strokeWidth, idx)}" />`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}" width="${CANVAS_SIZE}" height="${CANVAS_SIZE}">
<g ${fillAttr}${strokeAttr}${opacityAttr}>
${paths}
</g>
</svg>`
}

export function DoodleStudio() {
  const [engine, setEngine] = useState<EngineSnapshot>(() => penEngine.getSnapshot())
  const [tab, setTab] = useState<'text' | 'preview'>('text')
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [prompt, setPrompt] = useState('a coffee cup')
  const [activePrompt, setActivePrompt] = useState('a coffee cup')
  const [detailId, setDetailId] = useState<string>('icons')
  const [seed, setSeed] = useState(42)
  const [inkColor, setInkColor] = useState(INK_PRESETS[1].color)
  const [penType, setPenType] = useState<PenType>('gel')
  const [strokeWidth, setStrokeWidth] = useState(2.2)
  const [bgMode, setBgMode] = useState<'checker' | 'white' | 'cream'>('checker')
  const [polishLines, setPolishLines] = useState(true)
  const [wetInkMode, setWetInkMode] = useState(false)
  const [wetNibId, setWetNibId] = useState<string>('fountain-medium')
  const [wetSpecialInkId, setWetSpecialInkId] = useState<string | null>(null)
  const [wetPaperPreset, setWetPaperPreset] = useState<string>('Cream office')
  const [wetInkColor, setWetInkColor] = useState('#00aabf')
  const [wetQuality, setWetQuality] = useState<WetQuality>(() => detectDefaultWetQuality())
  const [candidates, setCandidates] = useState<CandidateTake[]>([])
  const [selectedIdx, setSelectedIdx] = useState(0)
  const [busy, setBusy] = useState(false)
  const [genError, setGenError] = useState<string | null>(null)
  const [ready, setReady] = useState(false)
  const dirtyRef = useRef(false)
  const [copiedSvg, setCopiedSvg] = useState(false)
  const [zoom, setZoomState] = useState(1)
  const zoomRef = useRef(1)
  zoomRef.current = zoom
  const stageScrollRef = useRef<HTMLDivElement>(null)
  const cardRef = useRef<HTMLDivElement>(null)
  const zoomAnchorRef = useRef<{ rx: number; ry: number; vx: number; vy: number } | null>(null)
  const setZoom = (next: number, clientX?: number, clientY?: number) => {
    const el = stageScrollRef.current
    const card = cardRef.current
    if (el && card && card.offsetWidth > 0 && card.offsetHeight > 0) {
      const sr = el.getBoundingClientRect()
      const cr = card.getBoundingClientRect()
      const vx = clientX != null ? clientX - sr.left : el.clientWidth / 2
      const vy = clientY != null ? clientY - sr.top : el.clientHeight / 2
      zoomAnchorRef.current = { rx: (sr.left + vx - cr.left) / cr.width, ry: (sr.top + vy - cr.top) / cr.height, vx, vy }
    }
    setZoomState(next)
  }
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; tileIdx: number | null } | null>(null)
  const [revealFrac, setRevealFrac] = useState(1)
  const animRafRef = useRef<number>(0)
  const promptInputRef = useRef<HTMLInputElement>(null)
  const clickTimerRef = useRef<number | null>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const wetRef = useRef<WetInkDoodleHandle | null>(null)

  useEffect(() => penEngine.subscribe(setEngine), [])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

  useEffect(() => {
    return () => {
      if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [moreOpen])

  useEffect(() => {
    const el = stageScrollRef.current
    if (!el) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      setZoom(clampZoom(zoomRef.current * Math.exp(-e.deltaY * 0.0025)), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [])

  useLayoutEffect(() => {
    const a = zoomAnchorRef.current
    zoomAnchorRef.current = null
    const el = stageScrollRef.current
    const card = cardRef.current
    if (!a || !el || !card) return
    const sr = el.getBoundingClientRect()
    const cr = card.getBoundingClientRect()
    el.scrollLeft += cr.left - sr.left + a.rx * cr.width - a.vx
    el.scrollTop += cr.top - sr.top + a.ry * cr.height - a.vy
  }, [zoom])

  const runGeneration = useCallback((nextPrompt: string, nextSeed: number, nextDetailId: string, markDirty = false) => {
    const clean = nextPrompt.trim()
    if (!clean) return
    if (markDirty) {
      dirtyRef.current = true
      trackFeature('doodle')
    }
    const preset = DETAIL_PRESETS.find((d) => d.id === nextDetailId) ?? DETAIL_PRESETS[0]
    setActivePrompt(clean)
    setSelectedIdx(0)
    setGenError(null)
    setBusy(true)
    setCandidates([
      { seed: nextSeed, points: null },
      { seed: nextSeed + 1, points: null },
      { seed: nextSeed + 2, points: null },
      { seed: nextSeed + 3, points: null },
    ])
    penEngine.enqueueDraw({
      blockId: 'doodle-studio-main',
      prompt: clean,
      source: preset.defaultSource,
      guidance: 2.0,
      ink: 0.72,
      strokes: preset.strokes,
      seed: nextSeed,
      count: 4,
      onFrame: (k, frameSeed, points) => {
        setCandidates((prev) => {
          const next = [...prev]
          next[k] = { seed: frameSeed, points }
          return next
        })
      },
      onDone: () => setBusy(false),
      onError: (msg) => {
        setBusy(false)
        // A failed model download only says "Failed to fetch".
        const loaded = penEngine.getSnapshot().draw.status === 'ready'
        const textMsg = (loaded && msg) || 'Could not load the sketch model. Check your connection and try again.'
        setGenError(textMsg)
        toast(textMsg, 'error')
      },
    })
  }, [])

  const startFresh = useCallback(() => {
    dirtyRef.current = false
    void clearDraft(DRAFT_KEY)
    setPrompt('a coffee cup')
    setDetailId('icons')
    setSeed(42)
    setInkColor(INK_PRESETS[1].color)
    setPenType('gel')
    setStrokeWidth(2.2)
    setBgMode('checker')
    setPolishLines(true)
    setWetInkMode(false)
    runGeneration('a coffee cup', 42, 'icons', false)
  }, [runGeneration])

  useEffect(() => {
    let live = true
    void (async () => {
      const saved = await loadDraft<DoodleDraft>(DRAFT_KEY, DRAFT_VERSION)
      if (!live) return
      if (saved && Array.isArray(saved.candidates) && saved.candidates.length) {
        dirtyRef.current = true
        setPrompt(saved.prompt || 'a coffee cup')
        setActivePrompt(saved.activePrompt || saved.prompt || 'a coffee cup')
        setDetailId(saved.detailId || 'icons')
        setSeed(saved.seed ?? 42)
        setSelectedIdx(Math.max(0, Math.min(saved.selectedIdx ?? 0, saved.candidates.length - 1)))
        if (saved.inkColor) setInkColor(saved.inkColor)
        if (saved.penType) setPenType(saved.penType)
        if (typeof saved.strokeWidth === 'number') setStrokeWidth(saved.strokeWidth)
        if (saved.bgMode) setBgMode(saved.bgMode)
        if (typeof saved.polishLines === 'boolean') setPolishLines(saved.polishLines)
        if (typeof saved.wetInkMode === 'boolean') setWetInkMode(saved.wetInkMode)
        if (saved.wetNibId) setWetNibId(saved.wetNibId)
        if (saved.wetSpecialInkId !== undefined) setWetSpecialInkId(saved.wetSpecialInkId)
        if (saved.wetPaperPreset) setWetPaperPreset(saved.wetPaperPreset)
        if (saved.wetInkColor) setWetInkColor(saved.wetInkColor)
        setCandidates(
          saved.candidates.map((c) => ({
            seed: c.seed,
            points: Array.isArray(c.points) ? Float32Array.from(c.points) : null,
          }))
        )
        toast('Picked up where you left off', 'success', { label: 'Start fresh', onClick: startFresh })
      } else {
        runGeneration('a coffee cup', 42, 'icons', false)
      }
      setReady(true)
    })()
    return () => {
      live = false
      penEngine.cancelBlockJobs('doodle-studio-main')
    }
  }, [runGeneration, startFresh])

  useAutosave(
    DRAFT_KEY,
    DRAFT_VERSION,
    ready,
    () =>
      dirtyRef.current && candidates.some((c) => c.points)
        ? ({
            prompt,
            activePrompt,
            detailId,
            seed,
            selectedIdx,
            inkColor,
            penType,
            strokeWidth,
            bgMode,
            polishLines,
            wetInkMode,
            wetNibId,
            wetSpecialInkId,
            wetPaperPreset,
            wetInkColor,
            candidates: candidates.map((c) => ({
              seed: c.seed,
              points: c.points ? Array.from(c.points) : null,
            })),
          } satisfies DoodleDraft)
        : null,
    [
      prompt,
      activePrompt,
      detailId,
      seed,
      selectedIdx,
      inkColor,
      penType,
      strokeWidth,
      bgMode,
      polishLines,
      wetInkMode,
      wetNibId,
      wetSpecialInkId,
      wetPaperPreset,
      wetInkColor,
      candidates,
      busy,
    ]
  )

  const selected = candidates[selectedIdx] ?? null
  const layout = useMemo(
    () => layoutDrawingBlock(selected?.points ?? null, CANVAS_SIZE, CANVAS_SIZE, polishLines),
    [selected?.points, polishLines]
  )

  const replayPreview = useCallback(() => {
    cancelAnimationFrame(animRafRef.current)
    if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
      setRevealFrac(1)
      return
    }
    setRevealFrac(0)
    const start = performance.now()
    const dur = 950
    const step = (now: number) => {
      const f = Math.min(1, (now - start) / dur)
      setRevealFrac(f)
      if (f < 1) animRafRef.current = requestAnimationFrame(step)
    }
    animRafRef.current = requestAnimationFrame(step)
  }, [])

  useEffect(() => {
    if (layout.totalPoints > 0) replayPreview()
    return () => cancelAnimationFrame(animRafRef.current)
  }, [selected?.seed, layout.totalPoints, replayPreview])

  const look = useMemo(() => penLook(penType, strokeWidth, inkColor), [penType, strokeWidth, inkColor])
  const groupAttrs = useMemo(() => penGroupAttrs(look), [look])
  const shown = useMemo(
    () => slicePenStrokes(layout.strokes, Math.max(1, Math.round(layout.totalPoints * revealFrac)), penType, strokeWidth),
    [layout.strokes, layout.totalPoints, revealFrac, penType, strokeWidth]
  )

  const slug = useMemo(
    () =>
      activePrompt
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'tackii-doodle',
    [activePrompt]
  )

  const getStrokesForTake = (idx?: number | null) => {
    if (idx == null) return layout.strokes
    return layoutDrawingBlock(candidates[idx]?.points ?? null, CANVAS_SIZE, CANVAS_SIZE, polishLines).strokes
  }

  const handleCopySvg = async (takeIdx?: number | null) => {
    const targetStrokes = getStrokesForTake(takeIdx)
    if (!targetStrokes.length) return
    const svgText = buildStandaloneSvg(targetStrokes, inkColor, penType, strokeWidth, true)
    try {
      await navigator.clipboard.writeText(svgText)
      setCopiedSvg(true)
      toast('Copied single-line SVG to clipboard')
      window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'copy' }))
      setTimeout(() => setCopiedSvg(false), 1800)
    } catch {
      toast('Clipboard permission blocked. Use Download instead.', 'error')
    }
  }

  const handleDownloadSvg = (takeIdx?: number | null) => {
    const targetStrokes = getStrokesForTake(takeIdx)
    if (!targetStrokes.length) return
    const svgText = buildStandaloneSvg(targetStrokes, inkColor, penType, strokeWidth, true)
    downloadBlob(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }), `${slug}-single-line.svg`)
    toast('Downloaded single-line SVG')
    window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'svg' }))
  }

  const rasterizeSvgCanvas = async (targetStrokes: Array<Array<[number, number]>>) => {
    const svgText = buildStandaloneSvg(targetStrokes, inkColor, penType, strokeWidth, false)
    const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const im = new Image()
        im.onload = () => resolve(im)
        im.onerror = () => reject(new Error('PNG conversion failed'))
        im.src = url
      })
      const out = document.createElement('canvas')
      out.width = 1600
      out.height = 1600
      const ctx = out.getContext('2d')!
      ctx.drawImage(img, 0, 0, 1600, 1600)
      return out
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  const handleDownloadPng = async (takeIdx?: number | null) => {
    const targetStrokes = getStrokesForTake(takeIdx)
    if (!targetStrokes.length) return
    const out = await rasterizeSvgCanvas(targetStrokes)
    const pngBlob = await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    )
    downloadBlob(pngBlob, `${slug}.png`)
    toast('Downloaded transparent PNG (1600×1600)')
    window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'png' }))
  }

  const handleCopyPng = async (takeIdx?: number | null) => {
    if (wetInkMode && takeIdx == null) {
      wetRef.current?.copyPng(true, slug)
      return
    }
    const targetStrokes = getStrokesForTake(takeIdx)
    if (!targetStrokes.length) return
    const out = await rasterizeSvgCanvas(targetStrokes)
    const res = await copyCanvasPngToClipboard(out, `${slug}.png`)
    toast(res === 'clipboard' ? 'Copied transparent PNG to clipboard' : 'Downloaded transparent PNG (1600×1600)')
    window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'copy' }))
  }

  const sendToNotebookHref = useMemo(() => {
    const preset = DETAIL_PRESETS.find((d) => d.id === detailId)
    const params = new URLSearchParams({
      doodle: activePrompt,
      ink: inkColor,
      seed: String(selected?.seed ?? seed),
    })
    if (preset?.strokes) params.set('strokes', String(preset.strokes))
    // After the #, so the browser never sends the prompt to a server or to analytics.
    return `/text-to-handwriting/#${params.toString()}`
  }, [activePrompt, inkColor, selected?.seed, seed, detailId])

  const saveDoodleHandoff = () => {
    if (!selected?.points?.length) return
    try {
      const preset = DETAIL_PRESETS.find((d) => d.id === detailId)
      sessionStorage.setItem(
        DOODLE_HANDOFF_KEY,
        JSON.stringify({
          prompt: activePrompt,
          points: Array.from(selected.points),
          ink: inkColor,
          penType,
          seed: selected.seed,
          strokes: preset?.strokes ?? null,
          source: preset?.defaultSource ?? '',
        })
      )
    } catch {
      // Fall back to query params if sessionStorage is unavailable.
    }
  }

  const pillProps = (id: PopId) => ({
    open: openPop === id,
    onOpenChange: (o: boolean) => setOpenPop(o ? id : null),
  })
  const pill = (label: string, value: ReactNode) => (
    <>
      <span className="ed-pill-label">{label}</span>
      <span className="ed-pill-value">{value}</span>
      <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" />
    </>
  )
  const replayCurrent = () => {
    if (wetInkMode) {
      wetRef.current?.replay()
    } else {
      replayPreview()
    }
  }

  const displayedInkColor = wetInkMode ? wetInkColor : inkColor
  const setDisplayedInkColor = (color: string) => {
    if (wetInkMode) setWetInkColor(color)
    else setInkColor(color)
  }

  const wetNibObj = WET_NIB_PRESETS.find((n) => n.id === wetNibId) ?? WET_NIB_PRESETS[0]
  const wetSpecialObj = wetSpecialInkId ? WET_SPECIAL_INKS.find((s) => s.id === wetSpecialInkId) ?? null : null
  const inkLabel = wetInkMode
    ? wetSpecialObj?.label ?? WET_STANDARD_INKS.find((c) => c.color.toLowerCase() === wetInkColor.toLowerCase())?.label ?? inkName(wetInkColor)
    : inkName(inkColor)
  const detailObj = DETAIL_PRESETS.find((d) => d.id === detailId) ?? DETAIL_PRESETS[0]
  const bgObj = BG_MODES.find((b) => b.id === bgMode) ?? BG_MODES[0]
  const strokeFill = `${((strokeWidth - 1.0) / 3.5) * 100}%`
  useToolChoices({
    drawing_style: detailObj.label,
    pen: wetInkMode ? wetNibObj.label : PEN_OPTIONS.find((p) => p.value === penType)?.label ?? penType,
    ink: inkLabel,
    paper: wetInkMode ? wetPaperPreset : bgObj.label,
    look: wetInkMode ? 'Wet ink' : 'Plain',
  })

  return (
    <div className="app-shell">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="doodle-hero-title">
          <h1 id="doodle-hero-title" className="ed-hero-title">
            Turn short prompts into <span className="ed-hero-hand">hand-drawn</span> doodles
          </h1>
          <p className="ed-hero-lede">
            Type an idea to get clean single-line sketches. Copy the SVG, send it to your Cricut, or drop it into a
            handwritten page.
          </p>
        </section>

        <section className="ed-card" aria-label="Doodle Generator">
          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <Sparkles size={16} />
            </span>
            <div className="ed-doc">
              <div className="ed-doc-title-wrap">
                <input
                  type="text"
                  className="ed-doc-title-input"
                  value={activePrompt}
                  readOnly
                  aria-label="Current doodle prompt"
                  size={Math.max(10, Math.min(30, activePrompt.length + 1))}
                />
              </div>
              <span className="ed-doc-meta">
                {candidates.length} {candidates.length === 1 ? 'take' : 'takes'} · {layout.strokes.length} strokes
              </span>
            </div>

            <div className="ed-top-actions" role="group" aria-label="Doodle actions">
              <Button tone="ghost" className="ed-top-secondary" disabled={!layout.strokes.length} onClick={replayCurrent}>
                Replay
              </Button>
              {wetInkMode && (
                <Button tone="ghost" className="ed-top-secondary" disabled={!layout.strokes.length} onClick={() => wetRef.current?.dryNow()}>
                  Dry now
                </Button>
              )}
              <Button tone="ghost" className="ed-top-secondary" disabled={!layout.strokes.length} onClick={() => void handleCopySvg()}>
                {copiedSvg ? 'Copied' : 'Copy SVG'}
              </Button>
              <a
                className="ui-btn ed-top-secondary"
                data-tone="ghost"
                data-size="md"
                href={sendToNotebookHref}
                style={{ textDecoration: 'none' }}
                onClick={saveDoodleHandoff}
              >
                In Handwriting <ArrowRight size={13} />
              </a>

              <Popover
                label="Download options"
                triggerClassName="ui-btn"
                triggerProps={{ 'data-tone': 'accent', 'data-size': 'md', disabled: !layout.strokes.length }}
                trigger={
                  <>
                    <span className="ui-btn-icon" aria-hidden="true">
                      <Download size={14} strokeWidth={2.2} />
                    </span>
                    Download
                  </>
                }
                {...pillProps('download')}
              >
                <div className="tool-dl-menu">
                  {wetInkMode && (
                    <>
                      <button
                        type="button"
                        className="tool-dl-item"
                        onClick={() => {
                          setOpenPop(null)
                          wetRef.current?.exportPng(true, slug)
                        }}
                      >
                        <span className="tool-dl-title">
                          <Droplets size={14} /> Wet-Ink Transparent PNG
                        </span>
                        <span className="tool-dl-sub">Paper removed &amp; auto-cropped</span>
                      </button>
                      <button
                        type="button"
                        className="tool-dl-item"
                        onClick={() => {
                          setOpenPop(null)
                          wetRef.current?.exportPng(false, slug)
                        }}
                      >
                        <span className="tool-dl-title">
                          <Download size={14} /> Wet-Ink Sheet PNG
                        </span>
                        <span className="tool-dl-sub">Includes paper grain &amp; ink sheen</span>
                      </button>
                    </>
                  )}
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      handleDownloadSvg()
                    }}
                  >
                    <span className="tool-dl-title">
                      <FileCode2 size={14} /> Single-Line SVG
                    </span>
                    <span className="tool-dl-sub">Open centerline paths for Cricut &amp; Figma</span>
                  </button>
                  {!wetInkMode && (
                    <button
                      type="button"
                      className="tool-dl-item"
                      onClick={() => {
                        setOpenPop(null)
                        void handleDownloadPng()
                      }}
                    >
                      <span className="tool-dl-title">
                        <Download size={14} /> Transparent PNG (1600px)
                      </span>
                      <span className="tool-dl-sub">Clean sticker for slides &amp; notes</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleCopyPng()
                    }}
                  >
                    <span className="tool-dl-title">
                      <Copy size={14} /> Copy Transparent PNG
                    </span>
                    <span className="tool-dl-sub">Paste directly into Figma, Docs, or slides</span>
                  </button>
                  <button
                    type="button"
                    className="tool-dl-item"
                    onClick={() => {
                      setOpenPop(null)
                      void handleCopySvg()
                    }}
                  >
                    <span className="tool-dl-title">
                      {copiedSvg ? <Check size={14} /> : <Copy size={14} />} Copy SVG code
                    </span>
                    <span className="tool-dl-sub">Paste directly into design tools</span>
                  </button>
                </div>
              </Popover>

              <div className="topbar-more" ref={moreRef}>
                <button
                  type="button"
                  className="topbar-more-trigger"
                  aria-label="More actions"
                  aria-expanded={moreOpen}
                  onClick={() => setMoreOpen((v) => !v)}
                >
                  <MoreHorizontal size={18} />
                </button>
                {moreOpen && (
                  <div className="topbar-menu" role="menu">
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        replayCurrent()
                      }}
                    >
                      <RotateCw size={15} /> Replay strokes
                    </button>
                    {wetInkMode && (
                      <button
                        type="button"
                        role="menuitem"
                        className="topbar-menu-item topbar-menu-phone"
                        onClick={() => {
                          setMoreOpen(false)
                          wetRef.current?.dryNow()
                        }}
                      >
                        <FastForward size={15} /> Dry ink
                      </button>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        void handleCopySvg()
                      }}
                    >
                      <Copy size={15} /> Copy SVG
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      onClick={() => {
                        setMoreOpen(false)
                        saveDoodleHandoff()
                        window.location.href = sendToNotebookHref
                      }}
                    >
                      <ArrowRight size={15} /> Open in Handwriting
                    </button>
                  </div>
                )}
              </div>
            </div>
          </header>

          <ChipTrack
            label="Studio view"
            className="ed-tabs"
            value={tab}
            options={[
              { value: 'text', label: 'Prompts' },
              { value: 'preview', label: 'Preview' },
            ]}
            onChange={setTab}
          />

          <div className="ed-body" data-tab={tab}>
            <section className="ed-text" aria-label="Prompt and takes">
              <div className="ed-toolbar" style={{ padding: '0 12px', gap: 6 }}>
                <form
                  className="ri-prompt"
                  style={{ flex: 1, height: 34 }}
                  onSubmit={(e) => {
                    e.preventDefault()
                    const nextSeed = Math.floor(Math.random() * 10000)
                    setSeed(nextSeed)
                    runGeneration(prompt, nextSeed, detailId, true)
                  }}
                >
                  <input
                    ref={promptInputRef}
                    type="text"
                    aria-label="What to draw"
                    value={prompt}
                    maxLength={80}
                    placeholder="a cat, a teapot, a sailboat…"
                    onChange={(e) => setPrompt(e.target.value)}
                  />
                  <Button type="submit" tone="dark" disabled={!prompt.trim()}>
                    Draw
                  </Button>
                </form>
                <button
                  type="button"
                  className="ui-tool"
                  title="Surprise me"
                  aria-label="Surprise me with a random prompt"
                  onClick={() => {
                    const idea = DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)]
                    const nextSeed = Math.floor(Math.random() * 10000)
                    setPrompt(idea)
                    setSeed(nextSeed)
                    runGeneration(idea, nextSeed, detailId, true)
                  }}
                >
                  <Dices size={16} />
                </button>
              </div>
              {/[^\x20-\x7E]/.test(prompt) && (
                <p className="cursive-note" style={{ margin: '6px 12px 0' }} role="status">
                  Works best with simple English words. Letters outside A–Z or emoji may draw loosely.
                </p>
              )}

              <div className="ed-elem-panel">
                <div className="tool-left-stack">
                  <div className="tool-left-section-label">
                    <span>Pick 1 of {Math.max(4, candidates.length)} takes</span>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <button
                        type="button"
                        className="ri-text-btn"
                        onClick={() => {
                          const nextSeed = Math.floor(Math.random() * 10000)
                          setSeed(nextSeed)
                          runGeneration(activePrompt, nextSeed, detailId, true)
                        }}
                      >
                        <RotateCw size={12} /> Redraw
                      </button>
                    </div>
                  </div>

                  <div className="ri-tiles" role="radiogroup" aria-label={`Pick one of ${Math.max(4, candidates.length)} drawings`}>
                    {candidates.map((take, idx) => {
                      const thumbLayout = layoutDrawingBlock(take?.points ?? null, 120, 120, polishLines)
                      const isSel = selectedIdx === idx
                      return (
                        <button
                          key={idx}
                          type="button"
                          className="ri-tile"
                          data-state={isSel ? 'selected' : busy && !thumbLayout.strokes.length ? 'loading' : 'idle'}
                          aria-pressed={isSel}
                          aria-label={`Variation ${idx + 1}`}
                          onClick={() => {
                            dirtyRef.current = true
                            setSelectedIdx(idx)
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault()
                            e.stopPropagation()
                            dirtyRef.current = true
                            setSelectedIdx(idx)
                            setCtxMenu({
                              tileIdx: idx,
                              x: Math.min(e.clientX, window.innerWidth - 230),
                              y: Math.min(e.clientY, window.innerHeight - 280),
                            })
                          }}
                        >
                          <span className="ri-tile-num">{idx + 1}</span>
                          {thumbLayout.strokes.length ? (
                            <svg viewBox="0 0 120 120">
                              <g fill="none" stroke={inkColor} strokeWidth={1.7} strokeLinecap="round" strokeLinejoin="round">
                                {thumbLayout.strokes.map((pts, sIdx) => (
                                  <path key={sIdx} d={penStrokePath(pts, 'gel', 1.7, sIdx)} />
                                ))}
                              </g>
                            </svg>
                          ) : (
                            <span className="ri-tile-wait">{busy ? 'Drawing…' : ''}</span>
                          )}
                        </button>
                      )
                    })}
                  </div>

                  <div className="tool-left-section-label" style={{ marginTop: 6 }}>
                    <span>Try an idea</span>
                  </div>
                  <div className="ri-ideas">
                    {DRAWING_IDEAS.slice(0, 8).map((idea) => (
                      <button
                        key={idea}
                        type="button"
                        className="ri-idea"
                        aria-pressed={activePrompt.toLowerCase() === idea.toLowerCase()}
                        onClick={() => {
                          const nextSeed = Math.floor(Math.random() * 10000)
                          setPrompt(idea)
                          setSeed(nextSeed)
                          runGeneration(idea, nextSeed, detailId, true)
                        }}
                      >
                        {idea}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </section>

            <section className="ed-preview" aria-label="Doodle preview">
              <div className="ed-settings" role="toolbar" aria-label="Doodle appearance settings">
                <button
                  type="button"
                  className="ed-pill wet-toggle-pill"
                  aria-pressed={polishLines}
                  title="Trim tiny hooks, smooth jitter, and close circular loops cleanly"
                  onClick={() => {
                    setOpenPop(null)
                    setPolishLines((v) => !v)
                  }}
                >
                  <Wand2 size={13} aria-hidden="true" />
                  <span>Polish</span>
                  <span className="wet-toggle-state">{polishLines ? 'On' : 'Off'}</span>
                </button>

                <button
                  type="button"
                  className="ed-pill wet-toggle-pill"
                  aria-pressed={wetInkMode}
                  title="Toggle live liquid fountain-pen ink and paper grain"
                  onClick={() => {
                    setOpenPop(null)
                    setWetInkMode((v) => !v)
                  }}
                >
                  <Droplets size={13} aria-hidden="true" />
                  <span>Wet Ink</span>
                  <span className="wet-toggle-state">{wetInkMode ? 'On' : 'Off'}</span>
                </button>

                <Popover
                  label="Detail level"
                  triggerClassName="ed-pill"
                  trigger={pill('Detail', detailObj.short)}
                  className="ed-popover"
                  {...pillProps('detail')}
                >
                  <Panel.Section title="Detail level">
                    <div className="tool-pop-list">
                      {DETAIL_PRESETS.map((d) => (
                        <button
                          key={d.id}
                          type="button"
                          className="tool-pop-item"
                          aria-pressed={detailId === d.id}
                          onClick={() => {
                            dirtyRef.current = true
                            setDetailId(d.id)
                            runGeneration(activePrompt, seed, d.id, true)
                          }}
                        >
                          <span>{d.label}</span>
                        </button>
                      ))}
                    </div>
                  </Panel.Section>
                </Popover>

                <Popover
                  label="Ink color"
                  triggerClassName="ed-pill"
                  trigger={pill(
                    'Ink',
                    <>
                      <span
                        className="ed-pill-dot"
                        style={{ background: wetInkMode && wetSpecialObj ? wetSpecialObj.swatch : displayedInkColor }}
                        aria-hidden="true"
                      />
                      {inkLabel}
                    </>
                  )}
                  className="ed-popover"
                  {...pillProps('ink')}
                >
                  <Panel.Section title="Ink">
                    <div className="ri-swatches">
                      {INK_PRESETS.map((p) => (
                        <Swatch
                          key={p.id}
                          label={p.name}
                          ink={p.id}
                          color={p.color}
                          selected={(!wetInkMode || wetSpecialInkId === null) && displayedInkColor.toLowerCase() === p.color.toLowerCase()}
                          onClick={() => {
                            setDisplayedInkColor(p.color)
                            if (wetInkMode) setWetSpecialInkId(null)
                          }}
                        />
                      ))}
                      <Swatch custom label="Custom color" onClick={() => colorInputRef.current?.click()} />
                      <input
                        ref={colorInputRef}
                        type="color"
                        className="ri-color-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={displayedInkColor}
                        onChange={(e) => {
                          dirtyRef.current = true
                          setDisplayedInkColor(e.target.value)
                          if (wetInkMode) setWetSpecialInkId(null)
                        }}
                      />
                    </div>
                    {wetInkMode && (
                      <>
                        <div className="tool-ink-section-label">Special wet finishes</div>
                        <div className="tool-pop-list">
                          {WET_SPECIAL_INKS.map((sp) => {
                            const active = wetSpecialInkId === sp.id
                            return (
                              <button
                                key={sp.id}
                                type="button"
                                className="tool-pop-item"
                                aria-pressed={active}
                                onClick={() => setWetSpecialInkId(active ? null : sp.id)}
                              >
                                <span className="tool-pop-dot" style={{ background: sp.swatch }} aria-hidden="true" />
                                <span>{sp.label}</span>
                              </button>
                            )
                          })}
                        </div>
                      </>
                    )}
                  </Panel.Section>
                </Popover>

                {wetInkMode ? (
                  <>
                    <Popover
                      label="Wet ink nib"
                      triggerClassName="ed-pill"
                      trigger={
                        <>
                          <span className="ed-pill-label">Pen</span>
                          <span className="ed-pill-value" style={{ minWidth: 0 }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 132, display: 'inline-block' }}>
                              {wetNibObj.label}
                            </span>
                          </span>
                          <ChevronDown size={14} className="ed-pill-chevron" aria-hidden="true" style={{ flexShrink: 0 }} />
                        </>
                      }
                      className="ed-popover"
                      {...pillProps('pen')}
                    >
                      <Panel.Section title="Nib hardware">
                        <div className="tool-pop-list">
                          {WET_NIB_PRESETS.map((n) => (
                            <button
                              key={n.id}
                              type="button"
                              className="tool-pop-item"
                              aria-pressed={wetNibId === n.id}
                              onClick={() => setWetNibId(n.id)}
                            >
                              <WetNibPreview nibId={n.id} color={wetInkColor} />
                              <span>{n.label}</span>
                            </button>
                          ))}
                        </div>
                      </Panel.Section>
                    </Popover>

                    <Popover
                      label="Paper surface and quality"
                      triggerClassName="ed-pill"
                      trigger={pill('Paper', wetPaperPreset)}
                      className="ed-popover"
                      {...pillProps('paper')}
                    >
                      <Panel.Section title="Paper surface">
                        <div className="tool-pop-list">
                          {WET_DOODLE_PAPERS.map((name) => (
                            <button
                              key={name}
                              type="button"
                              className="tool-pop-item"
                              aria-pressed={wetPaperPreset === name}
                              onClick={() => setWetPaperPreset(name)}
                            >
                              <span>{name}</span>
                            </button>
                          ))}
                        </div>
                        <div className="wet-quality-block">
                          <span className="wet-quality-label">Render quality</span>
                          <div className="ri-ideas" role="group" aria-label="Render quality">
                            {WET_QUALITY_OPTIONS.map((q) => (
                              <button
                                key={q.id}
                                type="button"
                                className="ri-idea"
                                aria-pressed={wetQuality === q.id}
                                onClick={() => setWetQuality(q.id)}
                              >
                                {q.label}
                              </button>
                            ))}
                          </div>
                        </div>
                      </Panel.Section>
                    </Popover>
                  </>
                ) : (
                  <>
                    <Popover
                      label="Pen type"
                      triggerClassName="ed-pill"
                      trigger={pill('Pen', penType.charAt(0).toUpperCase() + penType.slice(1))}
                      className="ed-popover"
                      {...pillProps('pen')}
                    >
                      <Panel.Section title="Pen">
                        <ChipTrack label="Pen type" className="ri-pens" value={penType} options={PEN_OPTIONS} onChange={setPenType} />
                        <label className="ri-slider">
                          <span className="ri-slider-labels">
                            <span>Stroke width</span>
                            <span className="ri-slider-value">{strokeWidth.toFixed(1)}</span>
                          </span>
                          <input
                            type="range"
                            min={1.0}
                            max={4.5}
                            step={0.1}
                            value={strokeWidth}
                            style={{ '--fill': strokeFill } as React.CSSProperties}
                            onChange={(e) => setStrokeWidth(Number(e.target.value))}
                          />
                        </label>
                      </Panel.Section>
                    </Popover>

                    <Popover
                      label="Backdrop"
                      triggerClassName="ed-pill"
                      trigger={pill('Backdrop', bgObj.label)}
                      className="ed-popover"
                      {...pillProps('bg')}
                    >
                      <Panel.Section title="Preview backdrop">
                        <div className="ri-ideas">
                          {BG_MODES.map((bg) => (
                            <button
                              key={bg.id}
                              type="button"
                              className="ri-idea"
                              aria-pressed={bgMode === bg.id}
                              onClick={() => setBgMode(bg.id)}
                            >
                              {bg.label}
                            </button>
                          ))}
                        </div>
                      </Panel.Section>
                    </Popover>
                  </>
                )}
              </div>

              <div className="tool-ed-stage">
                <div ref={stageScrollRef} className="tool-stage-scroll">
                  {wetInkMode && layout.strokes.length ? (
                    <div
                      ref={cardRef}
                      className="doodle-main-card doodle-wet-card"
                      style={{
                        cursor: 'pointer',
                        ...(zoom === 1
                          ? {}
                          : { width: `${Math.round(520 * zoom)}px`, maxWidth: 'none', flexShrink: 0 }),
                      }}
                      onClick={() => {
                        if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
                        clickTimerRef.current = window.setTimeout(() => {
                          clickTimerRef.current = null
                          replayCurrent()
                        }, 200)
                      }}
                      onDoubleClick={() => {
                        if (clickTimerRef.current !== null) {
                          clearTimeout(clickTimerRef.current)
                          clickTimerRef.current = null
                        }
                        setTab('text')
                        requestAnimationFrame(() => promptInputRef.current?.focus())
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setCtxMenu({
                          tileIdx: null,
                          x: Math.min(e.clientX, window.innerWidth - 230),
                          y: Math.min(e.clientY, window.innerHeight - 290),
                        })
                      }}
                    >
                      <Suspense fallback={<p className="tool-left-note">Loading wet-ink physics…</p>}>
                        <WetInkDoodleCanvas
                          ref={wetRef}
                          strokes={layout.strokes}
                          canvasSize={CANVAS_SIZE}
                          seed={selected?.seed ?? seed}
                          penPreset={wetNibId}
                          paperPreset={wetPaperPreset}
                          inkColor={wetInkColor}
                          specialInkId={wetSpecialInkId}
                          qualityLevel={wetQuality}
                        />
                      </Suspense>
                    </div>
                  ) : (
                    <div
                      ref={cardRef}
                      className={`doodle-main-card bg-${bgMode}`}
                      style={{
                        cursor: layout.strokes.length ? 'pointer' : undefined,
                        ...(zoom === 1
                          ? {}
                          : { width: `${Math.round(520 * zoom)}px`, maxWidth: 'none', flexShrink: 0 }),
                      }}
                      onClick={() => {
                        if (!layout.strokes.length) return
                        if (clickTimerRef.current !== null) clearTimeout(clickTimerRef.current)
                        clickTimerRef.current = window.setTimeout(() => {
                          clickTimerRef.current = null
                          replayCurrent()
                        }, 200)
                      }}
                      onDoubleClick={() => {
                        if (clickTimerRef.current !== null) {
                          clearTimeout(clickTimerRef.current)
                          clickTimerRef.current = null
                        }
                        setTab('text')
                        requestAnimationFrame(() => promptInputRef.current?.focus())
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        setCtxMenu({
                          tileIdx: null,
                          x: Math.min(e.clientX, window.innerWidth - 230),
                          y: Math.min(e.clientY, window.innerHeight - 290),
                        })
                      }}
                    >
                      {layout.strokes.length ? (
                        <svg viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`} width="100%" height="100%" aria-label={`Sketch of ${activePrompt}`}>
                          <g {...groupAttrs}>
                            {shown.paths.map((d, idx) => (
                              <path key={idx} d={d} />
                            ))}
                          </g>
                          {shown.penTip && <circle cx={shown.penTip[0]} cy={shown.penTip[1]} r={4.5} fill="#F25C05" />}
                        </svg>
                      ) : engine.draw.status === 'error' || genError ? (
                        <div className="tool-left-note" style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
                          <span>{genError || 'Could not load the sketch model. Check your connection and try again.'}</span>
                          <Button
                            tone="dark"
                            onClick={() => runGeneration(activePrompt || prompt, seed, detailId, false)}
                          >
                            Retry
                          </Button>
                        </div>
                      ) : engine.draw.status === 'loading' ? (
                        <p className="tool-left-note">
                          Loading model {engine.draw.totalBytes > 0 ? Math.min(99, Math.max(0, Math.round((engine.draw.gotBytes / engine.draw.totalBytes) * 100))) : 0}%…
                        </p>
                      ) : (
                        <p className="tool-left-note">
                          {busy ? 'Drawing 4 sketch takes…' : 'Enter a prompt on the left.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>

                <SheetZoom zoom={zoom} onChange={(next) => setZoom(next)} />

                {ctxMenu && (
                  <div
                    className="sheet-ctx-menu"
                    style={{ left: ctxMenu.x, top: ctxMenu.y }}
                    onMouseDown={(e) => e.stopPropagation()}
                    role="menu"
                  >
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      disabled={!getStrokesForTake(ctxMenu.tileIdx).length}
                      onClick={() => {
                        const target = ctxMenu.tileIdx
                        setCtxMenu(null)
                        if (target != null) setSelectedIdx(target)
                        requestAnimationFrame(() => replayCurrent())
                      }}
                    >
                      <span>{ctxMenu.tileIdx != null ? `Preview take #${ctxMenu.tileIdx + 1}` : 'Replay strokes'}</span>
                    </button>
                    {wetInkMode && ctxMenu.tileIdx == null && (
                      <button
                        type="button"
                        className="sheet-ctx-item"
                        role="menuitem"
                        onClick={() => {
                          setCtxMenu(null)
                          wetRef.current?.dryNow()
                        }}
                      >
                        <span>Dry ink instantly</span>
                      </button>
                    )}
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        const nextSeed = Math.floor(Math.random() * 10000)
                        setSeed(nextSeed)
                        runGeneration(activePrompt, nextSeed, detailId, true)
                      }}
                    >
                      <span>Redraw takes</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      onClick={() => {
                        setCtxMenu(null)
                        setTab('text')
                        requestAnimationFrame(() => promptInputRef.current?.focus())
                      }}
                    >
                      <span>Edit prompt</span>
                    </button>
                    <div className="sheet-ctx-sep" />
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      disabled={!getStrokesForTake(ctxMenu.tileIdx).length}
                      onClick={() => {
                        const target = ctxMenu.tileIdx
                        setCtxMenu(null)
                        void handleCopySvg(target)
                      }}
                    >
                      <span>Copy Single-Line SVG</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      disabled={!getStrokesForTake(ctxMenu.tileIdx).length}
                      onClick={() => {
                        const target = ctxMenu.tileIdx
                        setCtxMenu(null)
                        void handleCopyPng(target)
                      }}
                    >
                      <span>Copy Transparent PNG</span>
                    </button>
                    <button
                      type="button"
                      className="sheet-ctx-item"
                      role="menuitem"
                      disabled={!getStrokesForTake(ctxMenu.tileIdx).length}
                      onClick={() => {
                        const target = ctxMenu.tileIdx
                        setCtxMenu(null)
                        handleDownloadSvg(target)
                      }}
                    >
                      <span>Download Single-Line SVG</span>
                    </button>
                    {wetInkMode && ctxMenu.tileIdx == null ? (
                      <button
                        type="button"
                        className="sheet-ctx-item"
                        role="menuitem"
                        disabled={!layout.strokes.length}
                        onClick={() => {
                          setCtxMenu(null)
                          wetRef.current?.exportPng(true, slug)
                        }}
                      >
                        <span>Download Wet-Ink PNG</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="sheet-ctx-item"
                        role="menuitem"
                        disabled={!getStrokesForTake(ctxMenu.tileIdx).length}
                        onClick={() => {
                          const target = ctxMenu.tileIdx
                          setCtxMenu(null)
                          void handleDownloadPng(target)
                        }}
                      >
                        <span>Download Transparent PNG</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            </section>
          </div>
        </section>
      </div>
    </div>
  )
}
