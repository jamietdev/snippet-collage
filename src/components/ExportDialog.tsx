import { useEffect, useRef, useState } from 'react'
import { canvasSize, printInches } from '../config'
import { errorReason, track } from '../lib/analytics'
import { collageSettings } from '../lib/collageStats'
import { canvasToBlob, downloadBlob, renderCollage } from '../lib/exportImage'
import type { Asset, Doc } from '../state/store'
import { CloseIcon, DownloadIcon, ShareIcon } from './icons'

type Format = 'png' | 'jpeg'

/**
 * Whether this browser can hand an image to the system share sheet
 * (Messages, AirDrop, Mail…): phones, tablets, Safari on a Mac, and Chrome
 * and Edge on Mac and Windows. Firefox on a computer cannot.
 */
function canShareImage(): boolean {
  if (typeof navigator.canShare !== 'function') return false
  try {
    return navigator.canShare({ files: [new File([''], 'collage.png', { type: 'image/png' })] })
  } catch {
    return false
  }
}

/**
 * How sharing is offered. On phones and tablets the share sheet is also how
 * an image gets into Photos ("Save Image"), so it is the main button there;
 * on a computer it sits next to the downloads.
 */
function shareMode(): 'phone' | 'computer' | null {
  if (!canShareImage()) return null
  return window.matchMedia('(hover: none)').matches ? 'phone' : 'computer'
}

const EXPORT_SIZES = [
  { ratio: 1, label: 'Standard' },
  { ratio: 2, label: 'High-res' },
  { ratio: 3, label: 'Large' },
  { ratio: 4, label: 'Print' },
]

function timestamp() {
  const d = new Date()
  const two = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${two(d.getMonth() + 1)}${two(d.getDate())}-${two(d.getHours())}${two(d.getMinutes())}`
}

interface Props {
  doc: Doc
  assets: Asset[]
  collageId: string
  /** Downloads the collage as a collage file and returns its name. */
  onSaveFile(): string
  onClose(): void
}

export function ExportDialog({ doc, assets, collageId, onSaveFile, onClose }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [previewUrl, setPreviewUrl] = useState<string | null>(null)
  const [pixelRatio, setPixelRatio] = useState(2)
  const [busy, setBusy] = useState<Format | 'share' | null>(null)
  const [sharing] = useState(shareMode)
  const sharePhotos = sharing === 'phone'
  // Drawn, but drawing took so long that the share sheet needs a fresh tap.
  const [readyToShare, setReadyToShare] = useState<File | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const { w, h } = canvasSize(doc)
  const sizeLabel = EXPORT_SIZES.find((s) => s.ratio === pixelRatio)?.label ?? pixelRatio
  const print = printInches(doc)
  const dpi = print ? (w * pixelRatio) / print.w : 0
  // Wider collages take more of the envelope's width.
  const photoWidth = Math.min(96, 68 * Math.sqrt(w / h))

  useEffect(() => {
    dialogRef.current?.showModal()
    track('export_opened', { stickers: doc.layers.length, shape: doc.ratio })
    // Once per opening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // A light preview for the envelope; revoked when the dialog closes.
  useEffect(() => {
    let url: string | null = null
    let cancelled = false
    renderCollage(doc, assets, { pixelRatio: 0.6, source: 'preview' })
      .then((canvas) => canvasToBlob(canvas, 'image/jpeg'))
      .then((blob) => {
        if (cancelled) return
        url = URL.createObjectURL(blob)
        setPreviewUrl(url)
      })
      .catch(() => setError('The preview could not be drawn.'))
    return () => {
      cancelled = true
      if (url) URL.revokeObjectURL(url)
    }
  }, [doc, assets])

  async function save(format: Format) {
    setBusy(format)
    setError(null)
    setSaved(null)
    try {
      const started = performance.now()
      const canvas = await renderCollage(doc, assets, { pixelRatio, source: 'full' })
      const blob = await canvasToBlob(canvas, format === 'png' ? 'image/png' : 'image/jpeg')
      const name = `snippet-collage-${timestamp()}.${format === 'png' ? 'png' : 'jpg'}`
      downloadBlob(blob, name)
      console.info(`[snippet] export ${canvas.width}×${canvas.height} ${format}: ${Math.round(performance.now() - started)} ms, ${(blob.size / 1e6).toFixed(1)} MB`)
      setSaved(`Saved ${name}`)
      track('exported', { size: sizeLabel, format, ...collageSettings(doc, collageId) })
    } catch (e) {
      track('export_failed', { format, size: sizeLabel, reason: errorReason(e) })
      setError('The image could not be saved. Try a smaller size.')
    } finally {
      setBusy(null)
    }
  }

  async function share(file: File) {
    setReadyToShare(null)
    try {
      await navigator.share({ files: [file] })
      setSaved(sharePhotos ? 'Done. If you chose “Save Image”, it is in Photos.' : 'Shared.')
      track('exported', { size: sizeLabel, format: sharePhotos ? 'photos' : 'share', ...collageSettings(doc, collageId) })
      track('shared', { from: 'export', device: sharing ?? 'unknown' })
    } catch (e) {
      const name = e instanceof DOMException ? e.name : ''
      if (name === 'AbortError') return
      if (name === 'NotAllowedError') return setReadyToShare(file)
      track('export_failed', { format: 'share', size: sizeLabel, reason: errorReason(e) })
      setError('The share menu did not open. Try Save PNG instead.')
    }
  }

  async function makeAndShare() {
    if (readyToShare) return share(readyToShare)
    setBusy('share')
    setError(null)
    setSaved(null)
    let file: File
    try {
      const canvas = await renderCollage(doc, assets, { pixelRatio, source: 'full' })
      const blob = await canvasToBlob(canvas, 'image/png')
      file = new File([blob], `snippet-collage-${timestamp()}.png`, { type: 'image/png' })
    } catch (e) {
      track('export_failed', { format: 'share', size: sizeLabel, reason: errorReason(e) })
      setError('The image could not be made. Try a smaller size.')
      return
    } finally {
      setBusy(null)
    }
    await share(file)
  }

  return (
    <dialog
      ref={dialogRef}
      className="export-dialog"
      onClose={onClose}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      aria-labelledby="export-title"
    >
      <div className="export-card">
        <button className="icon-btn export-close" onClick={onClose} aria-label="Close">
          <CloseIcon />
        </button>
        <h2 id="export-title">Export</h2>
        <p className="export-sub">Choose a size and format.</p>

        <div className={`envelope ${previewUrl ? 'is-open' : ''}`} aria-hidden="true">
          <svg viewBox="0 0 400 440" className="env-layer">
            <path d="M10.5 172 200 60l189.5 112" fill="#f4f4f4" stroke="#333" strokeWidth="1.5" />
            <rect x="10.5" y="172" width="379" height="257.5" fill="#f4f4f4" stroke="#333" strokeWidth="1.5" />
          </svg>
          {previewUrl && (
            <img
              className="env-photo"
              src={previewUrl}
              alt=""
              style={{ width: `${photoWidth}%`, aspectRatio: `${w} / ${h}` }}
            />
          )}
          <svg viewBox="0 0 400 440" className="env-layer env-front">
            <path d="M10.5 172 200 312l189.5-140v257.5h-379Z" fill="#ffffff" stroke="#333" strokeWidth="1.5" strokeLinejoin="miter" />
            <path d="M10.5 429.5 152 277M389.5 429.5 248 277" stroke="#333" strokeWidth="1" fill="none" />
          </svg>
        </div>

        <div className="export-size" role="radiogroup" aria-label="Image size">
          {EXPORT_SIZES.map(({ ratio, label }) => (
            <button
              key={ratio}
              role="radio"
              aria-checked={pixelRatio === ratio}
              className={pixelRatio === ratio ? 'is-on' : ''}
              onClick={() => setPixelRatio(ratio)}
            >
              {label}
              <small>
                {w * ratio} × {h * ratio}
              </small>
            </button>
          ))}
        </div>

        {print && (
          <p className="export-print">
            Printed at {+print.w.toFixed(2)} × {+print.h.toFixed(2)} in, this size is{' '}
            <strong>{Math.round(dpi)} dpi</strong>
            {dpi >= 300 ? ' (sharp)' : dpi >= 200 ? ' (fine)' : ' (soft; pick a larger size)'}.
          </p>
        )}

        {sharePhotos && (
          <button className="btn btn-primary export-photos" onClick={makeAndShare} disabled={busy !== null}>
            <ShareIcon />
            {busy === 'share' ? 'Getting it ready…' : readyToShare ? 'Ready: tap to save or share' : 'Save or share'}
          </button>
        )}
        <div className="export-actions">
          <button className={`btn ${sharePhotos ? '' : 'btn-primary'}`} onClick={() => save('png')} disabled={busy !== null}>
            <DownloadIcon />
            {busy === 'png' ? 'Saving…' : 'Save PNG'}
          </button>
          <button className="btn" onClick={() => save('jpeg')} disabled={busy !== null}>
            <DownloadIcon />
            {busy === 'jpeg' ? 'Saving…' : 'Save JPEG'}
          </button>
          {sharing === 'computer' && (
            <button className="btn" onClick={makeAndShare} disabled={busy !== null}>
              <ShareIcon />
              {busy === 'share' ? 'Getting it ready…' : readyToShare ? 'Ready: click to share' : 'Share'}
            </button>
          )}
        </div>
        <button
          className="link-btn export-file"
          onClick={() => {
            setError(null)
            try {
              setSaved(`Saved ${onSaveFile()}. Open it in Snippet to keep editing.`)
            } catch {
              setError('The collage file could not be saved.')
            }
          }}
          disabled={busy !== null}
          title="Photos, cutouts and layout in one file, to back up or open on another device"
        >
          Or save a collage file to keep editing later
        </button>
        <p className={`export-note ${error ? 'is-error' : ''}`} role="status">
          {error ??
            saved ??
            (sharePhotos
              ? 'Save or share opens the share sheet: “Save Image” puts it in Photos, or send it by Messages, AirDrop and more.'
              : sharing === 'computer'
                ? 'Share sends it by Messages, AirDrop, Mail and more. PNG is lossless, JPEG smaller.'
                : 'PNG is lossless. JPEG is smaller.')}
        </p>
      </div>
    </dialog>
  )
}
