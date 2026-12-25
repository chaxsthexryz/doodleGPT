import { READY_DOODLES } from '../data/readyDoodles'
import type { ReadyPage, ReadyText } from '../data/readyPages'
import { DEFAULT_INK_TRANSFORM, fitDoodleStrokes, type CanvasDoodleData, type CanvasImageItem, renderTextLayerDataUrl, type CanvasTextData } from './canvasOverlays'
import { plainDoodlePicture } from './doodlePaths'
import { loadTextFont, textFont } from './textFonts'
import { WET_NIB_PRESETS } from './wetInkPresets'
import type { WetSheetStyle, WetStudioPage } from './wetSheet'

/** Pixels per millimetre of the pictures the editor draws for text boxes (3054 px on a 280 mm sheet). */
const TEXT_PX_PER_MM = 3054 / 280

export const readyPreview = (id: string) => `/art/ready/${id}.webp`

/** What the builder needs from the editor. */
export interface ReadyPen {
  /** Null until the ink canvas is up. */
  ink: () => {
    warmFloating: () => Promise<void>
    /** Null while the handwriting model has not written these words yet. */
    reflowFloatingText: (data: CanvasTextData, wrapMm: number) => unknown
    /** Null in browsers without wet ink. */
    renderDoodle: (data: CanvasDoodleData) => { dataUrl: string; width: number; height: number } | null
  } | null
  drawText: (data: CanvasTextData) => { src: string; width: number; height: number; pending: boolean; isWet: boolean }
  /** The page's shape, width over height. */
  aspect: (page: Pick<WetStudioPage, 'style' | 'bgMode' | 'bgPhoto'>) => number
  solidColor: (hex: string, aspect: number) => WetStudioPage['bgPhoto']
}

/** After this the page opens with stand-in letters; the editor redraws them once the handwriting model is there. */
const MODEL_WAIT_MS = 45_000

/** Lets the page breathe between two drawings. */
const pause = (ms = 0) => new Promise((done) => window.setTimeout(done, ms))

function linesOf(paths: string[]): CanvasDoodleData['strokes'] {
  const path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  return paths.map((d) => {
    path.setAttribute('d', d)
    const length = path.getTotalLength()
    const steps = Math.max(2, Math.ceil(length / 2.5))
    return Array.from({ length: steps + 1 }, (_, i): [number, number] => {
      const p = path.getPointAtLength((length * i) / steps)
      return [p.x, p.y]
    })
  })
}

/** The photo goes into the page itself, like an upload, so drafts and SVG downloads hold it. */
async function loadPhoto(id: string): Promise<NonNullable<WetStudioPage['bgPhoto']>> {
  const res = await fetch(`/art/ready/${id}-photo.jpg`)
  // A missing file can come back as the site's HTML page.
  if (!res.ok || !res.headers.get('content-type')?.startsWith('image/')) throw new Error(`Photo ${res.status}`)
  const blob = await res.blob()
  const src = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(reader.result as string)
    reader.onerror = () => reject(reader.error)
    reader.readAsDataURL(blob)
  })
  const im = new Image()
  im.src = src
  await im.decode()
  return { src, name: `${id}.jpg`, width: im.naturalWidth, height: im.naturalHeight }
}

const flexOf = (nib: string) => WET_NIB_PRESETS.find((n) => n.id === nib)!.flex

const textData = (t: Omit<ReadyText, 'x' | 'y'>, wrapWidthMm: number, seed: number): CanvasTextData => ({
  text: t.text,
  color: t.ink,
  font: 'hand',
  renderMode: 'wet-ink',
  hand: t.hand,
  nibId: t.nib,
  specialInkId: t.finish ?? null,
  letterSize: t.size,
  nibWidth: t.nibWidth,
  flex: flexOf(t.nib),
  variation: t.loose ?? 0.75,
  wrapWidthMm,
  seed,
})

/** A ready-made page as an ordinary page: every part is drawn here by the editor's own pen, so it can be edited like any other. */
export async function buildReadyPage(ready: ReadyPage, base: WetSheetStyle, pen: ReadyPen, stopped: () => boolean): Promise<WetStudioPage | null> {
  const solid = ready.paper.startsWith('#')
  const photo = ready.paper === 'photo'
  const { main } = ready
  const mainData = textData(main, 100, 0)
  const fonts = (ready.fonts ?? []).map((t) => ({ t, loaded: loadTextFont(t.font, t.text) }))
  const bgPhoto = photo ? await loadPhoto(ready.id) : null
  let ink = pen.ink()
  for (; !ink; ink = pen.ink()) {
    await pause(80)
    if (stopped()) return null
  }
  const until = performance.now() + MODEL_WAIT_MS
  // Asks for the model first, so it downloads while the drawings are made.
  if (main.hand !== 'own') ink.reflowFloatingText(mainData, 100)
  await ink.warmFloating()

  const id = Date.now().toString(36)
  const page: WetStudioPage = {
    id: `page-${id}`,
    text: main.text,
    freehandStrokes: [],
    images: [],
    inkTransform: { ...DEFAULT_INK_TRANSFORM, dxPct: main.shift[0], dyPct: main.shift[1], rotation: main.turn ?? 0 },
    inkHidden: false,
    bgMode: solid || photo ? 'photo' : 'paper',
    bgPhoto,
    style: {
      ...base,
      hand: main.hand,
      nibId: main.nib,
      specialInkId: main.finish ?? null,
      inkColor: main.ink,
      nibWidth: main.nibWidth,
      letterSize: main.size,
      variation: main.loose ?? 0.75,
      flex: flexOf(main.nib),
      paperPreset: solid || photo ? 'Smooth notebook' : ready.paper,
      ruling: ready.ruling ?? 'none',
      canvasSize: ready.size,
      bgColor: solid ? ready.paper : base.bgColor,
      wrapWidthMm: null,
    },
    thumbUrl: readyPreview(ready.id),
  }
  const aspect = pen.aspect(page)
  const widthMm = Math.max(132, 95 * aspect)
  if (solid) page.bgPhoto = pen.solidColor(ready.paper, aspect)

  const add = (item: Pick<CanvasImageItem, 'kind' | 'textData' | 'doodleData' | 'name' | 'src' | 'naturalWidth' | 'naturalHeight' | 'xPct' | 'yPct' | 'widthPct' | 'rotation'>) =>
    page.images.push({ ...item, id: `rdy-${id}-${page.images.length}`, opacity: 1, zOrder: 'front' })

  let wet = true
  for (const [i, d] of ready.doodles.entries()) {
    await pause()
    if (stopped()) return null
    const data: CanvasDoodleData = {
      prompt: d.prompt,
      strokes: fitDoodleStrokes(linesOf(typeof d.art === 'string' ? READY_DOODLES[d.art] : d.art)),
      color: d.ink,
      specialInkId: d.finish ?? null,
      lineWidth: d.line,
      seed: i + 1,
    }
    const drawn = ink.renderDoodle(data)
    wet = drawn !== null
    const pic = drawn ?? plainDoodlePicture(data.strokes, data.color, data.lineWidth * 4)
    add({
      kind: 'doodle',
      doodleData: data,
      name: d.prompt,
      src: pic.dataUrl,
      naturalWidth: pic.width,
      naturalHeight: pic.height,
      xPct: d.x,
      yPct: d.y,
      widthPct: d.width,
      rotation: d.turn ?? 0,
    })
  }
  const wordsReady = async (data: CanvasTextData) => {
    if (!wet || data.hand === 'own') return
    while (!stopped() && performance.now() < until && !ink.reflowFloatingText(data, 100)) await pause(80)
  }
  await wordsReady(mainData)
  for (const [i, t] of ready.texts.entries()) {
    const data = textData(t, widthMm - 16, 40 + i)
    await wordsReady(data)
    await pause()
    if (stopped()) return null
    const pic = pen.drawText(data)
    // Without wet ink the words are a plain font picture, which has its own scale.
    const widthPct = (pic.isWet ? pic.width / TEXT_PX_PER_MM / widthMm : pic.width / 1200) * 100
    add({
      kind: 'text',
      textData: { ...data, pending: pic.pending },
      name: t.text,
      src: pic.src,
      naturalWidth: pic.width,
      naturalHeight: pic.height,
      xPct: t.x,
      yPct: t.y,
      widthPct: Math.min(86, widthPct),
      rotation: t.turn ?? 0,
    })
  }
  for (const { t, loaded } of fonts) {
    // Without its font a box opens in a standard face and stays `pending`: the editor asks for the font once more.
    const pending = !(await loaded)
    if (stopped()) return null
    const data: CanvasTextData = { text: t.text, color: t.ink, font: t.font, renderMode: 'font', pending }
    const pic = renderTextLayerDataUrl(data)
    add({
      kind: 'text',
      textData: data,
      name: t.text.split('\n')[0],
      src: pic.src,
      naturalWidth: pic.width,
      naturalHeight: pic.height,
      xPct: t.x,
      yPct: t.y,
      widthPct: Math.min(100, (((pic.width / textFont(t.font).size) * t.size) / widthMm) * 100),
      rotation: t.turn ?? 0,
    })
  }
  return page
}
