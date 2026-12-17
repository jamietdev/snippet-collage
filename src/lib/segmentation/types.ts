/**
 * The only contract the rest of the app has with a background-removal model.
 * Swap the in-browser implementation for a hosted model by writing another
 * object with this shape (see imglyRemover.ts) and constructing it in
 * createRemover.ts.
 */
export interface BackgroundRemover {
  /** Load the model. Called once; repeated calls return the same promise. */
  preload(): Promise<void>
  /** Returns the same pixels with the background's alpha set to zero. */
  removeBackground(image: ImageData): Promise<ImageData>
}

export type ModelState =
  | { phase: 'idle' }
  | { phase: 'download'; loaded: number; total: number }
  | { phase: 'init' }
  | { phase: 'ready'; loadMs: number }
  | { phase: 'error'; message: string }

export type ModelListener = (state: ModelState) => void

/** Distance (in cutout pixels) from each sample to the nearest subject pixel. */
export interface DistanceField {
  data: Float32Array
  width: number
  height: number
  /** Field samples per cutout pixel. */
  scale: number
  /** Empty margin around the cutout, in cutout pixels. */
  pad: number
}

export interface Timings {
  decodeMs: number
  inferenceMs: number
  postMs: number
  totalMs: number
}

/** For cutouts that skipped some steps (finished by hand, restored from storage). */
export const NO_TIMINGS: Timings = { decodeMs: 0, inferenceMs: 0, postMs: 0, totalMs: 0 }

export interface ProcessedCutout {
  /** Size of the trimmed cutout at full working resolution. */
  width: number
  height: number
  /** Where the trimmed cutout sits inside the working-resolution photo. */
  origin: { x: number; y: number }
  /** Lossless full-resolution cutout, decoded only for export. */
  full: Blob
  /** Downscaled cutout used while editing. */
  preview: ImageBitmap
  field: DistanceField
  timings: Timings
}

export type Stage = 'decode' | 'segment' | 'finish'

export type WorkerRequest =
  | { type: 'preload' }
  | { type: 'process'; id: string; file: Blob }
  /** Decode a photo to its working-resolution bitmap (for the touch-up editor). */
  | { type: 'source'; id: string; file: Blob }
  /** Rebuild a cutout from hand-edited RGBA pixels. Does not run the model. */
  | { type: 'finish'; id: string; pixels: ImageData }

export type WorkerResponse =
  | { type: 'model'; state: ModelState }
  | { type: 'stage'; id: string; stage: Stage }
  | { type: 'done'; id: string; result: ProcessedCutout }
  | { type: 'source'; id: string; bitmap: ImageBitmap }
  | { type: 'error'; id: string; message: string }
