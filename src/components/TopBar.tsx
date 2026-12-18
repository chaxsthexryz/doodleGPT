import React, { useEffect, useRef, useState } from 'react'
import { Cpu, Download, Megaphone, MoreHorizontal, PenLine } from 'lucide-react'
import type { ModelState } from '../types/letter'
import { Button } from './ui/Button'

interface TopBarProps {
  handState: ModelState
  drawState: ModelState
  showAdSlot: boolean
  exporting: string | null
  videoProgress: number | null
  onReplayAll: () => void
  onOpenModels: () => void
  onToggleAdSlot: () => void
  /** Opens DownloadDialog. */
  onOpenDownload: () => void
  /** Opens ShareDialog. */
  onOpenShare: () => void
  /** Optional document name shown after the wordmark. */
  docTitle?: string
}

function modelStatus(hand: ModelState, draw: ModelState): { tone: string; text: string } {
  if (hand.status === 'error' || draw.status === 'error') return { tone: 'error', text: 'Model failed to load' }
  if (hand.status === 'loading') {
    const pct = hand.totalBytes ? Math.min(100, Math.round((hand.gotBytes / hand.totalBytes) * 100)) : 0
    return { tone: 'loading', text: `Loading handwriting · ${pct}%` }
  }
  if (hand.status !== 'ready') return { tone: 'loading', text: 'Starting models…' }
  if (draw.status === 'loading') return { tone: 'loading', text: 'Loading sketch model…' }
  return {
    tone: 'ready',
    text: hand.customName ? `Custom model · runs in browser` : 'Model ready · runs in browser',
  }
}

export const TopBar: React.FC<TopBarProps> = ({
  handState,
  drawState,
  showAdSlot,
  exporting,
  videoProgress,
  onReplayAll,
  onOpenModels,
  onToggleAdSlot,
  onOpenDownload,
  onOpenShare,
  docTitle,
}) => {
  const [moreOpen, setMoreOpen] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!moreOpen) return
    moreRef.current?.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus()
    const onPointerDown = (e: MouseEvent) => {
      if (!moreRef.current?.contains(e.target as Node)) setMoreOpen(false)
    }
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setMoreOpen(false)
        triggerRef.current?.focus()
      }
    }
    window.addEventListener('mousedown', onPointerDown)
    window.addEventListener('keydown', onKeyDown)
    return () => {
      window.removeEventListener('mousedown', onPointerDown)
      window.removeEventListener('keydown', onKeyDown)
    }
  }, [moreOpen])

  const onMenuKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowDown: 1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]'))
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(i + step + items.length) % items.length]?.focus()
  }

  const pick = (action: () => void) => () => {
    setMoreOpen(false)
    triggerRef.current?.focus()
    action()
  }

  const status = modelStatus(handState, drawState)
  const downloadLabel = exporting === 'video' ? `Video ${videoProgress ?? 0}%` : exporting ? 'Exporting…' : 'Download'

  return (
    <header className="topbar">
      <div className="topbar-pill doc-pill">
        <span className="doc-pill-mark" aria-hidden="true">
          <PenLine size={16} strokeWidth={2.2} />
        </span>
        <h1 className="doc-pill-title">
          DrawGPT
          {docTitle && <span className="doc-pill-doc"> / {docTitle}</span>}
        </h1>
        <span className="doc-pill-status" data-tone={status.tone} role="status">
          {status.text}
        </span>
        <Button
          tone="ghost"
          size="sm"
          className="doc-pill-models"
          icon={<Cpu size={13} />}
          onClick={onOpenModels}
          title="Inspect DrawGPT models or load your own .npz"
        >
          Models
        </Button>
      </div>

      <div className="topbar-pill topbar-actions" role="group" aria-label="Letter actions">
        <Button tone="ghost" onClick={onReplayAll} title="Replay the whole letter stroke by stroke">
          Replay
        </Button>
        <Button tone="ghost" onClick={onOpenShare}>
          Share
        </Button>
        <Button icon={<Download size={14} strokeWidth={2.2} />} onClick={onOpenDownload} disabled={Boolean(exporting)}>
          {downloadLabel}
        </Button>

        <div className="topbar-more" ref={moreRef}>
          <button
            ref={triggerRef}
            type="button"
            className="topbar-more-trigger"
            aria-label="More options"
            title="More options"
            aria-haspopup="menu"
            aria-expanded={moreOpen}
            onClick={() => setMoreOpen((v) => !v)}
          >
            <MoreHorizontal size={18} />
          </button>
          {moreOpen && (
            <div className="topbar-menu" role="menu" aria-label="More options" onKeyDown={onMenuKeyDown}>
              <button type="button" role="menuitem" className="topbar-menu-item" onClick={pick(onOpenModels)}>
                <Cpu size={15} aria-hidden="true" />
                Custom models
              </button>
              <button type="button" role="menuitem" className="topbar-menu-item" onClick={pick(onToggleAdSlot)}>
                <Megaphone size={15} aria-hidden="true" />
                {showAdSlot ? 'Hide ad preview' : 'Show ad preview'}
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
