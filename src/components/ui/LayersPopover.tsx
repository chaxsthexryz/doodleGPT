import { useEffect, useRef, useState } from 'react'
import {
  ChevronDown,
  ChevronUp,
  Eye,
  EyeOff,
  FileText,
  GripVertical,
  Image as ImageIcon,
  ImagePlus,
  Layers,
  Lock,
  PenLine,
  SlidersHorizontal,
  Sparkles,
  StickyNote,
  Trash2,
  X,
} from 'lucide-react'
import type { LayerRowItem } from '../../utils/canvasOverlays'

interface LayersPopoverProps {
  items: LayerRowItem[]
  backgroundLabel: string
  onSelect: (id: string) => void
  onSelectBackground?: () => void
  backgroundSelected?: boolean
  backgroundEditable?: boolean
  onMoveUp: (id: string) => void
  onMoveDown: (id: string) => void
  onReorder?: (fromId: string, toIndex: number) => void
  onToggleHide?: (id: string) => void
  onDelete?: (id: string) => void
  onAddImage?: () => void
  stopPropagation?: boolean
}

function rowIcon(item: LayerRowItem) {
  if (item.thumbSrc) {
    return <img className="layers-row-thumb" src={item.thumbSrc} alt="" />
  }
  switch (item.kind) {
    case 'image':
      return <ImageIcon size={14} aria-hidden="true" />
    case 'doodle':
      return <Sparkles size={14} aria-hidden="true" />
    case 'note':
      return <StickyNote size={14} aria-hidden="true" />
    case 'freehand':
      return <PenLine size={14} aria-hidden="true" />
    default:
      return <PenLine size={14} aria-hidden="true" />
  }
}

export function LayersPopover({
  items,
  backgroundLabel,
  onSelect,
  onSelectBackground,
  backgroundSelected = false,
  backgroundEditable = false,
  onMoveUp,
  onMoveDown,
  onReorder,
  onToggleHide,
  onDelete,
  onAddImage,
  stopPropagation = false,
}: LayersPopoverProps) {
  const [open, setOpen] = useState(false)
  const dockRef = useRef<HTMLDivElement>(null)
  const rowRefs = useRef<Array<HTMLDivElement | null>>([])
  const [dragState, setDragState] = useState<{ fromId: string; fromIndex: number; rawSlot: number } | null>(null)
  const suppressClickRef = useRef(false)

  useEffect(() => {
    if (!open) return
    const onDown = (e: MouseEvent) => {
      if (!dockRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false)
    }
    window.addEventListener('mousedown', onDown)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', onDown)
      window.removeEventListener('keydown', onKey)
    }
  }, [open])

  return (
    <div
      ref={dockRef}
      className="layers-dock"
      onClick={stopPropagation ? (e) => e.stopPropagation() : undefined}
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
    >
      <button
        type="button"
        className="layers-trigger"
        aria-expanded={open}
        aria-label={`Layers (${items.length})`}
        onClick={() => setOpen((v) => !v)}
      >
        <Layers size={14} aria-hidden="true" />
        <span>Layers</span>
        <span className="layers-count">{items.length}</span>
      </button>

      {open && (
        <div className="layers-popover" role="dialog" aria-label="Canvas layers">
          <div className="layers-head">
            <span className="layers-title">Layers</span>
            <div className="layers-head-actions">
              {onAddImage && (
                <button
                  type="button"
                  className="layers-head-add"
                  onClick={() => {
                    onAddImage()
                    setOpen(false)
                  }}
                >
                  <ImagePlus size={13} aria-hidden="true" />
                  <span>Add image</span>
                </button>
              )}
              <button
                type="button"
                className="layers-close-btn"
                aria-label="Close layers"
                onClick={() => setOpen(false)}
              >
                <X size={14} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="layers-list">
            {items.length === 0 ? (
              <div className="layers-empty">No layers on this sheet yet</div>
            ) : (
              items.map((item, idx) => {
                const canDrag = Boolean(onReorder && items.length > 1)
                const isDragging = dragState?.fromId === item.id
                const dropBefore =
                  dragState &&
                  dragState.rawSlot === idx &&
                  dragState.rawSlot !== dragState.fromIndex &&
                  dragState.rawSlot !== dragState.fromIndex + 1
                const dropAfter =
                  dragState &&
                  idx === items.length - 1 &&
                  dragState.rawSlot === items.length &&
                  dragState.rawSlot !== dragState.fromIndex + 1
                return (
                <div
                  key={item.id}
                  ref={(el) => {
                    rowRefs.current[idx] = el
                  }}
                  className={`layers-row${item.selected ? ' is-selected' : ''}${item.hidden ? ' is-hidden' : ''}${canDrag ? ' is-draggable' : ''}${isDragging ? ' is-dragging' : ''}${dropBefore ? ' is-drop-before' : ''}${dropAfter ? ' is-drop-after' : ''}`}
                  onPointerDown={(e) => {
                    if (!onReorder || items.length <= 1 || e.button !== 0) return
                    if ((e.target as HTMLElement | null)?.closest('.layers-row-acts')) return
                    const startY = e.clientY
                    const fromIdx = idx
                    const fromId = item.id
                    let active = false
                    let latestSlot = fromIdx

                    const computeSlot = (clientY: number) => {
                      for (let r = 0; r < items.length; r++) {
                        const rect = rowRefs.current[r]?.getBoundingClientRect()
                        if (!rect) continue
                        const mid = rect.top + rect.height / 2
                        if (clientY < mid) return r
                      }
                      return items.length
                    }

                    const onMove = (m: PointerEvent) => {
                      if (!active && Math.abs(m.clientY - startY) < 4) return
                      active = true
                      suppressClickRef.current = true
                      latestSlot = computeSlot(m.clientY)
                      setDragState({ fromId, fromIndex: fromIdx, rawSlot: latestSlot })
                    }

                    const onUp = () => {
                      window.removeEventListener('pointermove', onMove)
                      window.removeEventListener('pointerup', onUp)
                      window.removeEventListener('pointercancel', onUp)
                      if (active) {
                        const finalIndex = Math.max(
                          0,
                          Math.min(items.length - 1, latestSlot > fromIdx ? latestSlot - 1 : latestSlot)
                        )
                        if (finalIndex !== fromIdx) {
                          onReorder(fromId, finalIndex)
                        }
                        setTimeout(() => {
                          suppressClickRef.current = false
                        }, 60)
                      }
                      setDragState(null)
                    }

                    window.addEventListener('pointermove', onMove)
                    window.addEventListener('pointerup', onUp)
                    window.addEventListener('pointercancel', onUp)
                  }}
                >
                  <button
                    type="button"
                    className="layers-row-main"
                    onClick={() => {
                      if (suppressClickRef.current) return
                      onSelect(item.id)
                    }}
                  >
                    {canDrag && (
                      <span className="layers-grip" aria-hidden="true" title="Drag to reorder">
                        <GripVertical size={12} />
                      </span>
                    )}
                    <span className="layers-row-ico">{rowIcon(item)}</span>
                    <span className="layers-row-label">{item.label}</span>
                  </button>
                  <div className="layers-row-acts">
                    <button
                      type="button"
                      className="layers-act-btn"
                      aria-label={`Move ${item.label} forward`}
                      title="Move forward"
                      disabled={!item.canMoveUp}
                      onClick={() => onMoveUp(item.id)}
                    >
                      <ChevronUp size={13} aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      className="layers-act-btn"
                      aria-label={`Move ${item.label} backward`}
                      title="Move backward"
                      disabled={!item.canMoveDown}
                      onClick={() => onMoveDown(item.id)}
                    >
                      <ChevronDown size={13} aria-hidden="true" />
                    </button>
                    {item.canToggleHide !== false && onToggleHide && (
                      <button
                        type="button"
                        className="layers-act-btn"
                        aria-label={item.hidden ? `Show ${item.label}` : `Hide ${item.label}`}
                        title={item.hidden ? 'Show layer' : 'Hide layer'}
                        onClick={() => onToggleHide(item.id)}
                      >
                        {item.hidden ? <EyeOff size={13} aria-hidden="true" /> : <Eye size={13} aria-hidden="true" />}
                      </button>
                    )}
                    {item.canDelete && onDelete && (
                      <button
                        type="button"
                        className="layers-act-btn is-danger"
                        aria-label={`Delete ${item.label}`}
                        title="Delete layer"
                        onClick={() => onDelete(item.id)}
                      >
                        <Trash2 size={13} aria-hidden="true" />
                      </button>
                    )}
                  </div>
                </div>
                )
              })
            )}
          </div>

          {backgroundEditable && onSelectBackground ? (
            <button
              type="button"
              className={`layers-bg-row is-editable${backgroundSelected ? ' is-selected' : ''}`}
              onClick={() => {
                onSelectBackground()
                setOpen(false)
              }}
            >
              <span className="layers-row-ico">
                <ImageIcon size={13} aria-hidden="true" />
              </span>
              <span className="layers-row-label">{backgroundLabel}</span>
              <span className="layers-bg-tag">
                <SlidersHorizontal size={11} aria-hidden="true" /> Edit
              </span>
            </button>
          ) : (
            <div className="layers-bg-row">
              <span className="layers-row-ico">
                <FileText size={13} aria-hidden="true" />
              </span>
              <span className="layers-row-label">{backgroundLabel}</span>
              <span className="layers-bg-tag">
                <Lock size={11} aria-hidden="true" /> Background
              </span>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
