/**
 * What search engines and AI assistants read about each page: titles,
 * descriptions and the homepage questions. The build turns these into real
 * HTML (tools/prerender.mjs); the pages use the same text, so the two never
 * drift apart.
 */

export interface PageMeta {
  path: string
  title: string
  description: string
  /** Kept out of search results (the editor has no text of its own). */
  noindex?: boolean
}

export const PAGES: Record<'home' | 'canvas' | 'about' | 'privacy' | 'terms' | 'credits', PageMeta> = {
  home: {
    path: '/',
    title: 'Snippet: an easy DIY photo collage gift in 5 minutes, free',
    description:
      'An easy DIY photo collage gift in about 5 minutes: Snippet cuts out everyone in your photos and arranges them. Free, no sign-up, photos stay on your device.',
  },
  canvas: {
    path: '/canvas',
    title: 'Make your own collage · Snippet',
    description: 'Add photos and Snippet cuts out everyone and arranges them into a collage you can print or share.',
    noindex: true,
  },
  about: {
    path: '/about',
    title: 'About · Snippet, the free cutout photo collage maker',
    description:
      'Snippet cuts out everyone in your photos and arranges them into a collage gift in about 5 minutes. Free, no sign-up, in your browser.',
  },
  privacy: {
    path: '/privacy',
    title: 'Privacy · Snippet',
    description: 'Your photos stay on your device. Snippet never uploads or stores them.',
  },
  terms: {
    path: '/terms',
    title: 'Terms · Snippet',
    description: 'The terms for using Snippet, the free cutout photo collage maker.',
  },
  credits: {
    path: '/credits',
    title: 'Credits · Snippet',
    description: 'The open-source software and fonts Snippet is built with, and where to get its source code.',
  },
}

/** Answers lead with the answer: assistants quote the first sentence. */
export const FAQ: { q: string; a: string }[] = [
  {
    q: 'Is Snippet free?',
    a: 'Yes. Snippet is free to use, with no sign-up and no account.',
  },
  {
    q: 'Are my photos uploaded?',
    a: 'No. Your photos stay on your device, and Snippet never uploads or stores them. Cutting out, arranging and saving the collage all happen in your browser.',
  },
  {
    q: 'How long does it take to make a collage?',
    a: 'About five minutes. Snippet cuts out each person in a few seconds and the collage is arranged for you, so most of the time goes into picking photos and a background. That makes it a good last-minute gift: export it and print it at home or at a photo shop the same day.',
  },
  {
    q: 'What can I make with it?',
    a: 'Photo collages of your people, ready to give: a print or card for a birthday, anniversary, Valentine’s Day or Christmas, a gift for a best friend, or a picture for your phone or Instagram story.',
  },
  {
    q: 'Can I print my collage?',
    a: 'Yes! Export your image and then print it at home or at any photo print shop.',
  },
  {
    q: 'Does it work on a phone?',
    a: 'Yes. Snippet runs in the browser on phones, tablets and computers, and it opens iPhone HEIC photos.',
  },
  {
    q: 'Where are my collages saved?',
    a: 'In your browser, on this device only, and it saves as you go. Safari can clear a site’s saved data after about 7 days without a visit, so save a collage file of anything you want to keep.',
  },
  {
    q: 'Can I save my progress and finish later?',
    a: 'Yes. Your collage saves in this browser as you go. To keep a copy, or to carry on on another device, save it as a collage file: choose Save file in your collages list, or "save a collage file" under Export. It keeps your photos, cutouts and layout, unchanged. To pick up where you left off, choose Open file, or drop the file onto Snippet. It opens as a new collage you can keep editing.',
  },
]

/**
 * Where feedback goes: "Send an idea" on the About page and the "Send
 * feedback" links in the editor and the footer (they open the visitor's
 * email app). Empty hides them all. The site has no server, so it cannot
 * store messages itself; mail to this address is forwarded by Cloudflare
 * Email Routing.
 */
export const FEEDBACK_EMAIL = 'hello@snippetcollage.com'

/** A mailto: link to FEEDBACK_EMAIL with the subject filled in. */
export const FEEDBACK_URL = FEEDBACK_EMAIL ? `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Feedback on Snippet')}` : ''

/**
 * Where Snippet's own source code lives (the AGPL asks that every user can get
 * it). Shown as "Source code" in the footer, the collage drawer and on Credits.
 * Empty hides those links.
 */
export const SOURCE_URL = 'https://github.com/jamietdev/snippet-collage'
