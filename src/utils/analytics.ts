/**
 * PostHog visit counts for tackii.com. The privacy page promises that nothing people type or draw is sent, so
 * click capture and recordings stay off, and every address loses its ?query and #hash (they can hold a whole letter).
 * Only send fixed names from here ("Casual", "png"), never text, prompts, file names or titles.
 */
import { useEffect, useRef } from 'react'

/** Public, write-only project key: it can add events, never read them. */
const PROJECT_KEY = 'phc_rWWofQdJasBNodpGe8SGuqmVSyv2oXBimedNL6BKdpHw'
const API_HOST = 'https://us.i.posthog.com'

type Props = Record<string, unknown>
interface PostHog {
  init: (key: string, config: Props) => void
  capture: (event: string, props?: Props) => void
  set_config: (config: Props) => void
  opt_in_capturing: (options: Props) => void
  opt_out_capturing: () => void
  has_opted_out_capturing: () => boolean
  get_distinct_id: () => string
  __loaded?: boolean
}
const client = () => (window as unknown as { posthog?: PostHog }).posthog

/** Drops query and hash from every address and removes the page title, which can be a letter's name. */
export function cleanProps(props: Props): Props {
  const out: Props = {}
  for (const [key, value] of Object.entries(props)) {
    if (key === 'title' || key === '$title') continue
    out[key] =
      typeof value === 'string' && /^https?:\/\//.test(value)
        ? value.replace(/[?#].*$/s, '')
        : value && typeof value === 'object' && !Array.isArray(value)
          ? cleanProps(value as Props)
          : value
  }
  return out
}

let wanted = false
let loading = false

function apply() {
  const ph = client()
  if (!ph) return
  if (!wanted) {
    ph.opt_out_capturing()
    ph.set_config({ disable_persistence: true })
  } else {
    ph.set_config({ disable_persistence: false })
    if (ph.has_opted_out_capturing()) ph.opt_in_capturing({ captureEventName: false })
  }
}

/** Follows the visitor's Analytics choice. Nothing is downloaded from PostHog until they allow it. */
export function setAnalytics(allowed: boolean) {
  wanted = allowed
  // Local previews and *.pages.dev copies would mix test visits into the real numbers.
  if (!/^(www\.)?tackii\.com$/.test(window.location.hostname)) return
  if (loading) {
    apply()
    return
  }
  if (!allowed) return
  loading = true
  const script = document.createElement('script')
  script.async = true
  script.src = 'https://us-assets.i.posthog.com/static/array.js'
  script.onload = () => {
    if (!wanted) {
      loading = false
      return
    }
    client()?.init(PROJECT_KEY, {
      api_host: API_HOST,
      autocapture: false,
      rageclick: false,
      capture_dead_clicks: false,
      capture_heatmaps: false,
      capture_exceptions: false,
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      capture_pageview: true,
      capture_pageleave: true,
      disable_capture_url_hashes: true,
      before_send: (event: { properties?: Props; $set?: Props; $set_once?: Props } | null) =>
        event && {
          ...event,
          ...(event.properties && { properties: cleanProps(event.properties) }),
          ...(event.$set && { $set: cleanProps(event.$set) }),
          ...(event.$set_once && { $set_once: cleanProps(event.$set_once) }),
        },
    })
    apply()
    window.addEventListener('tackii:export-complete', (e) => trackExport((e as CustomEvent<string | null>).detail ?? 'file'))
    document.addEventListener('input', (e) => {
      if ((e.target as Element | null)?.matches?.('.ed-card textarea, .ed-card input[type="text"]')) trackFeature('typing')
    })
  }
  document.head.appendChild(script)
}

function track(event: string, props: Props) {
  const ph = client()
  if (ph?.__loaded) ph.capture(event, { tool: window.location.pathname, ...props })
}

/** False while a saved draft is being restored: those changes are not the visitor's choices. */
const visitorActed = () => navigator.userActivation?.hasBeenActive ?? true

const usedFeatures = new Set<string>()
/** Counts a feature once per visit to a tool. */
export function trackFeature(feature: string) {
  if (usedFeatures.has(feature) || !client()?.__loaded || !visitorActed()) return
  usedFeatures.add(feature)
  track('feature_used', { feature })
}

type Choices = Record<string, string>
let onScreen: Choices = {}
const lastExport = { format: '', at: 0 }

/** Counts a download or copy, with the style it was made in. A multi-page PNG saves many files but counts once. */
export function trackExport(format: string, extra: Choices = {}) {
  const now = Date.now()
  const repeat = lastExport.format === format && now - lastExport.at < 3000
  lastExport.format = format
  lastExport.at = now
  if (!repeat) track('file_downloaded', { ...onScreen, ...extra, format })
}

/** Counts which hand, pen, ink or paper a visitor settles on. `page` changes when another page's style is shown. */
export function useToolChoices(choices: Choices, page = '', active = true) {
  const seen = useRef<{ choices: Choices; page: string } | null>(null)
  const key = JSON.stringify(choices)
  useEffect(() => {
    if (!active) return
    const now: Choices = JSON.parse(key)
    onScreen = now
    const before = seen.current
    if (!before || before.page !== page || !visitorActed()) {
      seen.current = { choices: now, page }
      return
    }
    // Wait until they stop trying options, so browsing ten hands counts only the one they keep.
    const timer = window.setTimeout(() => {
      seen.current = { choices: now, page }
      for (const [kind, value] of Object.entries(now)) if (before.choices[kind] !== value) track('style_picked', { kind, value })
    }, 1500)
    return () => window.clearTimeout(timer)
  }, [key, page, active])
}

/**
 * Sends a visitor's own feedback note. It goes out whatever the Analytics choice is, because they pressed Submit;
 * without that choice it carries a random id and no location.
 * shortcut: ad blockers can stop this request, move it behind a tackii.com address if many notes fail.
 */
export async function sendFeedback(mood: string, message: string): Promise<boolean> {
  const ph = client()
  const known = wanted && ph?.__loaded
  try {
    const res = await fetch(`${API_HOST}/i/v0/e/`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(10000),
      body: JSON.stringify({
        api_key: PROJECT_KEY,
        event: 'feedback_submitted',
        distinct_id: known ? ph.get_distinct_id() : crypto.randomUUID(),
        properties: {
          mood: mood || 'note',
          message,
          tool: window.location.pathname,
          site: window.location.hostname,
          $process_person_profile: false,
          $geoip_disable: true,
        },
      }),
    })
    return res.ok
  } catch {
    return false
  }
}
