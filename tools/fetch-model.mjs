// Copies the cutout model and its runtime from IMG.LY's file server into
// public/model/, so the site serves them itself and keeps working if that
// server is down. Runs before `npm run dev` and `npm run build`; files already
// downloaded are kept. Each file is checked against the SHA-256 that IMG.LY
// publishes for it (its name), so a changed or broken download fails the build.
import { createHash } from 'node:crypto'
import { existsSync } from 'node:fs'
import { mkdir, readFile, writeFile } from 'node:fs/promises'

// The data version always matches the library version.
const { version } = JSON.parse(await readFile(new URL('../node_modules/@imgly/background-removal/package.json', import.meta.url)))
const SOURCE = `https://staticimgly.com/@imgly/background-removal-data/${version}/dist/`
// Keep in step with MODEL and the runtime files in src/lib/segmentation/imglyRemover.ts.
const KEYS = ['/models/isnet_fp16', '/onnxruntime-web/ort-wasm-simd-threaded.wasm', '/onnxruntime-web/ort-wasm-simd-threaded.mjs']

const out = new URL('../public/model/', import.meta.url)
const chunks = new URL('chunks/', out)
await mkdir(chunks, { recursive: true })

const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')

async function download(url) {
  for (let attempt = 1; ; attempt++) {
    try {
      const response = await fetch(url)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return Buffer.from(await response.arrayBuffer())
    } catch (error) {
      if (attempt === 3) throw new Error(`Could not download ${url}: ${error.message}`)
    }
  }
}

const all = JSON.parse(await download(`${SOURCE}resources.json`))
const map = {}
let fetched = 0
let bytes = 0

for (const key of KEYS) {
  const entry = all[key]
  if (!entry) throw new Error(`${key} is missing from IMG.LY's resources.json (version ${version})`)
  for (const chunk of entry.chunks) {
    if (!/^[0-9a-f]{64}$/.test(chunk.name) || chunk.name !== chunk.hash) throw new Error(`Unexpected chunk name in ${key}`)
    const file = new URL(chunk.name, chunks)
    const size = chunk.offsets[1] - chunk.offsets[0]
    bytes += size
    if (existsSync(file)) {
      const kept = await readFile(file)
      if (kept.length === size && sha256(kept) === chunk.hash) continue
    }
    const data = await download(SOURCE + chunk.name)
    if (data.length !== size || sha256(data) !== chunk.hash) throw new Error(`Checksum mismatch for ${key}`)
    await writeFile(file, data)
    fetched++
  }
  // Chunks live in chunks/, so they can be cached forever; this map cannot.
  map[key] = { ...entry, chunks: entry.chunks.map((c) => ({ ...c, name: `chunks/${c.name}` })) }
}

await writeFile(new URL('resources.json', out), JSON.stringify(map))
console.log(`[model] ${version}: ${(bytes / 1e6).toFixed(0)} MB in public/model/ (${fetched} files downloaded)`)
