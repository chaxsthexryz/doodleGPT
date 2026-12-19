import React, { useEffect, useRef, useState } from 'react'
import { Download, FileText, FileUp, MoreHorizontal, Pencil, RotateCcw, Share2 } from 'lucide-react'
import { Button } from './ui/Button'

/** Top bar of the editor card: editable document name and size, Import, Replay, Share, Download, and a mobile "…" menu. */
interface TopBarProps {
  title: string
  onTitleChange: (nextTitle: string) => void
  pageCount: number
  wordCount: number
  exporting: string | null
  videoProgress: number | null
  onImportDoc: () => void
  onReplayAll: () => void
  onOpenDownload: () => void
  onOpenShare: () => void
}

const plural = (n: number, word: string) => `${n.toLocaleString()} ${word}${n === 1 ? '' : 's'}`

export const TopBar: React.FC<TopBarProps> = ({
  title,
  onTitleChange,
  pageCount,
  wordCount,
  exporting,
  videoProgress,
  onImportDoc,
  onReplayAll,
  onOpenDownload,
  onOpenShare,
}) => {
  const [moreOpen, setMoreOpen] = useState(false)
  const [draft, setDraft] = useState(title)
  const [focused, setFocused] = useState(false)
  const moreRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const titleInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!focused) setDraft(title)
  }, [title, focused])

  const commitTitle = () => {
    setFocused(false)
    onTitleChange(draft)
  }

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
        <div className="ed-doc-title-wrap">
          <input
            ref={titleInputRef}
            type="text"
            className="ed-doc-title-input"
            value={draft}
            maxLength={60}
            aria-label="Page title"
            title="Click to rename this page"
            size={Math.max(10, Math.min(34, (draft || title || 'Untitled').length + 1))}
            onFocus={(e) => {
              setFocused(true)
              e.currentTarget.select()
            }}
            onChange={(e) => setDraft(e.target.value)}
            onBlur={commitTitle}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.currentTarget.blur()
              } else if (e.key === 'Escape') {
                setDraft(title)
                setFocused(false)
                e.currentTarget.blur()
              }
            }}
          />
          <Pencil
            size={12}
            className="ed-doc-title-pen"
            aria-hidden="true"
            onClick={() => titleInputRef.current?.focus()}
          />
        </div>
        <span className="ed-doc-meta">
          {pagesText} · {plural(wordCount, 'word')}
        </span>
      </div>

      <div className="ed-top-actions" role="group" aria-label="Letter actions">
        <Button tone="ghost" className="ed-top-secondary" icon={<FileUp size={14} />} onClick={onImportDoc} title="Import .txt or .docx">
          Import
        </Button>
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
              <button type="button" role="menuitem" className="topbar-menu-item topbar-menu-phone" onClick={pick(onImportDoc)}>
                <FileUp size={15} aria-hidden="true" />
                Import .txt / .docx
              </button>
              <button type="button" role="menuitem" className="topbar-menu-item topbar-menu-phone" onClick={pick(onReplayAll)}>
                <RotateCcw size={15} aria-hidden="true" />
                Replay writing
              </button>
              <button type="button" role="menuitem" className="topbar-menu-item topbar-menu-phone" onClick={pick(onOpenShare)}>
                <Share2 size={15} aria-hidden="true" />
                Share link
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  )
}
