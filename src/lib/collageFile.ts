import { DEFAULT_OUTLINE, MAX_OUTLINE, RATIOS, type PrintSize, type ShapeId } from '../config'
import type { Doc, Layer } from '../state/store'
import { isDataImage, isHexColour, safeBackground } from './backgrounds'
import { newCollage, type CollageMeta } from './collages'
import { deleteCollageData, saveAsset, saveDoc, type SavedAsset } from './persistence'
import { DEFAULT_TEXT, FONTS, isText, type TextStyle } from './text'

const INCOMPLETE = 'This collage file is incomplete.'
/** Larger than any real collage file; refuses to read a huge file into memory. */
const MAX_FILE_BYTES = 500e6
const MAX_PARTS = 10_000
/** Keys that would change an object's prototype instead of setting a field. */
const UNSAFE_KEYS = new Set(['__proto__', 'constructor', 'prototype'])

/**
 * A collage as one file, so it can be backed up or moved to another device
 * without an account. Saved as `.snippet`; files from before the rename end
 * in `.posy` and open the same way. Layout:
 *
 *   "POSYFILE"            8 bytes
 *   version               uint32, little-endian
 *   header length         uint32, little-endian
 *   header                UTF-8 JSON
 *   parts                 raw bytes, one after another
 *
 * The header is the collage with every Blob, File and Float32Array swapped
 * for `{ "$part": n, ... }`, pointing at part n. Photos and cutouts are kept
 * byte for byte, so nothing is re-encoded and the file opens offline.
 */

// Kept from the old name so older files still open.
const MAGIC = 'POSYFILE'
const VERSION = 1
export const FILE_EXTENSION = '.snippet'
const OLD_EXTENSIONS = ['.posy']

/** True for a saved collage file, under the current or an older extension. */
export function isCollageFileName(name: string) {
  const lower = name.toLowerCase()
  return [FILE_EXTENSION, ...OLD_EXTENSIONS].some((ext) => lower.endsWith(ext))
}

export interface CollageFile {
  name: string
  thumb?: string
  doc: Doc | null
  assets: SavedAsset[]
}

type PartRef =
  | { $part: number; kind: 'file'; size: number; type: string; name: string; lastModified: number }
  | { $part: number; kind: 'blob'; size: number; type: string }
  | { $part: number; kind: 'f32'; size: number }

function encode(value: unknown, parts: Blob[]): unknown {
  if (value instanceof Blob) {
    const ref = { $part: parts.length, size: value.size, type: value.type }
    parts.push(value)
    return value instanceof File
      ? { ...ref, kind: 'file', name: value.name, lastModified: value.lastModified }
      : { ...ref, kind: 'blob' }
  }
  if (value instanceof Float32Array) {
    const ref = { $part: parts.length, kind: 'f32', size: value.byteLength }
    // Copy, so a view into a larger buffer stores only its own bytes.
    parts.push(new Blob([value.slice()]))
    return ref
  }
  if (Array.isArray(value)) return value.map((v) => encode(v, parts))
  if (value && typeof value === 'object') {
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) if (v !== undefined) out[k] = encode(v, parts)
    return out
  }
  return value
}

function decode(value: unknown, parts: ArrayBuffer[]): unknown {
  if (Array.isArray(value)) return value.map((v) => decode(v, parts))
  if (value && typeof value === 'object') {
    if ('$part' in value) {
      const ref = value as PartRef
      const bytes = parts[ref.$part]
      if (!bytes) throw new Error(INCOMPLETE)
      if (ref.kind === 'f32') return new Float32Array(bytes)
      if (ref.kind === 'file') return new File([bytes], ref.name, { type: ref.type, lastModified: ref.lastModified })
      return new Blob([bytes], { type: ref.type })
    }
    const out: Record<string, unknown> = {}
    for (const [k, v] of Object.entries(value)) if (!UNSAFE_KEYS.has(k)) out[k] = decode(v, parts)
    return out
  }
  return value
}

/** Packs a collage into one collage file. */
export function writeCollageFile(collage: CollageFile): Blob {
  const parts: Blob[] = []
  const header = encode({ app: 'snippet-collage', savedAt: new Date().toISOString(), ...collage }, parts) as Record<string, unknown>
  const json = new TextEncoder().encode(JSON.stringify(header))
  const prefix = new Uint8Array(16)
  prefix.set(new TextEncoder().encode(MAGIC), 0)
  const view = new DataView(prefix.buffer)
  view.setUint32(8, VERSION, true)
  view.setUint32(12, json.byteLength, true)
  return new Blob([prefix, json, ...parts], { type: 'application/octet-stream' })
}

/** Reads a collage file back. Throws with a readable message if it is not one. */
export async function readCollageFile(file: Blob): Promise<CollageFile> {
  const notOurs = new Error('That file is not a Snippet file.')
  if (file.size > MAX_FILE_BYTES) throw notOurs
  const buffer = await file.arrayBuffer()
  if (buffer.byteLength < 16 || new TextDecoder().decode(buffer.slice(0, 8)) !== MAGIC) throw notOurs
  const view = new DataView(buffer)
  const version = view.getUint32(8, true)
  if (version > VERSION) throw new Error('This collage file was made by a newer version of Snippet. Reload the page and try again.')
  const length = view.getUint32(12, true)
  if (16 + length > buffer.byteLength) throw new Error(INCOMPLETE)

  let header: { $part?: never } & Record<string, unknown>
  try {
    header = JSON.parse(new TextDecoder().decode(buffer.slice(16, 16 + length)))
  } catch {
    throw notOurs
  }

  // Parts follow the header in order; their sizes come from the refs, which
  // must number the parts 0, 1, 2… with sensible sizes.
  const sizes: number[] = []
  const collect = (v: unknown) => {
    if (Array.isArray(v)) v.forEach(collect)
    else if (v && typeof v === 'object') {
      if (!('$part' in v)) return Object.values(v).forEach(collect)
      const { $part, size, kind } = v as PartRef
      const valid =
        Number.isSafeInteger($part) && $part >= 0 && $part < MAX_PARTS &&
        Number.isSafeInteger(size) && size >= 0 && (kind !== 'f32' || size % 4 === 0)
      if (!valid) throw notOurs
      sizes[$part] = size
    }
  }
  collect(header)
  for (let i = 0; i < sizes.length; i++) if (sizes[i] === undefined) throw notOurs
  const parts: ArrayBuffer[] = []
  let at = 16 + length
  for (const size of sizes) {
    if (at + size > buffer.byteLength) throw new Error(INCOMPLETE)
    parts.push(buffer.slice(at, at + size))
    at += size
  }

  const collage = decode(header, parts) as Record<string, unknown>
  if (!Array.isArray(collage.assets)) throw notOurs
  return {
    name: typeof collage.name === 'string' && collage.name.trim() ? collage.name.slice(0, 200) : 'Untitled collage',
    thumb: isDataImage(collage.thumb) ? collage.thumb : undefined,
    doc: safeDoc(collage.doc),
    assets: collage.assets.filter(
      (a): a is SavedAsset => a && typeof a.id === 'string' && typeof a.name === 'string' && a.file instanceof Blob,
    ),
  }
}

// What follows checks a collage read from a file field by field, so a damaged
// or crafted file cannot break the editor or make it load anything from the web.

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v)

function safeText(value: unknown): TextStyle | undefined {
  if (!value || typeof value !== 'object') return undefined
  const t = value as Record<string, unknown>
  const pick = <K extends keyof TextStyle>(key: K, ok: (v: unknown) => boolean) => (ok(t[key]) ? (t[key] as TextStyle[K]) : DEFAULT_TEXT[key])
  const bool = (v: unknown) => typeof v === 'boolean'
  return {
    content: typeof t.content === 'string' ? t.content.slice(0, 2000) : DEFAULT_TEXT.content,
    font: pick('font', (v) => FONTS.some((f) => f.id === v)),
    color: pick('color', isHexColour),
    bold: pick('bold', bool),
    italic: pick('italic', bool),
    underline: pick('underline', bool),
    strike: pick('strike', bool),
    caps: pick('caps', bool),
    align: pick('align', (v) => v === 'left' || v === 'center' || v === 'right'),
    spacing: pick('spacing', isNum),
    lineHeight: pick('lineHeight', isNum),
    border: pick('border', isNum),
    borderColor: pick('borderColor', isHexColour),
    box: pick('box', (v) => v === null || isHexColour(v)),
    shadow: pick('shadow', bool),
  }
}

function safeLayer(value: unknown): Layer | null {
  if (!value || typeof value !== 'object') return null
  const l = value as Record<string, unknown>
  if (typeof l.id !== 'string' || ![l.x, l.y, l.scale, l.rotation].every(isNum)) return null
  const text = safeText(l.text)
  if (isText(l.id) && !text) return null
  return {
    id: l.id,
    x: l.x as number,
    y: l.y as number,
    scale: l.scale as number,
    rotation: l.rotation as number,
    outline: isNum(l.outline) ? Math.min(MAX_OUTLINE, Math.max(0, l.outline)) : undefined,
    outlineColor: isHexColour(l.outlineColor) ? l.outlineColor : undefined,
    text,
  }
}

function safeDoc(value: unknown): Doc | null {
  if (!value || typeof value !== 'object') return null
  const d = value as Record<string, unknown>
  if (!Array.isArray(d.layers)) return null
  const ratio: ShapeId = d.ratio === 'custom' || (typeof d.ratio === 'string' && Object.hasOwn(RATIOS, d.ratio)) ? (d.ratio as ShapeId) : 'square'
  const c = d.custom as Partial<PrintSize> | undefined
  const custom = c && isNum(c.w) && isNum(c.h) && c.w > 0 && c.h > 0 && (c.unit === 'in' || c.unit === 'cm') ? { w: c.w, h: c.h, unit: c.unit } : undefined
  return {
    ratio: ratio === 'custom' && !custom ? 'square' : ratio,
    custom,
    background: safeBackground(d.background),
    outline: isNum(d.outline) ? Math.min(MAX_OUTLINE, Math.max(0, d.outline)) : DEFAULT_OUTLINE,
    outlineColor: isHexColour(d.outlineColor) ? d.outlineColor : undefined,
    layers: d.layers.map(safeLayer).filter((l): l is Layer => l !== null),
    auto: d.auto === true,
    seed: isNum(d.seed) ? d.seed : 1,
  }
}

/** A filename-safe version of the collage name. */
export function collageFileName(name: string) {
  const base = name
    .trim()
    .replace(/[\\/:*?"<>|]+/g, '')
    .replace(/\s+/g, ' ')
    .slice(0, 60)
  return `${base || 'Snippet collage'}${FILE_EXTENSION}`
}

/**
 * Stores an opened file as a brand-new collage in this browser and returns
 * its entry for the list. Never touches an existing collage.
 */
export async function importCollage(collage: CollageFile): Promise<CollageMeta> {
  const meta = { ...newCollage(collage.name), thumb: collage.thumb }
  const saved = await Promise.all([
    ...collage.assets.map((asset) => saveAsset(meta.id, asset)),
    collage.doc ? saveDoc(meta.id, collage.doc) : true,
  ])
  if (saved.includes(false)) {
    await deleteCollageData(meta.id)
    throw new Error('This browser would not store the collage (private window or storage full).')
  }
  return meta
}
