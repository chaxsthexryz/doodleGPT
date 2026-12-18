import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Minus, Pencil, Plus, RotateCw, Trash2 } from 'lucide-react'
import type { DrawingBlock, EditorTool, HandwritingBlock, LetterBlock, PaperTemplate, PenType, PlaybackSpeed } from '../types/letter'
import { flatToPolyline, layoutDrawingBlock, layoutHandwritingBlock, type StrokePolyline } from '../utils/strokeLayout'
import { FREEHAND_WIDTH, pushIfFar, simplifyStroke } from '../utils/freehand'
import { PEN_FILTER_IDS, penGroupAttrs, penLook, penStrokePath, resolvePenType, slicePenStrokes } from '../utils/penTypes'
import { clampToPage, pageAt, pageTop, sheetHeight, type Pagination } from '../utils/paginate'

/** dataTransfer types accepted on page drop: AI doodles and free-placed handwritten notes. */
export const DOODLE_DRAG_TYPE = 'application/x-drawgpt-doodle'
export const TEXT_NOTE_DRAG_TYPE = 'application/x-drawgpt-textnote'
const DOODLE_SIZE = 200
const NOTE_DEFAULT_W = 280
const NOTE_DEFAULT_H = 88

interface LetterCanvasProps {
  svgRef: React.RefObject<SVGSVGElement>
  template: PaperTemplate
  blocks: LetterBlock[]
  /** paginate(blocks, template), computed once in App. */
  pages: Pagination
  selectedBlockId: string | null
  showWaxSeal: boolean
  showStamp: boolean
  isPaused: boolean
  speed: PlaybackSpeed
  replayAllNonce: number
  redrawBlockNonce: Record<string, number>
  onAnimatingChange: (animating: boolean) => void
  /** Recipient view: no editing, no rail, no page tracking. */
  readOnly?: boolean
  onSelectBlock?: (id: string | null) => void
  onUpdateBlockPosition?: (id: string, x: number, y: number) => void
  onUpdateBlockSize?: (id: string, width: number, height?: number) => void
  /** Doodle or text note button dropped on the sheet, already kept inside one page. */
  onDropDoodle?: (x: number, y: number) => void
  onDropTextNote?: (x: number, y: number) => void
  /** Selected doodle's toolbar. */
  onEditBlock?: (id: string) => void
  onRedrawBlock?: (id: string) => void
  onDeleteBlock?: (id: string) => void
  /** Click on written text: focus that paragraph in the text area. */
  onFocusParagraph?: (id: string) => void
  /** select = move doodles; pen/eraser = the Draw toggle. */
  tool?: EditorTool
  onAddFreehandStroke?: (points: number[]) => void
  onEraseAt?: (x: number, y: number, radius: number) => void
  activeInk?: string
  activePenType?: PenType
  /** Page most in view (0-based), reported while scrolling. */
  onPageChange?: (page: number) => void
  /** Scroll to a page; bump `nonce` to repeat the same page. */
  scrollRequest?: { page: number; nonce: number }
}

const ERASER_RADIUS = 10
const HANDLE = 14
const MIN_ZOOM = 0.5
const MAX_ZOOM = 2.5
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type DragSession =
  | { kind: 'move'; blockId: string; startX: number; startY: number; origX: number; origY: number; width: number; height: number }
  | {
      kind: 'resize'
      blockId: string
      /** Which corner is dragged: 0 = left/top edge moves, 1 = right/bottom edge moves. */
      hx: 0 | 1
      hy: 0 | 1
      startX: number
      startY: number
      origX: number
      origY: number
      origW: number
      origH: number
      lockHeight?: boolean
    }

interface BlockLayout {
  strokes: StrokePolyline[]
  totalPoints: number
  height?: number
}

const EMPTY: BlockLayout = { strokes: [], totalPoints: 0 }

/**
 * The letter as a stack of pages in one SVG ("tall sheet", see utils/paginate). Handwriting comes
 * from the pagination and is written block by block, page after page; doodles can be dragged and
 * resized inside a page; freehand pen/eraser only while Draw is on.
 */
export const LetterCanvas: React.FC<LetterCanvasProps> = ({
  svgRef,
  template,
  blocks: allBlocks,
  pages,
  selectedBlockId,
  showWaxSeal,
  showStamp,
  isPaused,
  speed,
  replayAllNonce,
  redrawBlockNonce,
  onAnimatingChange,
  readOnly = false,
  onSelectBlock,
  onUpdateBlockPosition,
  onUpdateBlockSize,
  onDropDoodle,
  onDropTextNote,
  onEditBlock,
  onRedrawBlock,
  onDeleteBlock,
  onFocusParagraph,
  tool = 'select',
  onAddFreehandStroke,
  onEraseAt,
  activeInk = '#22358C',
  activePenType = 'gel',
  onPageChange,
  scrollRequest,
}) => {
  const W = template.width
  const H = template.height
  const pageCount = pages.pageCount
  const tallH = sheetHeight(pageCount, template)

  // Generated blocks drive the reveal animation; freehand strokes render as-is.
  const blocks = useMemo(
    () => allBlocks.filter((b): b is HandwritingBlock | DrawingBlock => b.kind !== 'freehand' && !b.hidden),
    [allBlocks]
  )
  const draftRef = useRef<number[] | null>(null)
  const draftPathRef = useRef<SVGPathElement>(null)
  const eraserCursorRef = useRef<SVGCircleElement>(null)
  const erasingRef = useRef(false)
  const scrollRef = useRef<HTMLDivElement>(null)
  const frameRef = useRef<HTMLDivElement>(null)
  const [zoom, setZoom] = useState(1)
  const [fitWidth, setFitWidth] = useState<number | null>(null)
  const zoomRef = useRef(1)
  zoomRef.current = zoom
  const pendingAnchorRef = useRef<{ rx: number; ry: number; vx: number; vy: number } | null>(null)
  const [isPanning, setIsPanning] = useState(false)
  const panRef = useRef<{ pointerId: number; startX: number; startY: number; origLeft: number; origTop: number; moved: boolean } | null>(null)
  const justPannedRef = useRef(false)
  const [dropBox, setDropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [, setTick] = useState(0)
  const revealedRef = useRef<Record<string, number>>({})
  const prevTotalRef = useRef<Record<string, number>>({})
  const prevRedrawNonceRef = useRef<Record<string, number>>({})
  const dragRef = useRef<DragSession | null>(null)
  const wasAnimatingRef = useRef(false)
  const currentPageRef = useRef(0)
  const [currentPage, setCurrentPage] = useState(0)

  // Flowing handwriting uses paginated sheet coords; floating notes and doodles lay out inside their own box.
  const layouts = useMemo(() => {
    const map: Record<string, BlockLayout> = {}
    for (const b of blocks) {
      map[b.id] =
        b.kind === 'handwriting'
          ? b.floating
            ? layoutHandwritingBlock(b.items, Math.max(120, b.width || NOTE_DEFAULT_W), b.scale)
            : (pages.blocks[b.id] ?? EMPTY)
          : layoutDrawingBlock(b.points, b.width, b.height)
    }
    return map
  }, [blocks, pages])

  useEffect(() => {
    revealedRef.current = {}
    setTick((t) => t + 1)
  }, [replayAllNonce])

  // Reset a block's reveal when it is redrawn, or when its strokes shrink (rewritten text).
  useEffect(() => {
    let changed = false
    for (const block of blocks) {
      const nonce = redrawBlockNonce[block.id] ?? 0
      if (prevRedrawNonceRef.current[block.id] !== nonce) {
        prevRedrawNonceRef.current[block.id] = nonce
        revealedRef.current[block.id] = 0
        changed = true
      }
      const total = layouts[block.id]?.totalPoints ?? 0
      const prevTotal = prevTotalRef.current[block.id] ?? 0
      if (total < prevTotal && block.kind === 'handwriting') {
        revealedRef.current[block.id] = 0
        changed = true
      }
      if (block.kind === 'drawing' && total === 0 && prevTotal > 0) {
        revealedRef.current[block.id] = 0
        changed = true
      }
      prevTotalRef.current[block.id] = total
    }
    if (changed) setTick((t) => t + 1)
  }, [blocks, layouts, redrawBlockNonce])

  // Pen playback: reveal points block by block, in reading order (page after page).
  useEffect(() => {
    let rafId = 0
    let last = performance.now()

    const step = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - last) / 1000))
      last = now
      let changed = false
      const remaining = (b: { id: string }) => (layouts[b.id]?.totalPoints ?? 0) - (revealedRef.current[b.id] ?? 0)

      if (speed === 'instant') {
        for (const block of blocks) {
          if (remaining(block) > 0) {
            revealedRef.current[block.id] = layouts[block.id].totalPoints
            changed = true
          }
        }
      } else if (!isPaused) {
        let totalWaiting = 0
        for (const block of blocks) totalWaiting += Math.max(0, remaining(block))
        if (totalWaiting > 0) {
          let budget = Math.max(210, totalWaiting / 3.2) * speed * dt
          for (const block of blocks) {
            if (budget <= 0) break
            const left = remaining(block)
            if (left > 0) {
              const take = Math.min(budget, left)
              revealedRef.current[block.id] = (revealedRef.current[block.id] ?? 0) + take
              budget -= take
              changed = true
            }
          }
        }
      }

      const stillAnimating = blocks.some((b) => remaining(b) > 0)
      if (wasAnimatingRef.current !== stillAnimating) {
        wasAnimatingRef.current = stillAnimating
        onAnimatingChange(stillAnimating)
      }
      if (changed) setTick((t) => t + 1)
      if (stillAnimating || blocks.some((b) => b.status === 'generating' || b.status === 'queued')) {
        rafId = requestAnimationFrame(step)
      }
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [blocks, layouts, isPaused, speed, onAnimatingChange])

  const applyZoom = (rawNext: number, clientX?: number, clientY?: number) => {
    const clamped = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.abs(rawNext - 1) < 0.015 ? 1 : rawNext))
    const el = scrollRef.current
    const frame = frameRef.current
    if (el && frame && frame.offsetWidth > 0 && frame.offsetHeight > 0) {
      const sr = el.getBoundingClientRect()
      const fr = frame.getBoundingClientRect()
      const vx = clientX != null ? clientX - sr.left : el.clientWidth / 2
      const vy = clientY != null ? clientY - sr.top : el.clientHeight / 2
      pendingAnchorRef.current = {
        rx: (sr.left + vx - fr.left) / fr.width,
        ry: (sr.top + vy - fr.top) / fr.height,
        vx,
        vy,
      }
    }
    setZoom(clamped)
  }

  const applyZoomRef = useRef(applyZoom)
  applyZoomRef.current = applyZoom

  const stepZoom = (dir: 1 | -1) => {
    const cur = zoomRef.current
    const next =
      dir > 0
        ? ZOOM_STEPS.find((z) => z > cur + 0.02) ?? MAX_ZOOM
        : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.02) ?? MIN_ZOOM
    applyZoom(next)
  }

  // Fit default 100% paper width comfortably to the preview panel on desktop (620px portrait / 760px landscape).
  useEffect(() => {
    const el = scrollRef.current
    if (!el || readOnly) return
    const maxW = template.orientation === 'portrait' ? 620 : 760
    const measureFit = () => {
      if (el.clientWidth <= 0) return
      setFitWidth(Math.max(280, Math.min(el.clientWidth - 48, maxW)))
    }
    measureFit()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measureFit)
    ro.observe(el)
    return () => ro.disconnect()
  }, [readOnly, template.orientation])

  useLayoutEffect(() => {
    const anchor = pendingAnchorRef.current
    if (!anchor) return
    pendingAnchorRef.current = null
    const el = scrollRef.current
    const frame = frameRef.current
    if (!el || !frame) return
    const sr = el.getBoundingClientRect()
    const fr = frame.getBoundingClientRect()
    el.scrollLeft += fr.left - sr.left + anchor.rx * fr.width - anchor.vx
    el.scrollTop += fr.top - sr.top + anchor.ry * fr.height - anchor.vy
  }, [zoom, fitWidth])

  // Trackpad pinch / Ctrl+wheel zooms paper; plain wheel scrolls normally.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || readOnly) return
    const onWheel = (e: WheelEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      e.preventDefault()
      applyZoomRef.current(zoomRef.current * Math.exp(-e.deltaY * 0.0025), e.clientX, e.clientY)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => el.removeEventListener('wheel', onWheel)
  }, [readOnly])

  // Keyboard zoom shortcuts (Ctrl/Cmd + =/-/0) outside text inputs.
  useEffect(() => {
    if (readOnly) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const target = e.target as HTMLElement | null
      if (target && (target.tagName === 'TEXTAREA' || target.tagName === 'INPUT' || target.isContentEditable)) return
      if (e.key === '=' || e.key === '+') {
        e.preventDefault()
        stepZoom(1)
      } else if (e.key === '-' || e.key === '_') {
        e.preventDefault()
        stepZoom(-1)
      } else if (e.key === '0') {
        e.preventDefault()
        applyZoomRef.current(1)
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [readOnly])

  // Which page is in view: the one under the middle of the scroll viewport.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || readOnly) return
    let raf = 0
    const measure = () => {
      raf = 0
      const frame = frameRef.current
      if (!frame) return
      const fr = frame.getBoundingClientRect()
      if (!fr.height) return // hidden (phone Text tab): keep the last page
      const sr = el.getBoundingClientRect()
      const mid = sr.top + Math.min(sr.height, window.innerHeight - sr.top) / 2
      const y = ((mid - fr.top) / fr.height) * tallH
      const k = Math.max(0, Math.min(pageCount - 1, pageAt(y, template)))
      if (k !== currentPageRef.current) {
        currentPageRef.current = k
        setCurrentPage(k)
        onPageChange?.(k)
      }
    }
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(measure)
    }
    measure()
    el.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(raf)
      el.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [pageCount, tallH, template, readOnly, onPageChange, zoom, fitWidth])

  const scrollToPage = (k: number) => {
    const el = scrollRef.current
    const frame = frameRef.current
    if (!el || !frame) return
    const fr = frame.getBoundingClientRect()
    const sr = el.getBoundingClientRect()
    const top = el.scrollTop + (fr.top - sr.top) + (pageTop(k, template) / tallH) * fr.height - 16
    el.scrollTo({ top: Math.max(0, top), behavior: prefersReducedMotion() ? 'auto' : 'smooth' })
  }

  // Only a new request scrolls, not later re-layouts.
  useEffect(() => {
    if (scrollRequest) scrollToPage(scrollRequest.page)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scrollRequest?.nonce])

  const clientToSvg = (clientX: number, clientY: number): [number, number] => {
    const ctm = svgRef.current?.getScreenCTM()
    if (!ctm) return [80, 80]
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    return [pt.x, pt.y]
  }

  /** Top-left of a box centred on a sheet point, kept inside one page. */
  const dropSpot = (sx: number, sy: number, w: number, h: number) => ({
    x: Math.round(Math.max(16, Math.min(W - w - 16, sx - w / 2))),
    y: clampToPage(sy - h / 2, h, template, pageCount),
    w,
    h,
  })

  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    const isDoodle = e.dataTransfer.types.includes(DOODLE_DRAG_TYPE)
    const isNote = e.dataTransfer.types.includes(TEXT_NOTE_DRAG_TYPE)
    if (readOnly || (!isDoodle && !isNote)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    setDropBox(isNote ? dropSpot(sx, sy, NOTE_DEFAULT_W, NOTE_DEFAULT_H) : dropSpot(sx, sy, DOODLE_SIZE, DOODLE_SIZE))
  }

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    const isDoodle = e.dataTransfer.types.includes(DOODLE_DRAG_TYPE)
    const isNote = e.dataTransfer.types.includes(TEXT_NOTE_DRAG_TYPE)
    if (!isDoodle && !isNote) return
    e.preventDefault()
    setDropBox(null)
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    if (isNote) {
      const spot = dropSpot(sx, sy, NOTE_DEFAULT_W, NOTE_DEFAULT_H)
      onDropTextNote?.(spot.x, spot.y)
    } else {
      const spot = dropSpot(sx, sy, DOODLE_SIZE, DOODLE_SIZE)
      onDropDoodle?.(spot.x, spot.y)
    }
  }

  const drawing = !readOnly && (tool === 'pen' || tool === 'eraser')
  const previewLook = penLook(activePenType, FREEHAND_WIDTH, activeInk)

  const drawDraft = () => {
    const flat = draftRef.current
    draftPathRef.current?.setAttribute('d', flat ? penStrokePath(flatToPolyline(flat), activePenType, previewLook.width) : '')
  }

  const moveEraserCursor = (x: number, y: number, visible: boolean) => {
    const c = eraserCursorRef.current
    if (!c) return
    c.setAttribute('cx', String(x))
    c.setAttribute('cy', String(y))
    c.style.visibility = visible ? 'visible' : 'hidden'
  }

  const handleToolPointerDown = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!drawing || e.button > 0) return
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    e.preventDefault()
    e.currentTarget.setPointerCapture(e.pointerId)
    if (tool === 'pen') {
      draftRef.current = [sx, sy]
      drawDraft()
    } else {
      erasingRef.current = true
      moveEraserCursor(sx, sy, true)
      onEraseAt?.(sx, sy, ERASER_RADIUS)
    }
  }

  const finishToolStroke = () => {
    erasingRef.current = false
    const flat = draftRef.current
    draftRef.current = null
    drawDraft()
    if (!flat) return
    // A tap still leaves a dot: duplicate the point so the stroke has two.
    const points = flat.length >= 4 ? simplifyStroke(flat) : [flat[0], flat[1], flat[0] + 0.01, flat[1]]
    onAddFreehandStroke?.(points.map((v) => Math.round(v * 100) / 100))
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (drawing) {
      // Coalesced events keep fast strokes smooth on high-rate pens and touchscreens.
      const events = e.nativeEvent.getCoalescedEvents?.() ?? []
      const samples = events.length ? events : [e.nativeEvent]
      let last: [number, number] = [0, 0]
      let changed = false
      for (const ev of samples) {
        last = clientToSvg(ev.clientX, ev.clientY)
        if (draftRef.current) changed = pushIfFar(draftRef.current, last[0], last[1]) || changed
        else if (erasingRef.current) onEraseAt?.(last[0], last[1], ERASER_RADIUS)
      }
      if (changed) drawDraft()
      if (tool === 'eraser') moveEraserCursor(last[0], last[1], true)
      return
    }
    const drag = dragRef.current
    if (!drag) return
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    const dx = sx - drag.startX
    const dy = sy - drag.startY

    if (drag.kind === 'move') {
      const nextX = Math.round(Math.max(16, Math.min(W - Math.min(drag.width, 160) - 16, drag.origX + dx)))
      onUpdateBlockPosition?.(drag.blockId, nextX, clampToPage(drag.origY + dy, drag.height, template, pageCount))
      return
    }
    // Resize from any corner inside the block's page: the opposite edge stays put.
    const top = pageTop(pageAt(drag.origY + drag.origH / 2, template), template)
    const span = (orig: number, size: number, d: number, far: 0 | 1, min: number, limit: number) => {
      if (far) return [orig, Math.round(Math.max(min, Math.min(limit - orig - 16, size + d)))]
      const end = orig + size
      const start = Math.round(Math.max(16, Math.min(end - min, orig + d)))
      return [start, end - start]
    }
    const [nextX, nextW] = span(drag.origX, drag.origW, dx, drag.hx, drag.lockHeight ? 120 : 80, W)
    if (drag.lockHeight) {
      onUpdateBlockSize?.(drag.blockId, nextW)
      if (!drag.hx) onUpdateBlockPosition?.(drag.blockId, nextX, drag.origY)
    } else {
      const [relY, nextH] = span(drag.origY - top, drag.origH, dy, drag.hy, 80, H)
      onUpdateBlockSize?.(drag.blockId, nextW, nextH)
      if (!drag.hx || !drag.hy) onUpdateBlockPosition?.(drag.blockId, nextX, relY + top)
    }
  }

  const handlePointerUp = () => {
    dragRef.current = null
    finishToolStroke()
  }

  // Rendered slices + the active pen tip
  let activePenTip: [number, number] | null = null
  let activePenColor = template.defaultInk
  const rendered = new Map(
    blocks.map((block) => {
      const layout = layouts[block.id] ?? EMPTY
      const revealed = speed === 'instant' ? layout.totalPoints : (revealedRef.current[block.id] ?? 0)
      const penType = resolvePenType(block)
      const look = penLook(penType, block.strokeWidth, block.inkColor)
      const sliced = slicePenStrokes(layout.strokes, revealed, penType, look.width)
      if (!activePenTip && sliced.penTip && !isPaused) {
        const [ox, oy] = block.kind === 'drawing' || block.floating ? [block.x, block.y] : [0, 0]
        activePenTip = [ox + sliced.penTip[0], oy + sliced.penTip[1]]
        activePenColor = block.inkColor
      }
      return [block.id, { block, sliced, look }] as const
    })
  )

  const selected =
    blocks.find((b): b is DrawingBlock | HandwritingBlock => (b.kind === 'drawing' || (b.kind === 'handwriting' && Boolean(b.floating))) && b.id === selectedBlockId) ??
    null
  const selectedBox = selected
    ? selected.kind === 'drawing'
      ? { x: selected.x, y: selected.y, w: selected.width, h: selected.height, label: `Doodle: ${selected.prompt}`, actionLabel: 'Redraw doodle' }
      : {
          x: selected.x,
          y: selected.y,
          w: Math.max(120, selected.width || NOTE_DEFAULT_W),
          h: Math.max(52, layouts[selected.id]?.height ?? NOTE_DEFAULT_H),
          label: 'Text note',
          actionLabel: 'Rewrite note',
        }
    : null
  const interactive = !readOnly && tool === 'select'
  const pageList = Array.from({ length: pageCount }, (_, k) => k)
  const isPortrait = template.orientation === 'portrait'

  const zoomPct = Math.round(zoom * 100)
  const frameWidth = !readOnly && fitWidth ? `${Math.round(fitWidth * zoom)}px` : undefined

  const handleScrollPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (readOnly || e.pointerType !== 'mouse') return
    const canLeftPan = interactive && e.button === 0
    const canMidPan = e.button === 1
    if (!canLeftPan && !canMidPan) return
    const tgt = e.target as Element | null
    if (tgt?.closest('.block-hit, .block-handle, .selection-bar, button')) return
    if (canMidPan) e.preventDefault()
    const el = scrollRef.current
    if (!el) return
    panRef.current = {
      pointerId: e.pointerId,
      startX: e.clientX,
      startY: e.clientY,
      origLeft: el.scrollLeft,
      origTop: el.scrollTop,
      moved: false,
    }
  }

  const handleScrollPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== e.pointerId) return
    const dx = e.clientX - pan.startX
    const dy = e.clientY - pan.startY
    if (!pan.moved && Math.hypot(dx, dy) < 4) return
    if (!pan.moved) {
      pan.moved = true
      try {
        e.currentTarget.setPointerCapture(e.pointerId)
      } catch {
        // Ignore if pointer already released
      }
      setIsPanning(true)
    }
    const el = scrollRef.current
    if (!el) return
    el.scrollLeft = pan.origLeft - dx
    el.scrollTop = pan.origTop - dy
  }

  const finishPan = (e: React.PointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    if (!pan || pan.pointerId !== e.pointerId) return
    if (pan.moved) {
      justPannedRef.current = true
      window.setTimeout(() => {
        justPannedRef.current = false
      }, 0)
    }
    try {
      if (e.currentTarget.hasPointerCapture?.(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId)
    } catch {
      // Ignore if capture was already released
    }
    panRef.current = null
    setIsPanning(false)
  }

  return (
    <div className="sheet-stage" data-readonly={readOnly || undefined}>
      <div className="sheet-viewport">
        <div
          className="sheet-scroll"
          ref={scrollRef}
          data-pannable={interactive || undefined}
          data-panning={isPanning || undefined}
          onPointerDown={handleScrollPointerDown}
          onPointerMove={handleScrollPointerMove}
          onPointerUp={finishPan}
          onPointerCancel={finishPan}
          onClickCapture={(e) => {
            if (justPannedRef.current) {
              justPannedRef.current = false
              e.stopPropagation()
              e.preventDefault()
            }
          }}
        >
          <div
            className="sheet-frame"
            ref={frameRef}
            data-orientation={template.orientation}
            style={{ aspectRatio: `${W} / ${tallH}`, width: frameWidth }}
          >
          {/* Page shadows as plain boxes behind the SVG (cheaper than filtering the live sheet). */}
          {pageList.map((k) => (
            <span
              key={k}
              className="sheet-page-shadow"
              aria-hidden="true"
              style={{ top: `${(pageTop(k, template) / tallH) * 100}%`, height: `${(H / tallH) * 100}%` }}
            />
          ))}
          <svg
            ref={svgRef}
            className={`letter-svg${dropBox ? ' is-drop-target' : ''}`}
            viewBox={`0 0 ${W} ${tallH}`}
            role="img"
            aria-label={`Handwritten letter, ${pageCount} page${pageCount === 1 ? '' : 's'}`}
            data-tool={readOnly ? undefined : tool}
            onDragOver={handleDragOver}
            onDragLeave={() => setDropBox(null)}
            onDrop={handleDrop}
            onPointerDown={handleToolPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              moveEraserCursor(0, 0, false)
              handlePointerUp()
            }}
            onClick={(e) => {
              if (!interactive) return
              if (e.target === e.currentTarget || (e.target as Element).closest('[data-paper-bg="true"]')) onSelectBlock?.(null)
            }}
          >
            <PaperDefs />
            {pageList.map((k) => (
              <PaperPage
                key={k}
                template={template}
                top={pageTop(k, template)}
                waxSeal={k === pageCount - 1 && showWaxSeal && Boolean(template.supportsWaxSeal)}
                stamp={k === pageCount - 1 && showStamp && Boolean(template.supportsStamp)}
              />
            ))}

            {/* Blocks in layer order: handwriting (reading order), then doodles and freehand on top. */}
            {allBlocks.map((b) => {
              if (b.hidden) return null
              if (b.kind === 'freehand') {
                const fbLook = penLook(b.penType, b.strokeWidth, b.inkColor)
                return (
                  <g key={b.id} data-block-layer="true" {...penGroupAttrs(fbLook)} pointerEvents="none">
                    {b.strokes.map((st, i) => (
                      <path key={i} d={penStrokePath(flatToPolyline(st), b.penType, fbLook.width, i)} />
                    ))}
                  </g>
                )
              }
              const r = rendered.get(b.id)
              if (!r) return null
              const { sliced, look } = r

              if (b.kind === 'handwriting' && !b.floating) {
                const boxes = pages.blocks[b.id]?.boxes ?? []
                const waiting = sliced.paths.length === 0 && boxes[0]
                return (
                  <g key={b.id} data-block-layer="true">
                    {interactive &&
                      onFocusParagraph &&
                      boxes.map((box, i) => (
                        <rect
                          key={i}
                          data-ui-only="true"
                          className="text-hit"
                          x={box.x - 8}
                          y={box.y}
                          width={box.w + 16}
                          height={box.h}
                          fill="transparent"
                          onClick={() => onFocusParagraph(b.id)}
                        />
                      ))}
                    {waiting && (b.status === 'error' || !readOnly) && (
                      <text data-ui-only="true" className="sheet-wait" x={boxes[0].x} y={boxes[0].y + boxes[0].h * 0.7} pointerEvents="none">
                        {b.status === 'error' ? `Couldn't write this paragraph: ${b.error || 'failed'}` : b.status === 'generating' ? 'Writing…' : 'Waiting for the pen…'}
                      </text>
                    )}
                    <g {...penGroupAttrs(look)} pointerEvents="none">
                      {sliced.paths.map((d, i) => (
                        <path key={i} d={d} />
                      ))}
                    </g>
                  </g>
                )
              }

              const isNote = b.kind === 'handwriting' && Boolean(b.floating)
              const bw = isNote ? Math.max(120, b.width || NOTE_DEFAULT_W) : (b as DrawingBlock).width
              const bh = isNote ? Math.max(52, layouts[b.id]?.height ?? NOTE_DEFAULT_H) : (b as DrawingBlock).height
              const isSelected = b.id === selectedBlockId
              return (
                <g
                  key={b.id}
                  data-block-layer="true"
                  transform={`translate(${b.x}, ${b.y})`}
                  pointerEvents={interactive ? undefined : 'none'}
                >
                  {!readOnly && (
                    <rect
                      data-ui-only="true"
                      x={-8}
                      y={-8}
                      width={bw + 16}
                      height={bh + 16}
                      className={`block-hit${isSelected ? ' is-selected' : ''}`}
                      fill="transparent"
                      onPointerDown={(e) => {
                        if (e.button > 0) return
                        e.stopPropagation()
                        onSelectBlock?.(b.id)
                        const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                        dragRef.current = { kind: 'move', blockId: b.id, startX: sx, startY: sy, origX: b.x, origY: b.y, width: bw, height: bh }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation()
                        onEditBlock?.(b.id)
                      }}
                    />
                  )}

                  {sliced.paths.length === 0 && !readOnly && (
                    <g data-ui-only="true" pointerEvents="none">
                      <rect className="sheet-doodle-wait" x={0} y={0} width={bw} height={bh} rx={8} />
                      <text className="sheet-wait" x={bw / 2} y={bh / 2} textAnchor="middle">
                        {isNote
                          ? b.status === 'error'
                            ? 'Couldn’t write note'
                            : b.status === 'generating'
                              ? 'Writing note…'
                              : `Note: “${b.text.slice(0, 18)}”`
                          : b.status === 'error'
                            ? 'Couldn’t draw this'
                            : b.status === 'generating'
                              ? 'Sketching…'
                              : `Drawing “${(b as DrawingBlock).prompt}”`}
                      </text>
                    </g>
                  )}

                  <g {...penGroupAttrs(look)} pointerEvents="none">
                    {sliced.paths.map((d, i) => (
                      <path key={i} d={d} />
                    ))}
                  </g>

                  {isSelected && (
                    <g data-ui-only="true">
                      {([0, 1] as const).flatMap((hy) =>
                        ([0, 1] as const).map((hx) => (
                          <rect
                            key={`${hx}${hy}`}
                            className="block-handle"
                            x={-8 + hx * (bw + 16) - HANDLE / 2}
                            y={-8 + hy * (bh + 16) - HANDLE / 2}
                            width={HANDLE}
                            height={HANDLE}
                            style={{ cursor: isNote ? 'ew-resize' : hx === hy ? 'nwse-resize' : 'nesw-resize' }}
                            onPointerDown={(e) => {
                              if (e.button > 0) return
                              e.stopPropagation()
                              const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                              dragRef.current = {
                                kind: 'resize',
                                blockId: b.id,
                                hx,
                                hy,
                                startX: sx,
                                startY: sy,
                                origX: b.x,
                                origY: b.y,
                                origW: bw,
                                origH: bh,
                                lockHeight: isNote,
                              }
                            }}
                          />
                        ))
                      )}
                    </g>
                  )}
                </g>
              )
            })}

            {tool === 'pen' && drawing && (
              <g data-ui-only="true" {...penGroupAttrs(previewLook)} pointerEvents="none">
                <path ref={draftPathRef} />
              </g>
            )}

            {dropBox && (
              <rect
                data-ui-only="true"
                className="sheet-drop"
                x={dropBox.x}
                y={dropBox.y}
                width={dropBox.w}
                height={dropBox.h}
                rx={8}
                pointerEvents="none"
              />
            )}

            {tool === 'eraser' && drawing && (
              <circle
                ref={eraserCursorRef}
                data-ui-only="true"
                className="eraser-cursor"
                r={ERASER_RADIUS}
                pointerEvents="none"
                style={{ visibility: 'hidden' }}
              />
            )}

            {/* Live fountain-pen nib at the writing tip */}
            {activePenTip && (
              <g data-ui-only="true" transform={`translate(${activePenTip[0]}, ${activePenTip[1]})`} pointerEvents="none">
                <circle cx={0} cy={0} r={3} fill={activePenColor} opacity={0.35} />
                <g transform="rotate(28)">
                  <path d="M0 0 L-7 -20 L0 -32 L7 -20 Z" fill="#D4AF6A" stroke="#4B3717" strokeWidth={1.2} strokeLinejoin="round" />
                  <line x1={0} y1={0} x2={0} y2={-16} stroke="#4B3717" strokeWidth={1} />
                  <circle cx={0} cy={-16} r={1.8} fill="#4B3717" />
                  <rect x={-5} y={-52} width={10} height={21} rx={2} fill="#1E293B" />
                </g>
              </g>
            )}
          </svg>

          {pageList.map((k) => (
            <span
              key={k}
              className="sheet-page-label"
              style={{ top: `${((pageTop(k, template) + H) / tallH) * 100}%` }}
              aria-hidden={readOnly || undefined}
            >
              Page {k + 1} of {pageCount}
            </span>
          ))}

          {selected && selectedBox && interactive && (
            <div
              className="selection-bar"
              role="toolbar"
              aria-label={selectedBox.label}
              style={{
                left: `${((selectedBox.x + selectedBox.w / 2) / W) * 100}%`,
                top: `${((selectedBox.y + selectedBox.h + 16) / tallH) * 100}%`,
              }}
            >
              <button type="button" className="mini-btn" onClick={() => onEditBlock?.(selected.id)}>
                <Pencil size={14} aria-hidden="true" />
                <span>Edit</span>
              </button>
              <button type="button" className="mini-btn" onClick={() => onRedrawBlock?.(selected.id)} title={selectedBox.actionLabel}>
                <RotateCw size={14} aria-hidden="true" />
                <span>Redraw</span>
              </button>
              <span className="selection-sep" aria-hidden="true" />
              <button
                type="button"
                className="mini-btn is-danger"
                aria-label={`Delete ${selectedBox.label.toLowerCase()}`}
                title={`Delete ${selectedBox.label.toLowerCase()}`}
                onClick={() => onDeleteBlock?.(selected.id)}
              >
                <Trash2 size={14} aria-hidden="true" />
              </button>
            </div>
          )}
          </div>
        </div>
        {!readOnly && (
          <div className="sheet-zoom" role="group" aria-label="Paper zoom">
            <button
              type="button"
              className="sheet-zoom-btn"
              aria-label="Zoom out"
              title="Zoom out (Ctrl −)"
              disabled={zoom <= MIN_ZOOM + 0.01}
              onClick={() => stepZoom(-1)}
            >
              <Minus size={14} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="sheet-zoom-pct"
              aria-label={`Zoom ${zoomPct}%, reset to fit`}
              title="Reset zoom to fit (Ctrl 0)"
              onClick={() => applyZoom(1)}
            >
              {zoomPct}%
            </button>
            <button
              type="button"
              className="sheet-zoom-btn"
              aria-label="Zoom in"
              title="Zoom in (Ctrl +)"
              disabled={zoom >= MAX_ZOOM - 0.01}
              onClick={() => stepZoom(1)}
            >
              <Plus size={14} aria-hidden="true" />
            </button>
          </div>
        )}
      </div>

      {!readOnly && (
        <nav className="sheet-rail" aria-label="Pages">
          {pageList.map((k) => (
            <button
              key={k}
              type="button"
              className="sheet-thumb"
              aria-current={k === currentPage ? 'page' : undefined}
              aria-label={`Page ${k + 1}`}
              onClick={() => scrollToPage(k)}
            >
              <svg viewBox={`0 0 ${W} ${H}`} data-orientation={isPortrait ? 'portrait' : 'landscape'} aria-hidden="true">
                <rect width={W} height={H} fill={template.paperColor} />
                {pages.lines
                  .filter((l) => l.page === k)
                  .map((l, i) => (
                    <rect key={i} className="sheet-thumb-line" x={l.x} y={l.y + 8} width={l.w} height={10} rx={5} />
                  ))}
                {blocks
                  .filter((b): b is DrawingBlock => b.kind === 'drawing' && pageAt(b.y + b.height / 2, template) === k)
                  .map((b) => (
                    <rect key={b.id} className="sheet-thumb-doodle" x={b.x} y={b.y - pageTop(k, template)} width={b.width} height={b.height} rx={16} />
                  ))}
              </svg>
              <span className="sheet-thumb-num">{k + 1}</span>
            </button>
          ))}
        </nav>
      )}
    </div>
  )
}

/** Filters and gradients shared by every page (and kept in exports so pen textures travel along). */
function PaperDefs() {
  return (
    <defs>
      <filter id="paperGrain" x="0%" y="0%" width="100%" height="100%">
        <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" result="noise" />
        <feColorMatrix type="saturate" values="0" in="noise" result="gray" />
        <feComponentTransfer in="gray" result="soft">
          <feFuncA type="linear" slope="0.045" />
        </feComponentTransfer>
      </filter>
      <radialGradient id="parchmentVignette" cx="50%" cy="48%" r="65%">
        <stop offset="65%" stopColor="#F2E8D2" stopOpacity="0" />
        <stop offset="100%" stopColor="#C9B289" stopOpacity="0.28" />
      </radialGradient>
      <filter id={PEN_FILTER_IDS.crayon} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="0.8" numOctaves="2" seed="4" result="rough" />
        <feDisplacementMap in="SourceGraphic" in2="rough" scale="2.4" xChannelSelector="R" yChannelSelector="G" result="wobble" />
        <feTurbulence type="fractalNoise" baseFrequency="1.6" numOctaves="1" seed="9" result="speck" />
        <feColorMatrix in="speck" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.6 0 0 0 -0.55" result="wax" />
        <feComposite in="wobble" in2="wax" operator="in" />
      </filter>
      <filter id={PEN_FILTER_IDS.pencil} x="-10%" y="-10%" width="120%" height="120%">
        <feTurbulence type="fractalNoise" baseFrequency="2.2" numOctaves="1" seed="7" result="grain" />
        <feColorMatrix in="grain" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  2.4 0 0 0 -0.3" result="tooth" />
        <feComposite in="SourceGraphic" in2="tooth" operator="in" />
      </filter>
      <linearGradient id="waxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="#A63434" />
        <stop offset="55%" stopColor="#852121" />
        <stop offset="100%" stopColor="#5D1313" />
      </linearGradient>
    </defs>
  )
}

/** One sheet of paper at sheet y = `top`: base colour, the template's trim, and the seal/stamp on the last page. */
function PaperPage({ template: t, top, waxSeal, stamp }: { template: PaperTemplate; top: number; waxSeal: boolean; stamp: boolean }) {
  const W = t.width
  const H = t.height
  const ruled = useMemo(() => {
    if (t.id !== 'lined-notebook') return []
    const out: number[] = []
    for (let y = 78; y < H - 44; y += t.lineSpacing ?? 34) out.push(y)
    return out
  }, [t, H])
  const stripes = useMemo(() => {
    if (t.id !== 'postcard-airmail') return []
    const out: Array<{ x: number; y: number; color: string }> = []
    for (let x = 14, i = 0; x < W - 28; x += 36, i++) {
      const color = i % 2 === 0 ? '#C43E35' : '#264785'
      out.push({ x, y: 12, color }, { x, y: H - 20, color })
    }
    return out
  }, [t, W, H])
  const mx = t.marginX ?? 88

  return (
    <g data-paper-bg="true" transform={`translate(0, ${top})`}>
      <rect x={0} y={0} width={W} height={H} fill={t.paperColor} />
      {(t.id === 'cream-cotton' || t.id === 'vintage-parchment') && (
        <rect x={0} y={0} width={W} height={H} filter="url(#paperGrain)" opacity={0.75} pointerEvents="none" />
      )}
      {t.id === 'cream-cotton' && <rect x={26} y={26} width={W - 52} height={H - 52} fill="none" stroke="#E7DFCD" strokeWidth={1} />}
      {t.id === 'lined-notebook' && (
        <g>
          {ruled.map((y) => (
            <line key={y} x1={28} x2={W - 28} y1={y} y2={y} stroke="#D3DFEE" strokeWidth={1.1} />
          ))}
          <line x1={mx} x2={mx} y1={0} y2={H} stroke="#DF8B85" strokeWidth={1.25} />
          <line x1={mx + 4} x2={mx + 4} y1={0} y2={H} stroke="#DF8B85" strokeWidth={0.75} opacity={0.6} />
          {[180, 520, 860].map((cy) => (
            <circle key={cy} cx={36} cy={cy} r={10} fill="#E5E8EE" stroke="#CFD5E0" strokeWidth={1} />
          ))}
        </g>
      )}
      {t.id === 'vintage-parchment' && (
        <g>
          <rect x={0} y={0} width={W} height={H} fill="url(#parchmentVignette)" />
          <rect x={24} y={24} width={W - 48} height={H - 48} fill="none" stroke="#BA9F74" strokeWidth={1.4} />
          <rect x={32} y={32} width={W - 64} height={H - 64} fill="none" stroke="#CBB692" strokeWidth={0.8} />
        </g>
      )}
      {t.id === 'postcard-airmail' && (
        <g>
          {stripes.map((s, i) => (
            <rect key={i} x={s.x} y={s.y} width={20} height={8} rx={1} fill={s.color} opacity={0.85} />
          ))}
          <line x1={535} x2={535} y1={56} y2={H - 56} stroke="#D4D8E1" strokeWidth={1.4} />
          {[275, 345, 415, 485].map((y) => (
            <line key={y} x1={575} x2={W - 56} y1={y} y2={y} stroke="#D8DCE4" strokeWidth={1.2} />
          ))}
        </g>
      )}
      {stamp && (
        <g transform={`translate(${W - 128}, 46)`} opacity={0.9}>
          <rect x={0} y={0} width={84} height={98} rx={2} fill="#F9F6EE" stroke="#C3B79E" strokeWidth={1.3} strokeDasharray="4 3" />
          <rect x={8} y={8} width={68} height={82} fill="none" stroke="#9B4D45" strokeWidth={1} />
          <path d="M22 52 Q42 26 62 52 M30 62 L54 62" fill="none" stroke="#264785" strokeWidth={1.6} strokeLinecap="round" />
          <text x={42} y={24} textAnchor="middle" fontSize={8.5} fontFamily="Inter, system-ui, sans-serif" fontWeight={600} fill="#9B4D45" letterSpacing={1}>
            AIR MAIL
          </text>
          <text x={42} y={80} textAnchor="middle" fontSize={8} fontFamily="Georgia, serif" fill="#4A5568">
            PEN POST
          </text>
        </g>
      )}
      {waxSeal && (
        <g transform={`translate(${W - 118}, ${H - 118})`}>
          <circle cx={40} cy={40} r={34} fill="url(#waxGrad)" opacity={0.94} />
          <circle cx={40} cy={40} r={28} fill="none" stroke="#C96B6B" strokeWidth={1} opacity={0.55} />
          <circle cx={40} cy={40} r={22} fill="none" stroke="#530E0E" strokeWidth={1.2} opacity={0.65} />
          <path d="M40 24 L47 41 L40 55 L33 41 Z" fill="none" stroke="#F2D7D7" strokeWidth={1.6} strokeLinejoin="round" />
          <circle cx={40} cy={38} r={2.1} fill="#F2D7D7" />
        </g>
      )}
    </g>
  )
}
