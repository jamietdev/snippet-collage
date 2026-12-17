import { TextPage } from './Legal'
import { SOURCE_URL } from './seo'

interface Credit {
  name: string
  url: string
  what: string
  licence: string
}

const SOFTWARE: Credit[] = [
  {
    name: 'IMG.LY background removal',
    url: 'https://github.com/imgly/background-removal-js',
    what: 'The cutout model that finds the people in your photos',
    licence: 'AGPL-3.0',
  },
  {
    name: 'ONNX Runtime Web',
    url: 'https://github.com/microsoft/onnxruntime',
    what: 'Runs the cutout model in your browser',
    licence: 'MIT',
  },
  {
    name: 'libheif',
    url: 'https://github.com/strukturag/libheif',
    what: 'Opens iPhone HEIC photos (through libheif-js)',
    licence: 'LGPL-3.0',
  },
  { name: 'Konva', url: 'https://konvajs.org', what: 'Draws the collage', licence: 'MIT' },
  { name: 'React', url: 'https://react.dev', what: 'Builds the pages and the editor', licence: 'MIT' },
]

const FONTS = ['Figtree', 'Caveat', 'Fraunces', 'Playfair Display', 'Bebas Neue', 'Instrument Serif', 'Pacifico', 'Space Mono']

export function Credits() {
  return (
    <TextPage title="Credits" page="credits" dated={false}>
      <p>Snippet is built on open-source work. Thank you to everyone who made it.</p>

      <h2>Software</h2>
      <ul className="credits">
        {SOFTWARE.map((c) => (
          <li key={c.name}>
            <a href={c.url}>{c.name}</a> <span className="credits-licence">{c.licence}</span>
            <br />
            {c.what}
          </li>
        ))}
      </ul>

      <h2>Fonts</h2>
      <p>
        {FONTS.join(', ')}, from <a href="https://fonts.google.com">Google Fonts</a>, under the SIL Open Font
        License 1.1.
      </p>

      <h2>Photos</h2>
      <p>
        The sample photos and the family example are by Brooke Balentine on{' '}
        <a href="https://unsplash.com">Unsplash</a>, under the <a href="https://unsplash.com/license">Unsplash License</a>.
      </p>

      <h2>Paintings</h2>
      <p>The watercolour backgrounds and painted designs were made for Snippet.</p>

      <h2>Snippet&rsquo;s own code</h2>
      <p>
        Snippet is free software under the GNU Affero General Public License, version 3 or later.
        {SOURCE_URL ? (
          <>
            {' '}
            You can read, copy and change its <a href={SOURCE_URL}>source code</a>.
          </>
        ) : (
          ' Its source code will be published here.'
        )}
      </p>
    </TextPage>
  )
}
