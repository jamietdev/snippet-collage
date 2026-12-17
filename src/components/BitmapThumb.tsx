import { useEffect, useRef } from 'react'

/** Draws an ImageBitmap into a small canvas: no object URL to create or revoke. */
export function BitmapThumb({
  bitmap,
  size = 96,
  fit = 'cover',
}: {
  bitmap: ImageBitmap
  size?: number
  fit?: 'cover' | 'contain'
}) {
  const ref = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = ref.current
    if (!canvas || bitmap.width === 0) return
    const ctx = canvas.getContext('2d')!
    ctx.clearRect(0, 0, size, size)
    const pick = fit === 'cover' ? Math.max : Math.min
    const s = pick(size / bitmap.width, size / bitmap.height) * (fit === 'contain' ? 0.9 : 1)
    const w = bitmap.width * s
    const h = bitmap.height * s
    ctx.imageSmoothingQuality = 'high'
    ctx.drawImage(bitmap, (size - w) / 2, (size - h) / 2, w, h)
  }, [bitmap, size, fit])

  return <canvas ref={ref} width={size} height={size} className="thumb-canvas" />
}
