import { useEffect, useState, useSyncExternalStore } from 'react'
import { getSaveStatus, subscribeSaveStatus } from '../lib/persistence'
import { CheckIcon } from './icons'

function ago(ms: number) {
  const s = Math.round(ms / 1000)
  if (s < 5) return 'just now'
  if (s < 60) return `${s}s ago`
  const m = Math.round(s / 60)
  if (m < 60) return `${m} min ago`
  return `at ${new Date(Date.now() - ms).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
}

/** "Saved 5s ago" beside the Export button. Everything saves on its own; Cmd/Ctrl+S just does it now. */
export function SaveNote({ collageId }: { collageId: string }) {
  const status = useSyncExternalStore(subscribeSaveStatus, () => getSaveStatus(collageId))
  const [now, setNow] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])

  const text = status.failed
    ? 'Not saved'
    : status.pending > 0
      ? 'Saving…'
      : status.savedAt
        ? `Saved ${ago(Math.max(0, now - status.savedAt))}`
        : 'Saved'
  return (
    <span
      className={`save-note ${status.failed ? 'is-error' : ''}`}
      role="status"
      title={status.failed ? 'This browser would not store the collage (private window or storage full).' : 'Saved in this browser as you go'}
    >
      {status.failed ? null : status.pending > 0 ? <i className="spinner" /> : <CheckIcon width={14} height={14} />}
      {text}
    </span>
  )
}
