export interface CollageMeta {
  id: string
  name: string
  updatedAt: number
  /** Small JPEG data URL shown in the sidebar. */
  thumb?: string
}

export interface Library {
  list: CollageMeta[]
  current: string
}

// Named before the app was renamed; kept so saved collages are not lost.
const KEY = 'posy.collages'

export function newCollage(name = 'Untitled collage'): CollageMeta {
  return { id: `c${Date.now().toString(36)}`, name, updatedAt: Date.now() }
}

/**
 * The list of collages lives in localStorage; each collage's photos live in
 * its own IndexedDB database. `default` is the collage from before the app
 * had more than one.
 */
export function loadLibrary(): Library {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Library | null
    if (saved && Array.isArray(saved.list) && saved.list.length > 0) {
      const current = saved.list.some((c) => c.id === saved.current) ? saved.current : saved.list[0].id
      return { list: saved.list, current }
    }
  } catch {
    // Unreadable or unavailable: start with one collage.
  }
  return { list: [{ id: 'default', name: 'My first collage', updatedAt: Date.now() }], current: 'default' }
}

export function storeLibrary(library: Library) {
  try {
    const text = JSON.stringify(library)
    // Writing an unchanged list would only make other tabs echo it back.
    if (localStorage.getItem(KEY) === text) return
    localStorage.setItem(KEY, text)
  } catch {
    // Not saved; the list still works for this visit.
  }
}
