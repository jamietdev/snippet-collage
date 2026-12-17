import { describe, expect, it } from 'vitest'
import { initialState, type Doc } from '../state/store'
import { makeCutout, makePhoto } from '../test/fixtures'
import { collageFileName, importCollage, isCollageFileName, readCollageFile, writeCollageFile, type CollageFile } from './collageFile'
import { deleteCollageData, loadSession, type SavedAsset } from './persistence'
import { DEFAULT_TEXT } from './text'

const doc: Doc = {
  ...initialState.doc,
  ratio: 'landscape',
  outline: 18,
  layers: [
    { id: 'p1', x: 300, y: 400, scale: 0.8, rotation: -6 },
    { id: 'T1', x: 500, y: 100, scale: 1, rotation: 0, text: { ...DEFAULT_TEXT, content: 'Happy birthday' } },
  ],
}

async function sampleCollage(): Promise<CollageFile> {
  const { width, height, origin, full, field } = await makeCutout()
  const asset: SavedAsset = { id: 'p1', name: 'beach.jpg', file: await makePhoto('beach.jpg'), cutout: { width, height, origin, full, field } }
  return { name: 'Mum’s 60th', thumb: 'data:image/jpeg;base64,AAAA', doc, assets: [asset] }
}

const bytes = async (blob: Blob) => new Uint8Array(await blob.arrayBuffer())

/** Rewrites a file's JSON header, keeping its parts. */
async function withHeader(file: Blob, change: (header: Record<string, unknown>) => void) {
  const buffer = await file.arrayBuffer()
  const length = new DataView(buffer).getUint32(12, true)
  const header = JSON.parse(new TextDecoder().decode(buffer.slice(16, 16 + length)))
  change(header)
  const json = new TextEncoder().encode(JSON.stringify(header))
  const prefix = new Uint8Array(buffer.slice(0, 16))
  new DataView(prefix.buffer).setUint32(12, json.byteLength, true)
  return new Blob([prefix, json, buffer.slice(16 + length)])
}

describe('collage files', () => {
  it('opens a saved file with everything in it unchanged', async () => {
    const original = await sampleCollage()
    const opened = await readCollageFile(writeCollageFile(original))

    expect(opened.name).toBe(original.name)
    expect(opened.thumb).toBe(original.thumb)
    expect(opened.doc).toEqual({ ...doc, custom: undefined, outlineColor: '#ffffff', layers: opened.doc!.layers })
    expect(opened.doc!.layers.map((l) => [l.id, l.x, l.y, l.scale, l.rotation])).toEqual(doc.layers.map((l) => [l.id, l.x, l.y, l.scale, l.rotation]))
    expect(opened.doc!.layers[1].text?.content).toBe('Happy birthday')

    const [a] = opened.assets
    const [b] = original.assets
    expect(a.file).toBeInstanceOf(File)
    expect(a.file.name).toBe('beach.jpg')
    expect(await bytes(a.file)).toEqual(await bytes(b.file))
    expect(await bytes(a.cutout!.full)).toEqual(await bytes(b.cutout!.full))
    expect(a.cutout!.field.data).toBeInstanceOf(Float32Array)
    expect(a.cutout!.field.data).toEqual(b.cutout!.field.data)
  })

  it('opens a file whose photo has not been cut out yet', async () => {
    const opened = await readCollageFile(writeCollageFile({ name: 'x', doc: null, assets: [{ id: 'p1', name: 'a.jpg', file: await makePhoto(), cutout: null }] }))
    expect(opened.doc).toBeNull()
    expect(opened.assets[0].cutout).toBeNull()
  })

  it('refuses a file that is not a Snippet file', async () => {
    await expect(readCollageFile(await makePhoto())).rejects.toThrow('not a Snippet file')
    await expect(readCollageFile(new Blob(['POSY']))).rejects.toThrow('not a Snippet file')
  })

  it('refuses a cut-off file', async () => {
    const file = writeCollageFile(await sampleCollage())
    await expect(readCollageFile(file.slice(0, file.size - 100))).rejects.toThrow('incomplete')
  })

  it('refuses a file from a newer version', async () => {
    const buffer = await writeCollageFile(await sampleCollage()).arrayBuffer()
    new DataView(buffer).setUint32(8, 99, true)
    await expect(readCollageFile(new Blob([buffer]))).rejects.toThrow('newer version')
  })

  it('cleans up a damaged or crafted file instead of trusting it', async () => {
    const file = await withHeader(writeCollageFile(await sampleCollage()), (h) => {
      const d = h.doc as Record<string, unknown>
      d.ratio = 'enormous'
      d.outline = 9999
      d.outlineColor = 'url(https://example.com/x)'
      d.layers = [...(d.layers as unknown[]), { id: 'p9', x: 'left', y: 0, scale: 1, rotation: 0 }]
      h.name = '   '
      h.thumb = 'https://example.com/tracker.png'
    })
    const opened = await readCollageFile(file)
    expect(opened.doc!.ratio).toBe('square')
    expect(opened.doc!.outline).toBeLessThanOrEqual(40)
    expect(opened.doc!.outlineColor).toBeUndefined()
    expect(opened.doc!.layers.map((l) => l.id)).toEqual(['p1', 'T1'])
    expect(opened.name).toBe('Untitled collage')
    expect(opened.thumb).toBeUndefined()
  })

  it('ignores keys that would change built-in objects', async () => {
    const file = await withHeader(writeCollageFile(await sampleCollage()), (h) => {
      ;(h.doc as Record<string, unknown>).background = JSON.parse('{"__proto__": {"polluted": true}, "kind": "solid", "color": "#000000"}')
    })
    await readCollageFile(file)
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('opening a file makes a new collage and leaves the others alone', async () => {
    const meta = await importCollage(await sampleCollage())
    try {
      expect(meta.name).toBe('Mum’s 60th')
      const session = await loadSession(meta.id)
      expect(session.doc?.ratio).toBe('landscape')
      expect(session.assets.map((a) => a.name)).toEqual(['beach.jpg'])
    } finally {
      await deleteCollageData(meta.id)
    }
  })

  it('names files safely and recognises old .posy files', () => {
    expect(collageFileName('Mum: 60th / party?')).toBe('Mum 60th party.snippet')
    expect(collageFileName('   ')).toBe('Snippet collage.snippet')
    expect(isCollageFileName('Old.POSY')).toBe(true)
    expect(isCollageFileName('new.snippet')).toBe(true)
    expect(isCollageFileName('photo.jpg')).toBe(false)
  })
})
