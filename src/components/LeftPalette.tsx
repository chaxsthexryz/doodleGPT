import React from 'react'
import {
  Brush,
  Calendar,
  FilePlus2,
  GripVertical,
  Hand,
  MessageSquareQuote,
  PenTool,
  Stamp,
  Trash2,
} from 'lucide-react'
import {
  OCCASION_PRESETS,
  PALETTE_PRESETS,
  TEMPLATE_LIST,
  type OccasionId,
  type PalettePreset,
} from '../data/templates'
import type { PaperTemplateId } from '../types/letter'

interface LeftPaletteProps {
  activeTemplateId: PaperTemplateId
  showWaxSeal: boolean
  showStamp: boolean
  onSelectTemplate: (id: PaperTemplateId) => void
  onToggleWaxSeal: () => void
  onToggleStamp: () => void
  onAddPreset: (preset: PalettePreset) => void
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
  onApplyOccasion,
  onResetSample,
  onClearLetter,
}) => {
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
