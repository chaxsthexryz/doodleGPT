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
  captureException: (error: unknown, props?: Props) => void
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

/** Error messages can quote what someone typed, a file name or a share link, so those parts are cut out. */
function cleanText(text: string): string {
  return text
    .replace(/\b(?:data|blob):(?=\S).*$/s, '[url]')
    .replace(/(https?:\/\/[^\s?#]+)[?#]\S*/g, '$1')
    .replace(/[?#][\w.%-]+=\S*/g, '')
    // First quote to last, or to the end if it never closes. An apostrophe inside a word does not open one.
    .replace(/["\u201c`].*(?:["\u201d`]|$)|(?<![A-Za-z])['\u2018](?:.*['\u2019](?![A-Za-z])|.*$)/gs, '[text]')
    .slice(0, 200)
}

function scrub(value: unknown, key: string): unknown {
  if (typeof value === 'string') {
    if (key !== 'filename') return cleanText(value)
    return /^(data|blob):/.test(value) ? '[url]' : value.replace(/[?#].*$/s, '')
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item, key))
  if (!value || typeof value !== 'object') return value
  return Object.fromEntries(
    Object.entries(value)
      .filter(([k]) => !/^(pre_context|post_context|context_line|vars|\$exception_steps)$/.test(k))
      .map(([k, v]) => [k, scrub(v, k)]),
  )
}

const OWN_SCRIPT = /^https:\/\/(www\.)?tackii\.com\/[^?#]*\.m?js$/
const MAX_ERRORS = 10
type Exception = { type?: string; value?: string; stacktrace?: { frames?: { filename?: string; lineno?: number; colno?: number }[] } }

/** Cleans one error report, or returns null to drop it: not from our scripts, harmless, repeated or one too many. */
export function cleanException(props: Props, sent: Set<string>): Props | null {
  const out = Object.fromEntries(
    Object.entries(props)
      .filter(([k]) => k !== '$exception_steps')
      .map(([k, v]) => [k, k.startsWith('$exception') ? scrub(v, k) : v]),
  )
  const list = (out.$exception_list ?? []) as Exception[]
  const frames = list.flatMap((e) => e.stacktrace?.frames ?? [])
  // error_name marks a failure we reported ourselves through trackError.
  if (!props.error_name && !frames.some((f) => OWN_SCRIPT.test(f.filename ?? ''))) return null
  if (list.some((e) => e.value?.includes('ResizeObserver loop'))) return null
  const top = frames[frames.length - 1]
  const id = [list[0]?.type, list[0]?.value, top?.filename, top?.lineno, top?.colno].join('|')
  if (sent.has(id) || sent.size >= MAX_ERRORS) return null
  sent.add(id)
  return out
}

const sentErrors = new Set<string>()

/** Failures from before PostHog finished loading, such as a model that fails as the page opens. */
let waiting: [unknown, Props][] = []

/** Reports a failure the app caught, so the browser never sees it. Does nothing without consent. */
export function trackError(name: string, error: unknown) {
  if (!wanted) return
  const props = { error_name: name, tool: window.location.pathname }
  const ph = client()
  if (ph?.__loaded) ph.captureException(error, props)
  else if (waiting.length < MAX_ERRORS) waiting.push([error, props])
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
      // Set here, so it does not wait for the project setting that advanced_disable_flags never fetches.
      capture_exceptions: { capture_unhandled_errors: true, capture_unhandled_rejections: true, capture_console_errors: false },
      capture_performance: false,
      disable_session_recording: true,
      disable_surveys: true,
      advanced_disable_flags: true,
      capture_pageview: true,
      capture_pageleave: true,
      disable_capture_url_hashes: true,
      before_send: (event: { event?: string; properties?: Props; $set?: Props; $set_once?: Props } | null) => {
        if (!event) return null
        let properties = event.properties && cleanProps(event.properties)
        if (event.event === '$exception') {
          const cleaned = cleanException(properties ?? {}, sentErrors)
          if (!cleaned) return null
          properties = cleaned
        }
        return {
          ...event,
          ...(properties && { properties }),
          ...(event.$set && { $set: cleanProps(event.$set) }),
          ...(event.$set_once && { $set_once: cleanProps(event.$set_once) }),
        }
      },
    })
    apply()
    for (const [error, props] of waiting) client()?.captureException(error, props)
    waiting = []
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
