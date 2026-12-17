import { distanceTransform } from '../distance'
import { PREVIEW_MAX_EDGE } from '../../config'
import { decodeHeic, isHeic } from './heic'
import type { BackgroundRemover, ProcessedCutout, Stage } from './types'

/** Longest edge kept for segmentation and export. */
const WORK_MAX_EDGE = 2048
/** Longest edge of the distance field the outline is generated from. */
const FIELD_MAX_EDGE = 512
/** Margin around the cutout (fraction of its long edge) the outline can grow into. */
const PAD_RATIO = 0.2

function canvas2d(width: number, height: number) {
  const canvas = new OffscreenCanvas(width, height)
  const ctx = canvas.getContext('2d', { willReadFrequently: true })
  if (!ctx) throw new Error('Canvas is not available in this browser.')
  ctx.imageSmoothingQuality = 'high'
  return { canvas, ctx }
}

/** Decodes a photo (converting HEIC if needed) and fits it to the working size. */
async function decodePhoto(file: Blob) {
  // Let the browser decode when it can (Safari opens HEIC itself); otherwise
  // convert HEIC here, and fail clearly for anything else.
  let bitmap: ImageBitmap
  try {
    bitmap = await createImageBitmap(file)
  } catch {
    if (!(await isHeic(file))) throw new Error('This file could not be read as a photo.')
    try {
      bitmap = await createImageBitmap(await decodeHeic(file))
    } catch {
      throw new Error('This HEIC photo could not be converted.')
    }
  }
  const fit = Math.min(1, WORK_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * fit))
  const height = Math.max(1, Math.round(bitmap.height * fit))
  const work = canvas2d(width, height)
  work.ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  return { ...work, width, height }
}

/** Mask values the model is unsure about, as alpha out of 255. */
const UNSURE_FROM = 96
const UNSURE_TO = 160

/**
 * Makes the model's mask decisive. Where the model is unsure it outputs a
 * middling alpha, which shows up as a washed-out, see-through patch on the
 * sticker. Every pixel is pushed to fully kept or fully removed, leaving only
 * a narrow ramp between the two so edges stay smooth instead of jagged.
 */
function decideAlpha(image: ImageData) {
  const data = image.data
  const span = UNSURE_TO - UNSURE_FROM
  for (let i = 3; i < data.length; i += 4) {
    const a = data[i]
    if (a === 0 || a === 255) continue
    if (a <= UNSURE_FROM) data[i] = 0
    else if (a >= UNSURE_TO) data[i] = 255
    else {
      const t = (a - UNSURE_FROM) / span
      data[i] = Math.round(t * t * (3 - 2 * t) * 255)
    }
  }
}

/** The working-resolution photo, exactly as the model saw it. */
export async function loadSource(file: Blob): Promise<ImageBitmap> {
  return (await decodePhoto(file)).canvas.transferToImageBitmap()
}

/**
 * Turns RGBA pixels whose alpha is the mask into a trimmed cutout, its editing
 * preview and the distance field its outline is made from. Used after the
 * model, and again whenever the mask is edited by hand.
 */
export async function finishCutout(result: ImageData): Promise<Omit<ProcessedCutout, 'timings'>> {
  const { width, height } = result
  const alpha = result.data
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  let solid = 0
  for (let y = 0; y < height; y++) {
    let i = y * width * 4 + 3
    for (let x = 0; x < width; x++, i += 4) {
      const a = alpha[i]
      if (a > 12) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
        if (a > 127) solid++
      }
    }
  }
  if (maxX < 0 || solid < width * height * 0.003) {
    throw new Error('No subject was found in this photo.')
  }
  const cw = maxX - minX + 1
  const ch = maxY - minY + 1

  const cut = canvas2d(cw, ch)
  cut.ctx.putImageData(result, -minX, -minY)
  const full = await cut.canvas.convertToBlob({ type: 'image/png' })

  const previewFit = Math.min(1, PREVIEW_MAX_EDGE / Math.max(cw, ch))
  const pw = Math.max(1, Math.round(cw * previewFit))
  const ph = Math.max(1, Math.round(ch * previewFit))
  const preview = canvas2d(pw, ph)
  preview.ctx.drawImage(cut.canvas, 0, 0, pw, ph)

  // Distance field of the alpha mask, with room for the outline to grow.
  const pad = Math.round(Math.max(cw, ch) * PAD_RATIO)
  const scale = Math.min(1, FIELD_MAX_EDGE / (Math.max(cw, ch) + 2 * pad))
  const fw = Math.max(2, Math.ceil((cw + 2 * pad) * scale))
  const fh = Math.max(2, Math.ceil((ch + 2 * pad) * scale))
  const mask = canvas2d(fw, fh)
  mask.ctx.drawImage(cut.canvas, pad * scale, pad * scale, cw * scale, ch * scale)
  const maskPixels = mask.ctx.getImageData(0, 0, fw, fh).data
  const inside = new Uint8Array(fw * fh)
  for (let i = 0; i < inside.length; i++) inside[i] = maskPixels[i * 4 + 3] >= 128 ? 1 : 0
  const data = distanceTransform(inside, fw, fh)
  for (let i = 0; i < data.length; i++) data[i] /= scale

  return {
    width: cw,
    height: ch,
    origin: { x: minX, y: minY },
    full,
    preview: preview.canvas.transferToImageBitmap(),
    field: { data, width: fw, height: fh, scale, pad },
  }
}

/**
 * One photo in, one trimmed cutout out. Runs inside the worker, or on the main
 * thread when workers are unavailable. Everyone in the photo stays in a single
 * cutout: the mask is used as-is and never split into components.
 */
export async function processPhoto(
  file: Blob,
  remover: BackgroundRemover,
  onStage: (stage: Stage) => void,
): Promise<ProcessedCutout> {
  const t0 = performance.now()
  onStage('decode')
  const work = await decodePhoto(file)
  const source = work.ctx.getImageData(0, 0, work.width, work.height)

  const t1 = performance.now()
  onStage('segment')
  const result = await remover.removeBackground(source)

  const t2 = performance.now()
  onStage('finish')
  decideAlpha(result)
  const cutout = await finishCutout(result)

  const t3 = performance.now()
  return {
    ...cutout,
    timings: { decodeMs: t1 - t0, inferenceMs: t2 - t1, postMs: t3 - t2, totalMs: t3 - t0 },
  }
}
