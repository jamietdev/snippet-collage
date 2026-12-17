import { describe, expect, it } from 'vitest'
import { HISTORY_LIMIT } from '../config'
import { makeAsset, makeCutout } from '../test/fixtures'
import { initialState, reducer, type Action, type Doc, type State } from './store'

const run = (state: State, ...actions: Action[]) => actions.reduce(reducer, state)

/** An edit, as the editor sends it. `at` is when it happened, in ms. */
const setOutline = (outline: number, at = 0, key?: string): Action => ({
  type: 'commit',
  update: (doc: Doc) => ({ ...doc, outline }),
  key,
  at,
})

const start: State = { ...initialState, hydrated: true }

describe('undo and redo', () => {
  it('undoes and redoes an edit', () => {
    const edited = run(start, setOutline(30))
    expect(edited.doc.outline).toBe(30)

    const undone = reducer(edited, { type: 'undo' })
    expect(undone.doc.outline).toBe(start.doc.outline)
    expect(undone.future).toHaveLength(1)

    const redone = reducer(undone, { type: 'redo' })
    expect(redone.doc.outline).toBe(30)
    expect(redone.future).toHaveLength(0)
  })

  it('steps back through several edits in order', () => {
    const state = run(start, setOutline(10), setOutline(20), setOutline(30))
    const back1 = reducer(state, { type: 'undo' })
    const back2 = reducer(back1, { type: 'undo' })
    expect(back1.doc.outline).toBe(20)
    expect(back2.doc.outline).toBe(10)
  })

  it('does nothing with nothing to undo or redo', () => {
    expect(reducer(start, { type: 'undo' })).toBe(start)
    expect(reducer(start, { type: 'redo' })).toBe(start)
  })

  it('drops the redo list after a new edit', () => {
    const state = run(start, setOutline(10), setOutline(20), { type: 'undo' }, setOutline(25))
    expect(state.future).toHaveLength(0)
    expect(reducer(state, { type: 'redo' })).toBe(state)
  })

  it('ignores an edit that changes nothing', () => {
    const noop: Action = { type: 'commit', update: (doc) => doc, at: 0 }
    expect(reducer(start, noop)).toBe(start)
  })

  it('makes a quick run of the same edit (a slider drag) one undo step', () => {
    const state = run(start, setOutline(10, 0, 'outline'), setOutline(12, 300, 'outline'), setOutline(14, 600, 'outline'))
    expect(state.past).toHaveLength(1)
    expect(reducer(state, { type: 'undo' }).doc.outline).toBe(start.doc.outline)
  })

  it('keeps slow or different edits as separate steps', () => {
    const slow = run(start, setOutline(10, 0, 'outline'), setOutline(12, 2000, 'outline'))
    expect(slow.past).toHaveLength(2)
    const different = run(start, setOutline(10, 0, 'outline'), setOutline(12, 100, 'other'))
    expect(different.past).toHaveLength(2)
  })

  it(`keeps at most ${HISTORY_LIMIT} steps`, () => {
    let state = start
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) state = reducer(state, setOutline(i))
    expect(state.past).toHaveLength(HISTORY_LIMIT)
  })
})

describe('photos and history', () => {
  it('a photo that finishes cutting out is in every undo step, so undo never removes it', async () => {
    const asset = await makeAsset('p1')
    let state = run(start, { type: 'assets/add', assets: [asset] }, setOutline(10), setOutline(20))
    state = reducer(state, { type: 'asset/ready', id: 'p1', cutout: await makeCutout() })

    expect(state.doc.layers.map((l) => l.id)).toEqual(['p1'])
    const undone = run(state, { type: 'undo' }, { type: 'undo' })
    expect(undone.doc.outline).toBe(start.doc.outline)
    expect(undone.doc.layers.map((l) => l.id)).toEqual(['p1'])
  })

  it('a removed photo leaves every undo and redo step', async () => {
    const asset = await makeAsset('p1')
    let state = run(start, { type: 'assets/add', assets: [asset] })
    state = reducer(state, { type: 'asset/ready', id: 'p1', cutout: await makeCutout() })
    state = run(state, setOutline(10), setOutline(20), { type: 'undo' }, { type: 'select', id: 'p1' })

    state = reducer(state, { type: 'asset/remove', id: 'p1' })
    expect(state.assets).toHaveLength(0)
    expect(state.selectedId).toBeNull()
    for (const doc of [state.doc, ...state.past, ...state.future]) expect(doc.layers).toHaveLength(0)
  })

  it('clears the selection when undo removes the selected text', () => {
    const addText: Action = {
      type: 'commit',
      update: (doc) => ({ ...doc, layers: [...doc.layers, { id: 'T1', x: 10, y: 10, scale: 1, rotation: 0 }] }),
      at: 0,
    }
    const state = run(start, addText, { type: 'select', id: 'T1' }, { type: 'undo' })
    expect(state.doc.layers).toHaveLength(0)
    expect(state.selectedId).toBeNull()
  })
})
