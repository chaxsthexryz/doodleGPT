import { useCallback, useEffect, useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { createPortal } from 'react-dom'
import { ArrowLeft, Check, Copy, Frown, Mail, Meh, Send, Smile, X } from 'lucide-react'
import { motion } from 'motion/react'
import {
  MorphingPopover,
  MorphingPopoverContent,
  MorphingPopoverTrigger,
  useMorphingPopover,
} from './ui/MorphingPopover'
import '../styles/mascot.css'

// card: hugs the editor's right side. top: peeks over the editor's or hero's edge. none: only a face in the Feedback button.
type AnchorMode = 'card' | 'top' | 'none'
type Mood = 'Love it' | "It's okay" | 'Needs work' | ''

interface LayoutState {
  mode: AnchorMode
  left: number
  top: number
  rightGutter: number
}

const SENT_FLAG_KEY = 'tackii.bird.sent'
const DISMISSED_AT_KEY = 'tackii.bird.dismissedAt'
const SESSION_SHOWN_KEY = 'tackii.bird.shown'
const DISMISS_COOLDOWN_MS = 3 * 24 * 60 * 60 * 1000
const EXPORT_COMPLETE_EVENT = 'tackii:export-complete'
const FEEDBACK_EMAIL = 'contact@tackii.com'
const LINE1_FULL = "How's the experience?"
const LINE2_FULL = 'Have any feedback?'
const TYPE_INTERVAL_MS = 34

type BirdTriggerSource = 'active_timer' | 'download' | 'bird_click' | 'header_click'

function trackBirdEvent(event: string, props: Record<string, string | number | boolean>) {
  try {
    const ph = (window as unknown as { posthog?: { capture?: (e: string, p?: Record<string, unknown>) => void } }).posthog
    ph?.capture?.(event, props)
  } catch {
    // PostHog is optional on pages where analytics isn't initialized yet
  }
}

const MOODS: Array<{ value: Exclude<Mood, ''>; icon: typeof Smile }> = [
  { value: 'Love it', icon: Smile },
  { value: "It's okay", icon: Meh },
  { value: 'Needs work', icon: Frown },
]

function clamp(n: number, min: number, max: number) {
  return Math.max(min, Math.min(max, n))
}

function readStorage(storage: Storage | undefined, key: string): string | null {
  try {
    return storage?.getItem(key) ?? null
  } catch {
    return null
  }
}

function writeStorage(storage: Storage | undefined, key: string, value: string) {
  try {
    storage?.setItem(key, value)
  } catch {
    // Ignore storage failures in private browsing
  }
}

function isEditorPage(): boolean {
  return typeof document !== 'undefined' && Boolean(document.querySelector('.ed-card'))
}

function isWithinCooldown(): boolean {
  const raw = readStorage(window.localStorage, DISMISSED_AT_KEY)
  if (!raw) return false
  const ts = Number(raw)
  return Number.isFinite(ts) && Date.now() - ts < DISMISS_COOLDOWN_MS
}

const HIDDEN_LAYOUT: LayoutState = { mode: 'none', left: 0, top: 0, rightGutter: 0 }
const PERCH_HALF_W = 66
const PERCH_H = 70

/** Finds a spot along a horizontal edge where the bird overlaps no text, link, button or picture; null when there is none. */
function findPerch(edgeY: number, left: number, right: number): LayoutState | null {
  const blocked: DOMRect[] = []
  document
    .querySelectorAll('h1, h2, p, a, button, img, canvas, .mac-win')
    .forEach((el) => {
      if (el.closest('.bird-anchor, .ed-card, dialog')) return
      let rects: Iterable<DOMRect> = [el.getBoundingClientRect()]
      if (el.matches('h1, h2, p')) {
        const range = document.createRange()
        range.selectNodeContents(el)
        rects = Array.from(range.getClientRects())
      }
      for (const r of rects) if (r.width && r.bottom > edgeY - PERCH_H && r.top < edgeY) blocked.push(r)
    })
  for (let x = right; x >= left; x -= 24) {
    if (!blocked.some((r) => r.right > x - PERCH_HALF_W && r.left < x + PERCH_HALF_W)) {
      return { mode: 'top', left: Math.round(x + window.scrollX), top: Math.round(edgeY + window.scrollY), rightGutter: 0 }
    }
  }
  return null
}

function measureLayout(): LayoutState {
  const vw = document.documentElement.clientWidth
  if (vw < 768) return HIDDEN_LAYOUT
  const card = document.querySelector<HTMLElement>('.ed-card')
  if (card) {
    const rect = card.getBoundingClientRect()
    const rightGutter = vw - rect.right
    if (rect.width <= 240 || rect.height <= 200) return HIDDEN_LAYOUT
    if (rightGutter >= 115) {
      return {
        mode: 'card',
        left: Math.round(rect.right + window.scrollX),
        top: Math.round(rect.top + window.scrollY + clamp(rect.height * 0.5, 385, 455)),
        rightGutter,
      }
    }
    return findPerch(rect.top, rect.left + 280, rect.right - (rect.width > 1200 ? 202 : 92)) ?? HIDDEN_LAYOUT
  }
  const hero = document.querySelector<HTMLElement>('.pg-hero')
  if (!hero) return HIDDEN_LAYOUT
  const inner = (hero.firstElementChild ?? hero).getBoundingClientRect()
  return findPerch(hero.getBoundingClientRect().bottom, inner.left + 280, inner.right - 120) ?? HIDDEN_LAYOUT
}

/**
 * 1:1 full-height geometric blue bird SVG matching the tackii mascot reference
 * (vertically half-sliced by the wall border without cutting the bottom belly),
 * with animated glasses + lens glint and responsive pointer-tracking eyes.
 */
function BirdBodySvg({ pupilOffset }: { pupilOffset: { x: number; y: number } }) {
  const uid = useId().replace(/:/g, '')
  const leftEyeClip = `${uid}-el`
  const rightEyeClip = `${uid}-er`
  const leftLensClip = `${uid}-ll`
  const rightLensClip = `${uid}-rl`

  return (
    <svg className="bird-svg" viewBox="0 0 240 310" fill="none" aria-hidden="true">
      <defs>
        <clipPath id={leftEyeClip}>
          <circle cx="85" cy="113" r="28" />
        </clipPath>
        <clipPath id={rightEyeClip}>
          <circle cx="155" cy="113" r="28" />
        </clipPath>
        <clipPath id={leftLensClip}>
          <polygon points="44,91 99,91 119,111 99,131 44,131 41,111" />
        </clipPath>
        <clipPath id={rightLensClip}>
          <polygon points="196,91 141,91 121,111 141,131 196,131 199,111" />
        </clipPath>
      </defs>

      <g className="bird-sway-wrap">
        {/* Deep indigo head pentagon */}
        <polygon points="120,24 20,113 48,184 192,184 220,113" fill="#1800AD" />

        {/* Cornflower blue top crest triangle */}
        <polygon points="120,13 102,46 138,46" fill="#648AE9" />

        {/* Full oval royal blue belly & cornflower heart */}
        <ellipse cx="120" cy="216" rx="88" ry="82" fill="#1F46E0" />
        <path
          d="M120 293 C103 280 56 247 56 202 C56 177 75 160 98 160 C110 160 116 167 120 175 C124 167 130 160 142 160 C165 160 184 177 184 202 C184 247 137 280 120 293 Z"
          fill="#648AE9"
        />

        {/* Eyes clipped inside the whites with wide travel for pointer tracking */}
        <g clipPath={`url(#${leftEyeClip})`}>
          <circle cx="85" cy="113" r="28" fill="#FFFFFF" />
          <g className="bird-pupils" style={{ transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)` }}>
            <circle cx="85" cy="118" r="12.5" fill="#4B4B4B" />
          </g>
          <rect x="54" y="80" width="64" height="23" fill="#1800AD" />
          <rect className="bird-blink-lid" x="54" y="82" width="64" height="62" fill="#1800AD" />
        </g>

        <g clipPath={`url(#${rightEyeClip})`}>
          <circle cx="155" cy="113" r="28" fill="#FFFFFF" />
          <g className="bird-pupils" style={{ transform: `translate(${pupilOffset.x}px, ${pupilOffset.y}px)` }}>
            <circle cx="155" cy="118" r="12.5" fill="#4B4B4B" />
          </g>
          <rect x="122" y="80" width="64" height="23" fill="#1800AD" />
          <rect className="bird-blink-lid" x="122" y="82" width="64" height="62" fill="#1800AD" />
        </g>

        {/* Eyebrows matching the original slightly skeptical slant */}
        <g className="bird-brows">
          <ellipse cx="90" cy="79" rx="20" ry="9" transform="rotate(6 90 79)" fill="#648AE9" />
          <ellipse cx="150" cy="79" rx="20" ry="9" transform="rotate(-14 150 79)" fill="#648AE9" />
        </g>

        {/* Cool grey hexagonal glasses with subtle lens gleam on adjustment */}
        <g className="bird-glasses">
          <g clipPath={`url(#${leftLensClip})`}>
            <g className="bird-lens-gleam">
              <polygon points="56,82 72,82 54,142 38,142" fill="#FFFFFF" />
            </g>
          </g>
          <g clipPath={`url(#${rightLensClip})`}>
            <g className="bird-lens-gleam">
              <polygon points="156,82 172,82 154,142 138,142" fill="#FFFFFF" />
            </g>
          </g>
          <g stroke="#C8D1D9" strokeWidth="9.5" strokeLinejoin="round" strokeLinecap="round" fill="none">
            <polygon points="44,91 99,91 119,111 99,131 44,131 41,111" />
            <polygon points="196,91 141,91 121,111 141,131 196,131 199,111" />
          </g>
        </g>

        {/* Bright orange trapezoid beak */}
        <polygon points="116,112 124,112 141,158 99,158" fill="#FF751F" />
      </g>
    </svg>
  )
}

/**
 * Horizontal curved blue wing gripping across the vertical card or viewport edge.
 */
function HorizontalWingSvg({
  hovering,
  onClick,
  onMouseEnter,
  onMouseLeave,
}: {
  hovering: boolean
  onClick: () => void
  onMouseEnter: () => void
  onMouseLeave: () => void
}) {
  const uid = useId().replace(/:/g, '')
  const wingClip = `${uid}-wing`
  const inner = (
    <g clipPath={`url(#${wingClip})`}>
      <rect x="0" y="0" width="116" height="64" fill="#648AE9" />
      <path d="M0 0 H116 V41 C78 46 32 37 2 21 Z" fill="#1F46E0" />
    </g>
  )

  return (
    <svg
      className={hovering ? 'bird-horiz-wing is-hovering' : 'bird-horiz-wing'}
      data-mp-keep="true"
      viewBox="0 0 116 64"
      fill="none"
      aria-hidden="true"
      onClick={onClick}
      onMouseEnter={onMouseEnter}
      onMouseLeave={onMouseLeave}
    >
      <defs>
        <clipPath id={wingClip}>
          <path d="M8 20 C36 6 82 8 108 16 C112 26 112 40 107 51 C64 59 18 47 6 30 C3 26 4 22 8 20 Z" />
        </clipPath>
      </defs>
      {inner}
    </svg>
  )
}

/** One of the two wings holding the top edge. The right one lifts to push the glasses up. */
function PerchWing({ side }: { side: 'left' | 'right' }) {
  const clip = `${useId().replace(/:/g, '')}-perch`
  return (
    <svg className={`bird-perch-wing bird-perch-wing--${side}`} viewBox="0 0 30 50" fill="none" aria-hidden="true">
      <clipPath id={clip}>
        <path d="M6 49 C0 37 0 16 8 5 C11 1 19 1 22 5 C30 16 30 37 24 49 C20 51 10 51 6 49 Z" />
      </clipPath>
      <g clipPath={`url(#${clip})`}>
        <rect width="30" height="50" fill="#1F46E0" />
        <path d="M0 0 H30 V15 C20 22 10 22 0 15 Z" fill="#648AE9" />
      </g>
    </svg>
  )
}

/**
 * Shared Motion Primitives label inside MorphingPopoverTrigger and MorphingPopoverContent
 * so "How's the experience?" smoothly morphs from the cloud directly into the textarea prompt.
 */
function SharedCloudLabel({
  text,
  className,
  showCaret,
  hidden,
}: {
  text: string
  className: string
  showCaret?: boolean
  hidden?: boolean
}) {
  const { uniqueId } = useMorphingPopover()
  return (
    <motion.span
      layoutId={`popover-label-${uniqueId}`}
      layout="position"
      className={className}
      aria-hidden={hidden || undefined}
      style={hidden !== undefined ? { opacity: hidden ? 0 : 1 } : undefined}
    >
      {text}
      {showCaret && <span className="bird-caret" aria-hidden="true" />}
    </motion.span>
  )
}

export function PeekingBird({ initialOpenFeedback = false }: { initialOpenFeedback?: boolean } = {}) {
  const [layout, setLayout] = useState<LayoutState>(() =>
    typeof window !== 'undefined' ? measureLayout() : HIDDEN_LAYOUT
  )
  const [peeking, setPeeking] = useState(false)
  const [blinking, setBlinking] = useState(false)
  const [adjustingGlasses, setAdjustingGlasses] = useState(false)
  const [ducked, setDucked] = useState(false)
  const [hiddenOnPage, setHiddenOnPage] = useState(false)
  const [happy, setHappy] = useState(false)
  const [hovering, setHovering] = useState(false)

  const [cloudShown, setCloudShown] = useState(false)
  const [line1Chars, setLine1Chars] = useState(0)
  const [line2Active, setLine2Active] = useState(false)
  const [line2Chars, setLine2Chars] = useState(0)

  const [isOpen, setIsOpen] = useState(false)
  // Set when opened from the header button: the form drops under that button instead of beside the bird.
  const [dock, setDock] = useState<{ top: number; right: number } | null>(null)
  const [faceHost, setFaceHost] = useState<Element | null>(null)
  const [sent, setSent] = useState(false)
  const [mood, setMood] = useState<Mood>('')
  const [message, setMessage] = useState('')
  const [email, setEmail] = useState('')
  const [sending, setSending] = useState(false)
  const [copied, setCopied] = useState(false)
  const [sentViaEndpoint, setSentViaEndpoint] = useState(false)
  const [pupilOffset, setPupilOffset] = useState({ x: -3.5, y: 0 })

  const triggerRef = useRef<HTMLButtonElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const cloudTriggeredRef = useRef(false)
  const isOpenRef = useRef(false)
  isOpenRef.current = isOpen
  const hiddenOnPageRef = useRef(false)
  hiddenOnPageRef.current = hiddenOnPage
  const triggerSourceRef = useRef<BirdTriggerSource>('bird_click')
  const activeSecondsRef = useRef(0)
  const sentRef = useRef(sent)
  sentRef.current = sent

  const emitBirdMetric = useCallback((event: string, extra?: Record<string, string | number | boolean>) => {
    trackBirdEvent(event, {
      trigger: triggerSourceRef.current,
      tool: typeof window !== 'undefined' ? window.location.pathname : '/',
      active_seconds: activeSecondsRef.current,
      ...extra,
    })
  }, [])
  const modeRef = useRef(layout.mode)
  modeRef.current = layout.mode
  const adjustingRef = useRef(false)

  const adjustGlasses = useCallback(() => {
    if (adjustingRef.current) return
    adjustingRef.current = true
    setAdjustingGlasses(true)
    window.setTimeout(() => {
      adjustingRef.current = false
      setAdjustingGlasses(false)
    }, 950)
  }, [])

  const syncLayout = useCallback(() => {
    setLayout(measureLayout())
  }, [])

  useEffect(() => {
    syncLayout()
    setFaceHost(document.querySelector('a.site-header-feedback'))
    void document.fonts?.ready.then(syncLayout)
    const card = document.querySelector<HTMLElement>('.ed-card')
    const ro = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(syncLayout) : null
    if (card && ro) ro.observe(card)
    if (ro) ro.observe(document.body)
    window.addEventListener('resize', syncLayout, { passive: true })
    return () => {
      ro?.disconnect()
      window.removeEventListener('resize', syncLayout)
    }
  }, [syncLayout])

  // Choreography:
  // Bird peeks at 500ms -> blinks at 1150ms -> adjusts glasses at 2150ms (950ms synced).
  // Cloud waits quietly until 1.5s after an export, so it never interrupts writing
  // (plus ?birdDemo=1 triggers immediately after glasses adjust for testing/previewing).
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const isDemo = new URLSearchParams(window.location.search).get('birdDemo') === '1'
    const timers: number[] = []
    const later = (ms: number, fn: () => void) => {
      const id = window.setTimeout(fn, ms)
      timers.push(id)
    }

    const canAutoShow = () => {
      if (!isEditorPage()) return false
      if (modeRef.current === 'none') return false
      if (cloudTriggeredRef.current || isOpenRef.current || hiddenOnPageRef.current) return false
      if (isDemo) return true
      if (readStorage(window.localStorage, SENT_FLAG_KEY)) return false
      if (readStorage(window.sessionStorage, SESSION_SHOWN_KEY)) return false
      if (isWithinCooldown()) return false
      return true
    }

    const showCloud = (trigger: BirdTriggerSource = 'active_timer') => {
      if (!canAutoShow()) return
      triggerSourceRef.current = trigger
      cloudTriggeredRef.current = true
      if (!isDemo) writeStorage(window.sessionStorage, SESSION_SHOWN_KEY, '1')
      emitBirdMetric('feedback_prompt_shown')
      setPeeking(true)
      setDucked(false)
      setCloudShown(true)
      later(650, adjustGlasses)

      if (reduced) {
        setLine1Chars(LINE1_FULL.length)
        setLine2Active(true)
        setLine2Chars(LINE2_FULL.length)
        return
      }

      const startTypingLine2 = () => {
        setLine2Active(true)
        for (let i = 1; i <= LINE2_FULL.length; i++) {
          later(i * TYPE_INTERVAL_MS, () => setLine2Chars(i))
        }
      }

      for (let i = 1; i <= LINE1_FULL.length; i++) {
        later(i * TYPE_INTERVAL_MS, () => setLine1Chars(i))
      }
      const line1DoneMs = LINE1_FULL.length * TYPE_INTERVAL_MS
      later(line1DoneMs + 2000, startTypingLine2)
    }

    if (!isEditorPage()) {
      later(500, () => setPeeking(true))

      later(1150, () => {
        setBlinking(true)
        later(180, () => setBlinking(false))
      })

      later(2150, adjustGlasses)
    } else if (isDemo) {
      later(300, () => setPeeking(true))
      later(950, () => {
        setBlinking(true)
        later(180, () => setBlinking(false))
      })
      later(1550, adjustGlasses)
      later(2200, () => showCloud('active_timer'))
    }

    // Track real active visible editing seconds (60-120s random threshold) and post-download prompt (1.5s).
    const activeTargetSec = 60 + Math.floor(Math.random() * 61)
    let lastEditorActivityAt = 0
    const onEditorActivity = (e: Event) => {
      if (!isEditorPage()) return
      const target = e.target as Element | null
      if (!target?.closest?.('.ed-card')) return
      lastEditorActivityAt = Date.now()
    }

    let activeTickId = 0
    if (isEditorPage()) {
      window.addEventListener('pointerdown', onEditorActivity, { capture: true, passive: true })
      window.addEventListener('keydown', onEditorActivity, { capture: true, passive: true })
      window.addEventListener('input', onEditorActivity, { capture: true, passive: true })
      activeTickId = window.setInterval(() => {
        if (document.visibilityState !== 'visible') return
        if (!lastEditorActivityAt || Date.now() - lastEditorActivityAt > 20000) return
        activeSecondsRef.current += 1
        if (activeSecondsRef.current >= activeTargetSec && canAutoShow()) {
          window.clearInterval(activeTickId)
          activeTickId = 0
          setBlinking(true)
          later(160, () => setBlinking(false))
          showCloud('active_timer')
        }
      }, 1000)
    }

    const onExport = () => {
      later(1500, () => {
        if (!canAutoShow()) return
        setBlinking(true)
        later(160, () => setBlinking(false))
        showCloud('download')
      })
    }
    window.addEventListener(EXPORT_COMPLETE_EVENT, onExport)

    return () => {
      timers.forEach((id) => window.clearTimeout(id))
      if (activeTickId) window.clearInterval(activeTickId)
      window.removeEventListener('pointerdown', onEditorActivity, true)
      window.removeEventListener('keydown', onEditorActivity, true)
      window.removeEventListener('input', onEditorActivity, true)
      window.removeEventListener(EXPORT_COMPLETE_EVENT, onExport)
    }
  }, [adjustGlasses, emitBirdMetric])

  // Fixes his glasses again every so often while nobody is using the form
  useEffect(() => {
    let id = 0
    const schedule = () => {
      id = window.setTimeout(() => {
        if (document.visibilityState === 'visible' && !isOpenRef.current) adjustGlasses()
        schedule()
      }, 12000 + Math.random() * 8000)
    }
    schedule()
    return () => window.clearTimeout(id)
  }, [adjustGlasses])

  // Natural blinking loop after the initial scripted blink
  useEffect(() => {
    let alive = true
    let starter: number
    let outer: number
    let inner: number
    const schedule = () => {
      outer = window.setTimeout(() => {
        if (!alive) return
        setBlinking(true)
        inner = window.setTimeout(() => {
          if (!alive) return
          setBlinking(false)
          schedule()
        }, 145)
      }, 3800 + Math.random() * 2600)
    }
    starter = window.setTimeout(schedule, 3600)
    return () => {
      alive = false
      window.clearTimeout(starter)
      window.clearTimeout(outer)
      window.clearTimeout(inner)
    }
  }, [])

  // Continuous rotation-compensated pointer eye-tracking
  useEffect(() => {
    if (!peeking) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let raf = 0
    const onMove = (e: PointerEvent) => {
      if (e.pointerType === 'touch' || raf) return
      raf = window.requestAnimationFrame(() => {
        raf = 0
        const rect = triggerRef.current?.getBoundingClientRect()
        if (!rect) return
        const cx = rect.left + rect.width * (layout.mode === 'card' ? 0.56 : 0.5)
        const cy = rect.top + rect.height * 0.38
        const vx = e.clientX - cx
        const vy = e.clientY - cy
        const dist = Math.hypot(vx, vy)
        const tiltRad = ((layout.mode === 'card' ? 22 : 0) * Math.PI) / 180
        const localTheta = Math.atan2(vy, vx) - tiltRad
        const mag = Math.min(1, dist / 200)
        setPupilOffset({
          x: Math.cos(localTheta) * 11.5 * mag,
          y: Math.sin(localTheta) * 8.5 * mag,
        })
      })
    }
    window.addEventListener('pointermove', onMove, { passive: true })
    return () => {
      window.removeEventListener('pointermove', onMove)
      if (raf) window.cancelAnimationFrame(raf)
    }
  }, [peeking, layout.mode])

  // Hook top-right header Feedback buttons
  useEffect(() => {
    const openFromHeader = () => {
      triggerSourceRef.current = 'header_click'
      emitBirdMetric('feedback_opened')
      const r = document.querySelector('a.site-header-feedback')?.getBoundingClientRect()
      setDock(
        r
          ? { top: Math.round(r.bottom + 8), right: Math.max(12, Math.round(document.documentElement.clientWidth - r.right)) }
          : { top: 72, right: 12 }
      )
      if (isEditorPage()) {
        setPeeking(true)
        setDucked(false)
      }
      setSent(false)
      setCloudShown(true)
      setLine1Chars(LINE1_FULL.length)
      setIsOpen(true)
      window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 60)
    }
    const onDocClick = (e: MouseEvent) => {
      const target = e.target as Element | null
      const link = target?.closest('a.site-header-feedback')
      if (!link) return
      e.preventDefault()
      openFromHeader()
    }
    document.addEventListener('click', onDocClick)
    window.addEventListener('tackii:open-feedback', openFromHeader)
    if (initialOpenFeedback) requestAnimationFrame(openFromHeader)
    return () => {
      document.removeEventListener('click', onDocClick)
      window.removeEventListener('tackii:open-feedback', openFromHeader)
    }
  }, [initialOpenFeedback])

  const closeAll = () => {
    if (!sentRef.current && (cloudShown || isOpenRef.current)) {
      emitBirdMetric('feedback_dismissed')
    }
    writeStorage(window.localStorage, DISMISSED_AT_KEY, String(Date.now()))
    setIsOpen(false)
    setCloudShown(false)
    if (isEditorPage()) {
      setPeeking(false)
      setDucked(false)
    }
  }

  const openPopover = (via: BirdTriggerSource = cloudTriggeredRef.current ? triggerSourceRef.current : 'bird_click') => {
    triggerSourceRef.current = via
    emitBirdMetric('feedback_opened')
    setDock(null)
    setDucked(false)
    setSent(false)
    setCloudShown(true)
    if (line1Chars < LINE1_FULL.length) setLine1Chars(LINE1_FULL.length)
    setIsOpen(true)
    window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 50)
  }

  const handleBirdClick = () => {
    if (!isEditorPage()) {
      setIsOpen(false)
      setCloudShown(false)
      setPeeking(false)
      setDucked(true)
      setHiddenOnPage(true)
      return
    }
    if (!isOpen) {
      openPopover(cloudShown ? triggerSourceRef.current : 'bird_click')
      return
    }
    closeAll()
  }

  const formattedFeedback = useMemo(() => {
    const lines = [
      `Page: ${typeof window !== 'undefined' ? window.location.pathname : '/'}`,
      `Mood: ${mood || 'Note'}`,
      '',
      message.trim() || '(No message added)',
    ]
    if (email.trim()) lines.push('', `Reply email: ${email.trim()}`)
    return lines.join('\n')
  }, [mood, message, email])

  const mailtoHref = useMemo(() => {
    const subject = encodeURIComponent(`tackii feedback${mood ? `: ${mood}` : ''}`)
    const body = encodeURIComponent(formattedFeedback)
    return `mailto:${FEEDBACK_EMAIL}?subject=${subject}&body=${body}`
  }, [mood, formattedFeedback])

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    if (sending) return
    setSending(true)

    window.gtag?.('event', 'tackii_feedback', {
      feedback_mood: mood || 'note',
      feedback_page: window.location.pathname,
      has_message: Boolean(message.trim()),
    })
    emitBirdMetric('feedback_submitted', {
      mood: mood || 'note',
      has_message: Boolean(message.trim()),
    })
    writeStorage(window.localStorage, SENT_FLAG_KEY, '1')

    const endpoint = import.meta.env.VITE_FEEDBACK_ENDPOINT as string | undefined
    let delivered = false
    if (endpoint) {
      try {
        const res = await fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mood: mood || 'note',
            message: message.trim(),
            email: email.trim(),
            page: window.location.href,
            ts: Date.now(),
          }),
        })
        delivered = res.ok
      } catch {
        delivered = false
      }
    }

    setSentViaEndpoint(delivered)
    setSending(false)
    setSent(true)
    setHappy(true)
    window.setTimeout(() => setHappy(false), 1400)
  }

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(formattedFeedback)
      setCopied(true)
      window.setTimeout(() => setCopied(false), 2000)
    } catch {
      setCopied(false)
    }
  }

  if (typeof document === 'undefined') return null

  const cloudPlacement =
    layout.mode !== 'card'
      ? 'bird-cloud--top-left'
      : layout.rightGutter >= 340
        ? 'bird-cloud--card-right'
        : 'bird-cloud--card-top'

  let cloudInlineStyle: CSSProperties | undefined
  if (cloudPlacement === 'bird-cloud--card-top') {
    const cloudWidth = 244
    const leftOffset = Math.round(Math.min(40, layout.rightGutter - cloudWidth - 14))
    const tailX = clamp(Math.round(52 - leftOffset), 26, cloudWidth - 44)
    cloudInlineStyle = {
      left: `${leftOffset}px`,
      ['--tail-x' as string]: `${tailX}px`,
    }
  }

  const popoverPlacement = dock
    ? 'bird-mp-content--dock'
    : layout.mode !== 'card'
      ? 'bird-mp-content--below'
      : layout.rightGutter >= 375
        ? 'bird-mp-content--right'
        : 'bird-mp-content--card-top-right'

  let popoverInlineStyle: CSSProperties | undefined = dock ?? undefined
  if (popoverPlacement === 'bird-mp-content--card-top-right') {
    const popWidth = 292
    const leftOffset = Math.round(Math.min(10, layout.rightGutter - popWidth - 10))
    popoverInlineStyle = {
      left: `${leftOffset}px`,
    }
  }

  const anchorStyle: CSSProperties | undefined =
    layout.mode === 'none' ? undefined : { left: `${layout.left}px`, top: `${layout.top}px` }

  const rootClass = [
    'bird-anchor',
    `bird-anchor--${layout.mode}`,
    peeking && 'is-peeking',
    blinking && 'is-blinking',
    adjustingGlasses && 'is-adjusting',
    ducked && 'is-ducked',
    hiddenOnPage && 'is-hidden',
    happy && 'is-happy',
    isOpen && 'is-open',
  ]
    .filter(Boolean)
    .join(' ')

  const line1Text = LINE1_FULL.slice(0, line1Chars)
  const line2Text = LINE2_FULL.slice(0, line2Chars)
  const typingLine1 = line1Chars < LINE1_FULL.length
  const typingLine2 = line2Active && line2Chars < LINE2_FULL.length
  const canSubmit = Boolean(mood || message.trim())

  const hoverOn = () => {
    setHovering(true)
    adjustGlasses()
  }

  const content = (
    <div className={rootClass} style={anchorStyle}>
      {layout.mode !== 'none' && (
      <>
      <div className="bird-body-clip">
        <button
          ref={triggerRef}
          type="button"
          className="bird-trigger"
          data-mp-keep="true"
          aria-label={!isEditorPage() ? 'Hide bird' : isOpen ? 'Close feedback' : 'Open feedback'}
          aria-expanded={isEditorPage() ? isOpen : undefined}
          onClick={handleBirdClick}
          onMouseEnter={hoverOn}
          onMouseLeave={() => setHovering(false)}
        >
          <BirdBodySvg pupilOffset={pupilOffset} />
        </button>
      </div>

      {layout.mode === 'card' ? (
        <HorizontalWingSvg
          hovering={hovering}
          onClick={handleBirdClick}
          onMouseEnter={hoverOn}
          onMouseLeave={() => setHovering(false)}
        />
      ) : (
        <>
          <PerchWing side="left" />
          <PerchWing side="right" />
        </>
      )}
      </>
      )}

      <MorphingPopover
        open={isOpen}
        onOpenChange={(next) => {
          if (!next) {
            closeAll()
          } else {
            openPopover()
          }
        }}
        transition={{
          type: 'spring',
          bounce: 0.05,
          duration: 0.3,
        }}
      >
        {cloudShown && (
          <MorphingPopoverTrigger
            className={`bird-cloud ${cloudPlacement}`}
            style={cloudInlineStyle}
            ariaLabel="Open feedback box: How's the experience? Have any feedback?"
            onClick={() => openPopover(triggerSourceRef.current)}
          >
            <button
              type="button"
              className="bird-cloud-close"
              data-mp-ignore="true"
              aria-label="Dismiss prompt"
              onClick={(e) => {
                e.stopPropagation()
                closeAll()
              }}
            >
              <X size={13} aria-hidden="true" />
            </button>
            <div className="bird-cloud-lines">
              <SharedCloudLabel
                text={line1Text || ' '}
                className="bird-cloud-label"
                showCaret={typingLine1}
              />
              <div className={`bird-cloud-line2-wrap${line2Active ? ' is-shown' : ''}`}>
                <div className="bird-cloud-line2-inner">
                  <p className="bird-cloud-line2">
                    {line2Text}
                    {typingLine2 && <span className="bird-caret" aria-hidden="true" />}
                  </p>
                </div>
              </div>
            </div>
            <svg className="bird-cloud-tail" viewBox="0 0 24 18" fill="none" aria-hidden="true">
              <path d="M2 0 L20 0 L3 16 Z" fill="#ffffff" />
              <path d="M2 0 L3 16 L20 0" stroke="#cfd6df" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </MorphingPopoverTrigger>
        )}

        <MorphingPopoverContent
          className={`bird-mp-content ${popoverPlacement}`}
          style={popoverInlineStyle}
          ariaLabel="Share feedback"
          onDismiss={closeAll}
        >
          {!sent ? (
            <form className="bird-mp-form" onSubmit={handleSubmit}>
              <div className="bird-moods" role="group" aria-label="How does it feel?">
                {MOODS.map(({ value, icon: Icon }) => (
                  <button
                    key={value}
                    type="button"
                    className="bird-mood-btn"
                    aria-pressed={mood === value}
                    onClick={() => setMood(mood === value ? '' : value)}
                  >
                    <Icon size={13} aria-hidden="true" />
                    <span>{value}</span>
                  </button>
                ))}
              </div>

              <div className="bird-mp-field">
                <SharedCloudLabel
                  text={LINE1_FULL}
                  className="bird-mp-floating-label"
                  hidden={Boolean(message)}
                />
                <textarea
                  ref={textareaRef}
                  className="bird-mp-textarea"
                  aria-label="How's the experience?"
                  autoFocus
                  value={message}
                  onChange={(e) => setMessage(e.target.value)}
                />
              </div>

              <div className="bird-mp-email-row">
                <Mail size={14} aria-hidden="true" />
                <input
                  type="email"
                  className="bird-mp-email-input"
                  placeholder="Email (optional)"
                  aria-label="Email (optional)"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </div>

              <div className="bird-mp-actions">
                <button
                  type="button"
                  className="bird-back-btn"
                  aria-label="Close popover"
                  onClick={closeAll}
                >
                  <ArrowLeft size={16} aria-hidden="true" />
                </button>
                <button
                  type="submit"
                  className={`bird-submit-btn${canSubmit ? ' is-ready' : ''}`}
                  aria-label="Submit feedback"
                  disabled={sending || !canSubmit}
                >
                  <Send size={13} aria-hidden="true" />
                  <span>{sending ? 'Sending...' : 'Submit'}</span>
                </button>
              </div>
            </form>
          ) : (
            <div className="bird-sent-box">
              <p className="bird-sent-title">Thanks for sharing!</p>
              <p className="bird-sent-sub">
                {sentViaEndpoint
                  ? 'Your note arrived safely. We appreciate your help shaping tackii.'
                  : 'Your note is ready to send straight to our inbox or copy below.'}
              </p>
              {!sentViaEndpoint && (
                <div className="bird-sent-actions">
                  <a className="bird-sent-btn bird-sent-btn--accent" href={mailtoHref}>
                    <Mail size={13} aria-hidden="true" />
                    <span>Open in email</span>
                  </a>
                  <button type="button" className="bird-sent-btn" onClick={handleCopy}>
                    {copied ? <Check size={13} aria-hidden="true" /> : <Copy size={13} aria-hidden="true" />}
                    <span>{copied ? 'Copied!' : 'Copy note'}</span>
                  </button>
                </div>
              )}
              <div className="bird-sent-links">
                <button
                  type="button"
                  className="bird-sent-link"
                  onClick={() => {
                    setSent(false)
                    setMessage('')
                    setMood('')
                    window.setTimeout(() => textareaRef.current?.focus({ preventScroll: true }), 40)
                  }}
                >
                  Write another note
                </button>
                <button type="button" className="bird-sent-link" onClick={closeAll}>
                  Done
                </button>
              </div>
            </div>
          )}
        </MorphingPopoverContent>
      </MorphingPopover>
    </div>
  )

  return (
    <>
      {createPortal(content, document.body)}
      {layout.mode === 'none' &&
        faceHost &&
        createPortal(
          <span className={`bird-face${blinking ? ' is-blinking' : ''}${adjustingGlasses ? ' is-adjusting' : ''}`}>
            <BirdBodySvg pupilOffset={{ x: 0, y: 0 }} />
          </span>,
          faceHost
        )}
    </>
  )
}
