import { preload, removeBackground, type Config } from '@imgly/background-removal'
import type { BackgroundRemover, ModelListener } from './types'

/**
 * Model and WASM files are served by the site itself from /model/, copied
 * there by tools/fetch-model.mjs. VITE_BG_ASSET_PATH points somewhere else.
 * The library needs a full address, so it is resolved against this page.
 */
const PUBLIC_PATH: string = new URL(import.meta.env.VITE_BG_ASSET_PATH ?? '/model/', globalThis.location.href).href

// Keep in step with KEYS in tools/fetch-model.mjs.
const MODEL = 'isnet_fp16'
const RESOURCES = [
  `/models/${MODEL}`,
  '/onnxruntime-web/ort-wasm-simd-threaded.wasm',
  '/onnxruntime-web/ort-wasm-simd-threaded.mjs',
]

async function expectedDownloadSize(): Promise<number> {
  try {
    const response = await fetch(new URL('resources.json', PUBLIC_PATH))
    const map = (await response.json()) as Record<string, { size: number }>
    return RESOURCES.reduce((sum, key) => sum + (map[key]?.size ?? 0), 0)
  } catch {
    return 0
  }
}

export function createImglyRemover(onModel: ModelListener): BackgroundRemover {
  let attempt = 0
  let config: Config
  let ready: Promise<void> | null = null

  function buildConfig(expected: number): Config {
    const seen = new Map<string, [number, number]>()
    return {
      publicPath: PUBLIC_PATH,
      model: MODEL,
      device: 'cpu',
      output: { format: 'image/x-rgba8' },
      // The library memoises its session by JSON.stringify(config), including
      // rejected loads. Changing this ignored field lets a retry start fresh.
      fetchArgs: { attempt },
      progress: (key, current, total) => {
        if (!key.startsWith('fetch:')) return
        seen.set(key, [current, total])
        let loaded = 0
        let known = 0
        for (const [c, t] of seen.values()) {
          loaded += c
          known += t
        }
        const all = Math.max(expected, known)
        onModel(loaded >= all ? { phase: 'init' } : { phase: 'download', loaded, total: all })
      },
    }
  }

  async function load() {
    const started = performance.now()
    onModel({ phase: 'download', loaded: 0, total: 0 })
    config = buildConfig(await expectedDownloadSize())
    await preload(config)
    onModel({ phase: 'ready', loadMs: performance.now() - started })
  }

  return {
    preload() {
      ready ??= load().catch((error: unknown) => {
        ready = null
        attempt += 1
        const message = error instanceof Error ? error.message : String(error)
        onModel({ phase: 'error', message })
        throw new Error('The cutout model could not be loaded. Check your connection and retry.')
      })
      return ready
    },
    async removeBackground(image) {
      await this.preload()
      // Raw RGBA in and out: no PNG round trip. (1.7.0 types accept ImageData
      // directly, but the implementation only handles it wrapped like this.)
      const raw = new Blob([image.data as Uint8ClampedArray<ArrayBuffer>], {
        type: `image/x-rgba8;width=${image.width};height=${image.height}`,
      })
      const blob = await removeBackground(raw, config)
      const pixels = new Uint8ClampedArray(await blob.arrayBuffer())
      return new ImageData(pixels, image.width, image.height)
    },
  }
}
