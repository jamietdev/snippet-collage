/** Major brands of HEIF containers that hold HEVC-coded stills (iPhone photos). */
const HEIC_BRANDS = new Set(['heic', 'heix', 'heim', 'heis', 'hevc', 'hevx', 'mif1', 'msf1'])

/** Reads the ISO-BMFF `ftyp` box rather than trusting the file name. */
export async function isHeic(file: Blob) {
  const head = new Uint8Array(await file.slice(0, 12).arrayBuffer())
  if (head.length < 12) return false
  const text = String.fromCharCode(...head)
  return text.slice(4, 8) === 'ftyp' && HEIC_BRANDS.has(text.slice(8, 12))
}

type LibHeif = Awaited<ReturnType<(typeof import('libheif-js/libheif-wasm/libheif-bundle.mjs'))['default']>>
let library: Promise<LibHeif> | null = null

/**
 * Decodes a HEIC photo to pixels with libheif (WebAssembly), for browsers that
 * cannot open the format themselves. The ~2 MB decoder is only downloaded the
 * first time a HEIC file needs it. Rotation stored in the file is applied.
 */
export async function decodeHeic(file: Blob): Promise<ImageData> {
  library ??= import('libheif-js/libheif-wasm/libheif-bundle.mjs').then((m) => m.default())
  const lib = await library
  const images = new lib.HeifDecoder().decode(new Uint8Array(await file.arrayBuffer()))
  const image = images[0]
  if (!image) throw new Error('This HEIC file has no image in it.')
  const width = image.get_width()
  const height = image.get_height()
  const pixels = new ImageData(width, height)
  try {
    await new Promise<void>((resolve, reject) =>
      image.display(pixels, (result) =>
        result ? resolve() : reject(new Error('This HEIC photo could not be decoded.')),
      ),
    )
  } finally {
    for (const each of images) each.free?.()
  }
  return pixels
}
