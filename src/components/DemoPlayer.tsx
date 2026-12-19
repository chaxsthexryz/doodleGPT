import { useEffect, useMemo, useState } from 'react'
import { Pause, Play, Sparkles } from 'lucide-react'

interface ActDef {
  id: number
  label: string
  promptLabel: string
  promptText: string
  specs: string[]
  ctaLabel: string
  ctaHref: string
  badge: string
}

const ACTS: ActDef[] = [
  {
    id: 0,
    label: '1. Text → Handwriting',
    promptLabel: 'Typed prompt',
    promptText: 'Dear Clara, meet me at the corner cafe at 4pm?',
    specs: ['Stroke-by-stroke', 'Unique letter shapes', 'PDF & Single-Line SVG'],
    ctaLabel: 'Open Text to Handwriting →',
    ctaHref: '/text-to-handwriting/',
    badge: 'Lined Notebook · Gel Ink',
  },
  {
    id: 1,
    label: '2. Single-Line Doodle',
    promptLabel: 'Doodle prompt',
    promptText: 'a warm coffee cup with steam',
    specs: ['True single-line paths', '4 takes per prompt', 'Cricut & AxiDraw ready'],
    ctaLabel: 'Open Doodle Generator →',
    ctaHref: '/doodle-generator/',
    badge: 'Single-Line SVG',
  },
  {
    id: 2,
    label: '3. Wet Ink Physics',
    promptLabel: 'Ink & nib physics',
    promptText: 'Teal fountain ink with crimson drying rim on cotton paper',
    specs: ['Live thin-film pool', 'Capillary feathering', 'Transparent PNG & SVG'],
    ctaLabel: 'Try Wet Ink Studio →',
    ctaHref: '/wet-ink/',
    badge: 'WebGL2 Wet Ink',
  },
]

const ACT_DURATION_MS = 5200

const HANDWRITTEN_LINES = [
  'M 34 64 C 36 42, 40 38, 42 66 M 32 42 C 52 36, 58 46, 54 58 C 50 67, 36 66, 34 63',
  'M 64 56 C 72 56, 75 50, 70 49 C 64 49, 61 58, 66 63 C 72 67, 79 62, 83 56 C 85 64, 92 65, 96 58 C 99 53, 104 49, 107 57 C 110 64, 114 55, 119 52 L 122 64',
  'M 148 42 C 138 40, 132 52, 135 61 C 138 68, 150 67, 156 59 M 162 36 L 160 64 C 166 64, 171 58, 175 54 C 173 63, 181 66, 187 58 C 191 52, 195 52, 197 64 C 201 55, 207 51, 212 61 C 216 67, 223 63, 226 57',
  'M 250 57 C 254 52, 261 52, 263 62 C 266 54, 272 52, 275 62 C 278 53, 286 52, 288 63 M 298 56 C 306 56, 309 50, 304 49 C 298 50, 296 60, 303 64 C 310 66, 317 59, 323 56 C 330 56, 333 50, 328 49 C 322 50, 320 60, 327 64 C 333 65, 340 58, 344 50 L 343 64 M 338 44 L 351 43',
  'M 38 118 C 46 116, 51 110, 46 108 C 39 109, 36 121, 44 125 C 51 127, 57 120, 62 114 C 66 119, 71 127, 77 124 M 89 108 C 84 114, 83 123, 88 126 C 95 127, 100 118, 98 112 C 95 108, 91 108, 89 108 M 109 114 C 115 113, 120 119, 121 125 C 124 116, 130 112, 135 122 C 139 127, 145 122, 149 117',
  'M 164 112 C 158 115, 156 124, 162 126 C 169 126, 173 119, 174 114 C 175 122, 179 127, 185 124 M 196 102 L 194 126 M 189 110 L 204 109',
  'M 232 103 L 222 119 L 240 119 M 234 111 L 232 129 M 252 115 L 250 137 M 252 117 C 258 112, 265 115, 264 123 C 262 128, 255 127, 252 124 M 272 116 L 270 126 C 274 118, 280 114, 284 124 C 287 116, 293 114, 297 125 M 312 104 C 320 100, 326 106, 321 113 C 317 117, 315 119, 315 122 M 315 129 L 316 130',
]

const COFFEE_CUP_STROKES = [
  'M 192 92 L 328 92 C 324 148, 304 176, 260 176 C 216 176, 196 148, 192 92 Z',
  'M 326 104 C 354 102, 358 142, 322 146',
  'M 170 180 C 210 192, 310 192, 350 180',
  'M 232 76 C 224 62, 240 50, 232 36',
  'M 260 74 C 252 58, 270 46, 262 30',
  'M 288 76 C 280 62, 296 50, 288 36',
]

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
  const typedCount = Math.min(current.promptText.length, Math.floor(current.promptText.length * Math.min(1, progress * 1.45)))
  const strokeReveal = Math.min(1, Math.max(0.02, (progress - 0.08) / 0.72))

  return (
    <div className="demo-wrap" aria-label="Interactive product showcase">
      <div className="demo-card">
        <div className="demo-bar">
          <div className="demo-dots">
            <span className="demo-dot-orange" aria-hidden="true" />
            <span>See how tackii works</span>
          </div>

          <div className="demo-acts" role="group" aria-label="Demo scenes">
            {ACTS.map((item) => (
              <button
                key={item.id}
                type="button"
                className="demo-act-btn"
                aria-pressed={act === item.id}
                onClick={() => {
                  setAct(item.id)
                  setProgress(0)
                }}
              >
                <span className="demo-act-num">{item.id + 1}</span>
                <span>{item.label.replace(/^\d+\.\s*/, '')}</span>
              </button>
            ))}
          </div>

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

        <div className="demo-stage">
          <div className="demo-prompt-pane">
            <div>
              <div className="demo-label">{current.promptLabel}</div>
              <div className="demo-typed-box" aria-live="off">
                <span>{current.promptText.slice(0, typedCount)}</span>
                {playing && <span className="demo-cursor" aria-hidden="true" />}
              </div>
              <div className="demo-specs" style={{ marginTop: 12 }}>
                {current.specs.map((spec) => (
                  <span key={spec} className="demo-spec-pill">
                    {spec}
                  </span>
                ))}
              </div>
            </div>

            <a className="demo-cta-link" href={current.ctaHref}>
              <Sparkles size={13} aria-hidden="true" />
              <span>{current.ctaLabel}</span>
            </a>
          </div>

          <div className="demo-canvas-pane">
            <div className={`demo-sheet${act === 0 ? ' demo-sheet-lined' : ''}`}>
              {act === 0 && (
                <svg viewBox="0 0 520 220" width="100%" height="100%" aria-label="Handwritten note animation">
                  <line x1="56" y1="0" x2="56" y2="220" stroke="#e58d8d" strokeWidth="1" opacity="0.55" />
                  {HANDWRITTEN_LINES.map((d, i) => {
                    const segStart = i / HANDWRITTEN_LINES.length
                    const segEnd = (i + 1) / HANDWRITTEN_LINES.length
                    const local = Math.max(0, Math.min(1, (strokeReveal - segStart) / (segEnd - segStart)))
                    return (
                      <path
                        key={i}
                        d={d}
                        fill="none"
                        stroke="#22358c"
                        strokeWidth="2.35"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength={1}
                        strokeDasharray="1"
                        strokeDashoffset={1 - local}
                        opacity={local > 0 ? 1 : 0}
                      />
                    )
                  })}
                </svg>
              )}

              {act === 1 && (
                <svg viewBox="0 0 520 220" width="100%" height="100%" aria-label="Single-line coffee cup doodle animation">
                  {COFFEE_CUP_STROKES.map((d, i) => {
                    const segStart = i / COFFEE_CUP_STROKES.length
                    const segEnd = (i + 1) / COFFEE_CUP_STROKES.length
                    const local = Math.max(0, Math.min(1, (strokeReveal - segStart) / (segEnd - segStart)))
                    return (
                      <path
                        key={i}
                        d={d}
                        fill="none"
                        stroke="#1d1d20"
                        strokeWidth="2.6"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        pathLength={1}
                        strokeDasharray="1"
                        strokeDashoffset={1 - local}
                        opacity={local > 0 ? 1 : 0}
                      />
                    )
                  })}
                </svg>
              )}

              {act === 2 && (
                <svg viewBox="0 0 520 220" width="100%" height="100%" aria-label="Wet ink rim darkening and sheen animation">
                  <defs>
                    <filter id="demo-paper-grain" x="-10%" y="-10%" width="120%" height="120%">
                      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" result="noise" />
                      <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.6" />
                    </filter>
                    <linearGradient id="demo-wet-sheen" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#e0284a" />
                      <stop offset="50%" stopColor="#00aabf" />
                      <stop offset="100%" stopColor="#e0284a" />
                    </linearGradient>
                  </defs>
                  {/* Dried crimson outer rim showing pigment migration */}
                  <path
                    d="M 48 130 C 78 68, 128 64, 134 128 C 140 162, 186 154, 212 96 C 234 52, 266 72, 246 130 C 232 162, 276 154, 304 102 C 324 72, 356 88, 352 132 C 378 132, 412 104, 462 110"
                    fill="none"
                    stroke="#c8324e"
                    strokeWidth="9.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={Math.min(0.85, strokeReveal * 1.1)}
                    filter="url(#demo-paper-grain)"
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={1 - strokeReveal}
                  />
                  {/* Pooled wet teal core */}
                  <path
                    d="M 48 130 C 78 68, 128 64, 134 128 C 140 162, 186 154, 212 96 C 234 52, 266 72, 246 130 C 232 162, 276 154, 304 102 C 324 72, 356 88, 352 132 C 378 132, 412 104, 462 110"
                    fill="none"
                    stroke="url(#demo-wet-sheen)"
                    strokeWidth="6.4"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={1 - strokeReveal}
                  />
                  {/* Specular highlight glint on wet film */}
                  <path
                    d="M 48 128 C 78 66, 128 62, 134 126 C 140 160, 186 152, 212 94 C 234 50, 266 70, 246 128 C 232 160, 276 152, 304 100 C 324 70, 356 86, 352 130"
                    fill="none"
                    stroke="#ffffff"
                    strokeWidth="1.8"
                    strokeLinecap="round"
                    opacity={0.45 * (1 - strokeReveal * 0.55)}
                    pathLength={1}
                    strokeDasharray="1"
                    strokeDashoffset={1 - strokeReveal}
                  />
                </svg>
              )}

              <span className="demo-sheet-badge">{current.badge}</span>
            </div>
          </div>
        </div>

        <div className="demo-progress-track" aria-hidden="true">
          <div className="demo-progress-fill" style={{ width: `${Math.round(progress * 100)}%` }} />
        </div>
      </div>
    </div>
  )
}
