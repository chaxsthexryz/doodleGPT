import React, { useEffect, useRef, useState } from 'react'
import {
  Check,
  ChevronDown,
  Cpu,
  Download,
  FileImage,
  FileText,
  Megaphone,
  Pause,
  Play,
  RotateCcw,
  Share2,
  Video,
} from 'lucide-react'
import type { ModelState, PlaybackSpeed } from '../types/letter'

interface TopBarProps {
  handState: ModelState
  drawState: ModelState
  isAnimating: boolean
  isPaused: boolean
  speed: PlaybackSpeed
  showAdSlot: boolean
  exporting: string | null
  videoProgress: number | null
  shareCopied: boolean
  onTogglePause: () => void
  onReplayAll: () => void
  onChangeSpeed: (speed: PlaybackSpeed) => void
  onExportPng: () => void
  onExportPdf: () => void
  onExportSvg: () => void
  onExportVideo: () => void
  onCopyShareLink: () => void
  onOpenModels: () => void
  onToggleAdSlot: () => void
}

export const TopBar: React.FC<TopBarProps> = ({
  handState,
  drawState,
  isAnimating,
  isPaused,
  speed,
  showAdSlot,
  exporting,
  videoProgress,
  shareCopied,
  onTogglePause,
  onReplayAll,
  onChangeSpeed,
  onExportPng,
  onExportPdf,
  onExportSvg,
  onExportVideo,
  onCopyShareLink,
  onOpenModels,
  onToggleAdSlot,
}) => {
  const [exportOpen, setExportOpen] = useState(false)
  const exportWrapRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!exportOpen) return
    const handlePointerDown = (e: MouseEvent) => {
      if (exportWrapRef.current && !exportWrapRef.current.contains(e.target as Node)) {
        setExportOpen(false)
      }
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setExportOpen(false)
    }
    window.addEventListener('mousedown', handlePointerDown)
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('mousedown', handlePointerDown)
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [exportOpen])

  const handPct = handState.totalBytes
    ? Math.min(100, Math.round((handState.gotBytes / handState.totalBytes) * 100))
    : 0

  const exportLabel =
    exporting === 'png'
      ? 'Saving PNG…'
      : exporting === 'pdf'
        ? 'Saving PDF…'
        : exporting === 'svg'
          ? 'Saving SVG…'
          : exporting === 'video'
            ? `Video ${videoProgress ?? 0}%`
            : 'Export'

  return (
    <header className="topbar">
      <div className="topbar-brand">
        <span className="brand-wordmark">DrawGPT</span>
        <span className="brand-tag">Local Sketch &amp; Letter Studio</span>
        <button
          type="button"
          className={`model-pill status-${handState.status}`}
          onClick={onOpenModels}
          title="Inspect DrawGPT models or swap in your own trained .npz file"
        >
          <Cpu size={14} />
          <span>
            {handState.status === 'loading'
              ? `Loading handwriting (${handPct}%)`
              : handState.status === 'ready'
                ? handState.customName
                  ? `Custom: ${handState.customName}`
                  : `${handState.writers.length.toLocaleString()} hands${handState.fast ? ' · SIMD' : ''}`
                : handState.status === 'error'
                  ? 'Model error'
                  : 'Initializing…'}
            {drawState.status === 'ready' ? ' · Sketch ready' : ''}
          </span>
        </button>
      </div>

      <div className="topbar-controls">
        <div className="control-group toolbar-cluster" role="group" aria-label="Playback controls">
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onReplayAll}
            title="Replay the entire letter stroke by stroke"
          >
            <RotateCcw size={14} />
            <span>Replay</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-compact"
            onClick={onTogglePause}
            disabled={!isAnimating && !isPaused}
            title={isPaused ? 'Resume pen animation' : 'Pause pen animation'}
          >
            {isPaused ? <Play size={14} /> : <Pause size={14} />}
            <span>{isPaused ? 'Resume' : 'Pause'}</span>
          </button>
          <label className="speed-select" title="Pen playback speed">
            <span>Speed</span>
            <select
              value={String(speed)}
              onChange={(e) => {
                const v = e.target.value
                onChangeSpeed(v === 'instant' ? 'instant' : (Number(v) as PlaybackSpeed))
              }}
            >
              <option value="0.5">0.5×</option>
              <option value="1">1×</option>
              <option value="2">2×</option>
              <option value="instant">Instant</option>
            </select>
          </label>
        </div>

        <div className="control-group" role="group" aria-label="Share and export letter">
          <div className="export-dropdown" ref={exportWrapRef}>
            <button
              type="button"
              className="btn btn-primary btn-compact"
              aria-expanded={exportOpen}
              aria-haspopup="menu"
              disabled={Boolean(exporting)}
              onClick={() => setExportOpen((prev) => !prev)}
              title="Export your letter as PNG, PDF, SVG, or WebM timelapse video"
            >
              <Download size={14} />
              <span>{exportLabel}</span>
              <ChevronDown size={13} className={`export-chevron ${exportOpen ? 'is-open' : ''}`} />
            </button>

            {exportOpen && (
              <div className="export-menu" role="menu" aria-label="Export format options">
                <button
                  type="button"
                  role="menuitem"
                  className="export-menu-item"
                  onClick={() => {
                    setExportOpen(false)
                    onExportPng()
                  }}
                >
                  <FileImage size={15} />
                  <span>
                    <strong>PNG image</strong>
                    <small>High-resolution raster</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="export-menu-item"
                  onClick={() => {
                    setExportOpen(false)
                    onExportPdf()
                  }}
                >
                  <FileText size={15} />
                  <span>
                    <strong>Printable PDF</strong>
                    <small>Print-ready letter sheet</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="export-menu-item"
                  onClick={() => {
                    setExportOpen(false)
                    onExportSvg()
                  }}
                >
                  <Download size={15} />
                  <span>
                    <strong>Vector SVG</strong>
                    <small>Clean paths for plotters</small>
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="export-menu-item"
                  onClick={() => {
                    setExportOpen(false)
                    onExportVideo()
                  }}
                >
                  <Video size={15} />
                  <span>
                    <strong>Writing video</strong>
                    <small>Animated stroke timelapse (.webm)</small>
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            type="button"
            className={`btn btn-compact ${shareCopied ? 'btn-primary' : 'btn-secondary'}`}
            onClick={onCopyShareLink}
            title="Copy a sealed-envelope replay link to share this letter"
          >
            {shareCopied ? <Check size={14} /> : <Share2 size={14} />}
            <span>{shareCopied ? 'Copied!' : 'Share'}</span>
          </button>
        </div>

        <button
          type="button"
          className={`btn btn-ghost btn-compact ad-toggle-btn ${showAdSlot ? 'is-active' : ''}`}
          onClick={onToggleAdSlot}
          aria-pressed={showAdSlot}
          title={showAdSlot ? 'Hide sidebar ad placement preview' : 'Show sidebar ad placement preview'}
        >
          <Megaphone size={14} />
          <span>{showAdSlot ? 'Ads on' : 'Ads off'}</span>
        </button>
      </div>
    </header>
  )
}
