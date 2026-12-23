import React, { useEffect, useRef, useState } from 'react'
import { Download, FileText, Pencil } from 'lucide-react'
import { Button } from './ui/Button'
import { TopMore, TopUndo, usePhone } from './ui/Dock'

/** Top bar of the editor card: editable document name and size, Import, Replay, Share, Download, and on phones undo, redo and a "More" sheet. */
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
  canUndo: boolean
  canRedo: boolean
  onUndo: () => void
  onRedo: () => void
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
  canUndo,
  canRedo,
  onUndo,
  onRedo,
}) => {
  const phone = usePhone()
  const [draft, setDraft] = useState(title)
  const [focused, setFocused] = useState(false)
  const titleInputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!focused) setDraft(title)
  }, [title, focused])

  const commitTitle = () => {
    setFocused(false)
    onTitleChange(draft)
  }

  const pagesText = plural(pageCount, 'page')
  const downloadLabel =
    exporting === 'video' ? `Video ${videoProgress ?? 0}%` : exporting ? 'Exporting…' : pageCount > 1 && !phone ? `Download ${pagesText}` : 'Download'

  const doc = (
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
  )

  return (
    <header className="ed-top">
      <span className="ed-doc-icon" aria-hidden="true">
        <FileText size={16} />
      </span>
      {!phone && doc}

      <div className="ed-top-actions" role="group" aria-label="Letter actions">
        <TopUndo canUndo={canUndo} canRedo={canRedo} onUndo={onUndo} onRedo={onRedo} />
        <TopMore>
          {phone && doc}
        <Button tone="ghost" className="ed-top-secondary" onClick={onImportDoc} title="Import .txt or .docx">
          Import
        </Button>
        <Button tone="ghost" className="ed-top-secondary" onClick={onReplayAll} title="Replay the whole letter stroke by stroke">
          Replay
        </Button>
        <Button tone="ghost" className="ed-top-secondary" onClick={onOpenShare}>
          Share
        </Button>
        </TopMore>
        <Button tone="accent" icon={<Download size={14} strokeWidth={2.2} />} onClick={onOpenDownload} disabled={Boolean(exporting)}>
          {downloadLabel}
        </Button>
      </div>
    </header>
  )
}
