import { createRemover } from './createRemover'
import { finishCutout, loadSource, processPhoto } from './pipeline'
import { NO_TIMINGS, type ProcessedCutout, type WorkerRequest, type WorkerResponse } from './types'

const scope = self as unknown as {
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null
}

// When several workers share the CPU, each is told how many threads to use.
// The library sizes its thread pool from hardwareConcurrency, so that is what
// gets narrowed, before the model is loaded.
const threads = Number(/threads=(\d+)/.exec(self.name)?.[1])
if (threads > 0) {
  Object.defineProperty(self.navigator, 'hardwareConcurrency', { value: threads, configurable: true })
}

// One remover, and so one loaded model, for the lifetime of the worker.
const remover = createRemover((state) => scope.postMessage({ type: 'model', state }))


function done(id: string, result: ProcessedCutout) {
  scope.postMessage({ type: 'done', id, result }, [result.preview, result.field.data.buffer])
}

scope.onmessage = async ({ data }) => {
  if (data.type === 'preload') {
    remover.preload().catch(() => {})
    return
  }
  const { id } = data
  try {
    if (data.type === 'source') {
      const bitmap = await loadSource(data.file)
      scope.postMessage({ type: 'source', id, bitmap }, [bitmap])
    } else if (data.type === 'finish') {
      const started = performance.now()
      const cutout = await finishCutout(data.pixels)
      const postMs = performance.now() - started
      done(id, { ...cutout, timings: { ...NO_TIMINGS, postMs, totalMs: postMs } })
    } else {
      done(
        id,
        await processPhoto(data.file, remover, (stage) => scope.postMessage({ type: 'stage', id, stage })),
      )
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    scope.postMessage({ type: 'error', id, message })
  }
}
