// Turns the built app into one real HTML file per public page, with its own
// title, description, share tags and structured data, plus robots.txt and
// sitemap.xml. Runs after `vite build` and the SSR build of
// src/site/prerender.tsx (see "build" in package.json).
//
// Absolute addresses for the canonical links, share tags and sitemap use
// https://snippetcollage.com. Set SITE_URL to build for another address (for
// example a test deploy), or SITE_URL= (empty) to leave them out.

import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const dist = join(root, 'dist')
const ssr = join(root, 'dist-ssr')

const { render, PAGES, FAQ } = await import(pathToFileURL(join(ssr, 'prerender.js')).href)
const site = (process.env.SITE_URL ?? 'https://snippetcollage.com').replace(/\/+$/, '')
if (!site) console.warn('[prerender] SITE_URL is empty: canonical links, share URLs and the sitemap are left out.')

// The template's own fallback description is replaced by each page's.
const template = (await readFile(join(dist, 'index.html'), 'utf8')).replace(/\s*<meta name="description"[^>]*>/, '')
if (!template.includes('<title>Snippet</title>') || !template.includes('<div id="root"></div>')) {
  throw new Error('[prerender] index.html no longer has the <title> or root div this script replaces.')
}

// Describes public/share.jpg.
const SHARE_ALT =
  'Two photo collages made with Snippet: a couple with their shih tzu, and a family with baby twins, with the people cut out and arranged'

const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
// JSON inside <script> must not be able to close the tag.
const json = (data) => JSON.stringify(data).replace(/</g, '\\u003c')

function head(page, structured = []) {
  const url = site ? site + (page.path === '/' ? '/' : page.path) : null
  const tags = [
    `<title>${esc(page.title)}</title>`,
    `<meta name="description" content="${esc(page.description)}" />`,
    page.noindex ? '<meta name="robots" content="noindex" />' : '',
    url ? `<link rel="canonical" href="${url}" />` : '',
    '<meta property="og:type" content="website" />',
    '<meta property="og:site_name" content="Snippet" />',
    `<meta property="og:title" content="${esc(page.title)}" />`,
    `<meta property="og:description" content="${esc(page.description)}" />`,
    url ? `<meta property="og:url" content="${url}" />` : '',
    // public/share.jpg, made by tools/make-share-images.py. Share previews need an absolute address.
    site ? `<meta property="og:image" content="${site}/share.jpg" />` : '',
    site ? '<meta property="og:image:type" content="image/jpeg" />' : '',
    site ? '<meta property="og:image:width" content="1200" />' : '',
    site ? '<meta property="og:image:height" content="630" />' : '',
    site ? `<meta property="og:image:alt" content="${esc(SHARE_ALT)}" />` : '',
    `<meta name="twitter:card" content="${site ? 'summary_large_image' : 'summary'}" />`,
    ...structured.map((data) => `<script type="application/ld+json">${json(data)}</script>`),
  ]
  return tags.filter(Boolean).join('\n    ')
}

function page(meta, body = '', structured = []) {
  // Functions, not strings, as replacements: page text containing $& or $' stays as written.
  return template.replace('<title>Snippet</title>', () => head(meta, structured)).replace('<div id="root"></div>', () => `<div id="root">${body}</div>`)
}

async function write(path, html) {
  const file = path === '/' ? join(dist, 'index.html') : join(dist, path.slice(1), 'index.html')
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, html)
}

const app = {
  '@context': 'https://schema.org',
  '@type': 'WebApplication',
  name: 'Snippet',
  ...(site ? { url: site + '/' } : {}),
  description: PAGES.home.description,
  applicationCategory: 'MultimediaApplication',
  operatingSystem: 'Any (runs in a web browser)',
  browserRequirements: 'A current web browser',
  isAccessibleForFree: true,
  offers: { '@type': 'Offer', price: '0', priceCurrency: 'USD' },
}
const faq = {
  '@context': 'https://schema.org',
  '@type': 'FAQPage',
  mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
}

// The editor page has no text of its own; its HTML is the bare app.
await write(PAGES.canvas.path, page(PAGES.canvas))
await write(PAGES.about.path, page(PAGES.about, render('about')))
await write(PAGES.privacy.path, page(PAGES.privacy, render('privacy')))
await write(PAGES.terms.path, page(PAGES.terms, render('terms')))
await write(PAGES.credits.path, page(PAGES.credits, render('credits')))
// Last: the home page overwrites the template the others were built from.
await write(PAGES.home.path, page(PAGES.home, render('home'), [app, faq]))

const listed = [PAGES.home, PAGES.about, PAGES.privacy, PAGES.terms, PAGES.credits]
const robots = ['# Search engines and AI assistants are welcome.', 'User-agent: *', 'Allow: /', site ? `\nSitemap: ${site}/sitemap.xml` : '']
await writeFile(join(dist, 'robots.txt'), robots.filter(Boolean).join('\n') + '\n')
if (site) {
  const today = new Date().toISOString().slice(0, 10)
  const urls = listed.map((p) => `  <url><loc>${site}${p.path === '/' ? '/' : p.path}</loc><lastmod>${today}</lastmod></url>`)
  await writeFile(
    join(dist, 'sitemap.xml'),
    `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`,
  )
}

await rm(ssr, { recursive: true, force: true })
console.log(`[prerender] wrote ${listed.length + 1} pages${site ? ', robots.txt and sitemap.xml' : ' and robots.txt'}`)
