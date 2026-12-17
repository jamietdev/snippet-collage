import { describe, expect, it } from 'vitest'
import { canvasSize, RATIOS, type RatioId } from '../config'
import { initialState, type Doc } from '../state/store'
import { makeAsset, makeCutout } from '../test/fixtures'
import { canvasToBlob, renderCollage } from './exportImage'
import { DEFAULT_TEXT } from './text'

function pixel(canvas: HTMLCanvasElement, x: number, y: number) {
  return [...canvas.getContext('2d')!.getImageData(Math.round(x), Math.round(y), 1, 1).data]
}

const blue: Doc['background'] = { kind: 'solid', color: '#0000ff' }

describe('exporting a collage', () => {
  it.each(Object.keys(RATIOS) as RatioId[])('makes a %s image at the chosen size', async (ratio) => {
    const doc: Doc = { ...initialState.doc, ratio }
    const { w, h } = canvasSize(doc)
    const canvas = await renderCollage(doc, [], { pixelRatio: 0.5, source: 'preview' })
    expect([canvas.width, canvas.height]).toEqual([Math.round(w * 0.5), Math.round(h * 0.5)])
  })

  it('makes a custom print size at the right shape', async () => {
    const doc: Doc = { ...initialState.doc, ratio: 'custom', custom: { w: 7, h: 5, unit: 'in' } }
    const canvas = await renderCollage(doc, [], { pixelRatio: 1, source: 'preview' })
    expect(canvas.width / canvas.height).toBeCloseTo(7 / 5, 2)
  })

  it.each(['full', 'preview'] as const)('draws the background and each cutout where it was placed (%s)', async (source) => {
    const cutout = await makeCutout(200, 200, [220, 30, 30])
    const asset = await makeAsset('p1', cutout)
    const doc: Doc = {
      ...initialState.doc,
      background: blue,
      outline: 0,
      layers: [{ id: 'p1', x: 540, y: 540, scale: 1, rotation: 0 }],
    }
    const canvas = await renderCollage(doc, [asset], { pixelRatio: 1, source })
    expect(pixel(canvas, 5, 5)).toEqual([0, 0, 255, 255])
    const [r, g, b] = pixel(canvas, 540, 540)
    expect(r).toBeGreaterThan(200)
    expect(g).toBeLessThan(60)
    expect(b).toBeLessThan(60)
  })

  it('draws the sticker outline in its colour around the cutout', async () => {
    const cutout = await makeCutout(200, 200)
    const doc: Doc = {
      ...initialState.doc,
      background: blue,
      outline: 30,
      outlineColor: '#ffffff',
      layers: [{ id: 'p1', x: 540, y: 540, scale: 1, rotation: 0 }],
    }
    const canvas = await renderCollage(doc, [await makeAsset('p1', cutout)], { pixelRatio: 1, source: 'preview' })
    // Just outside the red rectangle's left edge.
    const [r, g, b] = pixel(canvas, 540 - cutout.width / 2 - 10, 540)
    expect(Math.min(r, g, b)).toBeGreaterThan(200)
  })

  it('leaves out photos that have no cutout yet', async () => {
    const doc: Doc = { ...initialState.doc, background: blue, layers: [{ id: 'p1', x: 540, y: 540, scale: 1, rotation: 0 }] }
    const canvas = await renderCollage(doc, [await makeAsset('p1')], { pixelRatio: 1, source: 'preview' })
    expect(pixel(canvas, 540, 540)).toEqual([0, 0, 255, 255])
  })

  it('draws text layers', async () => {
    const doc: Doc = {
      ...initialState.doc,
      background: blue,
      layers: [{ id: 'T1', x: 540, y: 540, scale: 3, rotation: 0, text: { ...DEFAULT_TEXT, content: '████', color: '#ffffff', box: null, shadow: false } }],
    }
    const canvas = await renderCollage(doc, [], { pixelRatio: 1, source: 'preview' })
    const row = canvas.getContext('2d')!.getImageData(0, 540, 1080, 1).data
    let changed = 0
    for (let i = 0; i < row.length; i += 4) if (row[i + 2] !== 255 || row[i] !== 0) changed++
    expect(changed).toBeGreaterThan(20)
  })

  it.each(['image/png', 'image/jpeg'] as const)('encodes the image as %s', async (type) => {
    const canvas = await renderCollage({ ...initialState.doc, background: blue }, [], { pixelRatio: 0.25, source: 'preview' })
    const blob = await canvasToBlob(canvas, type)
    expect(blob.type).toBe(type)
    const decoded = await createImageBitmap(blob)
    expect([decoded.width, decoded.height]).toEqual([canvas.width, canvas.height])
  })
})
