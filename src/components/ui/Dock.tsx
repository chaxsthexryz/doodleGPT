// Motion inspired by Motion Brew tab-bar (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/tab-bar
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import { createPortal } from 'react-dom'
import { Check, MoreHorizontal, Redo2, Undo2, X, type LucideIcon } from 'lucide-react'
import { ChipTrack } from './Chip'
import { Popover } from './Popover'

const PHONE = '(max-width: 767px)'
const watchPhone = (cb: () => void) => {
  const mq = window.matchMedia(PHONE)
  mq.addEventListener('change', cb)
  return () => mq.removeEventListener('change', cb)
}
/** True under 768px, where every editor uses the Dock. */
export const usePhone = () => useSyncExternalStore(watchPhone, () => window.matchMedia(PHONE).matches)

interface Entry {
  key: string
  label: string
  close: () => void
}
interface SheetHost {
  body: HTMLElement | null
  /** Key of the panel in the sheet; it stays while the sheet slides away. */
  live: string | null
  show: (entry: Entry) => void
  hide: (key: string) => void
}
const SheetContext = createContext<SheetHost | null>(null)

/** Puts a panel in the Dock's sheet on phones. `body` is null on wider screens: show the panel the usual way. */
export function useSheetPanel(open: boolean, label: string, close: () => void) {
  const host = useContext(SheetContext)
  const key = useId()
  const closeRef = useRef(close)
  closeRef.current = close
  const body = host?.body ?? null
  const show = host?.show
  const hide = host?.hide
  useLayoutEffect(() => {
    if (!open || !body || !show || !hide) return
    show({ key, label, close: () => closeRef.current() })
    return () => hide(key)
  }, [open, body, label, key, show, hide])
  return { body, shown: host?.live === key }
}

/** Part of an editor that lives in the page on wide screens and in the sheet on phones. Always mounted. */
export function SheetPanel(props: { open: boolean; label: string; onClose: () => void; className?: string; children: ReactNode }) {
  const { body, shown } = useSheetPanel(props.open, props.label, props.onClose)
  const phone = usePhone()
  const inDock = useContext(SheetContext) !== null
  // The sheet exists one render later. Until then a phone shows nothing, or the panel would push the paper away
  // at the moment the editors measure it.
  if (!body) return phone && inDock ? null : <>{props.children}</>
  return createPortal(
    <div className={props.className ? `dock-panel ${props.className}` : 'dock-panel'} hidden={!shown}>
      {props.children}
    </div>,
    body
  )
}

interface ToolsHost {
  slot: HTMLElement | null
  pill: HTMLElement | null
  enter: (done: { current: () => void }) => () => void
  /** The dock buttons that also change the selected item (Style, Ink). */
  shared: ReactNode
}
const ToolsContext = createContext<ToolsHost | null>(null)

/** Tools for the selected item (or for drawing). On phones they take over the dock until the check mark is tapped. */
export function ItemTools({ onDone, children }: { onDone: () => void; children: ReactNode }) {
  const phone = usePhone()
  const host = useContext(ToolsContext)
  const done = useRef(onDone)
  done.current = onDone
  const enter = host?.enter
  useLayoutEffect(() => (phone ? enter?.(done) : undefined), [phone, enter])
  if (!phone || !host) return <>{children}</>
  return host.slot && createPortal(children, host.slot)
}

/** Duplicate and Delete: in the item bar on wide screens, in a small pill beside the item on phones. */
export function ItemQuick({ children }: { children: ReactNode }) {
  const phone = usePhone()
  const host = useContext(ToolsContext)
  if (!phone || !host) return <>{children}</>
  return host.pill && createPortal(children, host.pill)
}

/** Phones only: Style and Ink among the tools of an item they apply to. */
export const ItemStyle = () => <>{useContext(ToolsContext)?.shared}</>

/** Phones only: the icon above a tool's name. */
export function BarIcon({ icon: Icon }: { icon: LucideIcon }) {
  return usePhone() ? <Icon size={22} strokeWidth={1.8} aria-hidden="true" /> : null
}

export interface DockItem<T extends string> {
  label: string
  icon: LucideIcon
  /** Panels this button opens. Two or more show as tabs at the top of the sheet. */
  panels?: ReadonlyArray<{ value: T; label: string }>
  /** For a button that does something else than open a panel. */
  onPress?: () => void
  /** Set for an on/off button. */
  pressed?: boolean
  /** Also shown among the tools of a selected text or drawing. */
  shared?: boolean
  /** Small color dot on the icon, e.g. the current ink. */
  dot?: string
}

export interface DockProps<T extends string> {
  open: T | null
  onOpen: (id: T | null) => void
  items: ReadonlyArray<DockItem<T>>
  children: ReactNode
}

const TOP_ROW = 56
const PAPER = '.tool-stage-scroll, .sheet-scroll, .sig-gallery'
/** What the paper keeps in view while a sheet is open: the selected item, else the middle of the sheet. */
const FOCUS = ['.wet-select-box:not(.is-bg)', '.multi-box', '.block-handle', '.wet-canvas-frame, .cursive-stage-card, .doodle-main-card, .sig-card']

/** Keeps the pill just above the selected item. It fades while the item or the paper moves. */
function useItemPill(pill: HTMLElement | null) {
  useEffect(() => {
    const area = pill?.offsetParent
    if (!pill || !area) return
    let raf = 0
    let last = ''
    let since = 0
    let down = false
    const onDown = (e: PointerEvent) => (down = !pill.contains(e.target as Node))
    const onUp = () => (down = false)
    const tick = (now: number) => {
      raf = requestAnimationFrame(tick)
      const item = area.querySelector(PAPER)?.querySelector('.wet-select-box, .multi-box, .block-hit.is-selected')
      const b = item?.getBoundingClientRect()
      const key = b && pill.childElementCount ? [b.x, b.y, b.width, b.height, pill.offsetWidth].map(Math.round).join() : ''
      if (key !== last || down) {
        last = key
        since = now
        pill.dataset.show = 'false'
      }
      if (!key || !b || pill.dataset.show === 'true' || now - since < 140) return
      const a = area.getBoundingClientRect()
      const half = pill.offsetWidth / 2 + 8
      const x = Math.max(half, Math.min(a.width - half, b.x + b.width / 2 - a.x))
      const above = b.y - a.y - pill.offsetHeight - 14
      // No room above: under the turn handle, or over the item when it fills the screen.
      const under = b.bottom - a.y + 52
      const y = above >= TOP_ROW + 8 ? above : under < a.height - 200 ? under : TOP_ROW + 12
      pill.style.left = `${Math.round(x)}px`
      pill.style.top = `${Math.round(y)}px`
      pill.dataset.show = 'true'
    }
    raf = requestAnimationFrame(tick)
    window.addEventListener('pointerdown', onDown, true)
    window.addEventListener('pointerup', onUp, true)
    window.addEventListener('pointercancel', onUp, true)
    return () => {
      cancelAnimationFrame(raf)
      pill.dataset.show = 'false'
      window.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('pointerup', onUp, true)
      window.removeEventListener('pointercancel', onUp, true)
    }
  }, [pill])
}

/** Wraps an editor's content. On phones it adds the bottom dock and the sheet every panel opens in. */
export function Dock<T extends string>({ open, onOpen, items, children }: DockProps<T>) {
  const phone = usePhone()
  const [body, setBody] = useState<HTMLElement | null>(null)
  const [cur, setCur] = useState<Entry | null>(null)
  const [last, setLast] = useState<Entry | null>(null)
  if (cur && cur !== last) setLast(cur)
  const curRef = useRef<Entry | null>(null)
  const sheetRef = useRef<HTMLElement>(null)
  const headRef = useRef<HTMLElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const dockRef = useRef<HTMLElement>(null)

  const show = useCallback((entry: Entry) => {
    const prev = curRef.current
    curRef.current = entry
    setCur(entry)
    if (prev && prev.key !== entry.key) prev.close()
  }, [])
  const hide = useCallback((key: string) => {
    if (curRef.current?.key !== key) return
    curRef.current = null
    setCur(null)
  }, [])

  const [slot, setSlot] = useState<HTMLElement | null>(null)
  const [pill, setPill] = useState<HTMLElement | null>(null)
  const doneRef = useRef<{ current: () => void } | null>(null)
  const [hasTools, setHasTools] = useState(false)
  const enter = useCallback((done: { current: () => void }) => {
    doneRef.current = done
    setHasTools(true)
    return () => {
      if (doneRef.current !== done) return
      doneRef.current = null
      setHasTools(false)
    }
  }, [])
  useLayoutEffect(() => {
    if (hasTools && slot) slot.scrollLeft = 0
  }, [hasTools, slot])

  const isOpen = Boolean(cur)
  useItemPill(hasTools && !isOpen ? pill : null)
  // Keep the old content in the sheet until it has slid away.
  useEffect(() => {
    if (isOpen || !last) return
    const t = window.setTimeout(() => setLast(null), 280)
    return () => window.clearTimeout(t)
  }, [isOpen, last])

  const place = useCallback(() => {
    const sheet = sheetRef.current
    const card = sheet?.closest('.ed-card')
    const scroll = scrollRef.current
    // No height: this Dock belongs to a mode that is hidden right now (Signature has two).
    if (!sheet?.offsetHeight || !card || !scroll || !headRef.current || !dockRef.current) return
    const paper = sheet.parentElement!.querySelector<HTMLElement>(PAPER)
    const root = document.documentElement
    if (!curRef.current) {
      sheet.style.transform = ''
      root.style.removeProperty('--sheet-h')
      if (paper) {
        paper.style.translate = ''
        if (paper.matches('.sheet-scroll')) paper.style.paddingBottom = ''
      }
      return
    }
    const room = sheet.offsetHeight
    const vv = window.visualViewport
    // The on-screen keyboard covers the page instead of shrinking it, so the sheet has to climb above it.
    const typing = vv && Math.abs(vv.scale - 1) < 0.05 && window.innerHeight - vv.height > 120
    const keyboard = typing
      ? Math.max(0, card.getBoundingClientRect().bottom - (vv.offsetTop + vv.height) - dockRef.current.offsetHeight)
      : 0
    const head = headRef.current.offsetHeight
    const cap = keyboard ? Math.max(150, room - keyboard - 110) : Math.round(room * 0.54)
    const height = Math.min(cap, head + (scroll.firstElementChild as HTMLElement).offsetHeight)
    scroll.style.height = `${height - head}px`
    sheet.style.transform = `translateY(${room - height - keyboard}px)`

    root.style.setProperty('--sheet-h', `${height + keyboard}px`) // toasts sit above it

    if (!paper) return
    if (paper.matches('.sheet-scroll')) paper.style.paddingBottom = `${height + keyboard + 24}px`
    const focus = FOCUS.map((s) => paper.querySelector(s)).find(Boolean)
    if (!focus) return
    const now = new DOMMatrixReadOnly(getComputedStyle(paper).transform).m42 + (parseFloat(getComputedStyle(paper).translate.split(' ')[1]) || 0)
    const box = focus.getBoundingClientRect()
    const top = card.getBoundingClientRect().top + TOP_ROW
    const middle = top + (room - height - keyboard) / 2
    const shift = Math.round(middle - (box.top - now + box.height / 2))
    paper.style.translate = shift < 0 ? `0 ${Math.max(-(height + keyboard), shift)}px` : ''
  }, [])

  useLayoutEffect(() => {
    if (phone) place()
    // hasTools: an item added while its sheet is open is brought into view.
  }, [phone, isOpen, last, hasTools, place])

  useEffect(() => {
    if (!body) return
    const ro = new ResizeObserver(place)
    ro.observe(body)
    if (body.closest('.ed-card')) ro.observe(body.closest('.ed-card')!)
    const vv = window.visualViewport
    vv?.addEventListener('resize', place)
    vv?.addEventListener('scroll', place)
    return () => {
      ro.disconnect()
      vv?.removeEventListener('resize', place)
      vv?.removeEventListener('scroll', place)
    }
  }, [body, place])

  // A tap on the paper puts the sheet away; a drag on it does not (useStage stops the click after a drag).
  useEffect(() => {
    const card = body?.closest('.ed-card')
    if (!card || !isOpen) return
    const onClick = (e: Event) => {
      if ((e.target as Element).closest(PAPER)) curRef.current?.close()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') curRef.current?.close()
    }
    card.addEventListener('click', onClick)
    window.addEventListener('keydown', onKey)
    return () => {
      card.removeEventListener('click', onClick)
      window.removeEventListener('keydown', onKey)
    }
  }, [body, isOpen])

  // Pull the sheet down by its top edge to put it away.
  const pull = useRef<{ id: number; y: number; at: number; base: number; dy: number; v: number; moved: boolean } | null>(null)
  const onPullStart = (e: ReactPointerEvent<HTMLElement>) => {
    const y = new DOMMatrixReadOnly(getComputedStyle(sheetRef.current!).transform).m42
    pull.current = { id: e.pointerId, y: e.clientY, at: e.timeStamp, base: y, dy: 0, v: 0, moved: false }
  }
  const onPullMove = (e: ReactPointerEvent<HTMLElement>) => {
    const p = pull.current
    const sheet = sheetRef.current
    if (!p || !sheet || p.id !== e.pointerId) return
    const dy = e.clientY - p.y
    if (!p.moved) {
      if (Math.abs(dy) < 6) return
      p.moved = true
      e.currentTarget.setPointerCapture(e.pointerId)
      sheet.dataset.dragging = ''
    }
    p.v = (dy - p.dy) / Math.max(1, e.timeStamp - p.at)
    p.dy = dy
    p.at = e.timeStamp
    // Past its open height the sheet pulls back like a rubber band.
    sheet.style.transform = `translateY(${p.base + (dy > 0 ? dy : dy / 6)}px)`
  }
  const onPullEnd = (e: ReactPointerEvent<HTMLElement>) => {
    const p = pull.current
    pull.current = null
    if (!p?.moved || !sheetRef.current) return
    delete sheetRef.current.dataset.dragging
    if (e.type === 'pointerup' && (p.dy > 80 || (p.dy > 12 && p.v > 0.5))) curRef.current?.close()
    else place()
  }

  const press = (item: DockItem<T>, on: boolean, button: HTMLElement) => {
    if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      const easing = getComputedStyle(button).getPropertyValue('--spring-pop') || 'ease-out'
      button.querySelector('svg')?.animate([{ transform: 'scale(0.7) rotate(-14deg)' }, { transform: 'none' }], { duration: 800, easing })
    }
    if (item.onPress) {
      curRef.current?.close()
      item.onPress()
      return
    }
    // The editor may have been left scrolled down to the text below it.
    sheetRef.current?.closest('.ed-card')?.scrollIntoView({ block: 'start', behavior: 'smooth' })
    if (on) curRef.current?.close()
    else onOpen(item.panels![0].value)
  }

  const at = items.findIndex((it) => it.panels?.some((p) => p.value === open))
  const discRef = useRef(0)
  if (at >= 0) discRef.current = at
  const tabs = at >= 0 && items[at].panels!.length > 1 ? items[at].panels! : null
  // While the sheet slides away it keeps the tabs it had.
  const lastTabs = useRef<{ tabs: ReadonlyArray<{ value: T; label: string }>; value: T } | null>(null)
  if (cur) lastTabs.current = tabs && open ? { tabs, value: open } : null

  const button = (item: DockItem<T>, i: number) => (
    <button
      key={item.label}
      type="button"
      className="dock-btn"
      aria-expanded={item.panels ? i === at : undefined}
      aria-pressed={item.pressed}
      onClick={(e) => press(item, i === at, e.currentTarget)}
    >
      <span className="dock-ico">
        <item.icon size={22} strokeWidth={i === at ? 2.1 : 1.8} aria-hidden="true" />
        {item.dot && <span className="dock-dot" style={{ background: item.dot }} />}
      </span>
      {item.label}
    </button>
  )
  const tools: ToolsHost = { slot, pill, enter, shared: phone ? items.map((item, i) => item.shared && button(item, i)) : null }

  const live = last?.key ?? null
  const host = useMemo<SheetHost>(() => ({ body, live, show, hide }), [body, live, show, hide])

  return (
    <SheetContext.Provider value={host}>
      <ToolsContext.Provider value={tools}>{children}</ToolsContext.Provider>
      {phone && (
        <>
          <div ref={setPill} className="item-pill" data-show="false" role="toolbar" aria-label="Quick actions" />
          <section ref={sheetRef} className="dock-sheet" data-open={isOpen} role="dialog" aria-label={last?.label ?? 'Tools'} aria-hidden={!isOpen}>
            <header
              ref={headRef}
              className="dock-head"
              onPointerDown={onPullStart}
              onPointerMove={onPullMove}
              onPointerUp={onPullEnd}
              onPointerCancel={onPullEnd}
            >
              <span className="dock-grip" aria-hidden="true" />
              {lastTabs.current ? (
                <ChipTrack label="Options" className="dock-tabs" value={lastTabs.current.value} options={lastTabs.current.tabs} onChange={(v) => onOpen(v)} />
              ) : (
                <h2 className="dock-title">{last?.label}</h2>
              )}
              <button type="button" className="dock-close" aria-label="Close" onClick={() => curRef.current?.close()}>
                <X size={20} aria-hidden="true" />
              </button>
            </header>
            <div ref={scrollRef} className="dock-scroll">
              <div ref={setBody} className="dock-content" />
            </div>
          </section>
          <nav ref={dockRef} className="dock" data-tools={hasTools} aria-label="Editor tools">
            <div className="dock-row" aria-hidden={hasTools}>
              <span
                className="dock-disc"
                data-on={at >= 0}
                aria-hidden="true"
                style={{ width: `${100 / items.length}%`, transform: `translateX(${discRef.current * 100}%)` }}
              />
              {items.map(button)}
            </div>
            <div className="dock-tools" aria-hidden={!hasTools}>
              <div ref={setSlot} className="dock-tools-row" />
              <button
                type="button"
                className="dock-check"
                aria-label="Done"
                onClick={() => {
                  curRef.current?.close()
                  doneRef.current?.current()
                }}
              >
                <Check size={24} aria-hidden="true" />
              </button>
            </div>
          </nav>
        </>
      )}
    </SheetContext.Provider>
  )
}

/** Undo and redo for the phone's top row; wide screens have them in the side panel. */
export function TopUndo(props: { canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void }) {
  if (!usePhone()) return null
  return (
    <>
      <button type="button" className="dock-top-btn" aria-label="Undo" disabled={!props.canUndo} onClick={props.onUndo}>
        <Undo2 size={20} aria-hidden="true" />
      </button>
      <button type="button" className="dock-top-btn" aria-label="Redo" disabled={!props.canRedo} onClick={props.onRedo}>
        <Redo2 size={20} aria-hidden="true" />
      </button>
    </>
  )
}

/** Top bar actions: side by side on wide screens, in a "More" sheet on phones. */
export function TopMore({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false)
  if (!usePhone()) return <>{children}</>
  return (
    <Popover label="More" open={open} onOpenChange={setOpen} className="dock-more" triggerClassName="dock-top-btn" triggerProps={{ 'aria-label': 'More' }} trigger={<MoreHorizontal size={20} aria-hidden="true" />}>
      {/* An action puts the sheet away; switches (speed, dry now) keep it open. */}
      <div onClick={(e) => (e.target as Element).closest('button:not([aria-pressed], .ed-top-speed), a') && setOpen(false)}>{children}</div>
    </Popover>
  )
}
