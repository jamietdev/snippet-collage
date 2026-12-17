import { useCallback, useEffect, useRef, useState } from 'react'
import { Sidebar } from './components/Sidebar'
import { Editor } from './Editor'
import { trackAction } from './lib/analytics'
import { importCollage, readCollageFile } from './lib/collageFile'
import { loadLibrary, newCollage, storeLibrary, type Library } from './lib/collages'
import { deleteCollageData } from './lib/persistence'
import { SAMPLE_COLLAGE_NAME, takeSampleRequest } from './lib/samples'
import { PAGES } from './site/seo'

/** Read once, when the editor first loads: opened from "Try with sample photos". */
const SAMPLE_REQUESTED = takeSampleRequest()

/**
 * The list of collages to start with. Asked for the sample photos, the open
 * collage takes them if it is empty; otherwise they go in a new one.
 */
function initialLibrary(): Library {
  const lib = loadLibrary()
  if (!SAMPLE_REQUESTED) return lib
  const active = lib.list.find((c) => c.id === lib.current) ?? lib.list[0]
  if (active && !active.thumb) return lib
  const collage = newCollage(SAMPLE_COLLAGE_NAME)
  return { list: [collage, ...lib.list], current: collage.id }
}

/** The shell: a drawer listing every collage, and the editor for the open one. */
export default function App() {
  const [library, setLibrary] = useState<Library>(initialLibrary)
  // The collage that gets the sample photos once it has loaded, if any.
  const [sampleFor, setSampleFor] = useState(() => (SAMPLE_REQUESTED ? (library.list.find((c) => c.id === library.current) ?? library.list[0]).id : null))
  const samplesTaken = useCallback(() => setSampleFor(null), [])
  const [sidebarOpen, setSidebarOpen] = useState(false)
  const [fileNote, setFileNote] = useState<{ text: string; error?: boolean } | null>(null)
  const saveFileRef = useRef<(() => string) | null>(null)

  useEffect(() => {
    document.title = PAGES.canvas.title
  }, [])

  useEffect(() => storeLibrary(library), [library])

  // Another tab changed the list (new, renamed or deleted collage): follow it,
  // so two tabs never overwrite each other's list or act on a stale one.
  useEffect(() => {
    const onStorage = (e: StorageEvent) => {
      if (e.key !== 'posy.collages') return
      setLibrary((mine) => {
        const theirs = loadLibrary()
        const stillThere = theirs.list.some((c) => c.id === mine.current)
        return { list: theirs.list, current: stillThere ? mine.current : theirs.current }
      })
    }
    window.addEventListener('storage', onStorage)
    return () => window.removeEventListener('storage', onStorage)
  }, [])

  const active = library.list.find((c) => c.id === library.current) ?? library.list[0]

  const open = (id: string) => {
    setLibrary((lib) => ({ ...lib, current: id }))
    setSidebarOpen(false)
  }

  const create = () => {
    trackAction('collages', 'new')
    const collage = newCollage()
    setLibrary((lib) => ({ list: [collage, ...lib.list], current: collage.id }))
    setSidebarOpen(false)
  }

  const remove = (id: string) => {
    const target = library.list.find((c) => c.id === id)
    if (!target) return
    if (!window.confirm(`Delete “${target.name}”? Its photos and cutouts are removed from this browser.`)) return
    void deleteCollageData(id)
    trackAction('collages', 'deleted')
    setLibrary((lib) => {
      const list = lib.list.filter((c) => c.id !== id)
      if (list.length === 0) list.push(newCollage())
      return { list, current: lib.current === id ? list[0].id : lib.current }
    })
  }

  const saveFile = () => {
    try {
      const name = saveFileRef.current?.()
      if (name) setFileNote({ text: `Saved ${name}. Open it here or on another device.` })
    } catch {
      setFileNote({ text: 'The collage file could not be saved.', error: true })
    }
  }

  // An opened file always becomes a new collage; nothing already here changes.
  const openFile = useCallback(async (file: File) => {
    setFileNote({ text: `Opening ${file.name}…` })
    try {
      const collage = await importCollage(await readCollageFile(file))
      setLibrary((lib) => ({ list: [collage, ...lib.list], current: collage.id }))
      trackAction('collages', 'opened_file')
      setFileNote(null)
      setSidebarOpen(false)
    } catch (e) {
      setFileNote({ text: e instanceof Error ? e.message : 'That file could not be opened.', error: true })
      // A dropped file fails with the drawer shut: open it so the reason shows.
      setSidebarOpen(true)
    }
  }, [])

  const rename = useCallback((id: string, name: string) => {
    setLibrary((lib) => ({ ...lib, list: lib.list.map((c) => (c.id === id ? { ...c, name } : c)) }))
  }, [])

  const snapshot = useCallback((id: string, thumb: string | undefined) => {
    setLibrary((lib) => {
      const collage = lib.list.find((c) => c.id === id)
      if (!collage || collage.thumb === thumb) return lib
      return { ...lib, list: lib.list.map((c) => (c.id === id ? { ...c, thumb, updatedAt: Date.now() } : c)) }
    })
  }, [])

  const toggleSidebar = useCallback(() => {
    setSidebarOpen((v) => !v)
    setFileNote(null)
  }, [])

  return (
    <div className={`shell ${sidebarOpen ? 'is-open' : ''}`}>
      <Sidebar
        collages={library.list}
        currentId={active.id}
        onOpen={open}
        onCreate={create}
        onDelete={remove}
        onSaveFile={saveFile}
        onOpenFile={openFile}
        fileNote={fileNote}
        onClose={toggleSidebar}
      />
      {sidebarOpen && <div className="scrim" onClick={toggleSidebar} />}
      <Editor key={active.id} collage={active} addSamples={active.id === sampleFor} onSamplesTaken={samplesTaken} onRename={rename} onSnapshot={snapshot} onToggleSidebar={toggleSidebar} saveFileRef={saveFileRef} onOpenFile={openFile} />
    </div>
  )
}
