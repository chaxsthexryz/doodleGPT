import { useEffect, useId, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'

const FOCUSABLE =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

export interface DialogFrameProps {
  open: boolean
  /** Esc, the close button and (unless closeOnScrim is false) a scrim click call this. */
  onClose: () => void
  title: ReactNode
  /** Muted line under the title. */
  description?: ReactNode
  /** Hide the X button (e.g. the envelope, which must be opened). */
  hideClose?: boolean
  closeOnScrim?: boolean
  className?: string
  children: ReactNode
}

/**
 * Shared modal shell for the C-04/C-05 dialog style: dim scrim, white 16px card, labelled title,
 * focus trap, Esc closes, focus returns to the opener. Used by Download, Share, Envelope, CustomModel.
 */
export function DialogFrame({
  open,
  onClose,
  title,
  description,
  hideClose = false,
  closeOnScrim = true,
  className,
  children,
}: DialogFrameProps) {
  const titleId = useId()
  const descId = useId()
  const cardRef = useRef<HTMLDivElement>(null)
  // App passes inline arrows; keep the latest without re-running the focus effect every render.
  const onCloseRef = useRef(onClose)
  onCloseRef.current = onClose

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    const card = cardRef.current
    const first = card?.querySelector<HTMLElement>('[data-autofocus]') ?? card?.querySelector<HTMLElement>(FOCUSABLE)
    ;(first ?? card)?.focus()

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        onCloseRef.current()
        return
      }
      if (e.key !== 'Tab' || !card) return
      const items = Array.from(card.querySelectorAll<HTMLElement>(FOCUSABLE))
      if (items.length === 0) {
        e.preventDefault()
        return
      }
      const firstItem = items[0]
      const lastItem = items[items.length - 1]
      if (e.shiftKey && (document.activeElement === firstItem || !card.contains(document.activeElement))) {
        e.preventDefault()
        lastItem.focus()
      } else if (!e.shiftKey && (document.activeElement === lastItem || !card.contains(document.activeElement))) {
        e.preventDefault()
        firstItem.focus()
      }
    }
    document.addEventListener('keydown', onKeyDown, true)
    return () => {
      document.removeEventListener('keydown', onKeyDown, true)
      if (opener && document.contains(opener)) opener.focus()
    }
  }, [open])

  if (!open) return null

  return (
    <div
      className="dlg-scrim"
      onMouseDown={(e) => {
        if (closeOnScrim && e.target === e.currentTarget) onClose()
      }}
    >
      <div
        ref={cardRef}
        className={className ? `dlg ${className}` : 'dlg'}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        aria-describedby={description ? descId : undefined}
        tabIndex={-1}
      >
        <header className="dlg-head">
          <h2 id={titleId} className="dlg-title">
            {title}
          </h2>
          {!hideClose && (
            <button type="button" className="dlg-close" onClick={onClose} aria-label="Close">
              <X size={16} aria-hidden="true" />
            </button>
          )}
        </header>
        {description && (
          <p id={descId} className="dlg-desc">
            {description}
          </p>
        )}
        {children}
      </div>
    </div>
  )
}

export type DownloadFormat = 'png' | 'pdf' | 'svg' | 'video'
export type DownloadSize = 'small' | 'large' | 'print'

/** Passed to the export handlers. */
export interface DownloadOptions {
  size: DownloadSize
  /** Target long-edge pixels for the chosen size. */
  pixels: number
  /** Every page, or only the page in view. */
  pages: 'all' | 'current'
}

/**
 * Download dialog (Doop "C-04 Download dialog"), opened from TopBar's Download button.
 * Contract: visible when `open`; `onClose` dismisses. Export actions call the App handlers.
 * `exporting` is 'png' | 'pdf' | 'video' | null while a job runs; `videoProgress` is 0-100 or null.
 */
export interface DownloadDialogProps {
  open: boolean
  onClose: () => void
  /** Resolve when the file is saved; reject to roll the button back. */
  onExportPng: (opts?: DownloadOptions) => void | Promise<void>
  onExportPdf: (opts?: DownloadOptions) => void | Promise<void>
  onExportSvg: (opts?: DownloadOptions) => void | Promise<void>
  onExportVideo: (opts?: DownloadOptions) => void | Promise<void>
  onCancelExport?: () => void
  exporting: string | null
  videoProgress: number | null
  pageCount: number
  /** 0-based page in view. */
  currentPage: number
}

const FORMATS: ReadonlyArray<{ id: DownloadFormat; label: string; hint: string }> = [
  { id: 'pdf', label: 'PDF', hint: 'Print' },
  { id: 'png', label: 'PNG', hint: 'Image' },
  { id: 'svg', label: 'SVG', hint: 'Cricut' },
  { id: 'video', label: 'Video', hint: 'Writes itself' },
]

const SIZES: ReadonlyArray<{ value: DownloadSize; label: string; pixels: number }> = [
  { value: 'small', label: 'HD · 1280 px', pixels: 1280 },
  { value: 'large', label: 'Full HD · 1920 px', pixels: 1920 },
  { value: 'print', label: '4K · 3840 px', pixels: 3840 },
]

export function DownloadDialog({
  open,
  onClose,
  onExportPng,
  onExportPdf,
  onExportSvg,
  onExportVideo,
  onCancelExport,
  exporting,
  videoProgress,
  pageCount,
  currentPage,
}: DownloadDialogProps) {
  const [format, setFormat] = useState<DownloadFormat>('pdf')
  const [size, setSize] = useState<DownloadSize>('large')
  const [pages, setPages] = useState<'all' | 'current'>('all')
  const busy = exporting !== null
  const hasSize = format === 'png' || format === 'pdf'
  // SVG is always the page in view; video always writes every page.
  const hasPages = pageCount > 1 && hasSize
  const pageScope = format === 'svg' ? 'current' : format === 'video' ? 'all' : hasPages ? pages : 'all'
  const label = FORMATS.find((f) => f.id === format)!.label

  // idle → saving (page fills) → done (check, green) → idle. Driven by the real export promise.
  const [phase, setPhase] = useState<'idle' | 'saving' | 'done'>('idle')
  const resetTimer = useRef<number>()
  useEffect(() => () => window.clearTimeout(resetTimer.current), [])

  const run = async () => {
    if (phase !== 'idle') return
    const opts: DownloadOptions = { size, pixels: SIZES.find((s) => s.value === size)!.pixels, pages: pageScope }
    setPhase('saving')
    try {
      if (format === 'png') await onExportPng(opts)
      else if (format === 'pdf') await onExportPdf(opts)
      else if (format === 'svg') await onExportSvg(opts)
      else await onExportVideo(opts)
    } catch {
      setPhase('idle') // App already raised the error toast
      return
    }
    setPhase('done')
    resetTimer.current = window.setTimeout(() => setPhase('idle'), 1600)
  }
  const fill = phase === 'done' ? 1 : format === 'video' && videoProgress !== null ? videoProgress / 100 : null
  const scopeText =
    pageCount < 2 ? '' : pageScope === 'all' ? ` · ${pageCount} pages` : ` · page ${currentPage + 1}`
  const buttonLabel = phase === 'saving' ? 'Downloading…' : phase === 'done' ? 'Downloaded' : `Download ${label}${scopeText}`

  return (
    <DialogFrame
      open={open}
      onClose={() => {
        if (busy) onCancelExport?.()
        setPhase('idle')
        onClose()
      }}
      title="Download your letter"
      className="dlg-download"
    >
      <div className="dlg-body">
        <div className="dlg-field" role="group" aria-label="Format">
          <span className="dlg-label" aria-hidden="true">
            Format
          </span>
          <div className="dl-formats">
            {FORMATS.map((f) => (
              <button
                key={f.id}
                type="button"
                aria-pressed={format === f.id}
                className="dl-format"
                data-state={format === f.id ? 'selected' : 'default'}
                onClick={() => setFormat(f.id)}
                disabled={busy}
              >
                <span className="dl-format-name">{f.label}</span>
                <span className="dl-format-hint">{f.hint}</span>
              </button>
            ))}
          </div>
        </div>

        {hasSize && (
          <div className="dlg-field">
            <span className="dlg-label" aria-hidden="true">
              Size
            </span>
            <ChipTrack label="Size" value={size} options={SIZES} onChange={setSize} className="dlg-segmented" />
          </div>
        )}

        {hasPages && (
          <div className="dlg-field">
            <span className="dlg-label" aria-hidden="true">
              Pages
            </span>
            <ChipTrack
              label="Pages"
              value={pages}
              options={[
                { value: 'all', label: `All ${pageCount}` },
                { value: 'current', label: `This page (${currentPage + 1})` },
              ]}
              onChange={setPages}
              className="dlg-segmented"
            />
            {format === 'png' && pages === 'all' && <p className="dlg-hint">One PNG per page, saved one after another.</p>}
          </div>
        )}
        {pageCount > 1 && format === 'svg' && <p className="dlg-hint">SVG saves the page in view (page {currentPage + 1}).</p>}

        {exporting === 'video' && (
          <div className="dl-progress" role="status">
            <div className="dl-progress-row">
              <span>Recording the pen</span>
              <span className="dlg-num">{Math.round(videoProgress ?? 0)}%</span>
            </div>
            <div
              className="dlg-bar"
              role="progressbar"
              aria-label="Video export"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={Math.round(videoProgress ?? 0)}
            >
              <i style={{ width: `${videoProgress ?? 0}%` }} />
            </div>
          </div>
        )}
      </div>

      <footer className="dlg-foot">
        <span className="dlg-foot-note">No watermark</span>
        <Button
          tone="ghost"
          className="dlg-btn-outline"
          onClick={() => {
            if (busy) onCancelExport?.()
            setPhase('idle')
            onClose()
          }}
        >
          Cancel
        </Button>
        {/* Motion inspired by Motion Brew download-button (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/download-button */}
        <Button
          tone="accent"
          className="dl-go"
          data-phase={phase}
          aria-busy={phase === 'saving'}
          style={fill === null ? undefined : ({ '--dl-fill': fill } as CSSProperties)}
          icon={<PageIcon />}
          onClick={run}
          disabled={busy && phase === 'idle'}
        >
          <span className="dl-go-label">
            <span key={buttonLabel}>{buttonLabel}</span>
          </span>
        </Button>
      </footer>
    </DialogFrame>
  )
}

/** Page with a folded corner: arrow at rest, fills from the bottom while saving, check when done. */
function PageIcon() {
  return (
    <svg className="dl-page" width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <defs>
        <clipPath id="dl-page-clip">
          <path d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2z" />
        </clipPath>
      </defs>
      <g clipPath="url(#dl-page-clip)">
        <rect className="dl-page-liquid" x="3" y="2" width="18" height="20" />
      </g>
      <path className="dl-page-outline" d="M6 2h8l6 6v12a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2zM14 2v6h6" />
      <path className="dl-page-arrow" d="M12 11v6m-3-3 3 3 3-3" />
      <path className="dl-page-check" d="m8.5 15 2.5 2.5 4.5-5" pathLength={1} />
    </svg>
  )
}
