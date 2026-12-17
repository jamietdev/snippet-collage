/** Privacy-safe descriptions of a collage for analytics: preset ids, buckets and counts, never content. */

import { canvasSize, MAX_OUTLINE, printInches, RATIOS } from '../config'
import type { Doc } from '../state/store'
import type { Props } from './analytics'
import { BACKGROUND_PRESETS, sameBackground, type Background } from './backgrounds'
import { isLeaf } from './leaves'
import { FONTS } from './text'

/** A preset's id, or the kind of background when it is the person's own. */
export function backgroundName(background: Background) {
  return BACKGROUND_PRESETS.find((p) => sameBackground(p.background, background))?.id ?? `own-${background.kind}`
}

export function outlineBucket(outline: number) {
  if (outline <= 0) return 'none'
  if (outline < MAX_OUTLINE / 3) return 'thin'
  if (outline < (MAX_OUTLINE * 2) / 3) return 'medium'
  return 'thick'
}

/** Collages someone used Touch up on during this visit. */
const touchedUp = new Set<string>()
export const markTouchedUp = (collageId: string) => touchedUp.add(collageId)

/** What a finished collage is made of, sent with `exported`. No content, only settings and counts. */
export function collageSettings(doc: Doc, collageId: string): Props {
  const designs = doc.layers.filter((l) => isLeaf(l.id)).length
  const texts = doc.layers.filter((l) => l.text).length
  const fonts = new Set(doc.layers.flatMap((l) => (l.text ? [l.text.font] : [])))
  const print = doc.ratio === 'custom' ? printInches(doc) : null
  const { w, h } = canvasSize(doc)
  return {
    // Checked against the app's own lists: an opened file could hold anything.
    shape: doc.ratio === 'custom' || Object.hasOwn(RATIOS, doc.ratio) ? doc.ratio : 'other',
    print_size: print ? `${+print.w.toFixed(2)}x${+print.h.toFixed(2)}in` : undefined,
    orientation: w === h ? 'square' : w > h ? 'landscape' : 'portrait',
    background: backgroundName(doc.background),
    background_kind: doc.background.kind,
    outline: outlineBucket(doc.outline),
    photos: doc.layers.length - designs - texts,
    designs,
    texts,
    fonts: [...fonts].filter((f) => FONTS.some((known) => known.id === f)).sort().join(',') || undefined,
    arranged_by_hand: !doc.auto,
    touched_up: touchedUp.has(collageId),
  }
}
