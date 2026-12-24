import { useEffect, useState, type Dispatch, type SetStateAction } from 'react'
import { createDoodleBlock } from '../data/templates'
import { penEngine } from '../engine/engineClient'
import type { DrawingBlock } from '../types/letter'
import { DOODLE_BOX, fitDoodleStrokes, type CanvasDoodleData } from '../utils/canvasOverlays'
import { layoutDrawingBlock } from '../utils/strokeLayout'
import { DoodlePanel } from './EditorPanels'

/** One id for every idea, so the engine drops the old takes as soon as new ones are asked for. */
const JOB_ID = 'wet-doodle'

function drawTakes(block: DrawingBlock, setDoodle: Dispatch<SetStateAction<DrawingBlock | null>>) {
  // Late frames of an older idea must not land in one that has not started yet.
  const update = (change: (b: DrawingBlock) => DrawingBlock) => setDoodle((b) => (b && b.status !== 'idle' ? change(b) : b))
  penEngine.enqueueDraw({
    blockId: JOB_ID,
    prompt: block.prompt.trim(),
    source: block.source,
    guidance: block.guidance,
    ink: block.inkDensity,
    strokes: block.strokeHint ?? null,
    seed: block.seed,
    count: 4,
    onFrame: (k, seed, points) =>
      update((b) => {
        const candidates = [...b.candidates]
        candidates[k] = { seed, points }
        return { ...b, status: 'generating', candidates }
      }),
    onDone: () => update((b) => ({ ...b, status: 'done' })),
    onError: (error) => update((b) => ({ ...b, status: 'error', error })),
  })
}

/**
 * The doodle panel of Wet Ink. It is loaded only when Doodle opens, because importing the engine starts its workers.
 * The takes live in the editor, so they are still there when a phone sheet closes and opens again.
 */
export default function WetDoodlePad({
  doodle,
  setDoodle,
  inkColor,
  pageLabel,
  onPick,
}: {
  /** The idea with its four takes. Status 'idle' means: draw it now. */
  doodle: DrawingBlock | null
  setDoodle: Dispatch<SetStateAction<DrawingBlock | null>>
  inkColor: string
  pageLabel: string
  onPick: (take: Pick<CanvasDoodleData, 'prompt' | 'strokes' | 'seed'>) => void
}) {
  const [drawState, setDrawState] = useState(() => penEngine.getSnapshot().draw)

  useEffect(() => penEngine.subscribe((s) => setDrawState(s.draw)), [])
  useEffect(() => {
    // A failure shows through drawState, with a Retry button.
    penEngine.ensureDrawReady().catch(() => {})
  }, [])

  useEffect(() => {
    if (doodle?.status !== 'idle') return
    if (!doodle.prompt.trim()) {
      setDoodle({ ...doodle, status: 'done' })
      return
    }
    drawTakes(doodle, setDoodle)
    setDoodle({ ...doodle, status: 'queued', candidates: [], selectedCandidateIndex: -1 })
  }, [doodle, setDoodle])

  return (
    <DoodlePanel
      block={doodle}
      drawState={drawState}
      pickWhenDone
      pageLabel={pageLabel}
      onAdd={(prompt) => setDoodle(createDoodleBlock(0, 0, prompt, inkColor))}
      onUpdateDrawing={(_, patch, regenerate, liveTune) => {
        if (!doodle) return
        const next = { ...doodle, ...patch }
        if (liveTune) penEngine.updateLiveTune(next.guidance, next.inkDensity)
        setDoodle(regenerate ? { ...next, status: 'idle' } : next)
      }}
      onSelectDrawingCandidate={(_, index) => {
        const take = doodle?.candidates[index]
        if (!doodle || !take?.points) return
        setDoodle({ ...doodle, selectedCandidateIndex: index })
        const { strokes } = layoutDrawingBlock(take.points, DOODLE_BOX, DOODLE_BOX)
        if (strokes.length) onPick({ prompt: doodle.prompt.trim(), seed: take.seed, strokes: fitDoodleStrokes(strokes) })
      }}
      onRetry={() => {
        if (doodle) setDoodle({ ...doodle, status: 'idle' })
        else penEngine.ensureDrawReady().catch(() => {})
      }}
    />
  )
}
