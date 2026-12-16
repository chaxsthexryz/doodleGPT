import React, { useMemo, useState } from 'react'
import { Brush, Dices, RotateCw, Search, Sparkles, Trash2 } from 'lucide-react'
import { CURATED_DOODLES, type CuratedDoodle } from '../data/curatedDoodles'
import { DRAWING_IDEAS, DRAWING_STYLE_INFO, FEATURED_WRITERS, INK_PRESETS } from '../data/templates'
import { spans } from '../engine/drawEngine'
import type { DrawingBlock, HandwritingBlock, LetterBlock, ModelState } from '../types/letter'
import { polylineToSvgPath } from '../utils/strokeLayout'
import { AdSlot } from './AdSlot'

interface RightInspectorProps {
  selectedBlock: LetterBlock | null
  handState: ModelState
  drawState: ModelState
  showAdSlot: boolean
  editorInputRef: React.RefObject<HTMLTextAreaElement | HTMLInputElement>
  onUpdateHandwriting: (id: string, patch: Partial<HandwritingBlock>, regenerate?: boolean) => void
  onUpdateDrawing: (id: string, patch: Partial<DrawingBlock>, regenerate?: boolean, liveTune?: boolean) => void
  onSelectDrawingCandidate: (blockId: string, index: number) => void
  onConvertCuratedToAi: (blockId: string) => void
  onApplyCuratedMatch: (blockId: string, doodle: CuratedDoodle) => void
  onRedrawBlock: (blockId: string) => void
  onDeleteBlock: (id: string) => void
  onHideAdSlot: () => void
}

function candidatePaths(points: Float32Array | null): string[] {
  if (!points || !points.length) return []
  return spans(points).map(([a, b]) =>
    polylineToSvgPath(
      Array.from({ length: b - a }, (_, i) => [points[3 * (a + i)], points[3 * (a + i) + 1]] as [number, number])
    )
  )
}

export const RightInspector: React.FC<RightInspectorProps> = ({
  selectedBlock,
  handState,
  drawState,
  showAdSlot,
  editorInputRef,
  onUpdateHandwriting,
  onUpdateDrawing,
  onSelectDrawingCandidate,
  onConvertCuratedToAi,
  onApplyCuratedMatch,
  onRedrawBlock,
  onDeleteBlock,
  onHideAdSlot,
}) => {
  const [writerQuery, setWriterQuery] = useState('')
  const [writerTab, setWriterTab] = useState<'featured' | 'all'>('featured')

  const filteredWriters = useMemo(() => {
    const q = writerQuery.trim().toLowerCase()
    if (writerTab === 'featured' && !q) {
      const matched = FEATURED_WRITERS.map((w) => w.id).filter(
        (id) => handState.writers.length === 0 || handState.writers.includes(id)
      )
      return matched.length > 1 ? matched : handState.writers.slice(0, 16)
    }
    const list = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
    if (!q) return list.slice(0, 80)
    return list.filter((w) => w.toLowerCase().includes(q)).slice(0, 80)
  }, [handState.writers, writerQuery, writerTab])

  const drawSources = useMemo(() => {
    const raw = drawState.writers.length ? drawState.writers : Object.keys(DRAWING_STYLE_INFO)
    const unique = Array.from(new Set(['', ...raw]))
    return unique
  }, [drawState.writers])

  const instantMatches = useMemo(() => {
    if (!selectedBlock || selectedBlock.kind !== 'drawing' || selectedBlock.isCurated) return []
    const cleaned = selectedBlock.prompt
      .trim()
      .toLowerCase()
      .replace(/^(a|an|the)\s+/i, '')
      .replace(/[^a-z0-9\s-]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
    if (cleaned.length < 2) return []

    const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    const pluralStem = (s: string) =>
      s.length > 3 && s.endsWith('s') && !s.endsWith('ss') ? s.slice(0, -1) : s
    const qStem = pluralStem(cleaned)
    const wordRe = new RegExp(`\\b${escapeRe(cleaned)}s?\\b`)
    const stemRe = new RegExp(`\\b${escapeRe(qStem)}s?\\b`)

    const scored: Array<{ doodle: CuratedDoodle; score: number }> = []
    for (const d of CURATED_DOODLES) {
      const lbl = d.label.toLowerCase()
      const lblStem = pluralStem(lbl)
      if (lbl === cleaned || lblStem === qStem) {
        scored.push({ doodle: d, score: 3 })
      } else if (wordRe.test(lbl) || stemRe.test(lbl)) {
        scored.push({ doodle: d, score: 2 })
      } else if (new RegExp(`\\b${escapeRe(lbl)}s?\\b`).test(cleaned)) {
        scored.push({ doodle: d, score: 1 })
      }
    }
    scored.sort((a, b) => b.score - a.score || a.doodle.label.length - b.doodle.label.length)
    return scored.slice(0, 2).map((s) => s.doodle)
  }, [selectedBlock])

  const drawPct = drawState.totalBytes
    ? Math.min(100, Math.round((drawState.gotBytes / drawState.totalBytes) * 100))
    : 0

  return (
    <aside className="panel panel-right" aria-label="Block properties and style">
      <div className="inspector-scroll">
        {!selectedBlock && (
          <section className="panel-section empty-inspector">
            <h2>Inspector</h2>
            <p>
              Click any block on the letter to edit its text, handwriting style, ink color, or AI drawing
              prompt.
            </p>
            <p className="muted-tip">
              Tip: Drag a card from the left panel directly onto the paper to place and draw it in one step.
            </p>
          </section>
        )}

        {selectedBlock?.kind === 'handwriting' && (
          <>
            <section className="panel-section">
              <div className="section-head">
                <h2>Handwritten text</h2>
                <span className="section-hint">{selectedBlock.role}</span>
              </div>
              <textarea
                ref={editorInputRef as React.RefObject<HTMLTextAreaElement>}
                className="text-editor"
                rows={4}
                maxLength={600}
                value={selectedBlock.text}
                placeholder="Type what DrawGPT should write…"
                onChange={(e) => onUpdateHandwriting(selectedBlock.id, { text: e.target.value }, true)}
              />
            </section>

            <section className="panel-section">
              <div className="section-head">
                <h2>Handwriting style</h2>
                <button
                  type="button"
                  className="text-action"
                  onClick={() => {
                    const pool = handState.writers.length ? handState.writers : FEATURED_WRITERS.map((w) => w.id)
                    const randomWriter = pool[Math.floor(Math.random() * pool.length)]
                    onUpdateHandwriting(selectedBlock.id, { writer: randomWriter }, true)
                  }}
                >
                  <Dices size={13} />
                  <span>Random</span>
                </button>
              </div>

              <div className="writer-tabs">
                <button
                  type="button"
                  className={writerTab === 'featured' ? 'is-active' : ''}
                  onClick={() => setWriterTab('featured')}
                >
                  Featured
                </button>
                <button
                  type="button"
                  className={writerTab === 'all' ? 'is-active' : ''}
                  onClick={() => setWriterTab('all')}
                >
                  All ({handState.writers.length ? handState.writers.length.toLocaleString() : '1,192'})
                </button>
              </div>

              <div className="search-field">
                <Search size={13} />
                <input
                  type="text"
                  value={writerQuery}
                  placeholder="Search writer ID (e.g. sam, iam_042)…"
                  onChange={(e) => setWriterQuery(e.target.value)}
                />
              </div>

              <select
                className="writer-select"
                size={5}
                value={selectedBlock.writer}
                onChange={(e) => onUpdateHandwriting(selectedBlock.id, { writer: e.target.value }, true)}
                aria-label="Choose handwriting style"
              >
                {filteredWriters.map((w) => {
                  const featured = FEATURED_WRITERS.find((f) => f.id === w)
                  return (
                    <option key={w} value={w}>
                      {featured ? featured.label : w}
                    </option>
                  )
                })}
              </select>
            </section>

            <section className="panel-section">
              <div className="section-head">
                <h2>Pen &amp; ink</h2>
              </div>

              <div className="ink-swatches" role="radiogroup" aria-label="Ink color">
                {INK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`ink-dot ${selectedBlock.inkColor.toLowerCase() === preset.color.toLowerCase() ? 'is-selected' : ''}`}
                    style={{ backgroundColor: preset.color }}
                    title={preset.name}
                    onClick={() => onUpdateHandwriting(selectedBlock.id, { inkColor: preset.color }, false)}
                  />
                ))}
                <label className="ink-picker" title="Custom ink color">
                  <input
                    type="color"
                    value={selectedBlock.inkColor}
                    onChange={(e) => onUpdateHandwriting(selectedBlock.id, { inkColor: e.target.value }, false)}
                  />
                </label>
              </div>

              <div className="field-label" style={{ marginBottom: 12 }}>
                <span>Nib style</span>
                <div className="writer-tabs" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className={(selectedBlock.nibStyle ?? 'fountain') === 'fountain' ? 'is-active' : ''}
                    onClick={() => onUpdateHandwriting(selectedBlock.id, { nibStyle: 'fountain' }, false)}
                  >
                    Fountain pen
                  </button>
                  <button
                    type="button"
                    className={selectedBlock.nibStyle === 'monoline' ? 'is-active' : ''}
                    onClick={() => onUpdateHandwriting(selectedBlock.id, { nibStyle: 'monoline' }, false)}
                  >
                    Fine-liner
                  </button>
                </div>
              </div>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Neat ↔ Loose</span>
                  <span>{selectedBlock.temperature.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={0.7}
                  step={0.05}
                  value={selectedBlock.temperature}
                  onChange={(e) =>
                    onUpdateHandwriting(selectedBlock.id, { temperature: Number(e.target.value) }, true)
                  }
                />
              </label>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Letter size</span>
                  <span>{Math.round(selectedBlock.scale)}</span>
                </div>
                <input
                  type="range"
                  min={38}
                  max={92}
                  step={2}
                  value={selectedBlock.scale}
                  onChange={(e) =>
                    onUpdateHandwriting(selectedBlock.id, { scale: Number(e.target.value) }, false)
                  }
                />
              </label>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Nib thickness</span>
                  <span>{selectedBlock.strokeWidth.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={0.9}
                  max={3.2}
                  step={0.1}
                  value={selectedBlock.strokeWidth}
                  onChange={(e) =>
                    onUpdateHandwriting(selectedBlock.id, { strokeWidth: Number(e.target.value) }, false)
                  }
                />
              </label>

              <div className="action-pair">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onUpdateHandwriting(
                      selectedBlock.id,
                      { seed: Math.floor(Math.random() * 10000) },
                      true
                    )
                  }
                >
                  <RotateCw size={13} />
                  <span>4 new options</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm is-danger"
                  onClick={() => onDeleteBlock(selectedBlock.id)}
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </section>
          </>
        )}

        {selectedBlock?.kind === 'drawing' && selectedBlock.isCurated && (
          <section className="panel-section">
            <div className="section-head">
              <h2>Instant doodle</h2>
              <span className="section-hint">{selectedBlock.prompt}</span>
            </div>

            <p className="muted-tip" style={{ marginTop: 0, marginBottom: 14, fontSize: 12.5 }}>
              Clean vector stroke doodle — draws immediately with zero AI wait time.
            </p>

            <div className="ink-swatches" role="radiogroup" aria-label="Doodle ink color">
              {INK_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`ink-dot ${selectedBlock.inkColor.toLowerCase() === preset.color.toLowerCase() ? 'is-selected' : ''}`}
                  style={{ backgroundColor: preset.color }}
                  title={preset.name}
                  onClick={() => onUpdateDrawing(selectedBlock.id, { inkColor: preset.color }, false)}
                />
              ))}
              <label className="ink-picker" title="Custom ink color">
                <input
                  type="color"
                  value={selectedBlock.inkColor}
                  onChange={(e) => onUpdateDrawing(selectedBlock.id, { inkColor: e.target.value }, false)}
                />
              </label>
            </div>

            <div className="field-label" style={{ marginBottom: 12 }}>
              <span>Nib style</span>
              <div className="writer-tabs" style={{ marginBottom: 0 }}>
                <button
                  type="button"
                  className={(selectedBlock.nibStyle ?? 'fountain') === 'fountain' ? 'is-active' : ''}
                  onClick={() => onUpdateDrawing(selectedBlock.id, { nibStyle: 'fountain' }, false)}
                >
                  Fountain pen
                </button>
                <button
                  type="button"
                  className={selectedBlock.nibStyle === 'monoline' ? 'is-active' : ''}
                  onClick={() => onUpdateDrawing(selectedBlock.id, { nibStyle: 'monoline' }, false)}
                >
                  Fine-liner
                </button>
              </div>
            </div>

            <label className="slider-row">
              <div className="slider-labels">
                <span>Nib thickness</span>
                <span>{selectedBlock.strokeWidth.toFixed(1)}</span>
              </div>
              <input
                type="range"
                min={1}
                max={3.8}
                step={0.1}
                value={selectedBlock.strokeWidth}
                onChange={(e) =>
                  onUpdateDrawing(selectedBlock.id, { strokeWidth: Number(e.target.value) }, false)
                }
              />
            </label>

            <div className="action-pair" style={{ marginBottom: 8 }}>
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                onClick={() => onRedrawBlock(selectedBlock.id)}
              >
                <RotateCw size={13} />
                <span>Redraw</span>
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm is-danger"
                onClick={() => onDeleteBlock(selectedBlock.id)}
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-primary btn-sm"
              style={{ width: '100%' }}
              onClick={() => onConvertCuratedToAi(selectedBlock.id)}
            >
              <Brush size={13} />
              <span>Generate AI variations instead</span>
            </button>
          </section>
        )}

        {selectedBlock?.kind === 'drawing' && !selectedBlock.isCurated && (
          <>
            <section className="panel-section">
              <div className="section-head">
                <h2>AI pen drawing</h2>
                <button
                  type="button"
                  className="text-action"
                  onClick={() => {
                    const idea = DRAWING_IDEAS[Math.floor(Math.random() * DRAWING_IDEAS.length)]
                    onUpdateDrawing(
                      selectedBlock.id,
                      { prompt: idea, seed: Math.floor(Math.random() * 10000) },
                      true
                    )
                  }}
                >
                  <Sparkles size={13} />
                  <span>Surprise me</span>
                </button>
              </div>

              {drawState.status === 'loading' && (
                <div className="download-progress">
                  <div className="download-progress-head">
                    <span>Loading sketch model (~76 MB, cached once)</span>
                    <span>{drawPct}%</span>
                  </div>
                  <div className="progress-track">
                    <div className="progress-fill" style={{ width: `${drawPct}%` }} />
                  </div>
                </div>
              )}

              {drawState.status === 'error' && (
                <div className="notice notice-error">{drawState.error || 'Could not load drawing model'}</div>
              )}

              <form
                className="prompt-form"
                onSubmit={(e) => {
                  e.preventDefault()
                  onUpdateDrawing(selectedBlock.id, {}, true)
                }}
              >
                <input
                  ref={editorInputRef as React.RefObject<HTMLInputElement>}
                  type="text"
                  className="prompt-input"
                  value={selectedBlock.prompt}
                  placeholder="e.g. a rose, a sailboat, a cat…"
                  onChange={(e) => onUpdateDrawing(selectedBlock.id, { prompt: e.target.value }, false)}
                />
                <button type="submit" className="btn btn-primary btn-sm">
                  <Brush size={13} />
                  <span>Draw</span>
                </button>
              </form>

              {instantMatches.length > 0 && (
                <div className="instant-match-bar">
                  <span>Instant match (0s):</span>
                  {instantMatches.map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      className="instant-match-btn"
                      onClick={() => onApplyCuratedMatch(selectedBlock.id, m)}
                    >
                      Use {m.label}
                    </button>
                  ))}
                </div>
              )}

              <div className="chip-grid">
                {DRAWING_IDEAS.slice(0, 8).map((idea) => (
                  <button
                    key={idea}
                    type="button"
                    className={`idea-chip ${selectedBlock.prompt === idea ? 'is-active' : ''}`}
                    onClick={() => onUpdateDrawing(selectedBlock.id, { prompt: idea }, true)}
                  >
                    {idea}
                  </button>
                ))}
              </div>

              <label className="field-label" style={{ marginTop: 12 }}>
                <span>Drawing style</span>
                <select
                  className="style-select"
                  value={selectedBlock.source}
                  onChange={(e) => onUpdateDrawing(selectedBlock.id, { source: e.target.value }, true)}
                  aria-label="Drawing style"
                >
                  {drawSources.map((src) => {
                    const info = DRAWING_STYLE_INFO[src]
                    return (
                      <option key={src || 'auto'} value={src}>
                        {info ? info.label : src}
                      </option>
                    )
                  })}
                </select>
              </label>

              <div className="field-label" style={{ marginTop: 12 }}>
                <span>Stroke detail</span>
                <div
                  className="writer-tabs"
                  style={{ marginBottom: 0, gridTemplateColumns: 'repeat(3, 1fr)' }}
                >
                  {(
                    [
                      { label: 'Simple', title: '~12 strokes (cleanest, 0% loops)', value: 12 },
                      { label: 'Auto', title: 'Model default', value: null },
                      { label: 'Detailed', title: '~28 strokes', value: 28 },
                    ] as const
                  ).map((opt) => {
                    const active = (selectedBlock.strokeHint ?? null) === opt.value
                    return (
                      <button
                        key={opt.label}
                        type="button"
                        title={opt.title}
                        className={active ? 'is-active' : ''}
                        onClick={() =>
                          onUpdateDrawing(selectedBlock.id, { strokeHint: opt.value }, true)
                        }
                      >
                        {opt.label}
                      </button>
                    )
                  })}
                </div>
              </div>
            </section>

            <section className="panel-section">
              <div className="section-head">
                <h2>Pick best of 4</h2>
                <span className="section-hint">Click to place</span>
              </div>
              <div className="candidate-grid" role="radiogroup" aria-label="Sketch variations">
                {Array.from({ length: 4 }, (_, idx) => {
                  const candidate = selectedBlock.candidates[idx]
                  const paths = candidate ? candidatePaths(candidate.points) : []
                  const isSelected = selectedBlock.selectedCandidateIndex === idx
                  const isPending =
                    !paths.length &&
                    (selectedBlock.status === 'generating' || selectedBlock.status === 'queued')
                  return (
                    <button
                      key={idx}
                      type="button"
                      role="radio"
                      aria-checked={isSelected}
                      className={`candidate-tile ${isSelected ? 'is-selected' : ''} ${isPending ? 'is-loading' : ''}`}
                      disabled={!paths.length}
                      onClick={() => onSelectDrawingCandidate(selectedBlock.id, idx)}
                      title={paths.length ? `Use sketch variation #${idx + 1}` : 'Generating…'}
                    >
                      <span className="candidate-num">#{idx + 1}</span>
                      {paths.length > 0 ? (
                        <svg viewBox="-0.62 -0.62 1.24 1.24" aria-hidden="true">
                          <g
                            fill="none"
                            stroke={selectedBlock.inkColor}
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
                        <span className="candidate-wait">
                          {isPending ? 'Sketching…' : 'Empty'}
                        </span>
                      )}
                    </button>
                  )
                })}
              </div>
            </section>

            <section className="panel-section">
              <div className="section-head">
                <h2>Sketch settings</h2>
              </div>

              <div className="ink-swatches" role="radiogroup" aria-label="Sketch ink color">
                {INK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className={`ink-dot ${selectedBlock.inkColor.toLowerCase() === preset.color.toLowerCase() ? 'is-selected' : ''}`}
                    style={{ backgroundColor: preset.color }}
                    title={preset.name}
                    onClick={() => onUpdateDrawing(selectedBlock.id, { inkColor: preset.color }, false)}
                  />
                ))}
                <label className="ink-picker" title="Custom ink color">
                  <input
                    type="color"
                    value={selectedBlock.inkColor}
                    onChange={(e) => onUpdateDrawing(selectedBlock.id, { inkColor: e.target.value }, false)}
                  />
                </label>
              </div>

              <div className="field-label" style={{ marginBottom: 12 }}>
                <span>Nib style</span>
                <div className="writer-tabs" style={{ marginBottom: 0 }}>
                  <button
                    type="button"
                    className={(selectedBlock.nibStyle ?? 'fountain') === 'fountain' ? 'is-active' : ''}
                    onClick={() => onUpdateDrawing(selectedBlock.id, { nibStyle: 'fountain' }, false)}
                  >
                    Fountain pen
                  </button>
                  <button
                    type="button"
                    className={selectedBlock.nibStyle === 'monoline' ? 'is-active' : ''}
                    onClick={() => onUpdateDrawing(selectedBlock.id, { nibStyle: 'monoline' }, false)}
                  >
                    Fine-liner
                  </button>
                </div>
              </div>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Loose ↔ Literal</span>
                  <span>{selectedBlock.guidance.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={4}
                  step={0.5}
                  value={selectedBlock.guidance}
                  onChange={(e) =>
                    onUpdateDrawing(
                      selectedBlock.id,
                      { guidance: Number(e.target.value) },
                      selectedBlock.status !== 'generating',
                      selectedBlock.status === 'generating'
                    )
                  }
                />
              </label>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Sparse ↔ Dense ink</span>
                  <span>{selectedBlock.inkDensity === 0 ? 'Auto' : selectedBlock.inkDensity}</span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={14}
                  step={1}
                  value={selectedBlock.inkDensity}
                  onChange={(e) =>
                    onUpdateDrawing(
                      selectedBlock.id,
                      { inkDensity: Number(e.target.value) },
                      selectedBlock.status !== 'generating',
                      selectedBlock.status === 'generating'
                    )
                  }
                />
              </label>

              <label className="slider-row">
                <div className="slider-labels">
                  <span>Nib thickness</span>
                  <span>{selectedBlock.strokeWidth.toFixed(1)}</span>
                </div>
                <input
                  type="range"
                  min={1}
                  max={3.8}
                  step={0.1}
                  value={selectedBlock.strokeWidth}
                  onChange={(e) =>
                    onUpdateDrawing(selectedBlock.id, { strokeWidth: Number(e.target.value) }, false)
                  }
                />
              </label>

              <div className="action-pair">
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() =>
                    onUpdateDrawing(
                      selectedBlock.id,
                      { seed: Math.floor(Math.random() * 10000) },
                      true
                    )
                  }
                >
                  <RotateCw size={13} />
                  <span>4 new options</span>
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm is-danger"
                  onClick={() => onDeleteBlock(selectedBlock.id)}
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
              </div>
            </section>
          </>
        )}
        <AdSlot visible={showAdSlot} onHide={onHideAdSlot} />
      </div>
    </aside>
  )
}
