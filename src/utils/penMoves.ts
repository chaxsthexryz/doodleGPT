import { SAMPLES_PER_SECOND, createTremor } from '../vendor/wet-ink/hand/pen-motion.js'
import type { SerializedStroke, SerializedStrokeSegment } from './wetSheet'

/** The writing of a Wet Ink page, copied so that playing it cannot change the page. */
export interface InkTake {
  /** The typed words as planned by performPaths. */
  plan: any
  settings: Record<string, any>
  seed: number
  /** Strokes drawn by hand; they go on after the words. */
  strokes: SerializedStroke[]
}

/** One small move of the pen. `settings` says which pen; without `touching` the pen is in the air. */
export type PenMove = Omit<SerializedStrokeSegment, 'at'> & { settings: Record<string, any>; touching: boolean }

const GAP = 0.2

export const planSeconds = (plan: any): number => Number(plan.highlightFrom || plan.duration || 0)

/** How long the pen needs for the whole page, before Speed. */
export function takeSeconds({ plan, strokes }: InkTake): number {
  return strokes.reduce((sum, run) => run.segments.reduce((n, seg) => n + seg.seconds, sum + GAP), planSeconds(plan))
}

/** Every move of the pen in order: the typed words, then the strokes drawn by hand. */
export function* penMoves({ plan, settings, seed, strokes }: InkTake): Generator<PenMove> {
  const tremor = createTremor(seed)
  const at = (i: number) => {
    const shake = tremor(i / SAMPLES_PER_SECOND, settings.tremor)
    return { x: plan.x[i] + shake.x, y: plan.y[i] + shake.y }
  }
  const last = Math.min(plan.x.length - 1, Math.round(planSeconds(plan) * SAMPLES_PER_SECOND))
  let from = last > 0 ? at(0) : null
  for (let i = 1; i <= last; i++) {
    const to = at(i)
    yield {
      seconds: 1 / SAMPLES_PER_SECOND,
      from: from!,
      to,
      pressure: plan.pressure[i],
      turn: plan.turn[i],
      settings,
      touching: plan.height[i - 1] === 0 && plan.height[i] === 0,
    }
    from = to
  }
  for (const run of strokes) {
    if (!run.segments.length) continue
    const start = run.segments[0].from
    yield { seconds: GAP, from: start, to: start, pressure: 0, turn: 0, settings: run.settings, touching: false }
    for (const seg of run.segments) yield { ...seg, settings: run.settings, touching: true }
  }
}
