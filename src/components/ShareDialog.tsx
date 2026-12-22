import { useEffect, useId, useState } from 'react'
import { Check, Copy, Lock } from 'lucide-react'
import { Button } from './ui/Button'
import { Swatch } from './ui/Swatch'
import { DialogFrame } from './DownloadDialog'
import { Envelope } from './EnvelopeModal'

export type SealColorId = 'red' | 'navy' | 'green' | 'gold'

export const SEAL_COLORS: ReadonlyArray<{ id: SealColorId; label: string; color: string }> = [
  { id: 'red', label: 'Red seal', color: 'var(--color-ink-red)' },
  { id: 'navy', label: 'Navy seal', color: 'var(--color-ink-navy)' },
  { id: 'green', label: 'Green seal', color: 'var(--color-ink-green)' },
  { id: 'gold', label: 'Gold seal', color: 'var(--color-ink-gold)' },
]

/** Envelope details the recipient sees. App should carry them in the share payload (see revamp_notes/E.md). */
export interface ShareEnvelope {
  to: string
  from: string
  seal: SealColorId
}

/**
 * Share dialog (Doop "C-05 Share dialog"), opened from TopBar's Share button.
 * Contract: visible when `open`; `onClose` dismisses. `onCopyShareLink` builds the #letter= link
 * and copies it (App passes it back as `shareUrl`); `shareCopied` is true for ~2.6s afterwards.
 */
export interface ShareDialogProps {
  open: boolean
  onClose: () => void
  onCopyShareLink: (envelope?: ShareEnvelope) => void
  shareCopied: boolean
  /** The last link built, if App tracks it; otherwise read from the URL bar after copying. */
  shareUrl?: string
  /** True when uploaded photos or custom paper won't ride along inside the #letter= URL. */
  hasLocalMedia?: boolean
}

const shortLink = (url: string) => url.replace(/^https?:\/\//, '')

export function ShareDialog({ open, onClose, onCopyShareLink, shareCopied, shareUrl, hasLocalMedia }: ShareDialogProps) {
  const [to, setTo] = useState('')
  const [from, setFrom] = useState('')
  const [seal, setSeal] = useState<SealColorId>('red')
  const [link, setLink] = useState('')
  const toId = useId()
  const fromId = useId()
  const linkId = useId()

  // A link from an earlier open may no longer match the letter.
  useEffect(() => {
    if (open) setLink('')
  }, [open])

  // App writes the #letter= link into the URL bar when it copies; mirror it in the field.
  useEffect(() => {
    if (shareUrl) setLink(shareUrl)
    else if (shareCopied && window.location.hash.startsWith('#letter=')) setLink(window.location.href)
  }, [shareCopied, shareUrl])

  const sealColor = SEAL_COLORS.find((s) => s.id === seal)!.color

  return (
    <DialogFrame
      open={open}
      onClose={onClose}
      title="Share your letter"
      description="They open the link and watch it write itself, like a real letter."
      className="dlg-share"
    >
      <div className="dlg-body">
        <div className="sh-preview">
          <Envelope to={to || 'you'} from={from} sealColor={sealColor} />
        </div>

        <div className="sh-row">
          <div className="dlg-field sh-grow">
            <label className="dlg-label" htmlFor={toId}>
              To
            </label>
            <input
              id={toId}
              className="dlg-input"
              value={to}
              maxLength={40}
              placeholder="Their name"
              autoComplete="off"
              onChange={(e) => setTo(e.target.value)}
            />
          </div>
          <div className="dlg-field sh-grow">
            <label className="dlg-label" htmlFor={fromId}>
              From
            </label>
            <input
              id={fromId}
              className="dlg-input"
              value={from}
              maxLength={40}
              placeholder="Your name"
              autoComplete="name"
              onChange={(e) => setFrom(e.target.value)}
            />
          </div>
          <div className="dlg-field">
            <span className="dlg-label" id={`${linkId}-seal`}>
              Seal
            </span>
            <div className="sh-seals" role="group" aria-labelledby={`${linkId}-seal`}>
              {SEAL_COLORS.map((s) => (
                <Swatch
                  key={s.id}
                  label={s.label}
                  color={s.color}
                  ink={s.id === 'gold' ? 'gold' : undefined}
                  selected={seal === s.id}
                  onClick={() => setSeal(s.id)}
                />
              ))}
            </div>
          </div>
        </div>

        {hasLocalMedia && (
          <p className="dlg-hint">
            Uploaded photos and custom paper stay on this device and are not included in the share link.
          </p>
        )}

        <div className="dlg-field">
          <label className="dlg-label" htmlFor={linkId}>
            Link
          </label>
          <div className="sh-link">
            <input
              id={linkId}
              className="dlg-input sh-link-field"
              readOnly
              value={link ? shortLink(link) : ''}
              placeholder="Your link appears here when you copy it"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button
              className="sh-copy"
              icon={shareCopied ? <Check size={14} /> : <Copy size={14} />}
              onClick={() => onCopyShareLink({ to: to.trim(), from: from.trim(), seal })}
              aria-live="polite"
            >
              {shareCopied ? 'Copied' : 'Copy link'}
            </Button>
          </div>
        </div>
      </div>

      <footer className="dlg-foot dlg-foot-note-only">
        <Lock size={14} aria-hidden="true" className="sh-lock" />
        <span className="dlg-foot-note">The whole letter lives inside the link. Nothing is uploaded.</span>
      </footer>
    </DialogFrame>
  )
}
