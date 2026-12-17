import {
  NO_TIMINGS,
  type BackgroundRemover,
  type ModelListener,
  type ProcessedCutout,
  type Stage,
  type WorkerRequest,
  type WorkerResponse,
} from './types'

interface Pending {
  resolve(result: never): void
  reject(error: Error): void
  onStage?(stage: Stage): void
  slot: Slot
}

/** One worker and the model it has loaded. */
interface Slot {
  worker: Worker
  /** Its model has finished loading. */
  ready: boolean
  /** Request id of the photo it is cutting out, if any. */
  busy: string | null
}

interface Waiting {
  id: string
  file: Blob
  onStage(stage: Stage): void
  resolve(result: ProcessedCutout): void
  reject(error: Error): void
}

export interface SegmentationClient {
  preload(): void
  /** Full pipeline: decode, run the model, build the cutout. */
  process(id: string, file: Blob, onStage: (stage: Stage) => void): Promise<ProcessedCutout>
  /** The working-resolution photo, for hand-editing its mask. */
  loadSource(file: Blob): Promise<ImageBitmap>
  /** Rebuilds a cutout from edited RGBA pixels without running the model. */
  finish(pixels: ImageData): Promise<ProcessedCutout>
  dispose(): void
}


/**
 * Main-thread handle on a small pool of segmentation workers. Each worker
 * loads its own copy of the model and cuts out one photo at a time; the CPU's
 * threads are divided between them.
 *
 * The pool starts with one worker. The others are only started once the first
 * has its model, so a first visit downloads the model once and the rest load
 * it from the browser cache. Falls back to running the pipeline on the main
 * thread when module workers are unavailable.
 */
export function createSegmentationClient(onModel: ModelListener, workerCount = 1): SegmentationClient {
  const pending = new Map<string, Pending>()
  const waiting: Waiting[] = []
  const slots: Slot[] = []
  let workersUnavailable = typeof Worker === 'undefined'
  let inlineRemover: Promise<BackgroundRemover> | null = null
  let nextRequest = 1
  const threads = Math.max(1, Math.floor((navigator.hardwareConcurrency || 4) / workerCount))

  function spawn(): Slot | null {
    if (workersUnavailable) return null
    let worker: Worker
    try {
      // The worker reads its thread budget from its name.
      const name = `snippet-cutout;threads=${threads}`
      worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module', name })
    } catch {
      workersUnavailable = true
      return null
    }
    const slot: Slot = { worker, ready: false, busy: null }
    worker.onmessage = ({ data }: MessageEvent<WorkerResponse>) => {
      if (data.type === 'model') {
        // The first worker speaks for the pool; the rest load quietly from cache.
        if (slot === slots[0]) onModel(data.state)
        if (data.state.phase === 'ready' && !slot.ready) {
          slot.ready = true
          grow()
          assign()
        }
        return
      }
      const job = pending.get(data.id)
      if (!job) {
        // The request was abandoned: free what came back.
        if (data.type === 'done') data.result.preview.close()
        if (data.type === 'source') data.bitmap.close()
        return
      }
      if (data.type === 'stage') return job.onStage?.(data.stage)
      pending.delete(data.id)
      if (slot.busy === data.id) slot.busy = null
      if (data.type === 'done') job.resolve(data.result as never)
      else if (data.type === 'source') job.resolve(data.bitmap as never)
      else job.reject(new Error(data.message))
      assign()
    }
    worker.onerror = () => {
      // Out of memory or a crashed runtime: drop this worker; another is
      // started when there is work for it.
      worker.terminate()
      slots.splice(slots.indexOf(slot), 1)
      for (const [id, job] of pending) {
        if (job.slot !== slot) continue
        pending.delete(id)
        job.reject(new Error('Processing stopped unexpectedly. Retry this photo.'))
      }
      assign()
    }
    slots.push(slot)
    return slot
  }

  function grow() {
    while (slots.length < workerCount) {
      const slot = spawn()
      if (!slot) return
      slot.worker.postMessage({ type: 'preload' } satisfies WorkerRequest)
    }
  }

  /** Hands waiting photos to free workers, one photo per worker. */
  function assign() {
    while (waiting.length > 0) {
      const slot = slots.find((s) => !s.busy && (s.ready || s === slots[0])) ?? (slots.length === 0 ? spawn() : null)
      if (!slot) return
      const job = waiting.shift()!
      slot.busy = job.id
      pending.set(job.id, { resolve: job.resolve, reject: job.reject, onStage: job.onStage, slot })
      slot.worker.postMessage({ type: 'process', id: job.id, file: job.file } satisfies WorkerRequest)
    }
  }

  /** Light requests go straight to the first worker, alongside whatever it is doing. */
  function ask<T>(message: WorkerRequest & { id: string }, transfer: Transferable[]): Promise<T> | null {
    const slot = slots[0] ?? spawn()
    if (!slot) return null
    return new Promise<T>((resolve, reject) => {
      pending.set(message.id, { resolve, reject, slot })
      slot.worker.postMessage(message, transfer)
    })
  }

  function getInlineRemover() {
    inlineRemover ??= import('./createRemover').then((m) => m.createRemover(onModel))
    return inlineRemover
  }

  return {
    preload() {
      const slot = slots[0] ?? spawn()
      if (slot) slot.worker.postMessage({ type: 'preload' } satisfies WorkerRequest)
      else void getInlineRemover().then((r) => r.preload().catch(() => {}))
    },
    process(id, file, onStage) {
      if (workersUnavailable) {
        return Promise.all([getInlineRemover(), import('./pipeline')]).then(([remover, m]) =>
          m.processPhoto(file, remover, onStage),
        )
      }
      return new Promise((resolve, reject) => {
        waiting.push({ id, file, onStage, resolve, reject })
        assign()
      })
    },
    loadSource(file) {
      return (
        ask<ImageBitmap>({ type: 'source', id: `source-${nextRequest++}`, file }, []) ??
        import('./pipeline').then((m) => m.loadSource(file))
      )
    },
    finish(pixels) {
      return (
        ask<ProcessedCutout>({ type: 'finish', id: `finish-${nextRequest++}`, pixels }, [pixels.data.buffer]) ??
        import('./pipeline').then(async (m) => ({ ...(await m.finishCutout(pixels)), timings: NO_TIMINGS }))
      )
    },
    dispose() {
      for (const slot of slots) slot.worker.terminate()
      slots.length = 0
      const error = new Error('Processing was cancelled.')
      for (const job of pending.values()) job.reject(error)
      for (const job of waiting) job.reject(error)
      pending.clear()
      waiting.length = 0
    },
  }
}
