/**
 * Sample photos for "Try with sample photos", so a first visit can see a
 * collage made without finding photos first. Served from public/samples/ and
 * fetched only when asked for. Photos by Brooke Balentine on Unsplash, shrunk
 * to 1600 px with their metadata removed.
 */
const SAMPLES = ['family-1.jpg', 'family-2.jpg', 'family-3.jpg', 'family-4.jpg', 'family-5.jpg']

/** A fixed date, so the same sample twice counts as a duplicate rather than a new photo. */
const SAMPLE_DATE = Date.UTC(2026, 11, 16)

export const SAMPLE_COLLAGE_NAME = 'Sample collage'

/** The address that opens the editor and adds the sample photos at once. */
export const SAMPLE_URL = '/canvas?sample'

export async function loadSamplePhotos(): Promise<File[]> {
  return Promise.all(
    SAMPLES.map(async (name) => {
      const response = await fetch(`/samples/${name}`)
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      return new File([await response.blob()], `sample-${name}`, { type: 'image/jpeg', lastModified: SAMPLE_DATE })
    }),
  )
}

/** True once, for a page opened at SAMPLE_URL; the address is tidied so a reload does not add them again. */
export function takeSampleRequest(): boolean {
  const params = new URLSearchParams(window.location.search)
  if (!params.has('sample')) return false
  params.delete('sample')
  const query = params.toString()
  window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : '') + window.location.hash)
  return true
}
