import type { Doc } from '../state/store'
import type { ProcessedCutout } from './segmentation/types'

/** A cutout as stored: everything except the editing bitmap, which is rebuilt on load. */
export type SavedCutout = Pick<ProcessedCutout, 'width' | 'height' | 'origin' | 'full' | 'field'>

export interface SavedAsset {
  id: string
  name: string
  /** The original photo. */
  file: File
  /** Null until the photo has been cut out. */
  cutout: SavedCutout | null
}

const ASSETS = 'assets'
const META = 'meta'

/** Each collage has its own database, so deleting one is a single call. */
function databaseName(collageId: string) {
  // Named before the app was renamed; changing it would lose everyone's saved collages.
  return collageId === 'default' ? 'posy' : `posy-${collageId}`
}

const opening = new Map<string, Promise<IDBDatabase>>()

function open(collageId: string) {
  let pending = opening.get(collageId)
  if (!pending) {
    pending = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(databaseName(collageId), 1)
      request.onupgradeneeded = () => {
        request.result.createObjectStore(ASSETS, { keyPath: 'id' })
        request.result.createObjectStore(META)
      }
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    opening.set(collageId, pending)
  }
  return pending
}

/** How saving is going for one collage, for the "Saved 5 s ago" note. */
export interface SaveStatus {
  /** Writes still running. */
  pending: number
  /** When the last write finished, or null if none has this visit. */
  savedAt: number | null
  /** The last write failed (private window, storage full). */
  failed: boolean
}

const IDLE: SaveStatus = { pending: 0, savedAt: null, failed: false }
const statuses = new Map<string, SaveStatus>()
const listeners = new Set<() => void>()

function setStatus(collageId: string, change: (s: SaveStatus) => SaveStatus) {
  statuses.set(collageId, change(statuses.get(collageId) ?? IDLE))
  listeners.forEach((l) => l())
}

export const getSaveStatus = (collageId: string) => statuses.get(collageId) ?? IDLE

export function subscribeSaveStatus(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

/**
 * Asks the browser not to clear our data on its own (when space runs low,
 * or Safari's 7-day rule). Asked once, after the first real save, because
 * Firefox shows a question and it should come when there is work to keep.
 * Chrome decides by itself; Safari may still clear the data.
 */
let askedToKeep = false
function askToKeep() {
  if (askedToKeep) return
  askedToKeep = true
  navigator.storage?.persist?.().catch(() => undefined)
}

/**
 * The collage lives in this browser's IndexedDB, on this device only. Saving
 * is best-effort: in a private window or with storage full, the app carries
 * on without it.
 */
async function write(collageId: string, stores: string[], work: (tx: IDBTransaction) => void): Promise<boolean> {
  setStatus(collageId, (s) => ({ ...s, pending: s.pending + 1 }))
  try {
    const db = await open(collageId)
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(stores, 'readwrite')
      work(tx)
      tx.oncomplete = () => resolve()
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
    setStatus(collageId, (s) => ({ pending: s.pending - 1, savedAt: Date.now(), failed: false }))
    askToKeep()
    return true
  } catch (error) {
    console.warn('[snippet] could not save the collage', error)
    setStatus(collageId, (s) => ({ ...s, pending: s.pending - 1, failed: true }))
    return false
  }
}

export const saveAsset = (collageId: string, asset: SavedAsset) =>
  write(collageId, [ASSETS], (tx) => tx.objectStore(ASSETS).put(asset))

export const deleteAsset = (collageId: string, id: string) =>
  write(collageId, [ASSETS], (tx) => tx.objectStore(ASSETS).delete(id))

export const saveDoc = (collageId: string, doc: Doc) =>
  write(collageId, [META], (tx) => tx.objectStore(META).put(doc, 'doc'))

export const clearSession = (collageId: string) =>
  write(collageId, [ASSETS, META], (tx) => {
    tx.objectStore(ASSETS).clear()
    tx.objectStore(META).clear()
  })

/** Permanently removes a collage's photos, cutouts and arrangement. */
export async function deleteCollageData(collageId: string) {
  try {
    const pending = opening.get(collageId)
    opening.delete(collageId)
    if (pending) (await pending).close()
    indexedDB.deleteDatabase(databaseName(collageId))
  } catch (error) {
    console.warn('[snippet] could not delete the collage', error)
  }
}

export async function loadSession(collageId: string): Promise<{ doc: Doc | null; assets: SavedAsset[] }> {
  try {
    const db = await open(collageId)
    return await new Promise((resolve, reject) => {
      const tx = db.transaction([ASSETS, META])
      const assets = tx.objectStore(ASSETS).getAll() as IDBRequest<SavedAsset[]>
      const doc = tx.objectStore(META).get('doc') as IDBRequest<Doc | undefined>
      tx.oncomplete = () => {
        const order = (a: SavedAsset) => Number(a.id.slice(1)) || 0
        resolve({ doc: doc.result ?? null, assets: assets.result.sort((a, b) => order(a) - order(b)) })
      }
      tx.onerror = tx.onabort = () => reject(tx.error)
    })
  } catch {
    return { doc: null, assets: [] }
  }
}
