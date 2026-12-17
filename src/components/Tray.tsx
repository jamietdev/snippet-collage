import type { ModelState } from '../lib/segmentation/types'
import type { Asset } from '../state/store'
import { BitmapThumb } from './BitmapThumb'
import { CloseIcon, PlusIcon, RetryIcon } from './icons'

const STAGE_LABEL = { decode: 'Opening', segment: 'Cutting out', finish: 'Outlining' }

function megabytes(bytes: number) {
  return `${Math.round(bytes / 1e6)} MB`
}

function ModelCard({ model }: { model: ModelState }) {
  if (model.phase === 'idle' || model.phase === 'ready') return null
  if (model.phase === 'error') {
    return (
      <div className="model-card is-error" role="alert">
        <strong>The cutout model didn’t load</strong>
        <span>Check your connection, then retry a photo.</span>
      </div>
    )
  }
  const downloading = model.phase === 'download'
  const fraction = downloading && model.total > 0 ? model.loaded / model.total : downloading ? 0 : 1
  return (
    <div className="model-card" role="status">
      <strong>{downloading ? 'Downloading model' : 'Starting model'}</strong>
      <span>
        {downloading
          ? model.total > 0
            ? `${megabytes(model.loaded)} of ${megabytes(model.total)} · one-time download`
            : 'Starting download'
          : 'Starting the model on your device'}
      </span>
      <div className={`bar ${downloading ? '' : 'is-busy'}`}>
        <i style={{ width: `${Math.round(fraction * 100)}%` }} />
      </div>
    </div>
  )
}

interface Props {
  assets: Asset[]
  model: ModelState
  /** Ids of photos currently on the canvas. */
  placed: Set<string>
  selectedId: string | null
  onAdd(): void
  onSelect(id: string): void
  onRestore(id: string): void
  onRetry(id: string): void
  onRemove(id: string): void
}

export function Tray({
  assets,
  model,
  placed,
  selectedId,
  onAdd,
  onSelect,
  onRestore,
  onRetry,
  onRemove,
}: Props) {
  const done = assets.filter((a) => a.status === 'ready').length
  const working = assets.filter((a) => a.status === 'queued' || a.status === 'processing').length

  return (
    <aside className="tray panel" aria-label="Photos">
      <div className="panel-head">
        <h2>Photos</h2>
        {assets.length > 0 && (
          <span className="count">
            {working > 0 ? `${done} of ${assets.length} ready` : `${assets.length}`}
          </span>
        )}
      </div>

      <ModelCard model={model} />

      <ul className="tray-grid">
        {assets.map((asset) => {
          const off = asset.status === 'ready' && !placed.has(asset.id)
          const label =
            asset.status === 'processing'
              ? STAGE_LABEL[asset.stage ?? 'decode']
              : asset.status === 'queued'
                ? 'Waiting'
                : null
          return (
            <li key={asset.id}>
              <div
                className={`tile is-${asset.status} ${off ? 'is-off' : ''} ${
                  selectedId === asset.id ? 'is-selected' : ''
                }`}
                title={asset.error ?? asset.name}
              >
                <button
                  className="tile-main"
                  onClick={() =>
                    asset.status === 'error'
                      ? onRetry(asset.id)
                      : off
                        ? onRestore(asset.id)
                        : asset.status === 'ready' && onSelect(asset.id)
                  }
                  aria-label={
                    asset.status === 'error'
                      ? `Retry ${asset.name}: ${asset.error}`
                      : off
                        ? `Put ${asset.name} back in the collage`
                        : asset.name
                  }
                >
                  {asset.status === 'ready' && asset.cutout ? (
                    <BitmapThumb bitmap={asset.cutout.preview} fit="contain" />
                  ) : asset.thumb ? (
                    <BitmapThumb bitmap={asset.thumb} />
                  ) : (
                    <span className="tile-blank" />
                  )}
                  {label && (
                    <span className="tile-status">
                      {asset.status === 'processing' && <i className="spinner" />}
                      {label}
                    </span>
                  )}
                  {asset.status === 'error' && (
                    <span className="tile-status tile-error">
                      <RetryIcon width={14} height={14} />
                      Retry
                    </span>
                  )}
                  {off && (
                    <span className="tile-status">
                      <PlusIcon width={14} height={14} />
                      Add back
                    </span>
                  )}
                </button>
                <button
                  className="tile-remove"
                  onClick={() => onRemove(asset.id)}
                  aria-label={`Remove ${asset.name}`}
                >
                  <CloseIcon width={12} height={12} />
                </button>
              </div>
            </li>
          )
        })}
        <li className="add-frame">
          <button className="tile tile-add" onClick={onAdd} aria-label="Add photos">
            <PlusIcon />
            <span>Add photos</span>
          </button>
        </li>
      </ul>

      {assets.some((a) => a.status === 'error') && (
        <p className="hint is-error">Some photos failed. Select one to retry.</p>
      )}
    </aside>
  )
}
