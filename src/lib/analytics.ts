/**
 * Anonymous usage counts, sent to PostHog.
 *
 * Never sent: photos, thumbnails, file names, collage names, typed text or
 * colours picked by hand. Only choices from the app's own lists, counts and
 * timings.
 *
 * Runs only on the live site. Until someone allows it, nothing is stored on
 * their device (PostHog's cookieless mode, which must also be switched on in
 * the PostHog project). Once they allow it, an anonymous ID in localStorage
 * lets return visits be counted.
 *
 * Your own visits: open the site once with ?notrack to stop counting this
 * browser, or ?track to count it again.
 */

import type { PostHog } from 'posthog-js'

/** The PostHog project API key (phc_…). Empty turns analytics off. */
const KEY = 'phc_bSQhXqWOsNyv5eCTvjSL6mA6DDjcrJqVvMnA5Iucike'
/** https://us.i.posthog.com or https://eu.i.posthog.com, matching the project's region. */
const HOST = 'https://us.i.posthog.com'
const LIVE_HOSTS = ['snippetcollage.com', 'www.snippetcollage.com']

/** The visitor's answer to "remember this device": 'yes' or 'no'. */
const CHOICE_KEY = 'snippet.analytics'
const IGNORE_KEY = 'snippet.notrack'

type Value = string | number | boolean | undefined
export type Props = Record<string, Value>

/** An address cut down to its origin and path: query strings and fragments can carry other sites' data. */
function bare(url: unknown) {
  if (typeof url !== 'string' || !url.includes('://')) return url
  try {
    const u = new URL(url)
    return u.origin + u.pathname
  } catch {
    return undefined
  }
}

let posthog: PostHog | null = null
let started = false
const waiting: [string, Props | undefined][] = []

function store(): Storage | null {
  try {
    return localStorage
  } catch {
    return null
  }
}

let active: boolean | undefined
/** True on the live site, with a key, unless this browser was set to ?notrack. */
export function analyticsActive() {
  if (active !== undefined) return active
  if (!KEY || typeof window === 'undefined') return (active = false)
  const params = new URLSearchParams(location.search)
  if (params.has('notrack')) store()?.setItem(IGNORE_KEY, '1')
  if (params.has('track')) store()?.removeItem(IGNORE_KEY)
  return (active = LIVE_HOSTS.includes(location.hostname) && !store()?.getItem(IGNORE_KEY))
}

export type Choice = 'yes' | 'no' | null

export function analyticsChoice(): Choice {
  const value = store()?.getItem(CHOICE_KEY)
  return value === 'yes' || value === 'no' ? value : null
}

function applyChoice(ph: PostHog, choice: Choice) {
  const status = ph.get_explicit_consent_status()
  if (choice === 'yes' && status !== 'granted') ph.opt_in_capturing({ captureEventName: false })
  if (choice === 'no' && status !== 'denied') ph.opt_out_capturing()
}

const choiceListeners = new Set<() => void>()
/** For useSyncExternalStore: the consent note and the privacy page stay in step. */
export function subscribeAnalyticsChoice(listener: () => void) {
  choiceListeners.add(listener)
  return () => choiceListeners.delete(listener)
}

export function setAnalyticsChoice(choice: 'yes' | 'no') {
  store()?.setItem(CHOICE_KEY, choice)
  if (posthog) applyChoice(posthog, choice)
  for (const listener of choiceListeners) listener()
}

/** Loads PostHog after the page, so it never slows the first paint. */
export function startAnalytics() {
  if (started || !analyticsActive()) return
  started = true
  void import('posthog-js/no-external').then(({ default: ph }) => {
    ph.init(KEY, {
      api_host: HOST,
      before_send: (event) => {
        const p = event?.properties
        if (p) {
          for (const key of ['$current_url', '$referrer', '$initial_referrer', '$initial_current_url']) if (key in p) p[key] = bare(p[key])
          if (p.$set_once) for (const key of ['$initial_referrer', '$initial_current_url']) if (key in p.$set_once) p.$set_once[key] = bare(p.$set_once[key])
        }
        return event
      },
      persistence: 'localStorage',
      // No choice yet, or "no": counted without storing anything on the device.
      cookieless_mode: 'on_reject',
      opt_out_capturing_by_default: true,
      person_profiles: 'identified_only',
      capture_pageview: true,
      capture_pageleave: false,
      // Off: these could pick up photos, file names or collage titles.
      autocapture: false,
      disable_session_recording: true,
      capture_heatmaps: false,
      capture_dead_clicks: false,
      rageclick: false,
      // Off: nothing here uses them.
      disable_surveys: true,
      disable_product_tours: true,
      disable_conversations: true,
      disable_web_experiments: true,
      advanced_disable_flags: true,
      capture_exceptions: false,
      capture_performance: false,
      disable_external_dependency_loading: true,
    })
    applyChoice(ph, analyticsChoice())
    posthog = ph
    for (const [event, props] of waiting.splice(0)) ph.capture(event, props)
  })
}

export function track(event: string, props?: Props) {
  if (!analyticsActive()) return
  if (posthog) posthog.capture(event, props)
  else waiting.push([event, props])
}

/** One `feature_used` for a single action (new collage, text added, bring to front). */
export function trackAction(feature: string, value?: Value) {
  track('feature_used', { feature, value })
}

const featureTimers = new Map<string, ReturnType<typeof setTimeout>>()
/**
 * One `feature_used` for a setting that changes continuously (a slider or
 * colour drag, a run of shuffles): repeats within a moment are sent once, with
 * the last value. A change in the last moment before the tab closes is lost.
 */
export function trackFeature(feature: string, value?: Value) {
  if (!analyticsActive()) return
  clearTimeout(featureTimers.get(feature))
  featureTimers.set(
    feature,
    setTimeout(() => {
      featureTimers.delete(feature)
      track('feature_used', { feature, value })
    }, 1200),
  )
}

let edited = false
/** The first hand edit of the page visit: drag, pinch, rotate, shuffle, touch up. */
export function trackFirstEdit(how: string) {
  if (edited) return
  edited = true
  track('collage_edited', { how })
}

/**
 * A short reason for a failure: the error's name and the first line of its
 * message, cut to 120 characters. Never the stack, which carries file paths.
 */
export function errorReason(error: unknown) {
  if (!(error instanceof Error)) return 'Unknown'
  const line = error.message.split('\n')[0].trim()
  return (line ? `${error.name}: ${line}` : error.name).slice(0, 120)
}
