import { useRef } from 'react'
import type { CollageMeta } from '../lib/collages'
import { FEEDBACK_URL, SOURCE_URL } from '../site/seo'
import { PlusIcon, SidebarIcon, TrashIcon } from './icons'

function when(time: number) {
  const days = Math.floor((Date.now() - time) / 86_400_000)
  if (days < 1) return 'Today'
  if (days < 2) return 'Yesterday'
  if (days < 7) return `${days} days ago`
  return new Date(time).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })
}

/** Safari (Mac, iPhone, iPad) clears a site's saved data after about 7 days without a visit. */
const IS_SAFARI = typeof navigator !== 'undefined' && /^((?!chrome|chromium|android|crios|fxios|edgios|edg\/).)*safari/i.test(navigator.userAgent)

interface Props {
  collages: CollageMeta[]
  currentId: string
  onOpen(id: string): void
  onCreate(): void
  onDelete(id: string): void
  /** Downloads the open collage as a collage file. */
  onSaveFile(): void
  /** Adds a collage file as a new collage. */
  onOpenFile(file: File): void
  /** How the last save or open went. */
  fileNote: { text: string; error?: boolean } | null
  onClose(): void
}

export function Sidebar({ collages, currentId, onOpen, onCreate, onDelete, onSaveFile, onOpenFile, fileNote, onClose }: Props) {
  const fileInput = useRef<HTMLInputElement>(null)
  // Most recently changed first, like a chat list.
  const sorted = [...collages].sort((a, b) => b.updatedAt - a.updatedAt)
  return (
    <nav className="sidebar" aria-label="Your collages">
      <div className="sidebar-head">
        <div className="brand">
          <span>snippet</span>
        </div>
        <button className="icon-btn" onClick={onClose} aria-label="Hide your collages" title="Hide your collages">
          <SidebarIcon />
        </button>
      </div>

      <button className="new-collage" onClick={onCreate}>
        <PlusIcon />
        New collage
      </button>

      <h2 className="sidebar-label">Your collages</h2>
      <ul className="collage-list">
        {sorted.map((collage) => (
          <li key={collage.id} className={collage.id === currentId ? 'is-current' : ''}>
            <button
              className="collage-open"
              onClick={() => onOpen(collage.id)}
              aria-current={collage.id === currentId ? 'page' : undefined}
            >
              {collage.thumb ? (
                <img src={collage.thumb} alt="" />
              ) : (
                <span className="collage-blank" />
              )}
              <span className="collage-text">
                <strong>{collage.name || 'Untitled collage'}</strong>
                <small>{when(collage.updatedAt)}</small>
              </span>
            </button>
            <button
              className="icon-btn sm collage-delete"
              onClick={() => onDelete(collage.id)}
              aria-label={`Delete ${collage.name}`}
              title="Delete"
            >
              <TrashIcon width={15} height={15} />
            </button>
          </li>
        ))}
      </ul>
      <div className="sidebar-foot">
        <div className="file-actions">
          <button className="link-btn" onClick={onSaveFile} title="Download this collage, photos and all, as one file">
            Save file
          </button>
          <button className="link-btn" onClick={() => fileInput.current?.click()} title="Open a saved collage file as a new collage">
            Open file
          </button>
          <input
            ref={fileInput}
            type="file"
            hidden
            onChange={(e) => {
              const file = e.target.files?.[0]
              e.target.value = ''
              if (file) onOpenFile(file)
            }}
          />
        </div>
        <p className={`hint ${fileNote?.error ? 'is-error' : ''}`} role="status">
          {fileNote?.text ?? (
            <>
              Kept in this browser only. Save a file to back it up or move it to another device.
              {IS_SAFARI && ' Safari may clear it after 7 days away.'}
            </>
          )}
        </p>
        <p className="sidebar-credits">
          {FEEDBACK_URL && <a href={FEEDBACK_URL}>Send feedback</a>}
          <a href="/credits">Credits</a>
          {SOURCE_URL && <a href={SOURCE_URL}>Source code</a>}
        </p>
      </div>
    </nav>
  )
}
