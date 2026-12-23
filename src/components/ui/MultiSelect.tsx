import { useEffect, useRef, useState, type ReactNode, type RefObject } from 'react'
import { ItemQuick } from './Dock'
import { Copy, Group, Trash2, Ungroup } from 'lucide-react'
import { computeMoveSnap, isTextEntry, newGroupId, withGroups, type SelectItem, type SnapBox, type SnapGuides } from '../../utils/canvasOverlays'

type Box = Pick<SelectItem, 'left' | 'top' | 'right' | 'bottom'>

export interface MultiSelectOptions {
  scrollRef: RefObject<HTMLElement>
  /** The page itself: every item box is in percent of it. */
  pageRef: RefObject<HTMLElement>
  /** Off while drawing, cropping or hidden. */
  enabled: boolean
  /** Visible items, bottom to top. */
  getItems: () => SelectItem[]
  /** The editor's own single selection. */
  selectedId: string | null
  select: (id: string | null) => void
  /** Opens a double-clicked item of a group for editing. */
  edit: (id: string) => void
  /** Called once when a drag really starts (record undo here). The returned function gets the distance from the start. */
  startMove: (ids: string[]) => (dxPct: number, dyPct: number) => void
  setGroup: (ids: string[], groupId: string | undefined) => void
  /** Returns the ids of the copies. */
  duplicate: (ids: string[]) => string[]
  remove: (ids: string[]) => void
  /** Drag an item that is not selected yet in one go. Off when the editor already does this itself. */
  dragSingles: boolean
  snap: boolean
}

const NOT_CANVAS = 'button, input, textarea, select, label, a, .block-handle, .sheet-ctx-menu'

const unionOf = (boxes: Box[]): Box => ({
  left: Math.min(...boxes.map((b) => b.left)),
  top: Math.min(...boxes.map((b) => b.top)),
  right: Math.max(...boxes.map((b) => b.right)),
  bottom: Math.max(...boxes.map((b) => b.bottom)),
})

const boxStyle = (b: Box) => ({
  left: `${b.left}%`,
  top: `${b.top}%`,
  width: `${b.right - b.left}%`,
  height: `${b.bottom - b.top}%`,
})

/**
 * Select, move and group several items, the same way in every editor. Drag from an empty spot to draw a blue box,
 * Shift+click to add or take away an item, Ctrl+G to group, Ctrl+Shift+G to ungroup. A click on a selected group
 * picks the one item under the mouse. Holding Space leaves the drag to the editor, which moves the view.
 */
export function useMultiSelect(options: MultiSelectOptions) {
  const opts = useRef(options)
  opts.current = options
  const [ids, setIds] = useState<string[]>([])
  const [marquee, setMarquee] = useState<{ box: Box; touched: string[] } | null>(null)
  const [guides, setGuides] = useState<SnapGuides>({ x: null, y: null })
  const spaceDown = useRef(false)

  const items = options.enabled && (ids.length || marquee) ? options.getItems() : []
  const live = items.filter((it) => ids.includes(it.id))
  const picked = live.length > 1 ? live : []
  const pickedRef = useRef<string[]>([])
  pickedRef.current = picked.map((it) => it.id)
  const isGroup = picked.length > 1 && Boolean(picked[0].groupId) && picked.every((it) => it.groupId === picked[0].groupId)

  const choose = (next: string[]) => {
    const unique = [...new Set(next)]
    setIds(unique.length > 1 ? unique : [])
    opts.current.select(unique.length === 1 ? unique[0] : null)
  }

  // One item selected the normal way, or items that are gone (undo, delete, another page), end the multi-selection.
  useEffect(() => {
    if (ids.length && (options.selectedId || !picked.length)) setIds([])
  }, [ids, options.selectedId, picked.length])

  const actions = {
    group: () => opts.current.setGroup(pickedRef.current, newGroupId()),
    ungroup: () => opts.current.setGroup(pickedRef.current, undefined),
    duplicate: () => choose(opts.current.duplicate(pickedRef.current)),
    remove: () => {
      opts.current.remove(pickedRef.current)
      setIds([])
    },
  }
  const keysRef = useRef({ actions, isGroup })
  keysRef.current = { actions, isGroup }

  useEffect(() => {
    const scroll = options.scrollRef.current
    // The click after a drag can land on the stage around the scroll area.
    const stage = scroll?.parentElement
    if (!scroll || !stage) return
    let swallowClick = false
    let ours = false
    let boxPress: string | null = null
    let endDrag: (() => void) | null = null

    const toPct = (e: MouseEvent): [number, number] => {
      const r = opts.current.pageRef.current?.getBoundingClientRect()
      if (!r) return [0, 0]
      return [((e.clientX - r.left) / Math.max(1, r.width)) * 100, ((e.clientY - r.top) / Math.max(1, r.height)) * 100]
    }

    const onDown = (e: PointerEvent) => {
      boxPress = null
      ours = false
      const target = e.target as Element
      if (!opts.current.enabled || e.pointerType !== 'mouse' || e.button !== 0 || spaceDown.current) return
      if (target.closest(NOT_CANVAS)) return
      const sr = scroll.getBoundingClientRect()
      if (e.clientX > sr.left + scroll.clientWidth || e.clientY > sr.top + scroll.clientHeight) return // scrollbar

      const all = opts.current.getItems()
      const [x, y] = toPct(e)
      const hit = [...all].reverse().find((it) => x >= it.left && x <= it.right && y >= it.top && y <= it.bottom)
      const single = opts.current.selectedId
      const current = pickedRef.current.length ? pickedRef.current : all.some((it) => it.id === single) ? [single as string] : []
      const onBox = Boolean(target.closest('.multi-box'))
      const adding = e.shiftKey

      let drag: string[] | null = null
      let keepClick = true
      if (adding && hit) {
        const same = withGroups([hit.id], all)
        choose(current.includes(hit.id) ? current.filter((id) => !same.includes(id)) : [...current, ...same])
        drag = []
        keepClick = false
      } else if (onBox) {
        drag = pickedRef.current
        keepClick = false
        boxPress = hit?.id ?? null
      } else if (!adding && (target.closest('.wet-select-box') || (hit && hit.id === single))) {
        return // the editor moves its own selected item
      } else if (hit) {
        const same = withGroups([hit.id], all)
        if (same.length > 1) {
          choose(same)
          keepClick = false
        } else if (!opts.current.dragSingles) return
        drag = same
      }
      if (drag) e.stopPropagation()
      ours = true

      let moved = false
      let touched: string[] = []
      let move: ((dx: number, dy: number) => void) | null = null
      const start = drag?.length ? unionOf(all.filter((it) => drag!.includes(it.id))) : null
      const peers: SnapBox[] = all
        .filter((it) => !drag?.includes(it.id))
        .map((it) => ({ ...it, cx: (it.left + it.right) / 2, cy: (it.top + it.bottom) / 2 }))

      const onMove = (m: PointerEvent) => {
        if (!moved) {
          if (Math.hypot(m.clientX - e.clientX, m.clientY - e.clientY) < 4) return
          moved = true
          if (start && drag) {
            if (drag.length === 1) choose(drag)
            move = opts.current.startMove(drag)
          } else if (!drag && !adding) choose([])
        }
        const [mx, my] = toPct(m)
        if (start && move) {
          const cx = (start.left + start.right) / 2
          const cy = (start.top + start.bottom) / 2
          // The middle stays on the page, so a group can never be dropped out of reach.
          const to = { cx: Math.max(0, Math.min(100, cx + mx - x)), cy: Math.max(0, Math.min(100, cy + my - y)) }
          const snapped = opts.current.snap
            ? computeMoveSnap({ ...to, widthPct: start.right - start.left, heightPct: start.bottom - start.top, peers, disabled: m.altKey })
            : { ...to, guideX: null, guideY: null }
          setGuides({ x: snapped.guideX, y: snapped.guideY })
          move(snapped.cx - cx, snapped.cy - cy)
        } else if (!drag) {
          const box = { left: Math.min(x, mx), right: Math.max(x, mx), top: Math.min(y, my), bottom: Math.max(y, my) }
          const inside = all.filter((it) => it.left <= box.right && it.right >= box.left && it.top <= box.bottom && it.bottom >= box.top)
          touched = withGroups([...(adding ? current : []), ...inside.map((it) => it.id)], all)
          setMarquee({ box, touched })
        }
      }
      const stop = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onUp)
        endDrag = null
        setMarquee(null)
        setGuides({ x: null, y: null })
      }
      const onUp = () => {
        stop()
        swallowClick = moved || !keepClick
        window.setTimeout(() => (swallowClick = false), 0)
        if (moved) {
          boxPress = null
          if (!drag) choose(touched)
        } else if (onBox && !adding && hit) {
          const same = withGroups([hit.id], all)
          choose(same.length > 1 && same.length !== current.length ? same : [hit.id])
        } else if (!drag && !adding) setIds([])
      }
      endDrag = stop
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onUp)
    }

    // Without this the browser selects page text and scrolls along with the drag. It also skips the blur, so do that here.
    const onMouseDown = (e: MouseEvent) => {
      if (!ours) return
      e.preventDefault()
      ;(document.activeElement as HTMLElement | null)?.blur()
    }

    const onClick = (e: MouseEvent) => {
      if (swallowClick) e.stopPropagation()
      swallowClick = false
    }
    let lastBoxPress: { id: string; at: number } | null = null
    const onUpCapture = () => {
      if (boxPress) lastBoxPress = { id: boxPress, at: performance.now() }
    }
    // The first click of a double-click swaps the group box for the item, so the editor would not see which item was meant.
    const onDouble = (e: MouseEvent) => {
      if (!lastBoxPress || performance.now() - lastBoxPress.at > 600) return
      e.stopPropagation()
      opts.current.edit(lastBoxPress.id)
      lastBoxPress = null
    }

    const onKeyDown = (e: KeyboardEvent) => {
      if (!opts.current.enabled) return
      const el = document.activeElement as HTMLElement | null
      if (isTextEntry(el)) return
      if (document.querySelector('[role="dialog"][aria-modal="true"], dialog[open]')) return
      if (e.code === 'Space' && !el?.matches('button, input') && stage.matches(':hover')) {
        e.preventDefault()
        spaceDown.current = true
        scroll.dataset.space = 'true'
        return
      }
      if (!pickedRef.current.length) return
      const { actions: act, isGroup: grouped } = keysRef.current
      const mod = (e.ctrlKey || e.metaKey) && !e.altKey
      const key = e.key.toLowerCase()
      if (key === 'escape') choose([])
      else if (key === 'delete' || key === 'backspace') act.remove()
      else if (mod && key === 'd') act.duplicate()
      else if (mod && key === 'g') {
        if (e.shiftKey) {
          if (grouped) act.ungroup()
        } else if (!grouped) act.group()
      } else return
      e.preventDefault()
      e.stopImmediatePropagation()
    }
    const releaseSpace = () => {
      spaceDown.current = false
      delete scroll.dataset.space
    }
    const onKeyUp = (e: KeyboardEvent) => {
      if (e.code === 'Space') releaseSpace()
    }

    scroll.addEventListener('pointerdown', onDown, true)
    scroll.addEventListener('mousedown', onMouseDown, true)
    stage.addEventListener('click', onClick, true)
    stage.addEventListener('dblclick', onDouble, true)
    window.addEventListener('pointerup', onUpCapture, true)
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    window.addEventListener('blur', releaseSpace)
    return () => {
      endDrag?.()
      scroll.removeEventListener('pointerdown', onDown, true)
      scroll.removeEventListener('mousedown', onMouseDown, true)
      stage.removeEventListener('click', onClick, true)
      stage.removeEventListener('dblclick', onDouble, true)
      window.removeEventListener('pointerup', onUpCapture, true)
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
      window.removeEventListener('blur', releaseSpace)
    }
  }, [])

  const outlined = marquee ? items.filter((it) => marquee.touched.includes(it.id)) : picked
  /** Render inside the page element, next to the editor's own selection box. */
  const overlay: ReactNode = (
    <>
      {outlined.map((it) => (
        <div key={it.id} className="multi-item" style={boxStyle(it)} aria-hidden="true" />
      ))}
      {!marquee && picked.length > 1 && <div className="multi-box" data-group={isGroup || undefined} style={boxStyle(unionOf(picked))} />}
      {marquee && <div className="multi-marquee" style={boxStyle(marquee.box)} aria-hidden="true" />}
      {guides.x !== null && <div className="multi-guide is-x" style={{ left: `${guides.x}%` }} aria-hidden="true" />}
      {guides.y !== null && <div className="multi-guide is-y" style={{ top: `${guides.y}%` }} aria-hidden="true" />}
    </>
  )

  return { count: picked.length, isGroup, actions, overlay, spaceDown, clear: () => setIds([]) }
}

/** Buttons for the docked bar while several items are selected. */
export function MultiSelectActions({ multi, className }: { multi: ReturnType<typeof useMultiSelect>; className: string }) {
  const { isGroup, actions } = multi
  return (
    <>
      <button
        type="button"
        className={className}
        title={isGroup ? 'Ungroup (Ctrl+Shift+G)' : 'Group (Ctrl+G)'}
        onClick={isGroup ? actions.ungroup : actions.group}
      >
        {isGroup ? <Ungroup size={14} aria-hidden="true" /> : <Group size={14} aria-hidden="true" />}
        <span>{isGroup ? 'Ungroup' : 'Group'}</span>
      </button>
      <span className="selection-sep" aria-hidden="true" />
      <ItemQuick>
        <button type="button" className={className} title="Duplicate (Ctrl+D)" onClick={actions.duplicate}>
          <Copy size={14} aria-hidden="true" />
          <span>Duplicate</span>
        </button>
        <button type="button" className={`${className} is-danger`} aria-label="Delete" title="Delete" onClick={actions.remove}>
          <Trash2 size={14} aria-hidden="true" />
        </button>
      </ItemQuick>
    </>
  )
}
