import { memo, useMemo } from 'react'
import { Shape } from 'react-konva'
import { drawText, layoutText } from '../lib/text'
import type { Layer } from '../state/store'

interface Props {
  layer: Layer
  /** Device pixels per document unit. */
  viewScale: number
  /** Bumped when a font finishes loading, so the text is measured again. */
  fontsVersion: number
  onSelect(id: string): void
  onChange(id: string, patch: Partial<Layer>): void
  onEdit(id: string): void
}

/**
 * A text layer. Drawn with the same code the export uses, so what is on
 * screen is what gets saved. It sits in a node with the cutouts' id scheme
 * so selection, handles and pinching treat it like any sticker.
 */
export const TextNode = memo(function TextNode({ layer, viewScale, fontsVersion, onSelect, onChange, onEdit }: Props) {
  const style = layer.text!
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const layout = useMemo(() => layoutText(style), [style, fontsVersion])

  return (
    <Shape
      id={`cutout-${layer.id}`}
      x={layer.x}
      y={layer.y}
      offsetX={layout.width / 2}
      offsetY={layout.height / 2}
      width={layout.width}
      height={layout.height}
      scaleX={layer.scale}
      scaleY={layer.scale}
      rotation={layer.rotation}
      draggable
      perfectDrawEnabled={false}
      sceneFunc={(context, shape) => {
        drawText(context._context, style, layout, viewScale * Math.abs(shape.scaleX()))
      }}
      hitFunc={(context, shape) => {
        context.beginPath()
        context.rect(0, 0, layout.width, layout.height)
        context.closePath()
        context.fillShape(shape)
      }}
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
        onChange(layer.id, { x: node.x(), y: node.y(), scale: Math.abs(node.scaleX()), rotation: node.rotation() })
      }}
      onMouseEnter={(e) => {
        const stage = e.target.getStage()
        if (stage) stage.container().style.cursor = 'grab'
      }}
      onMouseLeave={(e) => {
        const stage = e.target.getStage()
        if (stage) stage.container().style.cursor = ''
      }}
    />
  )
})
