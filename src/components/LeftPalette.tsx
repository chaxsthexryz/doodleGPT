import React, { useEffect, useId, useRef, useState } from 'react'
import { Brush, Calendar, Check, ChevronDown, FilePlus2, Hand, MessageSquareQuote, PenTool, Plus, Trash2 } from 'lucide-react'
import {
  OCCASION_PRESETS,
  PALETTE_PRESETS,
  PAPER_TEMPLATES,
  TEMPLATE_LIST,
  type OccasionId,
  type PalettePreset,
} from '../data/templates'
import type { HandwritingBlock, LetterBlock, PaperTemplateId } from '../types/letter'
import { Button } from './ui/Button'
import { Panel } from './ui/Panel'
import { LayersPanel, ROLE_LABEL } from './LayersPanel'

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
  /** Layers panel: every block, back-to-front (last = topmost). */
  blocks: LetterBlock[]
  selectedBlockId: string | null
  onSelectBlock: (id: string | null) => void
  /** 'up' = one step toward the front. */
  onReorderLayer: (id: string, dir: 'up' | 'down') => void
  onToggleLayerVisible: (id: string) => void
  onDeleteBlock: (id: string) => void
  /** Text panel edits; regenerate=true re-runs the handwriting model (debounced in App). */
  onUpdateHandwriting: (id: string, patch: Partial<HandwritingBlock>, regenerate?: boolean) => void
  /** Attached to the Text textarea so a double-click on the canvas can focus it. */
  editorInputRef?: React.RefObject<HTMLTextAreaElement | HTMLInputElement>
}

const PARAGRAPH_PRESET = PALETTE_PRESETS.find((p) => p.role === 'paragraph')

function presetIcon(preset: PalettePreset) {
  if (preset.kind === 'drawing') return <Brush size={14} />
  switch (preset.role) {
    case 'date':
      return <Calendar size={14} />
    case 'greeting':
      return <Hand size={14} />
    case 'signature':
      return <PenTool size={14} />
    default:
      return <MessageSquareQuote size={14} />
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
  blocks,
  selectedBlockId,
  onSelectBlock,
  onReorderLayer,
  onToggleLayerVisible,
  onDeleteBlock,
  onUpdateHandwriting,
  editorInputRef,
}) => {
  const [paperOpen, setPaperOpen] = useState(false)
  const ids = useId()
  const textId = `${ids}-text`
  const paperId = `${ids}-paper`
  const template = PAPER_TEMPLATES[activeTemplateId]
  const selected = blocks.find((b) => b.id === selectedBlockId)
  const textBlock = selected?.kind === 'handwriting' ? selected : null

  return (
    <Panel className="panel panel-left" role="complementary" aria-label="Text, layers and paper">
      <Panel.Section
        className="lp-text"
        title={textBlock ? <label htmlFor={textId}>Text</label> : 'Text'}
        aside={textBlock ? ROLE_LABEL[textBlock.role] : undefined}
      >
        {textBlock ? (
          <textarea
            id={textId}
            ref={editorInputRef as React.RefObject<HTMLTextAreaElement> | undefined}
            className="lp-textarea"
            rows={4}
            maxLength={600}
            value={textBlock.text}
            placeholder="Type what DrawGPT should write…"
            onChange={(e) => onUpdateHandwriting(textBlock.id, { text: e.target.value }, true)}
          />
        ) : (
          <div className="lp-empty">
            <p>Select a text line on the letter to edit it</p>
            {PARAGRAPH_PRESET && (
              <Button tone="ghost" size="sm" icon={<Plus size={14} />} onClick={() => onAddPreset(PARAGRAPH_PRESET)}>
                Add text
              </Button>
            )}
          </div>
        )}
      </Panel.Section>

      <Panel.Section className="lp-layers-section" title="Layers">
        <LayersPanel
          blocks={blocks}
          selectedBlockId={selectedBlockId}
          template={template}
          onSelectBlock={onSelectBlock}
          onReorderLayer={onReorderLayer}
          onToggleLayerVisible={onToggleLayerVisible}
          onDeleteBlock={onDeleteBlock}
        />
      </Panel.Section>

      <Panel.Section title="Add" aside="Drag or click">
        <div className="lp-add-grid">
          {PALETTE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              draggable
              className="lp-add"
              data-kind={preset.kind}
              title={preset.description}
              onDragStart={(e) => {
                e.dataTransfer.setData('application/x-drawgpt-preset', preset.id)
                e.dataTransfer.setData('text/plain', preset.id)
                e.dataTransfer.effectAllowed = 'copy'
              }}
              onClick={() => onAddPreset(preset)}
            >
              <span className="lp-add-icon" aria-hidden="true">
                {presetIcon(preset)}
              </span>
              <span className="lp-add-label">{preset.title}</span>
            </button>
          ))}
        </div>
      </Panel.Section>

      <Panel.Section className="lp-paper">
        <h2 className="ui-panel-title">
          <button
            type="button"
            className="lp-disclosure"
            aria-expanded={paperOpen}
            aria-controls={paperId}
            onClick={() => setPaperOpen((v) => !v)}
          >
            <span>Paper</span>
            <span className="lp-disclosure-meta">{template.name}</span>
            <ChevronDown size={14} className="lp-chevron" aria-hidden="true" />
          </button>
        </h2>

        {paperOpen && (
          <div id={paperId} className="lp-paper-body">
            <div className="lp-templates" role="radiogroup" aria-label="Paper template">
              {TEMPLATE_LIST.map((tpl) => {
                const active = tpl.id === activeTemplateId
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

            <div className="lp-toggles">
              <label className="lp-toggle">
                <input type="checkbox" checked={showWaxSeal} onChange={onToggleWaxSeal} />
                <span>Wax seal</span>
              </label>
              <label className="lp-toggle">
                <input type="checkbox" checked={showStamp} onChange={onToggleStamp} />
                <span>Postage stamp</span>
              </label>
            </div>

            <h3 className="lp-subhead">Letter starters</h3>
            <div className="lp-occasions">
              {OCCASION_PRESETS.map((occ) => (
                <button key={occ.id} type="button" className="lp-occasion" onClick={() => onApplyOccasion(occ.id)}>
                  {occ.label}
                </button>
              ))}
            </div>

            <div className="lp-paper-actions">
              <Button tone="ghost" size="sm" icon={<FilePlus2 size={14} />} onClick={onResetSample}>
                Reset sample
              </Button>
              <HoldToClear onConfirm={onClearLetter} />
            </div>
          </div>
        )}
      </Panel.Section>
    </Panel>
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
