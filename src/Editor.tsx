import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { CanvasStage } from './components/CanvasStage'
import { Controls, OutlineRow } from './components/Controls'
import { ExportDialog } from './components/ExportDialog'
import { LayerList } from './components/LayerList'
import { SaveNote } from './components/SaveNote'
import { MaskEditor } from './components/MaskEditor'
import {
  BackwardIcon,
  BorderIcon,
  BrushIcon,
  CloseIcon,
  ForwardIcon,
  MinusIcon,
  PlusIcon,
  ToBackIcon,
  ToFrontIcon,
  RedoIcon,
  SidebarIcon,
  ShuffleIcon,
  TextIcon,
  TrashIcon,
  UndoIcon,
} from './components/icons'
import { Tray } from './components/Tray'
import { canvasSize, idealCount, MAX_ZOOM, type FrameStyle } from './config'
import { collageFileName, isCollageFileName, writeCollageFile } from './lib/collageFile'
import type { CollageMeta } from './lib/collages'
import { downloadBlob, renderCollage } from './lib/exportImage'
import { isLeaf } from './lib/leaves'
import { isText } from './lib/text'
import { observeCollage } from './lib/taste'
import { toSaved, useCollage } from './state/useCollage'
import { track, trackAction } from './lib/analytics'
import { loadSamplePhotos, SAMPLE_COLLAGE_NAME } from './lib/samples'

/** Each press of Smaller or Bigger changes a cutout's size by this much. */
const SIZE_STEP = 1.15

const IMAGE_NAME = /\.(jpe?g|png|webp|avif|heic|heif|gif|bmp)$/i
const HEIC_NAME = /\.hei[cf]$/i

function readFrame(): FrameStyle {
  try {
    const saved = localStorage.getItem('posy.frame')
    if (saved === 'none' || saved === 'thin' || saved === 'paper') return saved
  } catch {
    // Storage unavailable: use the default.
  }
  return 'thin'
}

const ZOOM_STEP = 1.4

/** On a phone, one of these panels shows at a time under the collage. */
const PHONE_TABS = [
  { id: 'photos', label: 'Photos' },
  { id: 'shape', label: 'Shape' },
  { id: 'background', label: 'Background' },
  { id: 'leaves', label: 'Designs' },
  { id: 'text', label: 'Text' },
  { id: 'outline', label: 'Outline' },
  { id: 'layers', label: 'Layers' },
] as const
type PhoneTab = (typeof PHONE_TABS)[number]['id']

function plural(n: number, word: string) {
  return `${n} ${word}${n === 1 ? '' : 's'}`
}

interface Props {
  collage: CollageMeta
  onRename(id: string, name: string): void
  /** Reports a fresh sidebar thumbnail (or none, for an empty collage). */
  onSnapshot(id: string, thumb: string | undefined): void
  onToggleSidebar(): void
  /** Filled in with a function that downloads this collage as a collage file and returns its name. */
  saveFileRef: RefObject<(() => string) | null>
  /** Opens a dropped collage file as a new collage. */
  onOpenFile(file: File): void
  /** Add the sample photos as soon as this collage has loaded (opened from "Try with sample photos"). */
  addSamples?: boolean
  /** Called once the sample request has been handled, so it is not repeated. */
  onSamplesTaken?(): void
}

/** The editor for one collage. Mounted fresh (by key) for each collage opened. */
export function Editor({ collage, onRename, onSnapshot, onToggleSidebar, saveFileRef, onOpenFile, addSamples, onSamplesTaken }: Props) {
  const { state, actions } = useCollage(collage.id)
  const { doc, assets, selectedId } = state
  const photos = useMemo(() => assets.filter((a) => !isLeaf(a.id)), [assets])
  const selectedText = doc.layers.find((l) => l.id === selectedId)?.text
  const [exporting, setExporting] = useState(false)
  const [editingId, setEditingId] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  const [toast, setToast] = useState<string | null>(null)
  const [frame, setFrame] = useState<FrameStyle>(readFrame)
  const [zoom, setZoomRaw] = useState(1)
  const setZoom = useCallback((next: number) => setZoomRaw(Math.min(MAX_ZOOM, Math.max(1, Math.round(next * 100) / 100))), [])
  const inputRef = useRef<HTMLInputElement>(null)
  const [tab, setTab] = useState<PhoneTab>('photos')
  // Which sticker the phone's border slider is open for; picking another closes it.
  const [borderFor, setBorderFor] = useState<string | null>(null)
  const [loadingSamples, setLoadingSamples] = useState(false)

  const placed = useMemo(() => new Set(doc.layers.map((l) => l.id)), [doc.layers])
  const working = assets.filter((a) => a.status === 'queued' || a.status === 'processing').length
  const selectedIndex = doc.layers.findIndex((l) => l.id === selectedId)
  const hasLayers = doc.layers.length > 0
  const isEmpty = state.hydrated && photos.length === 0 && !hasLayers
  // Photos on the canvas plus those still on their way.
  const missing = idealCount(canvasSize(doc)) - (doc.layers.filter((l) => !isLeaf(l.id) && !isText(l.id)).length + working)

  // Keep the sidebar's thumbnail current, a moment after things settle.
  useEffect(() => {
    if (!state.hydrated) return
    const timer = setTimeout(() => {
      if (doc.layers.length === 0) return onSnapshot(collage.id, undefined)
      renderCollage(doc, assets, { pixelRatio: 132 / 1080, source: 'preview' })
        .then((canvas) => onSnapshot(collage.id, canvas.toDataURL('image/jpeg', 0.72)))
        .catch(() => {})
    }, 1200)
    return () => clearTimeout(timer)
  }, [doc, assets, state.hydrated, collage.id, onSnapshot])

  // Learn from how this collage is arranged, once it has been still a moment.
  useEffect(() => {
    if (!state.hydrated) return
    const timer = setTimeout(() => {
      const { w, h } = canvasSize(doc)
      const items = assets
        .filter((a) => a.cutout && !isLeaf(a.id))
        .map((a) => ({ id: a.id, w: a.cutout!.width, h: a.cutout!.height }))
      observeCollage(collage.id, items, doc.auto ? null : doc.layers.filter((l) => !isLeaf(l.id) && !isText(l.id)), w, h, doc.seed)
    }, 1500)
    return () => clearTimeout(timer)
  }, [doc, assets, state.hydrated, collage.id])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3200)
    return () => clearTimeout(timer)
  }, [toast])

  const addFiles = useCallback(
    (list: File[], via: 'picker' | 'drop' | 'sample') => {
      // A saved collage opens as its own collage rather than being skipped.
      const collageFiles = list.filter((f) => isCollageFileName(f.name))
      const images = list.filter((f) => f.type.startsWith('image/') || IMAGE_NAME.test(f.name))
      const skipped = list.length - images.length - collageFiles.length
      collageFiles.forEach(onOpenFile)
      const { added, duplicates } = actions.addFiles(images)
      if (added) track('photos_added', { count: added, via, heic: images.filter((f) => HEIC_NAME.test(f.name)).length })
      const notes = []
      if (duplicates) notes.push(`${plural(duplicates, 'photo')} already here`)
      if (skipped) notes.push(`${plural(skipped, 'file')} skipped (not a photo)`)
      if (notes.length) setToast(notes.join(' · '))
    },
    [actions, onOpenFile],
  )

  const trySamples = useCallback(async () => {
    setLoadingSamples(true)
    try {
      const files = await loadSamplePhotos()
      if (collage.name === 'Untitled collage') onRename(collage.id, SAMPLE_COLLAGE_NAME)
      addFiles(files, 'sample')
    } catch {
      setToast('The sample photos could not be loaded. Check your connection and try again.')
    } finally {
      setLoadingSamples(false)
    }
  }, [addFiles, collage.id, collage.name, onRename])

  // Opened from "Try with sample photos": add them once this collage has loaded.
  useEffect(() => {
    if (!addSamples || !state.hydrated) return
    onSamplesTaken?.()
    if (photos.length === 0) void trySamples()
  }, [addSamples, state.hydrated, photos.length, onSamplesTaken, trySamples])

  // Photos can be dropped anywhere on the page.
  useEffect(() => {
    let depth = 0
    const hasFiles = (e: DragEvent) => e.dataTransfer?.types.includes('Files')
    const enter = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth++
      setDropping(true)
    }
    const over = (e: DragEvent) => {
      if (hasFiles(e)) e.preventDefault()
    }
    const leave = (e: DragEvent) => {
      if (!hasFiles(e)) return
      depth = Math.max(0, depth - 1)
      if (depth === 0) setDropping(false)
    }
    const drop = (e: DragEvent) => {
      if (!hasFiles(e)) return
      e.preventDefault()
      depth = 0
      setDropping(false)
      addFiles([...(e.dataTransfer?.files ?? [])], 'drop')
    }
    window.addEventListener('dragenter', enter)
    window.addEventListener('dragover', over)
    window.addEventListener('dragleave', leave)
    window.addEventListener('drop', drop)
    return () => {
      window.removeEventListener('dragenter', enter)
      window.removeEventListener('dragover', over)
      window.removeEventListener('dragleave', leave)
      window.removeEventListener('drop', drop)
    }
  }, [addFiles])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      // Typing fields keep their own shortcuts; sliders and colour pickers do not.
      const typing = target.isContentEditable || target.matches('textarea, select, input:not([type=range]):not([type=color]):not([type=file])')
      const mod = e.metaKey || e.ctrlKey
      // Save works from anywhere, so the browser's "Save page" never opens.
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        actions.saveNow()
        return
      }
      if (exporting || editingId || typing) return
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) actions.redo()
        else actions.undo()
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        actions.redo()
      } else if (selectedId && (e.key === 'Delete' || e.key === 'Backspace')) {
        e.preventDefault()
        actions.deleteLayer(selectedId)
      } else if (selectedId && !isText(selectedId) && e.key === '-') {
        actions.resizeLayer(selectedId, 1 / SIZE_STEP)
      } else if (selectedId && !isText(selectedId) && (e.key === '=' || e.key === '+')) {
        actions.resizeLayer(selectedId, SIZE_STEP)
      } else if (selectedId && e.key === ']') {
        actions.step(selectedId, 'up')
      } else if (selectedId && e.key === '[') {
        actions.step(selectedId, 'down')
      } else if (e.key === 'Escape') {
        actions.select(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [actions, selectedId, exporting, editingId])

  // Clicking empty page space (anything that is not the canvas, a panel or a
  // control) lets go of the selected cutout.
  useEffect(() => {
    if (!selectedId) return
    const onDown = (e: PointerEvent) => {
      const target = e.target as Element
      if (target.closest('.stage-holder, .selection-float, .border-pop, .panel, .toolbar, .suggest, .sidebar, dialog, button, input')) return
      actions.select(null)
    }
    window.addEventListener('pointerdown', onDown)
    return () => window.removeEventListener('pointerdown', onDown)
  }, [actions, selectedId])

  const choose = () => inputRef.current?.click()

  // Saved from what is on screen, so the last few moments of edits are in it
  // even if the browser has not stored them yet.
  const saveFile = useCallback(() => {
    actions.saveNow()
    const name = collageFileName(collage.name)
    const blob = writeCollageFile({
      name: collage.name,
      thumb: collage.thumb,
      doc,
      assets: assets.map((a) => ({ id: a.id, name: a.name, file: a.file, cutout: a.cutout ? toSaved(a.cutout) : null })),
    })
    downloadBlob(blob, name)
    trackAction('collages', 'saved_file')
    return name
  }, [actions, collage.name, collage.thumb, doc, assets])

  useEffect(() => {
    saveFileRef.current = saveFile
    return () => {
      if (saveFileRef.current === saveFile) saveFileRef.current = null
    }
  }, [saveFile, saveFileRef])

  /** Double-click: text goes to its words, a cutout to the touch-up editor. */
  const edit = useCallback(
    (id: string) => {
      if (!isText(id)) return setEditingId(id)
      setTab('text')
      requestAnimationFrame(() => {
        const box = document.getElementById('text-content') as HTMLTextAreaElement | null
        box?.focus()
        box?.select()
      })
    },
    [],
  )

  // The phone's border slider for the selected sticker; "All stickers" stays in the Outline tab.
  const borderLayer = !selectedText && borderFor === selectedId ? doc.layers[selectedIndex] : undefined

  const editing = assets.find((a) => a.id === editingId && a.cutout)
  const loadEditingSource = useCallback(
    () => (editingId ? actions.loadSource(editingId) : Promise.reject(new Error('Nothing to edit.'))),
    [actions, editingId],
  )

  const selectionBar =
    selectedIndex >= 0 && selectedId ? (
<div className="selection-bar" role="toolbar" aria-label="Selected cutout">
              {selectedText ? (
                <button className="pill-btn" onClick={() => edit(selectedId)} title="Change the words and style">
                  <TextIcon />
                  <span>Edit text</span>
                </button>
              ) : (
                <button className="pill-btn" onClick={() => setEditingId(selectedId)} title="Paint to bring back or remove parts">
                  <BrushIcon />
                  <span>Touch up</span>
                </button>
              )}
              {!selectedText && (
                <>
                  <i className="divider" />
                  <button
                    className="pill-btn"
                    onClick={() => actions.resizeLayer(selectedId, 1 / SIZE_STEP)}
                    title="Make smaller ( - )"
                    aria-label="Make smaller"
                  >
                    <MinusIcon />
                  </button>
                  <button
                    className="pill-btn"
                    onClick={() => actions.resizeLayer(selectedId, SIZE_STEP)}
                    title="Make bigger ( + )"
                    aria-label="Make bigger"
                  >
                    <PlusIcon />
                  </button>
                </>
              )}
              <i className="divider" />
              <button
                className="pill-btn"
                onClick={() => actions.step(selectedId, 'up')}
                disabled={selectedIndex === doc.layers.length - 1}
                title="Move in front of the next cutout ( ] )"
              >
                <ForwardIcon />
                <span>Forward</span>
              </button>
              <button
                className="pill-btn"
                onClick={() => actions.step(selectedId, 'down')}
                disabled={selectedIndex === 0}
                title="Move behind the next cutout ( [ )"
              >
                <BackwardIcon />
                <span>Backward</span>
              </button>
              <button
                className="pill-btn"
                onClick={() => actions.reorder(selectedId, 'front')}
                disabled={selectedIndex === doc.layers.length - 1}
                title="Put this in front of everything"
              >
                <ToFrontIcon />
                <span>To front</span>
              </button>
              <button
                className="pill-btn"
                onClick={() => actions.reorder(selectedId, 'back')}
                disabled={selectedIndex === 0}
                title="Put this behind everything"
              >
                <ToBackIcon />
                <span>To back</span>
              </button>
              <i className="divider" />
              <button className="pill-btn" onClick={() => actions.deleteLayer(selectedId)} title="Remove from collage (Delete)" aria-label="Remove from collage">
                <TrashIcon />
              </button>
            </div>
    ) : null

  /** Turns an uploaded picture into the collage's background. */
  const setBackgroundImage = async (file: File) => {
    try {
      const picture = await actions.decodeFile(file)
      const full = document.createElement('canvas')
      full.width = picture.width
      full.height = picture.height
      full.getContext('2d')!.drawImage(picture, 0, 0)
      const small = document.createElement('canvas')
      const fit = 96 / Math.min(picture.width, picture.height)
      small.width = Math.round(picture.width * fit)
      small.height = Math.round(picture.height * fit)
      small.getContext('2d')!.drawImage(picture, 0, 0, small.width, small.height)
      picture.close()
      const blob = await new Promise<Blob | null>((resolve) => full.toBlob(resolve, 'image/jpeg', 0.9))
      if (!blob) throw new Error('encode')
      actions.setBackground({
        kind: 'image',
        id: `bg${Date.now().toString(36)}`,
        blob,
        thumb: small.toDataURL('image/jpeg', 0.7),
      })
    } catch {
      setToast('That picture could not be used as a background')
    }
  }

  const addDesign = (file: File) => {
    actions.addDesign(file).catch(() => setToast('That picture could not be used as a design'))
  }

  const chooseFrame = (next: FrameStyle) => {
    setFrame(next)
    try {
      localStorage.setItem('posy.frame', next)
    } catch {
      // Not saved; still applies for this visit.
    }
  }

  let overlay = null
  if (!state.hydrated) {
    overlay = (
      <div className="stage-note" role="status">
        <i className="spinner lg" />
        <strong>Opening collage</strong>
      </div>
    )
  } else if (isEmpty && loadingSamples) {
    overlay = (
      <div className="stage-note" role="status">
        <i className="spinner lg" />
        <strong>Getting the sample photos</strong>
      </div>
    )
  } else if (isEmpty) {
    // The whole box opens the photo picker for a mouse; keyboards and screen
    // readers use the two buttons inside it.
    overlay = (
      <div className="dropzone" onClick={choose}>
        <strong className="for-mouse">Drop photos here</strong>
        <strong className="for-touch">Add your photos</strong>
        <span>Snippet cuts out everyone and arranges them for you</span>
        <button
          className="btn btn-primary"
          onClick={(e) => {
            e.stopPropagation()
            choose()
          }}
        >
          Choose photos
        </button>
        <button
          className="link-btn dropzone-sample"
          onClick={(e) => {
            e.stopPropagation()
            void trySamples()
          }}
        >
          or try with sample photos
        </button>
      </div>
    )
  } else if (!hasLayers && working > 0) {
    overlay = (
      <div className="stage-note" role="status">
        <i className="spinner lg" />
        <strong>Cutting out photos</strong>
        <span>They appear here as each one finishes</span>
      </div>
    )
  } else if (!hasLayers) {
    const failed = photos.length > 0 && photos.every((a) => a.status === 'error')
    overlay = (
      <div className="stage-note">
        <strong>{failed ? 'Those photos could not be used' : 'Nothing on the canvas'}</strong>
        <span>
          {failed ? 'Tap a photo in the tray to retry, or add different ones' : 'Tap a photo in the tray to put it back'}
        </span>
        <button className="btn" onClick={choose}>
          Add photos
        </button>
      </div>
    )
  }

  // The name sits centred above the collage; on phones, where height is
  // scarce, it stays in the header instead. CSS shows one of the two.
  const titleField = (where: 'in-header' | 'in-stage') => (
    <span className={`title-wrap ${where}`} data-value={collage.name}>
      <input
        className="title-input"
        value={collage.name}
        onChange={(e) => onRename(collage.id, e.target.value)}
        onBlur={(e) => !e.target.value.trim() && onRename(collage.id, 'Untitled collage')}
        onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
        aria-label="Collage name"
        maxLength={60}
        spellCheck={false}
      />
    </span>
  )

  return (
    <div className="app">
      <header className="header">
        <div className="header-left">
          <a className="wordmark" href="/" title="Snippet home">
            <img className="wordmark-logo" src="/favicon.svg" alt="" width="24" height="24" />
            Snippet
          </a>
          <button className="icon-btn collages-toggle" onClick={onToggleSidebar} aria-label="Your collages" title="Your collages">
            <SidebarIcon />
          </button>
          {titleField('in-header')}
        </div>
        <div className="header-right">
          <SaveNote collageId={collage.id} />
          <button className="btn btn-primary" onClick={() => setExporting(true)} disabled={!hasLayers}>
            Export
          </button>
        </div>
      </header>

      <main
        className={`main ${selectedIndex >= 0 ? 'has-selection' : ''} ${photos.length === 0 && !hasLayers ? 'is-empty' : ''}`}
        data-tab={tab}
      >
        <nav className="tools" aria-label="Editing">
          {hasLayers && missing > 0 && (
            <button className="suggest" onClick={choose}>
              Add {plural(missing, 'more photo')} for the best layout
            </button>
          )}
          <div>
            <button className="when-idle" onClick={actions.shuffle} disabled={doc.layers.length < 2}>
              <ShuffleIcon />
              Shuffle
            </button>
            {selectedText ? (
              <button className="when-selected phone-only" onClick={() => selectedId && edit(selectedId)}>
                <TextIcon />
                Edit text
              </button>
            ) : (
              <button className="when-selected phone-only" onClick={() => selectedId && setEditingId(selectedId)} disabled={selectedIndex < 0}>
                <BrushIcon />
                Touch up
              </button>
            )}
            {!selectedText && (
              <button
                className={`when-selected phone-only ${borderLayer ? 'is-on' : ''}`}
                onClick={() => setBorderFor(borderLayer ? null : selectedId)}
                aria-expanded={!!borderLayer}
              >
                <BorderIcon />
                Border
              </button>
            )}
            <button
              className="when-selected phone-only"
              onClick={() => selectedId && actions.step(selectedId, 'up')}
              disabled={selectedIndex < 0 || selectedIndex === doc.layers.length - 1}
            >
              <ForwardIcon />
              Forward
            </button>
            <button className="when-selected phone-only" onClick={() => selectedId && actions.step(selectedId, 'down')} disabled={selectedIndex < 1}>
              <BackwardIcon />
              Backward
            </button>
            {!selectedText && (
              <>
                <button className="when-selected phone-only" onClick={() => selectedId && actions.resizeLayer(selectedId, 1 / SIZE_STEP)} disabled={selectedIndex < 0}>
                  <MinusIcon />
                  Smaller
                </button>
                <button className="when-selected phone-only" onClick={() => selectedId && actions.resizeLayer(selectedId, SIZE_STEP)} disabled={selectedIndex < 0}>
                  <PlusIcon />
                  Bigger
                </button>
              </>
            )}
            <button className="when-selected phone-only" onClick={() => selectedId && actions.deleteLayer(selectedId)}>
              <TrashIcon />
              Remove
            </button>
          </div>
          <div>
            <button className="when-selected when-idle" onClick={actions.undo} disabled={state.past.length === 0} title="Undo (⌘Z)">
              <UndoIcon />
              Undo
            </button>
            <button onClick={actions.redo} disabled={state.future.length === 0} title="Redo (⇧⌘Z)">
              <RedoIcon />
              Redo
            </button>
            <span className="zoom">
              <button className="icon-btn" onClick={() => setZoom(zoom / ZOOM_STEP)} disabled={zoom <= 1} aria-label="Zoom out" title="Zoom out">
                <MinusIcon />
              </button>
              <button className="zoom-level" onClick={() => setZoom(1)} disabled={zoom === 1} title="Fit the whole collage">
                {Math.round(zoom * 100)}%
              </button>
              <button className="icon-btn" onClick={() => setZoom(zoom * ZOOM_STEP)} disabled={zoom >= MAX_ZOOM} aria-label="Zoom in" title="Zoom in (or scroll over the collage)">
                <PlusIcon />
              </button>
            </span>
          </div>
        </nav>

        <div className="stage-col">
          <CanvasStage
            doc={doc}
            assets={assets}
            selectedId={selectedId}
            onSelect={actions.select}
            onLayerChange={actions.updateLayer}
            onEdit={edit}
            selectionBar={selectionBar}
            frame={frame}
            zoom={zoom}
            onZoom={setZoom}
            overlay={overlay}
            title={titleField('in-stage')}
          />
          {borderLayer && (
            <div className="border-pop" role="dialog" aria-label="Sticker border">
              <OutlineRow
                id="outline-pop"
                label="Border"
                value={borderLayer.outline ?? doc.outline}
                color={borderLayer.outlineColor ?? doc.outlineColor ?? '#ffffff'}
                onValue={(outline) => actions.setLayerOutline(borderLayer.id, { outline })}
                onColor={(outlineColor) => actions.setLayerOutline(borderLayer.id, { outlineColor })}
              />
              <button className="icon-btn border-pop-close" onClick={() => setBorderFor(null)} aria-label="Close border">
                <CloseIcon />
              </button>
            </div>
          )}
        </div>

        <Controls doc={doc} assets={assets} selectedId={selectedId} actions={actions} frame={frame} onFrame={chooseFrame} onBackgroundImage={setBackgroundImage} onDesignImage={addDesign} />

        {/* Left column on wide screens: the photos, then the layers. On phones
            it dissolves and each part goes to its own tab. */}
        <div className="left-col">
          <Tray
            assets={photos}
            model={state.model}
            placed={placed}
            selectedId={selectedId}
            onAdd={choose}
            onSelect={actions.select}
            onRestore={actions.restoreLayer}
            onRetry={actions.retry}
            onRemove={actions.removeAsset}
          />

          <aside className="layers-dock panel" aria-label="Layers">
            <h2>Layers</h2>
            <LayerList doc={doc} assets={assets} selectedId={selectedId} actions={actions} />
          </aside>
        </div>

        <nav className="phone-tabs" aria-label="Panels">
          {PHONE_TABS.map((t) => (
            <button key={t.id} className={tab === t.id ? 'is-on' : ''} aria-pressed={tab === t.id} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </nav>
      </main>

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        multiple
        hidden
        onChange={(e) => {
          addFiles([...(e.target.files ?? [])], 'picker')
          e.target.value = ''
        }}
      />

      {dropping && (
        <div className="drop-veil">
          <div>
            <strong>Drop photos to add them</strong>
          </div>
        </div>
      )}
      {toast && (
        <div className="toast" role="status">
          {toast}
        </div>
      )}
      {editing?.cutout && (
        <MaskEditor
          name={editing.name}
          cutout={editing.cutout}
          loadSource={loadEditingSource}
          onApply={(pixels) => actions.recut(editing.id, pixels)}
          onReset={() => actions.resetCut(editing.id)}
          onClose={() => setEditingId(null)}
        />
      )}
      {exporting && <ExportDialog doc={doc} assets={assets} collageId={collage.id} onSaveFile={saveFile} onClose={() => setExporting(false)} />}
    </div>
  )
}
