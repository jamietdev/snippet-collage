import apricot from '../paint/wash-apricot.webp'
import apricotSmall from '../paint/wash-apricot-small.webp'
import lavender from '../paint/wash-lavender.webp'
import lavenderSmall from '../paint/wash-lavender-small.webp'
import lemon from '../paint/wash-lemon.webp'
import lemonSmall from '../paint/wash-lemon-small.webp'
import meadow from '../paint/wash-meadow.webp'
import meadowSmall from '../paint/wash-meadow-small.webp'
import river from '../paint/wash-river.webp'
import riverSmall from '../paint/wash-river-small.webp'
import sky from '../paint/wash-sky.webp'
import skySmall from '../paint/wash-sky-small.webp'

/** Watercolour pages that come with the app. `small` is for swatches. */
const WASHES = {
  river: { full: river, small: riverSmall },
  sky: { full: sky, small: skySmall },
  meadow: { full: meadow, small: meadowSmall },
  apricot: { full: apricot, small: apricotSmall },
  lavender: { full: lavender, small: lavenderSmall },
  lemon: { full: lemon, small: lemonSmall },
}

export type Background =
  | { kind: 'solid'; color: string }
  | { kind: 'gradient'; from: string; to: string; angle: number }
  | { kind: 'pattern'; pattern: 'dots' | 'gingham'; base: string; accent: string }
  /** An uploaded picture, scaled to cover the canvas. `thumb` is a tiny data URL for swatches. */
  | { kind: 'image'; id: string; blob: Blob; thumb: string }
  /** One of the app's own watercolour pages. */
  | { kind: 'wash'; wash: keyof typeof WASHES }

export interface BackgroundPreset {
  id: string
  label: string
  background: Background
}

export const BACKGROUND_PRESETS: BackgroundPreset[] = [
  { id: 'wash-river', label: 'River watercolour', background: { kind: 'wash', wash: 'river' } },
  { id: 'wash-sky', label: 'Sky watercolour', background: { kind: 'wash', wash: 'sky' } },
  { id: 'wash-meadow', label: 'Meadow watercolour', background: { kind: 'wash', wash: 'meadow' } },
  { id: 'wash-apricot', label: 'Apricot watercolour', background: { kind: 'wash', wash: 'apricot' } },
  { id: 'wash-lavender', label: 'Lavender watercolour', background: { kind: 'wash', wash: 'lavender' } },
  { id: 'wash-lemon', label: 'Lemon watercolour', background: { kind: 'wash', wash: 'lemon' } },
  { id: 'white', label: 'White', background: { kind: 'solid', color: '#ffffff' } },
  { id: 'ink', label: 'Black', background: { kind: 'solid', color: '#111111' } },
  { id: 'stone', label: 'Stone', background: { kind: 'solid', color: '#e9e6e1' } },
  { id: 'coral', label: 'Coral', background: { kind: 'solid', color: '#ff7f5e' } },
  { id: 'blush', label: 'Blush', background: { kind: 'solid', color: '#fbcfd6' } },
  { id: 'butter', label: 'Butter', background: { kind: 'solid', color: '#ffe59a' } },
  { id: 'sage', label: 'Sage', background: { kind: 'solid', color: '#c9dcbc' } },
  { id: 'sky', label: 'Sky', background: { kind: 'solid', color: '#bfe0f5' } },
  { id: 'gingham', label: 'Gingham', background: { kind: 'pattern', pattern: 'gingham', base: '#fff5f3', accent: '#f8a9b4' } },
  { id: 'dots', label: 'Polka dots', background: { kind: 'pattern', pattern: 'dots', base: '#fff1dc', accent: '#ff8f73' } },
]

export const DEFAULT_BACKGROUND: Background = { kind: 'solid', color: '#ffffff' }

const HEX = /^#[0-9a-f]{3,8}$/i
/** A colour written as #rgb, #rrggbb or with alpha: safe to put into CSS. */
export const isHexColour = (v: unknown): v is string => typeof v === 'string' && HEX.test(v)
/** A small inline picture, never a link that would make the browser fetch something. */
export const isDataImage = (v: unknown): v is string => typeof v === 'string' && v.startsWith('data:image/')

/** A background read from a file, checked field by field; anything unexpected becomes white. */
export function safeBackground(value: unknown): Background {
  const bg = (value ?? {}) as Record<string, unknown>
  const num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)
  switch (bg.kind) {
    case 'solid':
      if (isHexColour(bg.color)) return { kind: 'solid', color: bg.color }
      break
    case 'gradient':
      if (isHexColour(bg.from) && isHexColour(bg.to) && num(bg.angle)) return { kind: 'gradient', from: bg.from, to: bg.to, angle: bg.angle }
      break
    case 'pattern':
      if ((bg.pattern === 'dots' || bg.pattern === 'gingham') && isHexColour(bg.base) && isHexColour(bg.accent))
        return { kind: 'pattern', pattern: bg.pattern, base: bg.base, accent: bg.accent }
      break
    case 'image':
      if (typeof bg.id === 'string' && bg.blob instanceof Blob && isDataImage(bg.thumb)) return { kind: 'image', id: bg.id, blob: bg.blob, thumb: bg.thumb }
      break
    case 'wash':
      if (typeof bg.wash === 'string' && Object.hasOwn(WASHES, bg.wash)) return { kind: 'wash', wash: bg.wash as keyof typeof WASHES }
      break
  }
  return DEFAULT_BACKGROUND
}

export function sameBackground(a: Background, b: Background) {
  if (a.kind === 'image' || b.kind === 'image') return a.kind === 'image' && b.kind === 'image' && a.id === b.id
  return JSON.stringify(a) === JSON.stringify(b)
}

// Pictures are decoded once and kept, keyed by their id.
const bitmaps = new Map<string, ImageBitmap>()
const decoding = new Map<string, Promise<ImageBitmap>>()

/** The decoded picture for an image background, if it is ready. */
export function backgroundBitmap(bg: Background) {
  const key = pictureKey(bg)
  return key ? (bitmaps.get(key) ?? null) : null
}

/** Identifies the picture a background is painted from, or null if it has none. */
export function pictureKey(bg: Background) {
  return bg.kind === 'image' ? bg.id : bg.kind === 'wash' ? `wash-${bg.wash}` : null
}

/** Decodes a background's picture so it can be painted. Resolves at once for other kinds. */
export async function loadBackgroundBitmap(bg: Background) {
  const key = pictureKey(bg)
  if (!key || bitmaps.has(key)) return
  let pending = decoding.get(key)
  if (!pending) {
    pending =
      bg.kind === 'wash'
        ? fetch(WASHES[bg.wash].full)
            .then((r) => r.blob())
            .then((blob) => createImageBitmap(blob))
        : createImageBitmap((bg as Extract<Background, { kind: 'image' }>).blob)
    decoding.set(key, pending)
  }
  try {
    bitmaps.set(key, await pending)
  } finally {
    decoding.delete(key)
  }
}

/** CSS equivalent, for swatches. */
export function backgroundCss(bg: Background): string {
  if (bg.kind === 'solid') return bg.color
  if (bg.kind === 'gradient') return `linear-gradient(${bg.angle}deg, ${bg.from}, ${bg.to})`
  if (bg.kind === 'image') return `url(${bg.thumb}) center / cover`
  if (bg.kind === 'wash') return `url(${WASHES[bg.wash].small}) center / cover`
  if (bg.pattern === 'dots') {
    return `radial-gradient(${bg.accent} 22%, transparent 24%) 0 0 / 10px 10px, ${bg.base}`
  }
  return `linear-gradient(90deg, ${bg.accent}88 50%, transparent 50%) 0 0 / 10px 10px, linear-gradient(${bg.accent}88 50%, transparent 50%) 0 0 / 10px 10px, ${bg.base}`
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D

/** Paints the background into a w×h area. Pattern sizes follow the width. */
export function paintBackground(ctx: Ctx, w: number, h: number, bg: Background) {
  ctx.save()
  if (bg.kind === 'solid') {
    ctx.fillStyle = bg.color
    ctx.fillRect(0, 0, w, h)
  } else if (bg.kind === 'gradient') {
    // Same geometry as a CSS linear-gradient at this angle.
    const rad = (bg.angle * Math.PI) / 180
    const dx = Math.sin(rad)
    const dy = -Math.cos(rad)
    const half = (Math.abs(w * dx) + Math.abs(h * dy)) / 2
    const g = ctx.createLinearGradient(
      w / 2 - dx * half,
      h / 2 - dy * half,
      w / 2 + dx * half,
      h / 2 + dy * half,
    )
    g.addColorStop(0, bg.from)
    g.addColorStop(1, bg.to)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, w, h)
  } else if (bg.kind === 'image' || bg.kind === 'wash') {
    const picture = backgroundBitmap(bg)
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, w, h)
    if (picture) {
      // Cover: fill the canvas, cropping whichever side overflows.
      const fit = Math.max(w / picture.width, h / picture.height)
      const pw = picture.width * fit
      const ph = picture.height * fit
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(picture, (w - pw) / 2, (h - ph) / 2, pw, ph)
    }
  } else {
    ctx.fillStyle = bg.base
    ctx.fillRect(0, 0, w, h)
    const unit = w / 1080
    ctx.fillStyle = bg.accent
    if (bg.pattern === 'dots') {
      const step = 90 * unit
      for (let row = 0, y = step / 2; y < h + step; y += step, row++) {
        for (let x = row % 2 ? step : step / 2; x < w + step; x += step) {
          ctx.beginPath()
          ctx.arc(x, y, 15 * unit, 0, Math.PI * 2)
          ctx.fill()
        }
      }
    } else {
      const band = 60 * unit
      ctx.globalAlpha = 0.5
      for (let x = 0; x < w; x += band * 2) ctx.fillRect(x, 0, band, h)
      for (let y = 0; y < h; y += band * 2) ctx.fillRect(0, y, w, band)
    }
  }
  ctx.restore()
}
