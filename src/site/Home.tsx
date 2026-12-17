import { useEffect } from 'react'
import { EXAMPLES, type Example } from './examples'
import { FAQ, PAGES } from './seo'
import { SiteFooter, SiteHeader } from './SiteChrome'
import { SAMPLE_URL } from '../lib/samples'

function ExampleCard({ example }: { example: Example }) {
  return (
    <figure className={example.wide ? 'example is-wide' : 'example'}>
      <div className="example-art">
        <img src={example.image} alt={example.alt} />
      </div>
      <figcaption>{example.label}</figcaption>
    </figure>
  )
}

export function Home() {
  useEffect(() => {
    document.title = PAGES.home.title
  }, [])

  return (
    <div className="site">
      <SiteHeader />

      <main className="home">
        <section className="hero">
          <h1>Your favorite memories, made into a gift.</h1>
          <p>
            Thoughtful DIY photo gifts for the people you love. Add your photos, everyday moments, and photoshoot
            photos, and Snippet cuts out everyone and arranges them into a collage to print, frame or send. Free, no sign-up, and your photos stay on your device.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary btn-big" href="/canvas">
              Make your own collage
            </a>
            <a className="link-quiet" href={SAMPLE_URL}>
              Try it with sample photos
            </a>
          </div>
        </section>

        <section className="carousel" aria-label="Example collages">
          <div className="carousel-track">
            {/* Shown twice so the strip can loop without a gap; the copy is hidden from screen readers. */}
            {EXAMPLES.map((e) => (
              <ExampleCard key={e.label} example={e} />
            ))}
            <div className="carousel-copy" aria-hidden="true">
              {EXAMPLES.map((e) => (
                <ExampleCard key={e.label} example={e} />
              ))}
            </div>
          </div>
        </section>

        <section className="faq" aria-labelledby="faq-title">
          <h2 id="faq-title">Questions</h2>
          {/* Closed answers are still in the HTML, so crawlers read them all. */}
          {FAQ.map((item) => (
            <details key={item.q}>
              <summary>{item.q}</summary>
              <p>{item.a}</p>
            </details>
          ))}
        </section>
      </main>

      <SiteFooter />
    </div>
  )
}
