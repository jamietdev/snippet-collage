import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import { canvasSize, OUTLINE_COLOURS, PREVIEW_MAX_EDGE, WORKER_COUNT, type PrintSize, type ShapeId } from '../config'
import type { Background } from '../lib/backgrounds'
import { clearSession, deleteAsset, loadSession, saveAsset, saveDoc, type SavedCutout } from '../lib/persistence'
import { inMemory } from '../lib/keepFile'
import { isLeaf, type Leaf } from '../lib/leaves'
import { MAX_SIDE } from '../lib/layout'
import { createSegmentationClient, type SegmentationClient } from '../lib/segmentation/client'
import { NO_TIMINGS, type ModelState, type ProcessedCutout } from '../lib/segmentation/types'
import { track, trackAction, trackFeature, trackFirstEdit } from '../lib/analytics'
import { backgroundName, markTouchedUp, outlineBucket } from '../lib/collageStats'
import { DEFAULT_TEXT, isText, layoutText, TEXT_SIZE, type TextStyle } from '../lib/text'
import { floats, initialState, reducer, relayout, withLayer, type Asset, type Doc, type Layer } from './store'

export type ReorderMove = 'forward' | 'backward' | 'front' | 'back'

/** `?flaky` makes each photo's first attempt fail, to exercise the retry path. */
const FLAKY = new URLSearchParams(window.location.search).has('flaky')

function fileKey(file: File) {
  return `${file.name}:${file.size}:${file.lastModified}`
}

let lastId = 0

/**
 * A new id number, larger than any handed out before. It counts on from the
 * clock rather than from 1, so ids stay unique even when this module is
 * loaded again (a hot reload in development) while a collage is open, or when
 * photos are added before the saved ones have been read back. Ids stay
 * numeric and rising, which persistence uses to keep photos in order.
 */
function freshId(prefix: string) {
  lastId = Math.max(lastId + 1, Date.now() * 1000)
  return `${prefix}${lastId}`
}

/** Keeps new ids above one read back from storage. */
function noteId(id: string) {
  lastId = Math.max(lastId, Number(id.slice(1)) || 0)
}

// One segmentation client (a small worker pool), shared by every collage.
let client: SegmentationClient | null = null
let lastModel: ModelState = { phase: 'idle' }
let modelListener: ((model: ModelState) => void) | null = null
let modelDownloaded = false

function sharedClient() {
  client ??= createSegmentationClient((model) => {
    if (model.phase === 'download') modelDownloaded = true
    if (model.phase === 'ready') {
      console.info(`[snippet] model ready in ${Math.round(model.loadMs)} ms`)
      track('model_ready', { seconds: Math.round(model.loadMs / 100) / 10, first_time: modelDownloaded })
    }
    if (model.phase === 'error') track('model_failed', { reason: model.message.slice(0, 120) })
    lastModel = model
    modelListener?.(model)
  }, WORKER_COUNT)
  return client
}


export function toSaved({ width, height, origin, full, field }: ProcessedCutout): SavedCutout {
  return { width, height, origin, full, field }
}

/** Rebuilds the editing bitmap for a cutout read back from storage. */
async function revive(saved: SavedCutout): Promise<ProcessedCutout> {
  const fit = Math.min(1, PREVIEW_MAX_EDGE / Math.max(saved.width, saved.height))
  const preview = await createImageBitmap(saved.full, {
    resizeWidth: Math.max(1, Math.round(saved.width * fit)),
    resizeHeight: Math.max(1, Math.round(saved.height * fit)),
    resizeQuality: 'high',
  })
  return { ...saved, preview, timings: NO_TIMINGS }
}

export function useCollage(collageId: string) {
  const [state, dispatch] = useReducer(reducer, initialState)
  const stateRef = useRef(state)
  useEffect(() => {
    stateRef.current = state
  }, [state])

  // Processing bookkeeping lives outside React state: it must be readable
  // synchronously from async callbacks.
  const files = useRef(new Map<string, File>())
  const keys = useRef(new Map<string, string>())
  const queue = useRef<string[]>([])
  const running = useRef(0)
  const attempts = useRef(new Map<string, number>())
  const pumpRef = useRef(() => {})


  // While this collage is open it hears about the model's progress. On
  // leaving, a photo already being cut out still finishes and is saved;
  // photos that had not started wait until the collage is opened again.
  useEffect(() => {
    const waiting = queue
    modelListener = (model) => dispatch({ type: 'model', model })
    dispatch({ type: 'model', model: lastModel })
    return () => {
      modelListener = null
      waiting.current = []
    }
  }, [])

  const pump = useCallback(() => {
    while (running.current < WORKER_COUNT && queue.current.length > 0) {
      const id = queue.current.shift()!
      const file = files.current.get(id)
      if (!file) continue
      running.current++
      dispatch({ type: 'asset/patch', id, patch: { status: 'processing', stage: 'decode', error: undefined } })

      const attempt = (attempts.current.get(id) ?? 0) + 1
      attempts.current.set(id, attempt)
      const job =
        FLAKY && attempt === 1
          ? new Promise<never>((_, reject) =>
              setTimeout(() => reject(new Error('Simulated failure (?flaky test mode).')), 400),
            )
          : sharedClient().process(id, file, (stage) =>
              dispatch({ type: 'asset/patch', id, patch: { stage } }),
            )

      job
        .then((cutout) => {
          if (!files.current.has(id)) return cutout.preview.close()
          console.info(
            `[snippet] ${file.name}: ${Math.round(cutout.timings.totalMs)} ms ` +
              `(decode ${Math.round(cutout.timings.decodeMs)}, segment ${Math.round(cutout.timings.inferenceMs)}, ` +
              `outline+encode ${Math.round(cutout.timings.postMs)})`,
          )
          dispatch({ type: 'asset/ready', id, cutout })
          track('cutout_finished', { seconds: Math.round(cutout.timings.totalMs / 100) / 10 })
          void saveAsset(collageId, { id, name: file.name, file, cutout: toSaved(cutout) })
        })
        .catch((error: unknown) => {
          const message = error instanceof Error ? error.message : String(error)
          track('cutout_failed', { reason: message.slice(0, 120) })
          dispatch({ type: 'asset/patch', id, patch: { status: 'error', error: message, stage: undefined } })
        })
        .finally(() => {
          running.current--
          pumpRef.current()
        })
    }
  }, [collageId])

  useEffect(() => {
    pumpRef.current = pump
  }, [pump])

  // Bring back the collage saved in this browser, once.
  const restoring = useRef(false)
  useEffect(() => {
    if (restoring.current) return
    restoring.current = true
    void (async () => {
      const saved = await loadSession(collageId)
      const assets: Asset[] = []
      const unfinished: string[] = []
      const used = new Set(saved.doc?.layers?.map((l) => l.id))
      for (const id of used) if (isText(id)) noteId(id)
      for (const item of saved.assets) {
        if (isLeaf(item.id) && !used.has(item.id)) {
          // A leaf that was taken off the collage has no tray to wait in.
          void deleteAsset(collageId, item.id)
          continue
        }
        files.current.set(item.id, item.file)
        keys.current.set(item.id, fileKey(item.file))
        noteId(item.id)
        const cutout = item.cutout ? await revive(item.cutout).catch(() => null) : null
        if (cutout) assets.push({ id: item.id, name: item.name, file: item.file, status: 'ready', cutout })
        else {
          // Saved before it was cut out (or unreadable): process it again.
          assets.push({ id: item.id, name: item.name, file: item.file, status: 'queued' })
          unfinished.push(item.id)
        }
      }
      dispatch({ type: 'restore', assets, doc: saved.doc && Array.isArray(saved.doc.layers) ? saved.doc : null })
      if (unfinished.length > 0) {
        queue.current.push(...unfinished)
        sharedClient().preload()
        pumpRef.current()
      }
    })()
  }, [collageId])

  // Save the arrangement shortly after every change.
  const loadedDoc = useRef<Doc | null>(null)
  const docTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (!state.hydrated) return
    // What was just read back needs no saving (and must not overwrite newer
    // work from another tab).
    if (loadedDoc.current === null) {
      loadedDoc.current = state.doc
      return
    }
    docTimer.current = setTimeout(() => {
      docTimer.current = undefined
      void saveDoc(collageId, state.doc)
    }, 300)
    return () => clearTimeout(docTimer.current)
  }, [state.doc, state.hydrated, collageId])

  const commit = useCallback(
    (update: (doc: Doc, assets: Asset[]) => Doc, key?: string) =>
      dispatch({ type: 'commit', update, key, at: Date.now() }),
    [],
  )

  const actions = useMemo(() => {
    const editLayers = (fn: (layers: Layer[]) => Layer[]) =>
      commit((doc) => {
        const layers = fn(doc.layers)
        return layers === doc.layers ? doc : { ...doc, layers, auto: false }
      })

    const applyCut = (id: string, cutout: ProcessedCutout) => {
      const previous = stateRef.current.assets.find((a) => a.id === id)?.cutout
      const file = files.current.get(id)
      if (!file || !previous) return cutout.preview.close()
      dispatch({ type: 'asset/recut', id, cutout })
      void saveAsset(collageId, { id, name: file.name, file, cutout: toSaved(cutout) })
      setTimeout(() => previous.preview.close(), 1000)
    }

    /** Cutout of a picture that is already cut out: no model involved. */
    const finishPicture = async (file: Blob) => {
      const bitmap = await sharedClient().loadSource(file)
      const canvas = new OffscreenCanvas(bitmap.width, bitmap.height)
      const ctx = canvas.getContext('2d', { willReadFrequently: true })!
      ctx.drawImage(bitmap, 0, 0)
      bitmap.close()
      return sharedClient().finish(ctx.getImageData(0, 0, canvas.width, canvas.height))
    }

    const placeDesign = async (picked: File) => {
      const file = await inMemory(picked)
      const cutout = await finishPicture(file)
      const id = freshId('L')
      files.current.set(id, file)
      dispatch({ type: 'assets/add', assets: [{ id, name: file.name, file, status: 'ready', cutout }] })
      commit((doc, assets) => withLayer(doc, id, assets))
      dispatch({ type: 'select', id })
      void saveAsset(collageId, { id, name: file.name, file, cutout: toSaved(cutout) })
    }

    return {
      /** Places one of the ready-made designs on the collage and selects it. */
      async addLeaf(leaf: Leaf) {
        const blob = await fetch(leaf.full).then((r) => r.blob())
        await placeDesign(new File([blob], leaf.name, { type: blob.type }))
        track('design_added', { design: leaf.name })
      },

      /**
       * Places a picture of the person's own (best a PNG with a see-through
       * background) as a design: used as it is, without cutting anyone out.
       */
      async addDesign(file: File) {
        await placeDesign(file)
        track('design_added', { design: 'own' })
      },

      /** Returns how many files were new and how many were already in the session. */
      addFiles(list: File[]) {
        const added: Asset[] = []
        let duplicates = 0
        const known = new Set(keys.current.values())
        for (const file of list) {
          const key = fileKey(file)
          if (known.has(key)) {
            duplicates++
            continue
          }
          known.add(key)
          const id = freshId('p')
          files.current.set(id, file)
          keys.current.set(id, key)
          added.push({ id, name: file.name, file, status: 'queued' })
          void saveAsset(collageId, { id, name: file.name, file, cutout: null })
          // Swap the link to the file on disk for a copy in memory, read now
          // while the file is surely still there (see keepFile.ts).
          inMemory(file)
            .then((copy) => {
              if (files.current.get(id) !== file) return
              files.current.set(id, copy)
              dispatch({ type: 'asset/patch', id, patch: { file: copy } })
            })
            .catch(() => {})
          createImageBitmap(file, { resizeWidth: 160, resizeQuality: 'medium' })
            .then((thumb) => {
              if (files.current.has(id)) dispatch({ type: 'asset/patch', id, patch: { thumb } })
              else thumb.close()
            })
            .catch(() => {})
        }
        if (added.length > 0) {
          dispatch({ type: 'assets/add', assets: added })
          queue.current.push(...added.map((a) => a.id))
          sharedClient().preload()
          pump()
        }
        return { added: added.length, duplicates }
      },

      retry(id: string) {
        if (!files.current.has(id) || queue.current.includes(id)) return
        dispatch({ type: 'asset/patch', id, patch: { status: 'queued', error: undefined } })
        queue.current.push(id)
        pump()
      },

      /** Forgets a photo entirely and frees its cached cutout. */
      removeAsset(id: string) {
        const asset = stateRef.current.assets.find((a) => a.id === id)
        files.current.delete(id)
        keys.current.delete(id)
        attempts.current.delete(id)
        queue.current = queue.current.filter((q) => q !== id)
        dispatch({ type: 'asset/remove', id })
        void deleteAsset(collageId, id)
        // Close bitmaps only after the canvas has stopped drawing them.
        setTimeout(() => {
          asset?.thumb?.close()
          asset?.cutout?.preview.close()
        }, 1000)
      },

      /** The photo as the model saw it, for the touch-up editor. Caller closes it. */
      loadSource(id: string) {
        const file = files.current.get(id)
        if (!file) return Promise.reject(new Error('This photo is no longer available.'))
        return sharedClient().loadSource(file)
      },

      /** Decodes any photo the app can open (HEIC included), fitted to working size. Caller closes it. */
      decodeFile: (file: Blob) => sharedClient().loadSource(file),

      /** Replaces a cutout with a hand-edited one. The model is not run again. */
      async recut(id: string, pixels: ImageData) {
        applyCut(id, await sharedClient().finish(pixels))
        trackFirstEdit('touch_up')
        markTouchedUp(collageId)
      },

      /** Throws away hand edits: runs the model on the original photo again. */
      async resetCut(id: string) {
        const file = files.current.get(id)
        if (!file) throw new Error('This photo is no longer available.')
        if (isLeaf(id)) return applyCut(id, await finishPicture(file))
        applyCut(id, await sharedClient().process(`reset-${id}-${Date.now()}`, file, () => {}))
      },


      /** Forgets every photo and the saved collage. */
      clearAll() {
        trackAction('start_over')
        const old = stateRef.current.assets
        files.current.clear()
        keys.current.clear()
        attempts.current.clear()
        queue.current = []
        dispatch({ type: 'reset' })
        void clearSession(collageId)
        setTimeout(() => {
          for (const asset of old) {
            asset.thumb?.close()
            asset.cutout?.preview.close()
          }
        }, 1000)
      },

      select: (id: string | null) => dispatch({ type: 'select', id }),

      /**
       * Makes a cutout bigger or smaller about its centre, for when its corner
       * handles are out of reach. Never past the size limit, nor too small to grab.
       */
      resizeLayer: (id: string, factor: number) =>
        commit(
          (doc, assets) => {
            const cutout = assets.find((a) => a.id === id)?.cutout
            if (!cutout) return doc
            const { w, h } = canvasSize(doc)
            const most = Math.min((w * MAX_SIDE) / cutout.width, (h * MAX_SIDE) / cutout.height)
            const least = 60 / Math.max(cutout.width, cutout.height)
            return {
              ...doc,
              auto: doc.auto && floats(id),
              layers: doc.layers.map((l) =>
                l.id === id ? { ...l, scale: Math.min(Math.max(l.scale * factor, least), Math.max(most, l.scale)) } : l,
              ),
            }
          },
          `size-${id}`,
        ),

      updateLayer: (id: string, patch: Partial<Layer>) => {
        const how = patch.rotation !== undefined ? 'rotate' : patch.scale !== undefined ? 'resize' : 'drag'
        trackFirstEdit(how)
        trackFeature('arrange', how)
        // Moving a leaf or text is not arranging the photos: the automatic layout stays on.
        commit((doc) => ({
          ...doc,
          layers: doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)),
          auto: doc.auto && floats(id),
        }))
      },

      /** Puts a new text on the collage, in the middle and on top, and selects it. */
      addText: () => {
        trackAction('text', 'added')
        const id = freshId('T')
        commit((doc) => {
          const { w, h } = canvasSize(doc)
          const layer: Layer = { id, x: w / 2, y: h / 2, scale: (Math.min(w, h) * 0.11) / TEXT_SIZE, rotation: 0, text: { ...DEFAULT_TEXT } }
          return { ...doc, layers: [...doc.layers, layer] }
        })
        dispatch({ type: 'select', id })
        return id
      },

      /** Resizes a text from the size slider; one drag of it is one undo step. */
      setTextScale: (id: string, scale: number) =>
        commit(
          (doc) => ({ ...doc, layers: doc.layers.map((l) => (l.id === id ? { ...l, scale } : l)) }),
          `text-scale-${id}`,
        ),

      /** Changes what a text says or how it looks. Typing runs share one undo step. */
      setText: (id: string, patch: Partial<TextStyle>) => {
        // Only choices from the app's lists: never the words or a hand-picked colour.
        for (const key of Object.keys(patch) as (keyof TextStyle)[]) {
          if (key === 'font' || key === 'align') trackFeature(`text_${key}`, String(patch[key]))
          else {
            const value = patch[key]
            if (typeof value === 'boolean') trackFeature(`text_${key}`, value)
          }
        }
        return commit(
          (doc) => ({
            ...doc,
            layers: doc.layers.map((l) => (l.id === id && l.text ? { ...l, text: { ...l.text, ...patch } } : l)),
          }),
          `text-${id}-${Object.keys(patch).join()}`,
        )
      },

      /** Takes a cutout off the canvas. The photo stays in the tray. */
      deleteLayer: (id: string) =>
        commit((doc) => ({ ...doc, layers: doc.layers.filter((l) => l.id !== id), auto: doc.auto && floats(id) })),

      restoreLayer: (id: string) => commit((doc, assets) => withLayer(doc, id, assets)),

      reorder: (id: string, move: ReorderMove) => {
        trackAction('arrange', move)
        return editLayers((layers) => {
          const from = layers.findIndex((l) => l.id === id)
          if (from < 0) return layers
          const top = layers.length - 1
          const to = { forward: Math.min(top, from + 1), backward: Math.max(0, from - 1), front: top, back: 0 }[move]
          if (to === from) return layers
          const next = [...layers]
          next.splice(to, 0, ...next.splice(from, 1))
          return next
        })
      },

      /** Sets the stacking order outright (ids bottom to top), as after a drag in the layer list. */
      setLayerOrder: (ids: string[]) =>
        editLayers((layers) => {
          if (ids.length !== layers.length || ids.every((id, i) => layers[i].id === id)) return layers
          const byId = new Map(layers.map((l) => [l.id, l]))
          const next = ids.map((id) => byId.get(id))
          return next.every(Boolean) ? (next as Layer[]) : layers
        }),

      /**
       * Moves a cutout one step, measured in what you can see: past the nearest
       * cutout it overlaps, so the click always changes the picture. With
       * nothing overlapping in that direction it moves a single place.
       */
      step: (id: string, direction: 'up' | 'down') =>
        commit((doc, assets) => {
          const layers = doc.layers
          const from = layers.findIndex((l) => l.id === id)
          if (from < 0) return doc
          const cutouts = new Map(assets.map((a) => [a.id, a.cutout]))
          const half = (l: Layer) => {
            if (l.text) {
              const t = layoutText(l.text)
              return { w: (t.width * l.scale) / 2, h: (t.height * l.scale) / 2 }
            }
            const c = cutouts.get(l.id)
            return c ? { w: (c.width * l.scale) / 2, h: (c.height * l.scale) / 2 } : { w: 0, h: 0 }
          }
          const me = layers[from]
          const mine = half(me)
          const overlaps = (other: Layer) => {
            const theirs = half(other)
            return Math.abs(other.x - me.x) < mine.w + theirs.w && Math.abs(other.y - me.y) < mine.h + theirs.h
          }
          const delta = direction === 'up' ? 1 : -1
          let to = from + delta
          if (to < 0 || to >= layers.length) return doc
          for (let i = to; i >= 0 && i < layers.length; i += delta) {
            if (overlaps(layers[i])) {
              to = i
              break
            }
          }
          const next = [...layers]
          next.splice(to, 0, ...next.splice(from, 1))
          return { ...doc, layers: next, auto: false }
        }),

      shuffle: () => {
        trackFirstEdit('shuffle')
        trackFeature('layout', 'shuffle')
        return commit((doc, assets) => relayout({ ...doc, seed: doc.seed + 1 }, assets))
      },

      /** Picks a preset shape, or a typed-in print size (`ratio` 'custom'). */
      setRatio: (ratio: ShapeId, custom?: PrintSize) => {
        trackFeature('shape', ratio)
        return commit(
          (doc, assets) => {
            const next = { ...doc, ratio, custom: custom ?? doc.custom }
            const from = canvasSize(doc)
            const to = canvasSize(next)
            if (doc.ratio === ratio && from.w === to.w && from.h === to.h) {
              // Same canvas (say, inches switched to centimetres): just remember what was typed.
              return custom ? next : doc
            }
            if (doc.auto) return relayout(next, assets)
            // Hand-placed cutouts keep their relative position, and shrink with
            // the canvas so a narrower or shorter shape is not swamped by them.
            const sx = to.w / from.w
            const sy = to.h / from.h
            const fit = Math.min(1, sx, sy)
            return {
              ...next,
              layers: doc.layers.map((l) => ({ ...l, x: l.x * sx, y: l.y * sy, scale: l.scale * fit })),
            }
          },
          custom ? 'custom-size' : undefined,
        )
      },

      setBackground: (background: Background, key?: string) => {
        trackFeature('background', backgroundName(background))
        return commit((doc) => ({ ...doc, background }), key)
      },

      setOutline: (outline: number) => {
        trackFeature('outline', outlineBucket(outline))
        return commit((doc) => (doc.outline === outline ? doc : { ...doc, outline }), 'outline')
      },

      setOutlineColor: (outlineColor: string) => {
        const colour = outlineColor.toLowerCase()
        trackFeature('outline_colour', OUTLINE_COLOURS.includes(colour) ? colour : 'own')
        return commit((doc) => (doc.outlineColor === outlineColor ? doc : { ...doc, outlineColor }), 'outline-colour')
      },

      /**
       * Gives one sticker its own outline, or (with undefined values) hands it
       * back to the collage's setting. Not a layout change, so it leaves the
       * automatic arrangement alone.
       */
      setLayerOutline: (id: string, patch: Pick<Layer, 'outline' | 'outlineColor'>) => {
        trackFeature('outline_one_sticker', patch.outline === undefined ? 'reset' : outlineBucket(patch.outline))
        return commit(
          (doc) => ({ ...doc, layers: doc.layers.map((l) => (l.id === id ? { ...l, ...patch } : l)) }),
          `layer-outline-${id}`,
        )
      },

      /** Writes the arrangement straight away (Cmd/Ctrl+S) instead of after the usual short wait. */
      saveNow: () => {
        clearTimeout(docTimer.current)
        docTimer.current = undefined
        if (stateRef.current.hydrated) void saveDoc(collageId, stateRef.current.doc)
      },

      undo: () => {
        trackFeature('undo')
        dispatch({ type: 'undo' })
      },
      redo: () => {
        trackFeature('redo')
        dispatch({ type: 'redo' })
      },
    }
  }, [commit, pump, collageId])

  return { state, actions }
}

export type CollageActions = ReturnType<typeof useCollage>['actions']
