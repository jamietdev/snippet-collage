/**
 * Server-side entry, used only at build time: renders each public page to
 * HTML so crawlers that do not run JavaScript still read the full page.
 * tools/prerender.mjs writes the results into dist/.
 */
import { renderToString } from 'react-dom/server'
import { About } from './About'
import { Home } from './Home'
import { Credits } from './Credits'
import { Privacy, Terms } from './Legal'
import { FAQ, PAGES } from './seo'

export { FAQ, PAGES }

const VIEWS = { home: Home, about: About, privacy: Privacy, terms: Terms, credits: Credits } as const

export function render(page: keyof typeof VIEWS) {
  const View = VIEWS[page]
  return renderToString(<View />)
}
