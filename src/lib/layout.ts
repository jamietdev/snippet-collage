export interface LayoutItem {
  id: string
  /** Cutout size in its own pixels. */
  w: number
  h: number
}

export interface Placement {
  id: string
  /** Centre, in canvas units. */
  x: number
  y: number
  /** Canvas units per cutout pixel. */
  scale: number
  rotation: number
}

/** Largest a cutout may be, as a share of the canvas side, so its corner handles stay reachable. */
export const MAX_SIDE = 0.85

/**
 * Share of the canvas the cutouts' boxes add up to, before any overlap. A
 * person fills well under their box, so this leaves little background while
 * the cutouts themselves barely touch.
 */
const COVER = [0, 0.45, 0.68, 0.78, 0.82, 0.85]
const coverFor = (n: number) => COVER[Math.min(n, COVER.length - 1)]

/** Relative areas cycled through the cutouts: a hero or two, some mid, some small. */
const AREAS = [2.6, 0.75, 1.3, 0.55, 1.9, 0.9, 0.62]

/** How much of a cutout may sit under others, as a share of its own box, before it is shrunk. */
const OVERLAP_OK = 0.08
/** Knobs on the generator. 1 is the built-in look. */
export interface LayoutStyle {
  /** Overall cutout size. */
  size: number
  /** How uneven the sizes are: 0 makes every cutout fill its cell alike. */
  variety: number
  /** How much cutouts are tilted: 0 is upright. */
  tilt: number
}

export const DEFAULT_STYLE: LayoutStyle = { size: 1, variety: 1, tilt: 1 }

export function mulberry32(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

interface Box {
  x0: number
  y0: number
  x1: number
  y1: number
}

/**
 * The part of a cutout that counts as filled. People rarely reach their box's
 * sides or top corners, so the sides are trimmed more than the top and bottom.
 */
function body(x: number, y: number, w: number, h: number): Box {
  return { x0: x - w * 0.4, x1: x + w * 0.4, y0: y - h * 0.47, y1: y + h * 0.5 }
}

function shared(a: Box, b: Box) {
  const w = Math.min(a.x1, b.x1) - Math.max(a.x0, b.x0)
  const h = Math.min(a.y1, b.y1) - Math.max(a.y0, b.y0)
  return w > 0 && h > 0 ? w * h : 0
}

/** The top of a box, where faces are. */
const head = (b: Box): Box => ({ ...b, y1: b.y0 + (b.y1 - b.y0) * 0.38 })

/**
 * How bad it is to put a w-by-h cutout centred at (x, y) among `others`:
 * mostly how much of it, or of them, would be covered, with faces counting
 * three times over, plus how much would hang off the canvas.
 */
function cost(x: number, y: number, w: number, h: number, others: Box[], W: number, H: number) {
  const me = body(x, y, w, h)
  const area = (me.x1 - me.x0) * (me.y1 - me.y0)
  const myHead = head(me)
  let covered = 0
  for (const b of others) {
    const s = shared(me, b)
    if (s === 0) continue
    // Measured against the smaller of the two, so a big cutout cannot swallow a small one cheaply.
    const theirs = (b.x1 - b.x0) * (b.y1 - b.y0)
    covered += s / Math.min(area, theirs) + (2 * (shared(myHead, b) + shared(me, head(b)))) / Math.min(area, theirs)
  }
  const inside = Math.max(0, Math.min(me.x1, W) - Math.max(me.x0, 0)) * Math.max(0, Math.min(me.y1, H) - Math.max(me.y0, 0))
  return covered + (1.5 * (area - inside)) / area
}

/**
 * The best centre for a w-by-h cutout among `others` (canvas boxes already
 * there): the open spot where it covers least, ties going to the spot furthest
 * from everything. Heads stay inside the top edge; a cutout near the bottom is
 * dropped onto it, which hides where its photo was cropped.
 */
export function findSpot(
  w: number,
  h: number,
  others: Box[],
  W: number,
  H: number,
  rand: () => number,
): { x: number; y: number; cost: number } {
  const STEPS = 12
  const jx = rand()
  const jy = rand()
  let best = { x: W / 2, y: H / 2, cost: Infinity }
  for (let gy = 0; gy < STEPS; gy++) {
    for (let gx = 0; gx < STEPS; gx++) {
      // Centres may sit a little past the sides, never above the top.
      const x = w * 0.45 + (W - w * 0.9) * ((gx + jx * 0.6) / (STEPS - 0.4))
      let y = h * 0.5 + (H - h) * ((gy + jy * 0.6) / (STEPS - 0.4))
      if (H - (y + h / 2) < h * 0.14) y = H - h * 0.5 + h * 0.03
      let c = cost(x, y, w, h, others, W, H)
      // Prefer empty regions: away from other cutouts' centres.
      let nearest = Math.hypot(W, H)
      for (const b of others) nearest = Math.min(nearest, Math.hypot((b.x0 + b.x1) / 2 - x, (b.y0 + b.y1) / 2 - y))
      c -= (0.05 * nearest) / Math.hypot(W, H)
      if (c < best.cost) best = { x, y, cost: c }
    }
  }
  return best
}

/**
 * Deterministic scrapbook layout. Cutouts get deliberately uneven sizes (a
 * hero or two, a few small ones), then go in biggest first, each to the open
 * spot where it covers least of what is already down. A cutout that cannot
 * find room is shrunk until it can. Finally everything is nudged apart and
 * grown together until the canvas is full but faces stay clear.
 *
 * Returned bottom-to-top: lower cutouts are drawn over higher ones, so an
 * overlap covers someone's feet, not their face.
 */
export function autoLayout(
  items: LayoutItem[],
  W: number,
  H: number,
  seed: number,
  style: LayoutStyle = DEFAULT_STYLE,
): Placement[] {
  const n = items.length
  if (n === 0) return []
  const rand = mulberry32(seed * 9973 + n * 131 + 7)

  const order = [...items]
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1))
    ;[order[i], order[j]] = [order[j], order[i]]
  }

  // Target area for each, as a share of the canvas.
  const shift = Math.floor(rand() * AREAS.length)
  const weights = order.map((_, k) => {
    const base = n === 2 ? [1.35, 0.75][k] : AREAS[(k + shift) % AREAS.length]
    return Math.max(0.15, 1 + (base - 1) * style.variety) * (0.92 + rand() * 0.16)
  })
  const total = weights.reduce((a, b) => a + b, 0)
  const cover = coverFor(n) * style.size ** 2
  const maxScale = (it: LayoutItem) => Math.min((W * MAX_SIDE) / it.w, (H * MAX_SIDE) / it.h)
  // A wide group photo is sized somewhere between its box and one person, so
  // its faces do not come out tiny next to a single portrait.
  const effective = (it: LayoutItem) => it.h * Math.min(it.w, Math.sqrt(it.w * it.h * 0.6))
  const sized = order.map((it, k) => ({
    it,
    scale: Math.min(Math.sqrt((W * H * cover * weights[k]) / total / effective(it)), maxScale(it)),
  }))
  sized.sort((a, b) => b.it.w * b.it.h * b.scale ** 2 - a.it.w * a.it.h * a.scale ** 2)

  type Spot = { it: LayoutItem; x: number; y: number; scale: number }
  const spots: Spot[] = []
  const boxOf = (s: Spot) => body(s.x, s.y, s.it.w * s.scale, s.it.h * s.scale)
  for (const { it, scale: start } of sized) {
    let scale = start
    let spot = findSpot(it.w * scale, it.h * scale, spots.map(boxOf), W, H, rand)
    for (let tries = 0; tries < 3 && spot.cost > OVERLAP_OK; tries++) {
      scale *= 0.88
      spot = findSpot(it.w * scale, it.h * scale, spots.map(boxOf), W, H, rand)
    }
    spots.push({ it, x: spot.x, y: spot.y, scale })
  }

  if (n > 1) settleSpots(spots, W, H, cover, maxScale)

  const tiltMax = n === 1 ? 3 : 6
  const placed = spots.map((s) => ({
    id: s.it.id,
    x: s.x,
    y: s.y,
    scale: s.scale,
    rotation: (rand() * 2 - 1) * tiltMax * style.tilt,
  }))
  // Lower on the canvas is drawn later; among equals, smaller on top.
  const bottom = new Map(spots.map((s) => [s.it.id, s.y + (s.it.h * s.scale) / 2]))
  placed.sort((a, b) => bottom.get(a.id)! - bottom.get(b.id)! || b.scale - a.scale)
  return placed
}

/**
 * Pushes overlapping cutouts apart and keeps them on the canvas, then grows
 * all of them a step at a time while the canvas still has room, undoing the
 * last step once it makes faces overlap.
 */
function settleSpots(
  spots: { it: LayoutItem; x: number; y: number; scale: number }[],
  W: number,
  H: number,
  cover: number,
  maxScale: (it: LayoutItem) => number,
) {
  const boxes = () => spots.map((s) => body(s.x, s.y, s.it.w * s.scale, s.it.h * s.scale))
  const clamp = (s: (typeof spots)[number]) => {
    const w = s.it.w * s.scale
    const h = s.it.h * s.scale
    s.x = Math.min(W - w * 0.45, Math.max(w * 0.45, s.x))
    s.y = Math.min(H - h * 0.5 + h * 0.03, Math.max(h * 0.5, s.y))
  }
  const relax = () => {
    for (let round = 0; round < 24; round++) {
      const b = boxes()
      let moved = false
      for (let i = 0; i < spots.length; i++) {
        for (let j = i + 1; j < spots.length; j++) {
          const ox = Math.min(b[i].x1, b[j].x1) - Math.max(b[i].x0, b[j].x0)
          const oy = Math.min(b[i].y1, b[j].y1) - Math.max(b[i].y0, b[j].y0)
          if (ox <= 0 || oy <= 0) continue
          moved = true
          // Separate along the shorter overlap, the smaller cutout moving more.
          const ai = spots[i].it.w * spots[i].it.h * spots[i].scale ** 2
          const aj = spots[j].it.w * spots[j].it.h * spots[j].scale ** 2
          const share = ai / (ai + aj)
          if (ox < oy) {
            const d = (ox / 2) * (spots[i].x < spots[j].x ? -1 : 1)
            spots[i].x += d * (1 - share) * 1.2
            spots[j].x -= d * share * 1.2
          } else {
            const d = (oy / 2) * (spots[i].y < spots[j].y ? -1 : 1)
            spots[i].y += d * (1 - share) * 1.2
            spots[j].y -= d * share * 1.2
          }
        }
      }
      for (const s of spots) clamp(s)
      if (!moved) break
    }
  }
  const crowding = () => {
    const b = boxes()
    let worst = 0
    for (let i = 0; i < b.length; i++) {
      const area = (b[i].x1 - b[i].x0) * (b[i].y1 - b[i].y0)
      let under = 0
      for (let j = 0; j < b.length; j++) if (j !== i) under += shared(head(b[i]), b[j])
      worst = Math.max(worst, under / area)
    }
    return worst
  }
  const covered = () => {
    const G = 20
    const b = boxes()
    let filled = 0
    for (let gy = 0; gy < G; gy++) {
      for (let gx = 0; gx < G; gx++) {
        const x = ((gx + 0.5) / G) * W
        const y = ((gy + 0.5) / G) * H
        if (b.some((r) => x > r.x0 && x < r.x1 && y > r.y0 && y < r.y1)) filled++
      }
    }
    return filled / (G * G)
  }

  relax()
  // Grow towards the target fill while faces stay clear.
  const goal = Math.min(0.8, cover * 0.9)
  for (let step = 0; step < 8 && covered() < goal; step++) {
    const saved = spots.map((s) => ({ x: s.x, y: s.y, scale: s.scale }))
    const before = crowding()
    for (const s of spots) s.scale = Math.min(s.scale * 1.05, maxScale(s.it))
    for (const s of spots) clamp(s)
    relax()
    if (crowding() > Math.max(before, 0.04)) {
      spots.forEach((s, k) => Object.assign(s, saved[k]))
      break
    }
  }
}
