import { useEffect, useState } from 'react'
import { Copy, LayoutTemplate, Plus, Trash2 } from 'lucide-react'
import { PageActions } from './PageSwipe'

export interface StudioPageThumb {
  id: string
  paperColor: string
  thumbUrl?: string | null
  hasText?: boolean
  overlayCount?: number
}

interface StudioPageRailProps {
  pages: StudioPageThumb[]
  activeIndex: number
  onSelect: (index: number) => void
  onAddPage: () => void
  onDuplicatePage: (index: number) => void
  onDeletePage: (index: number) => void
  /** Opens a gallery of ready-made pages; without it the rail has no such button. */
  onReadyMade?: () => void
}

/**
 * Right-side miniature page rail matching Text to Handwriting's PageRail,
 * supporting page selection, + Add new page, and right-click Duplicate/Delete page.
 */
export function StudioPageRail({
  pages,
  activeIndex,
  onSelect,
  onAddPage,
  onDuplicatePage,
  onDeletePage,
  onReadyMade,
}: StudioPageRailProps) {
  const [menu, setMenu] = useState<{ index: number; x: number; y: number } | null>(null)

  useEffect(() => {
    if (!menu) return
    const close = () => setMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [menu])

  return (
    <>
    <nav className="sheet-rail studio-page-rail" aria-label="Pages" onClick={(e) => e.stopPropagation()}>
      {pages.map((p, k) => (
        <button
          key={p.id}
          type="button"
          className="sheet-thumb"
          aria-current={k === activeIndex ? 'page' : undefined}
          aria-label={`Page ${k + 1}`}
          onClick={() => onSelect(k)}
          onContextMenu={(e) => {
            e.preventDefault()
            e.stopPropagation()
            setMenu({
              index: k,
              x: Math.min(e.clientX, window.innerWidth - 220),
              y: Math.min(e.clientY, window.innerHeight - 130),
            })
          }}
        >
          {p.thumbUrl ? (
            <img className="studio-thumb-img" src={p.thumbUrl} alt="" aria-hidden="true" draggable={false} />
          ) : (
            <svg viewBox="0 0 160 100" data-orientation="landscape" aria-hidden="true">
              <rect width={160} height={100} fill={p.paperColor || '#fbf7ee'} />
              {p.hasText && (
                <>
                  <rect className="sheet-thumb-line" x={18} y={24} width={96} height={6} rx={3} />
                  <rect className="sheet-thumb-line" x={18} y={38} width={118} height={6} rx={3} />
                  <rect className="sheet-thumb-line" x={18} y={52} width={82} height={6} rx={3} />
                </>
              )}
              {(p.overlayCount ?? 0) > 0 && (
                <rect className="sheet-thumb-doodle" x={102} y={58} width={38} height={26} rx={6} />
              )}
            </svg>
          )}
          <span className="sheet-thumb-num">{k + 1}</span>
        </button>
      ))}
      <button
        type="button"
        className="sheet-add-page"
        aria-label="Add new page"
        title="Add new page"
        onClick={onAddPage}
      >
        <Plus size={16} aria-hidden="true" />
      </button>
      {onReadyMade && (
        <button type="button" className="sheet-ready-made" title="Ready-made pages" onClick={onReadyMade}>
          <LayoutTemplate size={16} aria-hidden="true" />
          Ready-made
        </button>
      )}

      {menu && (
        <div
          className="sheet-ctx-menu"
          style={{ left: menu.x, top: menu.y }}
          role="menu"
          onMouseDown={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            className="sheet-ctx-item"
            role="menuitem"
            onClick={() => {
              const target = menu.index
              setMenu(null)
              onDuplicatePage(target)
            }}
          >
            <Copy size={14} aria-hidden="true" />
            <span>Duplicate page</span>
          </button>
          {pages.length > 1 && (
            <button
              type="button"
              className="sheet-ctx-item is-danger"
              role="menuitem"
              onClick={() => {
                const target = menu.index
                setMenu(null)
                onDeletePage(target)
              }}
            >
              <Trash2 size={14} aria-hidden="true" />
              <span>Delete page</span>
            </button>
          )}
        </div>
      )}
    </nav>
    <PageActions count={pages.length} onDuplicate={() => onDuplicatePage(activeIndex)} onDelete={() => onDeletePage(activeIndex)} />
    </>
  )
}
