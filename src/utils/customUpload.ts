/// <reference types="vite/client" />
import type { CustomPaper } from '../types/letter'

const MAX_PAPER_EDGE = 1800
const MAX_PDF_EDGE = 1600
const MAX_IMAGE_EDGE = 1200

export interface UploadedImage {
  name: string
  dataUrl: string
  width: number
  height: number
}

function cleanBaseName(filename: string, fallback: string): string {
  const stem = filename.replace(/\.[^.]+$/, '').trim()
  return (stem || fallback).slice(0, 60)
}

async function imageFileToPaper(file: File): Promise<CustomPaper> {
  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read this image file.'))
      el.src = url
    })
    const naturalW = img.naturalWidth || img.width
    const naturalH = img.naturalHeight || img.height
    if (!naturalW || !naturalH) throw new Error('Image has empty dimensions.')

    const scale = Math.min(1, MAX_PAPER_EDGE / Math.max(naturalW, naturalH))
    const w = Math.max(1, Math.round(naturalW * scale))
    const h = Math.max(1, Math.round(naturalH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context is unavailable.')
    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    return {
      name: cleanBaseName(file.name, 'Custom paper'),
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      width: w,
      height: h,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function pdfFileToPaper(file: File): Promise<CustomPaper> {
  const [pdfjs, workerMod] = await Promise.all([
    import('pdfjs-dist'),
    import('pdfjs-dist/build/pdf.worker.min.mjs?url'),
  ])
  pdfjs.GlobalWorkerOptions.workerSrc = workerMod.default

  const data = new Uint8Array(await file.arrayBuffer())
  const loadingTask = pdfjs.getDocument({ data })
  const pdf = await loadingTask.promise
  try {
    const page = await pdf.getPage(1)
    const baseViewport = page.getViewport({ scale: 1 })
    const scale = Math.min(3, Math.max(1, MAX_PDF_EDGE / Math.max(baseViewport.width, baseViewport.height)))
    const viewport = page.getViewport({ scale })

    const w = Math.max(1, Math.round(viewport.width))
    const h = Math.max(1, Math.round(viewport.height))
    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context is unavailable.')

    ctx.fillStyle = '#FFFFFF'
    ctx.fillRect(0, 0, w, h)
    await page.render({ canvasContext: ctx, canvas, viewport }).promise
    page.cleanup()

    return {
      name: cleanBaseName(file.name, 'Custom PDF'),
      dataUrl: canvas.toDataURL('image/jpeg', 0.92),
      width: w,
      height: h,
    }
  } finally {
    await loadingTask.destroy()
  }
}

/** Loads a PNG, JPG, WEBP or PDF page 1 as an SVG-embeddable custom paper background. */
export async function loadCustomPaperFile(file: File): Promise<CustomPaper> {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  if (type === 'application/pdf' || name.endsWith('.pdf')) {
    return pdfFileToPaper(file)
  }
  if (type === 'image/png' || type === 'image/jpeg' || type === 'image/webp' || /\.(png|jpe?g|webp)$/.test(name)) {
    return imageFileToPaper(file)
  }
  throw new Error('Please choose a PNG, JPG, WEBP, or PDF file.')
}

/** Loads a PNG, JPG, WEBP, or GIF image while preserving alpha transparency for PNG/WEBP/GIF. */
export async function loadPageImageFile(file: File): Promise<UploadedImage> {
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  const isImage =
    type === 'image/png' ||
    type === 'image/jpeg' ||
    type === 'image/webp' ||
    type === 'image/gif' ||
    /\.(png|jpe?g|webp|gif)$/.test(name)
  if (!isImage) {
    throw new Error('Please choose a PNG, JPG, WEBP, or GIF image.')
  }

  const url = URL.createObjectURL(file)
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image()
      el.onload = () => resolve(el)
      el.onerror = () => reject(new Error('Could not read this image file.'))
      el.src = url
    })
    const naturalW = img.naturalWidth || img.width
    const naturalH = img.naturalHeight || img.height
    if (!naturalW || !naturalH) throw new Error('Image has empty dimensions.')

    const scale = Math.min(1, MAX_IMAGE_EDGE / Math.max(naturalW, naturalH))
    const w = Math.max(1, Math.round(naturalW * scale))
    const h = Math.max(1, Math.round(naturalH * scale))

    const canvas = document.createElement('canvas')
    canvas.width = w
    canvas.height = h
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('Canvas 2D context is unavailable.')
    ctx.clearRect(0, 0, w, h)
    ctx.drawImage(img, 0, 0, w, h)

    const isJpeg = type === 'image/jpeg' || /\.jpe?g$/.test(name)
    const dataUrl = isJpeg ? canvas.toDataURL('image/jpeg', 0.9) : canvas.toDataURL('image/png')
    return {
      name: cleanBaseName(file.name, 'Image'),
      dataUrl,
      width: w,
      height: h,
    }
  } finally {
    URL.revokeObjectURL(url)
  }
}

async function inflateRawBytes(bytes: Uint8Array): Promise<Uint8Array> {
  if (typeof DecompressionStream === 'undefined') {
    throw new Error('Your browser does not support built-in DOCX decompression.')
  }
  const copy = new Uint8Array(bytes.byteLength)
  copy.set(bytes)
  const stream = new Blob([copy]).stream().pipeThrough(new DecompressionStream('deflate-raw'))
  return new Uint8Array(await new Response(stream).arrayBuffer())
}

/** Extracts word/document.xml from a .docx ZIP using the Central Directory (handles bit-3 data descriptors). */
async function readDocxDocumentXml(buffer: ArrayBuffer): Promise<string> {
  const bytes = new Uint8Array(buffer)
  const view = new DataView(buffer)

  // Locate End of Central Directory (0x06054b50), scanning backward up to 64 KiB + 22 bytes.
  const minPos = Math.max(0, bytes.length - 65557)
  let eocdPos = -1
  for (let i = bytes.length - 22; i >= minPos; i--) {
    if (view.getUint32(i, true) === 0x06054b50) {
      eocdPos = i
      break
    }
  }
  if (eocdPos < 0) throw new Error('Invalid .docx file (missing ZIP directory).')

  const totalEntries = view.getUint16(eocdPos + 10, true)
  const cdOffset = view.getUint32(eocdPos + 16, true)
  const decoder = new TextDecoder('utf-8')

  let ptr = cdOffset
  for (let entry = 0; entry < totalEntries; entry++) {
    if (ptr + 46 > bytes.length || view.getUint32(ptr, true) !== 0x02014b50) break
    const method = view.getUint16(ptr + 10, true)
    const compressedSize = view.getUint32(ptr + 20, true)
    const nameLen = view.getUint16(ptr + 28, true)
    const extraLen = view.getUint16(ptr + 30, true)
    const commentLen = view.getUint16(ptr + 32, true)
    const localHeaderOffset = view.getUint32(ptr + 42, true)
    const entryName = decoder.decode(bytes.subarray(ptr + 46, ptr + 46 + nameLen))

    if (entryName === 'word/document.xml') {
      if (localHeaderOffset + 30 > bytes.length || view.getUint32(localHeaderOffset, true) !== 0x04034b50) {
        throw new Error('Corrupted .docx entry header.')
      }
      const lNameLen = view.getUint16(localHeaderOffset + 26, true)
      const lExtraLen = view.getUint16(localHeaderOffset + 28, true)
      const dataStart = localHeaderOffset + 30 + lNameLen + lExtraLen
      const payload = bytes.subarray(dataStart, dataStart + compressedSize)

      let xmlBytes: Uint8Array
      if (method === 0) xmlBytes = payload
      else if (method === 8) xmlBytes = await inflateRawBytes(payload)
      else throw new Error('Unsupported compression in .docx file.')

      return decoder.decode(xmlBytes)
    }

    ptr += 46 + nameLen + extraLen + commentLen
  }

  throw new Error('No document text found inside this .docx file.')
}

function collectParagraphText(node: Node, parts: string[]): void {
  if (node.nodeType !== Node.ELEMENT_NODE) return
  const el = node as Element
  const local = el.localName
  if (local === 't' || local === 'delText') {
    if (el.textContent) parts.push(el.textContent)
    return
  }
  if (local === 'tab') {
    parts.push('  ')
    return
  }
  if (local === 'br' || local === 'cr') {
    parts.push('\n')
    return
  }
  for (let i = 0; i < el.childNodes.length; i++) {
    collectParagraphText(el.childNodes[i], parts)
  }
}

function parseDocxXmlToText(xml: string): string {
  const doc = new DOMParser().parseFromString(xml, 'application/xml')
  if (doc.querySelector('parsererror')) {
    throw new Error('Could not parse .docx document XML.')
  }
  const paragraphs = doc.getElementsByTagNameNS('*', 'p')
  const out: string[] = []
  for (let i = 0; i < paragraphs.length; i++) {
    const parts: string[] = []
    collectParagraphText(paragraphs[i], parts)
    const line = parts.join('').replace(/\r\n?/g, '\n').trim()
    if (line) out.push(line)
  }
  return out.join('\n\n')
}

/** Imports typed text from a .txt, .md, or .docx file. */
export async function extractDocumentText(file: File): Promise<{ title: string; text: string }> {
  const title = cleanBaseName(file.name, 'Imported letter')
  const lower = file.name.toLowerCase()

  if (lower.endsWith('.docx')) {
    const xml = await readDocxDocumentXml(await file.arrayBuffer())
    const text = parseDocxXmlToText(xml).trim()
    if (!text) throw new Error('This .docx file appears to be empty.')
    return { title, text }
  }

  if (lower.endsWith('.txt') || lower.endsWith('.md') || file.type.startsWith('text/')) {
    const raw = (await file.text()).replace(/\r\n?/g, '\n').trim()
    if (!raw) throw new Error('This text file appears to be empty.')
    return { title, text: raw }
  }

  throw new Error('Please choose a .txt or .docx file to import text.')
}
