import { useRef, type KeyboardEvent } from 'react'
import { ChevronDown, ChevronUp, Eye, EyeOff, PenLine, Sparkles, StickyNote, Trash2, Type } from 'lucide-react'
import type { HandwritingRole, LetterBlock, PaperTemplate } from '../types/letter'

export const ROLE_LABEL: Record<HandwritingRole, string> = {
  date: 'Date',
  greeting: 'Greeting',
  paragraph: 'Message',
  signature: 'Sign-off',
}

function layerLabel(block: LetterBlock): string {
  if (block.kind === 'freehand') return 'Pen drawing'
  if (block.kind === 'drawing') return block.prompt.trim() || 'AI drawing'
  const firstLine = block.text.trim().split('\n')[0]
  return firstLine ? `${ROLE_LABEL[block.role]} · ${firstLine}` : ROLE_LABEL[block.role]
}

function LayerIcon({ kind }: { kind: LetterBlock['kind'] }) {
  if (kind === 'drawing') return <Sparkles size={14} />
  if (kind === 'freehand') return <PenLine size={14} />
  return <Type size={14} />
}

export interface LayersPanelProps {
  /** Back-to-front (last = topmost); rendered reversed so the top row is front-most. */
  blocks: LetterBlock[]
  selectedBlockId: string | null
  template: PaperTemplate
  onSelectBlock: (id: string | null) => void
  /** 'up' = one step toward the front. */
  onReorderLayer: (id: string, dir: 'up' | 'down') => void
  onToggleLayerVisible: (id: string) => void
  onDeleteBlock: (id: string) => void
}

export function LayersPanel({
  blocks,
  selectedBlockId,
  template,
  onSelectBlock,
  onReorderLayer,
  onToggleLayerVisible,
  onDeleteBlock,
}: LayersPanelProps) {
  const listRef = useRef<HTMLUListElement>(null)

  // Deleting removes the focused row; keep keyboard focus in the list at the same position.
  const deleteAt = (id: string, row: number) => {
    onDeleteBlock(id)
    requestAnimationFrame(() => {
      const rows = listRef.current?.querySelectorAll<HTMLButtonElement>('.lp-layer-main')
      if (rows?.length) rows[Math.min(row, rows.length - 1)].focus()
    })
  }

  const onRowKeyDown = (e: KeyboardEvent<HTMLButtonElement>, id: string, row: number) => {
    if (e.key !== 'Delete' && e.key !== 'Backspace') return
    e.preventDefault()
    e.stopPropagation() // App's global Delete handler would act on the canvas selection instead
    deleteAt(id, row)
  }

  return (
    <ul ref={listRef} className="lp-layers" aria-label="Layers, front to back">
      {blocks
        .map((block, index) => ({ block, index }))
        .reverse()
        .map(({ block, index }, row) => {
          const label = layerLabel(block)
          const active = block.id === selectedBlockId
          return (
            <li
              key={block.id}
              className="lp-layer"
              data-state={active ? 'active' : 'default'}
              data-hidden={block.hidden ? 'true' : undefined}
            >
              <button
                type="button"
                className="lp-layer-main"
                aria-current={active ? 'true' : undefined}
                title={label}
                onClick={() => onSelectBlock(block.id)}
                onKeyDown={(e) => onRowKeyDown(e, block.id, row)}
              >
                <span className="lp-layer-icon" aria-hidden="true">
                  <LayerIcon kind={block.kind} />
                </span>
                <span className="lp-layer-label">
                  {label}
                  {block.hidden && <span className="lp-visually-hidden"> (hidden)</span>}
                </span>
                <span className="lp-layer-dot" style={{ background: block.inkColor }} aria-hidden="true" />
              </button>
              <span className="lp-layer-actions">
                <button
                  type="button"
                  className="lp-icon-btn lp-eye"
                  aria-label={block.hidden ? `Show ${label}` : `Hide ${label}`}
                  title={block.hidden ? 'Show layer' : 'Hide layer'}
                  onClick={() => onToggleLayerVisible(block.id)}
                >
                  {block.hidden ? <EyeOff size={14} /> : <Eye size={14} />}
                </button>
                <button
                  type="button"
                  className="lp-icon-btn"
                  aria-label={`Bring ${label} forward`}
                  title="Bring forward"
                  disabled={index === blocks.length - 1}
                  onClick={() => onReorderLayer(block.id, 'up')}
                >
                  <ChevronUp size={14} />
                </button>
                <button
                  type="button"
                  className="lp-icon-btn"
                  aria-label={`Send ${label} backward`}
                  title="Send backward"
                  disabled={index === 0}
                  onClick={() => onReorderLayer(block.id, 'down')}
                >
                  <ChevronDown size={14} />
                </button>
                <button
                  type="button"
                  className="lp-icon-btn"
                  aria-label={`Delete ${label}`}
                  title="Delete layer"
                  onClick={() => deleteAt(block.id, row)}
                >
                  <Trash2 size={14} />
                </button>
              </span>
            </li>
          )
        })}
      <li className="lp-layer lp-layer-paper">
        <span className="lp-layer-icon" aria-hidden="true">
          <StickyNote size={14} />
        </span>
        <span className="lp-layer-label">Paper · {template.name}</span>
        <span className="lp-layer-dot is-paper" style={{ background: template.paperColor }} aria-hidden="true" />
      </li>
    </ul>
  )
}
