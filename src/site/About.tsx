import { useState } from 'react'
import { TextPage } from './Legal'
import { FEEDBACK_EMAIL } from './seo'

/** Opens the visitor's email app with their note filled in. */
function IdeaBox() {
  const [text, setText] = useState('')
  if (!FEEDBACK_EMAIL) return null
  const href = `mailto:${FEEDBACK_EMAIL}?subject=${encodeURIComponent('Idea for Snippet')}&body=${encodeURIComponent(text)}`
  return (
    <section className="idea-box" aria-labelledby="idea-title">
      <h2 id="idea-title">Send an idea</h2>
      <p>A feature you want, something that broke, a collage you made: all of it helps decide what comes next.</p>
      <textarea
        value={text}
        onChange={(e) => setText(e.target.value)}
        rows={5}
        placeholder="I wish Snippet could…"
        aria-label="Your idea"
      />
      <a className={`btn btn-primary ${text.trim() ? '' : 'is-disabled'}`} href={text.trim() ? href : undefined} aria-disabled={!text.trim()}>
        Send
      </a>
    </section>
  )
}

export function About() {
  return (
    <TextPage title="About Snippet" page="about" dated={false}>
      <p>
        Snippet is a free photo collage maker for gifts. Add photos of your people and Snippet cuts out everyone,
        arranges them on a background, and gets the collage ready to print, frame or send, in about five minutes.
      </p>

      <h2>Why it exists</h2>
      {/* The founder's own story goes here. */}
      <p>
        A printed collage of the people you love is one of the best gifts there is, and making one used to mean an
        evening with scissors or a fiddly editing app. Snippet does the cutting and arranging, so your time goes into
        choosing the photos.
      </p>

      <h2>How it works</h2>
      <p>
        Add photos from your phone or computer, iPhone HEIC photos included. A cutout model runs in your browser and
        traces each person, then Snippet lays everyone out to fill the shape you picked. From there you can move, resize
        and restack anyone, add a white or coloured sticker outline, pick a background or upload your own, add
        designs, and touch up any cutout by hand.
      </p>
      <p>
        Export at screen size for a phone wallpaper or Instagram story, or at print size: 6 × 8, any custom size in
        inches or centimetres, ready for a home printer or a photo print shop.
      </p>

      <h2>What people make with it</h2>
      <p>
        Birthday and anniversary prints, Valentine&rsquo;s and Galentine&rsquo;s cards, Christmas presents for
        grandparents, a gift for a best friend, a team or class photo, a collage of the family pets.
      </p>

      <h2>Your photos stay yours</h2>
      <p>
        Your photos stay on your device: Snippet never uploads or stores them. Cutting out, arranging and saving all
        happen in your browser, and there are no accounts or
        ads. Snippet counts visits anonymously to learn what people use; the <a href="/privacy">privacy page</a> has the
        details.
      </p>

      <IdeaBox />
    </TextPage>
  )
}
