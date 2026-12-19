/*
 * Green bottom-of-page progress bar + one-time bottom-right model readiness dock.
 * Motion inspired by Motion Brew components (MIT, (c) 2026 Md Eftakher):
 * - privacy-banner (spring entrance, confirmation morph, exit): https://motion-brew.com/components/privacy-banner
 * - download-button (liquid-fill page icon & drawing check): https://motion-brew.com/components/download-button
 * - shimmer-text (loading title sweep): https://motion-brew.com/components/shimmer-text
 * - rolling-stepper (odometer percentage digits): https://motion-brew.com/components/rolling-stepper
 * - account-menu (pill <-> card morph): https://motion-brew.com/components/account-menu
 */
import { useEffect, useId, useRef, useState } from 'react'
import { Check, ChevronDown, ChevronUp, LoaderCircle, TriangleAlert } from 'lucide-react'
import type { ModelState } from '../types/letter'
import { Button } from './ui/Button'

export interface LoadingCardProps {
  hand: ModelState
  draw: ModelState
  /** When false, draw model downloads silently without appearing in the dock. */
  showDrawLoading?: boolean
  /** Retry a failed download. Without it, Retry reloads the page. */
  onRetry?: () => void
}

const MB = 1024 * 1024
const mb = (bytes: number) => (bytes / MB).toFixed(1)
const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9']
const DONE_HOLD_MS = 1800
const EXIT_MS = 240
const NOTIFIED_KEY = 'tackii.modelsReadyNotified.v1'

function readNotifiedFlag(): boolean {
  try {
    return window.localStorage.getItem(NOTIFIED_KEY) === '1'
  } catch {
    return false
  }
}

function writeNotifiedFlag(): void {
  try {
    window.localStorage.setItem(NOTIFIED_KEY, '1')
  } catch {
    // ignore storage errors in restricted browsing contexts
  }
}

function etaText(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return ''
  if (seconds < 5) return 'almost done'
  if (seconds < 90) return `~${Math.max(5, Math.round(seconds / 5) * 5)}s left`
  return `~${Math.round(seconds / 60)}m left`
}

/** Odometer-style rolling percentage (`0%`–`100%`) inspired by Motion Brew `rolling-stepper`. */
function RollingPercent({ value }: { value: number }) {
  const clamped = Math.max(0, Math.min(100, Math.round(value)))
  const chars = String(clamped).split('')
  return (
    <span className="lc-odo dlg-num">
      <span className="dlg-sr">{clamped}%</span>
      <span className="lc-odo-digits" aria-hidden="true">
        {chars.map((ch, idx) => {
          const d = Number(ch)
          const posFromRight = chars.length - idx
          return (
            <span key={posFromRight} className="lc-odo-slot">
              <span className="lc-odo-col" style={{ transform: `translateY(-${d * 10}%)` }}>
                {DIGITS.map((digit) => (
                  <span key={digit} className="lc-odo-num">
                    {digit}
                  </span>
                ))}
              </span>
            </span>
          )
        })}
        <span className="lc-odo-pct">%</span>
      </span>
    </span>
  )
}

/** Liquid-fill folded page icon that morphs into a checkmark on completion (`download-button`). */
function DownloadPageIcon({ progress, phase }: { progress: number; phase: 'loading' | 'done' }) {
  const clipId = useId()
  const fill = phase === 'done' ? 1 : Math.max(0.06, Math.min(0.96, progress / 100))
  return (
    <span className="lc-dl-badge" data-phase={phase} aria-hidden="true">
      <svg className="lc-dl-svg" width="20" height="20" viewBox="0 0 20 20" fill="none">
        <defs>
          <clipPath id={clipId}>
            <path d="M4.2 2.5h7.1l4.5 4.5v10.5a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <rect
            className="lc-dl-liquid"
            x="-4"
            y="2"
            width="28"
            height="17"
            style={{ ['--lc-fill' as string]: String(fill) }}
          />
        </g>
        <path
          className="lc-dl-page"
          d="M4.2 2.5h7.1l4.5 4.5v10.5a1 1 0 0 1-1 1H4.2a1 1 0 0 1-1-1v-14a1 1 0 0 1 1-1Z"
          strokeWidth="1.5"
          strokeLinejoin="round"
        />
        <path className="lc-dl-fold" d="M11.3 2.5V7h4.5" strokeWidth="1.5" strokeLinejoin="round" />
        <g className="lc-dl-arrow">
          <path d="M10 8.5v5.2" strokeWidth="1.6" strokeLinecap="round" />
          <path d="M7.6 11.7 10 14l2.4-2.3" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
        </g>
        <path
          className="lc-dl-check"
          d="M7 11.8 9.2 14l4.1-4.3"
          strokeWidth="1.9"
          strokeLinecap="round"
          strokeLinejoin="round"
          pathLength={1}
        />
      </svg>
    </span>
  )
}

export function LoadingCard({ hand, draw, showDrawLoading = true, onRetry }: LoadingCardProps) {
  const rows = [
    { key: 'hand', name: 'Handwriting model', state: hand },
    ...(showDrawLoading ? [{ key: 'draw', name: 'Doodle & word models', state: draw }] : []),
  ].filter((r) => r.state.status !== 'idle')

  const loading = rows.some((r) => r.state.status === 'loading')
  const failed = rows.find((r) => r.state.status === 'error')
  const allReady = rows.length > 0 && rows.every((r) => r.state.status === 'ready')

  const [dismissedError, setDismissedError] = useState<string | null>(null)
  const [compact, setCompact] = useState(false)
  const [phase, setPhase] = useState<'hidden' | 'loading' | 'done' | 'leaving'>('hidden')
  const sawLoading = useRef(false)
  const alreadyNotifiedRef = useRef(readNotifiedFlag())
  const [showCardForEpisode, setShowCardForEpisode] = useState(() => !alreadyNotifiedRef.current)
  const start = useRef<{ t: number; got: number } | null>(null)
  const [eta, setEta] = useState('')

  const total = rows.reduce((n, r) => n + r.state.totalBytes, 0)
  const got = rows.reduce((n, r) => n + (r.state.status === 'ready' ? r.state.totalBytes : r.state.gotBytes), 0)
  const pct = total > 0 ? Math.min(100, Math.floor((got / total) * 100)) : 0

  useEffect(() => {
    if (loading) {
      if (!sawLoading.current) {
        sawLoading.current = true
        setShowCardForEpisode(!alreadyNotifiedRef.current)
      }
      setPhase('loading')
    } else if (failed) {
      setPhase('hidden')
    } else if (allReady && sawLoading.current) {
      if (!alreadyNotifiedRef.current) {
        alreadyNotifiedRef.current = true
        writeNotifiedFlag()
        setPhase((prev) => (prev === 'loading' ? 'done' : prev))
      } else {
        setPhase((prev) => (prev === 'loading' ? 'leaving' : prev))
      }
    }
  }, [loading, failed, allReady])

  useEffect(() => {
    if (phase !== 'done') return
    const holdTimer = window.setTimeout(() => {
      setPhase('leaving')
    }, DONE_HOLD_MS)
    return () => window.clearTimeout(holdTimer)
  }, [phase])

  useEffect(() => {
    if (phase !== 'leaving') return
    const exitTimer = window.setTimeout(() => {
      sawLoading.current = false
      setPhase('hidden')
    }, EXIT_MS)
    return () => window.clearTimeout(exitTimer)
  }, [phase])

  useEffect(() => {
    if (!loading || total <= 0) {
      start.current = null
      setEta('')
      return
    }
    const t = performance.now()
    if (!start.current) start.current = { t, got }
    const s = start.current
    if (t - s.t > 1200 && got > s.got) {
      setEta(etaText((total - got) / ((got - s.got) / (t - s.t)) / 1000))
    }
  }, [loading, got, total])

  const errorKey = failed ? `${failed.key}:${failed.state.error ?? ''}` : null
  const showError = Boolean(failed && errorKey !== dismissedError)

  if (!showError && phase === 'hidden') return null

  if (showError && failed) {
    return (
      <aside className="lc-dock" aria-label="Model download status">
        <section className="lc-card" data-tone="error" role="alert" aria-labelledby="lc-title">
          <div className="lc-head">
            <span className="lc-dl-badge" data-tone="error" aria-hidden="true">
              <TriangleAlert size={18} />
            </span>
            <div className="lc-head-copy">
              <h2 id="lc-title" className="lc-title">
                Model download paused
              </h2>
              <p className="lc-sub">
                {failed.name}: {failed.state.error || 'connection interrupted.'}
              </p>
            </div>
          </div>
          <div className="lc-actions">
            <Button tone="ghost" size="sm" onClick={() => setDismissedError(errorKey)}>
              Dismiss
            </Button>
            <Button size="sm" onClick={onRetry ?? (() => window.location.reload())}>
              Retry
            </Button>
          </div>
        </section>
      </aside>
    )
  }

  const isDone = phase === 'done' || phase === 'leaving'
  const iconPhase = isDone ? 'done' : 'loading'
  const displayPct = isDone ? 100 : pct

  const edgeBar = (
    <div
      className="lc-edge-bar"
      data-indeterminate={!isDone && total === 0 ? 'true' : undefined}
      data-leaving={phase === 'leaving' ? 'true' : undefined}
      role="progressbar"
      aria-label="Pen modules download progress"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={displayPct}
    >
      <i style={total > 0 || isDone ? { transform: `scaleX(${displayPct / 100})` } : undefined} />
    </div>
  )

  if (!showCardForEpisode) {
    return edgeBar
  }

  if (compact) {
    return (
      <>
        {edgeBar}
        <aside className="lc-dock" aria-label="Model download status">
          <button
            type="button"
            className="lc-card lc-pill"
            data-compact="true"
            data-phase={iconPhase}
            data-leaving={phase === 'leaving' ? 'true' : undefined}
            onClick={() => setCompact(false)}
            aria-expanded="false"
            aria-label="Expand model download details"
          >
            <DownloadPageIcon progress={displayPct} phase={iconPhase} />
            <span className="lc-pill-label">
              {isDone ? (
                'Modules ready'
              ) : (
                <span className="lc-shimmer" data-text="Downloading modules">
                  Downloading modules
                </span>
              )}
            </span>
            <RollingPercent value={displayPct} />
            <ChevronUp size={14} className="lc-chev" aria-hidden="true" />
            <span className="lc-pill-bar" aria-hidden="true">
              <i style={{ transform: `scaleX(${displayPct / 100})` }} />
            </span>
          </button>
        </aside>
      </>
    )
  }

  return (
    <>
      {edgeBar}
      <aside className="lc-dock" aria-label="Model download status">
        <section
          className="lc-card"
          data-phase={iconPhase}
          data-leaving={phase === 'leaving' ? 'true' : undefined}
          aria-labelledby="lc-title"
          aria-busy={!isDone}
        >
          <div className="lc-head">
            <DownloadPageIcon progress={displayPct} phase={iconPhase} />
            <div className="lc-head-copy">
              <h2 id="lc-title" className="lc-title">
                {isDone ? (
                  'Modules ready'
                ) : (
                  <span className="lc-shimmer" data-text="Downloading pen modules">
                    Downloading pen modules
                  </span>
                )}
              </h2>
              <p className="lc-sub">
                {isDone ? 'Cached in your browser for offline use' : 'One-time download · type while it loads'}
              </p>
            </div>
            <button
              type="button"
              className="lc-toggle"
              onClick={() => setCompact(true)}
              aria-expanded="true"
              aria-label="Minimize download status"
              title="Minimize"
            >
              <ChevronDown size={15} aria-hidden="true" />
            </button>
          </div>

          <div className="lc-progress">
            <div className="lc-progress-row">
              <RollingPercent value={displayPct} />
              <span className="dlg-num">
                {total > 0 ? (
                  <>
                    {mb(isDone ? total : got)} / {mb(total)} MB{eta && !isDone ? ` · ${eta}` : ''}
                  </>
                ) : (
                  'Connecting…'
                )}
              </span>
            </div>
            <div
              className="dlg-bar lc-bar"
              data-indeterminate={!isDone && total === 0 ? 'true' : undefined}
              role="progressbar"
              aria-label="Model download"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={displayPct}
            >
              <i style={total > 0 || isDone ? { transform: `scaleX(${displayPct / 100})` } : undefined} />
            </div>
          </div>

          <ul className="lc-rows">
            {rows.map(({ key, name, state }) => {
              const done = state.status === 'ready' || isDone
              return (
                <li key={key} className="lc-row" data-state={done ? 'done' : 'loading'}>
                  {done ? (
                    <span className="lc-done" aria-hidden="true">
                      <Check size={11} strokeWidth={3} />
                    </span>
                  ) : (
                    <LoaderCircle size={17} className="lc-spin" aria-hidden="true" />
                  )}
                  <span className="lc-row-name">
                    {name}
                    <span className="dlg-sr">{done ? ', ready' : ', downloading'}</span>
                  </span>
                  <span className="lc-row-size dlg-num">
                    {state.totalBytes > 0
                      ? done
                        ? `${mb(state.totalBytes)} MB`
                        : `${mb(state.gotBytes)} / ${mb(state.totalBytes)} MB`
                      : 'Waiting'}
                  </span>
                </li>
              )
            })}
          </ul>
        </section>
      </aside>
    </>
  )
}
