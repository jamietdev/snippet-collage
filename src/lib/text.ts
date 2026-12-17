import '@fontsource-variable/figtree/wght-italic.css'
import '@fontsource-variable/fraunces/wght.css'
import '@fontsource-variable/fraunces/wght-italic.css'
import '@fontsource-variable/playfair-display/wght.css'
import '@fontsource-variable/playfair-display/wght-italic.css'
import '@fontsource/instrument-serif/400.css'
import '@fontsource/instrument-serif/400-italic.css'
import '@fontsource/bebas-neue/400.css'
import '@fontsource-variable/caveat/wght.css'
import '@fontsource/pacifico/400.css'
import '@fontsource/space-mono/400.css'
import '@fontsource/space-mono/700.css'
import '@fontsource/space-mono/400-italic.css'
import '@fontsource/space-mono/700-italic.css'

/** Fonts a text layer can use. `family` is the CSS name the font files register. */
export const FONTS = [
  { id: 'figtree', label: 'Figtree', family: "'Figtree Variable', sans-serif" },
  { id: 'fraunces', label: 'Fraunces', family: "'Fraunces Variable', serif" },
  { id: 'playfair', label: 'Playfair', family: "'Playfair Display Variable', serif" },
  { id: 'instrument', label: 'Instrument', family: "'Instrument Serif', serif" },
  { id: 'bebas', label: 'Bebas', family: "'Bebas Neue', sans-serif" },
  { id: 'caveat', label: 'Caveat', family: "'Caveat Variable', cursive" },
  { id: 'pacifico', label: 'Pacifico', family: "'Pacifico', cursive" },
  { id: 'mono', label: 'Space Mono', family: "'Space Mono', monospace" },
] as const
export type FontId = (typeof FONTS)[number]['id']

export type TextAlign = 'left' | 'center' | 'right'

/** What a text layer says and how it looks. Sizes are in document units at layer scale 1. */
export interface TextStyle {
  content: string
  font: FontId
  color: string
  bold: boolean
  italic: boolean
  underline: boolean
  strike: boolean
  caps: boolean
  align: TextAlign
  /** Extra space between letters, as a share of the font size. */
  spacing: number
  /** Line height, as a multiple of the font size. */
  lineHeight: number
  /** Outline around the letters, in document units at scale 1. 0 is none. */
  border: number
  borderColor: string
  /** Colour of a box behind the text, or null for none. */
  box: string | null
  shadow: boolean
}

/** Font size of every text layer at scale 1; the layer's scale sets how big it shows. */
export const TEXT_SIZE = 100

export const DEFAULT_TEXT: TextStyle = {
  content: 'Your text',
  font: 'figtree',
  color: '#26343d',
  bold: false,
  italic: false,
  underline: false,
  strike: false,
  caps: false,
  align: 'center',
  spacing: 0,
  lineHeight: 1.2,
  border: 0,
  borderColor: '#ffffff',
  box: null,
  shadow: false,
}

/** A placed text layer is told apart by its id ("T3" where a photo is "p3"). */
export const isText = (id: string) => id.startsWith('T')

export function fontFamily(font: FontId) {
  return (FONTS.find((f) => f.id === font) ?? FONTS[0]).family
}

export function fontString(style: TextStyle, size = TEXT_SIZE) {
  return `${style.italic ? 'italic ' : ''}${style.bold ? 700 : 400} ${size}px ${fontFamily(style.font)}`
}

/** Waits for the fonts these text layers use, so measuring and drawing use the real letters. */
export function loadFonts(styles: TextStyle[]) {
  const wanted = new Set(styles.map((s) => fontString(s)))
  return Promise.all([...wanted].map((f) => document.fonts.load(f).catch(() => []))).then(() => undefined)
}

export interface TextLayout {
  lines: { text: string; width: number }[]
  /** The whole block, padding included, in units at scale 1. */
  width: number
  height: number
  /** Space around the letters for the border and the box. */
  pad: number
}

let measurer: CanvasRenderingContext2D | null = null

function prepare(ctx: CanvasRenderingContext2D, style: TextStyle) {
  ctx.font = fontString(style)
  ctx.textBaseline = 'middle'
  ctx.textAlign = 'left'
  // Older browsers without letterSpacing simply draw without it.
  ;(ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing = `${style.spacing * TEXT_SIZE}px`
}

function shown(style: TextStyle) {
  const text = style.content.trim() ? style.content : ' '
  return (style.caps ? text.toUpperCase() : text).split('\n')
}

export function layoutText(style: TextStyle): TextLayout {
  measurer ??= document.createElement('canvas').getContext('2d')!
  prepare(measurer, style)
  const lines = shown(style).map((text) => ({ text, width: measurer!.measureText(text).width }))
  const pad = Math.max(style.border, style.box ? TEXT_SIZE * 0.28 : 0) + TEXT_SIZE * 0.06
  const widest = Math.max(TEXT_SIZE * 0.3, ...lines.map((l) => l.width))
  return {
    lines,
    width: widest + 2 * pad,
    height: lines.length * TEXT_SIZE * style.lineHeight + 2 * pad,
    pad,
  }
}

/**
 * Draws a text block with its top-left corner at (0, 0), in units at scale 1:
 * the caller sets the transform. `devicePerUnit` (device pixels per unit) is
 * only needed for the shadow, which canvas measures in device pixels.
 */
export function drawText(ctx: CanvasRenderingContext2D, style: TextStyle, layout: TextLayout, devicePerUnit: number) {
  const { lines, width, height, pad } = layout
  const lineH = TEXT_SIZE * style.lineHeight
  ctx.save()
  prepare(ctx, style)
  const shadow = () => {
    if (!style.shadow) return
    ctx.shadowColor = 'rgba(0, 0, 0, 0.28)'
    ctx.shadowBlur = TEXT_SIZE * 0.12 * devicePerUnit
    ctx.shadowOffsetY = TEXT_SIZE * 0.05 * devicePerUnit
  }
  const noShadow = () => {
    ctx.shadowColor = 'transparent'
  }

  if (style.box) {
    shadow()
    ctx.fillStyle = style.box
    ctx.fillRect(0, 0, width, height)
    noShadow()
  }

  const inner = width - 2 * pad
  const xOf = (w: number) =>
    pad + (style.align === 'left' ? 0 : style.align === 'right' ? inner - w : (inner - w) / 2)
  const yOf = (i: number) => pad + lineH * i + lineH / 2

  // Underline and strike-through, drawn as plain bars.
  const bar = TEXT_SIZE * (style.bold ? 0.075 : 0.055)
  const offsets: number[] = []
  if (style.underline) offsets.push(TEXT_SIZE * 0.42)
  if (style.strike) offsets.push(TEXT_SIZE * 0.02)
  const bars = lines.flatMap((l, i) => {
    if (!l.text.trim()) return []
    // Letter spacing adds a trailing gap after the last letter; leave it out.
    const w = Math.max(0, l.width - style.spacing * TEXT_SIZE)
    return offsets.map((offset) => ({ x: xOf(l.width), y: yOf(i) + offset - bar / 2, w }))
  })

  // The border goes underneath everything, so letters and bars keep their full shape.
  if (style.border > 0) {
    if (!style.box) shadow()
    ctx.strokeStyle = style.borderColor
    ctx.lineWidth = style.border * 2
    ctx.lineJoin = 'round'
    ctx.miterLimit = 2
    lines.forEach((l, i) => ctx.strokeText(l.text, xOf(l.width), yOf(i)))
    noShadow()
    ctx.fillStyle = style.borderColor
    for (const b of bars) ctx.fillRect(b.x - style.border, b.y - style.border, b.w + 2 * style.border, bar + 2 * style.border)
  }

  if (!style.box && style.border === 0) shadow()
  ctx.fillStyle = style.color
  lines.forEach((l, i) => ctx.fillText(l.text, xOf(l.width), yOf(i)))
  for (const b of bars) ctx.fillRect(b.x, b.y, b.w, bar)
  noShadow()
  ctx.restore()
}
