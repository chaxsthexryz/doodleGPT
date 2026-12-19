import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, RotateCcw } from 'lucide-react'
import {
  DOODLE_SHOWCASE_PATHS,
  DOODLE_TOTAL_LEN,
  DOODLE_VIEWBOX,
  HAND_BASELINES,
  HAND_SHOWCASE_PATHS,
  HAND_TOTAL_LEN,
  HAND_VIEWBOX,
  WET_INK_PAPER_BG,
  type ShowcaseStroke,
} from '../data/demoShowcase'

interface ActDef {
  id: number
  tabLabel: string
  caption: string
  ctaLabel: string
  ctaHref: string
}

const ACTS: ActDef[] = [
  {
    id: 0,
    tabLabel: 'Handwriting',
    caption: '"Dear Clara, Meet me at the corner cafe at 4pm?" · Sam · Lined Notebook',
    ctaLabel: 'Try Handwriting Editor →',
    ctaHref: '/text-to-handwriting/',
  },
  {
    id: 1,
    tabLabel: 'Single-Line Doodle',
    caption: '"a coffee cup" · Icons style · Single-Line SVG',
    ctaLabel: 'Open Doodle Generator →',
    ctaHref: '/doodle-generator/',
  },
  {
    id: 2,
    tabLabel: 'Wet Ink Calligraphy',
    caption: '"Teal, red sheen" · WebGL2 Wet Ink on Cream Paper',
    ctaLabel: 'Open Wet Ink Studio →',
    ctaHref: '/wet-ink/',
  },
]

const ACT_DURATION_MS = 5600

function parsePoints(d: string): Array<[number, number]> {
  return d
    .slice(1)
    .split('L')
    .map((pair) => {
      const [x, y] = pair.trim().split(/\s+/).map(Number)
      return [x, y] as [number, number]
    })
}

function pointAlongPath(d: string, frac: number): [number, number] | null {
  const pts = parsePoints(d)
  if (pts.length < 2) return null
  if (frac <= 0) return pts[0]
  if (frac >= 1) return pts[pts.length - 1]
  const segLens: number[] = []
  let total = 0
  for (let i = 1; i < pts.length; i++) {
    const l = Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1])
    segLens.push(l)
    total += l
  }
  const target = frac * total
  let acc = 0
  for (let i = 0; i < segLens.length; i++) {
    const l = segLens[i]
    if (acc + l >= target || i === segLens.length - 1) {
      const u = l > 0 ? Math.min(1, Math.max(0, (target - acc) / l)) : 1
      return [
        pts[i][0] + u * (pts[i + 1][0] - pts[i][0]),
        pts[i][1] + u * (pts[i + 1][1] - pts[i][1]),
      ]
    }
    acc += l
  }
  return pts[pts.length - 1]
}

interface StrokeLayerProps {
  paths: ShowcaseStroke[]
  totalLen: number
  reveal: number
  strokeColor: string
  strokeWidth: number
  dotColor: string
}

function AnimatedStrokeLayer({ paths, totalLen, reveal, strokeColor, strokeWidth, dotColor }: StrokeLayerProps) {
  const drawnTarget = Math.min(totalLen, Math.max(0, reveal * totalLen))
  let cum = 0
  let tip: [number, number] | null = null

  return (
    <>
      {paths.map((stroke, idx) => {
        const start = cum
        cum += stroke.len
        const local = stroke.len > 0 ? Math.max(0, Math.min(1, (drawnTarget - start) / stroke.len)) : 1
        if (local > 0 && local < 1) {
          tip = pointAlongPath(stroke.d, local)
        }
        return (
          <path
            key={idx}
            d={stroke.d}
            fill="none"
            stroke={strokeColor}
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeDasharray={stroke.len}
            strokeDashoffset={stroke.len * (1 - local)}
            opacity={local > 0 ? 1 : 0}
          />
        )
      })}
      {reveal > 0.01 && reveal < 0.99 && tip && (
        <circle className="demo-pen-dot" cx={tip[0]} cy={tip[1]} r={3.2} fill={dotColor} />
      )}
    </>
  )
}

export function DemoPlayer() {
  const [act, setAct] = useState(0)
  const [playing, setPlaying] = useState(true)
  const [progress, setProgress] = useState(0)

  const reducedMotion = useMemo(
    () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true,
    []
  )

  useEffect(() => {
    if (reducedMotion) {
      setPlaying(false)
      setProgress(1)
      return
    }
    if (!playing) return

    let rafId = 0
    let last = performance.now()
    let elapsed = progress * ACT_DURATION_MS

    const tick = (now: number) => {
      const dt = Math.min(now - last, 60)
      last = now
      elapsed += dt
      if (elapsed >= ACT_DURATION_MS) {
        elapsed = 0
        setAct((prev) => (prev + 1) % ACTS.length)
      }
      setProgress(Math.min(1, elapsed / ACT_DURATION_MS))
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [playing, act, reducedMotion])

  const current = ACTS[act]
  const strokeReveal = reducedMotion ? 1 : Math.min(1, Math.max(0.01, (progress - 0.04) / 0.82))
  const wetClipRight = ((1 - strokeReveal) * 100).toFixed(2)

  return (
    <div className="demo-wrap" aria-label="Interactive product showcase">
      <div className="demo-card">
        <div className="demo-bar">
          <div className="demo-acts" role="tablist" aria-label="Model output examples">
            {ACTS.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="demo-act-btn"
                aria-selected={act === item.id}
                aria-pressed={act === item.id}
                onClick={() => {
                  setAct(item.id)
                  setProgress(reducedMotion ? 1 : 0)
                }}
              >
                {item.tabLabel}
              </button>
            ))}
          </div>

          <div className="demo-bar-controls">
            <button
              type="button"
              className="demo-play-btn"
              onClick={() => {
                setProgress(reducedMotion ? 1 : 0)
                if (!reducedMotion) setPlaying(true)
              }}
              aria-label="Replay animation"
            >
              <RotateCcw size={12} aria-hidden="true" />
              <span>Replay</span>
            </button>
            <button
              type="button"
              className="demo-play-btn"
              onClick={() => setPlaying((p) => !p)}
              aria-label={playing ? 'Pause demo' : 'Play demo'}
            >
              {playing ? <Pause size={12} aria-hidden="true" /> : <Play size={12} aria-hidden="true" />}
              <span>{playing ? 'Pause' : 'Play'}</span>
            </button>
          </div>
        </div>

        <div className="demo-stage">
          {act === 0 && (
            <div className="demo-sheet demo-sheet-notebook">
              <svg viewBox={HAND_VIEWBOX} className="demo-svg" aria-label="Real PenGPT handwriting synthesis on lined paper">
                <line x1="56" y1="0" x2="56" y2="240" stroke="#e58d8d" strokeWidth="1" opacity="0.55" />
                {HAND_BASELINES.map((by) => (
                  <line key={by} x1="0" y1={by} x2="560" y2={by} stroke="#82a5d2" strokeWidth="1" opacity="0.34" />
                ))}
                <AnimatedStrokeLayer
                  paths={HAND_SHOWCASE_PATHS}
                  totalLen={HAND_TOTAL_LEN}
                  reveal={strokeReveal}
                  strokeColor="#1f3488"
                  strokeWidth={2.05}
                  dotColor="#ea580c"
                />
              </svg>
            </div>
          )}

          {act === 1 && (
            <div className="demo-sheet demo-sheet-sketchbook">
              <svg viewBox={DOODLE_VIEWBOX} className="demo-svg" aria-label="Real DrawGPT single-line coffee cup doodle">
                <AnimatedStrokeLayer
                  paths={DOODLE_SHOWCASE_PATHS}
                  totalLen={DOODLE_TOTAL_LEN}
                  reveal={strokeReveal}
                  strokeColor="#18181b"
                  strokeWidth={2.5}
                  dotColor="#ea580c"
                />
              </svg>
            </div>
          )}

          {act === 2 && (
            <div className="demo-sheet demo-sheet-wet" style={{ backgroundColor: WET_INK_PAPER_BG }}>
              <img
                src="/demo/wet-ink-showcase.png"
                alt="Real WebGL2 teal wet ink calligraphy with crimson drying rim on cream paper"
                className="demo-wet-img"
                loading="eager"
                decoding="async"
                style={{ clipPath: `inset(0 ${wetClipRight}% 0 0)` }}
              />
            </div>
          )}
        </div>

        <div className="demo-footer">
          <div className="demo-footer-meta">
            <span className="demo-real-badge">Real model output</span>
            <span className="demo-footer-caption">{current.caption}</span>
          </div>
          <a className="ui-btn demo-cta-btn" data-tone="primary" data-size="md" href={current.ctaHref}>
            {current.ctaLabel}
          </a>
        </div>

        <div className="demo-progress-track" aria-hidden="true">
          <div className="demo-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>
    </div>
  )
}
