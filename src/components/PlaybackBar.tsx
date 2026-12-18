import { Pause, Play } from 'lucide-react'
import type { PlaybackSpeed } from '../types/letter'
import { Button } from './ui/Button'

/**
 * Writing-in-progress playback strip (Doop "C-03 Writing in progress").
 * Contract: show while `isAnimating`; pause/resume via `onTogglePause`, replay all strokes via
 * `onReplayAll`, speed via `speed`/`onChangeSpeed`. "Skip to end" sets speed 'instant'.
 * App hides the ToolDock while this shows (see revamp_notes/E.md).
 */
export interface PlaybackBarProps {
  isAnimating: boolean
  isPaused: boolean
  speed: PlaybackSpeed
  onTogglePause: () => void
  onReplayAll: () => void
  onChangeSpeed: (speed: PlaybackSpeed) => void
  /** 1-based line being written, and the line count. Without them the bar reads "Writing your letter". */
  line?: number
  lineCount?: number
  /** 0-1 overall progress. Without it the bar is indeterminate. */
  progress?: number
}

const NEXT_SPEED: Record<Exclude<PlaybackSpeed, 'instant'>, PlaybackSpeed> = { 0.5: 1, 1: 2, 2: 0.5 }

export function PlaybackBar({
  isAnimating,
  isPaused,
  speed,
  onTogglePause,
  onChangeSpeed,
  line,
  lineCount,
  progress,
}: PlaybackBarProps) {
  if (!isAnimating) return null

  const pct = progress === undefined ? null : Math.round(Math.min(1, Math.max(0, progress)) * 100)
  const label =
    line && lineCount ? `Writing line ${Math.min(line, lineCount)} of ${lineCount}` : 'Writing your letter'
  const shownSpeed = speed === 'instant' ? 1 : speed

  return (
    <div className="pb" role="region" aria-label="Playback">
      <button
        type="button"
        className="pb-toggle"
        onClick={onTogglePause}
        aria-label={isPaused ? 'Resume writing' : 'Pause writing'}
      >
        {isPaused ? <Play size={16} fill="currentColor" /> : <Pause size={16} fill="currentColor" />}
      </button>

      <div className="pb-status">
        <div className="pb-status-row">
          <span className="pb-label">{isPaused ? `Paused · ${label.toLowerCase()}` : label}</span>
          {pct !== null && <span className="pb-pct dlg-num">{pct}%</span>}
        </div>
        <div
          className="dlg-bar pb-bar"
          role="progressbar"
          aria-label="Writing progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={pct ?? undefined}
          data-indeterminate={pct === null || undefined}
        >
          <i style={pct === null ? undefined : { width: `${pct}%` }} />
        </div>
      </div>

      <button
        type="button"
        className="pb-speed"
        onClick={() => onChangeSpeed(NEXT_SPEED[shownSpeed])}
        aria-label={`Speed ${shownSpeed}×, change speed`}
      >
        Speed {shownSpeed}×
      </button>
      <Button tone="ghost" className="pb-skip" onClick={() => onChangeSpeed('instant')}>
        Skip to end
      </Button>
    </div>
  )
}
