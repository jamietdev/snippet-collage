import { autoLayout, DEFAULT_STYLE, mulberry32, type LayoutItem, type LayoutStyle, type Placement } from './layout'

/**
 * Learns how one person likes their collages arranged, from the collages they
 * arrange by hand, and steers the automatic layout towards it.
 *
 * How it works, in three steps:
 *
 * 1. Every layout is boiled down to a few numbers (FEATURES below).
 * 2. For each hand-arranged collage we store how those numbers differ from
 *    what the built-in layout would have produced for the same cutouts. The
 *    average difference is the person's taste; features they are consistent
 *    about count for more than ones that vary from collage to collage.
 * 3. When a layout is needed, the generator is run with many different knob
 *    settings and the candidate whose numbers land closest to "built-in plus
 *    taste" wins.
 *
 * It is a small statistical model, not a neural network: it trains instantly,
 * works from the first collage, and everything stays in localStorage. What it
 * cannot learn is anything the generator has no knob for, such as "the tallest
 * person always goes in the middle".
 */

const FEATURES = ['size', 'variety', 'coverage', 'overlap', 'hidden', 'tilt', 'offCanvas', 'grounded'] as const
type Vector = number[]

/** Pretend-observations of "no change", so one collage does not swing everything. */
const PRIOR_WEIGHT = 1.5
/** Assumed spread of a preference before there is evidence (standard deviation 0.06). */
const PRIOR_VARIANCE = 0.0036

const TRAITS: [feature: (typeof FEATURES)[number], threshold: number, more: string, less: string][] = [
  ['size', 0.015, 'bigger cutouts', 'smaller cutouts'],
  ['variety', 0.04, 'more mixed sizes', 'more even sizes'],
  ['tilt', 0.04, 'more tilt', 'straighter cutouts'],
  ['overlap', 0.03, 'more overlap', 'more breathing room'],
  ['coverage', 0.04, 'a fuller canvas', 'more background showing'],
  ['hidden', 0.03, 'more layering over faces', 'faces kept clear'],
]

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
  area: number
  rotation: number
}

function toBoxes(items: LayoutItem[], placed: Placement[]): Box[] {
  const size = new Map(items.map((it) => [it.id, it]))
  const boxes: Box[] = []
  for (const p of placed) {
    const item = size.get(p.id)
    if (!item) continue
    const w = item.w * p.scale
    const h = item.h * p.scale
    boxes.push({ x0: p.x - w / 2, y0: p.y - h / 2, x1: p.x + w / 2, y1: p.y + h / 2, area: w * h, rotation: p.rotation })
  }
  return boxes
}

/** Is the point inside the box, ignoring its outer 8% (cutouts rarely fill their corners)? */
function covers(b: Box, x: number, y: number) {
  const mx = (b.x1 - b.x0) * 0.08
  const my = (b.y1 - b.y0) * 0.08
  return x > b.x0 + mx && x < b.x1 - mx && y > b.y0 + my && y < b.y1 - my
}

/** Describes a layout (bottom-to-top placements) as numbers between 0 and 1. */
export function layoutFeatures(items: LayoutItem[], placed: Placement[], W: number, H: number): Vector {
  const boxes = toBoxes(items, placed)
  const n = boxes.length
  if (n === 0) return FEATURES.map(() => 0)
  const total = boxes.reduce((sum, b) => sum + b.area, 0)

  // size, variety: how big cutouts are relative to the canvas, and how unequal.
  const sides = boxes.map((b) => Math.sqrt(b.area / (W * H)))
  const size = sides.reduce((a, b) => a + b, 0) / n
  const variety = Math.sqrt(sides.reduce((sum, s) => sum + (s - size) ** 2, 0) / n) / size

  // coverage: share of the canvas with a cutout on it.
  const GRID = 18
  let filled = 0
  for (let gy = 0; gy < GRID; gy++) {
    for (let gx = 0; gx < GRID; gx++) {
      const x = ((gx + 0.5) / GRID) * W
      const y = ((gy + 0.5) / GRID) * H
      if (boxes.some((b) => covers(b, x, y))) filled++
    }
  }

  // overlap: how much cutouts sit on top of each other.
  let shared = 0
  for (let i = 0; i < n; i++) {
    for (let j = i + 1; j < n; j++) {
      const w = Math.min(boxes[i].x1, boxes[j].x1) - Math.max(boxes[i].x0, boxes[j].x0)
      const h = Math.min(boxes[i].y1, boxes[j].y1) - Math.max(boxes[i].y0, boxes[j].y0)
      if (w > 0 && h > 0) shared += w * h
    }
  }

  // hidden: how much of each cutout's top (where faces are) is under another.
  let hidden = 0
  for (let i = 0; i < n; i++) {
    const b = boxes[i]
    let hits = 0
    for (let sy = 0; sy < 3; sy++) {
      for (let sx = 0; sx < 5; sx++) {
        const x = b.x0 + ((sx + 0.5) / 5) * (b.x1 - b.x0)
        const y = b.y0 + ((sy + 0.5) / 3) * (b.y1 - b.y0) * 0.4
        for (let j = i + 1; j < n; j++) {
          if (covers(boxes[j], x, y)) {
            hits++
            break
          }
        }
      }
    }
    hidden += hits / 15
  }

  let outside = 0
  let grounded = 0
  let tilt = 0
  for (const b of boxes) {
    const w = Math.max(0, Math.min(b.x1, W) - Math.max(b.x0, 0))
    const h = Math.max(0, Math.min(b.y1, H) - Math.max(b.y0, 0))
    outside += b.area - w * h
    if (b.y1 >= H * 0.985) grounded++
    tilt += Math.min(1, Math.abs(b.rotation) / 20)
  }

  return [
    Math.min(1, size),
    Math.min(1, variety),
    filled / (GRID * GRID),
    Math.min(1, shared / total),
    hidden / n,
    tilt / n,
    outside / total,
    grounded / n,
  ]
}

// ---------------------------------------------------------------- storage

interface Sample {
  /** The collage it came from. Each collage contributes one, kept up to date. */
  id: string
  at: number
  /** Hand-arranged features minus built-in features, for the same cutouts. */
  delta: Vector
}

interface Stored {
  enabled: boolean
  samples: Sample[]
}

export interface TasteState {
  enabled: boolean
  /** Hand-arranged collages learned from. */
  count: number
  /** Plain-language tendencies, strongest first. */
  traits: string[]
}

const KEY = 'posy.taste'
const MAX_SAMPLES = 200

function read(): Stored {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Stored | null
    if (saved && Array.isArray(saved.samples)) {
      return {
        enabled: saved.enabled !== false,
        samples: saved.samples.filter((s) => Array.isArray(s.delta) && s.delta.length === FEATURES.length),
      }
    }
  } catch {
    // Unreadable or unavailable: start with nothing learned.
  }
  return { enabled: true, samples: [] }
}

let stored = read()
let model = fit(stored.samples)
let snapshot = describe()
let version = 0
const listeners = new Set<() => void>()
const cache = new Map<string, Placement[]>()

function changed() {
  model = fit(stored.samples)
  snapshot = describe()
  version++
  cache.clear()
  try {
    localStorage.setItem(KEY, JSON.stringify(stored))
  } catch {
    // Not saved; still applies for this visit.
  }
  for (const listener of listeners) listener()
}

export function subscribeTaste(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export const getTaste = (): TasteState => snapshot

export function setTasteEnabled(enabled: boolean) {
  stored = { ...stored, enabled }
  changed()
}

export function forgetTaste() {
  stored = { ...stored, samples: [] }
  changed()
}

// ------------------------------------------------------------------ model

interface Model {
  /** Expected shift from the built-in layout, already shrunk for small samples. */
  shift: Vector
  /** How much each feature counts: one over its variance. */
  weight: Vector
}

function fit(samples: Sample[]): Model | null {
  const n = samples.length
  if (n === 0) return null
  const shift: Vector = []
  const weight: Vector = []
  for (let f = 0; f < FEATURES.length; f++) {
    const mean = samples.reduce((sum, s) => sum + s.delta[f], 0) / n
    const spread = samples.reduce((sum, s) => sum + (s.delta[f] - mean) ** 2, 0)
    shift.push((mean * n) / (n + PRIOR_WEIGHT))
    weight.push((n + PRIOR_WEIGHT) / (spread + PRIOR_WEIGHT * PRIOR_VARIANCE))
  }
  return { shift, weight }
}

function describe(): TasteState {
  const traits: { text: string; strength: number }[] = []
  if (model) {
    for (const [feature, threshold, more, less] of TRAITS) {
      const value = model.shift[FEATURES.indexOf(feature)]
      if (Math.abs(value) >= threshold) traits.push({ text: value > 0 ? more : less, strength: Math.abs(value) / threshold })
    }
  }
  traits.sort((a, b) => b.strength - a.strength)
  return { enabled: stored.enabled, count: stored.samples.length, traits: traits.slice(0, 3).map((t) => t.text) }
}

// --------------------------------------------------------------- learning

/**
 * Records what a collage's current arrangement says about taste. Call it
 * whenever a collage changes: `placed` is null while the layout is still the
 * automatic one, which is no evidence and removes that collage's sample.
 */
export function observeCollage(
  collageId: string,
  items: LayoutItem[],
  placed: Placement[] | null,
  W: number,
  H: number,
  seed: number,
) {
  if (!stored.enabled) return
  const existing = stored.samples.find((s) => s.id === collageId)
  let delta: Vector | null = null
  if (placed && placed.length >= 2) {
    const used = new Set(placed.map((p) => p.id))
    const present = items.filter((it) => used.has(it.id))
    const mine = layoutFeatures(present, placed, W, H)
    const builtIn = layoutFeatures(present, autoLayout(present, W, H, seed), W, H)
    delta = mine.map((value, f) => value - builtIn[f])
    if (delta.every((d) => Math.abs(d) < 0.004)) delta = null
  }
  if (!delta && !existing) return
  if (delta && existing && delta.every((d, f) => Math.abs(d - existing.delta[f]) < 0.002)) return
  const others = stored.samples.filter((s) => s.id !== collageId)
  stored = {
    ...stored,
    samples: delta ? [...others, { id: collageId, at: Date.now(), delta }].slice(-MAX_SAMPLES) : others,
  }
  changed()
}

// -------------------------------------------------------------- generating

const CANDIDATES = 60

/**
 * The layout to use for these cutouts. With nothing learned (or learning
 * switched off) this is exactly the built-in layout. Otherwise the generator
 * is tried with many knob settings and the result closest to the learned
 * taste is returned. Same inputs and same taste always give the same layout.
 */
export function chooseLayout(items: LayoutItem[], W: number, H: number, seed: number): Placement[] {
  const builtIn = autoLayout(items, W, H, seed)
  if (!model || !stored.enabled || items.length < 2) return builtIn

  const key = `${version}|${W}x${H}|${seed}|${items.map((it) => `${it.id}:${it.w}x${it.h}`).join(',')}`
  const cached = cache.get(key)
  if (cached) return cached

  const base = layoutFeatures(items, builtIn, W, H)
  const target = base.map((value, f) => value + model!.shift[f])
  const distance = (placed: Placement[]) => {
    const features = layoutFeatures(items, placed, W, H)
    let sum = 0
    for (let f = 0; f < features.length; f++) sum += model!.weight[f] * (features[f] - target[f]) ** 2
    return sum
  }

  const rand = mulberry32(seed * 7919 + items.length * 53 + 11)
  let best = builtIn
  let bestDistance = distance(builtIn)
  for (let c = 0; c < CANDIDATES; c++) {
    const style: LayoutStyle = {
      size: DEFAULT_STYLE.size * (0.7 + rand() * 0.85),
      variety: rand() * 1.8,
      tilt: rand() * 2.1,
    }
    const placed = autoLayout(items, W, H, seed, style)
    const d = distance(placed)
    if (d < bestDistance) {
      best = placed
      bestDistance = d
    }
  }
  if (cache.size > 80) cache.clear()
  cache.set(key, best)
  return best
}
