import { useEffect, useLayoutEffect, type ReactNode, type RefObject, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { ItemTools, usePhone } from './Dock'

const stop = (e: SyntheticEvent) => e.stopPropagation()

/**
 * Actions for the selected item, docked at the top of the canvas so they never move or get cut off by the page.
 * On phones they take over the bottom dock instead.
 */
export function StageBar(props: { dock: HTMLElement | null; label: string; onDone: () => void; children: ReactNode }) {
  const phone = usePhone()
  const bar = (
    <div
      className="canva-float-bar"
      role="toolbar"
      aria-label={props.label}
      onClick={stop}
      onDoubleClick={stop}
      onPointerDown={stop}
      onMouseDown={stop}
    >
      {props.children}
    </div>
  )
  if (phone) return <ItemTools onDone={props.onDone}>{bar}</ItemTools>
  return props.dock && createPortal(bar, props.dock)
}

/** Size of the scroll area that a page can fill (scrollbars ignored, so the answer never flips back and forth). */
export function stageRoom(el: HTMLElement) {
  const cs = getComputedStyle(el)
  return {
    w: el.offsetWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight),
    h: el.offsetHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom),
  }
}

/**
 * Two rules every canvas stage shares:
 * - The scroll area is marked data-fit while the whole page is visible. A selection box hanging past the page
 *   then shows without adding scrollbars, which would resize the page in the middle of a drag.
 * - A press that moved (move, resize, crop, rotate, pan) is not a click, so releasing it never deselects.
 */
export function useStage(scrollRef: RefObject<HTMLElement>, pageRef: RefObject<HTMLElement>) {
  const check = () => {
    const el = scrollRef.current
    const page = pageRef.current
    if (!el || !page) return
    const room = stageRoom(el)
    el.dataset.fit = String(page.offsetWidth <= room.w + 1 && page.offsetHeight <= room.h + 1)
  }
  // Every render: a zoom must be scrollable before its scroll position is restored.
  useLayoutEffect(check)
  useEffect(() => {
    const ro = new ResizeObserver(check)
    if (scrollRef.current) ro.observe(scrollRef.current)
    if (pageRef.current) ro.observe(pageRef.current)

    // The click after a drag can land on the stage around the scroll area, so listen there.
    const stage = scrollRef.current?.parentElement
    let press: { x: number; y: number } | null = null
    const onDown = (e: PointerEvent) => {
      press = scrollRef.current?.contains(e.target as Node) ? { x: e.clientX, y: e.clientY } : null
    }
    const onClick = (e: MouseEvent) => {
      if (press && Math.hypot(e.clientX - press.x, e.clientY - press.y) >= 4) e.stopPropagation()
      press = null
    }
    stage?.addEventListener('pointerdown', onDown, true)
    stage?.addEventListener('click', onClick, true)
    return () => {
      ro.disconnect()
      stage?.removeEventListener('pointerdown', onDown, true)
      stage?.removeEventListener('click', onClick, true)
    }
  }, [])
}
