import { Gauge } from 'lucide-react'
import { Button } from './Button'

export type SpeedId = '1' | '2' | '3' | '4'
export const SPEED_IDS: SpeedId[] = ['1', '2', '3', '4']
export const DEFAULT_SPEED: SpeedId = '3'

/** Each step doubles the pace: 1× = 0.5, 2× = 1, 3× = 2, 4× = 4 (times real writing speed). */
export const speedMultiplier = (id: SpeedId): number => 0.5 * 2 ** (Number(id) - 1)

/** One button that steps the writing speed 1× → 2× → 3× → 4× → 1×. */
export function SpeedButton({ value, onChange, className }: { value: SpeedId; onChange: (next: SpeedId) => void; className?: string }) {
  const next = SPEED_IDS[(SPEED_IDS.indexOf(value) + 1) % SPEED_IDS.length]
  return (
    <Button
      tone="ghost"
      className={className ? `ed-speed-btn ${className}` : 'ed-speed-btn'}
      icon={<Gauge size={14} />}
      title={`Writing speed ${value}×. Click for ${next}×`}
      aria-label={`Writing speed ${value}×. Click for ${next}×`}
      onClick={() => onChange(next)}
    >
      <span className="ed-speed-btn-label">Speed</span>
      <span className="ed-speed-btn-value">{value}×</span>
    </Button>
  )
}
