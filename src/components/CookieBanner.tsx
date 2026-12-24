/* Motion inspired by Motion Brew privacy-banner (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/privacy-banner */
import { setAnalytics } from '../utils/analytics'
import { Suspense, lazy, useEffect, useId, useRef, useState, type ComponentType } from 'react'
import { X } from 'lucide-react'
import { Button } from './ui/Button'

// Without the catch, a failed download of the bird takes down everything around it: on Text to Handwriting, the whole editor.
const LazyPeekingBird = lazy<ComponentType<{ initialOpenFeedback?: boolean }>>(() =>
  import('./PeekingBird').then((m) => ({ default: m.PeekingBird })).catch(() => ({ default: () => null }))
)

/*
 * Cookie consent (Doop P-04 banner, P-05 settings) + Google Consent Mode v2.
 * Covers analytics measurement and ads personalization.
 */

const STORAGE_KEY = 'drawgpt.consent.v1'
const OPEN_EVENT = 'drawgpt:cookie-settings'
/** Fired on window with `detail: Consent` whenever the visitor saves a choice. */
export const CONSENT_EVENT = 'drawgpt:consent'

export interface Consent {
  ads: boolean
  analytics?: boolean
  ts: number
}

declare global {
  interface Window {
    dataLayer?: unknown[]
    gtag?: (...args: unknown[]) => void
  }
}

export function getConsent(): Consent | null {
  try {
    const v = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null')
    if (typeof v?.ads !== 'boolean') return null
    return {
      ads: v.ads,
      analytics: typeof v.analytics === 'boolean' ? v.analytics : v.ads,
      ts: Number(v.ts) || 0,
    }
  } catch {
    return null
  }
}

function defaultConsentGranted(): boolean {
  if (typeof window === 'undefined') return false
  if (!Array.isArray(window.dataLayer) || window.dataLayer.length === 0) return false
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ''
    return !/^(Europe|Atlantic|Arctic)\/|^Asia\/(Nicosia|Famagusta)$/.test(tz)
  } catch {
    return true
  }
}
function gtag(..._args: unknown[]) {
  ;(window.dataLayer = window.dataLayer || []).push(arguments)
}

const consentState = (ads: boolean, analytics: boolean) => {
  const adVal = ads ? 'granted' : 'denied'
  const anVal = analytics ? 'granted' : 'denied'
  return { ad_storage: adVal, ad_user_data: adVal, ad_personalization: adVal, analytics_storage: anVal }
}

let consentInitialized = false

/** Call once, before any Google tag loads: keeps head Consent Mode defaults and applies any saved choice. */
export function initConsent() {
  if (consentInitialized) return
  consentInitialized = true
  const hadDataLayer = Array.isArray(window.dataLayer) && window.dataLayer.length > 0
  window.gtag = window.gtag || gtag
  if (!hadDataLayer) {
    window.gtag('consent', 'default', { ...consentState(false, false), wait_for_update: 500 })
  }
  const saved = getConsent()
  if (saved) window.gtag('consent', 'update', consentState(saved.ads, saved.analytics ?? saved.ads))
  setAnalytics(saved ? saved.analytics ?? saved.ads : defaultConsentGranted())

  if (typeof document !== 'undefined') {
    document.addEventListener('pointerdown', (e) => {
      const target = e.target as Element | null
      document.querySelectorAll<HTMLDetailsElement>('details.site-nav-drop[open]').forEach((el) => {
        if (!target || !el.contains(target)) el.removeAttribute('open')
      })
    })
    document.addEventListener('keydown', (e) => {
      if (e.key !== 'Escape') return
      document.querySelectorAll<HTMLDetailsElement>('details.site-nav-drop[open]').forEach((el) => {
        el.removeAttribute('open')
      })
    })
    document.addEventListener('focusout', () => {
      requestAnimationFrame(() => {
        const active = document.activeElement
        document.querySelectorAll<HTMLDetailsElement>('details.site-nav-drop[open]').forEach((el) => {
          if (!active || !el.contains(active)) el.removeAttribute('open')
        })
      })
    })
  }
}

function saveConsent(ads: boolean, analytics: boolean): Consent {
  const consent: Consent = { ads, analytics, ts: Date.now() }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(consent))
  } catch {
    // Storage blocked: the choice still applies for this page view.
  }
  initConsent()
  window.gtag?.('consent', 'update', consentState(ads, analytics))
  setAnalytics(analytics)
  window.dispatchEvent(new CustomEvent(CONSENT_EVENT, { detail: consent }))
  return consent
}

/** Opens the cookie settings dialog (footer link, privacy page). */
export function openCookieSettings() {
  window.dispatchEvent(new Event(OPEN_EVENT))
}

const LockIcon = () => (
  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" style={{ stroke: 'var(--color-success)' }} aria-hidden="true">
    <rect x="5" y="11" width="14" height="10" rx="2" />
    <path d="M8 11V7a4 4 0 0 1 8 0v4" />
  </svg>
)

function ConsentRow({
  title,
  text,
  checked,
  locked,
  onChange,
}: {
  title: string
  text: string
  checked: boolean
  locked?: boolean
  onChange?: (next: boolean) => void
}) {
  const id = useId()
  return (
    <div className="consent-row">
      <div className="consent-row-text">
        <span id={`${id}-t`} className="consent-row-title">
          {title}
        </span>
        <p id={`${id}-d`}>{text}</p>
      </div>
      <button
        type="button"
        role="switch"
        className="pg-toggle"
        aria-checked={checked}
        aria-disabled={locked || undefined}
        aria-labelledby={`${id}-t`}
        aria-describedby={`${id}-d`}
        data-state={locked ? 'locked' : checked ? 'on' : 'off'}
        onClick={() => !locked && onChange?.(!checked)}
      >
        <span className="pg-toggle-knob" />
      </button>
    </div>
  )
}

/** Bottom-left consent card (until a choice is saved) + the settings dialog. Mount once per page. */
export function CookieBanner() {
  // Hidden until advertising is approved and enabled; Cookie settings dialog remains accessible if linked.
  const [banner, setBanner] = useState<'shown' | 'leaving' | 'gone'>('gone')
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [adsDraft, setAdsDraft] = useState(() => getConsent()?.ads ?? defaultConsentGranted())
  const [analyticsDraft, setAnalyticsDraft] = useState(() => {
    const saved = getConsent()
    return saved?.analytics ?? saved?.ads ?? defaultConsentGranted()
  })
  const [birdReady, setBirdReady] = useState(false)
  const [openFeedbackOnMount, setOpenFeedbackOnMount] = useState(false)
  const dialogRef = useRef<HTMLDialogElement>(null)
  const id = useId()

  useEffect(() => {
    if (birdReady) return
    const onPreIdleFeedback = (e: MouseEvent) => {
      const target = e.target as Element | null
      if (!target?.closest('a.site-header-feedback, a[data-feedback]')) return
      e.preventDefault()
      setOpenFeedbackOnMount(true)
      setBirdReady(true)
    }
    document.addEventListener('click', onPreIdleFeedback, true)
    let idleId = 0
    let timerId = 0
    const w = window as Window & {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number
      cancelIdleCallback?: (id: number) => void
    }
    if (typeof w.requestIdleCallback === 'function') {
      idleId = w.requestIdleCallback(() => setBirdReady(true), { timeout: 1500 })
    } else {
      timerId = window.setTimeout(() => setBirdReady(true), 1200)
    }
    return () => {
      document.removeEventListener('click', onPreIdleFeedback, true)
      if (idleId && typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId)
      if (timerId) window.clearTimeout(timerId)
    }
  }, [birdReady])

  useEffect(() => {
    const open = () => {
      const saved = getConsent()
      const def = defaultConsentGranted()
      setAdsDraft(saved?.ads ?? def)
      setAnalyticsDraft(saved?.analytics ?? saved?.ads ?? def)
      setSettingsOpen(true)
    }
    const onClick = (e: MouseEvent) => {
      if (e.target instanceof Element && e.target.closest('[data-cookie-settings]')) {
        e.preventDefault()
        open()
      }
    }
    window.addEventListener(OPEN_EVENT, open)
    document.addEventListener('click', onClick)
    return () => {
      window.removeEventListener(OPEN_EVENT, open)
      document.removeEventListener('click', onClick)
    }
  }, [])

  // Native modal <dialog>: inert background, Esc closes, focus returns to the opener.
  useEffect(() => {
    const d = dialogRef.current
    if (!d) return
    if (settingsOpen && !d.open) d.showModal()
    else if (!settingsOpen && d.open) d.close()
  }, [settingsOpen])

  const decide = (ads: boolean, analytics: boolean) => {
    saveConsent(ads, analytics)
    setSettingsOpen(false)
    setBanner((b) => (b === 'shown' ? 'leaving' : b))
  }

  return (
    <>
      {banner !== 'gone' && (
        <section
          className={banner === 'leaving' ? 'cookie-banner is-leaving' : 'cookie-banner'}
          aria-labelledby={`${id}-bt`}
          aria-describedby={`${id}-bd`}
          aria-hidden={banner === 'leaving' || undefined}
          onAnimationEnd={(e) => e.target === e.currentTarget && banner === 'leaving' && setBanner('gone')}
        >
          <div className="cookie-banner-head">
            <span className="cookie-banner-icon">
              <LockIcon />
            </span>
            <h2 id={`${id}-bt`}>Your letters stay private</h2>
          </div>
          <p id={`${id}-bd`}>
            What you write never leaves this browser. We use cookies only for ads, which keep tackii free. Google
            and its partners may use them to show ads based on your visits. <a href="/privacy">Privacy policy</a>
          </p>
          <div className="cookie-banner-actions">
            <Button tone="ghost" className="pg-btn-outline" onClick={() => decide(false, false)}>
              Reject all
            </Button>
            <Button tone="ghost" className="pg-btn-outline" onClick={openCookieSettings}>
              Settings
            </Button>
            <Button onClick={() => decide(true, true)}>Accept all</Button>
          </div>
        </section>
      )}

      <dialog
        ref={dialogRef}
        className="cookie-dialog"
        aria-labelledby={`${id}-st`}
        aria-describedby={`${id}-sd`}
        onClose={() => setSettingsOpen(false)}
        onClick={(e) => e.target === e.currentTarget && setSettingsOpen(false)}
      >
        {settingsOpen && (
          <div className="cookie-dialog-body">
            <div className="cookie-dialog-head">
              <div>
                <h2 id={`${id}-st`}>Cookie settings</h2>
                <p id={`${id}-sd`}>
                  Your letters and drawings are never stored in cookies or sent anywhere. These settings control
                  analytics and ad personalization.
                </p>
              </div>
              <button type="button" className="cookie-dialog-close" aria-label="Close" onClick={() => setSettingsOpen(false)}>
                <X size={16} aria-hidden="true" />
              </button>
            </div>
            <div className="cookie-dialog-rows">
              <ConsentRow
                title="Necessary"
                text="Remembers your cookie choice and whether you have seen the first-visit tips. Always on."
                checked
                locked
              />
              <ConsentRow
                title="Analytics"
                text="Measures aggregate page visits and tool usage via Google Analytics and PostHog. Your typed words, signatures, and drawings are never sent."
                checked={analyticsDraft}
                onChange={setAnalyticsDraft}
              />
              <ConsentRow
                title="Ads personalization"
                text="Lets Google and its partners use cookies to show ads based on your visits to this and other sites. When off, you still see ads, but they are not personalized."
                checked={adsDraft}
                onChange={setAdsDraft}
              />
            </div>
            <div className="cookie-dialog-actions">
              <Button tone="ghost" className="pg-btn-outline" onClick={() => decide(false, false)}>
                Reject all
              </Button>
              <span className="cookie-dialog-spacer" />
              <Button tone="ghost" className="pg-btn-outline" onClick={() => decide(adsDraft, analyticsDraft)}>
                Save choices
              </Button>
              <Button onClick={() => decide(true, true)}>Accept all</Button>
            </div>
          </div>
        )}
      </dialog>
      {birdReady && (
        <Suspense fallback={null}>
          <LazyPeekingBird initialOpenFeedback={openFeedbackOnMount} />
        </Suspense>
      )}
    </>
  )
}
