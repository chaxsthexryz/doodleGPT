import { useEffect, useRef, type RefObject } from 'react'
import { flushSync } from 'react-dom'
import { Copy, Plus, Trash2 } from 'lucide-react'
import { usePhone } from './Dock'

const GAP = 20
/** Pressing one of these drags the item, so it never turns the page. */
const ITEM = '.wet-select-box:not(.is-bg), .block-handle, .block-hit.is-selected'

interface PageSwipeOptions {
  /** The scroll area around the paper. */
  scrollRef: RefObject<HTMLElement>
  /** The paper itself: this is what slides. */
  frameRef: RefObject<HTMLElement>
  index: number
  count: number
  zoom: number
  /** While drawing, a finger is a pen. */
  drawing: boolean
  onGo: (index: number) => void
  /** Picture of another page, shown next to this one while they slide. */
  preview: (index: number) => HTMLElement | null
}

/**
 * Phones: the pages sit side by side. Swipe an empty spot to turn the page, pinch to zoom.
 * Returns `go`, which slides to a page from a button.
 */
export function usePageSwipe(options: PageSwipeOptions) {
  const phone = usePhone()
  const opts = useRef(options)
  opts.current = options
  const goRef = useRef<(to: number) => void>(options.onGo)

  useEffect(() => {
    const stage = options.scrollRef.current?.parentElement
    if (stage) stage.toggleAttribute('data-zoomed', phone && Math.abs(options.zoom - 1) > 0.01)
  }, [phone, options.zoom, options.scrollRef])

  useEffect(() => {
    const scroll = options.scrollRef.current
    if (!phone || !scroll) {
      goRef.current = (to) => opts.current.onGo(to)
      return
    }
    const still = window.matchMedia('(prefers-reduced-motion: reduce)')
    let ghosts: HTMLElement[] = []
    let busy = false
    let press: { x: number; y: number; dx: number; at: number; v: number; own: boolean; off: boolean } | null = null
    let pinch: { dist: number; x: number; y: number } | null = null

    const pitch = () => (options.frameRef.current?.offsetWidth ?? scroll.clientWidth) + GAP
    const clear = () => {
      ghosts.forEach((g) => g.remove())
      ghosts = []
      scroll.style.overflow = ''
    }
    /** Put the page on that side next to the paper, once per swipe. */
    const peek = (side: 1 | -1) => {
      const frame = options.frameRef.current
      const to = opts.current.index + side
      if (!frame || to < 0 || to >= opts.current.count || ghosts.some((g) => g.dataset.side === String(side))) return
      const picture = opts.current.preview(to)
      if (!picture) return
      const ghost = document.createElement('div')
      ghost.className = 'page-ghost'
      ghost.dataset.side = String(side)
      ghost.setAttribute('aria-hidden', 'true')
      ghost.style.left = `${side * pitch()}px`
      ghost.append(picture)
      frame.append(ghost)
      ghosts.push(ghost)
    }
    const settle = async (from: number, to: number) => {
      const frame = options.frameRef.current
      if (!frame) return
      if (still.matches) return void (frame.style.transform = '')
      const easing = getComputedStyle(frame).getPropertyValue('--spring-sheet') || 'ease-out'
      const run = frame.animate([{ transform: `translateX(${from}px)` }, { transform: `translateX(${to}px)` }], { duration: 380, easing, fill: 'forwards' })
      frame.style.transform = ''
      await run.finished.catch(() => {})
      return run
    }
    const finish = async (from: number, target: number) => {
      const { index } = opts.current
      busy = true
      if (target === index) {
        ;(await settle(from, 0))?.cancel()
        clear()
        busy = false
        return
      }
      const side = target > index ? 1 : -1
      const run = await settle(from, -side * pitch())
      opts.current.onGo(target)
      run?.cancel()
      // The picture covers the paper until the real page has been drawn under it.
      const cover = ghosts.find((g) => g.dataset.side === String(side))
      ghosts = ghosts.filter((g) => g !== cover)
      clear()
      busy = false
      if (!cover) return
      cover.style.left = '0'
      cover.animate([{ opacity: 1 }, { opacity: 1, offset: 0.5 }, { opacity: 0 }], { duration: 320 }).finished.then(
        () => cover.remove(),
        () => cover.remove()
      )
    }

    goRef.current = (to) => {
      const { index, count } = opts.current
      if (busy || to === index || to < 0 || to >= count) return
      // Slides show the neighbor; a jump further away just changes the page.
      if (Math.abs(to - index) > 1) return opts.current.onGo(to)
      peek(to > index ? 1 : -1)
      scroll.style.overflow = 'hidden'
      void finish(0, to)
    }

    const onItem = (x: number, y: number) =>
      [...scroll.querySelectorAll(ITEM)].some((el) => {
        const b = el.getBoundingClientRect()
        return x > b.left - 16 && x < b.right + 16 && y > b.top - 16 && y < b.bottom + 16
      })
    // With more than one page an item has to be tapped before it can be dragged, so a swipe over it turns the page.
    let held: PointerEvent | null = null
    const onDown = (e: PointerEvent) => {
      if (e.pointerType !== 'touch' || opts.current.drawing || opts.current.count < 2) return
      held = null
      if ((e.target as Element).closest(`button, ${ITEM}`) || onItem(e.clientX, e.clientY)) return
      e.stopPropagation()
      held = e
    }
    // A click means the finger did not swipe: the item under it gets the press it missed, which selects it.
    const onClick = () => {
      const e = held
      held = null
      if (!e) return
      const target = e.target as Element
      const init = { bubbles: true, cancelable: true, clientX: e.clientX, clientY: e.clientY, pointerId: e.pointerId, pointerType: 'touch', isPrimary: true }
      scroll.removeEventListener('pointerdown', onDown, true)
      target.dispatchEvent(new PointerEvent('pointerdown', init))
      target.dispatchEvent(new PointerEvent('pointerup', init))
      scroll.addEventListener('pointerdown', onDown, true)
    }

    const spread = (t: TouchList) => ({
      dist: Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY),
      x: (t[0].clientX + t[1].clientX) / 2,
      y: (t[0].clientY + t[1].clientY) / 2,
    })
    const onStart = (e: TouchEvent) => {
      if (opts.current.drawing || busy) return
      if (e.touches.length === 2) {
        if (press?.own) void finish(press.dx, opts.current.index)
        press = null
        pinch = spread(e.touches)
        return
      }
      if (e.touches.length !== 1) return
      const t = e.touches[0]
      press = { x: t.clientX, y: t.clientY, dx: 0, at: e.timeStamp, v: 0, own: false, off: scroll.scrollWidth > scroll.clientWidth + 1 }
    }
    const onMove = (e: TouchEvent) => {
      if (pinch && e.touches.length === 2) {
        e.preventDefault()
        const now = spread(e.touches)
        scroll.scrollLeft += pinch.x - now.x
        scroll.scrollTop += pinch.y - now.y
        // Every editor zooms toward the pointer on Ctrl+wheel: a pinch is the same request.
        const deltaY = -Math.log(now.dist / pinch.dist) / 0.0025
        const before = options.frameRef.current?.getBoundingClientRect()
        flushSync(() => {
          scroll.dispatchEvent(new WheelEvent('wheel', { deltaY, clientX: now.x, clientY: now.y, ctrlKey: true, bubbles: true, cancelable: true }))
        })
        // Keep the spot between the fingers where it is.
        const after = options.frameRef.current?.getBoundingClientRect()
        if (before && after) {
          scroll.scrollLeft += after.left + ((now.x - before.left) / before.width) * after.width - now.x
          scroll.scrollTop += after.top + ((now.y - before.top) / before.height) * after.height - now.y
        }
        pinch = now
        return
      }
      if (!press || press.off || e.touches.length !== 1) return
      const t = e.touches[0]
      const dx = t.clientX - press.x
      const dy = t.clientY - press.y
      if (!press.own) {
        if (Math.hypot(dx, dy) < 8) return
        if (Math.abs(dx) < Math.abs(dy) * 1.2 || onItem(press.x, press.y)) {
          press.off = true
          return
        }
        press.own = true
        press.x += Math.sign(dx) * 8
        scroll.style.overflow = 'hidden'
      }
      e.preventDefault()
      const moved = t.clientX - press.x
      const { index, count } = opts.current
      const atEnd = moved > 0 ? index === 0 : index === count - 1
      const next = atEnd ? moved / 4 : moved
      press.v = (next - press.dx) / Math.max(1, e.timeStamp - press.at)
      press.at = e.timeStamp
      press.dx = next
      peek(next > 0 ? -1 : 1)
      if (options.frameRef.current) options.frameRef.current.style.transform = `translateX(${next}px)`
    }
    const onEnd = (e: TouchEvent) => {
      if (e.touches.length < 2) pinch = null
      const p = press
      press = null
      if (!p?.own) return
      const { index, count } = opts.current
      const far = Math.abs(p.dx) > pitch() * 0.28
      const flick = Math.abs(p.v) > 0.35 && Math.sign(p.v) === Math.sign(p.dx) && Math.abs(p.dx) > 16
      const to = index - Math.sign(p.dx)
      void finish(p.dx, e.type === 'touchend' && (far || flick) && to >= 0 && to < count ? to : index)
    }
    scroll.addEventListener('pointerdown', onDown, true)
    scroll.addEventListener('click', onClick, true)
    scroll.addEventListener('touchstart', onStart, { passive: true })
    scroll.addEventListener('touchmove', onMove, { passive: false })
    scroll.addEventListener('touchend', onEnd)
    scroll.addEventListener('touchcancel', onEnd)
    return () => {
      scroll.removeEventListener('pointerdown', onDown, true)
      scroll.removeEventListener('click', onClick, true)
      scroll.removeEventListener('touchstart', onStart)
      scroll.removeEventListener('touchmove', onMove)
      scroll.removeEventListener('touchend', onEnd)
      scroll.removeEventListener('touchcancel', onEnd)
      clear()
    }
  }, [phone, options.scrollRef, options.frameRef])

  return useRef((to: number) => goRef.current(to)).current
}

/** A page's thumbnail on its paper, for `preview`. */
export function pagePreview(thumbUrl: string | null | undefined, paper: string) {
  const sheet = document.createElement('div')
  sheet.style.background = paper
  if (thumbUrl) {
    const img = new Image()
    img.src = thumbUrl
    img.alt = ''
    sheet.append(img)
  }
  return sheet
}

const DOTS = 5
/** Phones: a dot per page, the long one is this page. Tap them for all pages, + for a new one. */
export function PagePill(props: { index: number; count: number; onOpen: () => void; onAdd?: () => void; noun?: string }) {
  const { index, count, noun = 'Page' } = props
  if (!usePhone()) return null
  const shown = Math.min(DOTS, count)
  const from = Math.max(0, Math.min(count - shown, index - 2))
  return (
    <div className="page-pill" role="group" aria-label={`${noun}s`}>
      <button type="button" className="page-pill-count" aria-label={`${noun} ${index + 1} of ${count}. Show all`} onClick={props.onOpen}>
        {Array.from({ length: shown }, (_, k) => from + k).map((k) => (
          <span key={k} data-on={k === index} data-more={(k === from && from > 0) || (k === from + shown - 1 && k < count - 1)} />
        ))}
      </button>
      {props.onAdd && (
        <button type="button" className="page-pill-add" aria-label="Add new page" onClick={props.onAdd}>
          <Plus size={20} aria-hidden="true" />
        </button>
      )}
    </div>
  )
}

/** Phones: what right-click does on a page thumbnail. */
export function PageActions(props: { count: number; onDuplicate: () => void; onDelete: () => void }) {
  if (!usePhone()) return null
  return (
    <div className="page-actions">
      <button type="button" className="ed-elem-action" onClick={props.onDuplicate}>
        <Copy size={16} aria-hidden="true" />
        Duplicate page
      </button>
      <button type="button" className="ed-elem-action is-danger" disabled={props.count < 2} onClick={props.onDelete}>
        <Trash2 size={16} aria-hidden="true" />
        Delete page
      </button>
    </div>
  )
}
