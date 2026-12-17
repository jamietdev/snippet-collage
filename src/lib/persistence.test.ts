import { describe, expect, it } from 'vitest'
import { initialState } from '../state/store'
import { freshCollageId, makeCutout, makePhoto } from '../test/fixtures'
import { deleteAsset, deleteCollageData, getSaveStatus, loadSession, saveAsset, saveDoc, type SavedCutout } from './persistence'
import type { ProcessedCutout } from './segmentation/types'

/** What the app stores of a cutout (as toSaved in useCollage does). */
const toSaved = ({ width, height, origin, full, field }: ProcessedCutout): SavedCutout => ({ width, height, origin, full, field })

const doc = { ...initialState.doc, outline: 22, ratio: 'portrait' as const }

describe('saving a collage in the browser', () => {
  it('reads back exactly what was saved', async () => {
    const id = freshCollageId()
    const cutout = toSaved(await makeCutout())
    const file = await makePhoto('beach.jpg')
    expect(await saveAsset(id, { id: 'p1', name: 'beach.jpg', file, cutout })).toBe(true)
    expect(await saveDoc(id, doc)).toBe(true)

    const session = await loadSession(id)
    expect(session.doc).toEqual(doc)
    expect(session.assets).toHaveLength(1)
    const [asset] = session.assets
    expect(asset.name).toBe('beach.jpg')
    expect(new Uint8Array(await asset.file.arrayBuffer())).toEqual(new Uint8Array(await file.arrayBuffer()))
    expect(asset.cutout?.width).toBe(cutout.width)
    expect(asset.cutout?.field.data).toEqual(cutout.field.data)
    expect(new Uint8Array(await asset.cutout!.full.arrayBuffer())).toEqual(new Uint8Array(await cutout.full.arrayBuffer()))
  })

  it('returns photos in the order they were added, not the order they were saved', async () => {
    const id = freshCollageId()
    for (const n of [10, 2, 1]) await saveAsset(id, { id: `p${n}`, name: `${n}.jpg`, file: await makePhoto(), cutout: null })
    const session = await loadSession(id)
    expect(session.assets.map((a) => a.id)).toEqual(['p1', 'p2', 'p10'])
  })

  it('saving again replaces the old version', async () => {
    const id = freshCollageId()
    await saveDoc(id, doc)
    await saveDoc(id, { ...doc, outline: 5 })
    expect((await loadSession(id)).doc?.outline).toBe(5)
  })

  it('forgets a deleted photo', async () => {
    const id = freshCollageId()
    await saveAsset(id, { id: 'p1', name: 'a.jpg', file: await makePhoto(), cutout: null })
    await saveAsset(id, { id: 'p2', name: 'b.jpg', file: await makePhoto(), cutout: null })
    await deleteAsset(id, 'p1')
    expect((await loadSession(id)).assets.map((a) => a.id)).toEqual(['p2'])
  })

  it('deleting a collage removes everything and leaves other collages alone', async () => {
    const gone = freshCollageId()
    const kept = freshCollageId()
    await saveDoc(gone, doc)
    await saveDoc(kept, doc)
    await deleteCollageData(gone)
    expect(await loadSession(gone)).toEqual({ doc: null, assets: [] })
    expect((await loadSession(kept)).doc).toEqual(doc)
  })

  it('an empty collage loads as empty', async () => {
    expect(await loadSession(freshCollageId())).toEqual({ doc: null, assets: [] })
  })

  it('reports when the last save finished', async () => {
    const id = freshCollageId()
    expect(getSaveStatus(id).savedAt).toBeNull()
    await saveDoc(id, doc)
    const status = getSaveStatus(id)
    expect(status.pending).toBe(0)
    expect(status.failed).toBe(false)
    expect(status.savedAt).not.toBeNull()
  })
})
