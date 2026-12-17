import type { DistanceField } from './segmentation/types'

export interface OutlineImage {
  canvas: HTMLCanvasElement
  /** How far the canvas extends past the cutout on every side, in cutout pixels. */
  margin: number
}

/** Largest outline radius (cutout pixels) the field's margin can hold. */
export function maxRadius(field: DistanceField) {
  return field.pad - 2 / field.scale
}

/**
 * Dilates the cutout's alpha mask by `radius` cutout pixels and returns it as a
 * solid-colour, antialiased silhouette to draw behind the cutout.
 *
 * The dilation is a threshold on a precomputed distance field, so changing the
 * thickness or the layer's size never touches the segmentation model. The
 * field is sampled bilinearly at `pxPerCutoutPx`, which keeps the edge crisp at
 * both editing and export resolution.
 */
export function renderOutline(
  field: DistanceField,
  cutoutWidth: number,
  cutoutHeight: number,
  radius: number,
  pxPerCutoutPx: number,
  color = '#ffffff',
): OutlineImage {
  const k = pxPerCutoutPx
  const r = Math.max(0, Math.min(radius, maxRadius(field)))
  const margin = Math.min(field.pad, r + 2 / k + 1 / field.scale)
  const ow = Math.max(1, Math.ceil((cutoutWidth + 2 * margin) * k))
  const oh = Math.max(1, Math.ceil((cutoutHeight + 2 * margin) * k))

  const canvas = document.createElement('canvas')
  canvas.width = ow
  canvas.height = oh
  const ctx = canvas.getContext('2d')!
  const image = ctx.createImageData(ow, oh)
  const out = new Uint32Array(image.data.buffer)
  // Pixels are written as one 32-bit value: alpha, blue, green, red.
  const hex = /^#[0-9a-f]{6}$/i.test(color) ? color : '#ffffff'
  const rgb = (parseInt(hex.slice(5, 7), 16) << 16) | (parseInt(hex.slice(3, 5), 16) << 8) | parseInt(hex.slice(1, 3), 16)

  const { data, width: fw, height: fh, scale: fs, pad } = field
  const xi = new Int32Array(ow)
  const xt = new Float32Array(ow)
  for (let ox = 0; ox < ow; ox++) {
    const fx = Math.min(fw - 1.001, Math.max(0, ((ox + 0.5) / k - margin + pad) * fs - 0.5))
    xi[ox] = fx | 0
    xt[ox] = fx - xi[ox]
  }

  for (let oy = 0; oy < oh; oy++) {
    const fy = Math.min(fh - 1.001, Math.max(0, ((oy + 0.5) / k - margin + pad) * fs - 0.5))
    const y0 = fy | 0
    const ty = fy - y0
    const row0 = y0 * fw
    const row1 = row0 + fw
    const base = oy * ow
    for (let ox = 0; ox < ow; ox++) {
      const i = xi[ox]
      const t = xt[ox]
      const top = data[row0 + i] + (data[row0 + i + 1] - data[row0 + i]) * t
      const bottom = data[row1 + i] + (data[row1 + i + 1] - data[row1 + i]) * t
      const distance = top + (bottom - top) * ty
      let a = distance <= 0 ? 255 : ((r - distance) * k + 0.5) * 255
      if (a <= 0) continue
      if (a > 255) a = 255
      out[base + ox] = ((a | 0) << 24) | rgb
    }
  }
  ctx.putImageData(image, 0, 0)
  return { canvas, margin }
}
