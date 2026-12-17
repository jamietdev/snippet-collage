import fern from '../paint/leaf-fern.webp'
import fernSmall from '../paint/leaf-fern-small.webp'
import flower from '../paint/leaf-flower.webp'
import flowerSmall from '../paint/leaf-flower-small.webp'
import ginkgo from '../paint/leaf-ginkgo.webp'
import ginkgoSmall from '../paint/leaf-ginkgo-small.webp'
import leaf from '../paint/leaf-leaf.webp'
import leafSmall from '../paint/leaf-leaf-small.webp'
import seaweed from '../paint/leaf-seaweed.webp'
import seaweedSmall from '../paint/leaf-seaweed-small.webp'
import sprig from '../paint/leaf-sprig.webp'
import sprigSmall from '../paint/leaf-sprig-small.webp'

/** Painted cut-outs people can add around their photos. */
export const LEAVES = [
  { name: 'Leaf', full: leaf, small: leafSmall },
  { name: 'Sprig', full: sprig, small: sprigSmall },
  { name: 'Fern', full: fern, small: fernSmall },
  { name: 'Seaweed', full: seaweed, small: seaweedSmall },
  { name: 'Ginkgo', full: ginkgo, small: ginkgoSmall },
  { name: 'Flower', full: flower, small: flowerSmall },
]
export type Leaf = (typeof LEAVES)[number]

/**
 * A placed leaf is a layer like any other, told apart by its id ("L3" where a
 * photo is "p3"). Leaves stay out of the photo tray, the automatic layout and
 * what Your style learns.
 */
export const isLeaf = (id: string) => id.startsWith('L')

/** Where successive leaves land: corners first, then the sides. As shares of the canvas. */
const SPOTS = [
  { x: 0.87, y: 0.2, rotation: 28 },
  { x: 0.13, y: 0.8, rotation: -30 },
  { x: 0.14, y: 0.18, rotation: -24 },
  { x: 0.87, y: 0.82, rotation: 34 },
  { x: 0.5, y: 0.12, rotation: 8 },
  { x: 0.9, y: 0.5, rotation: 16 },
]

export function leafPlacement(count: number, size: { width: number; height: number }, w: number, h: number) {
  const spot = SPOTS[count % SPOTS.length]
  return {
    x: spot.x * w,
    y: spot.y * h,
    rotation: spot.rotation,
    scale: (Math.min(w, h) * 0.34) / Math.max(size.width, size.height),
  }
}
