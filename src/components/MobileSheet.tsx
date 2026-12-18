import { useEffect, useRef, useState, type PointerEvent } from 'react'
import { Layers } from 'lucide-react'
import type { EditorTool } from '../types/letter'
import { ChipTrack } from './ui/Chip'

type SheetTab = 'text' | 'doodle' | 'ink' | 'layers'

const TAB_FOR_TOOL: Record<EditorTool, SheetTab> = {
  select: 'layers',
  text: 'text',
  doodle: 'doodle',
  pen: 'ink',
  eraser: 'ink',
}

const TABS: ReadonlyArray<{ value: SheetTab; label: string }> = [
  { value: 'text', label: 'Text' },
  { value: 'doodle', label: 'Doodle' },
  { value: 'ink', label: 'Ink' },
  { value: 'layers', label: 'Layers' },
]

const SWIPE_PX = 24

/**
 * Phone bottom sheet (Doop M-01/M-02) plus the tablet "layers" rail button.
 * Renders only chrome: the existing `.panel-left` / `.panel-right` are moved into the sheet by
 * styles/mobile.css, which reads `data-tab` / `data-panel` / `data-state` here (via :has) to show
 * the right panel and sections. Below 768px only; the rail shows at 768–959px. Hidden elsewhere.
 */
export function MobileSheet({ tool }: { tool: EditorTool }) {
  const [tab, setTab] = useState<SheetTab>(TAB_FOR_TOOL[tool])
  const [expanded, setExpanded] = useState(false)
  const [railOpen, setRailOpen] = useState(false)
  const dragY = useRef<number | null>(null)
  const swiped = useRef(false)

  // The active tool picks the tab; the user can still switch tabs by hand.
  useEffect(() => setTab(TAB_FOR_TOOL[tool]), [tool])

  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    dragY.current = e.clientY
    swiped.current = false
    e.currentTarget.setPointerCapture(e.pointerId)
  }

  const onPointerUp = (e: PointerEvent<HTMLButtonElement>) => {
    if (dragY.current === null) return
    const dy = e.clientY - dragY.current
    dragY.current = null
    if (Math.abs(dy) < SWIPE_PX) return
    swiped.current = true
    setExpanded(dy < 0)
  }

  return (
    <>
      <button
        type="button"
        className="msheet-rail"
        aria-expanded={railOpen}
        aria-label={railOpen ? 'Hide text and layers panel' : 'Show text and layers panel'}
        title="Text and layers"
        onClick={() => setRailOpen((v) => !v)}
      >
        <Layers size={18} strokeWidth={1.8} />
      </button>

      <section
        className="msheet"
        aria-label="Editor panel"
        data-tab={tab}
        data-panel={tab === 'text' || tab === 'layers' ? 'left' : 'right'}
        data-state={expanded ? 'expanded' : 'collapsed'}
      >
        <button
          type="button"
          className="msheet-handle"
          aria-expanded={expanded}
          aria-label={expanded ? 'Collapse panel' : 'Expand panel'}
          onPointerDown={onPointerDown}
          onPointerUp={onPointerUp}
          onPointerCancel={() => {
            dragY.current = null
          }}
          onClick={() => {
            // A swipe already set the state; its trailing click must not toggle it back.
            if (swiped.current) swiped.current = false
            else setExpanded((v) => !v)
          }}
        >
          <span className="msheet-grab" aria-hidden="true" />
        </button>
        <ChipTrack label="Panel" className="msheet-tabs" value={tab} options={TABS} onChange={setTab} />
      </section>
    </>
  )
}
