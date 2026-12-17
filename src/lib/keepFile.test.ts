import { expect, it } from 'vitest'
import { makePhoto } from '../test/fixtures'
import { inMemory } from './keepFile'

it('copies a picked file into memory with the same bytes, name, type and date', async () => {
  const picked = await makePhoto('beach.jpg')
  const copy = await inMemory(picked)
  expect(copy).not.toBe(picked)
  expect([copy.name, copy.type, copy.lastModified, copy.size]).toEqual([picked.name, picked.type, picked.lastModified, picked.size])
  expect(new Uint8Array(await copy.arrayBuffer())).toEqual(new Uint8Array(await picked.arrayBuffer()))
})
