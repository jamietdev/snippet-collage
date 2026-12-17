import birthday from './examples/birthday.jpg'
import corgis from './examples/corgis.jpg'
import family from './examples/family.jpg'
import couple from './examples/couple.jpg'
import pets from './examples/pets.jpg'

export interface Example {
  label: string
  /** A finished, exported collage. */
  image: string
  /** What the finished collage shows, for screen readers and image search. */
  alt: string
  /** A landscape (5:4) collage: the card keeps the others' height and grows wider. */
  wide?: boolean
}

/**
 * Example collages for the homepage carousel.
 *
 * Each card shows a real exported collage (`image`). To add one: export it,
 * put it in src/site/examples/, import it here, set `image` and `alt`.
 */
export const EXAMPLES: Example[] = [
  {
    label: 'Our moments together',
    image: couple,
    alt: 'Couple collage of a man and woman in glasses taking a selfie, cuddling a small shih tzu and sharing coffee under a blanket, with a cutout of them smiling together',
  },
  {
    label: 'Family',
    image: family,
    alt: 'Family collage of a smiling mother and father each holding a baby twin, surrounded by photos of the twins lying on a blanket, standing in a meadow, in matching bear-ear jackets and being lifted into the air, on a pale blue background',
    wide: true,
  },
  {
    label: 'Pets',
    image: pets,
    alt: 'Pet collage of a tortoiseshell cat cut out three times on a peach polka-dot background, once held up by a smiling woman with curly hair',
  },
  {
    label: 'Angela’s 27th',
    image: birthday,
    alt: 'Birthday collage of friends biting into a layer cake and holding up a candle-lit cake, with a cutout of the group hugging on a sofa in front',
  },
  {
    label: 'Photos of Ginger',
    image: corgis,
    alt: 'Dog collage of smiling corgis cut out on a leafy green background, one running toward the camera and one squinting happily up close',
  },
]
