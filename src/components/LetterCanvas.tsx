import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ClipboardCopy,
  ClipboardPaste,
  Copy,
  Crop,
  ImagePlus,
  Maximize2,
  Minus,
  Pencil,
  Plus,
  BringToFront,
  RotateCcw,
  RotateCw,
  SendToBack,
  Sparkles,
  Trash2,
  Type,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { DrawingBlock, EditorTool, HandwritingBlock, ImageBlock, LetterBlock, PaperTemplate, PenType, PlaybackSpeed } from '../types/letter'
import { LINE_HEIGHT_UNITS, flatToPolyline, layoutDrawingBlock, layoutHandwritingBlock, leadingIndentSpaces, type StrokePolyline } from '../utils/strokeLayout'
import { FREEHAND_WIDTH, pushIfFar, simplifyStroke } from '../utils/freehand'
import { PEN_FILTER_IDS, penGroupAttrs, penLook, penStrokePath, resolvePenType } from '../utils/penTypes'
import { PAGE_GAP, clampToPage, pageAt, pageTop, sheetHeight, type Pagination } from '../utils/paginate'
import {
  DEFAULT_IMAGE_CROP,
  applyCropPanDelta,
  applyEdgeCropDelta,
  getCroppedAspect,
  hasImageCrop,
  normalizeImageCrop,
  snapAngle,
  tiltedBox,
  type ImageCrop,
  type LayerRowItem,
  type SelectItem,
} from '../utils/canvasOverlays'
import { LayersPopover } from './ui/LayersPopover'
import { MultiSelectActions, useMultiSelect } from './ui/MultiSelect'
import { BarIcon, ItemQuick, ItemStyle, ItemTools, SheetPanel, usePhone } from './ui/Dock'
import { PageActions, PagePill, usePageSwipe } from './ui/PageSwipe'

/** dataTransfer types accepted on page drop: AI doodles and free-placed handwritten notes. */
export const DOODLE_DRAG_TYPE = 'application/x-drawgpt-doodle'
export const TEXT_NOTE_DRAG_TYPE = 'application/x-drawgpt-textnote'
const DOODLE_SIZE = 200
const NOTE_DEFAULT_W = 280
const NOTE_DEFAULT_H = 88

interface LetterCanvasProps {
  svgRef: React.RefObject<SVGSVGElement>
  template: PaperTemplate
  customPaperUrl?: string | null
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
  onAnimatingChange?: (animating: boolean) => void
  /** Recipient view: no editing, no rail, no page tracking. */
  readOnly?: boolean
  onSelectBlock?: (id: string | null) => void
  onUpdateBlockPosition?: (id: string, x: number, y: number) => void
  onUpdateBlockSize?: (id: string, width: number, height?: number) => void
  onUpdateBlockRotation?: (id: string, rotation: number) => void
  onBlockTransformStart?: () => void
  /** Doodle, text note, or image file dropped/requested on the sheet, already kept inside one page. */
  onDropDoodle?: (x: number, y: number) => void
  onDropTextNote?: (x: number, y: number) => void
  onDropImageFile?: (file: File, x: number, y: number) => void
  onRequestAddImage?: (x: number, y: number) => void
  /** Selected doodle's toolbar. */
  onEditBlock?: (id: string) => void
  onReplaceImage?: (id: string) => void
  onRedrawBlock?: (id: string) => void
  onDeleteBlock?: (id: string) => void
  onDuplicateBlock?: (id: string) => void
  onReorderBlock?: (id: string, to: 'front' | 'back' | 'up' | 'down') => void
  onReorderLayer?: (fromId: string, toIndex: number) => void
  onToggleBlockHidden?: (id: string) => void
  onUpdateImageOpacity?: (id: string, opacity: number) => void
  onUpdateImage?: (id: string, patch: Partial<ImageBlock>) => void
  letterOffset?: { x: number; y: number; groupId?: string }
  onUpdateLetterOffset?: (offset: { x: number; y: number }) => void
  /** Several items at once; '__handwriting__' is the letter itself. Moves get the distance from the start, in sheet units. */
  onStartMoveItems?: (ids: string[]) => (dx: number, dy: number) => void
  onGroupItems?: (ids: string[], groupId: string | undefined) => void
  onDuplicateItems?: (ids: string[]) => string[]
  onDeleteItems?: (ids: string[]) => void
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
  hasCopiedPage?: boolean
  onAddPage?: (afterPage?: number) => void
  onDuplicatePage?: (pageIndex: number) => void
  onCopyPage?: (pageIndex: number) => void
  onPastePage?: (afterPage: number) => void
  onReorderPage?: (fromPage: number, toPage: number) => void
  onDeletePage?: (pageIndex: number) => void
  /** Scroll to a page; bump `nonce` to repeat the same page. */
  scrollRequest?: { page: number; nonce: number }
  /** Phones: the page thumbnails open in the Dock's sheet. */
  pagesOpen?: boolean
  onPagesOpen?: (open: boolean) => void
}

const ERASER_RADIUS = 10
const HANDLE = 14
const MIN_ZOOM = 0.5
const MAX_ZOOM = 2.5
const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 2.5]
const PAGE_DRAG_TYPE = 'application/x-tackii-page'
const prefersReducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

type DragSession =
  | {
      kind: 'move'
      blockId: string
      startX: number
      startY: number
      origX: number
      origY: number
      width: number
      height: number
      boxOffX?: number
      boxOffY?: number
      pushed?: boolean
    }
  | {
      kind: 'move-main'
      startX: number
      startY: number
      origX: number
      origY: number
      minX: number
      minY: number
      maxX: number
      maxY: number
      pushed?: boolean
    }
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
      aspectRatio?: number
      pushed?: boolean
    }
  | {
      kind: 'crop-edge'
      blockId: string
      edge: 'n' | 's' | 'e' | 'w'
      startX: number
      startY: number
      origX: number
      origY: number
      origW: number
      origH: number
      origCrop: ImageCrop
      rotDeg: number
      pushed?: boolean
    }
  | {
      kind: 'crop-pan'
      blockId: string
      startX: number
      startY: number
      boxW: number
      boxH: number
      origCrop: ImageCrop
      rotDeg: number
      pushed?: boolean
    }
  | { kind: 'rotate'; blockId: string; cx: number; cy: number; pushed?: boolean }

interface BlockLayout {
  strokes: StrokePolyline[]
  totalPoints: number
  height?: number
}

type ContextMenuState =
  | { x: number; y: number; kind: 'block'; blockId: string; blockKind: 'drawing' | 'note' | 'image' }
  | { x: number; y: number; kind: 'canvas'; sx: number; sy: number }
  | { x: number; y: number; kind: 'page'; pageIndex: number }

const EMPTY: BlockLayout = { strokes: [], totalPoints: 0 }
const EMPTY_PATHS: string[] = []
const DEFAULT_LETTER_OFFSET: { x: number; y: number; groupId?: string } = { x: 0, y: 0 }

function measureTightStrokesRect(
  strokes: StrokePolyline[],
  pad = 6
): { x: number; y: number; w: number; h: number } | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const st of strokes) {
    for (const [px, py] of st) {
      if (px < minX) minX = px
      if (py < minY) minY = py
      if (px > maxX) maxX = px
      if (py > maxY) maxY = py
    }
  }
  if (!Number.isFinite(minX)) return null
  return {
    x: minX - pad,
    y: minY - pad,
    w: Math.max(28, maxX - minX + pad * 2),
    h: Math.max(20, maxY - minY + pad * 2),
  }
}

function getNoteVisualBox(
  b: HandwritingBlock,
  layout?: BlockLayout
): { localX: number; localY: number; w: number; h: number } {
  const tight = layout ? measureTightStrokesRect(layout.strokes, 6) : null
  if (tight) return { localX: tight.x, localY: tight.y, w: tight.w, h: tight.h }
  return {
    localX: 0,
    localY: 0,
    w: Math.max(120, b.width || NOTE_DEFAULT_W),
    h: Math.max(52, layout?.height ?? NOTE_DEFAULT_H),
  }
}

/**
 * The letter as a stack of pages in one SVG ("tall sheet", see utils/paginate). Handwriting comes
 * from the pagination and is written block by block, page after page; doodles can be dragged and
 * resized inside a page; freehand pen/eraser only while Draw is on.
 */
export const LetterCanvas = React.memo<LetterCanvasProps>(({
  svgRef,
  template,
  customPaperUrl = null,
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
  onUpdateBlockRotation,
  onBlockTransformStart,
  onDropDoodle,
  onDropTextNote,
  onDropImageFile,
  onRequestAddImage,
  onEditBlock,
  onReplaceImage,
  onRedrawBlock,
  onDeleteBlock,
  onDuplicateBlock,
  onReorderBlock,
  onReorderLayer,
  onToggleBlockHidden,
  onUpdateImageOpacity,
  onUpdateImage,
  letterOffset = DEFAULT_LETTER_OFFSET,
  onUpdateLetterOffset,
  onStartMoveItems,
  onGroupItems,
  onDuplicateItems,
  onDeleteItems,
  onFocusParagraph,
  tool = 'select',
  onAddFreehandStroke,
  onEraseAt,
  activeInk = '#22358C',
  activePenType = 'gel',
  onPageChange,
  hasCopiedPage = false,
  onAddPage,
  onDuplicatePage,
  onCopyPage,
  onPastePage,
  onReorderPage,
  onDeletePage,
  scrollRequest,
  pagesOpen = false,
  onPagesOpen,
}) => {
  const W = template.width
  const H = template.height
  const pageCount = pages.pageCount
  const onePage = usePhone() && !readOnly
  const tallH = sheetHeight(pageCount, template)

  // Generated blocks drive the reveal animation; freehand strokes and uploaded images render statically.
  const blocks = useMemo(
    () => allBlocks.filter((b): b is HandwritingBlock | DrawingBlock => (b.kind === 'handwriting' || b.kind === 'drawing') && !b.hidden),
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
  const [ctxMenu, setCtxMenu] = useState<ContextMenuState | null>(null)
  const ctxMenuRef = useRef<HTMLDivElement>(null)
  const [dragPage, setDragPage] = useState<number | null>(null)
  const [pageDrop, setPageDrop] = useState<{ page: number; pos: 'before' | 'after' } | null>(null)
  const [dropBox, setDropBox] = useState<{ x: number; y: number; w: number; h: number } | null>(null)
  const [, setTick] = useState(0)
  const revealedRef = useRef<Record<string, number>>({})
  const prevTotalRef = useRef<Record<string, number>>({})
  const prevRedrawNonceRef = useRef<Record<string, number>>({})
  const dragRef = useRef<DragSession | null>(null)
  const [snapGuides, setSnapGuides] = useState<{ x: number | null; y: number | null; pageTop: number }>({
    x: null,
    y: null,
    pageTop: 0,
  })
  const [rotatingDeg, setRotatingDeg] = useState<number | null>(null)
  const [croppingBlockId, setCroppingBlockId] = useState<string | null>(null)
  const wasAnimatingRef = useRef(false)

  useEffect(() => {
    if (croppingBlockId && selectedBlockId !== croppingBlockId) {
      setCroppingBlockId(null)
    }
  }, [selectedBlockId, croppingBlockId])

  useEffect(() => {
    if (!croppingBlockId) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter') {
        setCroppingBlockId(null)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [croppingBlockId])
  const currentPageRef = useRef(0)
  const [currentPage, setCurrentPage] = useState(0)

  // Flowing handwriting uses paginated sheet coords; floating notes and doodles lay out inside their own box.
  const layouts = useMemo(() => {
    const map: Record<string, BlockLayout> = {}
    for (const b of blocks) {
      map[b.id] =
        b.kind === 'handwriting'
          ? b.floating
            ? layoutHandwritingBlock(b.items, Math.max(120, b.width || NOTE_DEFAULT_W), b.scale, b.text.split('\n').map(leadingIndentSpaces))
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
          let budget = Math.max(580, totalWaiting / 1.15) * speed * dt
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
        onAnimatingChange?.(stillAnimating)
      }
      if (changed) setTick((t) => t + 1)
      if (stillAnimating || blocks.some((b) => b.status === 'generating' || b.status === 'queued')) {
        rafId = requestAnimationFrame(step)
      }
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [blocks, layouts, isPaused, speed, onAnimatingChange, replayAllNonce])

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
      const cs = getComputedStyle(el)
      setFitWidth(Math.max(280, Math.min(el.clientWidth - parseFloat(cs.paddingLeft) - parseFloat(cs.paddingRight), maxW)))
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

  // Close right-click context menu on Escape, outside click, or scroll.
  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onPointerDown = (e: PointerEvent) => {
      if (!ctxMenuRef.current?.contains(e.target as Node)) close()
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') close()
    }
    const el = scrollRef.current
    window.addEventListener('pointerdown', onPointerDown, true)
    window.addEventListener('keydown', onKeyDown)
    el?.addEventListener('scroll', close, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true)
      window.removeEventListener('keydown', onKeyDown)
      el?.removeEventListener('scroll', close)
    }
  }, [ctxMenu])

  const clampMenuPos = (clientX: number, clientY: number) => ({
    x: Math.max(8, Math.min(clientX, window.innerWidth - 220)),
    y: Math.max(8, Math.min(clientY, window.innerHeight - 295)),
  })

  // Which page is in view: the one under the middle of the scroll viewport.
  useEffect(() => {
    const el = scrollRef.current
    if (!el || readOnly || onePage) return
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
  }, [pageCount, tallH, template, readOnly, onPageChange, zoom, fitWidth, onePage])

  // Phones show one page at a time, side by side.
  const showPage = (k: number) => {
    currentPageRef.current = k
    setCurrentPage(k)
    onPageChange?.(k)
    scrollRef.current?.scrollTo({ top: 0 })
  }
  const slideToPage = usePageSwipe({
    scrollRef,
    frameRef,
    index: currentPage,
    count: pageCount,
    zoom,
    drawing: tool === 'pen' || tool === 'eraser' || readOnly,
    onGo: showPage,
    preview: (k) => {
      const copy = svgRef.current?.cloneNode(true) as SVGSVGElement | undefined
      if (!copy) return null
      copy.querySelectorAll('[data-ui-only]').forEach((el) => el.remove())
      copy.setAttribute('viewBox', `0 ${pageTop(k, template)} ${W} ${H}`)
      copy.setAttribute('class', '')
      return copy as unknown as HTMLElement
    },
  })
  useEffect(() => {
    if (onePage && currentPage >= pageCount) showPage(pageCount - 1)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [onePage, pageCount])
  // An item picked in Layers may be on another page.
  useEffect(() => {
    const block = onePage && blocks.find((b) => b.id === selectedBlockId)
    if (!block || (block.kind === 'handwriting' && !block.floating)) return
    const k = Math.min(pageCount - 1, pageAt(block.y + 30, template))
    if (k !== currentPageRef.current) showPage(k)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedBlockId, onePage])

  const scrollToPage = (k: number) => {
    if (onePage) return slideToPage(k)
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
    const isImageFile = Boolean(onDropImageFile && e.dataTransfer.types.includes('Files'))
    if (readOnly || (!isDoodle && !isNote && !isImageFile)) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    setDropBox(isNote ? dropSpot(sx, sy, NOTE_DEFAULT_W, NOTE_DEFAULT_H) : dropSpot(sx, sy, DOODLE_SIZE, DOODLE_SIZE))
  }

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    const isDoodle = e.dataTransfer.types.includes(DOODLE_DRAG_TYPE)
    const isNote = e.dataTransfer.types.includes(TEXT_NOTE_DRAG_TYPE)
    const imgFile = Array.from(e.dataTransfer.files ?? []).find(
      (f) => f.type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(f.name)
    )
    if (!isDoodle && !isNote && !imgFile) return
    e.preventDefault()
    setDropBox(null)
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    if (imgFile) {
      const spot = dropSpot(sx, sy, DOODLE_SIZE, DOODLE_SIZE)
      onDropImageFile?.(imgFile, spot.x, spot.y)
    } else if (isNote) {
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

  const pressedPaperRef = useRef(false)
  const isPaper = (e: React.SyntheticEvent) =>
    e.target === e.currentTarget || Boolean((e.target as Element).closest('[data-paper-bg="true"]'))

  /** Cuts an item's drawing at the page edge (null when it is fully on the page). Lives in the item's own coordinates. */
  const pageEdgeClip = (id: string, x: number, y: number, box: { x: number; y: number; w: number; h: number }, rot: number) => {
    const cx = box.x + box.w / 2
    const cy = box.y + box.h / 2
    const reach = rot ? Math.hypot(box.w, box.h) / 2 : box.w / 2
    if (x + cx - reach >= 0 && x + cx + reach <= W) return null
    return (
      <clipPath id={`page-edge-${id}`}>
        <rect
          x={0}
          y={pageTop(pageAt(y + cy, template), template)}
          width={W}
          height={H}
          transform={`rotate(${-rot}, ${cx}, ${cy}) translate(${-x}, ${-y})`}
        />
      </clipPath>
    )
  }

  const handlePointerMove = (e: Pick<React.PointerEvent<SVGSVGElement>, 'clientX' | 'clientY' | 'nativeEvent'>) => {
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
    if (drag.kind === 'rotate') {
      const rawDeg = (Math.atan2(sy - drag.cy, sx - drag.cx) * 180) / Math.PI - 90
      const deg = snapAngle(rawDeg)
      setRotatingDeg(deg)
      onUpdateBlockRotation?.(drag.blockId, deg)
      return
    }
    const dx = sx - drag.startX
    const dy = sy - drag.startY
    if (!drag.pushed && Math.hypot(dx, dy) >= 2) {
      drag.pushed = true
      onBlockTransformStart?.()
    }

    if (drag.kind === 'crop-pan') {
      const rad = (drag.rotDeg * Math.PI) / 180
      const ldx = dx * Math.cos(rad) + dy * Math.sin(rad)
      const ldy = -dx * Math.sin(rad) + dy * Math.cos(rad)
      const nextCrop = applyCropPanDelta({
        ldx,
        ldy,
        boxW: drag.boxW,
        boxH: drag.boxH,
        origCrop: drag.origCrop,
      })
      onUpdateImage?.(drag.blockId, { crop: nextCrop })
      return
    }

    if (drag.kind === 'crop-edge') {
      const rad = (drag.rotDeg * Math.PI) / 180
      const cos = Math.cos(rad)
      const sin = Math.sin(rad)
      const ldx = dx * cos + dy * sin
      const ldy = -dx * sin + dy * cos
      const res = applyEdgeCropDelta({
        edge: drag.edge,
        ldx,
        ldy,
        origW: drag.origW,
        origH: drag.origH,
        origCrop: drag.origCrop,
        minSize: 48,
      })
      const worldDx = res.dCenterLocalX * cos - res.dCenterLocalY * sin
      const worldDy = res.dCenterLocalX * sin + res.dCenterLocalY * cos
      const origCx = drag.origX + drag.origW / 2
      const origCy = drag.origY + drag.origH / 2
      const nextX = Math.round(origCx + worldDx - res.nextW / 2)
      const nextY = Math.round(origCy + worldDy - res.nextH / 2)
      onUpdateImage?.(drag.blockId, {
        x: nextX,
        y: nextY,
        width: Math.round(res.nextW),
        height: Math.round(res.nextH),
        crop: res.crop,
      })
      return
    }

    if (drag.kind === 'move-main') {
      const boxW = drag.maxX - drag.minX
      const minOffX = boxW <= W - 24 ? -drag.minX + 12 : -Math.round(W * 0.5)
      const maxOffX = boxW <= W - 24 ? W - drag.maxX - 12 : Math.round(W * 0.5)
      const minOffY = -drag.minY + 12
      const maxOffY = tallH - drag.maxY - 12
      let nextX = Math.round(Math.max(minOffX, Math.min(maxOffX, drag.origX + dx)))
      let nextY = Math.round(Math.max(minOffY, Math.min(maxOffY, drag.origY + dy)))
      const cx = (drag.minX + drag.maxX) / 2 + nextX
      const cy = (drag.minY + drag.maxY) / 2 + nextY
      const pIdx = pageAt(cy, template)
      const pTop = pageTop(pIdx, template)
      const snapX = Math.abs(cx - W / 2) <= 10 ? W / 2 : null
      const snapY = Math.abs(cy - (pTop + H / 2)) <= 10 ? pTop + H / 2 : null
      if (snapX !== null) nextX = Math.round(snapX - (drag.minX + drag.maxX) / 2)
      if (snapY !== null) nextY = Math.round(snapY - (drag.minY + drag.maxY) / 2)
      setSnapGuides({ x: snapX, y: snapY, pageTop: pTop })
      onUpdateLetterOffset?.({ x: nextX, y: nextY })
      return
    }

    if (drag.kind === 'move') {
      const offX = drag.boxOffX ?? 0
      const offY = drag.boxOffY ?? 0
      const minX = 48 - drag.width - offX
      const maxX = W - 48 - offX
      let nextX = Math.round(Math.max(minX, Math.min(maxX, drag.origX + dx)))
      let nextY = clampToPage(drag.origY + offY + dy, drag.height, template, pageCount) - offY
      const pIdx = pageAt(nextY + offY + drag.height / 2, template)
      const pTop = pageTop(pIdx, template)
      const cx = nextX + offX + drag.width / 2
      const cy = nextY + offY + drag.height / 2
      const snapX = Math.abs(cx - W / 2) <= 10 ? W / 2 : null
      const snapY = Math.abs(cy - (pTop + H / 2)) <= 10 ? pTop + H / 2 : null
      if (snapX !== null) nextX = Math.round(snapX - drag.width / 2 - offX)
      if (snapY !== null) nextY = Math.round(snapY - drag.height / 2 - offY)
      setSnapGuides({ x: snapX, y: snapY, pageTop: pTop })
      onUpdateBlockPosition?.(drag.blockId, nextX, nextY)
      return
    }
    // Resize from any corner inside the block's page: the opposite edge stays put.
    const top = pageTop(pageAt(drag.origY + drag.origH / 2, template), template)
    const span = (orig: number, size: number, d: number, far: 0 | 1, min: number, limit: number) => {
      if (far) return [orig, Math.round(Math.max(min, Math.min(Math.max(size, limit - orig - 16), size + d)))]
      const end = orig + size
      const start = Math.round(Math.max(Math.min(orig, 16), Math.min(end - min, orig + d)))
      return [start, end - start]
    }
    if (drag.aspectRatio) {
      const ar = drag.aspectRatio
      const anchorX = drag.hx ? drag.origX : drag.origX + drag.origW
      const anchorY = drag.hy ? drag.origY : drag.origY + drag.origH
      const maxWFromX = Math.max(drag.origW, drag.hx ? W - 16 - anchorX : anchorX - 16)
      const maxHFromY = drag.hy ? top + H - 16 - anchorY : anchorY - (top + 16)
      const minW = Math.max(48, Math.round(48 * ar))
      const maxW = Math.max(minW, Math.min(maxWFromX, maxHFromY * ar))
      const candWx = drag.hx ? drag.origW + dx : drag.origW - dx
      const candHy = drag.hy ? drag.origH + dy : drag.origH - dy
      const candWy = candHy * ar
      const rawW = Math.abs(dx) >= Math.abs(dy * ar) ? candWx : candWy
      const nextW = Math.round(Math.max(minW, Math.min(maxW, rawW)))
      const nextH = Math.max(48, Math.round(nextW / ar))
      const nextX = drag.hx ? drag.origX : drag.origX + drag.origW - nextW
      const nextY = drag.hy ? drag.origY : drag.origY + drag.origH - nextH
      onUpdateBlockSize?.(drag.blockId, nextW, nextH)
      if (!drag.hx || !drag.hy) onUpdateBlockPosition?.(drag.blockId, nextX, nextY)
      return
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

  // A drag keeps going when the mouse leaves the page.
  const dragHandlersRef = useRef({ move: handlePointerMove, up: () => {} })
  useEffect(() => {
    const outside = (e: PointerEvent) => dragRef.current && !svgRef.current?.contains(e.target as Node)
    const onMove = (e: PointerEvent) => {
      if (outside(e)) dragHandlersRef.current.move({ clientX: e.clientX, clientY: e.clientY, nativeEvent: e })
    }
    const onUp = (e: PointerEvent) => {
      if (outside(e)) dragHandlersRef.current.up()
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [])

  const handlePointerUp = () => {
    dragRef.current = null
    setSnapGuides({ x: null, y: null, pageTop: 0 })
    setRotatingDeg(null)
    finishToolStroke()
  }
  dragHandlersRef.current = { move: handlePointerMove, up: handlePointerUp }

  // Cache compiled SVG paths for completed strokes per block so 60fps frames skip rebuilding finished paragraphs.
  const blockPathCache = useMemo(() => {
    const cache = new Map<
      string,
      {
        penType: PenType
        look: ReturnType<typeof penLook>
        strokes: StrokePolyline[]
        fullPaths: string[]
        strokeEnds: number[]
        total: number
      }
    >()
    for (const block of blocks) {
      const layout = layouts[block.id] ?? EMPTY
      const penType = resolvePenType(block)
      const look = penLook(penType, block.strokeWidth, block.inkColor)
      const fullPaths = layout.strokes.map((st, i) => penStrokePath(st, penType, look.width, i))
      const strokeEnds: number[] = []
      let sum = 0
      for (const st of layout.strokes) {
        sum += st.length
        strokeEnds.push(sum)
      }
      cache.set(block.id, { penType, look, strokes: layout.strokes, fullPaths, strokeEnds, total: sum })
    }
    return cache
  }, [blocks, layouts])

  // Rendered slices + the active pen tip
  let activePenTip: [number, number] | null = null
  let activePenColor = template.defaultInk
  const rendered = new Map(
    blocks.map((block) => {
      const cached = blockPathCache.get(block.id)!
      const revealed = speed === 'instant' ? cached.total : (revealedRef.current[block.id] ?? 0)
      const count = Math.max(0, Math.floor(revealed))
      let paths: string[]
      let penTip: [number, number] | null = null
      if (count <= 0 || cached.total === 0) {
        paths = EMPTY_PATHS
      } else if (count >= cached.total) {
        paths = cached.fullPaths
      } else {
        paths = []
        let prevEnd = 0
        for (let i = 0; i < cached.strokeEnds.length; i++) {
          const end = cached.strokeEnds[i]
          if (count >= end) {
            paths.push(cached.fullPaths[i])
            if (count === end) {
              const s = cached.strokes[i]
              if (s.length) penTip = s[s.length - 1]
              break
            }
            prevEnd = end
          } else {
            const take = count - prevEnd
            const part = cached.strokes[i].slice(0, take)
            if (part.length) {
              paths.push(penStrokePath(part, cached.penType, cached.look.width, i))
              penTip = part[part.length - 1]
            }
            break
          }
        }
      }
      const sliced = { paths, penTip }
      if (!activePenTip && sliced.penTip && !isPaused) {
        const [ox, oy] = block.kind === 'drawing' || block.floating ? [block.x, block.y] : [0, 0]
        activePenTip = [ox + sliced.penTip[0], oy + sliced.penTip[1]]
        activePenColor = block.inkColor
      }
      return [block.id, { block, sliced, look: cached.look }] as const
    })
  )

  const mainQueued = allBlocks.filter((b): b is HandwritingBlock => {
    if (b.hidden || b.kind !== 'handwriting' || b.floating || b.status === 'error' || !b.text.trim()) return false
    const r = rendered.get(b.id)
    return Boolean(r && r.sliced.paths.length === 0 && (pages.blocks[b.id]?.boxes.length ?? 0) > 0)
  })
  const activeWritingId = mainQueued.find((b) => b.status === 'generating')?.id ?? mainQueued[0]?.id ?? null

  const mainInkStats = useMemo(() => {
    const perPage = new Map<number, { minX: number; minY: number; maxX: number; maxY: number }>()
    let unionMinX = Infinity
    let unionMinY = Infinity
    let unionMaxX = -Infinity
    let unionMaxY = -Infinity
    let firstId: string | null = null
    const addPt = (px: number, py: number) => {
      if (px < unionMinX) unionMinX = px
      if (py < unionMinY) unionMinY = py
      if (px > unionMaxX) unionMaxX = px
      if (py > unionMaxY) unionMaxY = py
      const pIdx = pageAt(py, template)
      const cur = perPage.get(pIdx)
      if (!cur) perPage.set(pIdx, { minX: px, minY: py, maxX: px, maxY: py })
      else {
        if (px < cur.minX) cur.minX = px
        if (py < cur.minY) cur.minY = py
        if (px > cur.maxX) cur.maxX = px
        if (py > cur.maxY) cur.maxY = py
      }
    }
    for (const b of allBlocks) {
      if (b.hidden || b.kind !== 'handwriting' || b.floating) continue
      if (!firstId) firstId = b.id
      const layout = layouts[b.id]
      if (layout && layout.strokes.length > 0) {
        for (const st of layout.strokes) {
          for (const [px, py] of st) addPt(px, py)
        }
      } else {
        for (const box of pages.blocks[b.id]?.boxes ?? []) {
          addPt(box.x, box.y)
          addPt(box.x + box.w, box.y + box.h)
        }
      }
    }
    if (!Number.isFinite(unionMinX)) return { pageBoxes: [] as Array<{ page: number; x: number; y: number; w: number; h: number }>, union: null as { minX: number; minY: number; maxX: number; maxY: number } | null, firstId }
    const pad = 8
    const pageBoxes = Array.from(perPage.entries())
      .sort(([a], [b]) => a - b)
      .map(([pIdx, b]) => ({
        page: pIdx,
        x: b.minX - pad + letterOffset.x,
        y: b.minY - pad + letterOffset.y,
        w: Math.max(40, b.maxX - b.minX + pad * 2),
        h: Math.max(24, b.maxY - b.minY + pad * 2),
      }))
    return { pageBoxes, union: { minX: unionMinX, minY: unionMinY, maxX: unionMaxX, maxY: unionMaxY }, firstId }
  }, [allBlocks, layouts, letterOffset.x, letterOffset.y, pages.blocks, template])

  const selectedMainHandwriting = selectedBlockId === '__handwriting__' && mainInkStats.union !== null

  const selected =
    allBlocks.find(
      (b): b is DrawingBlock | HandwritingBlock | ImageBlock =>
        !b.hidden && (b.kind === 'drawing' || b.kind === 'image' || (b.kind === 'handwriting' && Boolean(b.floating))) && b.id === selectedBlockId
    ) ?? null
  const selectedBox = selected
    ? selected.kind === 'drawing'
      ? { x: selected.x, y: selected.y, w: selected.width, h: selected.height, label: `Doodle: ${selected.prompt}`, actionLabel: 'Redraw doodle' }
      : selected.kind === 'image'
        ? { x: selected.x, y: selected.y, w: selected.width, h: selected.height, label: `Image: ${selected.name}`, actionLabel: '' }
        : (() => {
            const nb = getNoteVisualBox(selected, layouts[selected.id])
            return {
              x: selected.x + nb.localX,
              y: selected.y + nb.localY,
              w: nb.w,
              h: nb.h,
              label: 'Text note',
              actionLabel: 'Rewrite note',
            }
          })()
    : null
  const interactive = !readOnly && tool === 'select'

  const multi = useMultiSelect({
    scrollRef,
    pageRef: frameRef,
    enabled: interactive && !croppingBlockId,
    getItems: () => {
      const toItem = (id: string, groupId: string | undefined, x: number, y: number, w: number, h: number, rot = 0): SelectItem => ({
        id,
        groupId,
        ...tiltedBox(((x + w / 2) / W) * 100, ((y + h / 2) / tallH) * 100, (w / W) * 100, (h / tallH) * 100, rot, W / tallH),
      })
      const out: SelectItem[] = []
      let letterDone = false
      for (const b of allBlocks) {
        if (b.kind === 'handwriting' && !b.floating) {
          const boxes = mainInkStats.pageBoxes
          if (letterDone || !boxes.length) continue
          letterDone = true
          const x = Math.min(...boxes.map((p) => p.x))
          const y = Math.min(...boxes.map((p) => p.y))
          const right = Math.max(...boxes.map((p) => p.x + p.w))
          const bottom = Math.max(...boxes.map((p) => p.y + p.h))
          out.push(toItem('__handwriting__', letterOffset.groupId, x, y, right - x, bottom - y))
        } else if (b.hidden || b.kind === 'freehand') {
          continue
        } else if (b.kind === 'handwriting') {
          const nb = getNoteVisualBox(b, layouts[b.id])
          out.push(toItem(b.id, b.groupId, b.x + nb.localX, b.y + nb.localY, nb.w, nb.h, b.rotation))
        } else {
          out.push(toItem(b.id, b.groupId, b.x, b.y, b.width, b.height, b.rotation))
        }
      }
      return out
    },
    selectedId: selectedBlockId,
    select: (id) => onSelectBlock?.(id),
    edit: (id) => {
      if (id === '__handwriting__') {
        if (mainInkStats.firstId) onFocusParagraph?.(mainInkStats.firstId)
        return
      }
      onSelectBlock?.(id)
      if (allBlocks.find((b) => b.id === id)?.kind === 'image') setCroppingBlockId(id)
      else onEditBlock?.(id)
    },
    startMove: (ids) => {
      const move = onStartMoveItems?.(ids)
      return (dx, dy) => move?.((dx / 100) * W, (dy / 100) * tallH)
    },
    setGroup: (ids, groupId) => onGroupItems?.(ids, groupId),
    duplicate: (ids) => onDuplicateItems?.(ids) ?? [],
    remove: (ids) => onDeleteItems?.(ids),
    dragSingles: false,
    // Snap lines are measured on one page, so a longer letter moves freely.
    snap: pageCount === 1,
  })
  const pageList = Array.from({ length: pageCount }, (_, k) => k)
  const isPortrait = template.orientation === 'portrait'

  const zoomPct = Math.round(zoom * 100)
  const frameWidth = !readOnly && fitWidth ? `${Math.round(fitWidth * zoom)}px` : undefined

  const handleScrollPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (readOnly || e.pointerType !== 'mouse') return
    const canLeftPan = interactive && e.button === 0 && multi.spaceDown.current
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
          tabIndex={0}
          ref={scrollRef}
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
          onClick={(e) => {
            // Phones: a tap beside the paper lets go of the item. With a mouse the select box handles this.
            if (onePage && interactive && e.target === e.currentTarget) onSelectBlock?.(null)
          }}
          onContextMenu={(e) => {
            if (readOnly) return
            if ((e.target as Element | null)?.closest('.block-hit, .selection-bar, button')) return
            e.preventDefault()
            const [sx, sy] = clientToSvg(e.clientX, e.clientY)
            setCtxMenu({ ...clampMenuPos(e.clientX, e.clientY), kind: 'canvas', sx, sy })
          }}
        >
          <div
            className="sheet-frame"
            ref={frameRef}
            data-orientation={template.orientation}
            style={{ aspectRatio: `${W} / ${onePage ? H : tallH}`, width: frameWidth }}
          >
          <div
            className="sheet-strip"
            style={
              onePage
                ? {
                    top: `${(-pageTop(currentPage, template) / H) * 100}%`,
                    height: `${(tallH / H) * 100}%`,
                    clipPath: `inset(${((pageTop(currentPage, template) - PAGE_GAP + 2) / tallH) * 100}% -100vw ${((tallH - pageTop(currentPage, template) - H - PAGE_GAP + 2) / tallH) * 100}%)`,
                  }
                : undefined
            }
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
            data-selected={(interactive && Boolean(selectedBlockId)) || undefined}
            onDragOver={handleDragOver}
            onDragLeave={() => setDropBox(null)}
            onDrop={handleDrop}
            onPointerDown={handleToolPointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onPointerLeave={() => {
              moveEraserCursor(0, 0, false)
              if (!dragRef.current) handlePointerUp()
            }}
            onPointerDownCapture={(e) => {
              pressedPaperRef.current = isPaper(e)
            }}
            onClick={(e) => {
              // Selecting swaps the element under the mouse, so the click can land on the paper even though the press did not.
              if (!interactive || !pressedPaperRef.current) return
              if (isPaper(e)) onSelectBlock?.(null)
            }}
          >
            <PaperDefs />
            {pageList.map((k) => (
              <PaperPage
                key={k}
                template={template}
                customPaperUrl={customPaperUrl}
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
              if (b.kind === 'image') {
                const isSelected = b.id === selectedBlockId
                const crop = normalizeImageCrop(b.crop)
                const visW = Math.max(0.15, 1 - crop.left - crop.right)
                const visH = Math.max(0.15, 1 - crop.top - crop.bottom)
                const fullW = b.width / visW
                const fullH = b.height / visH
                const imgX = -crop.left * fullW
                const imgY = -crop.top * fullH
                const ar = getCroppedAspect(b.naturalWidth, b.naturalHeight, crop)
                const rot = b.rotation ?? 0
                const isCropping = isSelected && croppingBlockId === b.id
                const clipId = `img-crop-${b.id}`
                const edgeClip = pageEdgeClip(b.id, b.x, b.y, { x: 0, y: 0, w: b.width, h: b.height }, rot)
                return (
                  <g
                    key={b.id}
                    data-image-layer="true"
                    transform={rot ? `translate(${b.x}, ${b.y}) rotate(${rot}, ${b.width / 2}, ${b.height / 2})` : `translate(${b.x}, ${b.y})`}
                    pointerEvents={interactive ? undefined : 'none'}
                  >
                    <defs>
                      <clipPath id={clipId}>
                        <rect x={0} y={0} width={b.width} height={b.height} />
                      </clipPath>
                      {edgeClip}
                    </defs>
                    {isCropping && (
                      <image
                        data-ui-only="true"
                        href={b.dataUrl}
                        x={imgX}
                        y={imgY}
                        width={fullW}
                        height={fullH}
                        preserveAspectRatio="none"
                        opacity={(b.opacity ?? 1) * 0.32}
                        pointerEvents="none"
                      />
                    )}
                    <g clipPath={edgeClip ? `url(#page-edge-${b.id})` : undefined}>
                      <g clipPath={`url(#${clipId})`}>
                        <image
                          href={b.dataUrl}
                          x={imgX}
                          y={imgY}
                          width={fullW}
                          height={fullH}
                          preserveAspectRatio="none"
                          opacity={b.opacity ?? 1}
                          pointerEvents="none"
                        />
                      </g>
                    </g>
                    {!readOnly && (
                      <rect
                        data-ui-only="true"
                        x={-8}
                        y={-8}
                        width={b.width + 16}
                        height={b.height + 16}
                        rx={4}
                        className={`block-hit${isSelected ? ' is-selected' : ''}`}
                        fill="transparent"
                        style={isCropping ? { cursor: 'move' } : undefined}
                        onPointerDown={(e) => {
                          if (e.button > 0) return
                          e.stopPropagation()
                          onSelectBlock?.(b.id)
                          const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                          if (isCropping) {
                            dragRef.current = {
                              kind: 'crop-pan',
                              blockId: b.id,
                              startX: sx,
                              startY: sy,
                              boxW: b.width,
                              boxH: b.height,
                              origCrop: crop,
                              rotDeg: rot,
                            }
                          } else {
                            dragRef.current = {
                              kind: 'move',
                              blockId: b.id,
                              startX: sx,
                              startY: sy,
                              origX: b.x,
                              origY: b.y,
                              width: b.width,
                              height: b.height,
                            }
                          }
                        }}
                        onDoubleClick={(e) => {
                          e.stopPropagation()
                          onSelectBlock?.(b.id)
                          setCroppingBlockId(b.id)
                        }}
                        onContextMenu={(e) => {
                          e.preventDefault()
                          e.stopPropagation()
                          onSelectBlock?.(b.id)
                          setCtxMenu({ ...clampMenuPos(e.clientX, e.clientY), kind: 'block', blockId: b.id, blockKind: 'image' })
                        }}
                      />
                    )}
                    {isCropping && (
                      <g data-ui-only="true" pointerEvents="none">
                        <line className="crop-grid-line" x1={b.width / 3} y1={0} x2={b.width / 3} y2={b.height} />
                        <line className="crop-grid-line" x1={(b.width * 2) / 3} y1={0} x2={(b.width * 2) / 3} y2={b.height} />
                        <line className="crop-grid-line" x1={0} y1={b.height / 3} x2={b.width} y2={b.height / 3} />
                        <line className="crop-grid-line" x1={0} y1={(b.height * 2) / 3} x2={b.width} y2={(b.height * 2) / 3} />
                        <path className="crop-bracket" d={`M 0 14 L 0 0 L 14 0`} />
                        <path className="crop-bracket" d={`M ${b.width - 14} 0 L ${b.width} 0 L ${b.width} 14`} />
                        <path className="crop-bracket" d={`M 0 ${b.height - 14} L 0 ${b.height} L 14 ${b.height}`} />
                        <path className="crop-bracket" d={`M ${b.width - 14} ${b.height} L ${b.width} ${b.height} L ${b.width} ${b.height - 14}`} />
                      </g>
                    )}
                    {isSelected && (
                      <g data-ui-only="true">
                        {([0, 1] as const).flatMap((hy) =>
                          ([0, 1] as const).map((hx) => (
                            <circle
                              key={`${hx}${hy}`}
                              className="block-handle is-circle"
                              cx={-8 + hx * (b.width + 16)}
                              cy={-8 + hy * (b.height + 16)}
                              r={6.5}
                              style={{ cursor: hx === hy ? 'nwse-resize' : 'nesw-resize' }}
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
                                  origW: b.width,
                                  origH: b.height,
                                  aspectRatio: ar,
                                }
                              }}
                            />
                          ))
                        )}
                        {(
                          [
                            { edge: 'n', x: b.width / 2 - 12, y: -11, w: 24, h: 6, cursor: 'ns-resize' },
                            { edge: 's', x: b.width / 2 - 12, y: b.height + 5, w: 24, h: 6, cursor: 'ns-resize' },
                            { edge: 'w', x: -11, y: b.height / 2 - 12, w: 6, h: 24, cursor: 'ew-resize' },
                            { edge: 'e', x: b.width + 5, y: b.height / 2 - 12, w: 6, h: 24, cursor: 'ew-resize' },
                          ] as const
                        ).map((pillH) => (
                          <rect
                            key={pillH.edge}
                            className="block-edge-handle"
                            x={pillH.x}
                            y={pillH.y}
                            width={pillH.w}
                            height={pillH.h}
                            rx={3}
                            style={{ cursor: pillH.cursor }}
                            onPointerDown={(e) => {
                              if (e.button > 0) return
                              e.stopPropagation()
                              const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                              dragRef.current = {
                                kind: 'crop-edge',
                                blockId: b.id,
                                edge: pillH.edge,
                                startX: sx,
                                startY: sy,
                                origX: b.x,
                                origY: b.y,
                                origW: b.width,
                                origH: b.height,
                                origCrop: crop,
                                rotDeg: rot,
                              }
                            }}
                          />
                        ))}
                        <line
                          className="block-rotate-stem"
                          x1={b.width / 2}
                          y1={b.height + 8}
                          x2={b.width / 2}
                          y2={b.height + 30}
                        />
                        <g
                          className="block-rotate-handle"
                          transform={`translate(${b.width / 2}, ${b.height + 44})`}
                          onPointerDown={(e) => {
                            if (e.button > 0) return
                            e.stopPropagation()
                            onBlockTransformStart?.()
                            dragRef.current = {
                              kind: 'rotate',
                              blockId: b.id,
                              cx: b.x + b.width / 2,
                              cy: b.y + b.height / 2,
                              pushed: true,
                            }
                          }}
                        >
                          <circle r={15} fill="#ffffff" stroke="var(--color-select)" strokeWidth={1.8} />
                          <path
                            className="block-rotate-icon"
                            d="M 5 -3 A 6 6 0 1 0 6 2 M 6 -6 L 6 -2 L 2 -2"
                          />
                        </g>
                        {rotatingDeg !== null && (
                          <g transform={`translate(${b.width / 2}, ${b.height + 72})`} pointerEvents="none">
                            <rect x={-24} y={-11} width={48} height={22} rx={11} fill="#18181b" />
                            <text
                              x={0}
                              y={4}
                              textAnchor="middle"
                              fill="#ffffff"
                              fontSize={12}
                              fontWeight={600}
                              fontFamily="Inter, sans-serif"
                            >
                              {rotatingDeg > 0 ? `+${rotatingDeg}°` : `${rotatingDeg}°`}
                            </text>
                          </g>
                        )}
                      </g>
                    )}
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
                  <g
                    key={b.id}
                    data-block-layer="true"
                    transform={letterOffset.x || letterOffset.y ? `translate(${letterOffset.x}, ${letterOffset.y})` : undefined}
                  >
                    {interactive &&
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
                          onPointerDown={(e) => {
                            if (e.button > 0) return
                            e.stopPropagation()
                            onSelectBlock?.('__handwriting__')
                            if (mainInkStats.union) {
                              const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                              dragRef.current = {
                                kind: 'move-main',
                                startX: sx,
                                startY: sy,
                                origX: letterOffset.x,
                                origY: letterOffset.y,
                                minX: mainInkStats.union.minX,
                                minY: mainInkStats.union.minY,
                                maxX: mainInkStats.union.maxX,
                                maxY: mainInkStats.union.maxY,
                              }
                            }
                          }}
                          onDoubleClick={(e) => {
                            e.stopPropagation()
                            onFocusParagraph?.(b.id)
                          }}
                        />
                      ))}
                    {waiting && b.status === 'error' && (
                      <text data-ui-only="true" className="sheet-wait" x={boxes[0].x} y={boxes[0].y + boxes[0].h * 0.7} pointerEvents="none">
                        {`Couldn't write this paragraph: ${b.error || 'failed'}`}
                      </text>
                    )}
                    {waiting && !readOnly && b.id === activeWritingId && !activePenTip && (() => {
                      const lh = LINE_HEIGHT_UNITS * b.scale
                      const ls = template.lineSpacing
                      const lineStep = ls ? ls * Math.max(1, Math.round(lh / ls)) : lh
                      const barCount = Math.max(1, Math.min(3, Math.round(boxes[0].h / lineStep)))
                      const singleRatio = Math.min(0.86, Math.max(0.22, (b.text.trim().length * 11) / Math.max(1, boxes[0].w)))
                      const ratios = barCount === 1 ? [singleRatio] : barCount === 2 ? [0.88, 0.56] : [0.92, 0.82, 0.52]
                      return (
                        <g data-ui-only="true" className="sheet-ink-shimmer" pointerEvents="none">
                          {ratios.map((ratio, idx) => (
                            <rect
                              key={idx}
                              className="sheet-shimmer-bar"
                              x={boxes[0].x}
                              y={boxes[0].y + idx * lineStep + Math.max(6, lineStep * 0.42)}
                              width={Math.max(52, boxes[0].w * ratio)}
                              height={8.5}
                              rx={4.25}
                              fill={b.inkColor}
                              style={{ animationDelay: `${idx * 150}ms` }}
                            />
                          ))}
                        </g>
                      )
                    })()}
                    <g {...penGroupAttrs(look)} pointerEvents="none">
                      {sliced.paths.map((d, i) => (
                        <path key={i} d={d} />
                      ))}
                    </g>
                  </g>
                )
              }

              const isNote = b.kind === 'handwriting' && Boolean(b.floating)
              const noteBox = isNote ? getNoteVisualBox(b, layouts[b.id]) : null
              const localX = noteBox ? noteBox.localX : 0
              const localY = noteBox ? noteBox.localY : 0
              const bw = noteBox ? noteBox.w : (b as DrawingBlock).width
              const bh = noteBox ? noteBox.h : (b as DrawingBlock).height
              const resizeOrigW = isNote ? Math.max(120, b.width || NOTE_DEFAULT_W) : bw
              const hitPad = isNote ? 5 : 8
              const isSelected = b.id === selectedBlockId
              const rot = b.rotation ?? 0
              const edgeClip = pageEdgeClip(b.id, b.x, b.y, { x: localX, y: localY, w: bw, h: bh }, rot)
              return (
                <g
                  key={b.id}
                  data-block-layer="true"
                  transform={rot ? `translate(${b.x}, ${b.y}) rotate(${rot}, ${localX + bw / 2}, ${localY + bh / 2})` : `translate(${b.x}, ${b.y})`}
                  pointerEvents={interactive ? undefined : 'none'}
                >
                  {!readOnly && (
                    <rect
                      data-ui-only="true"
                      x={localX - hitPad}
                      y={localY - hitPad}
                      width={bw + hitPad * 2}
                      height={bh + hitPad * 2}
                      rx={4}
                      className={`block-hit${isSelected ? ' is-selected' : ''}`}
                      fill="transparent"
                      onPointerDown={(e) => {
                        if (e.button > 0) return
                        e.stopPropagation()
                        onSelectBlock?.(b.id)
                        const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                        dragRef.current = {
                          kind: 'move',
                          blockId: b.id,
                          startX: sx,
                          startY: sy,
                          origX: b.x,
                          origY: b.y,
                          width: bw,
                          height: bh,
                          boxOffX: localX,
                          boxOffY: localY,
                        }
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation()
                        onEditBlock?.(b.id)
                      }}
                      onContextMenu={(e) => {
                        e.preventDefault()
                        e.stopPropagation()
                        onSelectBlock?.(b.id)
                        setCtxMenu({ ...clampMenuPos(e.clientX, e.clientY), kind: 'block', blockId: b.id, blockKind: isNote ? 'note' : 'drawing' })
                      }}
                    />
                  )}

                  {sliced.paths.length === 0 && !readOnly && !(isNote && b.status !== 'error' && !b.text.trim()) && (
                    <g data-ui-only="true" pointerEvents="none">
                      <rect className="sheet-doodle-wait" x={0} y={0} width={bw} height={bh} rx={8} />
                      {isNote && b.status !== 'error' && b.text.trim() ? (
                        <g className="sheet-ink-shimmer">
                          <rect
                            className="sheet-shimmer-bar"
                            x={16}
                            y={bh / 2 - 10}
                            width={Math.max(40, (bw - 32) * 0.72)}
                            height={7.5}
                            rx={3.75}
                            fill={b.inkColor}
                          />
                          <rect
                            className="sheet-shimmer-bar"
                            x={16}
                            y={bh / 2 + 4}
                            width={Math.max(32, (bw - 32) * 0.46)}
                            height={7.5}
                            rx={3.75}
                            fill={b.inkColor}
                            style={{ animationDelay: '150ms' }}
                          />
                        </g>
                      ) : (
                        <text className="sheet-wait" x={bw / 2} y={bh / 2} textAnchor="middle">
                          {isNote
                            ? 'Couldn’t write text'
                            : b.status === 'error'
                              ? 'Couldn’t draw this'
                              : b.status === 'generating'
                                ? 'Sketching…'
                                : `Drawing “${(b as DrawingBlock).prompt}”`}
                        </text>
                      )}
                    </g>
                  )}

                  {edgeClip}
                  <g clipPath={edgeClip ? `url(#page-edge-${b.id})` : undefined}>
                    <g {...penGroupAttrs(look)} pointerEvents="none">
                      {sliced.paths.map((d, i) => (
                        <path key={i} d={d} />
                      ))}
                    </g>
                  </g>

                  {isSelected && (
                    <g data-ui-only="true">
                      {([0, 1] as const).flatMap((hy) =>
                        ([0, 1] as const).map((hx) => (
                          <rect
                            key={`${hx}${hy}`}
                            className="block-handle"
                            rx={2.5}
                            x={localX - hitPad + hx * (bw + hitPad * 2) - HANDLE / 2}
                            y={localY - hitPad + hy * (bh + hitPad * 2) - HANDLE / 2}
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
                                origW: resizeOrigW,
                                origH: bh,
                                lockHeight: isNote,
                              }
                            }}
                          />
                        ))
                      )}
                      <line
                        className="block-rotate-stem"
                        x1={localX + bw / 2}
                        y1={localY + bh + hitPad}
                        x2={localX + bw / 2}
                        y2={localY + bh + hitPad + 22}
                      />
                      <g
                        className="block-rotate-handle"
                        transform={`translate(${localX + bw / 2}, ${localY + bh + hitPad + 36})`}
                        onPointerDown={(e) => {
                          if (e.button > 0) return
                          e.stopPropagation()
                          onBlockTransformStart?.()
                          dragRef.current = {
                            kind: 'rotate',
                            blockId: b.id,
                            cx: b.x + localX + bw / 2,
                            cy: b.y + localY + bh / 2,
                            pushed: true,
                          }
                        }}
                      >
                        <circle r={15} fill="#ffffff" stroke="var(--color-select)" strokeWidth={1.8} />
                        <path
                          className="block-rotate-icon"
                          d="M 5 -3 A 6 6 0 1 0 6 2 M 6 -6 L 6 -2 L 2 -2"
                        />
                      </g>
                      {rotatingDeg !== null && (
                        <g transform={`translate(${localX + bw / 2}, ${localY + bh + hitPad + 64})`} pointerEvents="none">
                          <rect x={-24} y={-11} width={48} height={22} rx={11} fill="#18181b" />
                          <text
                            x={0}
                            y={4}
                            textAnchor="middle"
                            fill="#ffffff"
                            fontSize={12}
                            fontWeight={600}
                            fontFamily="Inter, sans-serif"
                          >
                            {rotatingDeg > 0 ? `+${rotatingDeg}°` : `${rotatingDeg}°`}
                          </text>
                        </g>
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

            {selectedMainHandwriting && interactive && mainInkStats.union && (
              <g data-ui-only="true">
                {mainInkStats.pageBoxes.map((pb) => (
                  <rect
                    key={pb.page}
                    className="block-hit is-selected is-letter"
                    x={pb.x}
                    y={pb.y}
                    width={pb.w}
                    height={pb.h}
                    rx={4}
                    fill="transparent"
                    onPointerDown={(e) => {
                      if (e.button > 0) return
                      e.stopPropagation()
                      const u = mainInkStats.union!
                      const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                      dragRef.current = {
                        kind: 'move-main',
                        startX: sx,
                        startY: sy,
                        origX: letterOffset.x,
                        origY: letterOffset.y,
                        minX: u.minX,
                        minY: u.minY,
                        maxX: u.maxX,
                        maxY: u.maxY,
                      }
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation()
                      if (mainInkStats.firstId) onFocusParagraph?.(mainInkStats.firstId)
                    }}
                  />
                ))}
              </g>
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

            {snapGuides.x !== null && (
              <line
                data-ui-only="true"
                className="block-snap-line"
                x1={snapGuides.x}
                y1={snapGuides.pageTop}
                x2={snapGuides.x}
                y2={snapGuides.pageTop + H}
              />
            )}
            {snapGuides.y !== null && (
              <line
                data-ui-only="true"
                className="block-snap-line"
                x1={0}
                y1={snapGuides.y}
                x2={W}
                y2={snapGuides.y}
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
          {multi.overlay}
          </div>
          </div>
        </div>
        {multi.count > 0 && (
          <ItemTools onDone={multi.clear}>
            <div className="selection-bar" role="toolbar" aria-label={`${multi.count} items`}>
              <MultiSelectActions multi={multi} className="mini-btn" />
            </div>
          </ItemTools>
        )}
        {selectedMainHandwriting && interactive && mainInkStats.pageBoxes.length > 0 && (() => {
          const hwIdx = allBlocks.findIndex((b) => b.kind === 'handwriting' && !b.floating)
          const isAtFront = hwIdx === allBlocks.length - 1
          const hasOffset = letterOffset.x !== 0 || letterOffset.y !== 0
          return (
            <ItemTools onDone={() => onSelectBlock?.(null)}>
              <div
                className="selection-bar"
                role="toolbar"
                aria-label="Main handwriting"
              >
                <button
                  type="button"
                  className="mini-btn"
                  title={isAtFront ? 'Send behind overlays' : 'Bring in front of overlays'}
                  onClick={() => onReorderBlock?.('__handwriting__', isAtFront ? 'back' : 'front')}
                >
                  <BarIcon icon={isAtFront ? SendToBack : BringToFront} />
                  <span>{isAtFront ? 'Behind layers' : 'In front'}</span>
                </button>
                {hasOffset && (
                  <>
                    <span className="selection-sep" aria-hidden="true" />
                    <button
                      type="button"
                      className="mini-btn"
                      title="Reset letter position"
                      onClick={() => {
                        onBlockTransformStart?.()
                        onUpdateLetterOffset?.({ x: 0, y: 0 })
                      }}
                    >
                      <BarIcon icon={RotateCcw} />
                      <span>Reset</span>
                    </button>
                  </>
                )}
                {mainInkStats.firstId && (
                  <>
                    <span className="selection-sep" aria-hidden="true" />
                    <button type="button" className="mini-btn" data-first onClick={() => onFocusParagraph?.(mainInkStats.firstId!)}>
                      <Pencil size={14} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <ItemStyle />
                  </>
                )}
              </div>
            </ItemTools>
          )
        })()}

        {selected && selectedBox && interactive && (() => {
          const selIdx = allBlocks.findIndex((b) => b.id === selected.id)
          const hwIdx = allBlocks.findIndex((b) => b.kind === 'handwriting' && !b.floating)
          const isBehindText = hwIdx >= 0 && selIdx >= 0 && selIdx < hwIdx
          return (
            <ItemTools onDone={() => (croppingBlockId ? setCroppingBlockId(null) : onSelectBlock?.(null))}>
              <div
                className="selection-bar"
                role="toolbar"
                aria-label={selectedBox.label}
              >
                {(selected.rotation ?? 0) !== 0 && (
                  <>
                    <button
                      type="button"
                      className="mini-btn"
                      title="Reset tilt to 0°"
                      onClick={() => {
                        onBlockTransformStart?.()
                        onUpdateBlockRotation?.(selected.id, 0)
                      }}
                    >
                      <BarIcon icon={RotateCcw} />
                      <span>0°</span>
                    </button>
                    <span className="selection-sep" aria-hidden="true" />
                  </>
                )}
                <button
                  type="button"
                  className="mini-btn"
                  title={isBehindText ? 'Move in front of handwriting' : 'Send behind handwriting'}
                  onClick={() => onReorderBlock?.(selected.id, isBehindText ? 'front' : 'back')}
                >
                  <BarIcon icon={isBehindText ? BringToFront : SendToBack} />
                  <span>{isBehindText ? 'In front' : 'Behind text'}</span>
                </button>
                {selected.kind === 'image' && (
                  <>
                    {croppingBlockId === selected.id ? (
                      <>
                        {!onePage && (
                          <button
                            type="button"
                            className="mini-btn"
                            style={{ fontWeight: 600 }}
                            onClick={() => setCroppingBlockId(null)}
                          >
                            <span>Done</span>
                          </button>
                        )}
                        {hasImageCrop(selected.crop) && (
                          <button
                            type="button"
                            className="mini-btn"
                            onClick={() => {
                              onBlockTransformStart?.()
                              const c = normalizeImageCrop(selected.crop)
                              const visW = Math.max(0.15, 1 - c.left - c.right)
                              const nextW = Math.round(selected.width)
                              const nextH = Math.max(48, Math.round(nextW * (selected.naturalHeight / Math.max(1, selected.naturalWidth))))
                              const dw = selected.width / visW
                              void dw
                              onUpdateImage?.(selected.id, {
                                crop: { ...DEFAULT_IMAGE_CROP },
                                height: nextH,
                              })
                            }}
                          >
                            <BarIcon icon={RotateCcw} />
                            <span>Reset crop</span>
                          </button>
                        )}
                      </>
                    ) : (
                      <button
                        type="button"
                        className="mini-btn"
                        title="Crop image"
                        onClick={() => setCroppingBlockId(selected.id)}
                      >
                        <Crop size={14} aria-hidden="true" />
                        <span>Crop</span>
                      </button>
                    )}
                    <label className="mini-btn" title="Image opacity" style={{ gap: 6 }}>
                      <span className="canva-float-label">Opacity</span>
                      <input
                        type="range"
                        min={15}
                        max={100}
                        step={5}
                        value={Math.round((selected.opacity ?? 1) * 100)}
                        aria-label="Image opacity"
                        className="float-range"
                        style={{ '--fill': `${(((selected.opacity ?? 1) - 0.15) / 0.85) * 100}%` } as React.CSSProperties}
                        onChange={(e) => {
                          onBlockTransformStart?.()
                          onUpdateImageOpacity?.(selected.id, Number(e.target.value) / 100)
                        }}
                      />
                      <span className="canva-float-value">{Math.round((selected.opacity ?? 1) * 100)}%</span>
                    </label>
                  </>
                )}
                <span className="selection-sep" aria-hidden="true" />
                {selected.kind === 'image' ? (
                  <>
                    <button type="button" className="mini-btn" onClick={() => onReplaceImage?.(selected.id)}>
                      <ImagePlus size={14} aria-hidden="true" />
                      <span>Replace</span>
                    </button>
                    <ItemQuick>
                      <button type="button" className="mini-btn" onClick={() => onDuplicateBlock?.(selected.id)} title="Duplicate image">
                        <Copy size={14} aria-hidden="true" />
                        <span>Duplicate</span>
                      </button>
                    </ItemQuick>
                  </>
                ) : (
                  <>
                    <button type="button" className="mini-btn" data-first onClick={() => onEditBlock?.(selected.id)}>
                      <Pencil size={14} aria-hidden="true" />
                      <span>Edit</span>
                    </button>
                    <ItemStyle />
                    <button type="button" className="mini-btn" onClick={() => onRedrawBlock?.(selected.id)} title={selectedBox.actionLabel}>
                      <RotateCw size={14} aria-hidden="true" />
                      <span>{selected.kind === 'handwriting' ? 'Rewrite' : 'Redraw'}</span>
                    </button>
                  </>
                )}
                <span className="selection-sep" aria-hidden="true" />
                <ItemQuick>
                  <button
                    type="button"
                    className="mini-btn is-danger"
                    aria-label={`Delete ${selectedBox.label.toLowerCase()}`}
                    title={`Delete ${selectedBox.label.toLowerCase()}`}
                    onClick={() => onDeleteBlock?.(selected.id)}
                  >
                    <Trash2 size={14} aria-hidden="true" />
                  </button>
                </ItemQuick>
              </div>
            </ItemTools>
          )
        })()}
        {!readOnly && (() => {
          type StackEntry = { id: string; blocks: LetterBlock[] }
          const stack: StackEntry[] = []
          let hwEntry: StackEntry | null = null
          for (const b of allBlocks) {
            if (b.kind === 'handwriting' && !b.floating) {
              if (!hwEntry) {
                hwEntry = { id: '__handwriting__', blocks: [] }
                stack.push(hwEntry)
              }
              hwEntry.blocks.push(b)
            } else {
              stack.push({ id: b.id, blocks: [b] })
            }
          }
          const layerRows: LayerRowItem[] = [...stack].reverse().map((entry, idx) => {
            const first = entry.blocks[0]
            const isFlowingGroup = entry.id === '__handwriting__'
            if (isFlowingGroup) {
              const allHidden = entry.blocks.every((b) => Boolean(b.hidden))
              return {
                id: '__handwriting__',
                label: 'Handwriting',
                kind: 'ink',
                selected: selectedBlockId === '__handwriting__',
                hidden: allHidden,
                canMoveUp: idx > 0,
                canMoveDown: idx < stack.length - 1,
                canToggleHide: true,
                canDelete: false,
              }
            }
            if (first.kind === 'image') {
              return {
                id: first.id,
                label: first.name || 'Image',
                kind: 'image',
                thumbSrc: first.dataUrl,
                selected: selectedBlockId === first.id,
                hidden: Boolean(first.hidden),
                canMoveUp: idx > 0,
                canMoveDown: idx < stack.length - 1,
                canToggleHide: true,
                canDelete: true,
              }
            }
            if (first.kind === 'drawing') {
              return {
                id: first.id,
                label: first.prompt || 'Doodle',
                kind: 'doodle',
                selected: selectedBlockId === first.id,
                hidden: Boolean(first.hidden),
                canMoveUp: idx > 0,
                canMoveDown: idx < stack.length - 1,
                canToggleHide: true,
                canDelete: true,
              }
            }
            if (first.kind === 'handwriting') {
              return {
                id: first.id,
                label: first.text.trim().slice(0, 24) || 'Text note',
                kind: 'note',
                selected: selectedBlockId === first.id,
                hidden: Boolean(first.hidden),
                canMoveUp: idx > 0,
                canMoveDown: idx < stack.length - 1,
                canToggleHide: true,
                canDelete: true,
              }
            }
            return {
              id: first.id,
              label: 'Freehand ink',
              kind: 'freehand',
              selected: false,
              hidden: Boolean(first.hidden),
              canMoveUp: idx > 0,
              canMoveDown: idx < stack.length - 1,
              canToggleHide: true,
              canDelete: true,
            }
          })
          return (
            <LayersPopover
              items={layerRows}
              backgroundLabel={customPaperUrl ? 'Uploaded Paper' : template.name}
              onSelect={(id) => {
                onSelectBlock?.(id)
              }}
              onMoveUp={(id) => onReorderBlock?.(id, 'up')}
              onMoveDown={(id) => onReorderBlock?.(id, 'down')}
              onReorder={(fromId, toIndex) => onReorderLayer?.(fromId, toIndex)}
              onToggleHide={(id) => onToggleBlockHidden?.(id)}
              onDelete={(id) => {
                if (id !== '__handwriting__') onDeleteBlock?.(id)
              }}
              onAddImage={() =>
                onRequestAddImage?.(Math.round(W / 2 - 100), pageTop(currentPage, template) + 180)
              }
            />
          )
        })()}
        {!readOnly && (
          <PagePill index={currentPage} count={pageCount} onOpen={() => onPagesOpen?.(!pagesOpen)} onAdd={() => onAddPage?.()} />
        )}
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
        {!readOnly && ctxMenu && (
          <div
            ref={ctxMenuRef}
            className="sheet-ctx-menu"
            role="menu"
            aria-label={ctxMenu.kind === 'block' ? 'Item actions' : ctxMenu.kind === 'page' ? 'Page actions' : 'Canvas actions'}
            style={{ left: ctxMenu.x, top: ctxMenu.y }}
          >
            {ctxMenu.kind === 'page' ? (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onAddPage?.(ctxMenu.pageIndex)
                    setCtxMenu(null)
                  }}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>Add page after</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onDuplicatePage?.(ctxMenu.pageIndex)
                    setCtxMenu(null)
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>Duplicate page</span>
                  <span className="sheet-ctx-kbd">Ctrl+D</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onCopyPage?.(ctxMenu.pageIndex)
                    setCtxMenu(null)
                  }}
                >
                  <ClipboardCopy size={14} aria-hidden="true" />
                  <span>Copy page</span>
                  <span className="sheet-ctx-kbd">Ctrl+C</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={!hasCopiedPage}
                  onClick={() => {
                    onPastePage?.(ctxMenu.pageIndex)
                    setCtxMenu(null)
                  }}
                >
                  <ClipboardPaste size={14} aria-hidden="true" />
                  <span>Paste page</span>
                  <span className="sheet-ctx-kbd">Ctrl+V</span>
                </button>
                <div className="sheet-ctx-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={ctxMenu.pageIndex === 0}
                  onClick={() => {
                    onReorderPage?.(ctxMenu.pageIndex, ctxMenu.pageIndex - 1)
                    setCtxMenu(null)
                  }}
                >
                  <ArrowUp size={14} aria-hidden="true" />
                  <span>Move up</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={ctxMenu.pageIndex >= pageCount - 1}
                  onClick={() => {
                    onReorderPage?.(ctxMenu.pageIndex, ctxMenu.pageIndex + 1)
                    setCtxMenu(null)
                  }}
                >
                  <ArrowDown size={14} aria-hidden="true" />
                  <span>Move down</span>
                </button>
                <div className="sheet-ctx-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item is-danger"
                  disabled={pageCount <= 1}
                  onClick={() => {
                    onDeletePage?.(ctxMenu.pageIndex)
                    setCtxMenu(null)
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete page</span>
                  <span className="sheet-ctx-kbd">Del</span>
                </button>
              </>
            ) : ctxMenu.kind === 'block' ? (
              <>
                {ctxMenu.blockKind === 'image' ? (
                  <button
                    type="button"
                    role="menuitem"
                    className="sheet-ctx-item"
                    onClick={() => {
                      onSelectBlock?.(ctxMenu.blockId)
                      setCroppingBlockId(ctxMenu.blockId)
                      setCtxMenu(null)
                    }}
                  >
                    <Crop size={14} aria-hidden="true" />
                    <span>Crop image</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    role="menuitem"
                    className="sheet-ctx-item"
                    onClick={() => {
                      onEditBlock?.(ctxMenu.blockId)
                      setCtxMenu(null)
                    }}
                  >
                    <Pencil size={14} aria-hidden="true" />
                    <span>Edit</span>
                  </button>
                )}
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onDuplicateBlock?.(ctxMenu.blockId)
                    setCtxMenu(null)
                  }}
                >
                  <Copy size={14} aria-hidden="true" />
                  <span>Duplicate</span>
                </button>
                {ctxMenu.blockKind !== 'image' && (
                  <button
                    type="button"
                    role="menuitem"
                    className="sheet-ctx-item"
                    onClick={() => {
                      onRedrawBlock?.(ctxMenu.blockId)
                      setCtxMenu(null)
                    }}
                  >
                    <RotateCw size={14} aria-hidden="true" />
                    <span>{ctxMenu.blockKind === 'note' ? 'Rewrite' : 'Redraw'}</span>
                  </button>
                )}
                <div className="sheet-ctx-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onReorderBlock?.(ctxMenu.blockId, 'front')
                    setCtxMenu(null)
                  }}
                >
                  <ArrowUpToLine size={14} aria-hidden="true" />
                  <span>Bring to front</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    onReorderBlock?.(ctxMenu.blockId, 'back')
                    setCtxMenu(null)
                  }}
                >
                  <ArrowDownToLine size={14} aria-hidden="true" />
                  <span>Send to back</span>
                </button>
                <div className="sheet-ctx-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item is-danger"
                  onClick={() => {
                    onDeleteBlock?.(ctxMenu.blockId)
                    setCtxMenu(null)
                  }}
                >
                  <Trash2 size={14} aria-hidden="true" />
                  <span>Delete</span>
                  <span className="sheet-ctx-kbd">Del</span>
                </button>
              </>
            ) : (
              <>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    const spot = dropSpot(ctxMenu.sx, ctxMenu.sy, NOTE_DEFAULT_W, NOTE_DEFAULT_H)
                    onDropTextNote?.(spot.x, spot.y)
                    setCtxMenu(null)
                  }}
                >
                  <Type size={14} aria-hidden="true" />
                  <span>Add text here</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  onClick={() => {
                    const spot = dropSpot(ctxMenu.sx, ctxMenu.sy, DOODLE_SIZE, DOODLE_SIZE)
                    onDropDoodle?.(spot.x, spot.y)
                    setCtxMenu(null)
                  }}
                >
                  <Sparkles size={14} aria-hidden="true" />
                  <span>Add doodle here</span>
                </button>
                {onRequestAddImage && (
                  <button
                    type="button"
                    role="menuitem"
                    className="sheet-ctx-item"
                    onClick={() => {
                      const spot = dropSpot(ctxMenu.sx, ctxMenu.sy, DOODLE_SIZE, DOODLE_SIZE)
                      onRequestAddImage(spot.x, spot.y)
                      setCtxMenu(null)
                    }}
                  >
                    <ImagePlus size={14} aria-hidden="true" />
                    <span>Add image here</span>
                  </button>
                )}
                <div className="sheet-ctx-sep" role="separator" />
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={zoom >= MAX_ZOOM - 0.01}
                  onClick={() => {
                    stepZoom(1)
                    setCtxMenu(null)
                  }}
                >
                  <ZoomIn size={14} aria-hidden="true" />
                  <span>Zoom in</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={zoom <= MIN_ZOOM + 0.01}
                  onClick={() => {
                    stepZoom(-1)
                    setCtxMenu(null)
                  }}
                >
                  <ZoomOut size={14} aria-hidden="true" />
                  <span>Zoom out</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  className="sheet-ctx-item"
                  disabled={Math.abs(zoom - 1) < 0.01}
                  onClick={() => {
                    applyZoom(1)
                    setCtxMenu(null)
                  }}
                >
                  <Maximize2 size={14} aria-hidden="true" />
                  <span>Reset zoom (100%)</span>
                </button>
              </>
            )}
          </div>
        )}
      </div>

      {!readOnly && (
        <SheetPanel open={pagesOpen} label="Pages" onClose={() => onPagesOpen?.(false)}>
        <nav className="sheet-rail" aria-label="Pages">
          {pageList.map((k) => (
            <button
              key={k}
              type="button"
              draggable={Boolean(onReorderPage) && pageCount > 1}
              className={`sheet-thumb${dragPage === k ? ' is-dragging' : ''}${pageDrop?.page === k ? ` is-drop-${pageDrop.pos}` : ''}`}
              aria-current={k === currentPage ? 'page' : undefined}
              aria-label={`Page ${k + 1}. Drag to reorder or right-click for page actions`}
              onClick={() => scrollToPage(k)}
              onContextMenu={(e) => {
                e.preventDefault()
                e.stopPropagation()
                setCtxMenu({ ...clampMenuPos(e.clientX, e.clientY), kind: 'page', pageIndex: k })
              }}
              onKeyDown={(e) => {
                if ((e.key === 'Delete' || e.key === 'Backspace') && pageCount > 1) {
                  e.preventDefault()
                  onDeletePage?.(k)
                }
              }}
              onDragStart={(e) => {
                setDragPage(k)
                e.dataTransfer.setData(PAGE_DRAG_TYPE, String(k))
                e.dataTransfer.effectAllowed = 'move'
              }}
              onDragOver={(e) => {
                if (dragPage === null && !e.dataTransfer.types.includes(PAGE_DRAG_TYPE)) return
                e.preventDefault()
                e.dataTransfer.dropEffect = 'move'
                const r = e.currentTarget.getBoundingClientRect()
                const pos: 'before' | 'after' = e.clientY < r.top + r.height / 2 ? 'before' : 'after'
                setPageDrop((prev) => (prev?.page === k && prev.pos === pos ? prev : { page: k, pos }))
              }}
              onDragLeave={() => {
                setPageDrop((prev) => (prev?.page === k ? null : prev))
              }}
              onDrop={(e) => {
                if (!e.dataTransfer.types.includes(PAGE_DRAG_TYPE) && dragPage === null) return
                e.preventDefault()
                const raw = e.dataTransfer.getData(PAGE_DRAG_TYPE)
                const from = raw !== '' ? Number(raw) : dragPage
                const pos = pageDrop?.page === k ? pageDrop.pos : 'after'
                setDragPage(null)
                setPageDrop(null)
                if (from == null || Number.isNaN(from)) return
                const targetSlot = pos === 'before' ? k : k + 1
                const to = from < targetSlot ? targetSlot - 1 : targetSlot
                if (from !== to) onReorderPage?.(from, to)
              }}
              onDragEnd={() => {
                setDragPage(null)
                setPageDrop(null)
              }}
            >
              <svg viewBox={`0 0 ${W} ${H}`} data-orientation={isPortrait ? 'portrait' : 'landscape'} aria-hidden="true">
                {customPaperUrl ? (
                  <>
                    <rect width={W} height={H} fill="#FFFFFF" />
                    <image href={customPaperUrl} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" />
                  </>
                ) : (
                  <rect width={W} height={H} fill={template.paperColor} />
                )}
                {pages.lines
                  .filter((l) => l.page === k)
                  .map((l, i) => (
                    <rect key={i} className="sheet-thumb-line" x={l.x} y={l.y + 8} width={l.w} height={10} rx={5} />
                  ))}
                {blocks
                  .filter((b): b is HandwritingBlock => b.kind === 'handwriting' && Boolean(b.floating) && pageAt(b.y + 30, template) === k)
                  .map((b) => (
                    <rect
                      key={b.id}
                      className="sheet-thumb-line"
                      x={b.x}
                      y={b.y - pageTop(k, template) + 12}
                      width={Math.min(b.width || NOTE_DEFAULT_W, W - b.x - 16)}
                      height={Math.max(12, Math.min(80, layouts[b.id]?.height ?? 28))}
                      rx={5}
                    />
                  ))}
                {blocks
                  .filter((b): b is DrawingBlock => b.kind === 'drawing' && pageAt(b.y + b.height / 2, template) === k)
                  .map((b) => (
                    <rect key={b.id} className="sheet-thumb-doodle" x={b.x} y={b.y - pageTop(k, template)} width={b.width} height={b.height} rx={16} />
                  ))}
                {allBlocks
                  .filter((b): b is ImageBlock => !b.hidden && b.kind === 'image' && pageAt(b.y + b.height / 2, template) === k)
                  .map((b) => (
                    <rect key={b.id} className="sheet-thumb-doodle" x={b.x} y={b.y - pageTop(k, template)} width={b.width} height={b.height} rx={8} />
                  ))}
              </svg>
              <span className="sheet-thumb-num">{k + 1}</span>
            </button>
          ))}
          {onAddPage && (
            <button
              type="button"
              className="sheet-add-page"
              aria-label="Add new page"
              title="Add new page"
              onClick={() => onAddPage()}
            >
              <Plus size={16} aria-hidden="true" />
            </button>
          )}
        </nav>
        <PageActions count={pageCount} onDuplicate={() => onDuplicatePage?.(currentPage)} onDelete={() => onDeletePage?.(currentPage)} />
        </SheetPanel>
      )}
    </div>
  )
})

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

/** One sheet of paper at sheet y = `top`: base colour (or uploaded paper), trim, and seal/stamp on the last page. */
function PaperPage({
  template: t,
  customPaperUrl,
  top,
  waxSeal,
  stamp,
}: {
  template: PaperTemplate
  customPaperUrl?: string | null
  top: number
  waxSeal: boolean
  stamp: boolean
}) {
  const W = t.width
  const H = t.height
  const ruled = useMemo(() => {
    if (customPaperUrl || t.id !== 'lined-notebook') return []
    const out: number[] = []
    for (let y = 78; y < H - 44; y += t.lineSpacing ?? 34) out.push(y)
    return out
  }, [customPaperUrl, t, H])
  const stripes = useMemo(() => {
    if (customPaperUrl || t.id !== 'postcard-airmail') return []
    const out: Array<{ x: number; y: number; color: string }> = []
    for (let x = 14, i = 0; x < W - 28; x += 36, i++) {
      const color = i % 2 === 0 ? '#C43E35' : '#264785'
      out.push({ x, y: 12, color }, { x, y: H - 20, color })
    }
    return out
  }, [customPaperUrl, t, W, H])
  const mx = t.marginX ?? 88

  return (
    <g data-paper-bg="true" transform={`translate(0, ${top})`}>
      {customPaperUrl ? (
        <>
          <rect x={0} y={0} width={W} height={H} fill="#FFFFFF" />
          <image href={customPaperUrl} x={0} y={0} width={W} height={H} preserveAspectRatio="xMidYMid slice" pointerEvents="none" />
        </>
      ) : (
        <>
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
        </>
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
