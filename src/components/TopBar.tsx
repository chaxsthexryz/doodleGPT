import React, { useEffect, useRef, useState } from 'react'
import { Cpu, Download, FileText, Megaphone, MoreHorizontal, RotateCcw, Share2 } from 'lucide-react'
import { Button } from './ui/Button'

/** Top bar of the editor card: document name and size, Replay, Share, Download, and a "…" menu. */
interface TopBarProps {
  title: string
  pageCount: number
  wordCount: number
  showAdSlot: boolean
  exporting: string | null
  videoProgress: number | null
  onReplayAll: () => void
  onOpenModels: () => void
  onToggleAdSlot: () => void
  onOpenDownload: () => void
  onOpenShare: () => void
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

export const TopBar: React.FC<TopBarProps> = ({
  title,
  pageCount,
  wordCount,
  showAdSlot,
  exporting,
  videoProgress,
  onReplayAll,
  onOpenModels,
  onToggleAdSlot,
  onOpenDownload,
  onOpenShare,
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
    const items = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]')).filter(
      (el) => el.offsetParent !== null
    )
    const i = items.indexOf(document.activeElement as HTMLButtonElement)
    items[(i + step + items.length) % items.length]?.focus()
  }

  const pick = (action: () => void) => () => {
    setMoreOpen(false)
    triggerRef.current?.focus()
    action()
  }

  const pagesText = plural(pageCount, 'page')
  const downloadLabel =
    exporting === 'video' ? `Video ${videoProgress ?? 0}%` : exporting ? 'Exporting…' : pageCount > 1 ? `Download ${pagesText}` : 'Download'

  return (
    <header className="ed-top">
      <span className="ed-doc-icon" aria-hidden="true">
        <FileText size={16} />
      </span>
      <div className="ed-doc">
        <h2 className="ed-doc-title">{title}</h2>
        <span className="ed-doc-meta">
          {pagesText} · {plural(wordCount, 'word')}
        </span>
      </div>

      <div className="ed-top-actions" role="group" aria-label="Letter actions">
        <Button tone="ghost" className="ed-top-secondary" onClick={onReplayAll} title="Replay the whole letter stroke by stroke">
          Replay
        </Button>
        <Button tone="ghost" className="ed-top-secondary" onClick={onOpenShare}>
          Share
        </Button>
        <Button tone="accent" icon={<Download size={14} strokeWidth={2.2} />} onClick={onOpenDownload} disabled={Boolean(exporting)}>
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
              <button type="button" role="menuitem" className="topbar-menu-item topbar-menu-phone" onClick={pick(onReplayAll)}>
                <RotateCcw size={15} aria-hidden="true" />
                Replay writing
              </button>
              <button type="button" role="menuitem" className="topbar-menu-item topbar-menu-phone" onClick={pick(onOpenShare)}>
                <Share2 size={15} aria-hidden="true" />
                Share link
              </button>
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
