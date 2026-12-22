import { jsPDF } from 'jspdf'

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

function triggerDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = filename
  document.body.appendChild(link)
  link.click()
  document.body.removeChild(link)
  setTimeout(() => URL.revokeObjectURL(url), 1000)
  window.dispatchEvent(new CustomEvent('tackii:export-complete'))
}

export function exportLetterAsSvg(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  filename = 'tackii.svg',
  y = 0
): void {
  const clean = cloneCleanSvg(svgEl, width, height, y)
  const serialized = new XMLSerializer().serializeToString(clean)
  triggerDownload(new Blob([serialized], { type: 'image/svg+xml;charset=utf-8' }), filename)
}

async function renderSvgToCanvas(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  scale = 2.5,
  y = 0
): Promise<HTMLCanvasElement> {
  const clean = cloneCleanSvg(svgEl, width, height, y)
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

export async function exportLetterAsPdf(
  svgEl: SVGSVGElement,
  width: number,
  height: number,
  orientation: 'portrait' | 'landscape',
  filename = 'tackii.pdf',
  longEdgePx?: number,
  /** Top of each page to include, in sheet coordinates: one PDF page per entry. */
  pageYs: number[] = [0]
): Promise<void> {
  const doc = new jsPDF({
    orientation,
    unit: 'pt',
    format: [width, height],
    compress: true,
  })
  for (let i = 0; i < pageYs.length; i++) {
    const canvas = await renderSvgToCanvas(svgEl, width, height, exportScale(width, height, longEdgePx), pageYs[i])
    if (i > 0) doc.addPage([width, height], orientation)
    doc.addImage(canvas.toDataURL('image/png'), 'PNG', 0, 0, width, height, undefined, 'FAST')
  }
  doc.save(filename)
  window.dispatchEvent(new CustomEvent('tackii:export-complete'))
}
