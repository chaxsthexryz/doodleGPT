import React from 'react'
import { MailOpen } from 'lucide-react'

interface EnvelopeModalProps {
  open: boolean
  onOpenWatch: () => void
  onSkipInstant: () => void
}

export const EnvelopeModal: React.FC<EnvelopeModalProps> = ({ open, onOpenWatch, onSkipInstant }) => {
  if (!open) return null

  return (
    <div className="envelope-backdrop" role="dialog" aria-modal="true" aria-labelledby="envelope-title">
      <div className="envelope-card">
        <div className="envelope-visual" aria-hidden="true">
          <svg viewBox="0 0 360 220" width="320" height="196">
            <defs>
              <linearGradient id="envPaper" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#FCF9F2" />
                <stop offset="100%" stopColor="#F2EAD9" />
              </linearGradient>
              <linearGradient id="envSeal" x1="0%" y1="0%" x2="100%" y2="100%">
                <stop offset="0%" stopColor="#A83232" />
                <stop offset="100%" stopColor="#651515" />
              </linearGradient>
            </defs>
            <rect x="10" y="14" width="340" height="192" rx="8" fill="url(#envPaper)" stroke="#D4C7AD" strokeWidth="2" />
            <path d="M12 198 L180 96 L348 198" fill="none" stroke="#DECFA9" strokeWidth="1.5" />
            <path d="M12 18 L180 126 L348 18 Z" fill="#F6EFE0" stroke="#D4C7AD" strokeWidth="1.8" />
            <circle cx="180" cy="126" r="24" fill="url(#envSeal)" />
            <circle cx="180" cy="126" r="18" fill="none" stroke="#DF9F9F" strokeWidth="1" opacity="0.6" />
            <path d="M180 115 L185 127 L180 137 L175 127 Z" fill="none" stroke="#F8E1E1" strokeWidth="1.5" />
          </svg>
        </div>

        <h2 id="envelope-title" className="envelope-title">
          A handwritten letter for you
        </h2>
        <p className="envelope-sub">
          Open the sealed envelope to watch the pen write this letter live on paper.
        </p>

        <div className="envelope-actions">
          <button type="button" className="btn btn-primary" onClick={onOpenWatch}>
            <MailOpen size={16} />
            <span>Open &amp; watch it write</span>
          </button>
          <button type="button" className="btn btn-ghost" onClick={onSkipInstant}>
            Skip animation &amp; view letter
          </button>
        </div>
      </div>
    </div>
  )
}
