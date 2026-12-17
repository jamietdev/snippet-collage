import { useEffect, type ReactNode } from 'react'
import { PAGES } from './seo'
import { ConsentSetting } from './ConsentNote'
import { SiteFooter, SiteHeader } from './SiteChrome'

const UPDATED = '16 December 2026'

export function TextPage({
  title,
  page,
  dated = true,
  children,
}: {
  title: string
  page: keyof typeof PAGES
  /** Show "Last updated" (the legal pages). */
  dated?: boolean
  children: ReactNode
}) {
  useEffect(() => {
    document.title = PAGES[page].title
  }, [page])

  return (
    <div className="site">
      <SiteHeader />
      <main className="text-page">
        <h1>{title}</h1>
        {dated ? <p className="updated">Last updated {UPDATED}</p> : <div className="updated" />}
        {children}
      </main>
      <SiteFooter />
    </div>
  )
}

export function Privacy() {
  return (
    <TextPage title="Privacy" page="privacy">
      <p>Snippet is built so your photos stay with you.</p>

      <h2>Your photos</h2>
      <p>
        Your photos stay on your device. Snippet never uploads or stores them: cutting out, arranging and
        exporting the finished collage all happen in your browser.
      </p>

      <h2>What is saved, and where</h2>
      <p>
        Your collages, their photos and cutouts are saved in this browser&rsquo;s own storage so you can come back to
        them. They are not sent to us. Deleting a collage, or clearing this site&rsquo;s data in your browser, removes
        them for good.
      </p>
      <p>
        Snippet asks your browser to keep this data. Chrome and Firefox usually do; Safari can still clear it after about
        7 days without a visit. Export a collage to keep a copy of your own.
      </p>

      <h2>What we download for you</h2>
      <p>
        The first time you make a collage, your browser downloads the cutout model (about 100 MB) from this site and
        keeps it for next time. No photos are sent.
      </p>

      <h2>Hosting</h2>
      <p>
        The site is served by Cloudflare, which keeps standard request logs (such as IP address and pages requested) to
        run and protect the service.
      </p>

      <h2 id="usage">Usage counts</h2>
      <p>
        To learn which parts of Snippet people use, the site sends anonymous usage counts to PostHog, an analytics
        service: pages visited, how many photos were added, how long cutouts took, which shapes, backgrounds, designs
        and fonts were chosen, and which export size. Never your photos, file names, collage names, the words you type
        or colours you pick by hand.
      </p>
      <p>
        Snippet remembers this device with an anonymous ID, stored in this browser, so return visits can be counted. In
        the EU, the UK and Switzerland it asks first, and stores nothing until you say yes. Anywhere, you can turn it
        off below; then nothing is stored on your device and each visit counts on its own. To tell whether to ask, the
        site checks which country your connection comes from, through Cloudflare; the country is not kept. PostHog is
        told not to keep your IP address.
      </p>
      <ConsentSetting />

      <h2>Accounts and ads</h2>
      <p>There are no accounts or ads. If that changes, this page will say so first.</p>
    </TextPage>
  )
}

export function Terms() {
  return (
    <TextPage title="Terms" page="terms">
      <p>Snippet is a free tool for making photo collages. By using it you agree to these terms.</p>

      <h2>Your photos and collages</h2>
      <p>
        They are yours. We never receive them, so we claim no rights over them. Only use photos you have the right to
        use, and be thoughtful about sharing pictures of other people.
      </p>

      <h2>No guarantees</h2>
      <p>
        Snippet is offered as it is, without warranties. Collages are saved only in your browser, so export anything you
        want to keep. We are not responsible for lost work or for how collages are used.
      </p>

      <h2>Changes</h2>
      <p>We may update these terms. The date at the top shows when they last changed.</p>
    </TextPage>
  )
}
