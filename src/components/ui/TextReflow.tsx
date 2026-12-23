/** What a text box would look like at another width, shown while its side handle is being dragged. */
export interface TextReflow {
  /** Centre lines of the re-wrapped writing, in the units of the box below. */
  d: string
  strokeWidth: number
  x: number
  y: number
  w: number
  h: number
}

/** `pad` is the room left around the ink, `flipY` is for layouts whose y axis points up. */
export function textReflow(strokes: Array<Array<[number, number]>>, strokeWidth: number, pad: number, flipY = false): TextReflow | null {
  let [minX, minY, maxX, maxY] = [Infinity, Infinity, -Infinity, -Infinity]
  let d = ''
  for (const stroke of strokes) {
    stroke.forEach(([x, rawY], i) => {
      const y = flipY ? -rawY : rawY
      minX = Math.min(minX, x)
      maxX = Math.max(maxX, x)
      minY = Math.min(minY, y)
      maxY = Math.max(maxY, y)
      d += `${i ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`
    })
  }
  if (!Number.isFinite(minX)) return null
  return { d, strokeWidth, x: minX - pad, y: minY - pad, w: maxX - minX + pad * 2, h: maxY - minY + pad * 2 }
}

export interface TextWidthDrag {
  id: string
  /** The blue box. */
  cxPct: number
  wPct: number
  hPct?: number
  /** The writing inside it; missing while the pen model has no words yet. */
  ink?: { reflow: TextReflow; cxPct: number; wPct: number }
}

export function TextReflowPreview({
  drag,
  cyPct,
  rotation,
  color,
  opacity,
}: {
  drag: TextWidthDrag
  cyPct: number
  rotation: number
  color: string
  opacity: number
}) {
  if (!drag.ink) return null
  const { reflow, cxPct, wPct } = drag.ink
  return (
    <svg
      className="text-reflow"
      viewBox={`${reflow.x} ${reflow.y} ${reflow.w} ${reflow.h}`}
      preserveAspectRatio="none"
      aria-hidden="true"
      style={{ left: `${cxPct}%`, top: `${cyPct}%`, width: `${wPct}%`, height: `${drag.hPct}%`, transform: `translate(-50%, -50%) rotate(${rotation}deg)`, opacity }}
    >
      <path d={reflow.d} fill="none" stroke={color} strokeWidth={reflow.strokeWidth} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/** Fits the blue box and the writing to a dragged side handle; the other side stays where it is. */
export function widthDragBox(id: string, side: 'w' | 'e', fixedEdge: number, wantedW: number, reflow: TextReflow | null, pctPerUnitX: number, pctPerUnitY: number): TextWidthDrag {
  const sign = side === 'e' ? 1 : -1
  const inkW = reflow ? reflow.w * pctPerUnitX : 0
  const wPct = Math.max(wantedW, inkW)
  return {
    id,
    cxPct: fixedEdge + (sign * wPct) / 2,
    wPct,
    hPct: reflow ? reflow.h * pctPerUnitY : undefined,
    ink: reflow ? { reflow, cxPct: fixedEdge + (sign * inkW) / 2, wPct: inkW } : undefined,
  }
}
