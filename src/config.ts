export type RatioId = 'square' | 'portrait' | 'story' | 'landscape' | 'print' | 'wide'

/** Canvas sizes in document units. Export multiplies these by a pixel ratio. */
export const RATIOS: Record<RatioId, { label: string; sub: string; w: number; h: number }> = {
  square: { label: 'Square', sub: '1:1', w: 1080, h: 1080 },
  portrait: { label: 'Portrait', sub: '4:5', w: 1080, h: 1350 },
  story: { label: 'Story', sub: '9:16', w: 1080, h: 1920 },
  landscape: { label: 'Landscape', sub: '5:4', w: 1350, h: 1080 },
  // A 6 × 8 inch print laid on its side: 8 wide, 6 tall.
  print: { label: '6 × 8 print, horizontal', sub: '8×6', w: 1440, h: 1080 },
  wide: { label: 'Wide', sub: '16:9', w: 1920, h: 1080 },
}

/** A preset shape, or a print size the user typed in. */
export type ShapeId = RatioId | 'custom'

export interface PrintSize {
  w: number
  h: number
  unit: 'in' | 'cm'
}

export const DEFAULT_PRINT: PrintSize = { w: 7, h: 5, unit: 'in' }

/**
 * The canvas size, in document units, for a collage. A custom print size keeps
 * the shorter side at 1080 like the presets, so outline widths and layouts
 * mean the same thing on every shape.
 */
export function canvasSize(doc: { ratio: ShapeId; custom?: PrintSize }): { w: number; h: number } {
  if (doc.ratio !== 'custom') return RATIOS[doc.ratio]
  const size = doc.custom ?? DEFAULT_PRINT
  const aspect = Math.min(4, Math.max(0.25, size.w / size.h || 1))
  return aspect >= 1 ? { w: Math.round(1080 * aspect), h: 1080 } : { w: 1080, h: Math.round(1080 / aspect) }
}

/** The physical size a collage is meant to be printed at, in inches, when it has one. */
export function printInches(doc: { ratio: ShapeId; custom?: PrintSize }): { w: number; h: number } | null {
  if (doc.ratio === 'print') return { w: 8, h: 6 }
  if (doc.ratio !== 'custom') return null
  const size = doc.custom ?? DEFAULT_PRINT
  const perInch = size.unit === 'cm' ? 2.54 : 1
  return { w: size.w / perInch, h: size.h / perInch }
}

/** The paper border drawn around the canvas while editing. Never exported. */
export type FrameStyle = 'none' | 'thin' | 'paper'
export const FRAME_WIDTH: Record<FrameStyle, number> = { none: 0, thin: 5, paper: 14 }

/**
 * Measured on an 8-core Apple M3, 12 photos: 1 worker 2.25 s/photo, 2 → 2.10,
 * 3 → 1.98, 4 → 1.74. The gain is modest because one worker already uses every
 * core, and each extra worker holds another copy of the model in memory, so
 * the pool is only used on machines that report plenty of both.
 */
const roomy =
  (globalThis.navigator?.hardwareConcurrency ?? 0) >= 8 &&
  ((globalThis.navigator as { deviceMemory?: number } | undefined)?.deviceMemory ?? 0) >= 8
const DEFAULT_WORKERS = roomy ? 4 : 1
function pickWorkerCount() {
  const forced = Number(new URLSearchParams(globalThis.location?.search ?? '').get('workers'))
  if (forced >= 1) return Math.min(4, Math.floor(forced))
  return DEFAULT_WORKERS
}
/**
 * Workers cutting out photos at the same time, each with its own copy of the
 * model and an equal share of the CPU's threads; one photo in flight per
 * worker. `?workers=N` overrides it, for measuring.
 */
export const WORKER_COUNT = pickWorkerCount()

/** Longest edge of the bitmap the editor draws; the full cutout is kept for export. */
export const PREVIEW_MAX_EDGE = 900

/** Outline thickness in document units (canvas is 1080 wide). */
export const DEFAULT_OUTLINE = 16
export const MAX_OUTLINE = 40
/** The outline colours offered as swatches; anything else was picked by hand. */
export const OUTLINE_COLOURS = ['#ffffff', '#111111']

/** Soft sticker shadow, in document units. */
export const SHADOW = { color: '#000000', opacity: 0.16, blur: 14, offsetY: 4 }

export const HISTORY_LIMIT = 100

/** Fewest cutouts that fill a canvas nicely: more for long, thin shapes. */
export function idealCount(size: { w: number; h: number }) {
  const stretch = Math.max(size.w / size.h, size.h / size.w)
  return Math.min(7, Math.round(4 * Math.sqrt(stretch) + (stretch > 1.2 ? 0.6 : 0)))
}

/** Deepest zoom of the editing view. 1 fits the whole collage. */
export const MAX_ZOOM = 4
