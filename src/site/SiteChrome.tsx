/** Header and footer shared by the homepage and the plain text pages. */

import { useState } from 'react'
import { FEEDBACK_URL, SOURCE_URL } from './seo'

/** True once this browser has a collage with something on it. */
function hasSavedCollages() {
  try {
    // Key named before the app was renamed; kept so saved collages still show.
    const saved = JSON.parse(localStorage.getItem('posy.collages') ?? 'null') as { list?: { thumb?: string }[] } | null
    return Boolean(saved?.list?.some((c) => c.thumb))
  } catch {
    return false
  }
}

const YEAR = new Date().getFullYear()

export function SiteHeader() {
  // The client renders fresh over the pre-built HTML, so storage can be read at once (prerender has none).
  const [returning] = useState(hasSavedCollages)

  return (
    <header className="site-header">
      <a className="wordmark" href="/">
        <img className="wordmark-logo" src="/favicon.svg" alt="" width="24" height="24" />
        Snippet
      </a>
      <a className="link-quiet" href="/canvas">
        {returning ? 'Your collages' : 'Make your own collage'}
      </a>
    </header>
  )
}

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <span>
        © {YEAR} Snippet
        {SOURCE_URL && (
          <a className="footer-source" href={SOURCE_URL}>
            Source code
          </a>
        )}
      </span>
      <nav aria-label="About Snippet">
        <a href="/canvas">Make your own collage</a>
        <a href="/about">About</a>
        <a href="/privacy">Privacy</a>
        <a href="/terms">Terms</a>
        <a href="/credits">Credits</a>
        {FEEDBACK_URL && <a href={FEEDBACK_URL}>Send feedback</a>}
      </nav>
    </footer>
  )
}
