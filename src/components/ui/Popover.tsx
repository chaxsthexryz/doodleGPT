import { useEffect, useId, useLayoutEffect, useRef, useState, type ButtonHTMLAttributes, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useSheetPanel } from './Dock'

export interface PopoverProps {
  /** Accessible name of the panel, e.g. "Handwriting style". */
  label: string
  /** The trigger button's content. */
  trigger: ReactNode
  triggerClassName?: string
  /** Extra props for the trigger (title, aria-label, draggable…). */
  triggerProps?: ButtonHTMLAttributes<HTMLButtonElement> & { [k: `data-${string}`]: string | undefined }
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Opens below the trigger by default; 'up' for bottom bars. */
  placement?: 'down' | 'up'
  className?: string
  children: ReactNode
}

const MARGIN = 8

/**
 * Small non-modal panel under (or above) its trigger button. Fixed-positioned from the trigger's
 * rect, so it is never clipped by a scrolling pill row. Esc or a click outside closes it.
 * On phones it opens in the Dock's bottom sheet instead, which handles closing.
 */
export function Popover({
  label,
  trigger,
  triggerClassName,
  triggerProps,
  open,
  onOpenChange,
  placement = 'down',
  className,
  children,
}: PopoverProps) {
  const id = useId()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const [pos, setPos] = useState<{ left: number; top?: number; bottom?: number; maxH: number } | null>(null)
  const onOpenChangeRef = useRef(onOpenChange)
  onOpenChangeRef.current = onOpenChange
  const { body: sheet, shown } = useSheetPanel(open, label, () => onOpenChange(false))

  const place = () => {
    const t = triggerRef.current?.getBoundingClientRect()
    const p = panelRef.current
    if (!t || !p) return
    const w = Math.min(p.offsetWidth, window.innerWidth - 2 * MARGIN)
    const left = Math.max(MARGIN, Math.min(window.innerWidth - w - MARGIN, t.left))
    if (placement === 'up') setPos({ left, bottom: window.innerHeight - t.top + 6, maxH: t.top - 6 - MARGIN })
    else setPos({ left, top: t.bottom + 6, maxH: window.innerHeight - t.bottom - 6 - MARGIN })
  }

  useLayoutEffect(() => {
    if (!open || sheet) {
      setPos(null)
      return
    }
    place()
  }, [open, sheet])

  useEffect(() => {
    if (!open) return
    panelRef.current?.focus({ preventScroll: true })
    if (sheet) return
    const onDown = (e: PointerEvent) => {
      const n = e.target as Node
      if (!panelRef.current?.contains(n) && !triggerRef.current?.contains(n)) onOpenChangeRef.current(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      onOpenChangeRef.current(false)
      triggerRef.current?.focus()
    }
    const onMove = () => place()
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onMove)
    window.addEventListener('scroll', onMove, true)
    return () => {
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onMove)
      window.removeEventListener('scroll', onMove, true)
    }
  }, [open, sheet])

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        className={triggerClassName}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onClick={() => onOpenChange(!open)}
        {...triggerProps}
      >
        {trigger}
      </button>
      {sheet &&
        shown &&
        createPortal(
          <div ref={panelRef} id={id} role="group" aria-label={label} tabIndex={-1} className={className ? `dock-panel ${className}` : 'dock-panel'}>
            {children}
          </div>,
          sheet
        )}
      {!sheet && open && (
        <div
          ref={panelRef}
          id={id}
          role="dialog"
          aria-label={label}
          tabIndex={-1}
          className={className ? `ui-popover ${className}` : 'ui-popover'}
          data-placement={placement}
          style={
            pos
              ? { left: pos.left, top: pos.top, bottom: pos.bottom, maxHeight: pos.maxH }
              : { left: 0, top: 0, visibility: 'hidden' }
          }
        >
          {children}
        </div>
      )}
    </>
  )
}
