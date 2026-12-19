import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Dices, FilePlus2, Plus, RotateCw, Search, Sparkles, Trash2, Upload, X } from 'lucide-react'
import { DRAWING_IDEAS, DRAWING_STYLE_INFO, FEATURED_WRITERS, INK_PRESETS, TEMPLATE_LIST } from '../data/templates'
import { spans } from '../engine/drawEngine'
import type { CustomPaper, DrawingBlock, HandwritingBlock, ModelState, PaperTemplateId, PenType } from '../types/letter'
import { polylineToSvgPath } from '../utils/strokeLayout'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { Panel } from './ui/Panel'
import { Swatch } from './ui/Swatch'

/*
 * Contents of the editor's settings popovers (Hand, Ink, Pen, Paper) and the AI doodle panel.
 * Styles: styles/right.css (ri-*, lp-*).
 */

export const PEN_OPTIONS: ReadonlyArray<{ value: PenType; label: string }> = [
  { value: 'gel', label: 'Gel' },
  { value: 'fountain', label: 'Fountain' },
  { value: 'crayon', label: 'Crayon' },
  { value: 'pencil', label: 'Pencil' },
]

/** Short name for a writer id: "Sam" for featured hands, else the id. */
export const writerName = (id: string) => FEATURED_WRITERS.find((w) => w.id === id)?.label.split(' — ')[0] ?? id

export const inkName = (color: string) =>
  INK_PRESETS.find((p) => p.color.toLowerCase() === color.toLowerCase())?.name ?? 'Custom'

const newSeed = () => Math.floor(Math.random() * 10000)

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

export interface HandStyle {
  writer: string
  scale: number
  temperature: number
}

/** Handwriting style. `regenerate` = the pen must write it again. */
export function HandPanel({
  hand,
  inkColor,
  handState,
  onChange,
  onNewTake,
  onApplyToAll,
}: {
  hand: HandStyle
  inkColor: string
  handState: ModelState
  onChange: (patch: Partial<HandStyle>, regenerate: boolean) => void
  onNewTake: () => void
  onApplyToAll?: () => void
}) {
  const [query, setQuery] = useState('')
  const [tab, setTab] = useState<'featured' | 'all'>('featured')

  const featured = useMemo(() => {
    const matched = FEATURED_WRITERS.filter((w) => handState.writers.length === 0 || handState.writers.includes(w.id))
    return matched.length > 1 ? matched : handState.writers.slice(0, 12).map((id) => ({ id, label: id }))
  }, [handState.writers])

  const searched = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
    return (q ? list.filter((w) => w.toLowerCase().includes(q)) : list).slice(0, 80)
  }, [handState.writers, query])

  return (
    <Panel.Section
      title="Handwriting"
      aside={
        <button
          type="button"
          className="ri-text-btn"
          onClick={() => {
            const pool = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
            onChange({ writer: pool[Math.floor(Math.random() * pool.length)] }, true)
          }}
        >
          <Dices size={13} aria-hidden="true" />
          Random
        </button>
      }
    >
      <ChipTrack
        label="Style list"
        className="ri-full-track"
        value={tab}
        options={[
          { value: 'featured', label: 'Featured' },
          { value: 'all', label: `All (${handState.writers.length ? handState.writers.length.toLocaleString() : '1,192'})` },
        ]}
        onChange={setTab}
      />

      {tab === 'featured' ? (
        <div className="ri-styles" role="group" aria-label="Handwriting styles">
          {featured.map((w) => {
            const [name, desc] = w.label.split(' — ')
            return (
              <button
                key={w.id}
                type="button"
                className="ri-style"
                aria-pressed={hand.writer === w.id}
                onClick={() => onChange({ writer: w.id }, true)}
              >
                <span className="ri-style-sample" style={{ color: inkColor }}>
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
              value={query}
              placeholder="Search writer ID (sam, iam_042…)"
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          <select
            className="ri-select ri-writer-list"
            size={6}
            value={hand.writer}
            onChange={(e) => onChange({ writer: e.target.value }, true)}
            aria-label="Choose handwriting style"
          >
            {searched.map((w) => (
              <option key={w} value={w}>
                {FEATURED_WRITERS.find((f) => f.id === w)?.label ?? w}
              </option>
            ))}
          </select>
        </>
      )}

      <Slider
        label="Letter size"
        valueText={String(Math.round(hand.scale))}
        min={38}
        max={92}
        step={2}
        value={hand.scale}
        onChange={(v) => onChange({ scale: v }, false)}
      />
      <Slider
        label="Neat ↔ Loose"
        valueText={hand.temperature.toFixed(2)}
        min={0}
        max={0.7}
        step={0.05}
        value={hand.temperature}
        onChange={(v) => onChange({ temperature: v }, true)}
      />
      <Button tone="ghost" size="sm" className="ri-rewrite" icon={<RotateCw size={13} />} onClick={onNewTake}>
        Rewrite with a new take
      </Button>
      {onApplyToAll && (
        <Button tone="ghost" size="sm" className="ri-rewrite" onClick={onApplyToAll}>
          Apply style to all text
        </Button>
      )}
    </Panel.Section>
  )
}

export function InkPanel({ value, onChange, disabled }: { value: string; onChange: (color: string) => void; disabled?: boolean }) {
  const colorInputRef = useRef<HTMLInputElement>(null)
  const preset = INK_PRESETS.find((p) => p.color.toLowerCase() === value.toLowerCase())
  return (
    <Panel.Section title="Ink" aside={preset ? preset.name : `Custom ${value.toUpperCase()}`}>
      <div className="ri-swatches" role="group" aria-label="Ink color">
        {INK_PRESETS.map((p) => (
          <Swatch
            key={p.id}
            label={p.name}
            ink={p.id}
            color={p.color}
            selected={p === preset}
            disabled={disabled}
            onClick={() => onChange(p.color)}
          />
        ))}
        <Swatch custom label="Custom color" selected={!preset} disabled={disabled} onClick={() => colorInputRef.current?.click()} />
        <input
          ref={colorInputRef}
          type="color"
          className="ri-color-input"
          tabIndex={-1}
          aria-hidden="true"
          value={value}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>
    </Panel.Section>
  )
}

export function PenPanel({
  penType,
  onPenType,
  strokeWidth,
  onStrokeWidth,
}: {
  penType: PenType
  onPenType: (p: PenType) => void
  strokeWidth: number
  onStrokeWidth: (w: number) => void
}) {
  return (
    <Panel.Section title="Pen">
      <ChipTrack label="Pen type" className="ri-pens" value={penType} options={PEN_OPTIONS} onChange={onPenType} />
      <Slider
        label="Stroke width"
        valueText={strokeWidth.toFixed(1)}
        min={0.9}
        max={3.8}
        step={0.1}
        value={strokeWidth}
        onChange={onStrokeWidth}
      />
    </Panel.Section>
  )
}

export function PaperPanel({
  templateId,
  customPaper,
  customPaperLoading,
  showWaxSeal,
  showStamp,
  onSelectTemplate,
  onUploadPaper,
  onClearCustomPaper,
  onToggleWaxSeal,
  onToggleStamp,
  onResetSample,
  onClearLetter,
  canWaxSeal,
  canStamp,
}: {
  templateId: PaperTemplateId
  customPaper: CustomPaper | null
  customPaperLoading?: boolean
  showWaxSeal: boolean
  showStamp: boolean
  /** The template has a seal / stamp spot; the toggle only shows when it does. */
  canWaxSeal: boolean
  canStamp: boolean
  onSelectTemplate: (id: PaperTemplateId) => void
  onUploadPaper: (file: File) => void
  onClearCustomPaper: () => void
  onToggleWaxSeal: () => void
  onToggleStamp: () => void
  onResetSample: () => void
  onClearLetter: () => void
}) {
  const fileInputRef = useRef<HTMLInputElement>(null)
  return (
    <>
      <Panel.Section title="Paper">
        <div className="lp-templates" role="radiogroup" aria-label="Paper template">
          {TEMPLATE_LIST.map((tpl) => {
            const active = !customPaper && tpl.id === templateId
            return (
              <button
                key={tpl.id}
                type="button"
                role="radio"
                aria-checked={active}
                className="lp-template"
                data-state={active ? 'active' : 'default'}
                title={tpl.subtitle}
                onClick={() => onSelectTemplate(tpl.id)}
              >
                <span
                  className={`lp-template-swatch swatch-${tpl.id}`}
                  style={{ backgroundColor: tpl.paperColor, borderColor: tpl.accentColor }}
                  aria-hidden="true"
                />
                <span className="lp-template-name">{tpl.name}</span>
              </button>
            )
          })}
        </div>
        <div className="lp-custom-paper">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp,application/pdf,.pdf"
            className="dlg-sr"
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) onUploadPaper(file)
            }}
          />
          {customPaper ? (
            <div className="lp-custom-paper-active">
              <button type="button" className="lp-template is-custom" data-state="active" onClick={() => fileInputRef.current?.click()} title="Replace uploaded paper">
                <Upload size={14} aria-hidden="true" />
                <span className="lp-template-name">{customPaper.name}</span>
              </button>
              <button type="button" className="lp-custom-clear" aria-label="Remove custom paper" title="Remove custom paper" onClick={onClearCustomPaper}>
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          ) : (
            <button
              type="button"
              className="lp-upload-btn"
              disabled={customPaperLoading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} aria-hidden="true" />
              <span>{customPaperLoading ? 'Loading paper…' : 'Upload custom paper (PNG, JPG, PDF)'}</span>
            </button>
          )}
        </div>
        {(canWaxSeal || canStamp) && (
          <div className="lp-toggles">
            {canWaxSeal && (
              <label className="lp-toggle">
                <input type="checkbox" checked={showWaxSeal} onChange={onToggleWaxSeal} />
                <span>Wax seal on the last page</span>
              </label>
            )}
            {canStamp && (
              <label className="lp-toggle">
                <input type="checkbox" checked={showStamp} onChange={onToggleStamp} />
                <span>Postage stamp on the last page</span>
              </label>
            )}
          </div>
        )}
      </Panel.Section>
      <Panel.Section className="lp-paper-actions">
        <Button tone="ghost" size="sm" icon={<FilePlus2 size={14} />} onClick={onResetSample}>
          Sample letter
        </Button>
        <HoldToClear onConfirm={onClearLetter} />
      </Panel.Section>
    </>
  )
}

function candidatePaths(points: Float32Array | null): string[] {
  if (!points || !points.length) return []
  return spans(points).map(([a, b]) =>
    polylineToSvgPath(Array.from({ length: b - a }, (_, i) => [points[3 * (a + i)], points[3 * (a + i) + 1]] as [number, number]))
  )
}

type Detail = 'simple' | 'auto' | 'detailed'
const DETAIL_HINT: Record<Detail, number | null> = { simple: 12, auto: null, detailed: 28 }
const DETAIL_OPTIONS: ReadonlyArray<{ value: Detail; label: string }> = [
  { value: 'simple', label: 'Simple' },
  { value: 'auto', label: 'Auto' },
  { value: 'detailed', label: 'Detailed' },
]

/**
 * AI doodle. With no doodle selected: type a prompt and add it to the page in view.
 * With one selected: edit its prompt, pick one of 4 takes, tune style.
 */
export function DoodlePanel({
  block,
  drawState,
  pageLabel,
  onAdd,
  onUpdateDrawing,
  onSelectDrawingCandidate,
}: {
  block: DrawingBlock | null
  drawState: ModelState
  /** "page 2", where a new doodle lands. */
  pageLabel: string
  onAdd: (prompt: string) => void
  onUpdateDrawing: (id: string, patch: Partial<DrawingBlock>, regenerate?: boolean, liveTune?: boolean) => void
  onSelectDrawingCandidate: (blockId: string, index: number) => void
}) {
  const [draft, setDraft] = useState('')
  const drawSources = useMemo(() => {
    const raw = drawState.writers.length ? drawState.writers : Object.keys(DRAWING_STYLE_INFO)
    return Array.from(new Set(['', ...raw]))
  }, [drawState.writers])
  const drawPct = drawState.totalBytes ? Math.min(100, Math.round((drawState.gotBytes / drawState.totalBytes) * 100)) : 0

  const status = (
    <>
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
    </>
  )

  if (!block) {
    const add = (prompt: string) => {
      const p = prompt.trim()
      if (p) onAdd(p)
    }
    return (
      <Panel.Section title="Add a doodle" aside={`Goes on ${pageLabel}`}>
        {status}
        <form
          className="ri-prompt"
          onSubmit={(e) => {
            e.preventDefault()
            add(draft)
          }}
        >
          <input
            type="text"
            aria-label="What to draw"
            value={draft}
            maxLength={80}
            placeholder="a rose, a sailboat, a cat…"
            onChange={(e) => setDraft(e.target.value)}
          />
          <Button type="submit" tone="dark" icon={<Plus size={13} />} disabled={!draft.trim()}>
            Add
          </Button>
        </form>
        <div className="ri-ideas">
          {DRAWING_IDEAS.slice(0, 6).map((idea) => (
            <button key={idea} type="button" className="ri-idea" onClick={() => add(idea)}>
              {idea}
            </button>
          ))}
          <button
            type="button"
            className="ri-idea"
            onClick={() => add(DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)])}
          >
            <Sparkles size={12} aria-hidden="true" />
            Surprise me
          </button>
        </div>
        <p className="ri-muted">Drag it anywhere on the pages once it appears.</p>
      </Panel.Section>
    )
  }

  return (
    <Panel.Section title="Doodle" aside="4 drawings">
      {status}
      <form
        className="ri-prompt"
        onSubmit={(e) => {
          e.preventDefault()
          onUpdateDrawing(block.id, { seed: newSeed() }, true)
        }}
      >
        <input
          type="text"
          aria-label="What to draw"
          value={block.prompt}
          maxLength={80}
          placeholder="a rose, a sailboat, a cat…"
          onChange={(e) => onUpdateDrawing(block.id, { prompt: e.target.value }, false)}
        />
        <Button type="submit" tone="dark" icon={<RotateCw size={13} />}>
          Redraw
        </Button>
      </form>

      <div className="ri-tiles" role="radiogroup" aria-label="Pick one of 4 drawings">
        {Array.from({ length: 4 }, (_, idx) => {
          const candidate = block.candidates[idx]
          const paths = candidate ? candidatePaths(candidate.points) : []
          const isSelected = block.selectedCandidateIndex === idx
          const isPending = !paths.length && (block.status === 'generating' || block.status === 'queued')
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
              onClick={() => onSelectDrawingCandidate(block.id, idx)}
            >
              {paths.length > 0 ? (
                <svg viewBox="-0.62 -0.62 1.24 1.24" aria-hidden="true">
                  <g fill="none" style={{ stroke: block.inkColor }} strokeWidth={0.022} strokeLinecap="round" strokeLinejoin="round">
                    {paths.map((d, i) => (
                      <path key={i} d={d} />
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
        value={block.strokeHint === 12 ? 'simple' : block.strokeHint === 28 ? 'detailed' : 'auto'}
        options={DETAIL_OPTIONS}
        onChange={(d) => onUpdateDrawing(block.id, { strokeHint: DETAIL_HINT[d] }, true)}
      />

      <label className="ri-field">
        <span>Drawing style</span>
        <select className="ri-select" value={block.source} onChange={(e) => onUpdateDrawing(block.id, { source: e.target.value }, true)}>
          {drawSources.map((src) => (
            <option key={src || 'auto'} value={src}>
              {DRAWING_STYLE_INFO[src]?.label ?? src}
            </option>
          ))}
        </select>
      </label>

      <Slider
        label="Loose ↔ Literal"
        valueText={block.guidance.toFixed(1)}
        min={1}
        max={4}
        step={0.5}
        value={block.guidance}
        onChange={(v) => onUpdateDrawing(block.id, { guidance: v }, block.status !== 'generating', block.status === 'generating')}
      />
      <Slider
        label="Sparse ↔ Dense ink"
        valueText={block.inkDensity === 0 ? 'Auto' : String(block.inkDensity)}
        min={0}
        max={14}
        step={1}
        value={block.inkDensity}
        onChange={(v) => onUpdateDrawing(block.id, { inkDensity: v }, block.status !== 'generating', block.status === 'generating')}
      />
    </Panel.Section>
  )
}

const NOTE_IDEAS = ["P.S. Don't forget!", 'With love,', 'Sent from Lisbon']

/**
 * Free-placed handwritten text note. When none is selected: add a draggable note onto the page.
 * When one is selected: edit text, size, or handwriting style in place.
 */
export function TextNotePanel({
  block,
  handState,
  pageLabel,
  onAdd,
  onUpdateNote,
}: {
  block: HandwritingBlock | null
  handState: ModelState
  pageLabel: string
  onAdd: (text: string) => void
  onUpdateNote: (id: string, patch: Partial<HandwritingBlock>, regenerate?: boolean) => void
}) {
  const [draft, setDraft] = useState('')
  const writers = useMemo(() => {
    const base = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
    return Array.from(new Set([...FEATURED_WRITERS.map((w) => w.id).filter((id) => base.includes(id)), ...base])).slice(0, 80)
  }, [handState.writers])

  if (!block) {
    const add = (txt: string) => {
      const clean = txt.trim()
      if (!clean) return
      onAdd(clean)
      setDraft('')
    }
    return (
      <Panel.Section title="Add draggable text" aside={`Goes on ${pageLabel}`}>
        <form
          className="ri-note-form"
          onSubmit={(e) => {
            e.preventDefault()
            add(draft)
          }}
        >
          <textarea
            className="ri-note-box"
            aria-label="Handwritten note text"
            value={draft}
            maxLength={400}
            rows={3}
            placeholder="P.S. Meet me at 5, postcard note, caption…"
            onChange={(e) => setDraft(e.target.value)}
          />
          <div className="ri-note-foot">
            <span className="ri-muted">Drag anywhere on the sheet</span>
            <Button type="submit" tone="dark" icon={<Plus size={13} />} disabled={!draft.trim()}>
              Add
            </Button>
          </div>
        </form>
        <div className="ri-ideas">
          {NOTE_IDEAS.map((idea) => (
            <button key={idea} type="button" className="ri-idea" onClick={() => add(idea)}>
              {idea}
            </button>
          ))}
        </div>
      </Panel.Section>
    )
  }

  return (
    <Panel.Section title="Draggable text note" aside="Drag edges to wrap">
      <form
        className="ri-note-form"
        onSubmit={(e) => {
          e.preventDefault()
          onUpdateNote(block.id, { seed: newSeed() }, true)
        }}
      >
        <textarea
          className="ri-note-box"
          aria-label="Handwritten note text"
          value={block.text}
          maxLength={400}
          rows={3}
          placeholder="Type handwritten note…"
          onChange={(e) => onUpdateNote(block.id, { text: e.target.value }, true)}
        />
        <div className="ri-note-foot">
          <span className="ri-muted">Updates live on paper</span>
          <Button type="submit" tone="dark" icon={<RotateCw size={13} />}>
            Rewrite
          </Button>
        </div>
      </form>

      <Slider
        label="Size"
        valueText={`${Math.round(block.scale)}px`}
        min={36}
        max={96}
        step={2}
        value={block.scale}
        onChange={(v) => onUpdateNote(block.id, { scale: v }, false)}
      />

      <label className="ri-field">
        <span>Hand style</span>
        <select className="ri-select" value={block.writer} onChange={(e) => onUpdateNote(block.id, { writer: e.target.value }, true)}>
          {writers.map((w) => (
            <option key={w} value={w}>
              {writerName(w)}
            </option>
          ))}
        </select>
      </label>
    </Panel.Section>
  )
}

const HOLD_MS = 900

/**
 * "Clear letter" needs a deliberate press: hold (pointer, Enter or Space) for HOLD_MS while a fill sweeps
 * across; letting go early cancels. Motion inspired by Motion Brew hold-to-confirm
 * (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/hold-to-confirm
 */
function HoldToClear({ onConfirm }: { onConfirm: () => void }) {
  const [state, setState] = useState<'idle' | 'holding' | 'done'>('idle')
  const timer = useRef<number>()
  useEffect(() => () => window.clearTimeout(timer.current), [])

  const start = () => {
    if (state !== 'idle') return
    setState('holding')
    timer.current = window.setTimeout(() => {
      setState('done')
      onConfirm()
      timer.current = window.setTimeout(() => setState('idle'), 1400)
    }, HOLD_MS)
  }
  const cancel = () => {
    if (state !== 'holding') return
    window.clearTimeout(timer.current)
    setState('idle')
  }
  const isHoldKey = (key: string) => key === 'Enter' || key === ' '

  return (
    <Button
      tone="ghost"
      size="sm"
      className="lp-hold"
      data-state={state}
      aria-label={state === 'done' ? 'Letter cleared' : 'Hold to clear the letter'}
      style={{ ['--hold-ms' as string]: `${HOLD_MS}ms` }}
      icon={state === 'done' ? <Check size={14} /> : <Trash2 size={14} />}
      onPointerDown={(e) => {
        if (e.button !== 0) return
        e.currentTarget.setPointerCapture(e.pointerId)
        start()
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onKeyDown={(e) => {
        if (!isHoldKey(e.key)) return
        e.preventDefault() // no click: only a completed hold clears
        if (!e.repeat) start()
      }}
      onKeyUp={(e) => {
        if (isHoldKey(e.key)) cancel()
      }}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()} // long-press on touch would open the menu
    >
      <span className="lp-hold-fill" aria-hidden="true" />
      <span className="lp-hold-label" aria-live="polite">
        {state === 'done' ? 'Cleared' : 'Hold to clear'}
      </span>
    </Button>
  )
}
