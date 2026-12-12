import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Copy, RotateCw, Trash2 } from 'lucide-react'
import { CURATED_DOODLES, type CuratedDoodle } from '../data/curatedDoodles'
import { PALETTE_PRESETS, type PalettePreset } from '../data/templates'
import type { LetterBlock, ModelState, PaperTemplate, PlaybackSpeed } from '../types/letter'
import {
  layoutDrawingBlock,
  layoutHandwritingBlock,
  sliceStrokesForProgress,
  type LayoutResult,
} from '../utils/strokeLayout'

interface LetterCanvasProps {
  svgRef: React.RefObject<SVGSVGElement>
  template: PaperTemplate
  blocks: LetterBlock[]
  selectedBlockId: string | null
  showWaxSeal: boolean
  showStamp: boolean
  isPaused: boolean
  speed: PlaybackSpeed
  replayAllNonce: number
  redrawBlockNonce: Record<string, number>
  handState: ModelState
  drawState: ModelState
  onSelectBlock: (id: string | null) => void
  onUpdateBlockPosition: (id: string, x: number, y: number) => void
  onUpdateBlockSize: (id: string, width: number, height?: number) => void
  onDropPreset: (preset: PalettePreset, x: number, y: number) => void
  onDropCuratedDoodle: (doodle: CuratedDoodle, x: number, y: number) => void
  onRedrawBlock: (id: string) => void
  onDuplicateBlock: (id: string) => void
  onDeleteBlock: (id: string) => void
  onFocusEditor: () => void
  onAnimatingChange: (animating: boolean) => void
}

interface DropPreview {
  x: number
  y: number
  width: number
  height: number
  title: string
}

type DragSession =
  | {
      kind: 'move'
      blockId: string
      startSvgX: number
      startSvgY: number
      origX: number
      origY: number
      width: number
      height: number
    }
  | {
      kind: 'resize'
      blockId: string
      isDrawing: boolean
      startSvgX: number
      startSvgY: number
      origX: number
      origY: number
      origW: number
      origH: number
    }

export const LetterCanvas: React.FC<LetterCanvasProps> = ({
  svgRef,
  template,
  blocks,
  selectedBlockId,
  showWaxSeal,
  showStamp,
  isPaused,
  speed,
  replayAllNonce,
  redrawBlockNonce,
  handState,
  drawState,
  onSelectBlock,
  onUpdateBlockPosition,
  onUpdateBlockSize,
  onDropPreset,
  onDropCuratedDoodle,
  onRedrawBlock,
  onDuplicateBlock,
  onDeleteBlock,
  onFocusEditor,
  onAnimatingChange,
}) => {
  const [dropPreview, setDropPreview] = useState<DropPreview | null>(null)
  const [, setTick] = useState(0)
  const revealedRef = useRef<Record<string, number>>({})
  const prevTotalRef = useRef<Record<string, number>>({})
  const prevRedrawNonceRef = useRef<Record<string, number>>({})
  const dragRef = useRef<DragSession | null>(null)
  const wasAnimatingRef = useRef(false)

  // Compute vector layouts for all blocks
  const layouts = useMemo(() => {
    const map: Record<string, LayoutResult> = {}
    for (const block of blocks) {
      map[block.id] =
        block.kind === 'handwriting'
          ? layoutHandwritingBlock(block.items, block.width, block.scale)
          : layoutDrawingBlock(block.points, block.width, block.height)
    }
    return map
  }, [blocks])

  // Reset all reveal counters when Replay All is clicked
  useEffect(() => {
    revealedRef.current = {}
    setTick((t) => t + 1)
  }, [replayAllNonce])

  // Reset individual block reveal counters when explicitly redrawn or cleared
  useEffect(() => {
    let changed = false
    for (const block of blocks) {
      const nonce = redrawBlockNonce[block.id] ?? 0
      if (prevRedrawNonceRef.current[block.id] !== nonce) {
        prevRedrawNonceRef.current[block.id] = nonce
        revealedRef.current[block.id] = 0
        changed = true
      }
      const total = layouts[block.id]?.totalPoints ?? 0
      const prevTotal = prevTotalRef.current[block.id] ?? 0
      if (total < prevTotal && block.kind === 'handwriting') {
        revealedRef.current[block.id] = 0
        changed = true
      }
      // For drawings, intermediate streaming frames replace points incrementally; keep revealed capped smoothly
      if (block.kind === 'drawing' && total === 0 && prevTotal > 0) {
        revealedRef.current[block.id] = 0
        changed = true
      }
      prevTotalRef.current[block.id] = total
    }
    if (changed) setTick((t) => t + 1)
  }, [blocks, layouts, redrawBlockNonce])

  // RequestAnimationFrame loop for smooth stroke-by-stroke pen writing
  useEffect(() => {
    let rafId = 0
    let last = performance.now()

    const step = (now: number) => {
      const dt = Math.min(0.08, Math.max(0.001, (now - last) / 1000))
      last = now

      let changed = false
      let anyRemaining = false

      if (speed === 'instant') {
        for (const block of blocks) {
          const total = layouts[block.id]?.totalPoints ?? 0
          if ((revealedRef.current[block.id] ?? 0) < total) {
            revealedRef.current[block.id] = total
            changed = true
          }
        }
      } else {
        for (const block of blocks) {
          const total = layouts[block.id]?.totalPoints ?? 0
          const cur = revealedRef.current[block.id] ?? 0
          if (cur < total) {
            anyRemaining = true
            break
          }
        }

        if (!isPaused && anyRemaining) {
          // Animate the first block that still has unrevealed strokes
          let totalWaiting = 0
          for (const block of blocks) {
            const total = layouts[block.id]?.totalPoints ?? 0
            const cur = revealedRef.current[block.id] ?? 0
            if (total > cur) totalWaiting += total - cur
          }
          const rate = Math.max(210, totalWaiting / 3.2) * speed
          let budget = rate * dt

          for (const block of blocks) {
            if (budget <= 0) break
            const total = layouts[block.id]?.totalPoints ?? 0
            const cur = revealedRef.current[block.id] ?? 0
            if (cur < total) {
              const take = Math.min(budget, total - cur)
              revealedRef.current[block.id] = cur + take
              budget -= take
              changed = true
            }
          }
        }
      }

      let stillAnimating = false
      for (const block of blocks) {
        const total = layouts[block.id]?.totalPoints ?? 0
        if ((revealedRef.current[block.id] ?? 0) < total) {
          stillAnimating = true
          break
        }
      }
      if (wasAnimatingRef.current !== stillAnimating) {
        wasAnimatingRef.current = stillAnimating
        onAnimatingChange(stillAnimating)
      }

      if (changed) setTick((t) => t + 1)
      if (stillAnimating || blocks.some((b) => b.status === 'generating' || b.status === 'queued')) {
        rafId = requestAnimationFrame(step)
      }
    }

    rafId = requestAnimationFrame(step)
    return () => cancelAnimationFrame(rafId)
  }, [blocks, layouts, isPaused, speed, onAnimatingChange])

  const clientToSvg = (clientX: number, clientY: number): [number, number] => {
    const svg = svgRef.current
    if (!svg) return [80, 80]
    const ctm = svg.getScreenCTM()
    if (!ctm) return [80, 80]
    const pt = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse())
    return [pt.x, pt.y]
  }

  const handleDragOver = (e: React.DragEvent<SVGSVGElement>) => {
    const hasPreset =
      e.dataTransfer.types.includes('application/x-drawgpt-preset') ||
      e.dataTransfer.types.includes('application/x-drawgpt-curated') ||
      e.dataTransfer.types.includes('text/plain')
    if (!hasPreset) return
    e.preventDefault()
    e.dataTransfer.dropEffect = 'copy'
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    const isCurated = e.dataTransfer.types.includes('application/x-drawgpt-curated')
    const presetId = e.dataTransfer.getData('application/x-drawgpt-preset')
    const preset = PALETTE_PRESETS.find((p) => p.id === presetId) ?? PALETTE_PRESETS[2]
    const w = isCurated ? 170 : preset.defaultWidth
    const h = isCurated ? 170 : (preset.defaultHeight ?? 84)
    const title = isCurated ? 'Instant doodle' : preset.title
    const x = Math.max(24, Math.min(template.width - w - 24, sx - w / 2))
    const y = Math.max(24, Math.min(template.height - h - 24, sy - 24))
    setDropPreview({ x, y, width: w, height: h, title })
  }

  const handleDrop = (e: React.DragEvent<SVGSVGElement>) => {
    e.preventDefault()
    const curatedId = e.dataTransfer.getData('application/x-drawgpt-curated')
    const presetId =
      e.dataTransfer.getData('application/x-drawgpt-preset') || e.dataTransfer.getData('text/plain')
    setDropPreview(null)

    const curated = CURATED_DOODLES.find((d) => d.id === (curatedId || presetId))
    if (curated) {
      const [sx, sy] = clientToSvg(e.clientX, e.clientY)
      const w = 170
      const h = 170
      const x = Math.round(Math.max(24, Math.min(template.width - w - 24, sx - w / 2)))
      const y = Math.round(Math.max(24, Math.min(template.height - h - 24, sy - h / 2)))
      onDropCuratedDoodle(curated, x, y)
      return
    }

    const preset = PALETTE_PRESETS.find((p) => p.id === presetId)
    if (!preset) return
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    const w = preset.defaultWidth
    const h = preset.defaultHeight ?? 84
    const x = Math.round(Math.max(24, Math.min(template.width - w - 24, sx - w / 2)))
    const y = Math.round(Math.max(24, Math.min(template.height - h - 24, sy - 24)))
    onDropPreset(preset, x, y)
  }

  const handlePointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    const drag = dragRef.current
    if (!drag) return
    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
    const dx = sx - drag.startSvgX
    const dy = sy - drag.startSvgY

    if (drag.kind === 'move') {
      const nextX = Math.round(Math.max(16, Math.min(template.width - Math.min(drag.width, 160) - 16, drag.origX + dx)))
      const nextY = Math.round(Math.max(16, Math.min(template.height - 48, drag.origY + dy)))
      onUpdateBlockPosition(drag.blockId, nextX, nextY)
    } else {
      const maxW = template.width - drag.origX - 18
      const nextW = Math.round(Math.max(120, Math.min(maxW, drag.origW + dx)))
      if (drag.isDrawing) {
        const maxH = template.height - drag.origY - 18
        const nextH = Math.round(Math.max(96, Math.min(maxH, drag.origH + dy)))
        onUpdateBlockSize(drag.blockId, nextW, nextH)
      } else {
        onUpdateBlockSize(drag.blockId, nextW)
      }
    }
  }

  const handlePointerUp = () => {
    dragRef.current = null
  }

  // Compute rendered slices + active pen tip
  let activePenTip: [number, number] | null = null
  let activePenColor = template.defaultInk
  const renderedBlocks = blocks.map((block) => {
    const layout = layouts[block.id] ?? { strokes: [], height: 80, totalPoints: 0 }
    const revealed =
      speed === 'instant'
        ? layout.totalPoints
        : (revealedRef.current[block.id] ?? 0)
    const nib = block.nibStyle ?? 'fountain'
    const sliced = sliceStrokesForProgress(layout.strokes, revealed, nib, block.strokeWidth)
    if (!activePenTip && sliced.penTip && !isPaused) {
      activePenTip = [block.x + sliced.penTip[0], block.y + sliced.penTip[1]]
      activePenColor = block.inkColor
    }
    return { block, layout, sliced }
  })

  const selectedRender = renderedBlocks.find((r) => r.block.id === selectedBlockId)

  // Notebook line spacing calculation
  const notebookLines = useMemo(() => {
    if (template.id !== 'lined-notebook') return []
    const lines: number[] = []
    const step = template.lineSpacing ?? 34
    for (let y = 78; y < template.height - 44; y += step) {
      lines.push(y)
    }
    return lines
  }, [template])

  // Postcard airmail border stripes
  const postcardStripes = useMemo(() => {
    if (template.id !== 'postcard-airmail') return []
    const items: Array<{ x: number; y: number; color: string }> = []
    const step = 36
    let idx = 0
    for (let x = 14; x < template.width - 28; x += step) {
      const color = idx % 2 === 0 ? '#C43E35' : '#264785'
      items.push({ x, y: 12, color })
      items.push({ x, y: template.height - 20, color })
      idx++
    }
    return items
  }, [template])

  const wordCount = blocks.reduce((sum, b) => {
    if (b.kind !== 'handwriting') return sum
    return sum + b.items.filter((it) => it.kind === 'word').length
  }, 0)

  const activeGenerating = blocks.find((b) => b.status === 'generating')
  const queuedCount = blocks.filter((b) => b.status === 'queued').length

  return (
    <main className="desk-stage">
      <div className="paper-frame" style={{ maxWidth: template.orientation === 'landscape' ? 860 : 690 }}>
        <svg
          ref={svgRef}
          className={`letter-svg ${dropPreview ? 'is-drop-target' : ''}`}
          viewBox={`0 0 ${template.width} ${template.height}`}
          role="img"
          aria-label="Handwritten letter sheet"
          onDragOver={handleDragOver}
          onDragLeave={() => setDropPreview(null)}
          onDrop={handleDrop}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerLeave={handlePointerUp}
          onClick={(e) => {
            if (e.target === e.currentTarget || (e.target as Element).getAttribute('data-paper-bg') === 'true') {
              onSelectBlock(null)
            }
          }}
        >
          <defs>
            <filter id="paperGrain" x="0%" y="0%" width="100%" height="100%">
              <feTurbulence type="fractalNoise" baseFrequency="0.75" numOctaves="3" stitchTiles="stitch" result="noise" />
              <feColorMatrix type="saturate" values="0" in="noise" result="gray" />
              <feComponentTransfer in="gray" result="soft">
                <feFuncA type="linear" slope="0.045" />
              </feComponentTransfer>
            </filter>
            <radialGradient id="parchmentVignette" cx="50%" cy="48%" r="65%">
              <stop offset="65%" stopColor="#F2E8D2" stopOpacity="0" />
              <stop offset="100%" stopColor="#C9B289" stopOpacity="0.28" />
            </radialGradient>
            <linearGradient id="waxGrad" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stopColor="#A63434" />
              <stop offset="55%" stopColor="#852121" />
              <stop offset="100%" stopColor="#5D1313" />
            </linearGradient>
          </defs>

          {/* Base sheet */}
          <rect
            data-paper-bg="true"
            x={0}
            y={0}
            width={template.width}
            height={template.height}
            fill={template.paperColor}
          />

          {/* Subtle paper grain for Cotton & Parchment */}
          {(template.id === 'cream-cotton' || template.id === 'vintage-parchment') && (
            <rect
              data-paper-bg="true"
              x={0}
              y={0}
              width={template.width}
              height={template.height}
              filter="url(#paperGrain)"
              opacity={0.75}
              pointerEvents="none"
            />
          )}

          {/* Cream Cotton frame */}
          {template.id === 'cream-cotton' && (
            <rect
              data-paper-bg="true"
              x={26}
              y={26}
              width={template.width - 52}
              height={template.height - 52}
              fill="none"
              stroke="#E7DFCD"
              strokeWidth={1}
            />
          )}

          {/* Lined Notebook ruling */}
          {template.id === 'lined-notebook' && (
            <g data-paper-bg="true">
              {notebookLines.map((y) => (
                <line
                  key={y}
                  data-paper-bg="true"
                  x1={28}
                  x2={template.width - 28}
                  y1={y}
                  y2={y}
                  stroke="#D3DFEE"
                  strokeWidth={1.1}
                />
              ))}
              <line
                data-paper-bg="true"
                x1={template.marginX ?? 88}
                x2={template.marginX ?? 88}
                y1={0}
                y2={template.height}
                stroke="#DF8B85"
                strokeWidth={1.25}
              />
              <line
                data-paper-bg="true"
                x1={(template.marginX ?? 88) + 4}
                x2={(template.marginX ?? 88) + 4}
                y1={0}
                y2={template.height}
                stroke="#DF8B85"
                strokeWidth={0.75}
                opacity={0.6}
              />
              {[180, 520, 860].map((cy) => (
                <circle key={cy} cx={36} cy={cy} r={10} fill="#E5E8EE" stroke="#CFD5E0" strokeWidth={1} />
              ))}
            </g>
          )}

          {/* Vintage Parchment vignette & double border */}
          {template.id === 'vintage-parchment' && (
            <g data-paper-bg="true">
              <rect
                data-paper-bg="true"
                x={0}
                y={0}
                width={template.width}
                height={template.height}
                fill="url(#parchmentVignette)"
              />
              <rect
                data-paper-bg="true"
                x={24}
                y={24}
                width={template.width - 48}
                height={template.height - 48}
                fill="none"
                stroke="#BA9F74"
                strokeWidth={1.4}
              />
              <rect
                data-paper-bg="true"
                x={32}
                y={32}
                width={template.width - 64}
                height={template.height - 64}
                fill="none"
                stroke="#CBB692"
                strokeWidth={0.8}
              />
            </g>
          )}

          {/* Postcard Airmail trim */}
          {template.id === 'postcard-airmail' && (
            <g data-paper-bg="true">
              {postcardStripes.map((s, idx) => (
                <rect key={idx} x={s.x} y={s.y} width={20} height={8} rx={1} fill={s.color} opacity={0.85} />
              ))}
              <line
                data-paper-bg="true"
                x1={535}
                x2={535}
                y1={56}
                y2={template.height - 56}
                stroke="#D4D8E1"
                strokeWidth={1.4}
              />
              {[275, 345, 415, 485].map((y) => (
                <line
                  key={y}
                  data-paper-bg="true"
                  x1={575}
                  x2={template.width - 56}
                  y1={y}
                  y2={y}
                  stroke="#D8DCE4"
                  strokeWidth={1.2}
                />
              ))}
            </g>
          )}

          {/* Optional Corner Postage Stamp */}
          {showStamp && (
            <g
              transform={`translate(${template.width - 128}, 46)`}
              data-paper-bg="true"
              opacity={0.9}
            >
              <rect
                x={0}
                y={0}
                width={84}
                height={98}
                rx={2}
                fill="#F9F6EE"
                stroke="#C3B79E"
                strokeWidth={1.3}
                strokeDasharray="4 3"
              />
              <rect x={8} y={8} width={68} height={82} fill="none" stroke="#9B4D45" strokeWidth={1} />
              <path
                d="M22 52 Q42 26 62 52 M30 62 L54 62"
                fill="none"
                stroke="#264785"
                strokeWidth={1.6}
                strokeLinecap="round"
              />
              <text
                x={42}
                y={24}
                textAnchor="middle"
                fontSize={8.5}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fontWeight={600}
                fill="#9B4D45"
                letterSpacing={1}
              >
                AIR MAIL
              </text>
              <text
                x={42}
                y={80}
                textAnchor="middle"
                fontSize={8}
                fontFamily="Newsreader, serif"
                fill="#4A5568"
              >
                PEN POST
              </text>
            </g>
          )}

          {/* Optional Burgundy Wax Seal */}
          {showWaxSeal && (
            <g transform={`translate(${template.width - 118}, ${template.height - 118})`} data-paper-bg="true">
              <circle cx={40} cy={40} r={34} fill="url(#waxGrad)" opacity={0.94} />
              <circle cx={40} cy={40} r={28} fill="none" stroke="#C96B6B" strokeWidth={1} opacity={0.55} />
              <circle cx={40} cy={40} r={22} fill="none" stroke="#530E0E" strokeWidth={1.2} opacity={0.65} />
              <path
                d="M40 24 L47 41 L40 55 L33 41 Z"
                fill="none"
                stroke="#F2D7D7"
                strokeWidth={1.6}
                strokeLinejoin="round"
              />
              <circle cx={40} cy={38} r={2.1} fill="#F2D7D7" />
            </g>
          )}

          {/* Render all letter blocks */}
          {renderedBlocks.map(({ block, layout, sliced }) => {
            const isSelected = block.id === selectedBlockId
            const boxW = block.width
            const boxH = block.kind === 'drawing' ? block.height : layout.height

            return (
              <g key={block.id} data-block-layer="true" transform={`translate(${block.x}, ${block.y})`}>
                {/* Invisible hit box so users can grab and drag the block easily */}
                <rect
                  data-ui-only="true"
                  x={-8}
                  y={-8}
                  width={boxW + 16}
                  height={boxH + 16}
                  rx={6}
                  fill="transparent"
                  stroke={isSelected ? '#1E3A8A' : 'transparent'}
                  strokeWidth={isSelected ? 1.5 : 0}
                  strokeDasharray={isSelected ? '5 4' : undefined}
                  style={{ cursor: 'grab' }}
                  onPointerDown={(e) => {
                    e.stopPropagation()
                    onSelectBlock(block.id)
                    const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                    dragRef.current = {
                      kind: 'move',
                      blockId: block.id,
                      startSvgX: sx,
                      startSvgY: sy,
                      origX: block.x,
                      origY: block.y,
                      width: boxW,
                      height: boxH,
                    }
                  }}
                  onDoubleClick={(e) => {
                    e.stopPropagation()
                    onSelectBlock(block.id)
                    onFocusEditor()
                  }}
                />

                {/* Placeholder skeleton while generating first tokens or awaiting drawing */}
                {sliced.paths.length === 0 && (
                  <g data-ui-only="true" pointerEvents="none">
                    <rect
                      x={0}
                      y={0}
                      width={boxW}
                      height={Math.max(54, boxH)}
                      rx={6}
                      fill="rgba(30, 58, 138, 0.04)"
                      stroke="rgba(30, 58, 138, 0.25)"
                      strokeDasharray="4 4"
                    />
                    <text
                      x={boxW / 2}
                      y={Math.max(54, boxH) / 2 + 4}
                      textAnchor="middle"
                      fontSize={12.5}
                      fontFamily="Plus Jakarta Sans, sans-serif"
                      fill="#525B6B"
                    >
                      {block.status === 'error'
                        ? `Error: ${block.error || 'failed'}`
                        : block.kind === 'drawing' && drawState.status === 'loading'
                          ? 'Downloading drawing model…'
                          : block.status === 'queued'
                            ? 'Waiting in pen queue…'
                            : block.status === 'generating'
                              ? block.kind === 'drawing'
                                ? `Sketching "${block.prompt}"…`
                                : 'Writing…'
                              : block.kind === 'drawing'
                                ? `Drawing: ${block.prompt}`
                                : 'Empty text block'}
                    </text>
                  </g>
                )}

                {/* Exported DrawGPT ink strokes */}
                <g
                  fill={block.nibStyle === 'monoline' ? 'none' : block.inkColor}
                  stroke={block.nibStyle === 'monoline' ? block.inkColor : 'none'}
                  strokeWidth={block.nibStyle === 'monoline' ? block.strokeWidth : 0}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  pointerEvents="none"
                >
                  {sliced.paths.map((d, i) => (
                    <path key={i} d={d} />
                  ))}
                </g>

                {/* Resize handle when selected */}
                {isSelected && (
                  <g data-ui-only="true">
                    {block.kind === 'handwriting' ? (
                      <rect
                        x={boxW + 3}
                        y={boxH / 2 - 12}
                        width={9}
                        height={24}
                        rx={4}
                        fill="#1E3A8A"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                        style={{ cursor: 'ew-resize' }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                          dragRef.current = {
                            kind: 'resize',
                            blockId: block.id,
                            isDrawing: false,
                            startSvgX: sx,
                            startSvgY: sy,
                            origX: block.x,
                            origY: block.y,
                            origW: block.width,
                            origH: boxH,
                          }
                        }}
                      />
                    ) : (
                      <circle
                        cx={boxW + 7}
                        cy={boxH + 7}
                        r={6.5}
                        fill="#1E3A8A"
                        stroke="#FFFFFF"
                        strokeWidth={1.5}
                        style={{ cursor: 'nwse-resize' }}
                        onPointerDown={(e) => {
                          e.stopPropagation()
                          const [sx, sy] = clientToSvg(e.clientX, e.clientY)
                          dragRef.current = {
                            kind: 'resize',
                            blockId: block.id,
                            isDrawing: true,
                            startSvgX: sx,
                            startSvgY: sy,
                            origX: block.x,
                            origY: block.y,
                            origW: block.width,
                            origH: block.height,
                          }
                        }}
                      />
                    )}
                  </g>
                )}
              </g>
            )
          })}

          {/* Drop target preview when dragging from LeftPalette */}
          {dropPreview && (
            <g data-ui-only="true" pointerEvents="none">
              <rect
                x={dropPreview.x}
                y={dropPreview.y}
                width={dropPreview.width}
                height={dropPreview.height}
                rx={8}
                fill="rgba(30, 58, 138, 0.08)"
                stroke="#1E3A8A"
                strokeWidth={2}
                strokeDasharray="6 4"
              />
              <text
                x={dropPreview.x + dropPreview.width / 2}
                y={dropPreview.y + dropPreview.height / 2 + 4}
                textAnchor="middle"
                fontSize={13}
                fontWeight={600}
                fontFamily="Plus Jakarta Sans, sans-serif"
                fill="#1E3A8A"
              >
                Drop {dropPreview.title} here
              </text>
            </g>
          )}

          {/* Live animated fountain-pen nib cursor at active writing tip */}
          {activePenTip && (
            <g
              data-ui-only="true"
              transform={`translate(${activePenTip[0]}, ${activePenTip[1]})`}
              pointerEvents="none"
            >
              <circle cx={0} cy={0} r={3} fill={activePenColor} opacity={0.35} />
              <g transform="rotate(28)">
                <path
                  d="M0 0 L-7 -20 L0 -32 L7 -20 Z"
                  fill="#D4AF6A"
                  stroke="#4B3717"
                  strokeWidth={1.2}
                  strokeLinejoin="round"
                />
                <line x1={0} y1={0} x2={0} y2={-16} stroke="#4B3717" strokeWidth={1} />
                <circle cx={0} cy={-16} r={1.8} fill="#4B3717" />
                <rect x={-5} y={-52} width={10} height={21} rx={2} fill="#1E293B" />
              </g>
            </g>
          )}
        </svg>

        {/* Floating mini toolbar for selected block */}
        {selectedRender && (
          <div className="selection-bar" role="toolbar" aria-label="Selected block actions">
            <span className="selection-label">
              {selectedRender.block.kind === 'handwriting'
                ? `Handwriting · ${selectedRender.block.writer}`
                : selectedRender.block.isCurated
                  ? `Instant Doodle · "${selectedRender.block.prompt}"`
                  : `AI Sketch · "${selectedRender.block.prompt}"`}
            </span>
            <div className="selection-actions">
              <button
                type="button"
                className="mini-btn"
                onClick={() => onRedrawBlock(selectedRender.block.id)}
                title="Replay stroke animation for this block"
              >
                <RotateCw size={13} />
                <span>Redraw</span>
              </button>
              <button
                type="button"
                className="mini-btn"
                onClick={() => onDuplicateBlock(selectedRender.block.id)}
                title="Duplicate block"
              >
                <Copy size={13} />
                <span>Duplicate</span>
              </button>
              <button
                type="button"
                className="mini-btn is-danger"
                onClick={() => onDeleteBlock(selectedRender.block.id)}
                title="Delete block"
              >
                <Trash2 size={13} />
                <span>Delete</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Live status strip below sheet */}
      <div className="canvas-status">
        <span>
          {activeGenerating
            ? activeGenerating.kind === 'drawing'
              ? `Sketching "${activeGenerating.prompt}"…`
              : `Writing "${activeGenerating.role}" in hand ${activeGenerating.writer}…`
            : queuedCount > 0
              ? `${queuedCount} block${queuedCount > 1 ? 's' : ''} queued…`
              : `${wordCount} handwritten word${wordCount === 1 ? '' : 's'} · ${blocks.length} block${blocks.length === 1 ? '' : 's'}`}
        </span>
        <span>
          {handState.status === 'ready'
            ? `Running locally (${handState.fast ? 'WebAssembly SIMD' : 'JavaScript'})`
            : handState.status === 'loading'
              ? 'Loading local DrawGPT model…'
              : handState.error || ''}
        </span>
      </div>
    </main>
  )
}
