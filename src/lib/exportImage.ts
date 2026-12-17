import { canvasSize, SHADOW } from '../config'
import type { Asset, Doc } from '../state/store'
import { loadBackgroundBitmap, paintBackground } from './backgrounds'
import { renderOutline } from './outline'
import { drawText, layoutText, loadFonts } from './text'

export interface RenderOptions {
  /** Output pixels per document unit. 2 gives a 2160px-wide image. */
  pixelRatio: number
  /** 'full' decodes the retained full-resolution cutouts; 'preview' reuses the editing bitmaps. */
  source: 'full' | 'preview'
}

const MAX_OUTLINE_PIXELS = 16_000_000

/**
 * Draws the collage with plain 2D canvas calls, independent of the editor.
 * Selection handles cannot leak into an export because they are never drawn
 * here, and the outline is regenerated at output resolution.
 */
export async function renderCollage(doc: Doc, assets: Asset[], options: RenderOptions) {
  const { w, h } = canvasSize(doc)
  const pr = options.pixelRatio
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(w * pr)
  canvas.height = Math.round(h * pr)
  const ctx = canvas.getContext('2d')!
  ctx.imageSmoothingQuality = 'high'
  await loadBackgroundBitmap(doc.background)
  paintBackground(ctx, canvas.width, canvas.height, doc.background)

  await loadFonts(doc.layers.flatMap((l) => (l.text ? [l.text] : [])))
  const byId = new Map(assets.map((a) => [a.id, a]))
  for (const layer of doc.layers) {
    if (layer.text) {
      const layout = layoutText(layer.text)
      ctx.save()
      ctx.translate(layer.x * pr, layer.y * pr)
      ctx.rotate((layer.rotation * Math.PI) / 180)
      ctx.scale(layer.scale * pr, layer.scale * pr)
      ctx.translate(-layout.width / 2, -layout.height / 2)
      drawText(ctx, layer.text, layout, layer.scale * pr)
      ctx.restore()
      continue
    }
    const cutout = byId.get(layer.id)?.cutout
    if (!cutout) continue
    const { width: cw, height: ch } = cutout
    const k = layer.scale * pr

    // One full-resolution bitmap in memory at a time.
    const bitmap = options.source === 'full' ? await createImageBitmap(cutout.full) : cutout.preview

    ctx.save()
    ctx.translate(layer.x * pr, layer.y * pr)
    ctx.rotate((layer.rotation * Math.PI) / 180)
    ctx.scale(k, k)

    const thickness = layer.outline ?? doc.outline
    if (thickness > 0) {
      const area = cw * ch * k * k * 2
      const outlineK = area > MAX_OUTLINE_PIXELS ? k * Math.sqrt(MAX_OUTLINE_PIXELS / area) : k
      const outline = renderOutline(
        cutout.field,
        cw,
        ch,
        thickness / layer.scale,
        outlineK,
        layer.outlineColor ?? doc.outlineColor ?? '#ffffff',
      )
      const m = outline.margin
      ctx.shadowColor = `${SHADOW.color}${Math.round(SHADOW.opacity * 255).toString(16).padStart(2, '0')}`
      ctx.shadowBlur = SHADOW.blur * pr
      ctx.shadowOffsetY = SHADOW.offsetY * pr
      ctx.drawImage(outline.canvas, -cw / 2 - m, -ch / 2 - m, cw + 2 * m, ch + 2 * m)
      ctx.shadowColor = 'transparent'
    }
    ctx.drawImage(bitmap, -cw / 2, -ch / 2, cw, ch)
    ctx.restore()
    if (options.source === 'full') bitmap.close()
  }
  return canvas
}

export function canvasToBlob(canvas: HTMLCanvasElement, type: 'image/png' | 'image/jpeg') {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob(
      (blob) => (blob ? resolve(blob) : reject(new Error('The image could not be encoded.'))),
      type,
      0.92,
    ),
  )
}

export function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}
