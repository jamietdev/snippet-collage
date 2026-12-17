import { useState } from 'react'
import { fontFamily } from '../lib/text'
import type { Asset, Doc } from '../state/store'
import type { CollageActions } from '../state/useCollage'
import { BitmapThumb } from './BitmapThumb'
import { BackwardIcon, ForwardIcon, GripIcon, TrashIcon } from './icons'

interface Props {
  doc: Doc
  assets: Asset[]
  selectedId: string | null
  actions: CollageActions
}

/** The cutouts on the canvas, front-most first. Drag a row or use the arrows to restack. */
export function LayerList({ doc, assets, selectedId, actions }: Props) {
  const byId = new Map(assets.map((a) => [a.id, a]))
  const top = doc.layers.length - 1

  // Dragging a row in the layer list restacks the cutouts.
  const [dragId, setDragId] = useState<string | null>(null)
  const [drop, setDrop] = useState<{ id: string; after: boolean } | null>(null)
  const endDrag = () => {
    setDragId(null)
    setDrop(null)
  }
  const finishDrag = () => {
    if (dragId && drop && drop.id !== dragId) {
      // The list shows the front-most cutout first; the document stores back to front.
      const shown = [...doc.layers]
        .reverse()
        .map((l) => l.id)
        .filter((id) => id !== dragId)
      shown.splice(shown.indexOf(drop.id) + (drop.after ? 1 : 0), 0, dragId)
      actions.setLayerOrder(shown.reverse())
    }
    endDrag()
  }

  return doc.layers.length === 0 ? (
    <p className="hint">Cutouts stack up here, front-most first. Drag a row to restack.</p>
  ) : (
    <ol className="layers">
      {[...doc.layers].reverse().map((layer, row) => {
        const asset = byId.get(layer.id)
        const index = top - row
        return (
          <li
            key={layer.id}
            className={[
              selectedId === layer.id ? 'is-selected' : '',
              dragId === layer.id ? 'is-dragging' : '',
              drop?.id === layer.id && dragId !== layer.id ? (drop.after ? 'drop-after' : 'drop-before') : '',
            ].join(' ')}
            draggable
            onDragStart={(e) => {
              setDragId(layer.id)
              e.dataTransfer.effectAllowed = 'move'
              e.dataTransfer.setData('text/plain', layer.id)
            }}
            onDragOver={(e) => {
              if (!dragId) return
              e.preventDefault()
              const rect = e.currentTarget.getBoundingClientRect()
              const after = e.clientY > rect.top + rect.height / 2
              setDrop((old) => (old?.id === layer.id && old.after === after ? old : { id: layer.id, after }))
            }}
            onDrop={(e) => {
              e.preventDefault()
              finishDrag()
            }}
            onDragEnd={endDrag}
          >
            <GripIcon className="layer-grip" width={14} height={14} />
            <button className="layer-main" onClick={() => actions.select(layer.id)}>
              {layer.text ? (
                <i className="text-thumb" style={{ fontFamily: fontFamily(layer.text.font) }} aria-hidden>
                  Aa
                </i>
              ) : (
                asset?.cutout && <BitmapThumb bitmap={asset.cutout.preview} size={64} fit="contain" />
              )}
              <span>{layer.text ? layer.text.content.trim() || 'Text' : (asset?.name ?? 'Photo')}</span>
            </button>
            <button
              className="icon-btn sm"
              onClick={() => actions.reorder(layer.id, 'forward')}
              disabled={index === top}
              aria-label="Bring forward"
              title="Bring forward"
            >
              <ForwardIcon width={15} height={15} />
            </button>
            <button
              className="icon-btn sm"
              onClick={() => actions.reorder(layer.id, 'backward')}
              disabled={index === 0}
              aria-label="Send backward"
              title="Send backward"
            >
              <BackwardIcon width={15} height={15} />
            </button>
            <button
              className="icon-btn sm"
              onClick={() => actions.deleteLayer(layer.id)}
              aria-label="Remove from collage"
              title="Remove from collage"
            >
              <TrashIcon width={15} height={15} />
            </button>
          </li>
        )
      })}
    </ol>
  )
}
