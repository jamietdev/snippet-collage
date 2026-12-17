import type Konva from 'konva'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { Circle, Group, Image as KonvaImage, Layer as KonvaLayer, Stage, Transformer } from 'react-konva'
import { canvasSize, FRAME_WIDTH, MAX_ZOOM, type FrameStyle } from '../config'
import { backgroundBitmap, loadBackgroundBitmap, paintBackground, pictureKey } from '../lib/backgrounds'
import { layoutText, loadFonts } from '../lib/text'
import type { Asset, Doc, Layer } from '../state/store'
import { CutoutNode } from './CutoutNode'
import { TextNode } from './TextNode'

/** Stage overhang around the canvas so selection handles can sit past its edge. */
const MARGIN = window.matchMedia('(max-width: 900px)').matches ? 20 : 34
/** Fingers need bigger resize handles than a mouse does. */
const HANDLE = window.matchMedia('(pointer: coarse)').matches ? 18 : 10
const ACCENT = '#333333'
/** The four corners that get a rotate handle, as Konva names its resize anchors. */
const CORNERS = ['top-left', 'top-right', 'bottom-right', 'bottom-left'] as const
/** How far outside the corner a rotate handle sits, in screen pixels. */
const ROTATE_GAP = 16
const ROTATE_CURSOR =
  "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='24' height='24' viewBox='0 0 24 24' fill='none' stroke-linecap='round' stroke-linejoin='round'%3E%3Cg stroke='white' stroke-width='4'%3E%3Cpath d='M19 12a7 7 0 1 1-2.5-5.36'/%3E%3Cpath d='M19 4v4h-4'/%3E%3C/g%3E%3Cg stroke='%23333' stroke-width='1.8'%3E%3Cpath d='M19 12a7 7 0 1 1-2.5-5.36'/%3E%3Cpath d='M19 4v4h-4'/%3E%3C/g%3E%3C/svg%3E\") 12 12, grab"

/** Longest canvas edge, in device pixels, before pixel density is reduced. */
const MAX_CANVAS_EDGE = 3600
/** Height reserved for the floating action bar when deciding where it fits. */
const BAR_HEIGHT = 44

/** An angle wrapped to -180..180, settling on upright and the quarter turns when close. */
function snapAngle(angle: number) {
  let a = ((((angle + 180) % 360) + 360) % 360) - 180
  for (const snap of [-180, -90, 0, 90, 180]) if (Math.abs(a - snap) < 3) a = snap
  return a
}

interface Props {
  doc: Doc
  assets: Asset[]
  selectedId: string | null
  onSelect(id: string | null): void
  onLayerChange(id: string, patch: Partial<Layer>): void
  /** Double-click or double-tap on a cutout. */
  onEdit(id: string): void
  frame: FrameStyle
  /** View magnification: 1 fits the whole collage in the available space. */
  zoom: number
  onZoom(zoom: number): void
  /** Actions for the selected cutout; floats beside it on the canvas. */
  selectionBar?: ReactNode
  /** Rendered over the canvas area (empty and loading states). */
  overlay?: ReactNode
  /** Shown just above the frame (the collage's name). */
  title?: ReactNode
}

export function CanvasStage({ doc, assets, selectedId, onSelect, onLayerChange, onEdit, selectionBar, frame, zoom, onZoom, overlay, title }: Props) {
  const wrapRef = useRef<HTMLDivElement>(null)
  const stageRef = useRef<Konva.Stage>(null)
  const transformerRef = useRef<Konva.Transformer>(null)
  const [box, setBox] = useState({ w: 0, h: 0 })
  const barRef = useRef<HTMLDivElement>(null)
  const [moving, setMoving] = useState(false)
  const { w: docW, h: docH } = canvasSize(doc)
  const FRAME = FRAME_WIDTH[frame]

  useLayoutEffect(() => {
    const el = wrapRef.current!
    const measure = () => setBox({ w: el.clientWidth, h: el.clientHeight })
    measure()
    const observer = new ResizeObserver(measure)
    observer.observe(el)
    return () => observer.disconnect()
  }, [])

  const fit = Math.max(0.05, Math.min((box.w - 2 * MARGIN) / docW, (box.h - 2 * MARGIN) / docH))
  const scale = fit * zoom
  const viewW = docW * scale
  const viewH = docH * scale
  const stageW = viewW + 2 * MARGIN
  const stageH = viewH + 2 * MARGIN
  // Very large canvases are drawn at a lower pixel density, so deep zoom stays quick.
  const density = Math.min(window.devicePixelRatio || 1, MAX_CANVAS_EDGE / Math.max(stageW, stageH))
  const pixelScale = scale * density

  /*
   * Zooming and panning.
   *
   * Redrawing the canvas at a new size is expensive (every outline is rebuilt
   * and the canvas reallocated), so it must not happen on every wheel tick.
   * While a zoom gesture is under way the existing drawing is simply stretched
   * with a CSS transform, which the browser does for free; `view` holds that
   * live zoom and the pan offset. Once the wheel has been still for a moment
   * the zoom is committed, the canvas is redrawn sharp at the new size once,
   * and the stretch goes back to 1.
   *
   * There is no scroll container: the view is one transform, so nothing in
   * the layout changes size while zooming.
   */
  const innerRef = useRef<HTMLDivElement>(null)
  const view = useRef({ z: zoom, x: 0, y: 0 })
  const committed = useRef(zoom)
  const geometry = useRef({ boxW: 0, boxH: 0, baseW: 0, baseH: 0 })
  const frameId = useRef(0)

  const applyView = useCallback(() => {
    frameId.current = 0
    const el = innerRef.current
    if (!el) return
    const v = view.current
    const g = geometry.current
    // Keep the collage from being dragged out of sight.
    const maxX = Math.max(0, (g.baseW * v.z + 2 * MARGIN - g.boxW) / 2)
    const maxY = Math.max(0, (g.baseH * v.z + 2 * MARGIN - g.boxH) / 2)
    v.x = Math.min(maxX, Math.max(-maxX, v.x))
    v.y = Math.min(maxY, Math.max(-maxY, v.y))
    el.style.transform = `translate(${v.x}px, ${v.y}px) scale(${v.z / committed.current})`
    // Clip to the canvas area the moment the collage outgrows it. Left to
    // overflow, the stretched drawing gives the page scrollbars, which resize
    // the canvas area, which redraws everything: a visible flicker.
    wrapRef.current?.classList.toggle('is-zoomed', v.z > 1.001)
  }, [])

  const requestView = useCallback(() => {
    if (!frameId.current) frameId.current = requestAnimationFrame(applyView)
  }, [applyView])

  // A committed zoom (after a gesture, or from the buttons) or a resize.
  useLayoutEffect(() => {
    const v = view.current
    // Only a new committed zoom touches the live view. A resize alone must
    // not, or it would cancel a gesture that is still under way.
    if (zoom !== committed.current) {
      if (Math.abs(v.z - zoom) > 0.02) {
        // Came from the buttons: keep looking at the same spot.
        v.x *= zoom / v.z
        v.y *= zoom / v.z
      }
      v.z = zoom
      committed.current = zoom
    }
    geometry.current = { boxW: box.w, boxH: box.h, baseW: docW * fit, baseH: docH * fit }
    applyView()
  }, [zoom, box, docW, docH, fit, applyView])

  useEffect(() => () => cancelAnimationFrame(frameId.current), [])

  // Scrolling over the collage zooms towards the cursor; so does a trackpad pinch.
  useEffect(() => {
    const el = wrapRef.current!
    let settle = 0
    const onWheel = (e: WheelEvent) => {
      // Only over the collage itself, not the empty space beside it.
      if (!(e.target as Element).closest('.stage-holder')) return
      const v = view.current
      // Already fitted and scrolling "out": let the page scroll as usual.
      if (v.z <= 1 && e.deltaY > 0) return
      e.preventDefault()
      const rect = el.getBoundingClientRect()
      const cx = e.clientX - rect.left - rect.width / 2
      const cy = e.clientY - rect.top - rect.height / 2
      // Pinches arrive as small ctrl+wheel steps; wheel notches are much larger.
      const pinch = e.ctrlKey || e.metaKey
      const amount = e.deltaMode === 1 ? e.deltaY * 16 : e.deltaY
      const next = Math.min(MAX_ZOOM, Math.max(1, v.z * Math.exp(-amount * (pinch ? 0.01 : 0.0022))))
      // The collage point under the cursor stays under the cursor.
      v.x = cx - ((cx - v.x) / v.z) * next
      v.y = cy - ((cy - v.y) / v.z) * next
      v.z = next
      requestView()
      window.clearTimeout(settle)
      settle = window.setTimeout(() => onZoom(view.current.z), 180)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => {
      el.removeEventListener('wheel', onWheel)
      window.clearTimeout(settle)
    }
  }, [onZoom, requestView])

  // Keep both canvas layers at the chosen pixel density.
  useEffect(() => {
    const stage = stageRef.current
    if (!stage) return
    for (const layer of stage.getLayers()) {
      const canvas = layer.getCanvas()
      if (Math.abs(canvas.getPixelRatio() - density) > 0.01) {
        canvas.setPixelRatio(density)
        layer.batchDraw()
      }
    }
  })

  // An uploaded background has to be decoded before it can be painted.
  const [decoded, setDecoded] = useState(0)
  useEffect(() => {
    if (!pictureKey(doc.background) || backgroundBitmap(doc.background)) return
    let live = true
    loadBackgroundBitmap(doc.background)
      .then(() => live && setDecoded((n) => n + 1))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [doc.background])

  const background = useMemo(() => {
    const canvas = document.createElement('canvas')
    // Pictures get twice the resolution so they hold up when zoomed in.
    const density = pictureKey(doc.background) ? 2 : 1
    canvas.width = docW * density
    canvas.height = docH * density
    paintBackground(canvas.getContext('2d')!, canvas.width, canvas.height, doc.background)
    return canvas
    // `decoded` re-runs this once the picture is ready.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doc.background, docW, docH, decoded])

  const cutouts = useMemo(() => new Map(assets.map((a) => [a.id, a.cutout])), [assets])

  // Text is measured and drawn again once the fonts it uses have arrived.
  const [fontsVersion, setFontsVersion] = useState(0)
  const fontKey = doc.layers.map((l) => (l.text ? `${l.text.font}${l.text.bold}${l.text.italic}` : '')).join()
  useEffect(() => {
    const styles = doc.layers.flatMap((l) => (l.text ? [l.text] : []))
    if (styles.length === 0) return
    let live = true
    void loadFonts(styles).then(() => live && setFontsVersion((n) => n + 1))
    return () => {
      live = false
    }
    // Only a change of font matters, not every edit to the text.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fontKey])

  // Rotate handles: one just outside each corner of the selected cutout, so
  // it can be turned from whichever corner is in view.
  const rotateHandles = useRef<(Konva.Circle | null)[]>([])
  const rotating = useRef(false)

  const syncRotateHandles = useCallback(() => {
    const transformer = transformerRef.current
    const node = transformer?.nodes()[0]
    rotateHandles.current.forEach((handle, i) => {
      if (!handle) return
      const anchor = node && transformer ? transformer.findOne(`.${CORNERS[i]}`) : undefined
      if (!node || !anchor) {
        handle.visible(false)
        return
      }
      const centre = node.getAbsolutePosition()
      const corner = anchor.getAbsolutePosition()
      const dx = corner.x - centre.x
      const dy = corner.y - centre.y
      const length = Math.hypot(dx, dy) || 1
      handle.position({ x: corner.x + (dx / length) * ROTATE_GAP, y: corner.y + (dy / length) * ROTATE_GAP })
      handle.visible(true)
    })
    transformer?.getLayer()?.batchDraw()
  }, [])

  const startRotate = (down: MouseEvent, handle: Konva.Circle) => {
    const stage = stageRef.current
    const transformer = transformerRef.current
    const node = transformer?.nodes()[0]
    if (!stage || !transformer || !node || !selectedId) return
    const id = selectedId
    const centre = node.getAbsolutePosition()
    const angleAt = (e: MouseEvent) => {
      stage.setPointersPositions(e)
      const p = stage.getPointerPosition() ?? centre
      return (Math.atan2(p.y - centre.y, p.x - centre.x) * 180) / Math.PI
    }
    const from = angleAt(down)
    const base = node.rotation()
    rotating.current = true
    setMoving(true)
    const move = (e: MouseEvent) => {
      const angle = snapAngle(base + angleAt(e) - from)
      node.rotation(angle)
      transformer.forceUpdate()
      syncRotateHandles()
      node.getLayer()?.batchDraw()
    }
    const stop = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
      rotating.current = false
      handle.opacity(0)
      stage.container().style.cursor = ''
      setMoving(false)
      onLayerChange(id, { rotation: node.rotation() })
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
  }

  // Keep the handles on the selected node and in step with its outline.
  useEffect(() => {
    const transformer = transformerRef.current
    const stage = stageRef.current
    if (!transformer || !stage) return
    if (import.meta.env.DEV) (window as unknown as { __stage?: Konva.Stage }).__stage = stage
    const node = selectedId ? stage.findOne(`#cutout-${selectedId}`) : undefined
    transformer.nodes(node ? [node] : [])
    transformer.forceUpdate()
    syncRotateHandles()
  })

  // Park the action bar just under the selected cutout (or above it when
  // there is no room), kept inside the visible area. Positioned directly:
  // it follows a canvas node, which React knows nothing about.
  useEffect(() => {
    const stage = stageRef.current
    const el = barRef.current
    const node = stage && selectedId ? stage.findOne(`#cutout-${selectedId}`) : undefined
    if (!stage || !el || !node) return
    const rect = node.getClientRect({ skipShadow: true })
    const half = Math.min(el.offsetWidth / 2 + 4, stageW / 2)
    const x = Math.min(stageW - half, Math.max(half, rect.x + rect.width / 2))
    let y = rect.y + rect.height + 14
    if (y > stageH - BAR_HEIGHT + MARGIN) y = Math.max(0, rect.y - BAR_HEIGHT - 34)
    el.style.left = `${Math.round(x)}px`
    el.style.top = `${Math.round(y)}px`
  })

  /*
   * Two fingers resize, turn and move a sticker in one go.
   *
   * The first finger has already told Konva to start a drag or a tap by the
   * time the second one lands, so that is called off, and Konva hears nothing
   * more until every finger is up. The sticker is moved directly while the
   * fingers are down and saved once at the end: one pinch, one undo.
   */
  const pinching = useRef(false)
  const pinch = useRef<{
    id: string
    node: Konva.Node
    mid: { x: number; y: number }
    distance: number
    angle: number
    from: { x: number; y: number; scale: number; rotation: number }
    min: number
    max: number
    changed: boolean
  } | null>(null)
  /** A pinch away from any sticker zooms the whole collage instead. */
  const boardPinch = useRef<{ distance: number; cx: number; cy: number; z: number; x: number; y: number } | null>(null)
  const latest = useRef({ doc, selectedId, scale, stageW, docW, docH, cutouts, onSelect, onLayerChange, onZoom })
  useLayoutEffect(() => {
    latest.current = { doc, selectedId, scale, stageW, docW, docH, cutouts, onSelect, onLayerChange, onZoom }
  })

  /** Single-finger edits cut short by a pinch are not saved. */
  const changeLayer = useCallback((id: string, patch: Partial<Layer>) => {
    if (!pinching.current) latest.current.onLayerChange(id, patch)
  }, [])

  useEffect(() => {
    const el = wrapRef.current!
    /** What was selected before the first finger landed, which may itself have changed it. */
    let before: string | null = null

    /** The two fingers, in stage pixels. */
    const fingers = (stage: Konva.Stage, e: TouchEvent) => {
      const rect = stage.container().getBoundingClientRect()
      const k = latest.current.stageW / rect.width
      const [a, b] = [e.touches[0], e.touches[1]].map((t) => ({ x: (t.clientX - rect.left) * k, y: (t.clientY - rect.top) * k }))
      return {
        mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
        first: a,
        distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
        angle: (Math.atan2(b.y - a.y, b.x - a.x) * 180) / Math.PI,
      }
    }

    /** The sticker a pinch is meant for: the selected one if the fingers surround it, else the one under them. */
    const aim = (stage: Konva.Stage, mid: { x: number; y: number }, first: { x: number; y: number }) => {
      const selected = before ? stage.findOne(`#cutout-${before}`) : undefined
      if (selected) {
        const box = selected.getClientRect({ skipShadow: true })
        if (mid.x >= box.x && mid.x <= box.x + box.width && mid.y >= box.y && mid.y <= box.y + box.height) return before
      }
      for (const point of [mid, first]) {
        const hit = stage.getIntersection(point)?.findAncestor((n: Konva.Node) => n.id().startsWith('cutout-'), true)
        if (hit) return hit.id().slice('cutout-'.length)
      }
      return before
    }

    /** The two fingers' midpoint from the canvas area's centre, and their spread, in screen pixels. */
    const screenFingers = (e: TouchEvent) => {
      const rect = el.getBoundingClientRect()
      const [a, b] = [e.touches[0], e.touches[1]]
      return {
        cx: (a.clientX + b.clientX) / 2 - rect.left - rect.width / 2,
        cy: (a.clientY + b.clientY) / 2 - rect.top - rect.height / 2,
        distance: Math.max(1, Math.hypot(b.clientX - a.clientX, b.clientY - a.clientY)),
      }
    }

    const onDown = (e: PointerEvent) => {
      if (e.isPrimary) before = latest.current.selectedId
    }

    const onStart = (e: TouchEvent) => {
      const stage = stageRef.current
      if (!stage || (e.touches.length < 2 && !pinching.current)) return
      e.preventDefault()
      e.stopPropagation()
      if (pinching.current) return
      pinching.current = true
      const now = latest.current
      transformerRef.current?.stopTransform()
      const { mid, first, distance, angle } = fingers(stage, e)
      const id = aim(stage, mid, first)
      for (const layer of now.doc.layers) {
        const node = stage.findOne(`#cutout-${layer.id}`)
        if (!node) continue
        node.stopDrag()
        // Anything the first finger nudged by accident goes back.
        if (layer.id !== id) node.setAttrs({ x: layer.x, y: layer.y, scaleX: layer.scale, scaleY: layer.scale, rotation: layer.rotation })
      }
      const node = id ? stage.findOne(`#cutout-${id}`) : undefined
      const text = now.doc.layers.find((l) => l.id === id)?.text
      const cutout = id ? (text ? layoutText(text) : now.cutouts.get(id)) : undefined
      if (!id || !node || !cutout) {
        const v = view.current
        boardPinch.current = { ...screenFingers(e), z: v.z, x: v.x, y: v.y }
        return
      }
      const size = node.scaleX()
      pinch.current = {
        id,
        node,
        mid,
        distance,
        angle,
        from: { x: node.x(), y: node.y(), scale: size, rotation: node.rotation() },
        min: Math.min(size, 36 / (now.scale * Math.min(cutout.width, cutout.height))),
        max: Math.max(size, (3 * Math.max(now.docW, now.docH)) / Math.max(cutout.width, cutout.height)),
        changed: false,
      }
      now.onSelect(id)
      setMoving(true)
    }

    const onMove = (e: TouchEvent) => {
      if (!pinching.current) return
      e.preventDefault()
      e.stopPropagation()
      const board = boardPinch.current
      if (board && e.touches.length >= 2) {
        // The collage point that started between the fingers stays between them.
        const { cx, cy, distance } = screenFingers(e)
        const v = view.current
        const next = Math.min(MAX_ZOOM, Math.max(1, (board.z * distance) / board.distance))
        v.x = cx - ((board.cx - board.x) / board.z) * next
        v.y = cy - ((board.cy - board.y) / board.z) * next
        v.z = next
        requestView()
        return
      }
      const stage = stageRef.current
      const p = pinch.current
      if (!stage || !p || e.touches.length < 2) return
      const { mid, distance, angle } = fingers(stage, e)
      const size = Math.min(p.max, Math.max(p.min, (p.from.scale * distance) / p.distance))
      const rotation = snapAngle(p.from.rotation + angle - p.angle)
      // The spot on the sticker between the fingers stays between them.
      const turn = ((rotation - p.from.rotation) * Math.PI) / 180
      const grow = size / p.from.scale
      const unit = latest.current.scale
      const dx = p.from.x - (p.mid.x - MARGIN) / unit
      const dy = p.from.y - (p.mid.y - MARGIN) / unit
      p.node.setAttrs({
        x: (mid.x - MARGIN) / unit + grow * (dx * Math.cos(turn) - dy * Math.sin(turn)),
        y: (mid.y - MARGIN) / unit + grow * (dx * Math.sin(turn) + dy * Math.cos(turn)),
        scaleX: size,
        scaleY: size,
        rotation,
      })
      p.changed = true
      transformerRef.current?.forceUpdate()
      syncRotateHandles()
      p.node.getLayer()?.batchDraw()
    }

    const onEnd = (e: TouchEvent) => {
      if (!pinching.current) return
      e.stopPropagation()
      if (boardPinch.current && e.touches.length < 2) {
        boardPinch.current = null
        latest.current.onZoom(view.current.z)
      }
      const p = pinch.current
      if (p && e.touches.length < 2) {
        pinch.current = null
        setMoving(false)
        if (p.changed) {
          latest.current.onLayerChange(p.id, { x: p.node.x(), y: p.node.y(), scale: p.node.scaleX(), rotation: p.node.rotation() })
        }
      }
      if (e.touches.length === 0) pinching.current = false
    }

    const options = { capture: true, passive: false }
    el.addEventListener('pointerdown', onDown, true)
    el.addEventListener('touchstart', onStart, options)
    el.addEventListener('touchmove', onMove, options)
    el.addEventListener('touchend', onEnd, options)
    el.addEventListener('touchcancel', onEnd, options)
    return () => {
      el.removeEventListener('pointerdown', onDown, true)
      el.removeEventListener('touchstart', onStart, options)
      el.removeEventListener('touchmove', onMove, options)
      el.removeEventListener('touchend', onEnd, options)
      el.removeEventListener('touchcancel', onEnd, options)
    }
  }, [syncRotateHandles, requestView])

  /** While zoomed in, dragging the background (not a cutout) moves the view. */
  const startPan = (clientX: number, clientY: number) => {
    const v = view.current
    if (v.z <= 1) return
    const from = { x: clientX, y: clientY, panX: v.x, panY: v.y }
    const move = (e: MouseEvent) => {
      v.x = from.panX + (e.clientX - from.x)
      v.y = from.panY + (e.clientY - from.y)
      requestView()
    }
    const stop = () => {
      window.removeEventListener('mousemove', move)
      window.removeEventListener('mouseup', stop)
    }
    window.addEventListener('mousemove', move)
    window.addEventListener('mouseup', stop)
  }

  /** The same with one finger; a second finger hands over to the pinch. */
  const startTouchPan = (touch: Touch) => {
    const v = view.current
    if (v.z <= 1) return
    const from = { x: touch.clientX, y: touch.clientY, panX: v.x, panY: v.y }
    const move = (e: TouchEvent) => {
      if (e.touches.length !== 1 || pinching.current) return stop()
      v.x = from.panX + (e.touches[0].clientX - from.x)
      v.y = from.panY + (e.touches[0].clientY - from.y)
      requestView()
    }
    const stop = () => {
      window.removeEventListener('touchmove', move)
      window.removeEventListener('touchend', stop)
      window.removeEventListener('touchcancel', stop)
    }
    window.addEventListener('touchmove', move)
    window.addEventListener('touchend', stop)
    window.addEventListener('touchcancel', stop)
  }

  const ready = box.w > 0
  // Top of the frame when the collage is fitted (not zoomed), inside the wrap.
  const frameTop = (box.h - stageH) / 2 + MARGIN - FRAME
  return (
    <div
      className="stage-wrap"
      ref={wrapRef}
      style={{ '--doc-ratio': docH / docW } as CSSProperties}
    >
      {ready && title && (
        <div className="stage-title" style={{ bottom: box.h - frameTop + 8 }}>
          {title}
        </div>
      )}
      {ready && (
        <div
          className="stage-inner"
          ref={innerRef}
          style={{ width: stageW, height: stageH, left: (box.w - stageW) / 2, top: (box.h - stageH) / 2 }}
        >
          <div className="frame" data-frame={frame} style={{ width: viewW + 2 * FRAME, height: viewH + 2 * FRAME }}>
          </div>
          <div className="stage-holder" style={{ width: stageW, height: stageH }}>
            <Stage
              ref={stageRef}
              width={stageW}
              height={stageH}
              onMouseDown={(e) => {
                if (e.target === e.target.getStage() || e.target.name() === 'background') {
                  onSelect(null)
                  startPan(e.evt.clientX, e.evt.clientY)
                }
              }}
              onTouchStart={(e) => {
                if (e.target === e.target.getStage() || e.target.name() === 'background') {
                  onSelect(null)
                  if (e.evt.touches.length === 1) startTouchPan(e.evt.touches[0])
                }
              }}
              onDragStart={() => setMoving(true)}
              onDragMove={syncRotateHandles}
              onDragEnd={() => setMoving(false)}
            >
              <KonvaLayer>
                <Group
                  x={MARGIN}
                  y={MARGIN}
                  scaleX={scale}
                  scaleY={scale}
                  clipX={0}
                  clipY={0}
                  clipWidth={docW}
                  clipHeight={docH}
                >
                  <KonvaImage name="background" image={background} width={docW} height={docH} />
                  {doc.layers.map((layer) => {
                    if (layer.text) {
                      return (
                        <TextNode
                          key={layer.id}
                          layer={layer}
                          viewScale={pixelScale}
                          fontsVersion={fontsVersion}
                          onSelect={onSelect}
                          onChange={changeLayer}
                          onEdit={onEdit}
                        />
                      )
                    }
                    const cutout = cutouts.get(layer.id)
                    return cutout ? (
                      <CutoutNode
                        key={layer.id}
                        layer={layer}
                        cutout={cutout}
                        outline={layer.outline ?? doc.outline}
                        outlineColor={layer.outlineColor ?? doc.outlineColor ?? '#ffffff'}
                        viewScale={pixelScale}
                        onSelect={onSelect}
                        onChange={changeLayer}
                        onEdit={onEdit}
                      />
                    ) : null
                  })}
                </Group>
              </KonvaLayer>
              <KonvaLayer>
                <Transformer
                  ref={transformerRef}
                  keepRatio
                  enabledAnchors={['top-left', 'top-right', 'bottom-left', 'bottom-right']}
                  rotateAnchorOffset={26}
                  onTransformStart={() => setMoving(true)}
                  onTransform={syncRotateHandles}
                  onTransformEnd={() => setMoving(false)}
                  rotationSnaps={[0, 90, 180, 270]}
                  rotationSnapTolerance={4}
                  anchorSize={HANDLE}
                  anchorStroke={ACCENT}
                  anchorStrokeWidth={1}
                  anchorFill="#ffffff"
                  borderStroke={ACCENT}
                  borderStrokeWidth={1}
                  ignoreStroke
                  boundBoxFunc={(oldBox, newBox) =>
                    Math.abs(newBox.width) < 36 || Math.abs(newBox.height) < 36 ? oldBox : newBox
                  }
                />
                {CORNERS.map((corner, i) => (
                  <Circle
                    key={corner}
                    ref={(circle) => {
                      rotateHandles.current[i] = circle
                    }}
                    radius={5}
                    fill="#ffffff"
                    stroke={ACCENT}
                    strokeWidth={1}
                    // Invisible until the pointer comes near; the wide hit
                    // ring is what "near the corner" means.
                    opacity={0}
                    hitStrokeWidth={22}
                    visible={false}
                    onMouseEnter={(e) => {
                      e.target.opacity(1)
                      e.target.getLayer()?.batchDraw()
                      const stage = e.target.getStage()
                      if (stage) stage.container().style.cursor = ROTATE_CURSOR
                    }}
                    onMouseLeave={(e) => {
                      if (rotating.current) return
                      e.target.opacity(0)
                      e.target.getLayer()?.batchDraw()
                      const stage = e.target.getStage()
                      if (stage) stage.container().style.cursor = ''
                    }}
                    onMouseDown={(e) => {
                      e.cancelBubble = true
                      startRotate(e.evt, e.target as Konva.Circle)
                    }}
                  />
                ))}
              </KonvaLayer>
            </Stage>
          </div>
          {selectionBar && !moving && (
            <div className="selection-float" ref={barRef}>
              {selectionBar}
            </div>
          )}
          {overlay && (
            <div className="stage-overlay" style={{ width: viewW, height: viewH }}>
              {overlay}
            </div>
          )}
        </div>
      )}
    </div>
  )
}
