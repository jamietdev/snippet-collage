import { useEffect, useSyncExternalStore } from 'react'
import {
  analyticsActive,
  analyticsChoice,
  analyticsMustAsk,
  setAnalyticsChoice,
  startAnalytics,
  subscribeAnalyticsChoice,
} from '../lib/analytics'

const noChoice = () => null
/** The visitor's answer, shared by the note and the privacy page; null while unanswered or during prerender. */
function useChoice() {
  return useSyncExternalStore(subscribeAnalyticsChoice, analyticsChoice, noChoice)
}

/**
 * Asks once whether Snippet may remember this device with an anonymous ID.
 * Shown only where analytics runs (the live site), only where consent is
 * needed (the EU, EEA, UK and Switzerland), and only until answered.
 */
export function ConsentNote() {
  const choice = useChoice()
  useEffect(() => startAnalytics(), [])

  if (!analyticsActive() || choice !== null || !analyticsMustAsk()) return null
  const answer = setAnalyticsChoice
  return (
    <aside className="consent-note" aria-label="Usage counts">
      <p>
        Can Snippet remember this device with an anonymous ID? It helps count return visits. Your photos are never
        sent. <a href="/privacy#usage">More</a>
      </p>
      <div className="consent-actions">
        <button className="link-btn" onClick={() => answer('no')}>
          No thanks
        </button>
        <button className="btn btn-primary" onClick={() => answer('yes')}>
          Allow
        </button>
      </div>
    </aside>
  )
}

/** The same choice on the privacy page, so it can be changed later. */
export function ConsentSetting() {
  const choice = useChoice()

  if (!analyticsActive()) return null
  return (
    <p className="consent-setting">
      {choice === 'yes' ? 'This device is remembered with an anonymous ID. ' : 'This device is not remembered. '}
      {choice === 'yes' ? (
        <button className="link-btn" onClick={() => setAnalyticsChoice('no')}>
          Stop remembering it
        </button>
      ) : (
        <button className="link-btn" onClick={() => setAnalyticsChoice('yes')}>
          Remember it
        </button>
      )}
    </p>
  )
}
