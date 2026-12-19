import { useEffect, useRef, useState } from 'react'
import { Check, LoaderCircle, PenLine, TriangleAlert } from 'lucide-react'
import type { ModelState } from '../types/letter'
import { Button } from './ui/Button'

/**
 * Model download progress card (Doop "C-02 Model loading").
 * Contract: `hand` and `draw` are the engine ModelStates; show while either is 'loading'
 * (gotBytes/totalBytes) and surface `error`. `draw` covers the word reader and the doodle model.
 */
export interface LoadingCardProps {
  hand: ModelState
  draw: ModelState
  /** When false, draw model preloads silently in the background without blocking the UI. */
  showDrawLoading?: boolean
  /** Retry a failed download. Without it, Retry reloads the page. */
  onRetry?: () => void
}

const MB = 1024 * 1024
const mb = (bytes: number) => (bytes / MB).toFixed(1)

function etaText(seconds: number) {
  if (seconds < 5) return 'almost done'
  if (seconds < 90) return `about ${Math.round(seconds / 5) * 5} s left`
  return `about ${Math.round(seconds / 60)} min left`
}

export function LoadingCard({ hand, draw, showDrawLoading = true, onRetry }: LoadingCardProps) {
  const rows = [
    { key: 'hand', name: 'Handwriting model', state: hand },
    ...(showDrawLoading ? [{ key: 'draw', name: 'Word reader + Doodle model', state: draw }] : []),
  ].filter((r) => r.state.status !== 'idle')

  const loading = rows.some((r) => r.state.status === 'loading')
  const failed = rows.find((r) => r.state.status === 'error')
  const [dismissedError, setDismissedError] = useState<string | null>(null)

  const total = rows.reduce((n, r) => n + r.state.totalBytes, 0)
  const got = rows.reduce((n, r) => n + (r.state.status === 'ready' ? r.state.totalBytes : r.state.gotBytes), 0)
  const pct = total > 0 ? Math.min(100, Math.floor((got / total) * 100)) : 0

  // Rate measured from the start of this loading episode; reset when nothing is loading.
  const start = useRef<{ t: number; got: number } | null>(null)
  const [eta, setEta] = useState('')
  useEffect(() => {
    if (!loading) {
      start.current = null
      setEta('')
      return
    }
    const t = performance.now()
    if (!start.current) start.current = { t, got }
    const s = start.current
    if (t - s.t > 1200 && got > s.got) setEta(etaText((total - got) / ((got - s.got) / (t - s.t)) / 1000))
  }, [loading, got, total])

  const errorKey = failed ? `${failed.key}:${failed.state.error ?? ''}` : null
  const showError = failed && errorKey !== dismissedError

  if (!loading && !showError) return null

  if (showError) {
    return (
      <div className="lc-wash">
        <section className="lc-card" role="alert" aria-labelledby="lc-title">
          <div className="lc-head">
            <span className="lc-icon" data-tone="error" aria-hidden="true">
              <TriangleAlert size={18} />
            </span>
            <div>
              <h2 id="lc-title" className="lc-title">
                The pen didn't finish downloading
              </h2>
              <p className="lc-sub">
                {failed.name}: {failed.state.error || 'the download stopped.'} Check your connection and try again.
              </p>
            </div>
          </div>
          <div className="lc-actions">
            <Button tone="ghost" onClick={() => setDismissedError(errorKey)}>
              Not now
            </Button>
            <Button onClick={onRetry ?? (() => window.location.reload())}>Retry</Button>
          </div>
        </section>
      </div>
    )
  }

  return (
    <div className="lc-wash">
      <section className="lc-card" aria-labelledby="lc-title" aria-busy="true">
        <div className="lc-head">
          <span className="lc-icon" aria-hidden="true">
            <PenLine size={18} />
          </span>
          <div>
            <h2 id="lc-title" className="lc-title">
              Getting the pen ready
            </h2>
            <p className="lc-sub">One-time download, then it works offline</p>
          </div>
        </div>

        <div className="lc-progress">
          <div className="lc-progress-row">
            <strong className="dlg-num">{pct}%</strong>
            <span className="dlg-num">
              {mb(got)} of {mb(total)} MB{eta && ` · ${eta}`}
            </span>
          </div>
          <div
            className="dlg-bar"
            role="progressbar"
            aria-label="Model download"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
          >
            <i style={{ width: `${pct}%` }} />
          </div>
        </div>

        <ul className="lc-rows">
          {rows.map(({ key, name, state }) => {
            const done = state.status === 'ready'
            return (
              <li key={key} className="lc-row" data-state={done ? 'done' : 'loading'}>
                {done ? (
                  <span className="lc-done" aria-hidden="true">
                    <Check size={12} strokeWidth={3} />
                  </span>
                ) : (
                  <LoaderCircle size={20} className="lc-spin" aria-hidden="true" />
                )}
                <span className="lc-row-name">
                  {name}
                  <span className="dlg-sr">{done ? ', ready' : ', downloading'}</span>
                </span>
                <span className="lc-row-size dlg-num">
                  {done ? `${mb(state.totalBytes)} MB` : `${mb(state.gotBytes)} of ${mb(state.totalBytes)} MB`}
                </span>
              </li>
            )
          })}
        </ul>

        <p className="lc-foot">Runs on your computer, no GPU needed. Your text never leaves this browser.</p>
      </section>
    </div>
  )
}
