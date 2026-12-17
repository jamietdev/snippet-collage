import { canvasSize, DEFAULT_OUTLINE, HISTORY_LIMIT, type PrintSize, type ShapeId } from '../config'
import { DEFAULT_BACKGROUND, type Background } from '../lib/backgrounds'
import { isLeaf, leafPlacement } from '../lib/leaves'
import { findSpot, mulberry32 } from '../lib/layout'
import { chooseLayout } from '../lib/taste'
import { isText, type TextStyle } from '../lib/text'
import type { ModelState, ProcessedCutout, Stage } from '../lib/segmentation/types'

export type AssetStatus = 'queued' | 'processing' | 'ready' | 'error'

/** An uploaded photo and, once processed, its cached cutout. Not part of undo history. */
export interface Asset {
  id: string
  name: string
  file: File
  status: AssetStatus
  stage?: Stage
  error?: string
  /** Small bitmap of the original, shown in the tray. */
  thumb?: ImageBitmap
  cutout?: ProcessedCutout
}

/** One cutout or text on the canvas. A cutout layer's id is its asset's id. */
export interface Layer {
  id: string
  x: number
  y: number
  /** Canvas units per cutout pixel. */
  scale: number
  rotation: number
  /** This sticker's own outline thickness; unset means the collage's. */
  outline?: number
  /** This sticker's own outline colour; unset means the collage's. */
  outlineColor?: string
  /** Set on text layers (ids "T…"), which have no asset. */
  text?: TextStyle
}

/** Leaves and text: on the canvas, but outside the automatic layout. */
export const floats = (id: string) => isLeaf(id) || isText(id)

/** Everything undo/redo covers. */
export interface Doc {
  ratio: ShapeId
  /** The print size typed in, when `ratio` is 'custom'. */
  custom?: PrintSize
  background: Background
  /** Outline thickness for every sticker that has not been given its own. */
  outline: number
  /** Outline colour for every sticker that has not been given its own. White if unset. */
  outlineColor?: string
  /** Bottom to top. */
  layers: Layer[]
  /** True while the layers are exactly what the automatic layout produced for `seed`. */
  auto: boolean
  seed: number
}

export interface State {
  assets: Asset[]
  doc: Doc
  past: Doc[]
  future: Doc[]
  selectedId: string | null
  model: ModelState
  /** False until any saved collage has been read back from storage. */
  hydrated: boolean
  /** Lets a run of similar edits (dragging a slider) share one undo step. */
  lastCommit: { key: string; at: number } | null
}

export type Action =
  | { type: 'assets/add'; assets: Asset[] }
  | { type: 'restore'; assets: Asset[]; doc: Doc | null }
  | { type: 'reset' }
  | { type: 'asset/patch'; id: string; patch: Partial<Asset> }
  | { type: 'asset/ready'; id: string; cutout: ProcessedCutout }
  | { type: 'asset/recut'; id: string; cutout: ProcessedCutout }
  | { type: 'asset/remove'; id: string }
  | { type: 'model'; model: ModelState }
  | { type: 'select'; id: string | null }
  | { type: 'commit'; update: (doc: Doc, assets: Asset[]) => Doc; key?: string; at: number }
  | { type: 'undo' }
  | { type: 'redo' }

export const initialState: State = {
  assets: [],
  doc: {
    ratio: 'square',
    background: DEFAULT_BACKGROUND,
    outline: DEFAULT_OUTLINE,
    outlineColor: '#ffffff',
    layers: [],
    auto: true,
    seed: 1,
  },
  past: [],
  future: [],
  selectedId: null,
  model: { phase: 'idle' },
  hydrated: false,
  lastCommit: null,
}

function layoutItems(ids: Set<string>, assets: Asset[]) {
  // Upload order, so a seed gives the same collage whatever order photos finish in.
  return assets
    .filter((a) => ids.has(a.id) && a.cutout && !isLeaf(a.id))
    .map((a) => ({ id: a.id, w: a.cutout!.width, h: a.cutout!.height }))
}

/**
 * Puts freshly laid-out photos back among what the layout does not control:
 * each sticker keeps its own outline, and leaves and text stay where they
 * were put, behind the photos if they were behind all of them.
 */
function settle(old: Layer[], placed: Layer[], w: number, h: number): Layer[] {
  const before = new Map(old.map((l) => [l.id, l]))
  const photos = placed.map((p) => {
    const was = before.get(p.id)
    return was ? { ...p, outline: was.outline, outlineColor: was.outlineColor } : p
  })
  const inside = (l: Layer) => ({ ...l, x: Math.min(l.x, w), y: Math.min(l.y, h) })
  const firstPhoto = old.findIndex((l) => !floats(l.id))
  const behind = old.slice(0, Math.max(0, firstPhoto)).map(inside)
  const front = old.slice(Math.max(0, firstPhoto)).filter((l) => floats(l.id)).map(inside)
  return [...behind, ...photos, ...front]
}

/** Re-runs the automatic layout over the doc's current layers. */
export function relayout(doc: Doc, assets: Asset[]): Doc {
  const { w, h } = canvasSize(doc)
  const items = layoutItems(new Set(doc.layers.map((l) => l.id)), assets)
  return { ...doc, auto: true, layers: settle(doc.layers, chooseLayout(items, w, h, doc.seed), w, h) }
}

/**
 * Adds a layer for a cutout. An untouched automatic layout is re-flowed to
 * make room; once anything has been edited by hand, the new cutout takes the
 * slot the layout would have given it and every other layer stays put.
 */
export function withLayer(doc: Doc, id: string, assets: Asset[]): Doc {
  if (doc.layers.some((l) => l.id === id)) return doc
  const ids = new Set(doc.layers.map((l) => l.id)).add(id)
  const { w, h } = canvasSize(doc)
  if (isLeaf(id)) {
    const cutout = assets.find((a) => a.id === id)?.cutout
    if (!cutout) return doc
    const count = doc.layers.filter((l) => isLeaf(l.id)).length
    return { ...doc, layers: [...doc.layers, { id, ...leafPlacement(count, cutout, w, h) }] }
  }
  const placed = chooseLayout(layoutItems(ids, assets), w, h, doc.seed)
  if (doc.auto) return { ...doc, layers: settle(doc.layers, placed, w, h) }
  const slot = placed.find((p) => p.id === id)
  const cutout = assets.find((a) => a.id === id)?.cutout
  if (!slot || !cutout) return doc
  return { ...doc, layers: [...doc.layers, { ...slot, ...openSpot(doc.layers, assets, cutout, slot.scale, w, h, doc.seed) }] }
}

/** A layer's footprint on the canvas, ignoring tilt. Text has none worth avoiding. */
function footprint(layer: Layer, assets: Asset[]) {
  const cutout = assets.find((a) => a.id === layer.id)?.cutout
  if (!cutout) return null
  const hw = (cutout.width * layer.scale) / 2
  const hh = (cutout.height * layer.scale) / 2
  return { x0: layer.x - hw, x1: layer.x + hw, y0: layer.y - hh, y1: layer.y + hh }
}

/**
 * Where a photo added to a hand-arranged collage goes: the most open part of
 * the canvas, at the size the layout would give it, shrunk until it fits
 * there without covering anyone. The rest of the arrangement is not touched.
 */
function openSpot(
  layers: Layer[],
  assets: Asset[],
  cutout: { width: number; height: number },
  scale: number,
  w: number,
  h: number,
  seed: number,
): Pick<Layer, 'x' | 'y' | 'scale'> {
  // Same arrangement, same spot: reducers must not depend on chance.
  const rand = mulberry32(seed * 31 + layers.length)
  // Cutouts rarely reach the sides of their box.
  const others = layers
    .map((l) => footprint(l, assets))
    .filter((b) => b !== null)
    .map((b) => ({ ...b, x0: b.x0 + (b.x1 - b.x0) * 0.1, x1: b.x1 - (b.x1 - b.x0) * 0.1 }))
  // Never more than about half the canvas.
  scale = Math.min(scale, (w * 0.55) / cutout.width, (h * 0.55) / cutout.height)
  let spot = findSpot(cutout.width * scale, cutout.height * scale, others, w, h, rand)
  for (let tries = 0; tries < 6 && spot.cost > 0.08; tries++) {
    scale *= 0.88
    spot = findSpot(cutout.width * scale, cutout.height * scale, others, w, h, rand)
  }
  return { x: spot.x, y: spot.y, scale }
}

function withoutLayer(doc: Doc, id: string): Doc {
  return { ...doc, layers: doc.layers.filter((l) => l.id !== id) }
}

function keepSelection(state: State): State {
  const { selectedId, doc } = state
  if (selectedId && !doc.layers.some((l) => l.id === selectedId)) {
    return { ...state, selectedId: null }
  }
  return state
}

export function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'assets/add':
      return { ...state, assets: [...state.assets, ...action.assets] }

    case 'restore': {
      // Saved photos first, then anything added while storage was being read.
      const assets = [...action.assets, ...state.assets]
      const ids = new Set(assets.map((a) => a.id))
      let doc = action.doc ?? state.doc
      doc = { ...doc, layers: doc.layers.filter((l) => ids.has(l.id) || (isText(l.id) && l.text)) }
      for (const a of state.assets) if (a.cutout) doc = withLayer(doc, a.id, assets)
      return { ...state, assets, doc, hydrated: true }
    }

    case 'reset':
      return { ...initialState, hydrated: true, model: state.model }

    case 'asset/patch':
      return {
        ...state,
        assets: state.assets.map((a) => (a.id === action.id ? { ...a, ...action.patch } : a)),
      }

    case 'asset/ready': {
      if (!state.assets.some((a) => a.id === action.id)) return state
      const assets = state.assets.map((a) =>
        a.id === action.id
          ? { ...a, status: 'ready' as const, cutout: action.cutout, stage: undefined, error: undefined }
          : a,
      )
      // An arriving photo is not an edit: it joins every history entry, so
      // undo never makes a photo vanish and never discards the user's work.
      const add = (doc: Doc) => withLayer(doc, action.id, assets)
      return {
        ...state,
        assets,
        doc: add(state.doc),
        past: state.past.map(add),
        future: state.future.map(add),
      }
    }

    case 'asset/recut': {
      const old = state.assets.find((a) => a.id === action.id)?.cutout
      if (!old) return state
      const next = action.cutout
      // The trimmed box changed, so move the layer by the same amount: every
      // pixel that was kept stays exactly where it was on the canvas.
      const dx = next.origin.x + next.width / 2 - (old.origin.x + old.width / 2)
      const dy = next.origin.y + next.height / 2 - (old.origin.y + old.height / 2)
      const shift = (doc: Doc): Doc => ({
        ...doc,
        layers: doc.layers.map((l) => {
          if (l.id !== action.id) return l
          const rad = (l.rotation * Math.PI) / 180
          return {
            ...l,
            x: l.x + (dx * Math.cos(rad) - dy * Math.sin(rad)) * l.scale,
            y: l.y + (dx * Math.sin(rad) + dy * Math.cos(rad)) * l.scale,
          }
        }),
      })
      return {
        ...state,
        assets: state.assets.map((a) => (a.id === action.id ? { ...a, cutout: next } : a)),
        doc: shift(state.doc),
        past: state.past.map(shift),
        future: state.future.map(shift),
      }
    }

    case 'asset/remove': {
      const drop = (doc: Doc) => withoutLayer(doc, action.id)
      return keepSelection({
        ...state,
        assets: state.assets.filter((a) => a.id !== action.id),
        doc: drop(state.doc),
        past: state.past.map(drop),
        future: state.future.map(drop),
      })
    }

    case 'model':
      return { ...state, model: action.model }

    case 'select':
      return state.selectedId === action.id ? state : { ...state, selectedId: action.id }

    case 'commit': {
      const doc = action.update(state.doc, state.assets)
      if (doc === state.doc) return state
      const merge =
        action.key !== undefined &&
        state.lastCommit?.key === action.key &&
        action.at - state.lastCommit.at < 900
      return keepSelection({
        ...state,
        doc,
        past: merge ? state.past : [...state.past, state.doc].slice(-HISTORY_LIMIT),
        future: [],
        lastCommit: action.key !== undefined ? { key: action.key, at: action.at } : null,
      })
    }

    case 'undo': {
      const previous = state.past[state.past.length - 1]
      if (!previous) return state
      return keepSelection({
        ...state,
        doc: previous,
        past: state.past.slice(0, -1),
        future: [state.doc, ...state.future],
        lastCommit: null,
      })
    }

    case 'redo': {
      const next = state.future[0]
      if (!next) return state
      return keepSelection({
        ...state,
        doc: next,
        past: [...state.past, state.doc],
        future: state.future.slice(1),
        lastCommit: null,
      })
    }
  }
}
