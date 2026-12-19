import type { LetterBlock, PaperTemplate, PenType } from '../types/letter'
import { flatToPolyline, layoutDrawingBlock, layoutHandwritingBlock, leadingIndentSpaces, type StrokePolyline } from './strokeLayout'
import { pageAt, pageTop, sheetHeight, type Pagination } from './paginate'
import { penLook, penStrokePath, resolvePenType, type PenLook } from './penTypes'

interface PreparedStroke {
  points: StrokePolyline
  fullPath: Path2D
}

// Pen looks match the screen (penTypes) except the crayon/pencil SVG texture filters, which a 2D canvas can't apply.
interface PreparedBlock {
  x: number
  y: number
  penType: PenType
  look: PenLook
  strokes: PreparedStroke[]
  totalPoints: number
}

function pickVideoMime(): { mimeType: string; ext: string } {
  const candidates = [
    { mimeType: 'video/mp4;codecs=avc1', ext: 'mp4' },
    { mimeType: 'video/webm;codecs=vp9', ext: 'webm' },
    { mimeType: 'video/webm;codecs=vp8', ext: 'webm' },
    { mimeType: 'video/webm', ext: 'webm' },
  ]
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(c.mimeType)) {
      return c
    }
  }
  return { mimeType: '', ext: 'webm' }
}

async function renderPaperBackgroundImage(
  svgEl: SVGSVGElement,
  width: number,
  height: number
): Promise<HTMLImageElement> {
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  clone.querySelectorAll('[data-ui-only="true"], [data-block-layer="true"]').forEach((el) => el.remove())
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.removeAttribute('style')
  clone.removeAttribute('class')

  const serialized = new XMLSerializer().serializeToString(clone)
  const blob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    return await new Promise<HTMLImageElement>((resolve, reject) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => reject(new Error('Could not render paper background for video'))
      img.src = url
    })
  } finally {
    URL.revokeObjectURL(url)
  }
}

function drawPenNib(ctx: CanvasRenderingContext2D, x: number, y: number, color: string): void {
  ctx.save()
  ctx.translate(x, y)
  ctx.fillStyle = color
  ctx.globalAlpha = 0.3
  ctx.beginPath()
  ctx.arc(0, 0, 3.2, 0, Math.PI * 2)
  ctx.fill()
  ctx.globalAlpha = 1

  ctx.rotate((28 * Math.PI) / 180)
  ctx.fillStyle = '#D4AF6A'
  ctx.strokeStyle = '#4B3717'
  ctx.lineWidth = 1.3
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(-7, -20)
  ctx.lineTo(0, -32)
  ctx.lineTo(7, -20)
  ctx.closePath()
  ctx.fill()
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(0, -16)
  ctx.stroke()

  ctx.fillStyle = '#4B3717'
  ctx.beginPath()
  ctx.arc(0, -16, 1.9, 0, Math.PI * 2)
  ctx.fill()

  ctx.fillStyle = '#1E293B'
  ctx.fillRect(-5, -52, 10, 21)
  ctx.restore()
}

/**
 * Records the letter being written, every page in turn: the frame shows the page the pen is on
 * and turns to the next page when the writing moves there.
 */
export async function exportLetterAsVideo(params: {
  svgEl: SVGSVGElement
  template: PaperTemplate
  blocks: LetterBlock[]
  /** Paginated handwriting (App's paginate() result for these blocks). */
  pages: Pagination
  onProgress?: (pct: number) => void
}): Promise<{ ext: string }> {
  const { svgEl, template, blocks, pages, onProgress } = params
  if (typeof MediaRecorder === 'undefined') {
    throw new Error('This browser does not support video recording')
  }

  const outWidth = template.orientation === 'landscape' ? 1080 : 900
  const outHeight = Math.round((outWidth * template.height) / template.width)
  const scale = outWidth / template.width

  const paperImg = await renderPaperBackgroundImage(svgEl, template.width, sheetHeight(pages.pageCount, template))

  const prepared: PreparedBlock[] = []
  let grandTotalPoints = 0
  for (const block of blocks) {
    if (block.hidden || block.kind === 'image') continue
    if (block.kind === 'freehand') {
      const strokes = block.strokes.map(flatToPolyline)
      const total = strokes.reduce((n, pts) => n + pts.length, 0)
      if (!total) continue
      const look = penLook(block.penType, block.strokeWidth, block.inkColor)
      prepared.push({
        x: 0,
        y: 0,
        penType: block.penType,
        look,
        strokes: strokes.map((pts, i) => ({ points: pts, fullPath: new Path2D(penStrokePath(pts, block.penType, look.width, i)) })),
        totalPoints: total,
      })
      grandTotalPoints += total
      continue
    }
    // Flowing handwriting strokes are already in sheet coordinates; floating notes & doodles are relative to their box.
    const layout =
      block.kind === 'handwriting'
        ? block.floating
          ? layoutHandwritingBlock(block.items, Math.max(120, block.width || 280), block.scale, block.text.split('\n').map(leadingIndentSpaces))
          : (pages.blocks[block.id] ?? { strokes: [], totalPoints: 0 })
        : layoutDrawingBlock(block.points, block.width, block.height)
    if (!layout.totalPoints) continue
    const origin = block.kind === 'handwriting' && !block.floating ? { x: 0, y: 0 } : { x: block.x, y: block.y }
    const penType = resolvePenType(block)
    const look = penLook(penType, block.strokeWidth, block.inkColor)
    const strokes: PreparedStroke[] = layout.strokes.map((pts, i) => ({
      points: pts,
      fullPath: new Path2D(penStrokePath(pts, penType, look.width, i)),
    }))
    prepared.push({
      ...origin,
      penType,
      look,
      strokes,
      totalPoints: layout.totalPoints,
    })
    grandTotalPoints += layout.totalPoints
  }

  if (grandTotalPoints === 0) {
    throw new Error('Write or draw something on the letter before exporting a video')
  }

  const canvas = document.createElement('canvas')
  canvas.width = outWidth
  canvas.height = outHeight
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Could not initialize video canvas')

  const { mimeType, ext } = pickVideoMime()
  const stream = canvas.captureStream(30)
  const recorder = mimeType ? new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 3_500_000 }) : new MediaRecorder(stream)
  const chunks: BlobPart[] = []
  recorder.ondataavailable = (e) => {
    if (e.data && e.data.size > 0) chunks.push(e.data)
  }

  const stopped = new Promise<void>((resolve) => {
    recorder.onstop = () => resolve()
  })

  // Target ~6.5-8.5s of writing + 1.1s hold at 30fps
  const writeSeconds = Math.min(9.0 * pages.pageCount, Math.max(4.5, grandTotalPoints / 320))
  const writeFrames = Math.round(writeSeconds * 30)
  const holdFrames = 33
  const totalFrames = writeFrames + holdFrames

  recorder.start(100)
  let page = 0 // the page on screen; follows the pen tip

  try {
    for (let frameIdx = 0; frameIdx <= totalFrames; frameIdx++) {
      const t0 = performance.now()
      const progress = Math.min(1, frameIdx / writeFrames)
      const targetPoints = Math.floor(progress * grandTotalPoints)

      ctx.save()
      ctx.clearRect(0, 0, outWidth, outHeight)
      const top = pageTop(page, template)
      ctx.drawImage(paperImg, 0, top, template.width, template.height, 0, 0, outWidth, outHeight)
      ctx.scale(scale, scale)
      ctx.translate(0, -top)

      let remaining = targetPoints
      let activeTip: { x: number; y: number; color: string } | null = null

      for (const blk of prepared) {
        if (remaining <= 0) break
        ctx.save()
        ctx.translate(blk.x, blk.y)
        ctx.fillStyle = blk.look.color
        ctx.strokeStyle = blk.look.color
        ctx.lineWidth = blk.look.width
        ctx.globalAlpha = blk.look.opacity
        ctx.lineCap = 'round'
        ctx.lineJoin = 'round'
        const paint = (p: Path2D) => (blk.look.filled ? ctx.fill(p) : ctx.stroke(p))

        for (let si = 0; si < blk.strokes.length; si++) {
          const st = blk.strokes[si]
          if (remaining <= 0) break
          if (!st.points.length) continue
          if (remaining >= st.points.length) {
            paint(st.fullPath)
            remaining -= st.points.length
            if (remaining === 0 && st.points.length > 0 && frameIdx < writeFrames) {
              const tip = st.points[st.points.length - 1]
              activeTip = { x: blk.x + tip[0], y: blk.y + tip[1], color: blk.look.color }
            }
          } else {
            const partial = st.points.slice(0, remaining)
            paint(new Path2D(penStrokePath(partial, blk.penType, blk.look.width, si)))
            const tip = partial[partial.length - 1]
            if (tip && frameIdx < writeFrames) {
              activeTip = { x: blk.x + tip[0], y: blk.y + tip[1], color: blk.look.color }
            }
            remaining = 0
          }
        }
        ctx.restore()
      }

      if (activeTip) {
        drawPenNib(ctx, activeTip.x, activeTip.y, activeTip.color)
      }
      ctx.restore()
      // Turn the page for the next frame once the pen has moved onto another page.
      if (activeTip) page = Math.min(pages.pageCount - 1, pageAt(activeTip.y, template))

      onProgress?.(Math.min(99, Math.round((frameIdx / totalFrames) * 100)))
      const elapsed = performance.now() - t0
      const waitMs = Math.max(4, 33 - elapsed)
      await new Promise((r) => setTimeout(r, waitMs))
    }
  } finally {
    if (recorder.state !== 'inactive') {
      recorder.stop()
    }
  }

  await stopped
  onProgress?.(100)
  const videoBlob = new Blob(chunks, { type: mimeType || 'video/webm' })
  const url = URL.createObjectURL(videoBlob)
  const link = document.createElement('a')
  link.href = url
  link.download = `tackii-${template.id}.${ext}`
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1500)
  return { ext }
}
