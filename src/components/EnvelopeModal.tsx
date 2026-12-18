import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { MailOpen } from 'lucide-react'
import { Button } from './ui/Button'
import { DialogFrame } from './DownloadDialog'

export interface EnvelopeProps {
  /** Recipient name, written by hand on the front ("To Grandma"). */
  to?: string
  /** Sender name; its first letter is pressed into the seal. */
  from?: string
  /** Any CSS color, e.g. var(--color-ink-red). */
  sealColor?: string
  /** Flap folded back (opening animation). */
  open?: boolean
  className?: string
  style?: CSSProperties
}

/** Cream envelope with a wax seal, shared by the share preview, the opening modal and the recipient pocket. */
export function Envelope({ to, from, sealColor = 'var(--color-ink-red)', open = false, className, style }: EnvelopeProps) {
  const initial = from?.trim().charAt(0).toUpperCase()
  return (
    <div
      className={className ? `env ${className}` : 'env'}
      data-open={open || undefined}
      style={{ ...style, ['--seal' as string]: sealColor }}
      aria-hidden="true"
    >
      <svg className="env-creases" viewBox="0 0 260 150" preserveAspectRatio="none">
        <path d="M0 150 104 70M260 150 156 70" />
      </svg>
      <svg className="env-flap" viewBox="0 0 260 87" preserveAspectRatio="none">
        <path d="M0 0H260L130 87Z" />
      </svg>
      <span className="env-seal">{initial}</span>
      {to?.trim() && <span className="env-to">To {to.trim()}</span>}
    </div>
  )
}

interface EnvelopeModalProps {
  open: boolean
  onOpenWatch: () => void
  onSkipInstant: () => void
  to?: string
  from?: string
  sealColor?: string
}

const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

export const EnvelopeModal = ({ open, onOpenWatch, onSkipInstant, to, from, sealColor }: EnvelopeModalProps) => {
  const [opening, setOpening] = useState(false)
  const timerRef = useRef<number | undefined>(undefined)

  if (!open && opening) setOpening(false)

  // Closing (or unmounting) cancels a pending open so onOpenWatch never fires after a skip.
  useEffect(() => {
    if (!open) window.clearTimeout(timerRef.current)
  }, [open])
  useEffect(() => () => window.clearTimeout(timerRef.current), [])

  const openAndWatch = () => {
    if (opening) return
    if (reducedMotion()) return onOpenWatch()
    setOpening(true)
    // Let the flap fold back before the letter starts writing.
    timerRef.current = window.setTimeout(onOpenWatch, 560)
  }

  const skip = () => {
    window.clearTimeout(timerRef.current)
    onSkipInstant()
  }

  return (
    <DialogFrame
      open={open}
      onClose={skip}
      hideClose
      closeOnScrim={false}
      className="dlg-envelope"
      title={from?.trim() ? `${from.trim()} sent you a handwritten letter` : 'A handwritten letter for you'}
      description="Open it to watch the pen write every line, live."
    >
      <div className="dlg-envelope-stage">
        <Envelope to={to} from={from} sealColor={sealColor} open={opening} />
      </div>
      <div className="dlg-envelope-actions">
        <Button icon={<MailOpen size={15} />} onClick={openAndWatch} data-autofocus>
          Open &amp; watch it write
        </Button>
        <Button tone="ghost" onClick={skip} disabled={opening}>
          Skip, show the whole letter
        </Button>
      </div>
    </DialogFrame>
  )
}
