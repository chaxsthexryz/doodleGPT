import type { ReactNode } from 'react'
import { Download, PenLine, RotateCcw } from 'lucide-react'
import { Button } from './ui/Button'
import { Envelope } from './EnvelopeModal'

/**
 * Recipient page for a shared link (Doop "C-06 Recipient view").
 * Contract: render only when `active` (App's isSharedView); EnvelopeModal still opens first.
 * `onStartOwnLetter` resets to the starter letter and clears the #letter= hash.
 * With `children` (App renders LetterCanvas read-only inside) this is a full page over the editor;
 * without it, only the floating chrome shows over the editor.
 */
export interface RecipientViewProps {
  active: boolean
  onStartOwnLetter: () => void
  /** The letter itself (read-only LetterCanvas). */
  children?: ReactNode
  /** Envelope details from the share payload. */
  from?: string
  to?: string
  sealColor?: string
  onWatchAgain?: () => void
  onSaveImage?: () => void
  /** "Write one back"; defaults to onStartOwnLetter. */
  onWriteBack?: () => void
}

export function RecipientView({
  active,
  onStartOwnLetter,
  children,
  from,
  to,
  sealColor,
  onWatchAgain,
  onSaveImage,
  onWriteBack,
}: RecipientViewProps) {
  if (!active) return null
  const sender = from?.trim()
  const page = children !== undefined && children !== null && children !== false

  return (
    <div className="rv" data-mode={page ? 'page' : 'overlay'}>
      <header className="rv-top">
        <span className="rv-brand">
          <span className="rv-logo" aria-hidden="true">
            <PenLine size={16} />
          </span>
          DrawGPT
        </span>
        <h1 className="rv-from">
          {sender ? (
            <>
              <strong>{sender}</strong> sent you a handwritten letter
            </>
          ) : (
            'Someone sent you a handwritten letter'
          )}
        </h1>
        <Button tone="ghost" className="dlg-btn-outline rv-own" onClick={onStartOwnLetter}>
          Make your own, free
        </Button>
      </header>

      {page && (
        <main className="rv-stage">
          <div className="rv-letter">{children}</div>
          <Envelope className="rv-pocket" to={to} from={from} sealColor={sealColor} />
        </main>
      )}

      <nav className="rv-actions" aria-label="Letter actions">
        {onWatchAgain && (
          <Button tone="ghost" icon={<RotateCcw size={14} />} onClick={onWatchAgain}>
            Watch again
          </Button>
        )}
        {onSaveImage && (
          <Button tone="ghost" icon={<Download size={14} />} onClick={onSaveImage}>
            Save as image
          </Button>
        )}
        <Button icon={<PenLine size={14} />} onClick={onWriteBack ?? onStartOwnLetter}>
          Write one back
        </Button>
      </nav>
    </div>
  )
}
