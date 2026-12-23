import { PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { ToolButton } from './ToolButton'

/** Folds the side panel into a slim strip of tools, so the canvas gets the room. Hidden on phones, which have tabs. */
export function SidePanelToggle({ hidden, onChange }: { hidden: boolean; onChange: (hidden: boolean) => void }) {
  return (
    <ToolButton
      className="ed-panel-toggle"
      label={hidden ? 'Show side panel' : 'Hide side panel'}
      icon={hidden ? <PanelLeftOpen size={17} strokeWidth={1.8} /> : <PanelLeftClose size={17} strokeWidth={1.8} />}
      aria-pressed={undefined}
      aria-expanded={!hidden}
      onClick={() => onChange(!hidden)}
    />
  )
}
