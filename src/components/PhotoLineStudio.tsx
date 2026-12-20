import { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type DragEvent, type ReactNode } from 'react'
import { Check, ChevronDown, Copy, Download, Droplets, FileCode2, FileText, ImagePlus, Loader2, MoreHorizontal, PenLine, Play } from 'lucide-react'
import { INK_PRESETS } from '../data/templates'
import type { LineArtStatus, LineImage, Stroke, SubjectMask, SubjectStatus } from '../types/lineArt'
import { traceCenterlines } from '../utils/centerline'
import { classicLineArt } from '../utils/classicLines'
import { ACCEPTED_PHOTO_TYPES, loadPhoto } from '../utils/imageInput'
import { penStrokePath } from '../utils/penTypes'
import { buildStandaloneSvg, coloringPagePdf, downloadBlob, strokesSvgToPngBlob } from '../utils/strokeExport'
import { detectDefaultWetQuality } from '../utils/wetInkExport'
import type { WetInkDoodleHandle } from './WetInkDoodleCanvas'
import { inkName } from './EditorPanels'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'

const WetInkDoodleCanvas = lazy(() => import('./WetInkDoodleCanvas'))

type Photo = Awaited<ReturnType<typeof loadPhoto>>
type LineArtClient = typeof import('../engine/lineArtClient')
type SubjectClient = typeof import('../engine/subjectClient')
type Mode = 'quick' | 'detailed'
type PopId = 'ink' | 'line' | 'download'
type ExportId = 'svg' | 'png' | 'letter' | 'a4'

const CANVAS_SIZE = 520
const TRACE_DEBOUNCE_MS = 150

/** Delay and duration (seconds) per stroke so "Watch it draw" moves the pen at an even speed. */
function drawTimings(strokes: Stroke[]) {
  const lens = strokes.map((s) => {
    let len = 0
    for (let i = 1; i < s.length; i++) len += Math.hypot(s[i][0] - s[i - 1][0], s[i][1] - s[i - 1][1])
    return len + 2 // dots and tiny strokes still take a beat
  })
  const total = lens.reduce((a, b) => a + b, 0) || 1
  const dur = Math.min(6, 1.8 + strokes.length * 0.012)
  let acc = 0
  return lens.map((len) => {
    const t = { delay: (acc / total) * dur, dur: (len / total) * dur }
    acc += len
    return t
  })
}

function fileSlug(name: string) {
  return (
    name
      .replace(/\.[a-z0-9]+$/i, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 40) || 'photo'
  )
}

export function PhotoLineStudio() {
  const [tab, setTab] = useState<'photo' | 'drawing'>('photo')
  const [openPop, setOpenPop] = useState<PopId | null>(null)
  const [moreOpen, setMoreOpen] = useState(false)
  const [photo, setPhoto] = useState<Photo | null>(null)
  const [loadingPhoto, setLoadingPhoto] = useState(false)
  const [photoError, setPhotoError] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [mode, setMode] = useState<Mode>('quick')
  const [status, setStatus] = useState<LineArtStatus>({ state: 'idle' })
  const [detailed, setDetailed] = useState<{ photo: Photo; line: LineImage } | null>(null)
  const [detailedBusy, setDetailedBusy] = useState(false)
  const [detailedError, setDetailedError] = useState('')
  const [detail, setDetail] = useState(0.45)
  const [cleanEdges, setCleanEdges] = useState(true)
  const [removeBg, setRemoveBg] = useState(true)
  const [subjectStatus, setSubjectStatus] = useState<SubjectStatus>({ state: 'idle' })
  // Per-photo cutout result: mask is null when no person was found or the run failed.
  const [subject, setSubject] = useState<{ photo: Photo; mask: SubjectMask | null; failed: boolean } | null>(null)
  const [subjectBusy, setSubjectBusy] = useState(false)
  const [lineWeight, setLineWeight] = useState(1.8)
  const [inkColor, setInkColor] = useState(INK_PRESETS[1].color)
  const [wetInkMode, setWetInkMode] = useState(false)
  const [wetQuality] = useState(() => detectDefaultWetQuality())
  const [strokes, setStrokes] = useState<Stroke[]>([])
  const [tracing, setTracing] = useState(false)
  const [play, setPlay] = useState<{ id: number; strokes: Stroke[] } | null>(null)
  const [exporting, setExporting] = useState<ExportId | null>(null)
  const [copiedSvg, setCopiedSvg] = useState(false)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const colorInputRef = useRef<HTMLInputElement>(null)
  const moreRef = useRef<HTMLDivElement>(null)
  const wetRef = useRef<WetInkDoodleHandle | null>(null)
  const clientRef = useRef<LineArtClient | null>(null)
  const subjectRef = useRef<SubjectClient | null>(null)
  const modePicked = useRef(false)
  const autoPlay = useRef(false)
  const photoReq = useRef(0)
  const unsubs = useRef<Array<() => void>>([])
  useEffect(() => () => unsubs.current.splice(0).forEach((off) => off()), [])

  const useDetailed = mode === 'detailed' && !!photo && detailed?.photo === photo
  const detailedLine = useDetailed ? detailed?.line ?? null : null
  const hasDrawing = strokes.length > 0
  const subjectUnavailableNow = subjectStatus.state === 'unavailable' || subjectStatus.state === 'error'
  const subjectDone = removeBg && !subjectUnavailableNow && !!photo && subject?.photo === photo
  const subjectMask = subjectDone ? subject?.mask ?? null : null

  // The model client (and ONNX Runtime behind it) loads only once a photo is chosen, never on page load.
  const startModel = useCallback(async () => {
    if (clientRef.current) return
    try {
      const client = await import('../engine/lineArtClient')
      clientRef.current = client
      unsubs.current.push(client.onLineArtStatus(setStatus))
      client.preloadLineArt()
    } catch {
      setStatus({ state: 'unavailable' })
    }
  }, [])

  // The cutout model (MODNet) also loads only after a photo is chosen, and only while Remove background is on.
  const startSubject = useCallback(async () => {
    if (subjectRef.current) return
    try {
      const client = await import('../engine/subjectClient')
      subjectRef.current = client
      unsubs.current.push(client.onSubjectStatus(setSubjectStatus))
      client.preloadSubject()
    } catch {
      setSubjectStatus({ state: 'unavailable' })
    }
  }, [])

  useEffect(() => {
    if (!photo || !removeBg) return
    // preloadSubject() also retries a download that was unavailable earlier.
    if (subjectRef.current) subjectRef.current.preloadSubject()
    else void startSubject()
  }, [photo, removeBg, startSubject])

  // Cutout pass: once per photo when the model is ready; the drawing is then traced again with the mask.
  useEffect(() => {
    const client = subjectRef.current
    if (!photo || !removeBg || !client || subjectStatus.state !== 'ready' || subject?.photo === photo) return
    let alive = true
    setSubjectBusy(true)
    client
      .runSubjectMask(photo.image)
      .then((mask) => {
        if (!alive) return
        const usable = client.isUsableSubject(mask)
        setSubjectBusy(false)
        setSubject({ photo, mask: usable ? mask : null, failed: false })
        // The background is about to vanish, so replay "watch it draw" on the cleaner drawing.
        if (usable) autoPlay.current = true
      })
      .catch(() => {
        if (!alive) return
        setSubjectBusy(false)
        setSubject({ photo, mask: null, failed: true })
      })
    return () => {
      alive = false
      setSubjectBusy(false)
    }
  }, [photo, removeBg, subjectStatus.state, subject])

  const handleFile = useCallback(
    async (file: File) => {
      // Only the most recently chosen photo may land, even if an earlier one decodes later.
      const req = ++photoReq.current
      setLoadingPhoto(true)
      setPhotoError('')
      try {
        const next = await loadPhoto(file)
        if (req !== photoReq.current) {
          URL.revokeObjectURL(next.previewUrl)
          return
        }
        autoPlay.current = true
        setStrokes([])
        setPlay(null)
        setPhoto(next)
        setDetailedError('')
        setTab('drawing')
        void startModel()
        // Retry a model download that failed earlier (for example after a dropped connection).
        clientRef.current?.preloadLineArt()
      } catch (err) {
        if (req !== photoReq.current) return
        setPhotoError(err instanceof Error && err.message ? err.message : 'Could not open that photo. Try a JPG or PNG.')
        setTab('photo')
      } finally {
        if (req === photoReq.current) setLoadingPhoto(false)
      }
    },
    [startModel]
  )

  useEffect(() => {
    if (!photo) return
    return () => URL.revokeObjectURL(photo.previewUrl)
  }, [photo])

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const file = Array.from(e.clipboardData?.files ?? []).find((f) => f.type.startsWith('image/'))
      if (!file) return
      e.preventDefault()
      void handleFile(file)
    }
    window.addEventListener('paste', onPaste)
    return () => window.removeEventListener('paste', onPaste)
  }, [handleFile])

  useEffect(() => {
    if (!moreOpen) return
    const onDown = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    return () => window.removeEventListener('mousedown', onDown)
  }, [moreOpen])

  // Detailed pass: runs once per photo when the model is ready, then swaps in unless the user chose Quick.
  useEffect(() => {
    const client = clientRef.current
    if (!photo || !client || status.state !== 'ready' || detailed?.photo === photo) return
    let alive = true
    setDetailedBusy(true)
    setDetailedError('')
    client
      .runLineArt(photo.image)
      .then((line) => {
        if (!alive) return
        setDetailedBusy(false)
        setDetailed({ photo, line })
        if (!modePicked.current) {
          // The drawing is about to change, so replay "watch it draw" on the detailed version.
          autoPlay.current = true
          setMode('detailed')
        }
      })
      .catch(() => {
        if (!alive) return
        setDetailedBusy(false)
        setDetailedError('Detailed mode could not draw this photo, so Quick is shown.')
      })
    return () => {
      alive = false
    }
  }, [photo, status.state, detailed])

  // shortcut: tracing runs on the main thread after a 150 ms debounce; move it to a worker if large photos stutter.
  useEffect(() => {
    if (!photo) return
    setTracing(true)
    const timer = window.setTimeout(() => {
      try {
        const mask = subjectMask ?? undefined
        const line = detailedLine ?? classicLineArt(photo.image, { detail, mask })
        const next = traceCenterlines(line, { detail, cleanEdges, canvasSize: CANVAS_SIZE, mask })
        if (autoPlay.current) {
          autoPlay.current = false
          setPlay((p) => ({ id: (p?.id ?? 0) + 1, strokes: next }))
        }
        setStrokes(next)
      } catch {
        toast('Could not draw this photo. Try another one.', 'error')
      }
      setTracing(false)
    }, TRACE_DEBOUNCE_MS)
    return () => window.clearTimeout(timer)
  }, [photo, detail, cleanEdges, detailedLine, subjectMask])

  const timings = useMemo(() => drawTimings(strokes), [strokes])
  const animating = !wetInkMode && play !== null && play.strokes === strokes
  const paths = useMemo(() => strokes.map((pts, i) => penStrokePath(pts, 'gel', lineWeight, i)), [strokes, lineWeight])

  const replay = () => {
    if (!hasDrawing) return
    if (wetInkMode) wetRef.current?.replay()
    else setPlay((p) => ({ id: (p?.id ?? 0) + 1, strokes }))
  }

  const slug = photo ? `${fileSlug(photo.name)}-line-drawing` : 'tackii-line-drawing'
  const svgText = () => buildStandaloneSvg(strokes, inkColor, 'gel', lineWeight, true, CANVAS_SIZE)

  const handleCopySvg = async () => {
    if (!hasDrawing) return
    try {
      await navigator.clipboard.writeText(svgText())
      setCopiedSvg(true)
      toast('Copied single-line SVG')
      window.setTimeout(() => setCopiedSvg(false), 1500)
    } catch {
      toast('Clipboard is blocked here. Use Download instead.', 'error')
    }
  }

  const runExport = async (id: ExportId) => {
    if (!hasDrawing || exporting) return
    setOpenPop(null)
    setExporting(id)
    try {
      if (id === 'svg') {
        downloadBlob(new Blob([svgText()], { type: 'image/svg+xml;charset=utf-8' }), `${slug}.svg`)
        toast('Downloaded single-line SVG')
      } else if (id === 'png') {
        const svg = buildStandaloneSvg(strokes, inkColor, 'gel', lineWeight, false, CANVAS_SIZE)
        downloadBlob(await strokesSvgToPngBlob(svg), `${slug}.png`)
        toast('Downloaded transparent PNG')
      } else {
        const blob = await coloringPagePdf(strokes, { paper: id, strokeWidth: lineWeight, canvasSize: CANVAS_SIZE })
        downloadBlob(blob, `${slug}-coloring-page-${id}.pdf`)
        toast('Downloaded coloring page PDF')
      }
    } catch {
      toast('Could not create that file. Nothing was downloaded, please try again.', 'error')
    } finally {
      setExporting(null)
    }
  }

  const pickMode = (next: Mode) => {
    modePicked.current = true
    setMode(next)
  }

  const onDragOver = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragOver(true)
  }
  const onDragLeave = (e: DragEvent) => {
    if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDragOver(false)
  }
  const onDrop = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes('Files')) return
    e.preventDefault()
    setDragOver(false)
    const file = e.dataTransfer.files[0]
    if (file) void handleFile(file)
  }
  const choosePhoto = () => fileInputRef.current?.click()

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

  const unavailable = status.state === 'unavailable' || status.state === 'error'
  const progressPct = status.progress !== undefined ? Math.round(status.progress * 100) : null
  let detailedNote: string
  if (unavailable) detailedNote = 'Detailed mode is not available right now. Quick mode works offline.'
  else if (detailedError) detailedNote = detailedError
  else if (!photo || status.state === 'idle') detailedNote = 'Detailed mode loads after you add a photo.'
  else if (status.state === 'downloading')
    detailedNote = `Downloading the detail model${progressPct !== null ? ` (${progressPct}%)` : ''}. Quick is shown meanwhile.`
  else if (detailedBusy) detailedNote = 'Drawing the detailed version…'
  else detailedNote = 'Detailed picks up soft edges like hair and fabric.'

  const subjectUnavailable = subjectStatus.state === 'unavailable' || subjectStatus.state === 'error'
  const subjectPct = subjectStatus.progress !== undefined ? Math.round(subjectStatus.progress * 100) : null
  const subjectDownloading = removeBg && !!photo && subjectStatus.state === 'downloading'
  let subjectNote = 'Finds the person in your photo and drops the room behind. Works best on people.'
  if (removeBg && photo) {
    if (subjectUnavailable) subjectNote = 'Background removal is not available right now, so the whole photo is drawn.'
    else if (subjectDone && subject?.failed) subjectNote = 'Could not find the person in this photo, so the whole photo is drawn.'
    else if (subjectDone && !subjectMask) subjectNote = 'No person found, so the whole photo is drawn.'
    else if (subjectDownloading)
      subjectNote = `Downloading the background model${subjectPct !== null ? ` (${subjectPct}%)` : ''}. The whole photo is shown meanwhile.`
    else if (subjectBusy) subjectNote = 'Finding the person…'
  }

  const shownMode = useDetailed ? 'Detailed' : 'Quick'
  const lineFill = `${((lineWeight - 0.8) / 3.2) * 100}%`
  const exportLabel: Record<ExportId, string> = { svg: 'Saving…', png: 'Rendering…', letter: 'Building PDF…', a4: 'Building PDF…' }

  const dlItem = (id: ExportId, icon: ReactNode, title: string, sub: string) => (
    <button type="button" className="tool-dl-item" disabled={!!exporting} onClick={() => void runExport(id)}>
      <span className="tool-dl-title">
        {icon} {title}
      </span>
      <span className="tool-dl-sub">{sub}</span>
    </button>
  )

  return (
    <div className="app-shell pl-studio">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="photo-line-hero-title">
          <h1 id="photo-line-hero-title" className="ed-hero-title">
            Turn a photo into a <span className="ed-hero-hand">line drawing</span>
          </h1>
          <p className="ed-hero-lede">
            Drop in a photo and get clean pen lines you can export as a single-line SVG for Cricut, a transparent PNG
            or a printable coloring page. Everything runs in your browser, so the photo stays on your device.
          </p>
        </section>

        <section
          className="ed-card"
          aria-label="Photo to line drawing"
          data-over={dragOver || undefined}
          onDragOver={onDragOver}
          onDragLeave={onDragLeave}
          onDrop={onDrop}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPTED_PHOTO_TYPES}
            className="pl-file-input"
            tabIndex={-1}
            aria-hidden="true"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) void handleFile(file)
            }}
          />

          <header className="ed-top">
            <span className="ed-doc-icon" aria-hidden="true">
              <PenLine size={16} />
            </span>
            <div className="ed-doc">
              <span className="ed-doc-title-input pl-doc-title">{photo ? photo.name : 'Photo to line drawing'}</span>
              <span className="ed-doc-meta" aria-live="polite">
                {!photo ? 'No photo yet' : tracing && !hasDrawing ? 'Drawing…' : `${shownMode} · ${strokes.length} strokes`}
              </span>
            </div>

            <div className="ed-top-actions" role="group" aria-label="Drawing actions">
              <Button tone="ghost" className="ed-top-secondary" disabled={!hasDrawing} onClick={replay}>
                Watch it draw
              </Button>
              <Button tone="ghost" className="ed-top-secondary" disabled={!hasDrawing} onClick={() => void handleCopySvg()}>
                {copiedSvg ? 'Copied' : 'Copy SVG'}
              </Button>

              <Popover
                label="Download options"
                triggerClassName="ui-btn"
                triggerProps={{
                  'data-tone': 'accent',
                  'data-size': 'md',
                  disabled: !hasDrawing,
                  'aria-busy': exporting ? true : undefined,
                }}
                trigger={
                  <>
                    <span className="ui-btn-icon" aria-hidden="true">
                      {exporting ? <Loader2 size={14} className="pl-spin" /> : <Download size={14} strokeWidth={2.2} />}
                    </span>
                    {exporting ? exportLabel[exporting] : 'Download'}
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
                          <Droplets size={14} /> Wet-ink transparent PNG
                        </span>
                        <span className="tool-dl-sub">Paper removed and cropped</span>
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
                          <Download size={14} /> Wet-ink sheet PNG
                        </span>
                        <span className="tool-dl-sub">With paper grain and ink sheen</span>
                      </button>
                    </>
                  )}
                  {dlItem('svg', <FileCode2 size={14} />, 'Single-line SVG', 'Open paths for Cricut pens and plotters')}
                  {dlItem('png', <Download size={14} />, 'Transparent PNG (1600px)', 'Clean lines for slides, notes and stickers')}
                  {dlItem('letter', <FileText size={14} />, 'Coloring page PDF (US Letter)', 'Black lines, ready to print')}
                  {dlItem('a4', <FileText size={14} />, 'Coloring page PDF (A4)', 'Black lines, ready to print')}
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
                    <span className="tool-dl-sub">Paste into Figma or other design tools</span>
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
                        choosePhoto()
                      }}
                    >
                      <ImagePlus size={15} /> {photo ? 'Change photo' : 'Choose photo'}
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      disabled={!hasDrawing}
                      onClick={() => {
                        setMoreOpen(false)
                        setTab('drawing')
                        replay()
                      }}
                    >
                      <Play size={15} /> Watch it draw
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      className="topbar-menu-item topbar-menu-phone"
                      disabled={!hasDrawing}
                      onClick={() => {
                        setMoreOpen(false)
                        void handleCopySvg()
                      }}
                    >
                      <Copy size={15} /> Copy SVG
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
              { value: 'photo', label: 'Photo' },
              { value: 'drawing', label: 'Drawing' },
            ]}
            onChange={setTab}
          />

          <div className="ed-body" data-tab={tab === 'photo' ? 'text' : 'preview'}>
            <section className="ed-text" aria-label="Photo and drawing settings">
              <div className="ed-toolbar">
                <Button
                  tone="dark"
                  size="md"
                  icon={loadingPhoto ? <Loader2 size={14} className="pl-spin" /> : <ImagePlus size={14} />}
                  aria-busy={loadingPhoto || undefined}
                  onClick={choosePhoto}
                >
                  {loadingPhoto ? 'Opening…' : photo ? 'Change photo' : 'Choose photo'}
                </Button>
                <span className="pl-toolbar-hint">or drop or paste one</span>
              </div>

              <div className="ed-elem-panel">
                <div className="tool-left-stack">
                  {photo ? (
                    <figure className="pl-photo">
                      <img src={photo.previewUrl} alt="Your photo" width={photo.width} height={photo.height} />
                      <figcaption>
                        {photo.width} × {photo.height}px · stays on this device
                      </figcaption>
                    </figure>
                  ) : (
                    <button
                      type="button"
                      className="pl-drop"
                      data-over={dragOver || undefined}
                      data-busy={loadingPhoto || undefined}
                      aria-busy={loadingPhoto || undefined}
                      onClick={choosePhoto}
                    >
                      <ImagePlus size={26} className="pl-drop-icon" aria-hidden="true" />
                      <span className="pl-drop-title">{loadingPhoto ? 'Opening photo…' : 'Drop a photo here'}</span>
                      <span>
                        or <u>choose one</u>. JPG, PNG or WEBP.
                      </span>
                    </button>
                  )}
                  {photoError && (
                    <p className="pl-note" data-tone="error" role="alert">
                      {photoError}
                    </p>
                  )}

                  <div className="tool-left-section-label">
                    <span>Drawing mode</span>
                  </div>
                  <div className="ri-ideas" role="group" aria-label="Drawing mode">
                    <button type="button" className="ri-idea" aria-pressed={!useDetailed} onClick={() => pickMode('quick')}>
                      Quick
                    </button>
                    <button
                      type="button"
                      className="ri-idea"
                      aria-pressed={useDetailed}
                      disabled={unavailable}
                      aria-describedby="pl-detailed-note"
                      onClick={() => pickMode('detailed')}
                    >
                      Detailed
                    </button>
                  </div>
                  <div className="pl-mode-note">
                    <p id="pl-detailed-note" className="tool-left-note" aria-live="polite">
                      {detailedNote}
                    </p>
                    {status.state === 'downloading' && (
                      <div
                        className="pl-progress"
                        role="progressbar"
                        aria-label="Detail model download"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={progressPct ?? undefined}
                        data-indeterminate={progressPct === null || undefined}
                      >
                        <span style={{ transform: `scaleX(${progressPct !== null ? progressPct / 100 : 0.3})` }} />
                      </div>
                    )}
                  </div>

                  <label className="lp-toggle">
                    <input
                      type="checkbox"
                      checked={removeBg && !subjectUnavailable}
                      disabled={subjectUnavailable}
                      aria-describedby="pl-subject-note"
                      onChange={(e) => setRemoveBg(e.target.checked)}
                    />
                    Remove background
                  </label>
                  <div className="pl-mode-note">
                    <p id="pl-subject-note" className="tool-left-note" aria-live="polite">
                      {subjectNote}
                    </p>
                    {subjectDownloading && (
                      <div
                        className="pl-progress"
                        role="progressbar"
                        aria-label="Background model download"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={subjectPct ?? undefined}
                        data-indeterminate={subjectPct === null || undefined}
                      >
                        <span style={{ transform: `scaleX(${subjectPct !== null ? subjectPct / 100 : 0.3})` }} />
                      </div>
                    )}
                  </div>

                  <label className="ri-slider">
                    <span className="ri-slider-labels">
                      <span>Detail</span>
                      <span className="ri-slider-value">{Math.round(detail * 100)}%</span>
                    </span>
                    <input
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={Math.round(detail * 100)}
                      style={{ '--fill': `${detail * 100}%` } as CSSProperties}
                      onChange={(e) => setDetail(Number(e.target.value) / 100)}
                    />
                  </label>

                  <label className="lp-toggle">
                    <input type="checkbox" checked={cleanEdges} onChange={(e) => setCleanEdges(e.target.checked)} />
                    Clean edges (drop clutter along the border)
                  </label>
                </div>
              </div>

              <div className="ed-text-foot">
                <span>Your photo never leaves this device</span>
              </div>
            </section>

            <section className="ed-preview" aria-label="Line drawing preview">
              <div className="ed-settings" role="toolbar" aria-label="Drawing appearance">
                <button
                  type="button"
                  className="ed-pill wet-toggle-pill"
                  aria-pressed={wetInkMode}
                  title="Render the drawing in wet fountain-pen ink"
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
                  label="Ink color"
                  triggerClassName="ed-pill"
                  trigger={pill(
                    'Ink',
                    <>
                      <span className="ed-pill-dot" style={{ background: inkColor }} aria-hidden="true" />
                      {inkName(inkColor)}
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
                          selected={inkColor.toLowerCase() === p.color.toLowerCase()}
                          onClick={() => setInkColor(p.color)}
                        />
                      ))}
                      <Swatch custom label="Custom color" onClick={() => colorInputRef.current?.click()} />
                      <input
                        ref={colorInputRef}
                        type="color"
                        className="ri-color-input"
                        tabIndex={-1}
                        aria-hidden="true"
                        value={inkColor}
                        onChange={(e) => setInkColor(e.target.value)}
                      />
                    </div>
                  </Panel.Section>
                </Popover>

                {!wetInkMode && (
                  <Popover
                    label="Line weight"
                    triggerClassName="ed-pill"
                    trigger={pill('Line', lineWeight.toFixed(1))}
                    className="ed-popover"
                    {...pillProps('line')}
                  >
                    <Panel.Section title="Line weight">
                      <label className="ri-slider">
                        <span className="ri-slider-labels">
                          <span>Stroke width</span>
                          <span className="ri-slider-value">{lineWeight.toFixed(1)}</span>
                        </span>
                        <input
                          type="range"
                          min={0.8}
                          max={4}
                          step={0.1}
                          value={lineWeight}
                          style={{ '--fill': lineFill } as CSSProperties}
                          onChange={(e) => setLineWeight(Number(e.target.value))}
                        />
                      </label>
                    </Panel.Section>
                  </Popover>
                )}
              </div>

              <div className="tool-ed-stage">
                {wetInkMode && hasDrawing ? (
                  <div className="doodle-main-card doodle-wet-card">
                    <Suspense fallback={<p className="tool-left-note">Loading wet ink…</p>}>
                      <WetInkDoodleCanvas
                        ref={wetRef}
                        strokes={strokes}
                        canvasSize={CANVAS_SIZE}
                        seed={7}
                        penPreset="Flex nib, iron gall"
                        paperPreset="Cream office"
                        inkColor={inkColor}
                        qualityLevel={wetQuality}
                      />
                    </Suspense>
                  </div>
                ) : (
                  <div className="doodle-main-card bg-white pl-canvas" data-busy={tracing || undefined}>
                    {hasDrawing ? (
                      <svg viewBox={`0 0 ${CANVAS_SIZE} ${CANVAS_SIZE}`} width="100%" height="100%" role="img" aria-label="Line drawing of your photo">
                        <g
                          key={animating ? `play-${play?.id}` : 'still'}
                          className={animating ? 'pl-draw' : undefined}
                          fill="none"
                          stroke={inkColor}
                          strokeWidth={lineWeight}
                          strokeLinecap="round"
                          strokeLinejoin="round"
                        >
                          {paths.map((d, i) => (
                            <path
                              key={i}
                              d={d}
                              pathLength={animating ? 1 : undefined}
                              style={
                                animating
                                  ? ({ '--w': `${timings[i].delay.toFixed(3)}s`, '--d': `${timings[i].dur.toFixed(3)}s` } as CSSProperties)
                                  : undefined
                              }
                            />
                          ))}
                        </g>
                      </svg>
                    ) : photo ? (
                      <p className="tool-left-note">
                        {tracing || loadingPhoto ? 'Drawing your photo…' : 'No lines found. Raise Detail or try another photo.'}
                      </p>
                    ) : (
                      <div className="pl-empty">
                        <p className="tool-left-note">Your line drawing shows up here.</p>
                        <Button tone="dark" size="md" icon={<ImagePlus size={14} />} onClick={choosePhoto}>
                          Choose photo
                        </Button>
                      </div>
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
