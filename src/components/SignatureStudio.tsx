import { SpeedButton, speedMultiplier, DEFAULT_SPEED, type SpeedId } from './ui/SpeedButton'
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Check, Copy, Download, Droplet, FileCode2, PenTool, RotateCw, Signature, SlidersHorizontal, Sparkles, TextCursorInput, Type, X } from 'lucide-react'
import { WET_INK_HANDOFF_KEY, copyCanvasPngToClipboard, downloadBlob } from '../utils/wetInkExport'
import { THUMB_PAGE, WetInkSignatureRenderer, type WetSignatureBitmap } from '../utils/wetInkThumbRenderer'
import { SIGNATURE_INK_IDS, WET_STANDARD_INKS, applyWetInkToSettings, applyWetNibToSettings, toWetText } from '../utils/wetInkPresets'
import { trackExport, trackFeature, useToolChoices } from '../utils/analytics'
import { clearDraft, loadDraft, useAutosave } from '../utils/autosave'
import { readSignatureDraft, slugifySignatureName, type SignatureGalleryDraft } from '../utils/wetSheet'
import { outlinePathsFromPerformance } from '../vendor/wet-ink/export/pen-svg.js'
import { layOutHandwriting } from '../vendor/wet-ink/hand/handwriting.js'
import { LEARNED_HANDS, listWritableWords, shapeWords } from '../vendor/wet-ink/hand/learned-hands.js'
import { performPaths } from '../vendor/wet-ink/hand/pen-motion.js'
import { DEFAULT_PARAMETERS } from '../vendor/wet-ink/presets/default-parameters.js'
import { Button } from './ui/Button'
import { ChipTrack } from './ui/Chip'
import { ColorPickerBar } from './ui/ColorPickerBar'
import { Dock, SheetPanel, usePhone, type DockItem } from './ui/Dock'
import { PagePill } from './ui/PageSwipe'
import { Popover } from './ui/Popover'
import { Swatch } from './ui/Swatch'
import { toast } from './ui/Toast'
import { WetInkStudio } from './WetInkStudio'

interface SignatureStyleSpec {
  id: string
  name: string
  badge: string
  hand: string
  nibId: string
  slant: number
  letterSize: number
}

const SIGNATURE_GALLERY_STYLES: SignatureStyleSpec[] = [
  { id: 'sig-stub', name: 'Signature Stub', badge: 'Top pick', hand: 'j323n', nibId: 'fountain-stub', slant: 14, letterSize: 9.2 },
  { id: 'exec-flex', name: 'Executive Flex', badge: 'Flowing flex', hand: 'j323n', nibId: 'fountain-flex', slant: 14, letterSize: 9.5 },
  { id: 'broad-callig', name: 'Broad Calligraphy', badge: 'Chisel ribbon', hand: 'own', nibId: 'fountain-stub', slant: 14, letterSize: 9.0 },
  { id: 'classic-stub', name: 'Classic Stub', badge: 'Formal nib', hand: 'p8m7r', nibId: 'fountain-stub', slant: 12, letterSize: 9.0 },
  { id: 'classic-fountain', name: 'Classic Fountain', badge: 'Timeless', hand: 'p8m7r', nibId: 'fountain-medium', slant: 14, letterSize: 9.0 },
  { id: 'geo-flex', name: 'Geometric Flex', badge: 'Flowing swell', hand: 'own', nibId: 'fountain-flex', slant: 16, letterSize: 9.0 },
  { id: 'slanted-flex', name: 'Slanted Flex', badge: 'Dynamic italic', hand: '26h2y', nibId: 'fountain-flex', slant: 20, letterSize: 9.2 },
  { id: 'sam-wet', name: 'Sam · Wet Fountain', badge: 'Balanced ink', hand: 'sam', nibId: 'fountain-wet', slant: 14, letterSize: 9.0 },
  { id: 'tall-flex', name: 'Tall Flex', badge: 'Editorial', hand: 'v9xbz', nibId: 'fountain-flex', slant: 16, letterSize: 9.2 },
  { id: 'clean-exec', name: 'Clean Executive', badge: 'Neat minimal', hand: '6djta', nibId: 'fountain-flex', slant: 10, letterSize: 8.8 },
]

const WEIGHT_OPTIONS: Array<{ id: 'fine' | 'normal' | 'bold'; label: string; scale: number }> = [
  { id: 'fine', label: 'Fine', scale: 0.78 },
  { id: 'normal', label: 'Normal', scale: 1.0 },
  { id: 'bold', label: 'Bold', scale: 1.32 },
]

type SheetId = 'name' | 'styles' | 'ink' | 'adjust'
const DOCK_ITEMS: DockItem<SheetId>[] = [
  { label: 'Name', icon: TextCursorInput, panels: [{ value: 'name', label: 'Name' }] },
  { label: 'Styles', icon: Signature, panels: [{ value: 'styles', label: 'Styles' }] },
  { label: 'Ink', icon: Droplet, panels: [{ value: 'ink', label: 'Ink' }] },
  { label: 'Adjust', icon: SlidersHorizontal, panels: [{ value: 'adjust', label: 'Adjust' }] },
]

const LEARNED_HAND_PRIORITY = ['j323n', 'p8m7r', '26h2y', 'sam', 'v9xbz', '6djta']
const SIG_PAGE = THUMB_PAGE

function initialSeeds(): Record<string, number> {
  const out: Record<string, number> = {}
  for (const s of SIGNATURE_GALLERY_STYLES) {
    out[s.id] = 7
  }
  return out
}

interface OutlineBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function buildSignatureSvg(paths: string[], bounds: OutlineBox, inkColor: string, nibWidth: number): { svg: string; width: number; height: number } {
  const pad = Math.max(2.5, nibWidth * 1.8)
  const vx = bounds.minX - pad
  const vy = bounds.minY - pad
  const vw = Math.max(12, bounds.maxX - bounds.minX + pad * 2)
  const vh = Math.max(8, bounds.maxY - bounds.minY + pad * 2)
  const pathEls = paths.map((d) => `    <path d="${d}" />`).join('\n')
  const svg = [
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx.toFixed(2)} ${vy.toFixed(2)} ${vw.toFixed(2)} ${vh.toFixed(2)}" width="${Math.round(vw * 10)}" height="${Math.round(vh * 10)}">`,
    `  <g fill="${inkColor}">`,
    pathEls,
    '  </g>',
    '</svg>',
  ].join('\n')
  return { svg, width: vw, height: vh }
}

async function rasterizeSignatureCanvas(
  svgText: string,
  viewW: number,
  viewH: number,
  targetLongEdge = 2000
): Promise<HTMLCanvasElement> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error('PNG conversion failed'))
      im.src = url
    })
    const scale = targetLongEdge / Math.max(1, Math.max(viewW, viewH))
    const out = document.createElement('canvas')
    out.width = Math.max(1, Math.round(viewW * scale))
    out.height = Math.max(1, Math.round(viewH * scale))
    out.getContext('2d')!.drawImage(img, 0, 0, out.width, out.height)
    return out
  } finally {
    URL.revokeObjectURL(url)
  }
}


const SIGNATURE_STARTER_NAMES = [
  'Claire',
  'Daniel',
  'Emma',
  'Grace',
  'Hannah',
  'James',
  'Liam',
  'Lucas',
  'Maya',
  'Noah',
  'Olivia',
  'Oliver',
  'Rachel',
  'Samuel',
  'Sophia',
  'Thomas',
  'Chloe',
  'Ethan',
  'Nora',
  'David',
  'Sarah',
  'Henry',
  'Elena',
  'Alex',
]

export function SignatureStudio() {
  const starterNameRef = useRef<string | null>(null)
  if (starterNameRef.current === null) {
    starterNameRef.current = SIGNATURE_STARTER_NAMES[Math.floor(Math.random() * SIGNATURE_STARTER_NAMES.length)]
  }
  const starterName = starterNameRef.current
  const [studioTab, setStudioTab] = useState<'type' | 'draw'>('type')
  const [drawMounted, setDrawMounted] = useState(false)
  const [name, setName] = useState(starterName)
  const [debouncedName, setDebouncedName] = useState(starterName)
  const [inkColor, setInkColor] = useState('#17171c')
  const [weightId, setWeightId] = useState<'fine' | 'normal' | 'bold'>('bold')
  const [speedId, setSpeedId] = useState<SpeedId>(DEFAULT_SPEED)
  const [exportRes, setExportRes] = useState<'hd' | '4k'>('hd')
  const [slantOffset, setSlantOffset] = useState(0)
  const [debouncedSlant, setDebouncedSlant] = useState(0)
  const [customColorOpen, setCustomColorOpen] = useState(false)
  const phone = usePhone()
  const [sheet, setSheet] = useState<SheetId | null>('name')
  const closeSheet = (id: SheetId) => setSheet((s) => (s === id ? null : s))
  const [current, setCurrent] = useState(0)
  const [draftReady, setDraftReady] = useState(false)
  const editedRef = useRef(false)
  const [seeds, setSeeds] = useState<Record<string, number>>(initialSeeds)
  const [synthGen, setSynthGen] = useState(0)
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; styleId: string } | null>(null)
  const [wetAvailable, setWetAvailable] = useState(true)
  const [modelPct, setModelPct] = useState<number | null>(null)
  const [replayCounts, setReplayCounts] = useState<Record<string, number>>({})

  const nameInputRef = useRef<HTMLInputElement>(null)
  const debounceRef = useRef<number | null>(null)
  const slantDebounceRef = useRef<number | null>(null)

  const cacheRef = useRef<Map<string, any>>(new Map())
  const svgCacheRef = useRef<Map<string, { paths: string[]; viewBox: string; bounds: OutlineBox | null }>>(new Map())
  const wetRendererRef = useRef<WetInkSignatureRenderer | null>(null)
  const wetCacheRef = useRef<Map<string, WetSignatureBitmap>>(new Map())
  const [wetBitmaps, setWetBitmaps] = useState<Record<string, { key: string; bitmap: WetSignatureBitmap }>>({})
  const cardRefs = useRef<Record<string, HTMLElement | null>>({})
  const visibleIdsRef = useRef<Set<string>>(new Set(['sig-stub', 'exec-flex', 'broad-callig', 'classic-stub']))
  const workerRef = useRef<Worker | null>(null)
  const reqIdRef = useRef(0)
  const queueRef = useRef<Array<{ clean: string; writableJoined: string; hand: string; cacheKey: string }>>([])
  const inFlightRef = useRef<{ id: number; clean: string; hand: string; cacheKey: string } | null>(null)

  const signatureInks = useMemo(
    () => WET_STANDARD_INKS.filter((c) => (SIGNATURE_INK_IDS as readonly string[]).includes(c.id)),
    []
  )
  const activeWeight = WEIGHT_OPTIONS.find((w) => w.id === weightId) ?? WEIGHT_OPTIONS[1]

  /** One renderer for the gallery and the downloads, made again if the browser took the GPU away. */
  const getWetRenderer = useCallback(() => {
    if (!wetRendererRef.current || wetRendererRef.current.lost) {
      wetRendererRef.current?.dispose()
      wetRendererRef.current = new WetInkSignatureRenderer()
    }
    return wetRendererRef.current
  }, [])

  // Start on the GPU work right away, while the page and the handwriting model load.
  useEffect(() => void getWetRenderer(), [getWetRenderer])

  const pumpWorkerQueue = useCallback(() => {
    if (inFlightRef.current || !queueRef.current.length || !workerRef.current) return
    while (queueRef.current.length) {
      const next = queueRef.current.shift()!
      if (cacheRef.current.has(next.cacheKey)) continue
      const id = ++reqIdRef.current
      inFlightRef.current = { id, clean: next.clean, hand: next.hand, cacheKey: next.cacheKey }
      workerRef.current.postMessage({ id, text: next.writableJoined, hand: next.hand, look: LEARNED_HANDS[next.hand] })
      return
    }
  }, [])

  useEffect(() => {
    const worker = new Worker(new URL('../vendor/wet-ink/hand/pengpt/worker.js', import.meta.url), {
      type: 'module',
    })
    workerRef.current = worker

    worker.onmessage = ({ data }: MessageEvent<{ id: number; words?: any[]; problem?: string; percent?: number }>) => {
      if (data.percent !== undefined) return setModelPct(data.percent)
      setModelPct(null)
      const cur = inFlightRef.current
      if (!cur || data.id !== cur.id) return
      inFlightRef.current = null
      const shaped = shapeWords(cur.clean, data.words ?? [], cur.hand)
      if (!data.problem && shaped.some(Boolean)) {
        cacheRef.current.set(cur.cacheKey, shaped)
      } else {
        // Store procedural fallback sentinel only if worker failed, to stop endless retry loops
        cacheRef.current.set(cur.cacheKey, [])
      }
      setSynthGen((g) => g + 1)
      pumpWorkerQueue()
    }

    worker.onerror = () => {
      const cur = inFlightRef.current
      inFlightRef.current = null
      if (cur) {
        cacheRef.current.set(cur.cacheKey, [])
        setSynthGen((g) => g + 1)
      }
      pumpWorkerQueue()
    }

    return () => {
      if (debounceRef.current) window.clearTimeout(debounceRef.current)
      if (slantDebounceRef.current) window.clearTimeout(slantDebounceRef.current)
      worker.terminate()
      workerRef.current = null
      inFlightRef.current = null
      queueRef.current = []
      wetRendererRef.current?.dispose()
      wetRendererRef.current = null
    }
  }, [pumpWorkerQueue])

  const enqueueHandsForText = useCallback(
    (rawText: string) => {
      const clean = rawText.trim()
      if (!clean) {
        queueRef.current = []
        return
      }
      const writable = listWritableWords(clean)
      if (writable.length === 0) {
        for (const h of LEARNED_HAND_PRIORITY) {
          cacheRef.current.set(`${h}:${clean}`, shapeWords(clean, [], h))
        }
        setSynthGen((g) => g + 1)
        return
      }
      const writableJoined = writable.join(' ')
      const pending: Array<{ clean: string; writableJoined: string; hand: string; cacheKey: string }> = []
      for (const h of LEARNED_HAND_PRIORITY) {
        const cacheKey = `${h}:${clean}`
        if (cacheRef.current.has(cacheKey)) continue
        if (inFlightRef.current?.cacheKey === cacheKey) continue
        pending.push({ clean, writableJoined, hand: h, cacheKey })
      }
      queueRef.current = pending
      pumpWorkerQueue()
    },
    [pumpWorkerQueue]
  )

  useEffect(() => {
    enqueueHandsForText(starterName)
  }, [enqueueHandsForText, starterName])

  useEffect(() => {
    if (!ctxMenu) return
    const close = () => setCtxMenu(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setCtxMenu(null)
    }
    window.addEventListener('mousedown', close)
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('mousedown', close)
      window.removeEventListener('keydown', onKey)
    }
  }, [ctxMenu])

  const scheduleNameUpdate = (val: string, immediate = false) => {
    editedRef.current = true
    setName(val)
    if (debounceRef.current) window.clearTimeout(debounceRef.current)
    if (immediate) {
      setDebouncedName(val)
      enqueueHandsForText(val)
    } else {
      debounceRef.current = window.setTimeout(() => {
        setDebouncedName(val)
        enqueueHandsForText(val)
      }, 220)
    }
  }

  const handleSlantChange = (nextSlant: number) => {
    editedRef.current = true
    setSlantOffset(nextSlant)
    if (slantDebounceRef.current) window.clearTimeout(slantDebounceRef.current)
    slantDebounceRef.current = window.setTimeout(() => {
      setDebouncedSlant(nextSlant)
    }, 90)
  }

  const startFresh = useCallback(() => {
    void clearDraft('signature')
    editedRef.current = false
    setName(starterName)
    setDebouncedName(starterName)
    setInkColor('#17171c')
    setWeightId('bold')
    setExportRes('hd')
    setSpeedId(DEFAULT_SPEED)
    setSlantOffset(0)
    setDebouncedSlant(0)
    enqueueHandsForText(starterName)
  }, [enqueueHandsForText, starterName])

  useEffect(() => {
    let cancelled = false
    const restore = async () => {
      const restored = readSignatureDraft(await loadDraft('signature', 1))
      if (cancelled || editedRef.current) return
      if (restored) {
        setName(restored.name)
        setDebouncedName(restored.name)
        setInkColor(restored.inkColor)
        setWeightId(restored.weightId)
        setExportRes(restored.exportRes)
        setSpeedId(restored.speedId)
        setSlantOffset(restored.slantOffset)
        setDebouncedSlant(restored.slantOffset)
        enqueueHandsForText(restored.name)
        toast('Picked up where you left off', undefined, { label: 'Start fresh', onClick: startFresh })
      }
      if (!cancelled) setDraftReady(true)
    }
    void restore()
    return () => {
      cancelled = true
    }
  }, [enqueueHandsForText, startFresh])

  useAutosave(
    'signature',
    1,
    draftReady,
    () =>
      editedRef.current
        ? ({
            name,
            inkColor,
            weightId,
            exportRes,
            speedId,
            slantOffset,
          } satisfies SignatureGalleryDraft)
        : null,
    [name, inkColor, weightId, exportRes, speedId, slantOffset]
  )

  // The gallery loses its scroll position while the draw pad is open.
  const currentRef = useRef(current)
  currentRef.current = current
  useLayoutEffect(() => {
    if (!phone || studioTab !== 'type' || !currentRef.current) return
    cardRefs.current[SIGNATURE_GALLERY_STYLES[currentRef.current].id]?.scrollIntoView({ block: 'nearest', inline: 'center' })
  }, [phone, studioTab])

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined' || studioTab !== 'type') return
    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const id = (entry.target as HTMLElement).dataset.styleId
          if (!id) continue
          if (entry.isIntersecting) visibleIdsRef.current.add(id)
          else visibleIdsRef.current.delete(id)
        }
      },
      { rootMargin: '200px 0px' }
    )
    for (const style of SIGNATURE_GALLERY_STYLES) {
      const el = cardRefs.current[style.id]
      if (el) io.observe(el)
    }
    return () => io.disconnect()
  }, [studioTab])

  interface CardGeoData {
    nibWidth: number
    waiting: boolean
    perf: any | null
    settings: Record<string, any> | null
    cardSeed: number
    geoKey: string
  }

  const cardGeoMap = useMemo(() => {
    void synthGen
    const clean = debouncedName.trim()
    const out: Record<string, CardGeoData> = {}

    for (const style of SIGNATURE_GALLERY_STYLES) {
      const cardSeed = seeds[style.id] ?? 7
      if (!clean) {
        out[style.id] = {
          nibWidth: 0.6,
          waiting: false,
          perf: null,
          settings: null,
          cardSeed,
          geoKey: '',
        }
        continue
      }

      const settings: Record<string, any> = {
        ...DEFAULT_PARAMETERS,
        letters: style.hand,
        letterSize: style.letterSize,
        slant: Math.max(-15, Math.min(35, style.slant + debouncedSlant)),
        variation: 0.75,
        calligraphy: false,
      }
      applyWetNibToSettings(settings, style.nibId, null)
      settings.nibWidth = Math.max(0.28, Number(settings.nibWidth) * activeWeight.scale)
      if (style.nibId === 'fountain-flex') {
        settings.nibWidth = Math.max(0.56, Number(settings.nibWidth))
        settings.pressureVariation = 0.82
        settings.flex = 1.18
      }

      let rawPaths: any[] = []
      let waiting = false

      if (style.hand === 'own') {
        rawPaths = layOutHandwriting(clean, settings, SIG_PAGE, cardSeed)
      } else {
        const cached = cacheRef.current.get(`${style.hand}:${clean}`)
        if (cached === undefined) {
          waiting = true
        } else {
          rawPaths = layOutHandwriting(clean, settings, SIG_PAGE, cardSeed, cached)
        }
      }

      if (!rawPaths.length) {
        out[style.id] = {
          nibWidth: settings.nibWidth,
          waiting,
          perf: null,
          settings: null,
          cardSeed,
          geoKey: '',
        }
        continue
      }

      const perf = performPaths(rawPaths, settings, SIG_PAGE, cardSeed, { calligraphic: false })
      if (!perf?.x?.length) {
        out[style.id] = {
          nibWidth: settings.nibWidth,
          waiting: false,
          perf: null,
          settings: null,
          cardSeed,
          geoKey: '',
        }
        continue
      }

      const geoKey = `${clean}|${style.id}|${cardSeed}|${weightId}|${debouncedSlant}`
      out[style.id] = {
        nibWidth: settings.nibWidth,
        waiting: false,
        perf,
        settings,
        cardSeed,
        geoKey,
      }
    }
    return out
  }, [activeWeight.scale, debouncedName, debouncedSlant, seeds, synthGen, weightId])

  const computeSvgOutline = useCallback(
    (styleId: string): { paths: string[]; viewBox: string; bounds: OutlineBox | null } => {
      const card = cardGeoMap[styleId]
      if (!card?.perf || !card.settings || !card.geoKey) {
        return { paths: [], viewBox: '0 0 100 32', bounds: null }
      }
      const cached = svgCacheRef.current.get(card.geoKey)
      if (cached) return cached

      const outlined = outlinePathsFromPerformance(card.perf, card.settings) as {
        paths: string[]
        bounds: OutlineBox | null
      }
      if (!outlined.paths.length || !outlined.bounds) {
        const empty = { paths: [], viewBox: '0 0 100 32', bounds: null }
        svgCacheRef.current.set(card.geoKey, empty)
        return empty
      }

      const b = outlined.bounds
      const w = Math.max(12, b.maxX - b.minX)
      const h = Math.max(8, b.maxY - b.minY)
      const padX = Math.max(4, w * 0.14)
      const padY = Math.max(3, h * 0.22)
      const viewBox = `${(b.minX - padX).toFixed(2)} ${(b.minY - padY).toFixed(2)} ${(w + padX * 2).toFixed(2)} ${(h + padY * 2).toFixed(2)}`
      const entry = { paths: outlined.paths, viewBox, bounds: b }
      if (svgCacheRef.current.size >= 120) {
        const oldestKey = svgCacheRef.current.keys().next().value
        if (oldestKey) svgCacheRef.current.delete(oldestKey)
      }
      svgCacheRef.current.set(card.geoKey, entry)
      return entry
    },
    [cardGeoMap]
  )

  useEffect(() => {
    if (studioTab !== 'type') return

    const cacheHits: Record<string, { key: string; bitmap: WetSignatureBitmap }> = {}
    const visibleQueue: Array<{ styleId: string; card: CardGeoData; renderKey: string }> = []
    const offscreenQueue: Array<{ styleId: string; card: CardGeoData; renderKey: string }> = []

    for (const style of SIGNATURE_GALLERY_STYLES) {
      const card = cardGeoMap[style.id]
      if (!card?.geoKey || !card.perf || !card.settings) continue
      const renderKey = `${card.geoKey}|${inkColor}`
      const cached = wetCacheRef.current.get(renderKey)
      if (cached) {
        cacheHits[style.id] = { key: renderKey, bitmap: cached }
      } else if (visibleIdsRef.current.has(style.id)) {
        visibleQueue.push({ styleId: style.id, card, renderKey })
      } else {
        offscreenQueue.push({ styleId: style.id, card, renderKey })
      }
    }

    if (Object.keys(cacheHits).length > 0) {
      setWetBitmaps((prev) => {
        let changed = false
        for (const [id, entry] of Object.entries(cacheHits)) {
          if (prev[id]?.key !== entry.key) {
            changed = true
            break
          }
        }
        return changed ? { ...prev, ...cacheHits } : prev
      })
    }

    const queue = [...visibleQueue, ...offscreenQueue]
    if (!queue.length) return

    const renderer = getWetRenderer()
    let cancelled = false
    let rafId = 0
    let timerId = 0

    const pumpFrame = () => {
      if (cancelled || !queue.length) return
      const next = queue.shift()!
      const runSettings = { ...next.card.settings! }
      applyWetInkToSettings(runSettings, inkColor, null)
      const bitmap = renderer.render(next.card.perf, runSettings, next.card.cardSeed)
      if (bitmap && !cancelled) {
        if (wetCacheRef.current.size >= 120) {
          const oldestKey = wetCacheRef.current.keys().next().value
          if (oldestKey) wetCacheRef.current.delete(oldestKey)
        }
        wetCacheRef.current.set(next.renderKey, bitmap)
        setWetBitmaps((prev) => ({
          ...prev,
          [next.styleId]: { key: next.renderKey, bitmap },
        }))
      }
      if (!cancelled && queue.length) {
        timerId = window.setTimeout(() => {
          if (!cancelled) rafId = requestAnimationFrame(pumpFrame)
        }, 8)
      }
    }

    void renderer.ready().then(() => {
      if (cancelled) return
      setWetAvailable(renderer.available)
      if (renderer.available) rafId = requestAnimationFrame(pumpFrame)
    })
    return () => {
      cancelled = true
      window.clearTimeout(timerId)
      cancelAnimationFrame(rafId)
    }
  }, [cardGeoMap, getWetRenderer, inkColor, studioTab])

  useToolChoices(
    {
      ink: WET_STANDARD_INKS.find((x) => x.color.toLowerCase() === inkColor.toLowerCase())?.label ?? 'Custom',
      pen: activeWeight.label,
    },
    '',
    studioTab === 'type'
  )

  const slug = useMemo(() => slugifySignatureName(name), [name])
  const wetInfo = useMemo(() => toWetText(name), [name])
  const debouncedWetInfo = useMemo(() => toWetText(debouncedName), [debouncedName])

  const getExportCanvas = async (styleId: string): Promise<HTMLCanvasElement | null> => {
    const data = cardGeoMap[styleId]
    if (!data?.perf || !data.settings) return null
    const targetWidth = exportRes === '4k' ? 3840 : 2400
    const renderer = getWetRenderer()
    await renderer.ready()
    if (renderer.available) {
      const runSettings = { ...data.settings }
      applyWetInkToSettings(runSettings, inkColor, null)
      const hiRes = renderer.render(data.perf, runSettings, data.cardSeed, targetWidth)
      if (hiRes?.canvas) return hiRes.canvas
    }
    const outlined = computeSvgOutline(styleId)
    if (!outlined.paths.length || !outlined.bounds) return null
    const { svg, width, height } = buildSignatureSvg(outlined.paths, outlined.bounds, inkColor, data.nibWidth)
    return rasterizeSignatureCanvas(svg, width, height, targetWidth)
  }

  const handleSavePng = async (styleId: string) => {
    const canvas = await getExportCanvas(styleId)
    if (!canvas) return
    const blob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    )
    trackExport('png', { hand: styleId })
    downloadBlob(blob, `${slug}-${styleId}-signature.png`)
    toast('Downloaded transparent signature PNG')
  }

  const handleCopyPng = async (styleId: string) => {
    const canvas = await getExportCanvas(styleId)
    if (!canvas) return
    trackExport('copy', { hand: styleId })
    const res = await copyCanvasPngToClipboard(canvas, `${slug}-${styleId}-signature.png`)
    setCopiedId(styleId)
    setTimeout(() => setCopiedId((cur) => (cur === styleId ? null : cur)), 1600)
    toast(res === 'clipboard' ? 'Copied transparent signature PNG' : 'Downloaded transparent signature PNG')
  }

  const handleDownloadSvg = (styleId: string) => {
    const data = cardGeoMap[styleId]
    if (!data?.perf) return
    const outlined = computeSvgOutline(styleId)
    if (!outlined.paths.length || !outlined.bounds) return
    const { svg } = buildSignatureSvg(outlined.paths, outlined.bounds, inkColor, data.nibWidth)
    trackExport('svg', { hand: styleId })
    downloadBlob(new Blob([svg], { type: 'image/svg+xml;charset=utf-8' }), `${slug}-${styleId}-signature.svg`)
    toast('Downloaded signature SVG')
  }

  const handlePolishInWetInk = (styleId: string) => {
    if (!name.trim()) return
    trackFeature('open in wet ink')
    const style = SIGNATURE_GALLERY_STYLES.find((s) => s.id === styleId) ?? SIGNATURE_GALLERY_STYLES[0]
    try {
      sessionStorage.setItem(
        WET_INK_HANDOFF_KEY,
        JSON.stringify({
          text: name.trim() || starterName,
          title: 'My Signature',
          hand: style.hand,
          nibId: style.nibId,
          slant: Math.max(-15, Math.min(35, style.slant + slantOffset)),
          letterSize: style.letterSize,
          seed: seeds[style.id] ?? 7,
          inkColor,
          ruling: 'none',
          paperPreset: 'Smooth notebook',
        })
      )
      window.location.href = '/wet-ink/?from=editor'
    } catch {
      window.location.href = '/wet-ink/'
    }
  }

  const handleRerollAll = () => {
    trackFeature('new take')
    const next: Record<string, number> = {}
    SIGNATURE_GALLERY_STYLES.forEach((s) => {
      next[s.id] = Math.floor(Math.random() * 10000)
    })
    setSeeds(next)
  }

  const handleRerollOne = (styleId: string) => {
    trackFeature('new take')
    setSeeds((prev) => ({ ...prev, [styleId]: Math.floor(Math.random() * 10000) }))
  }

  const handleReplayOne = (styleId: string) => {
    setReplayCounts((prev) => ({ ...prev, [styleId]: (prev[styleId] ?? 0) + 1 }))
  }

  const slantFill = `${((slantOffset - -8) / (12 - -8)) * 100}%`

  return (
    <div className="app-shell">
      <div className="ed-page">
        <section className="ed-hero" aria-labelledby="sig-hero-title">
          <h1 id="sig-hero-title" className="ed-hero-title">
            Create a handwritten <span className="ed-hero-hand">signature</span> PNG
          </h1>
          <p className="ed-hero-lede">
            Type your name to compare 10 signature styles, or draw your own. Save a clean transparent PNG for PDFs, emails,
            and docs.
          </p>
        </section>

        <section className="ed-card" aria-label="Handwritten Signature Studio">
          <div className="sig-mode-bar">
            <ChipTrack
              variant="dark"
              className="sig-mode-tabs"
              label="Signature creation method"
              value={studioTab}
              onChange={(next) => {
                if (next === 'draw') setDrawMounted(true)
                setSheet(null)
                setStudioTab(next)
              }}
              options={[
                {
                  value: 'type',
                  label: (
                    <>
                      <Type size={14} aria-hidden="true" />
                      <span>Type Signature</span>
                    </>
                  ),
                },
                {
                  value: 'draw',
                  label: (
                    <>
                      <PenTool size={14} aria-hidden="true" />
                      <span>Draw Signature</span>
                    </>
                  ),
                },
              ]}
            />
            <span className="sig-mode-hint">
              {studioTab === 'type'
                ? '10 calligraphic nib & hand styles · Transparent PNG & SVG'
                : 'Live wet-ink pad · Mouse, trackpad, or stylus'}
            </span>
          </div>

          {drawMounted && (
            <div style={{ display: studioTab === 'draw' ? 'contents' : 'none' }}>
              <WetInkStudio preset="signature" embedded active={studioTab === 'draw'} initialInkColor={inkColor} />
            </div>
          )}

          <div className="sig-type-shell" style={{ display: studioTab === 'type' ? undefined : 'none' }}>
            <Dock open={sheet} onOpen={setSheet} items={DOCK_ITEMS.map((d) => (d.label === 'Ink' ? { ...d, dot: inkColor } : d))}>
              {phone && (
                <header className="ed-top">
                  <Button tone="ghost" disabled={!name.trim()} onClick={handleRerollAll}>
                    <span className="ui-btn-icon" aria-hidden="true">
                      <RotateCw size={16} />
                    </span>
                    New takes
                  </Button>
                </header>
              )}
              <div className="sig-controls-bar">
                <SheetPanel open={sheet === 'name'} label="Name" onClose={() => closeSheet('name')}>
                <div className="sig-name-row">
                  <label className="sig-name-wrap">
                    <span className="sig-name-kicker">Name</span>
                    <input
                      ref={nameInputRef}
                      type="text"
                      className="sig-name-input"
                      aria-label="Your name"
                      maxLength={44}
                      value={name}
                      placeholder="Type your name…"
                      onChange={(e) => scheduleNameUpdate(e.target.value, false)}
                    />
                    {name && (
                      <button
                        type="button"
                        className="sig-name-clear"
                        aria-label="Clear name"
                        onClick={() => {
                          scheduleNameUpdate('', true)
                          nameInputRef.current?.focus()
                        }}
                      >
                        <X size={14} />
                      </button>
                    )}
                  </label>

                  {!phone && (
                    <Button tone="ghost" size="md" disabled={!name.trim()} onClick={handleRerollAll}>
                      <span className="ui-btn-icon" aria-hidden="true">
                        <RotateCw size={14} />
                      </span>
                      New takes
                    </Button>
                  )}
                </div>

                {wetInfo.unsupported.length > 0 && (
                  <div className="sig-pen-warn" role="status">
                    <span>
                      {!wetInfo.text.trim()
                        ? "These letters aren't supported yet. Draw it instead."
                        : `Can't write ${wetInfo.unsupported.slice(0, 6).join(' ')}${wetInfo.unsupported.length > 6 ? '…' : ''} yet, so it's left out.`}
                    </span>
                    <button
                      type="button"
                      className="sig-pen-warn-btn"
                      onClick={() => {
                        setDrawMounted(true)
                        setStudioTab('draw')
                      }}
                    >
                      {!wetInfo.text.trim() ? 'Open Draw pad' : 'Draw it instead'}
                    </button>
                  </div>
                )}

                </SheetPanel>

                <div className="sig-style-row">
                  <SheetPanel open={sheet === 'ink'} label="Ink" onClose={() => closeSheet('ink')}>
                  <div className="sig-ctrl-group" role="group" aria-label="Ink color">
                    <span className="sig-ctrl-label">Color</span>
                    <div className="sig-swatches">
                      {signatureInks.map((c) => (
                        <Swatch
                          key={c.id}
                          label={c.label}
                          color={c.color}
                          selected={inkColor.toLowerCase() === c.color.toLowerCase()}
                          onClick={() => {
                            editedRef.current = true
                            setInkColor(c.color)
                          }}
                        />
                      ))}
                      <Popover
                        label="Custom ink color"
                        open={customColorOpen}
                        onOpenChange={setCustomColorOpen}
                        className="ed-popover ed-popover-slim"
                        triggerClassName="sig-custom-swatch-trigger"
                        trigger={
                          <span className="ui-swatch" data-ink="custom" aria-hidden="true" />
                        }
                        triggerProps={{
                          'aria-label': 'Custom ink color',
                          title: 'Custom ink color',
                        }}
                      >
                        <div className="tool-pop-sec">
                          <span className="wet-quality-label">Custom ink</span>
                          <ColorPickerBar
                            color={inkColor}
                            onPickStart={() => setCustomColorOpen(false)}
                            onChange={(hex) => {
                              editedRef.current = true
                              setInkColor(hex)
                            }}
                          />
                        </div>
                      </Popover>
                    </div>
                  </div>

                  </SheetPanel>

                  <SheetPanel open={sheet === 'adjust'} label="Adjust" onClose={() => closeSheet('adjust')}>
                  <div className="sig-adjust-group">
                    <div className="sig-ctrl-group" role="group" aria-label="Nib thickness">
                      <span className="sig-ctrl-label">Weight</span>
                      <ChipTrack
                        variant="segment"
                        className="sig-weight-pills"
                        label="Nib thickness"
                        value={weightId}
                        onChange={(next) => {
                          editedRef.current = true
                          setWeightId(next)
                        }}
                        options={WEIGHT_OPTIONS.map((w) => ({ value: w.id, label: w.label }))}
                      />
                    </div>

                    <div className="sig-ctrl-group" role="group" aria-label="Export resolution">
                      <span className="sig-ctrl-label">Export</span>
                      <ChipTrack
                        variant="segment"
                        className="sig-weight-pills"
                        label="Export resolution"
                        value={exportRes}
                        onChange={(next) => {
                          editedRef.current = true
                          setExportRes(next)
                        }}
                        options={[
                          { value: 'hd', label: 'Full HD' },
                          { value: '4k', label: '4K' },
                        ]}
                      />
                    </div>

                    <SpeedButton
                      value={speedId}
                      onChange={(next) => {
                        editedRef.current = true
                        setSpeedId(next)
                      }}
                    />

                    <label className="sig-ctrl-group sig-slant-ctrl">
                      <span className="sig-ctrl-label">
                        Slant {slantOffset > 0 ? `+${slantOffset}°` : `${slantOffset}°`}
                      </span>
                      <input
                        type="range"
                        min={-8}
                        max={12}
                        step={1}
                        value={slantOffset}
                        aria-valuetext={`${slantOffset > 0 ? `+${slantOffset}` : slantOffset} degrees`}
                        style={{ '--fill': slantFill } as React.CSSProperties}
                        onChange={(e) => handleSlantChange(Number(e.target.value))}
                      />
                    </label>
                  </div>
                  </SheetPanel>
                </div>
              </div>

              {phone && (
                <SheetPanel open={sheet === 'styles'} label="Styles" onClose={() => closeSheet('styles')}>
                  <div className="sig-style-grid" role="group" aria-label="Signature styles">
                    {SIGNATURE_GALLERY_STYLES.map((style, i) => (
                      <button
                        key={style.id}
                        type="button"
                        className="sig-style-pick"
                        aria-pressed={i === current}
                        onClick={() => {
                          closeSheet('styles')
                          cardRefs.current[style.id]?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' })
                        }}
                      >
                        <span className="sig-style-art">
                          {wetBitmaps[style.id] && <img src={wetBitmaps[style.id].bitmap.dataUrl} alt="" />}
                        </span>
                        {style.name}
                      </button>
                    ))}
                  </div>
                </SheetPanel>
              )}

              <div
                onScroll={
                  phone
                    ? (e) => {
                        const el = e.currentTarget
                        if (!el.clientWidth) return
                        setCurrent(Math.round((el.scrollLeft / Math.max(1, el.scrollWidth - el.clientWidth)) * (SIGNATURE_GALLERY_STYLES.length - 1)))
                      }
                    : undefined
                }
                className="sig-gallery"
                role="list"
                aria-label="Signature style gallery"
                style={{ '--sig-write-dur': `${Math.round(680 / speedMultiplier(speedId))}ms` } as React.CSSProperties}
              >
                {SIGNATURE_GALLERY_STYLES.map((style, index) => {
                  const rendered = cardGeoMap[style.id]
                  const ready = Boolean(rendered?.perf)
                  const loading = Boolean(rendered?.waiting && name.trim())
                  const expectedKey = rendered?.geoKey ? `${rendered.geoKey}|${inkColor}` : ''
                  const wetEntry = wetBitmaps[style.id]
                  const wetReady = Boolean(ready && expectedKey && wetEntry && wetEntry.key === expectedKey)
                  const fallbackSvg = ready && !wetReady && !wetAvailable ? computeSvgOutline(style.id) : null
                  return (
                    <article
                      key={style.id}
                      ref={(el) => {
                        cardRefs.current[style.id] = el
                      }}
                      data-style-id={style.id}
                      role="listitem"
                      className="sig-card"
                      onContextMenu={(e) => {
                        if (!ready) return
                        e.preventDefault()
                        setCtxMenu({
                          styleId: style.id,
                          x: Math.min(e.clientX, window.innerWidth - 230),
                          y: Math.min(e.clientY, window.innerHeight - 250),
                        })
                      }}
                    >
                      <header className="sig-card-head">
                        <div className="sig-card-title-group">
                          <span className={index === 0 ? 'sig-card-rank is-top' : 'sig-card-rank'}>{index + 1}</span>
                          <span className="sig-card-name">{style.name}</span>
                          <span className={index === 0 ? 'sig-card-badge is-top' : 'sig-card-badge'}>{style.badge}</span>
                        </div>
                        <div className="sig-card-head-tools">
                          <button
                            type="button"
                            className="sig-icon-btn sig-icon-reroll"
                            title="New handwritten take"
                            aria-label={`New take for ${style.name}`}
                            disabled={!name.trim()}
                            onClick={() => handleRerollOne(style.id)}
                          >
                            <RotateCw size={13} />
                          </button>
                          <button
                            type="button"
                            className="sig-icon-btn"
                            title="Polish in Wet Ink Studio"
                            aria-label={`Polish ${style.name} in Wet Ink`}
                            disabled={!ready}
                            onClick={() => handlePolishInWetInk(style.id)}
                          >
                            <Sparkles size={13} />
                          </button>
                        </div>
                      </header>

                      <div
                        className={wetReady ? 'sig-card-stage is-clickable' : 'sig-card-stage'}
                        title={wetReady ? 'Click to replay writing animation' : undefined}
                        onClick={wetReady ? () => handleReplayOne(style.id) : undefined}
                      >
                        <div className="sig-card-guide" aria-hidden="true">
                          <span className="sig-card-rule" />
                        </div>

                        {loading || (ready && !wetReady && wetAvailable) ? (
                          <div className="sig-card-shimmer" aria-hidden="true">
                            <div className="sheet-shimmer-bar sig-shimmer-bar" style={{ background: inkColor }} />
                            {loading && modelPct !== null && <span className="hand-loading">Loading handwriting {modelPct}%</span>}
                          </div>
                        ) : wetReady ? (
                          <img
                            key={`${wetEntry.key}:${replayCounts[style.id] ?? 0}`}
                            src={wetEntry.bitmap.dataUrl}
                            alt={`${debouncedName} in ${style.name} signature style`}
                            className="sig-card-img"
                            draggable={false}
                            style={{
                              transform: `translate(-50%, ${Math.min(
                                26,
                                Math.max(-8, (1 - wetEntry.bitmap.zeroRow / Math.max(1, wetEntry.bitmap.height)) * 100)
                              ).toFixed(1)}%)`,
                            }}
                          />
                        ) : fallbackSvg && fallbackSvg.paths.length > 0 ? (
                          <svg
                            viewBox={fallbackSvg.viewBox}
                            preserveAspectRatio="xMidYMid meet"
                            className="sig-card-svg"
                            role="img"
                            aria-label={`${debouncedName} in ${style.name} signature style`}
                          >
                            <g fill={inkColor}>
                              {fallbackSvg.paths.map((d, idx) => (
                                <path key={idx} d={d} />
                              ))}
                            </g>
                          </svg>
                        ) : (
                          <span className="sig-card-empty">
                            {debouncedName.trim() && !debouncedWetInfo.text.trim()
                              ? 'Not supported in typed styles'
                              : 'Type your name above'}
                          </span>
                        )}
                      </div>

                      <footer className="sig-card-actions">
                        <Button
                          tone="accent"
                          size="sm"
                          disabled={!ready}
                          onClick={() => void handleSavePng(style.id)}
                        >
                          <span className="ui-btn-icon" aria-hidden="true">
                            <Download size={13} />
                          </span>
                          Save PNG
                        </Button>
                        <Button
                          tone="ghost"
                          size="sm"
                          disabled={!ready}
                          onClick={() => void handleCopyPng(style.id)}
                        >
                          <span
                            className={copiedId === style.id ? 'ui-btn-icon ui-btn-icon-swap' : 'ui-btn-icon'}
                            aria-hidden="true"
                          >
                            {copiedId === style.id ? <Check size={13} /> : <Copy size={13} />}
                          </span>
                          {copiedId === style.id ? 'Copied' : 'Copy PNG'}
                        </Button>
                        <Button
                          tone="ghost"
                          size="sm"
                          disabled={!ready}
                          onClick={() => handleDownloadSvg(style.id)}
                        >
                          <span className="ui-btn-icon" aria-hidden="true">
                            <FileCode2 size={13} />
                          </span>
                          SVG
                        </Button>
                      </footer>
                    </article>
                  )
                })}
              </div>
              <PagePill
                noun="Style"
                index={current}
                count={SIGNATURE_GALLERY_STYLES.length}
                onOpen={() => setSheet((s) => (s === 'styles' ? null : 'styles'))}
              />

              {ctxMenu && (
                <div
                  className="sheet-ctx-menu"
                  style={{ left: ctxMenu.x, top: ctxMenu.y }}
                  onMouseDown={(e) => e.stopPropagation()}
                  role="menu"
                >
                  <button
                    type="button"
                    className="sheet-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      const target = ctxMenu.styleId
                      setCtxMenu(null)
                      handleRerollOne(target)
                    }}
                  >
                    <span>New take for this style</span>
                  </button>
                  <button
                    type="button"
                    className="sheet-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      const target = ctxMenu.styleId
                      setCtxMenu(null)
                      void handleCopyPng(target)
                    }}
                  >
                    <span>Copy Transparent PNG</span>
                  </button>
                  <button
                    type="button"
                    className="sheet-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      const target = ctxMenu.styleId
                      setCtxMenu(null)
                      void handleSavePng(target)
                    }}
                  >
                    <span>Download Transparent PNG</span>
                  </button>
                  <button
                    type="button"
                    className="sheet-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      const target = ctxMenu.styleId
                      setCtxMenu(null)
                      handleDownloadSvg(target)
                    }}
                  >
                    <span>Download Vector SVG</span>
                  </button>
                  <div className="sheet-ctx-sep" />
                  <button
                    type="button"
                    className="sheet-ctx-item"
                    role="menuitem"
                    onClick={() => {
                      const target = ctxMenu.styleId
                      setCtxMenu(null)
                      handlePolishInWetInk(target)
                    }}
                  >
                    <span>Polish in Wet Ink</span>
                  </button>
                </div>
              )}
            </Dock>
            </div>
        </section>
      </div>
    </div>
  )
}
