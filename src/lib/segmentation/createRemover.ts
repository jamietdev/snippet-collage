import { createImglyRemover } from './imglyRemover'
import type { BackgroundRemover, ModelListener } from './types'

/** The single place that decides which background-removal backend is used. */
export function createRemover(onModel: ModelListener): BackgroundRemover {
  return createImglyRemover(onModel)
}
