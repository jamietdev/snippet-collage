import type { Asset } from '../state/store'
import { finishCutout } from '../lib/segmentation/pipeline'
import type { ProcessedCutout } from '../lib/segmentation/types'
import { NO_TIMINGS } from '../lib/segmentation/types'

/**
 * A real cutout, made the way the app makes one after the model: a solid
 * rectangle of `color` in the middle of a w × h photo, everything else
 * transparent.
 */
export async function makeCutout(w = 120, h = 160, color: [number, number, number] = [220, 30, 30]): Promise<ProcessedCutout> {
  const image = new ImageData(w, h)
  for (let y = Math.round(h * 0.2); y < Math.round(h * 0.8); y++) {
    for (let x = Math.round(w * 0.2); x < Math.round(w * 0.8); x++) {
      const i = (y * w + x) * 4
      image.data.set([...color, 255], i)
    }
  }
  return { ...(await finishCutout(image)), timings: NO_TIMINGS }
}

/** A small JPEG standing in for an uploaded photo. */
export async function makePhoto(name = 'photo.jpg', color = '#3d7180'): Promise<File> {
  const canvas = new OffscreenCanvas(64, 48)
  const ctx = canvas.getContext('2d')!
  ctx.fillStyle = color
  ctx.fillRect(0, 0, 64, 48)
  const blob = await canvas.convertToBlob({ type: 'image/jpeg' })
  return new File([blob], name, { type: 'image/jpeg', lastModified: 1_700_000_000_000 })
}

export async function makeAsset(id: string, cutout?: ProcessedCutout): Promise<Asset> {
  return { id, name: `${id}.jpg`, file: await makePhoto(`${id}.jpg`), status: cutout ? 'ready' : 'queued', cutout }
}

/** A collage id no other test uses, so each test has its own database. */
let counter = 0
export const freshCollageId = () => `test${Date.now().toString(36)}${counter++}`
