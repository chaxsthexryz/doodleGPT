import React, { useMemo, useState } from 'react'
import {
  Brush,
  Calendar,
  FilePlus2,
  GripVertical,
  Hand,
  MessageSquareQuote,
  PenTool,
  Search,
  Stamp,
  Trash2,
} from 'lucide-react'
import {
  CURATED_CATEGORIES,
  CURATED_DOODLES,
  type CuratedCategory,
  type CuratedDoodle,
} from '../data/curatedDoodles'
import {
  OCCASION_PRESETS,
  PALETTE_PRESETS,
  TEMPLATE_LIST,
  type OccasionId,
  type PalettePreset,
} from '../data/templates'
import type { PaperTemplateId } from '../types/letter'
import { polylineToSvgPath } from '../utils/strokeLayout'

interface LeftPaletteProps {
  activeTemplateId: PaperTemplateId
  showWaxSeal: boolean
  showStamp: boolean
  onSelectTemplate: (id: PaperTemplateId) => void
  onToggleWaxSeal: () => void
  onToggleStamp: () => void
  onAddPreset: (preset: PalettePreset) => void
  onAddCuratedDoodle: (doodle: CuratedDoodle) => void
  onApplyOccasion: (occasion: OccasionId) => void
  onResetSample: () => void
  onClearLetter: () => void
}

function presetIcon(preset: PalettePreset) {
  if (preset.kind === 'drawing') return <Brush size={15} />
  switch (preset.role) {
    case 'date':
      return <Calendar size={15} />
    case 'greeting':
      return <Hand size={15} />
    case 'signature':
      return <PenTool size={15} />
    default:
      return <MessageSquareQuote size={15} />
  }
}

export const LeftPalette: React.FC<LeftPaletteProps> = ({
  activeTemplateId,
  showWaxSeal,
  showStamp,
  onSelectTemplate,
  onToggleWaxSeal,
  onToggleStamp,
  onAddPreset,
  onAddCuratedDoodle,
  onApplyOccasion,
  onResetSample,
  onClearLetter,
}) => {
  const [doodleCategory, setDoodleCategory] = useState<'all' | CuratedCategory>('all')
  const [doodleQuery, setDoodleQuery] = useState('')

  const visibleDoodles = useMemo(() => {
    const q = doodleQuery.trim().toLowerCase()
    return CURATED_DOODLES.filter((d) => {
      if (doodleCategory !== 'all' && d.category !== doodleCategory) return false
      if (q && !d.label.toLowerCase().includes(q)) return false
      return true
    })
  }, [doodleCategory, doodleQuery])

  return (
    <aside className="panel panel-left" aria-label="Letter blocks and paper templates">
      <section className="panel-section">
        <div className="section-head">
          <h2>Drag onto paper</h2>
          <span className="section-hint">or click to place</span>
        </div>
        <div className="palette-list">
          {PALETTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              draggable
              className={`palette-card ${preset.kind === 'drawing' ? 'is-drawing' : ''}`}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-drawgpt-preset', preset.id)
                e.dataTransfer.setData('text/plain', preset.id)
                e.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => onAddPreset(preset)}
            >
              <span className="palette-icon">{presetIcon(preset)}</span>
              <span className="palette-meta">
                <strong>{preset.title}</strong>
                <span>{preset.description}</span>
              </span>
              <GripVertical size={14} className="palette-grip" />
            </button>
          ))}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-head">
          <h2>Instant doodles</h2>
          <span className="section-hint">{visibleDoodles.length} ready</span>
        </div>

        <div className="curated-tabs" role="tablist" aria-label="Doodle categories">
          {CURATED_CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              role="tab"
              aria-selected={doodleCategory === cat.id}
              className={`curated-tab ${doodleCategory === cat.id ? 'is-active' : ''}`}
              onClick={() => setDoodleCategory(cat.id)}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="search-field" style={{ marginBottom: 8 }}>
          <Search size={12} />
          <input
            type="text"
            value={doodleQuery}
            placeholder="Filter doodles (rose, cat, heart…)"
            aria-label="Filter instant doodles"
            onChange={(e) => setDoodleQuery(e.target.value)}
          />
        </div>

        <div className="curated-grid">
          {visibleDoodles.length === 0 ? (
            <div className="curated-empty">
              <span>
                No instant doodles match{doodleQuery.trim() ? ` "${doodleQuery.trim()}"` : ' this filter'}.
              </span>
              <button
                type="button"
                className="mini-btn"
                onClick={() => {
                  setDoodleQuery('')
                  setDoodleCategory('all')
                }}
              >
                Clear filter
              </button>
            </div>
          ) : (
            visibleDoodles.map((doodle) => (
              <button
                key={doodle.id}
                type="button"
                draggable
                className="curated-tile"
                title={`Drag or click to draw "${doodle.label}"`}
                onDragStart={(e) => {
                  e.dataTransfer.setData('application/x-drawgpt-curated', doodle.id)
                  e.dataTransfer.setData('text/plain', doodle.id)
                  e.dataTransfer.effectAllowed = 'copy'
                }}
                onClick={() => onAddCuratedDoodle(doodle)}
              >
                <svg viewBox="-0.62 -0.62 1.24 1.24" aria-hidden="true">
                  <g
                    fill="none"
                    stroke="#1B2B65"
                    strokeWidth={0.032}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  >
                    {doodle.strokes.map((st, idx) => (
                      <path key={idx} d={polylineToSvgPath(st as Array<[number, number]>)} />
                    ))}
                  </g>
                </svg>
                <span>{doodle.label}</span>
              </button>
            ))
          )}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-head">
          <h2>Paper template</h2>
        </div>
        <div className="template-grid">
          {TEMPLATE_LIST.map((tpl) => {
            const active = tpl.id === activeTemplateId
            return (
              <button
                key={tpl.id}
                type="button"
                className={`template-card ${active ? 'is-selected' : ''}`}
                onClick={() => onSelectTemplate(tpl.id)}
              >
                <span
                  className={`template-swatch swatch-${tpl.id}`}
                  style={{ backgroundColor: tpl.paperColor, borderColor: tpl.accentColor }}
                  aria-hidden="true"
                />
                <span className="template-info">
                  <strong>{tpl.name}</strong>
                  <span>{tpl.subtitle}</span>
                </span>
              </button>
            )
          })}
        </div>
      </section>

      <section className="panel-section">
        <div className="section-head">
          <h2>Stationery accents</h2>
        </div>
        <div className="toggle-list">
          <label className="toggle-row">
            <input type="checkbox" checked={showWaxSeal} onChange={onToggleWaxSeal} />
            <span>Burgundy wax seal</span>
          </label>
          <label className="toggle-row">
            <input type="checkbox" checked={showStamp} onChange={onToggleStamp} />
            <span>
              <Stamp size={13} style={{ verticalAlign: '-2px', marginRight: 5 }} />
              Corner postage stamp
            </span>
          </label>
        </div>

        <div className="section-head" style={{ marginTop: 4 }}>
          <h2>Letter starters</h2>
        </div>
        <div className="occasion-grid">
          {OCCASION_PRESETS.map((occ) => (
            <button
              key={occ.id}
              type="button"
              className="occasion-btn"
              onClick={() => onApplyOccasion(occ.id)}
            >
              {occ.label}
            </button>
          ))}
        </div>

        <div className="action-pair">
          <button type="button" className="btn btn-secondary btn-sm" onClick={onResetSample}>
            <FilePlus2 size={13} />
            <span>Reset sample</span>
          </button>
          <button type="button" className="btn btn-ghost btn-sm" onClick={onClearLetter}>
            <Trash2 size={13} />
            <span>Clear page</span>
          </button>
        </div>
      </section>
    </aside>
  )
}
