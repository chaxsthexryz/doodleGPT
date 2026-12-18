import React, { useMemo, useRef, useState } from 'react'
import { Dices, RotateCw, Search, Sparkles, Trash2 } from 'lucide-react'
import { DRAWING_IDEAS, DRAWING_STYLE_INFO, FEATURED_WRITERS, INK_PRESETS } from '../data/templates'
import { spans } from '../engine/drawEngine'
import type {
  DrawingBlock,
  FreehandBlock,
  HandwritingBlock,
  LetterBlock,
  ModelState,
  PenType,
} from '../types/letter'
import { polylineToSvgPath } from '../utils/strokeLayout'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Swatch } from './ui/Swatch'

interface RightInspectorProps {
  selectedBlock: LetterBlock | null
  handState: ModelState
  drawState: ModelState
  editorInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement>
  onUpdateHandwriting: (id: string, patch: Partial<HandwritingBlock>, regenerate?: boolean) => void
  onUpdateDrawing: (id: string, patch: Partial<DrawingBlock>, regenerate?: boolean, liveTune?: boolean) => void
  onSelectDrawingCandidate: (blockId: string, index: number) => void
  onDeleteBlock: (id: string) => void
  /** Pen used for new freehand strokes. */
  activePenType: PenType
  /** id=null sets activePenType; an id restyles that block. */
  onSetPenType: (id: string | null, penType: PenType) => void
  /** Ink used for new freehand strokes (hex). */
  activeInk: string
  onSetActiveInk: (color: string) => void
  /** Restyles a freehand block. Optional until App wires it (see src/revamp_notes/C.md). */
  onUpdateFreehand?: (id: string, patch: Partial<Pick<FreehandBlock, 'inkColor' | 'strokeWidth'>>) => void
}

const PEN_OPTIONS: ReadonlyArray<{ value: PenType; label: string }> = [
  { value: 'gel', label: 'Gel' },
  { value: 'fountain', label: 'Fountain' },
  { value: 'crayon', label: 'Crayon' },
  { value: 'pencil', label: 'Pencil' },
]

type Detail = 'simple' | 'auto' | 'detailed'
const DETAIL_HINT: Record<Detail, number | null> = { simple: 12, auto: null, detailed: 28 }
const DETAIL_OPTIONS: ReadonlyArray<{ value: Detail; label: string }> = [
  { value: 'simple', label: 'Simple' },
  { value: 'auto', label: 'Auto' },
  { value: 'detailed', label: 'Detailed' },
]

const newSeed = () => Math.floor(Math.random() * 10000)

function candidatePaths(points: Float32Array | null): string[] {
  if (!points || !points.length) return []
  return spans(points).map(([a, b]) =>
    polylineToSvgPath(
      Array.from({ length: b - a }, (_, i) => [points[3 * (a + i)], points[3 * (a + i) + 1]] as [number, number])
    )
  )
}

function blockPenType(block: LetterBlock): PenType {
  if (block.kind === 'freehand') return block.penType
  return block.penType ?? (block.nibStyle === 'monoline' ? 'gel' : 'fountain')
}

interface SliderProps {
  label: string
  valueText: string
  min: number
  max: number
  step: number
  value: number
  onChange: (value: number) => void
}

/** Thin 4px track with an ink fill up to the thumb. */
function Slider({ label, valueText, min, max, step, value, onChange }: SliderProps) {
  const fill = `${((value - min) / (max - min)) * 100}%`
  return (
    <label className="ri-slider">
      <span className="ri-slider-labels">
        <span>{label}</span>
        <span className="ri-slider-value">{valueText}</span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        aria-valuetext={valueText}
        style={{ '--fill': fill } as React.CSSProperties}
        onChange={(e) => onChange(Number(e.target.value))}
      />
    </label>
  )
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  selectedBlock,
  handState,
  drawState,
  editorInputRef,
  onUpdateHandwriting,
  onUpdateDrawing,
  onSelectDrawingCandidate,
  onDeleteBlock,
  activePenType,
  onSetPenType,
  activeInk,
  onSetActiveInk,
  onUpdateFreehand,
}) => {
  const [writerQuery, setWriterQuery] = useState('')
  const [writerTab, setWriterTab] = useState<'featured' | 'all'>('featured')
  const colorInputRef = useRef<HTMLInputElement>(null)

  const featuredWriters = useMemo(() => {
    const matched = FEATURED_WRITERS.filter(
      (w) => handState.writers.length === 0 || handState.writers.includes(w.id)
    )
    return matched.length > 1 ? matched : handState.writers.slice(0, 12).map((id) => ({ id, label: id }))
  }, [handState.writers])

  const searchedWriters = useMemo(() => {
    const q = writerQuery.trim().toLowerCase()
    const list = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
    if (!q) return list.slice(0, 80)
    return list.filter((w) => w.toLowerCase().includes(q)).slice(0, 80)
  }, [handState.writers, writerQuery])

  const drawSources = useMemo(() => {
    const raw = drawState.writers.length ? drawState.writers : Object.keys(DRAWING_STYLE_INFO)
    return Array.from(new Set(['', ...raw]))
  }, [drawState.writers])

  const drawPct = drawState.totalBytes
    ? Math.min(100, Math.round((drawState.gotBytes / drawState.totalBytes) * 100))
    : 0

  // Ink + pen apply to the selected block, or set the pen-tool defaults when nothing is selected.
  const inkColor = selectedBlock ? selectedBlock.inkColor : activeInk
  const inkPreset = INK_PRESETS.find((p) => p.color.toLowerCase() === inkColor.toLowerCase())
  const penType = selectedBlock ? blockPenType(selectedBlock) : activePenType

  const setInk = (color: string) => {
    if (!selectedBlock) onSetActiveInk(color)
    else if (selectedBlock.kind === 'handwriting') onUpdateHandwriting(selectedBlock.id, { inkColor: color }, false)
    else if (selectedBlock.kind === 'drawing') onUpdateDrawing(selectedBlock.id, { inkColor: color }, false)
    else onUpdateFreehand?.(selectedBlock.id, { inkColor: color })
  }

  const inkDisabled = selectedBlock?.kind === 'freehand' && !onUpdateFreehand

  const inkSection = (
    <Panel.Section title="Ink" aside={inkPreset ? inkPreset.name : `Custom ${inkColor.toUpperCase()}`}>
      <div className="ri-swatches" role="group" aria-label="Ink color">
        {INK_PRESETS.map((preset) => (
          <Swatch
            key={preset.id}
            label={preset.name}
            ink={preset.id}
            color={preset.color}
            selected={preset === inkPreset}
            disabled={inkDisabled}
            onClick={() => setInk(preset.color)}
          />
        ))}
        <Swatch
          custom
          label="Custom color"
          selected={!inkPreset}
          disabled={inkDisabled}
          onClick={() => colorInputRef.current?.click()}
        />
        <input
          ref={colorInputRef}
          type="color"
          className="ri-color-input"
          tabIndex={-1}
          aria-hidden="true"
          value={inkColor}
          onChange={(e) => setInk(e.target.value)}
        />
      </div>
    </Panel.Section>
  )

  const strokeSlider = (() => {
    if (!selectedBlock) return null
    if (selectedBlock.kind === 'handwriting') {
      return (
        <Slider
          label="Stroke width"
          valueText={selectedBlock.strokeWidth.toFixed(1)}
          min={0.9}
          max={3.2}
          step={0.1}
          value={selectedBlock.strokeWidth}
          onChange={(v) => onUpdateHandwriting(selectedBlock.id, { strokeWidth: v }, false)}
        />
      )
    }
    if (selectedBlock.kind === 'drawing') {
      return (
        <Slider
          label="Stroke width"
          valueText={selectedBlock.strokeWidth.toFixed(1)}
          min={1}
          max={3.8}
          step={0.1}
          value={selectedBlock.strokeWidth}
          onChange={(v) => onUpdateDrawing(selectedBlock.id, { strokeWidth: v }, false)}
        />
      )
    }
    if (!onUpdateFreehand) return null
    return (
      <Slider
        label="Stroke width"
        valueText={selectedBlock.strokeWidth.toFixed(1)}
        min={1}
        max={6}
        step={0.2}
        value={selectedBlock.strokeWidth}
        onChange={(v) => onUpdateFreehand(selectedBlock.id, { strokeWidth: v })}
      />
    )
  })()

  const penSection = (
    <Panel.Section title="Pen">
      <ChipTrack
        label="Pen type"
        className="ri-pens"
        value={penType}
        options={PEN_OPTIONS}
        onChange={(type) => onSetPenType(selectedBlock?.id ?? null, type)}
      />
      {strokeSlider}
    </Panel.Section>
  )

  const deleteSection = selectedBlock && (
    <Panel.Section className="ri-actions">
      <Button tone="ghost" size="sm" icon={<Trash2 size={14} />} onClick={() => onDeleteBlock(selectedBlock.id)}>
        Delete
      </Button>
    </Panel.Section>
  )

  return (
    <aside className="panel panel-right" aria-label="Block properties and style">
      {!selectedBlock && (
        <Panel.Section className="ri-empty">
          <p>Select something on the letter, or pick a tool below.</p>
          <p className="ri-muted">Ink and pen here set what the pen tool draws with.</p>
        </Panel.Section>
      )}

      {selectedBlock?.kind === 'drawing' && (
        <Panel.Section title="AI doodle" aside="4 drawings">
          {drawState.status === 'loading' && (
            <div className="ri-progress" role="status">
              <div className="ri-progress-head">
                <span>Loading sketch model (~60 MB, cached once)</span>
                <span>{drawPct}%</span>
              </div>
              <div className="ri-progress-track">
                <div className="ri-progress-fill" style={{ width: `${drawPct}%` }} />
              </div>
            </div>
          )}

          {drawState.status === 'error' && (
            <p className="ri-error" role="alert">
              {drawState.error || 'Could not load the drawing model. Reload the page to try again.'}
            </p>
          )}

          <form
            className="ri-prompt"
            onSubmit={(e) => {
              e.preventDefault()
              onUpdateDrawing(selectedBlock.id, { seed: newSeed() }, true)
            }}
          >
            <input
              ref={editorInputRef as React.RefObject<HTMLInputElement>}
              type="text"
              aria-label="What to draw"
              value={selectedBlock.prompt}
              placeholder="a rose, a sailboat, a cat…"
              onChange={(e) => onUpdateDrawing(selectedBlock.id, { prompt: e.target.value }, false)}
            />
            <Button type="submit" tone="dark" icon={<RotateCw size={13} />}>
              Redraw
            </Button>
          </form>

          <div className="ri-ideas">
            {DRAWING_IDEAS.slice(0, 6).map((idea) => (
              <button
                key={idea}
                type="button"
                className="ri-idea"
                aria-pressed={selectedBlock.prompt === idea}
                onClick={() => onUpdateDrawing(selectedBlock.id, { prompt: idea }, true)}
              >
                {idea}
              </button>
            ))}
            <button
              type="button"
              className="ri-idea"
              onClick={() => {
                const idea = DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)]
                onUpdateDrawing(selectedBlock.id, { prompt: idea, seed: newSeed() }, true)
              }}
            >
              <Sparkles size={12} aria-hidden="true" />
              Surprise me
            </button>
          </div>

          <div className="ri-tiles" role="radiogroup" aria-label="Pick one of 4 drawings">
            {Array.from({ length: 4 }, (_, idx) => {
              const candidate = selectedBlock.candidates[idx]
              const paths = candidate ? candidatePaths(candidate.points) : []
              const isSelected = selectedBlock.selectedCandidateIndex === idx
              const isPending =
                !paths.length && (selectedBlock.status === 'generating' || selectedBlock.status === 'queued')
              return (
                <button
                  key={idx}
                  type="button"
                  role="radio"
                  aria-checked={isSelected}
                  aria-label={`Drawing ${idx + 1}${isPending ? ', still sketching' : ''}`}
                  className="ri-tile"
                  data-state={isSelected ? 'selected' : isPending ? 'loading' : 'default'}
                  disabled={!paths.length}
                  onClick={() => onSelectDrawingCandidate(selectedBlock.id, idx)}
                >
                  {paths.length > 0 ? (
                    <svg viewBox="-0.62 -0.62 1.24 1.24" aria-hidden="true">
                      <g
                        fill="none"
                        style={{ stroke: selectedBlock.inkColor }}
                        strokeWidth={0.022}
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      >
                        {paths.map((d, pIdx) => (
                          <path key={pIdx} d={d} />
                        ))}
                      </g>
                    </svg>
                  ) : (
                    <span className="ri-tile-wait">{isPending ? 'Sketching…' : 'Empty'}</span>
                  )}
                </button>
              )
            })}
          </div>

          <ChipTrack
            label="Stroke detail"
            className="ri-full-track"
            value={
              selectedBlock.strokeHint === 12 ? 'simple' : selectedBlock.strokeHint === 28 ? 'detailed' : 'auto'
            }
            options={DETAIL_OPTIONS}
            onChange={(d) => onUpdateDrawing(selectedBlock.id, { strokeHint: DETAIL_HINT[d] }, true)}
          />

          <label className="ri-field">
            <span>Drawing style</span>
            <select
              className="ri-select"
              value={selectedBlock.source}
              onChange={(e) => onUpdateDrawing(selectedBlock.id, { source: e.target.value }, true)}
            >
              {drawSources.map((src) => (
                <option key={src || 'auto'} value={src}>
                  {DRAWING_STYLE_INFO[src]?.label ?? src}
                </option>
              ))}
            </select>
          </label>

          <Slider
            label="Loose ↔ Literal"
            valueText={selectedBlock.guidance.toFixed(1)}
            min={1}
            max={4}
            step={0.5}
            value={selectedBlock.guidance}
            onChange={(v) =>
              onUpdateDrawing(
                selectedBlock.id,
                { guidance: v },
                selectedBlock.status !== 'generating',
                selectedBlock.status === 'generating'
              )
            }
          />
          <Slider
            label="Sparse ↔ Dense ink"
            valueText={selectedBlock.inkDensity === 0 ? 'Auto' : String(selectedBlock.inkDensity)}
            min={0}
            max={14}
            step={1}
            value={selectedBlock.inkDensity}
            onChange={(v) =>
              onUpdateDrawing(
                selectedBlock.id,
                { inkDensity: v },
                selectedBlock.status !== 'generating',
                selectedBlock.status === 'generating'
              )
            }
          />
        </Panel.Section>
      )}

      {selectedBlock?.kind === 'handwriting' && (
        <Panel.Section
          title="Handwriting style"
          aside={
            <button
              type="button"
              className="ri-text-btn"
              onClick={() => {
                const pool = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
                onUpdateHandwriting(
                  selectedBlock.id,
                  { writer: pool[Math.floor(Math.random() * pool.length)] },
                  true
                )
              }}
            >
              <Dices size={13} aria-hidden="true" />
              Random
            </button>
          }
        >
          <p className="ri-muted">Edit the words in the Text panel on the left.</p>

          <ChipTrack
            label="Style list"
            className="ri-full-track"
            value={writerTab}
            options={[
              { value: 'featured', label: 'Featured' },
              {
                value: 'all',
                label: `All (${handState.writers.length ? handState.writers.length.toLocaleString() : '1,192'})`,
              },
            ]}
            onChange={setWriterTab}
          />

          {writerTab === 'featured' ? (
            <div className="ri-styles" role="group" aria-label="Handwriting styles">
              {featuredWriters.map((w) => {
                const [name, desc] = w.label.split(' — ')
                return (
                  <button
                    key={w.id}
                    type="button"
                    className="ri-style"
                    aria-pressed={selectedBlock.writer === w.id}
                    onClick={() => onUpdateHandwriting(selectedBlock.id, { writer: w.id }, true)}
                  >
                    <span className="ri-style-sample" style={{ color: selectedBlock.inkColor }}>
                      {name}
                    </span>
                    {desc && <span className="ri-style-name">{desc}</span>}
                  </button>
                )
              })}
            </div>
          ) : (
            <>
              <div className="ri-search">
                <Search size={13} aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search writer ID"
                  value={writerQuery}
                  placeholder="Search writer ID (sam, iam_042…)"
                  onChange={(e) => setWriterQuery(e.target.value)}
                />
              </div>
              <select
                className="ri-select ri-writer-list"
                size={6}
                value={selectedBlock.writer}
                onChange={(e) => onUpdateHandwriting(selectedBlock.id, { writer: e.target.value }, true)}
                aria-label="Choose handwriting style"
              >
                {searchedWriters.map((w) => (
                  <option key={w} value={w}>
                    {FEATURED_WRITERS.find((f) => f.id === w)?.label ?? w}
                  </option>
                ))}
              </select>
            </>
          )}

          <Slider
            label="Letter size"
            valueText={String(Math.round(selectedBlock.scale))}
            min={38}
            max={92}
            step={2}
            value={selectedBlock.scale}
            onChange={(v) => onUpdateHandwriting(selectedBlock.id, { scale: v }, false)}
          />
          <Slider
            label="Neat ↔ Loose"
            valueText={selectedBlock.temperature.toFixed(2)}
            min={0}
            max={0.7}
            step={0.05}
            value={selectedBlock.temperature}
            onChange={(v) => onUpdateHandwriting(selectedBlock.id, { temperature: v }, true)}
          />
          <Button
            tone="ghost"
            size="sm"
            className="ri-rewrite"
            icon={<RotateCw size={13} />}
            onClick={() => onUpdateHandwriting(selectedBlock.id, { seed: newSeed() }, true)}
          >
            Rewrite with a new take
          </Button>
        </Panel.Section>
      )}

      {inkSection}
      {penSection}
      {deleteSection}
    </aside>
  )
}
