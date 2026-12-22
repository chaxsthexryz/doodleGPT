// Motion inspired by Motion Brew toast-stack (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/toast-stack
import { useRef, useSyncExternalStore, type PointerEvent } from 'react'
import { AlertCircle, Check } from 'lucide-react'

type Tone = 'success' | 'error'
interface ToastAction {
  label: string
  onClick: () => void
}
interface ToastItem {
  id: number
  message: string
  tone: Tone
  action?: ToastAction
  leaving?: boolean
}

const LIFETIME = 3000
const ACTION_LIFETIME = 8000 // long enough to read it and reach the button
const EXIT_MS = 200
const MAX = 3 // front + two peeking behind
const SWIPE = 80

let items: ToastItem[] = []
let nextId = 1
const listeners = new Set<() => void>()
const emit = () => listeners.forEach((l) => l())

/** Module-level store: call from anywhere, rendered by the one <ToastStack/> in App. */
export function toast(message: string, tone: Tone = 'success', action?: ToastAction) {
  const id = nextId++
  items = [{ id, message, tone, action }, ...items].slice(0, MAX)
  emit()
  window.setTimeout(() => dismissToast(id), action ? ACTION_LIFETIME : LIFETIME)
}

export function dismissToast(id: number) {
  const t = items.find((x) => x.id === id)
  if (!t || t.leaving) return
  items = items.map((x) => (x.id === id ? { ...x, leaving: true } : x))
  emit()
  window.setTimeout(() => {
    items = items.filter((x) => x.id !== id)
    emit()
  }, EXIT_MS)
}

const subscribe = (l: () => void) => {
  listeners.add(l)
  return () => {
    listeners.delete(l)
  }
}
const snapshot = () => items

/** Bottom-right stack, newest in front. Click, Enter, or swipe sideways dismisses. */
export function ToastStack() {
  const list = useSyncExternalStore(subscribe, snapshot)
  let depth = 0 // a leaving toast stops pushing the others back
  return (
    <ol className="ui-toasts" aria-live="polite" aria-label="Notifications">
      {list.map((t) => (
        <li
          key={t.id}
          className="ui-toast"
          data-tone={t.tone}
          data-leaving={t.leaving || undefined}
          style={{ ['--i' as string]: t.leaving ? depth : depth++ }}
        >
          <ToastCard item={t} />
          {t.action && (
            <button
              type="button"
              className="ui-toast-action"
              onClick={() => {
                t.action?.onClick()
                dismissToast(t.id)
              }}
            >
              {t.action.label}
            </button>
          )}
        </li>
      ))}
    </ol>
  )
}

function ToastCard({ item }: { item: ToastItem }) {
  const drag = useRef<{ x: number; dx: number } | null>(null)
  const moved = useRef(false)

  const setDx = (el: HTMLElement, dx: number) => {
    el.style.setProperty('--dx', `${dx}px`)
    el.style.setProperty('--fade', String(Math.max(0, 1 - Math.abs(dx) / 220)))
  }
  const onPointerDown = (e: PointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    drag.current = { x: e.clientX, dx: 0 }
    moved.current = false
  }
  const onPointerMove = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return
    const dx = e.clientX - drag.current.x
    drag.current.dx = dx
    if (Math.abs(dx) > 4) {
      moved.current = true
      e.currentTarget.dataset.dragging = ''
    }
    setDx(e.currentTarget, dx)
  }
  const onPointerEnd = (e: PointerEvent<HTMLButtonElement>) => {
    if (!drag.current) return
    const { dx } = drag.current
    drag.current = null
    delete e.currentTarget.dataset.dragging
    if (Math.abs(dx) > SWIPE) {
      setDx(e.currentTarget, Math.sign(dx) * 360)
      dismissToast(item.id)
    } else {
      setDx(e.currentTarget, 0)
    }
  }

  return (
    <button
      type="button"
      className="ui-toast-card"
      title="Dismiss"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerEnd}
      onPointerCancel={onPointerEnd}
      onClick={() => {
        if (!moved.current) dismissToast(item.id)
      }}
    >
      <span className="ui-toast-icon" aria-hidden="true">
        {item.tone === 'error' ? <AlertCircle size={16} strokeWidth={2.2} /> : <Check size={16} strokeWidth={2.6} />}
      </span>
      <span>{item.message}</span>
    </button>
  )
}
