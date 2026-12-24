import { createPenPath } from '../vendor/wet-ink/hand/pen-path.js'

/** Doodle strokes in a square of `canvasSize` as pen paths in the middle of a wet ink page (millimetres). */
export function buildDoodlePaths(strokes: Array<Array<[number, number]>>, canvasSize: number, page: { width: number; height: number }) {
  if (!strokes.length) return []
  const usable = Math.min(page.width, page.height) - 24
  const scale = usable / Math.max(1, canvasSize)
  const cx = canvasSize / 2
  const cy = canvasSize / 2
  const paths: any[] = []

  for (let sIdx = 0; sIdx < strokes.length; sIdx++) {
    const raw = strokes[sIdx]
    if (!raw || raw.length === 0) continue

    const pts: Array<{ x: number; y: number }> = []
    for (let i = 0; i < raw.length; i++) {
      const [px, py] = raw[i]
      const x = (px - cx) * scale
      const y = (cy - py) * scale
      if (i === 0 || i === raw.length - 1) {
        pts.push({ x, y })
      } else {
        const last = pts[pts.length - 1]
        if (Math.hypot(x - last.x, y - last.y) >= 0.32) {
          pts.push({ x, y })
        }
      }
    }

    if (pts.length === 1) {
      pts.push({ x: pts[0].x + 0.14, y: pts[0].y - 0.14 })
    }

    paths.push(
      createPenPath(pts, {
        isDrawing: true,
        detail: 3,
        pressureSeed: sIdx + 1,
        pauseBefore: sIdx === 0 ? 0.02 : 0.04,
      })
    )
  }

  return paths
}

/** The same drawing as plain lines, for browsers without wet ink. */
export function plainDoodlePicture(strokes: Array<Array<[number, number]>>, color: string, lineWidth: number) {
  const pts = strokes.flat()
  const left = Math.min(...pts.map((p) => p[0])) - lineWidth
  const top = Math.min(...pts.map((p) => p[1])) - lineWidth
  const width = Math.max(...pts.map((p) => p[0])) + lineWidth - left
  const height = Math.max(...pts.map((p) => p[1])) + lineWidth - top
  const canvas = document.createElement('canvas')
  const k = 1200 / Math.max(width, height)
  canvas.width = Math.ceil(width * k)
  canvas.height = Math.ceil(height * k)
  const ctx = canvas.getContext('2d')!
  ctx.scale(k, k)
  ctx.translate(-left, -top)
  ctx.lineWidth = lineWidth
  ctx.lineCap = ctx.lineJoin = 'round'
  ctx.strokeStyle = color
  for (const stroke of strokes) {
    ctx.beginPath()
    stroke.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)))
    if (stroke.length === 1) ctx.lineTo(stroke[0][0] + 0.01, stroke[0][1])
    ctx.stroke()
  }
  return { dataUrl: canvas.toDataURL('image/png'), width: canvas.width, height: canvas.height }
}
