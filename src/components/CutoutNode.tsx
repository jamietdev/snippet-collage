import type Konva from 'konva'
import { memo, useMemo } from 'react'
import { Group, Image as KonvaImage } from 'react-konva'
import { SHADOW } from '../config'
import { renderOutline } from '../lib/outline'
import type { ProcessedCutout } from '../lib/segmentation/types'
import type { Layer } from '../state/store'

/** Pixel budget for an outline bitmap while editing. Export renders its own. */
const EDIT_OUTLINE_PIXELS = 600_000

const hitCanvases = new WeakMap<CanvasImageSource, { key: string; canvas: HTMLCanvasElement }>()

/**
 * Makes the sticker's silhouette, not its bounding box, the clickable area:
 * a click on a transparent corner falls through to whatever cutout is under it.
 * Konva identifies shapes by a unique flat colour on a hidden canvas, so the
 * silhouette is recoloured once per shape and stamped there.
 */
function silhouetteHit(context: Konva.Context, shape: Konva.Shape) {
  const source = (shape as Konva.Image).image() as HTMLCanvasElement | undefined
  if (!source) return
  let entry = hitCanvases.get(source)
  if (!entry || entry.key !== shape.colorKey) {
    const fit = Math.min(1, 256 / Math.max(source.width, source.height))
    const canvas = document.createElement('canvas')
    canvas.width = Math.max(1, Math.round(source.width * fit))
    canvas.height = Math.max(1, Math.round(source.height * fit))
    const ctx = canvas.getContext('2d')!
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height)
    const image = ctx.getImageData(0, 0, canvas.width, canvas.height)
    const px = image.data
    const r = parseInt(shape.colorKey.slice(1, 3), 16)
    const g = parseInt(shape.colorKey.slice(3, 5), 16)
    const b = parseInt(shape.colorKey.slice(5, 7), 16)
    for (let i = 0; i < px.length; i += 4) {
      px[i] = r
      px[i + 1] = g
      px[i + 2] = b
      px[i + 3] = px[i + 3] > 100 ? 255 : 0
    }
    ctx.putImageData(image, 0, 0)
    entry = { key: shape.colorKey, canvas }
    hitCanvases.set(source, entry)
  }
  const ctx = context._context
  ctx.imageSmoothingEnabled = false
  ctx.drawImage(entry.canvas, 0, 0, shape.width(), shape.height())
}

interface Props {
  layer: Layer
  cutout: ProcessedCutout
  /** Outline thickness in document units. */
  outline: number
  outlineColor: string
  /** Device pixels per document unit. */
  viewScale: number
  onSelect(id: string): void
  onChange(id: string, patch: Partial<Layer>): void
  onEdit(id: string): void
}

export const CutoutNode = memo(function CutoutNode({
  layer,
  cutout,
  outline,
  outlineColor,
  viewScale,
  onSelect,
  onChange,
  onEdit,
}: Props) {
  const { width: cw, height: ch } = cutout

  // The outline is a fixed width on the canvas, so its radius in cutout pixels
  // depends on the layer's size. It is rebuilt from the cached distance field
  // when a resize ends or the thickness changes; never while dragging.
  const sticker = useMemo(() => {
    const wanted = layer.scale * viewScale
    const cap = Math.sqrt(EDIT_OUTLINE_PIXELS / (cw * ch * 1.6))
    // Quantised so small window resizes do not rebuild every outline.
    const k = Math.min(cap, 2 ** (Math.ceil(Math.log2(wanted) * 3) / 3))
    return renderOutline(cutout.field, cw, ch, outline / layer.scale, k, outlineColor)
  }, [cutout, cw, ch, outline, outlineColor, layer.scale, viewScale])

  const m = sticker.margin
  return (
    <Group
      id={`cutout-${layer.id}`}
      x={layer.x}
      y={layer.y}
      scaleX={layer.scale}
      scaleY={layer.scale}
      rotation={layer.rotation}
      draggable
      onMouseDown={() => onSelect(layer.id)}
      onTouchStart={() => onSelect(layer.id)}
      onDblClick={() => onEdit(layer.id)}
      onDblTap={() => onEdit(layer.id)}
      onDragEnd={(e) => {
        if (e.target !== e.currentTarget) return
        onChange(layer.id, { x: e.target.x(), y: e.target.y() })
      }}
      onTransformEnd={(e) => {
        const node = e.currentTarget
        onChange(layer.id, {
          x: node.x(),
          y: node.y(),
          scale: Math.abs(node.scaleX()),
          rotation: node.rotation(),
        })
      }}
      onMouseEnter={(e) => {
        const stage = e.target.getStage()
        if (stage) stage.container().style.cursor = 'grab'
      }}
      onMouseLeave={(e) => {
        const stage = e.target.getStage()
        if (stage) stage.container().style.cursor = ''
      }}
    >
      <KonvaImage
        image={sticker.canvas}
        x={-cw / 2 - m}
        y={-ch / 2 - m}
        width={cw + 2 * m}
        height={ch + 2 * m}
        opacity={outline > 0 ? 1 : 0}
        hitFunc={silhouetteHit}
        shadowColor={SHADOW.color}
        shadowOpacity={SHADOW.opacity}
        shadowBlur={SHADOW.blur / layer.scale}
        shadowOffsetY={SHADOW.offsetY / layer.scale}
        perfectDrawEnabled={false}
      />
      <KonvaImage
        image={cutout.preview}
        x={-cw / 2}
        y={-ch / 2}
        width={cw}
        height={ch}
        listening={false}
        perfectDrawEnabled={false}
      />
    </Group>
  )
})
