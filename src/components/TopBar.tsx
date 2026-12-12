import React from 'react'
import {
  Check,
  Cpu,
  Download,
  FileImage,
  FileText,
  Pause,
  Play,
  RotateCcw,
  Megaphone,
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
  const handPct = handState.totalBytes
    ? Math.min(100, Math.round((handState.gotBytes / handState.totalBytes) * 100))
    : 0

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
        <div className="control-group" role="group" aria-label="Playback controls">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onReplayAll}
            title="Replay the entire letter stroke by stroke"
          >
            <RotateCcw size={14} />
            <span>Replay</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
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

        <div className="control-group" role="group" aria-label="Export letter">
          <button
            type="button"
            className="btn btn-primary"
            onClick={onExportPng}
            disabled={Boolean(exporting)}
            title="Download high-resolution PNG image"
          >
            <FileImage size={14} />
            <span>{exporting === 'png' ? 'Saving…' : 'PNG'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onExportPdf}
            disabled={Boolean(exporting)}
            title="Download printable PDF letter"
          >
            <FileText size={14} />
            <span>{exporting === 'pdf' ? 'Saving…' : 'PDF'}</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onExportSvg}
            disabled={Boolean(exporting)}
            title="Download vector SVG strokes"
          >
            <Download size={14} />
            <span>SVG</span>
          </button>
          <button
            type="button"
            className="btn btn-secondary"
            onClick={onExportVideo}
            disabled={Boolean(exporting)}
            title="Record and download writing timelapse video"
          >
            <Video size={14} />
            <span>{exporting === 'video' ? `Video ${videoProgress ?? 0}%` : 'Video'}</span>
          </button>
          <button
            type="button"
            className={`btn ${shareCopied ? 'btn-primary' : 'btn-secondary'}`}
            onClick={onCopyShareLink}
            title="Copy a sealed-envelope replay link to share this letter"
          >
            {shareCopied ? <Check size={14} /> : <Share2 size={14} />}
            <span>{shareCopied ? 'Copied link!' : 'Share'}</span>
          </button>
        </div>

        <button
          type="button"
          className={`btn btn-ghost ${showAdSlot ? 'is-active' : ''}`}
          onClick={onToggleAdSlot}
          title="Toggle sidebar ad placement preview"
        >
          <Megaphone size={14} />
          <span>{showAdSlot ? 'Ad Preview On' : 'Ad Preview Off'}</span>
        </button>
      </div>
    </header>
  )
}
