/** Clean copy of the letter SVG cropped to one page: `y` is the page's top in the stacked sheet. */
function cloneCleanSvg(svgEl: SVGSVGElement, width: number, height: number, y = 0): SVGSVGElement {
  const clone = svgEl.cloneNode(true) as SVGSVGElement
  clone.querySelectorAll('[data-ui-only="true"]').forEach((el) => el.remove())
  clone.setAttribute('viewBox', `0 ${y} ${width} ${height}`)
  clone.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  clone.setAttribute('width', String(width))
  clone.setAttribute('height', String(height))
  clone.removeAttribute('style')
  clone.removeAttribute('class')
  return clone
}

/** Removes everything drawn on other pages, so a cutting machine only gets this page. */
function dropOffPage(clean: SVGSVGElement, height: number): void {
  // getBBox needs the copy in the document (the live preview may be hidden on phones).
  clean.style.cssText = 'position:absolute;left:0;top:0;visibility:hidden;pointer-events:none'
  document.body.appendChild(clean)
  try {
    const shapes = Array.from(clean.querySelectorAll<SVGGraphicsElement>('path, rect, circle, ellipse, line, image, text')).filter(
      (el) => !el.closest('defs, clipPath, mask, pattern, marker')
    )
    const off = shapes.filter((el) => {
      const b = el.getBBox()
      const m = el.getCTM()
      if (!m) return false
      const ys = [b.x, b.x + b.width].flatMap((x) => [b.y, b.y + b.height].map((y) => m.b * x + m.d * y + m.f))
      return Math.max(...ys) < -4 || Math.min(...ys) > height + 4
    })
    off.forEach((el) => el.remove())
    clean.querySelectorAll('g').forEach((g) => !g.querySelector('path, rect, circle, ellipse, line, image, text, use') && g.remove())
  } finally {
    clean.remove()
    clean.removeAttribute('style')
  }
}

export function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: filename.split('.').pop() }))
}

export function exportLetterAsSvg(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  filename = 'tackii.svg',
  y = 0
): void {
  const clean = cloneCleanSvg(svgEl, width, height, y)
  dropOffPage(clean, height)
  const serialized = new XMLSerializer().serializeToString(clean)
  triggerDownload(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }), filename)
}

/** One page as pixels; `omit` is a selector for parts to leave out (the video draws the ink itself). */
export async function renderSvgToCanvas(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  scale = 2.5,
  y = 0,
  omit?: string
): Promise<HTMLCanvasElement> {
  const clean = cloneCleanSvg(svgEl, width, height, y)
  if (omit) clean.querySelectorAll(omit).forEach((el) => el.remove())
  // Drawn at its final size, so thin ruled lines stay crisp instead of being resampled.
  clean.setAttribute('width', String(Math.round(width * scale)))
  clean.setAttribute('height', String(Math.round(height * scale)))
  const serialized = new XMLSerializer().serializeToString(clean)
  const svgBlob = new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' })
  const url = URL.createObjectURL(svgBlob)

  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const image = new Image()
      image.onload = () => resolve(image)
      image.onerror = () => reject(new Error('Failed to render letter SVG to image'))
      image.src = url
    })

    const canvas = document.createElement('canvas')
    canvas.width = Math.round(width * scale)
    canvas.height = Math.round(height * scale)
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Could not initialize canvas context')
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
    return canvas
  } finally {
    URL.revokeObjectURL(url)
  }
}

/** Raster scale for a requested long edge in pixels; 2.5x when none is given. */
function exportScale(width: number, height: number, longEdgePx?: number): number {
  return longEdgePx ? longEdgePx / Math.max(width, height) : 2.5
}

export async function exportLetterAsPng(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  filename = 'tackii.png',
  longEdgePx?: number,
  y = 0
): Promise<void> {
  const canvas = await renderSvgToCanvas(svgEl, width, height, exportScale(width, height, longEdgePx), y)
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('PNG encoding failed'))), 'image/png')
  })
  triggerDownload(blob, filename)
}

// Printer sheets in points, portrait.
const SHEETS: ReadonlyArray<[number, number]> = [
  [612, 792], // Letter
  [595.28, 841.89], // A4
]

/** Letter or A4, whichever is closer to the page's shape, with the page as large as it fits, centred and never stretched. */
export function pdfPlacement(width: number, height: number) {
  const land = width > height
  const [sw, sh] = SHEETS.map(([a, b]) => (land ? [b, a] : [a, b])).sort(
    (p, q) => Math.abs(Math.log(p[0] / p[1] / (width / height))) - Math.abs(Math.log(q[0] / q[1] / (width / height)))
  )[0]
  const k = Math.min(sw / width, sh / height)
  return { sheet: [sw, sh], x: (sw - width * k) / 2, y: (sh - height * k) / 2, w: width * k, h: height * k }
}

export async function exportLetterAsPdf(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  paperColor: string,
  filename = 'tackii.pdf',
  longEdgePx?: number,
  /** Top of each page to include, in sheet coordinates: one PDF page per entry. */
  pageYs: number[] = [0]
): Promise<void> {
  const { jsPDF } = await import('jspdf')
  const { sheet, x, y, w, h } = pdfPlacement(width, height)
  const orientation = width > height ? 'landscape' : 'portrait'
  const doc = new jsPDF({ orientation, unit: 'pt', format: sheet, compress: true })
  for (let i = 0; i < pageYs.length; i++) {
    const canvas = await renderSvgToCanvas(svgEl, width, height, exportScale(width, height, longEdgePx), pageYs[i])
    if (i > 0) doc.addPage(sheet, orientation)
    // The paper runs to the sheet's edge, so the small leftover strip doesn't show as a white border.
    doc.setFillColor(paperColor)
    doc.rect(0, 0, sheet[0], sheet[1], 'F')
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', x, y, w, h, undefined, 'FAST')
  }
  doc.save(filename)
  window.dispatchEvent(new CustomEvent('tackii:export-complete', { detail: 'pdf' }))
}
