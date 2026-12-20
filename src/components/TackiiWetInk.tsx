import { useId } from 'react'
import { TACKII_END, TACKII_INK, TACKII_STROKES, type WetInkStroke } from '../data/tackiiWetInk'

export { TACKII_END }

// Fresh ink reads deeper and glossier, then dries to the true color.
const WET_INK = '#b93c00'
const DRY_LAG_S = 0.55
// Crop of the export's 132 x 121 sheet around the word, at the hero paper's 560:240 shape.
const VIEWBOX = '15.2 35.8 96 41.14'

function dashOffsetAt(s: WetInkStroke, t: number): number | null {
  if (t < s.start) return null // not started: hidden
  if (!s.len) return 0
  const pct = ((t - s.start) / s.dur) * 100
  if (pct >= 100) return 0
  for (let i = 1; i < s.kf.length; i++) {
    const [p1, v1] = s.kf[i]
    if (pct <= p1) {
      const [p0, v0] = s.kf[i - 1]
      return v0 + ((pct - p0) / (p1 - p0 || 1)) * (v1 - v0)
    }
  }
  return 0
}

function pointOn(d: string, frac: number): [number, number] {
  const pts = d
    .split(/[ML]/)
    .filter(Boolean)
    .map((p) => p.trim().split(/\s+/).map(Number) as [number, number])
  const lens = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]))
  let target = frac * lens.reduce((a, b) => a + b, 0)
  for (let i = 0; i < lens.length; i++) {
    if (target <= lens[i]) {
      const u = lens[i] ? target / lens[i] : 1
      return [pts[i][0] + u * (pts[i + 1][0] - pts[i][0]), pts[i][1] + u * (pts[i + 1][1] - pts[i][1])]
    }
    target -= lens[i]
  }
  return pts[pts.length - 1]
}

function InkLayer({ t, color, uid }: { t: number; color: string; uid: string }) {
  return (
    <g fill={color}>
      {TACKII_STROKES.map((s, i) => {
        const offset = dashOffsetAt(s, t)
        if (offset === null) return null
        const maskId = `${uid}-${i}`
        return (
          <g key={i}>
            <mask id={maskId} maskUnits="userSpaceOnUse" x="-70" y="-64.54" width="140" height="129.07">
              <path
                d={s.d}
                fill="none"
                stroke="#fff"
                strokeWidth={s.w}
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeDasharray={s.len || undefined}
                strokeDashoffset={s.len ? offset : undefined}
              />
            </mask>
            <path d={s.fill} mask={`url(#${maskId})`} />
          </g>
        )
      })}
    </g>
  )
}

/** The tackii fountain-pen signature, written in real recorded pen time `t` (seconds). */
export function TackiiWetInk({ t }: { t: number }) {
  const uid = useId().replace(/:/g, '')
  const drawing = TACKII_STROKES.find((s) => s.len && t >= s.start && t < s.start + s.dur)
  const tipOffset = drawing ? dashOffsetAt(drawing, t) : null
  const tip = drawing && tipOffset !== null ? pointOn(drawing.d, 1 - tipOffset / drawing.len) : null

  return (
    <svg viewBox={VIEWBOX} className="mac-svg" role="img" aria-label="tackii written in orange fountain pen wet ink">
      <g transform="translate(66 60.54) scale(1 -1)">
        <InkLayer t={t} color={WET_INK} uid={`${uid}w`} />
        <InkLayer t={t - DRY_LAG_S} color={TACKII_INK} uid={`${uid}d`} />
        {tip && <circle className="mac-nib" cx={tip[0]} cy={tip[1]} r={0.75} />}
      </g>
    </svg>
  )
}
