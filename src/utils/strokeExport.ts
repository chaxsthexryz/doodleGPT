// Export helpers shared by the doodle generator and Photo to Line Drawing:
// standalone SVG text, transparent PNG and a printable coloring page PDF.
import type { PenType } from '../types/letter'
import type { Stroke } from '../types/lineArt'
import { penGroupAttrs, penLook, penStrokePath } from './penTypes'

export { downloadBlob } from './wetInkExport'

export function buildStandaloneSvg(
  strokes: Stroke[],
  inkColor: string,
  penType: PenType,
  strokeWidth: number,
  forceSingleLine = false,
  canvasSize = 520
): string {
  const effectivePen = forceSingleLine ? 'gel' : penType
  const look = penLook(effectivePen, strokeWidth, inkColor)
  const attrs = penGroupAttrs(look)
  const strokeAttr =
    attrs.stroke === 'none'
      ? ''
      : ` stroke="${attrs.stroke}" stroke-width="${attrs.strokeWidth}" stroke-linecap="round" stroke-linejoin="round"`
  const fillAttr = `fill="${attrs.fill}"`
  const opacityAttr = attrs.opacity !== undefined ? ` opacity="${attrs.opacity}"` : ''
  const paths = strokes
    .map((pts, idx) => `  <path d="${penStrokePath(pts, effectivePen, strokeWidth, idx)}" />`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${canvasSize} ${canvasSize}" width="${canvasSize}" height="${canvasSize}">
<g ${fillAttr}${strokeAttr}${opacityAttr}>
${paths}
</g>
</svg>`
}

/** Rasterize standalone SVG text to a square transparent PNG. */
export async function strokesSvgToPngBlob(svgText: string, size = 1600): Promise<Blob> {
  const blob = new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const im = new Image()
      im.onload = () => resolve(im)
      im.onerror = () => reject(new Error('PNG conversion failed'))
      im.src = url
    })
    const out = document.createElement('canvas')
    out.width = size
    out.height = size
    const ctx = out.getContext('2d')!
    ctx.drawImage(img, 0, 0, size, size)
    return await new Promise<Blob>((resolve, reject) =>
      out.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encode failed'))), 'image/png')
    )
  } finally {
    URL.revokeObjectURL(url)
  }
}

export interface ColoringPageOptions {
  paper: 'letter' | 'a4'
  /** Line width in canvas px; scaled with the drawing. */
  strokeWidth?: number
  canvasSize?: number
  /** Stored as the PDF document title (not printed on the page). */
  title?: string
}

/** One printable page: black round-capped strokes fitted inside the margins, small tackii.com footer. */
export async function coloringPagePdf(strokes: Stroke[], opts: ColoringPageOptions): Promise<Blob> {
  const { jsPDF } = await import('jspdf')
  const doc = new jsPDF({ unit: 'pt', format: opts.paper, orientation: 'portrait' })
  const pageW = doc.internal.pageSize.getWidth()
  const pageH = doc.internal.pageSize.getHeight()
  const margin = 40
  const footerSpace = 18
  if (opts.title) doc.setProperties({ title: opts.title })

  // Fit the drawing's own bounds (falls back to the canvas square) into the printable box.
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of strokes)
    for (const [x, y] of s) {
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  if (!Number.isFinite(minX)) {
    minX = minY = 0
    maxX = maxY = opts.canvasSize ?? 520
  }
  const boxW = pageW - margin * 2
  const boxH = pageH - margin * 2 - footerSpace
  const scale = Math.min(boxW / Math.max(1, maxX - minX), boxH / Math.max(1, maxY - minY))
  const offX = margin + (boxW - (maxX - minX) * scale) / 2 - minX * scale
  const offY = margin + (boxH - (maxY - minY) * scale) / 2 - minY * scale

  doc.setDrawColor('#000000')
  doc.setLineCap('round')
  doc.setLineJoin('round')
  doc.setLineWidth(Math.max(0.5, (opts.strokeWidth ?? 2.5) * scale))
  for (const s of strokes) {
    if (!s.length) continue
    doc.moveTo(offX + s[0][0] * scale, offY + s[0][1] * scale)
    // A single point still prints as a dot thanks to the round cap.
    const rest = s.length > 1 ? s.slice(1) : [[s[0][0] + 0.01, s[0][1]] as [number, number]]
    for (const [x, y] of rest) doc.lineTo(offX + x * scale, offY + y * scale)
    doc.stroke()
  }

  doc.setFontSize(7)
  doc.setTextColor('#9a9a9a')
  doc.text('tackii.com', pageW / 2, pageH - margin / 2, { align: 'center' })
  return doc.output('blob')
}
