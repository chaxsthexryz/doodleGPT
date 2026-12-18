import { useEffect, type FC } from 'react'
import { Eraser, MousePointer2, Pause, PenLine, Play, Sparkles, Type, Undo2 } from 'lucide-react'
import type { EditorTool, PlaybackSpeed } from '../types/letter'
import { ToolButton } from './ui/ToolButton'

/**
 * Bottom-center floating tool dock (Doop "C: Canvas studio").
 * Contract: `tool` is the active EditorTool; `onSetTool` switches it.
 * Playback controls: `speed`/`onChangeSpeed`, `isPaused`/`onTogglePause`.
 * `onUndo` is optional (disabled until wired). `isAnimating` is optional: when given,
 * pause is disabled while nothing is drawing.
 */
export interface ToolDockProps {
  tool: EditorTool
  onSetTool: (tool: EditorTool) => void
  speed: PlaybackSpeed
  onChangeSpeed: (speed: PlaybackSpeed) => void
  isPaused: boolean
  onTogglePause: () => void
  onUndo?: () => void
  isAnimating?: boolean
}

const TOOLS: ReadonlyArray<{ id: EditorTool; key: string; name: string; Icon: typeof Type }> = [
  { id: 'select', key: 'v', name: 'Select', Icon: MousePointer2 },
  { id: 'text', key: 't', name: 'Text', Icon: Type },
  { id: 'doodle', key: 'd', name: 'AI doodle', Icon: Sparkles },
  { id: 'pen', key: 'p', name: 'Pen', Icon: PenLine },
  { id: 'eraser', key: 'e', name: 'Eraser', Icon: Eraser },
]

const SPEEDS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '0.5', label: '0.5×' },
  { value: '1', label: '1×' },
  { value: '2', label: '2×' },
  { value: 'instant', label: 'Instant' },
]

export const ToolDock: FC<ToolDockProps> = ({
  tool,
  onSetTool,
  speed,
  onChangeSpeed,
  isPaused,
  onTogglePause,
  onUndo,
  isAnimating,
}) => {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return
      const el = e.target as HTMLElement | null
      if (el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))) return
      // Keys belong to an open dialog, not the canvas behind it.
      if (el?.closest?.('[role="dialog"], dialog')) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
      const hit = TOOLS.find((t) => t.key === e.key.toLowerCase())
      if (!hit) return
      e.preventDefault()
      onSetTool(hit.id)
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onSetTool])

  return (
    <div className="tool-dock" role="group" aria-label="Canvas tools">
      {TOOLS.map(({ id, key, name, Icon }) => (
        <ToolButton
          key={id}
          label={`${name} (${key.toUpperCase()})`}
          icon={<Icon size={18} strokeWidth={1.8} />}
          active={tool === id}
          onClick={() => onSetTool(id)}
        />
      ))}

      <span className="tool-dock-sep" role="separator" aria-orientation="vertical" />

      <ToolButton
        label="Undo"
        icon={<Undo2 size={18} strokeWidth={1.8} />}
        aria-pressed={undefined}
        disabled={!onUndo}
        onClick={onUndo}
      />
      <ToolButton
        label={isPaused ? 'Resume pen playback' : 'Pause pen playback'}
        icon={isPaused ? <Play size={18} strokeWidth={1.8} /> : <Pause size={18} strokeWidth={1.8} />}
        aria-pressed={undefined}
        disabled={isAnimating === false && !isPaused}
        onClick={onTogglePause}
      />
      <select
        className="tool-dock-speed"
        aria-label="Pen playback speed"
        title="Pen playback speed"
        value={String(speed)}
        onChange={(e) => {
          const v = e.target.value
          onChangeSpeed(v === 'instant' ? 'instant' : (Number(v) as PlaybackSpeed))
        }}
      >
        {SPEEDS.map((s) => (
          <option key={s.value} value={s.value}>
            {s.label}
          </option>
        ))}
      </select>
    </div>
  )
}
