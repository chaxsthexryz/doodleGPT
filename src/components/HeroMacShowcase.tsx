import { useEffect, useMemo, useState } from 'react'
import { Check, Droplets, Feather, Image, Layers, PenLine, Sparkles } from 'lucide-react'
import {
  DOODLE_SHOWCASE_PATHS,
  DOODLE_TOTAL_LEN,
  DOODLE_VIEWBOX,
  HAND_BASELINES,
  HAND_VIEWBOX,
  type ShowcaseStroke,
} from '../data/demoShowcase'
import { CASUAL_WELCOME_PATHS, CASUAL_WELCOME_TOTAL_LEN } from '../data/heroHandCasual'
import { TACKII_END, TackiiWetInk } from './TackiiWetInk'

interface SceneDef {
  id: number
  label: string
  url: string
  docTitle: string
  sheetTag: string
  cursorTarget: { x: number; y: number }
  durationMs: number
}

const SCENES: SceneDef[] = [
  {
    id: 0,
    label: 'Wet Ink',
    url: 'tackii.com/wet-ink',
    docTitle: 'Signature',
    sheetTag: 'Orange ink · Fountain pen · Cream paper',
    cursorTarget: { x: 22, y: 26 },
    // The pen writes in its recorded time (~6.6 s), then the ink dries.
    durationMs: 8600,
  },
  {
    id: 1,
    label: 'Handwriting',
    url: 'tackii.com/text-to-handwriting',
    docTitle: 'Welcome to tackii',
    sheetTag: 'Lined Notebook · Casual Light Print',
    cursorTarget: { x: 22, y: 64 },
    durationMs: 6600,
  },
  {
    id: 2,
    label: 'Doodle',
    url: 'tackii.com/doodle-generator',
    docTitle: 'Coffee Cup',
    sheetTag: '"a coffee cup" · Single-line SVG',
    cursorTarget: { x: 22, y: 102 },
    durationMs: 5600,
  },
]

// Seconds into the pen recording when the wet scene starts (its first stroke lands at 0.86 s).
const WET_LEAD_IN_S = 0.6
const WET_DRY_LAG_S = 0.55
const REST_CURSOR = { x: 430, y: 215 }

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
      return [pts[i][0] + u * (pts[i + 1][0] - pts[i][0]), pts[i][1] + u * (pts[i + 1][1] - pts[i][1])]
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
      {reveal > 0.01 && reveal < 0.99 && tip && <circle cx={tip[0]} cy={tip[1]} r={3.2} fill={dotColor} />}
    </>
  )
}

export function HeroMacShowcase({ initialScene = 0 }: { initialScene?: number } = {}) {
  const [scene, setScene] = useState(initialScene)
  const [playing, setPlaying] = useState(true)
  const [progress, setProgress] = useState(0)
  const [userInteracted, setUserInteracted] = useState(false)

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
    const duration = SCENES[scene].durationMs
    let elapsed = progress * duration

    const tick = (now: number) => {
      const dt = Math.min(now - last, 60)
      last = now
      elapsed += dt
      if (elapsed >= duration) {
        elapsed = 0
        setScene((prev) => (prev + 1) % SCENES.length)
      }
      setProgress(Math.min(1, elapsed / duration))
      rafId = requestAnimationFrame(tick)
    }

    rafId = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafId)
  }, [playing, scene, reducedMotion])

  const current = SCENES[scene]
  const nextScene = SCENES[(scene + 1) % SCENES.length]
  const strokeReveal = reducedMotion ? 1 : Math.min(1, Math.max(0.01, (progress - 0.04) / 0.74))
  const wetT = reducedMotion ? TACKII_END + 1 : WET_LEAD_IN_S + (progress * current.durationMs) / 1000
  const writing =
    !reducedMotion && (current.id === 0 ? wetT < TACKII_END + WET_DRY_LAG_S : strokeReveal > 0.01 && strokeReveal < 1)

  const showCursor = !reducedMotion && playing && !userInteracted
  const cursorPos = progress >= 0.78 ? nextScene.cursorTarget : REST_CURSOR
  const cursorClicking = showCursor && progress >= 0.9

  function handleSelectScene(idx: number) {
    setUserInteracted(true)
    setScene(idx)
    setProgress(reducedMotion ? 1 : 0)
  }

  const railIcons = [Feather, PenLine, Sparkles]

  return (
    <div className="mac-win" aria-label="Live preview of tackii tools">
      <div className="mac-titlebar">
        <div className="mac-dots" aria-hidden="true">
          <span className="mac-dot mac-dot-red" />
          <span className="mac-dot mac-dot-amber" />
          <span className="mac-dot mac-dot-green" />
        </div>
        <div className="mac-url-pill">{current.url}</div>
        <div className="mac-title-spacer" aria-hidden="true" />
      </div>

      <div className="mac-appbar">
        <div className="mac-app-left">
          <span className="mac-app-logo" aria-hidden="true">
            t
          </span>
          <span className="mac-doc-title">{current.docTitle}</span>
          {writing ? (
            <span className="mac-saved mac-status-wet">
              <Droplets size={11} aria-hidden="true" />
              {current.id === 0 ? 'Ink drying…' : 'Writing…'}
            </span>
          ) : (
            <span className="mac-saved">
              <Check size={11} strokeWidth={2.4} aria-hidden="true" />
              {current.id === 0 ? 'Dry' : 'Saved'}
            </span>
          )}
        </div>
      </div>

      <div className="mac-body">
        <div className="mac-rail" aria-label="Tool modes">
          {SCENES.map((item, idx) => {
            const Icon = railIcons[idx]
            return (
              <button
                key={item.id}
                type="button"
                className="mac-rail-btn"
                aria-pressed={scene === item.id}
                aria-label={item.label}
                title={item.label}
                onClick={() => handleSelectScene(item.id)}
              >
                <Icon size={15} strokeWidth={1.85} aria-hidden="true" />
              </button>
            )
          })}
          <span className="mac-rail-sep" aria-hidden="true" />
          <span className="mac-rail-deco" aria-hidden="true">
            <Image size={15} strokeWidth={1.7} />
          </span>
          <span className="mac-rail-deco" aria-hidden="true">
            <Layers size={15} strokeWidth={1.7} />
          </span>
        </div>

        <div className="mac-canvas">
          <div className="mac-sheet-label">{current.sheetTag}</div>

          {scene === 0 && (
            <div className="mac-paper mac-paper-wet">
              <TackiiWetInk t={wetT} />
            </div>
          )}

          {scene === 1 && (
            <div className="mac-paper mac-paper-notebook">
              <svg viewBox={HAND_VIEWBOX} className="mac-svg" aria-label="Real handwriting writing Hi!, Welcome to tackii with a hand-drawn cat face on lined paper">
                <line x1="56" y1="0" x2="56" y2="240" stroke="#e58d8d" strokeWidth="1" opacity="0.55" />
                {HAND_BASELINES.map((by) => (
                  <line key={by} x1="0" y1={by} x2="560" y2={by} stroke="#82a5d2" strokeWidth="1" opacity="0.34" />
                ))}
                <AnimatedStrokeLayer
                  paths={CASUAL_WELCOME_PATHS}
                  totalLen={CASUAL_WELCOME_TOTAL_LEN}
                  reveal={strokeReveal}
                  strokeColor="#1f3488"
                  strokeWidth={2.7}
                  dotColor="#ea580c"
                />
              </svg>
            </div>
          )}

          {scene === 2 && (
            <div className="mac-paper mac-paper-sketchbook">
              <svg viewBox={DOODLE_VIEWBOX} className="mac-svg" aria-label="Single-line coffee cup doodle">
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


          <div className="mac-dock" role="tablist" aria-label="Preview scenes">
            {SCENES.map((item) => (
              <button
                key={item.id}
                type="button"
                role="tab"
                className="mac-dock-btn"
                aria-selected={scene === item.id}
                onClick={() => handleSelectScene(item.id)}
              >
                {item.label}
              </button>
            ))}
          </div>
        </div>

        {showCursor && (
          <div
            className="mac-cursor"
            aria-hidden="true"
            style={{ transform: `translate(${cursorPos.x}px, ${cursorPos.y}px)` }}
          >
            {cursorClicking && <span className="mac-cursor-ring" />}
            <svg width="20" height="22" viewBox="0 0 20 22" fill="none">
              <path
                d="M3 2.5L16.5 11.2L9.8 12.6L6.6 19.2L3 2.5Z"
                fill="#111111"
                stroke="#ffffff"
                strokeWidth="1.6"
                strokeLinejoin="round"
              />
            </svg>
          </div>
        )}
      </div>
    </div>
  )
}
