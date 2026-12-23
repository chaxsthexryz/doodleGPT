import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { HERO_DOODLES } from '../data/heroDoodles'

interface RainLane {
  doodleId: string
  leftPct: number
  sizePx: number
  durationS: number
  delayS: number
  swayPx: number
  swayS: number
  tiltDeg: number
  opacity: number
  boilMs: number
  desktopOnly?: boolean
}

const DOODLE_BY_ID = new Map(HERO_DOODLES.map((d) => [d.id, d]))

/**
 * 28 dedicated falling lanes (one fixed doodle per lane) distributed smoothly across the dotted hero.
 * Lanes passing behind the left hero text keep softer opacity so headlines stay crisp.
 */
const RAIN_LANES: RainLane[] = [
  { doodleId: 'cat', leftPct: 2.0, sizePx: 56, durationS: 20.0, delayS: -2.5, swayPx: 14, swayS: 4.8, tiltDeg: -10, opacity: 0.32, boilMs: 540 },
  { doodleId: 'umbrella', leftPct: 5.5, sizePx: 52, durationS: 25.0, delayS: -16.2, swayPx: 12, swayS: 5.5, tiltDeg: 9, opacity: 0.27, boilMs: 610, desktopOnly: true },
  { doodleId: 'coffee', leftPct: 9.0, sizePx: 52, durationS: 22.5, delayS: -9.8, swayPx: 12, swayS: 5.2, tiltDeg: 8, opacity: 0.17, boilMs: 600 },
  { doodleId: 'apple', leftPct: 12.5, sizePx: 48, durationS: 27.5, delayS: -21.4, swayPx: 13, swayS: 5.8, tiltDeg: -7, opacity: 0.15, boilMs: 620, desktopOnly: true },
  { doodleId: 'crown', leftPct: 16.0, sizePx: 52, durationS: 24.0, delayS: -6.1, swayPx: 14, swayS: 5.9, tiltDeg: -6, opacity: 0.15, boilMs: 560, desktopOnly: true },
  { doodleId: 'cactus', leftPct: 19.5, sizePx: 54, durationS: 29.0, delayS: -18.7, swayPx: 11, swayS: 4.7, tiltDeg: 11, opacity: 0.16, boilMs: 640, desktopOnly: true },
  { doodleId: 'sun', leftPct: 23.0, sizePx: 54, durationS: 21.5, delayS: -12.3, swayPx: 15, swayS: 5.3, tiltDeg: -8, opacity: 0.15, boilMs: 570 },
  { doodleId: 'strawberry', leftPct: 26.5, sizePx: 50, durationS: 26.5, delayS: -4.4, swayPx: 14, swayS: 5.0, tiltDeg: -12, opacity: 0.15, boilMs: 580, desktopOnly: true },
  { doodleId: 'sailboat', leftPct: 30.0, sizePx: 54, durationS: 23.0, delayS: -15.9, swayPx: 16, swayS: 4.5, tiltDeg: 10, opacity: 0.17, boilMs: 530 },
  { doodleId: 'pencil', leftPct: 33.5, sizePx: 50, durationS: 28.0, delayS: -8.6, swayPx: 12, swayS: 5.6, tiltDeg: -10, opacity: 0.16, boilMs: 550, desktopOnly: true },
  { doodleId: 'heart', leftPct: 37.0, sizePx: 46, durationS: 22.0, delayS: -19.5, swayPx: 12, swayS: 5.4, tiltDeg: -9, opacity: 0.18, boilMs: 660 },
  { doodleId: 'plane', leftPct: 40.5, sizePx: 52, durationS: 24.5, delayS: -1.8, swayPx: 17, swayS: 4.4, tiltDeg: 13, opacity: 0.23, boilMs: 520, desktopOnly: true },
  { doodleId: 'leaf', leftPct: 44.0, sizePx: 48, durationS: 29.5, delayS: -14.1, swayPx: 15, swayS: 5.7, tiltDeg: -8, opacity: 0.25, boilMs: 620, desktopOnly: true },
  { doodleId: 'butterfly', leftPct: 47.5, sizePx: 52, durationS: 21.0, delayS: -7.4, swayPx: 15, swayS: 4.9, tiltDeg: 7, opacity: 0.28, boilMs: 540 },
  { doodleId: 'balloon', leftPct: 51.0, sizePx: 56, durationS: 25.5, delayS: -20.8, swayPx: 14, swayS: 5.1, tiltDeg: 6, opacity: 0.29, boilMs: 590, desktopOnly: true },
  { doodleId: 'glasses', leftPct: 54.5, sizePx: 52, durationS: 23.5, delayS: -10.9, swayPx: 12, swayS: 5.3, tiltDeg: -8, opacity: 0.25, boilMs: 640 },
  { doodleId: 'camera', leftPct: 58.0, sizePx: 52, durationS: 28.5, delayS: -3.2, swayPx: 13, swayS: 4.7, tiltDeg: 9, opacity: 0.24, boilMs: 590, desktopOnly: true },
  { doodleId: 'mushroom', leftPct: 61.5, sizePx: 50, durationS: 20.5, delayS: -15.0, swayPx: 13, swayS: 4.8, tiltDeg: 8, opacity: 0.24, boilMs: 600 },
  { doodleId: 'star', leftPct: 65.0, sizePx: 44, durationS: 26.0, delayS: -6.7, swayPx: 14, swayS: 5.0, tiltDeg: -14, opacity: 0.25, boilMs: 530, desktopOnly: true },
  { doodleId: 'moon', leftPct: 68.5, sizePx: 48, durationS: 30.5, delayS: -17.3, swayPx: 14, swayS: 6.2, tiltDeg: -13, opacity: 0.24, boilMs: 630 },
  { doodleId: 'house', leftPct: 72.0, sizePx: 52, durationS: 22.8, delayS: -11.6, swayPx: 11, swayS: 5.1, tiltDeg: 5, opacity: 0.25, boilMs: 570, desktopOnly: true },
  { doodleId: 'snail', leftPct: 75.5, sizePx: 52, durationS: 27.0, delayS: -2.1, swayPx: 11, swayS: 5.4, tiltDeg: 6, opacity: 0.25, boilMs: 580 },
  { doodleId: 'envelope', leftPct: 79.0, sizePx: 48, durationS: 24.8, delayS: -18.4, swayPx: 12, swayS: 5.7, tiltDeg: 10, opacity: 0.26, boilMs: 680, desktopOnly: true },
  { doodleId: 'cake', leftPct: 82.5, sizePx: 52, durationS: 21.8, delayS: -7.9, swayPx: 13, swayS: 4.6, tiltDeg: -8, opacity: 0.27, boilMs: 610 },
  { doodleId: 'fish', leftPct: 86.0, sizePx: 52, durationS: 25.8, delayS: -13.5, swayPx: 14, swayS: 5.5, tiltDeg: 11, opacity: 0.29, boilMs: 560, desktopOnly: true },
  { doodleId: 'icecream', leftPct: 89.5, sizePx: 50, durationS: 23.2, delayS: -4.9, swayPx: 15, swayS: 5.6, tiltDeg: 12, opacity: 0.3, boilMs: 550, desktopOnly: true },
  { doodleId: 'flower', leftPct: 92.5, sizePx: 54, durationS: 20.2, delayS: -16.0, swayPx: 13, swayS: 4.9, tiltDeg: -7, opacity: 0.31, boilMs: 650 },
  { doodleId: 'cloud', leftPct: 95.8, sizePx: 50, durationS: 27.8, delayS: -9.1, swayPx: 11, swayS: 6.0, tiltDeg: 5, opacity: 0.3, boilMs: 620, desktopOnly: true },
]

export function HeroDoodleRain() {
  const hostRef = useRef<HTMLDivElement>(null)
  const [fallH, setFallH] = useState(520)

  useEffect(() => {
    const el = hostRef.current?.closest('.pg-hero') as HTMLElement | null
    if (!el) return
    const sync = () => {
      if (el.clientHeight > 0) setFallH(el.clientHeight)
    }
    sync()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(sync)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  return (
    <div
      ref={hostRef}
      className="hub-hero-rain-inner"
      style={{ '--hero-fall-h': `${fallH}px` } as CSSProperties}
    >
      {RAIN_LANES.map((lane, idx) => {
        const doodle = DOODLE_BY_ID.get(lane.doodleId)
        if (!doodle) return null
        return (
          <div
            key={`${lane.doodleId}-${idx}`}
            className={`hero-rain-drop${lane.desktopOnly ? ' is-desktop-only' : ''}`}
            style={
              {
                left: `${lane.leftPct}%`,
                width: `${lane.sizePx}px`,
                height: `${lane.sizePx}px`,
                '--fall-dur': `${lane.durationS}s`,
                '--fall-delay': `${lane.delayS}s`,
                '--rest-top': `${Math.round(((idx * 37) % 78) + 8)}%`,
              } as CSSProperties
            }
          >
            <div
              className="hero-rain-sway"
              style={
                {
                  '--sway-x': `${lane.swayPx}px`,
                  '--sway-dur': `${lane.swayS}s`,
                  '--sway-delay': `${(lane.delayS * 0.45).toFixed(2)}s`,
                  '--tilt-deg': `${lane.tiltDeg}deg`,
                  opacity: lane.opacity,
                } as CSSProperties
              }
            >
              <svg
                className="hero-rain-svg"
                viewBox="0 0 100 100"
                style={
                  {
                    color: doodle.color,
                    '--boil-dur': `${lane.boilMs}ms`,
                  } as CSSProperties
                }
              >
                {doodle.frames.map((paths, frameIdx) => (
                  <g key={frameIdx} className={`hero-boil-frame hero-boil-f${frameIdx}`}>
                    {paths.map((d, pIdx) => (
                      <path key={pIdx} d={d} />
                    ))}
                  </g>
                ))}
              </svg>
            </div>
          </div>
        )
      })}
    </div>
  )
}
