import { useCallback, useEffect, useRef, useState, type PointerEvent } from 'react'
import type { ProcessedCutout } from '../lib/segmentation/types'
import { CloseIcon, RetryIcon, UndoIcon } from './icons'

type Mode = 'add' | 'erase'

/** Longest edge of the on-screen editing canvas. The mask itself stays full size. */
const VIEW_MAX_EDGE = 1400
const UNDO_LIMIT = 8

function makeCanvas(width: number, height: number) {
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  return canvas
}

interface Props {
  name: string
  cutout: ProcessedCutout
  /** Resolves to the photo at working resolution. */
  loadSource(): Promise<ImageBitmap>
  /** Rebuilds the cutout from the painted pixels. */
  onApply(pixels: ImageData): Promise<void>
  /** Discards hand edits and cuts the photo out automatically again. */
  onReset(): Promise<void>
  onClose(): void
}

/**
 * Paint to change what a cutout keeps. The photo is shown faded where it is
 * currently cut away; painting with "Bring back" restores those pixels and
 * "Remove" cuts them out. Only the mask changes: the model is not run again.
 */
export function MaskEditor({ name, cutout, loadSource, onApply, onReset, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const viewRef = useRef<HTMLCanvasElement>(null)
  const cursorRef = useRef<HTMLDivElement>(null)
  const source = useRef<ImageBitmap | null>(null)
  const mask = useRef<HTMLCanvasElement | null>(null)
  const scratch = useRef<HTMLCanvasElement | null>(null)
  const history = useRef<HTMLCanvasElement[]>([])
  const last = useRef<{ x: number; y: number } | null>(null)
  const frame = useRef(0)

  const [mode, setMode] = useState<Mode>('add')
  const [size, setSize] = useState(5)
  const [status, setStatus] = useState<'loading' | 'ready' | 'saving'>('loading')
  const [error, setError] = useState<string | null>(null)
  const [steps, setSteps] = useState(0)
  const [aspect, setAspect] = useState(1)
  const [note, setNote] = useState<string | null>(null)

  const draw = useCallback(() => {
    frame.current = 0
    const view = viewRef.current
    const photo = source.current
    if (!view || !photo || !mask.current || !scratch.current) return
    const { width, height } = view
    const ctx = view.getContext('2d')!
    ctx.globalCompositeOperation = 'source-over'
    ctx.clearRect(0, 0, width, height)
    // Whole photo, faded…
    ctx.drawImage(photo, 0, 0, width, height)
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)'
    ctx.fillRect(0, 0, width, height)
    // …with the part that is kept at full strength on top.
    const cut = scratch.current.getContext('2d')!
    cut.globalCompositeOperation = 'source-over'
    cut.clearRect(0, 0, width, height)
    cut.drawImage(mask.current, 0, 0, width, height)
    cut.globalCompositeOperation = 'source-in'
    cut.drawImage(photo, 0, 0, width, height)
    ctx.drawImage(scratch.current, 0, 0)
  }, [])

  const requestDraw = useCallback(() => {
    if (!frame.current) frame.current = requestAnimationFrame(draw)
  }, [draw])

  useEffect(() => {
    dialogRef.current?.showModal()
  }, [])

  // Load the photo and rebuild the current mask from the cutout's alpha.
  useEffect(() => {
    let cancelled = false
    let photo: ImageBitmap | null = null
    Promise.all([loadSource(), createImageBitmap(cutout.full)])
      .then(([bitmap, current]) => {
        photo = bitmap
        if (cancelled) {
          current.close()
          return
        }
        const m = makeCanvas(bitmap.width, bitmap.height)
        const ctx = m.getContext('2d')!
        ctx.drawImage(current, cutout.origin.x, cutout.origin.y)
        current.close()
        ctx.globalCompositeOperation = 'source-in'
        ctx.fillStyle = '#fff'
        ctx.fillRect(0, 0, m.width, m.height)

        const fit = Math.min(1, VIEW_MAX_EDGE / Math.max(bitmap.width, bitmap.height))
        const view = viewRef.current!
        view.width = Math.round(bitmap.width * fit)
        view.height = Math.round(bitmap.height * fit)
        scratch.current = makeCanvas(view.width, view.height)
        source.current = bitmap
        mask.current = m
        history.current = []
        setSteps(0)
        setAspect(bitmap.width / bitmap.height)
        setStatus('ready')
        draw()
      })
      .catch((e: unknown) => {
        if (!cancelled) setError(e instanceof Error ? e.message : 'This photo could not be opened.')
      })
    return () => {
      cancelled = true
      cancelAnimationFrame(frame.current)
      photo?.close()
      source.current = null
    }
  }, [cutout, loadSource, draw])

  /** Brush diameter in photo pixels: a percentage of the photo's long edge. */
  const brush = () => {
    const m = mask.current
    return m ? (Math.max(m.width, m.height) * size) / 100 : 0
  }

  const toPhoto = (e: PointerEvent) => {
    const rect = viewRef.current!.getBoundingClientRect()
    const m = mask.current!
    return {
      x: ((e.clientX - rect.left) / rect.width) * m.width,
      y: ((e.clientY - rect.top) / rect.height) * m.height,
    }
  }

  const stroke = (from: { x: number; y: number }, to: { x: number; y: number }) => {
    const ctx = mask.current!.getContext('2d')!
    ctx.globalCompositeOperation = mode === 'erase' ? 'destination-out' : 'source-over'
    ctx.strokeStyle = '#fff'
    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'
    ctx.lineWidth = brush()
    ctx.beginPath()
    ctx.moveTo(from.x, from.y)
    // A zero-length line draws nothing, so nudge a single tap into a dot.
    ctx.lineTo(to.x + 0.01, to.y)
    ctx.stroke()
    requestDraw()
  }

  const moveCursor = (e: PointerEvent) => {
    const cursor = cursorRef.current
    const view = viewRef.current
    const m = mask.current
    if (!cursor || !view || !m) return
    const rect = view.getBoundingClientRect()
    const diameter = (brush() / m.width) * rect.width
    cursor.style.width = cursor.style.height = `${diameter}px`
    cursor.style.transform = `translate(${e.clientX - rect.left - diameter / 2}px, ${e.clientY - rect.top - diameter / 2}px)`
    cursor.style.opacity = '1'
  }

  const onDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (status !== 'ready' || !mask.current) return
    e.currentTarget.setPointerCapture(e.pointerId)
    const snapshot = makeCanvas(mask.current.width, mask.current.height)
    snapshot.getContext('2d')!.drawImage(mask.current, 0, 0)
    history.current = [...history.current, snapshot].slice(-UNDO_LIMIT)
    setSteps(history.current.length)
    const point = toPhoto(e)
    last.current = point
    stroke(point, point)
    moveCursor(e)
  }

  const onMove = (e: PointerEvent<HTMLCanvasElement>) => {
    moveCursor(e)
    if (!last.current) return
    const point = toPhoto(e)
    stroke(last.current, point)
    last.current = point
  }

  const onUp = () => {
    last.current = null
  }

  const undo = () => {
    const previous = history.current.pop()
    if (!previous || !mask.current) return
    const ctx = mask.current.getContext('2d')!
    ctx.globalCompositeOperation = 'copy'
    ctx.drawImage(previous, 0, 0)
    setSteps(history.current.length)
    requestDraw()
  }

  const apply = async () => {
    const photo = source.current
    if (!photo || !mask.current) return
    setStatus('saving')
    setError(null)
    try {
      const out = makeCanvas(photo.width, photo.height)
      const ctx = out.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(photo, 0, 0)
      ctx.globalCompositeOperation = 'destination-in'
      ctx.drawImage(mask.current, 0, 0)
      await onApply(ctx.getImageData(0, 0, out.width, out.height))
      onClose()
    } catch (e) {
      const message = e instanceof Error ? e.message : ''
      setError(
        message.startsWith('No subject') ? 'Nothing is left to cut out. Bring some of the photo back first.' : message || 'The cutout could not be rebuilt.',
      )
      setStatus('ready')
    }
  }

  const reset = async () => {
    setStatus('saving')
    setError(null)
    try {
      // The new cutout arrives as a prop, which reloads the mask above.
      await onReset()
      setNote('Back to the automatic cut.')
    } catch (e) {
      setError(e instanceof Error ? e.message : 'The photo could not be cut out again.')
      setStatus('ready')
    }
  }

  return (
    <dialog
      ref={dialogRef}
      className="mask-dialog"
      onClose={onClose}
      aria-labelledby="mask-title"
      onKeyDown={(e) => {
        if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
          e.preventDefault()
          undo()
        }
      }}
    >
      <div className="mask-card">
        <button className="icon-btn export-close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
        <h2 id="mask-title">Touch up</h2>
        <p className="export-sub">
          Paint over <strong>{name}</strong> to bring parts back or snip them away.
        </p>

        <div className="mask-stage" style={{ aspectRatio: String(aspect) }}>
          <canvas
            ref={viewRef}
            className="mask-canvas"
            onPointerDown={onDown}
            onPointerMove={onMove}
            onPointerUp={onUp}
            onPointerCancel={onUp}
            onPointerLeave={() => {
              if (cursorRef.current) cursorRef.current.style.opacity = '0'
            }}
          />
          <div ref={cursorRef} className={`mask-cursor is-${mode}`} />
          {status === 'loading' && !error && (
            <div className="mask-veil">
              <i className="spinner lg" />
            </div>
          )}
        </div>

        <div className="mask-tools">
          <div className="export-size mask-modes" role="radiogroup" aria-label="Brush">
            <button role="radio" aria-checked={mode === 'add'} className={mode === 'add' ? 'is-on' : ''} onClick={() => setMode('add')}>
              Bring back
              <small>paint to keep</small>
            </button>
            <button role="radio" aria-checked={mode === 'erase'} className={mode === 'erase' ? 'is-on' : ''} onClick={() => setMode('erase')}>
              Remove
              <small>paint to cut away</small>
            </button>
          </div>
          <label className="mask-size">
            <span>Brush</span>
            <input type="range" min={1} max={16} step={0.5} value={size} onChange={(e) => setSize(Number(e.target.value))} />
          </label>
          <button className="icon-btn" onClick={undo} disabled={steps === 0} aria-label="Undo stroke" title="Undo stroke (⌘Z)">
            <UndoIcon />
          </button>
          <button className="pill-btn mask-reset" onClick={reset} disabled={status !== 'ready'} title="Discard touch-ups and cut this photo out automatically again">
            <RetryIcon />
            Reset to automatic
          </button>
        </div>

        <p className={`export-note ${error ? 'is-error' : ''}`} role="status">
          {error ?? note ?? 'Faded areas are cut away. Full-colour areas stay in the sticker.'}
        </p>
        <div className="export-actions">
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary" onClick={apply} disabled={status !== 'ready' || steps === 0}>
            {status === 'saving' ? 'Working…' : 'Done'}
          </button>
        </div>
      </div>
    </dialog>
  )
}
