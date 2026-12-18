import { useEffect, useState } from 'react'
import { PenLine } from 'lucide-react'
import { Button } from './ui/Button'

const STORAGE_KEY = 'drawgpt.tips.v1'
const WIDE = '(min-width: 1024px)'

const TIPS = [
  {
    n: 1,
    side: 'left',
    title: 'Type your message',
    body: 'Replace the sample with anything. Up to 2,000 characters.',
  },
  {
    n: 2,
    side: 'right',
    title: 'Ask for a doodle',
    body: 'Describe it in a few words. The AI draws 4 options to pick from.',
  },
  {
    n: 3,
    side: 'right',
    title: 'Pick ink and pen',
    body: '12 colors, 4 pen types. Click a layer to color just that line.',
  },
] as const

function seen() {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

/**
 * First-visit coach marks (Doop "C-01 First visit (tips)").
 * Owns its own "seen" flag (localStorage `drawgpt.tips.v1`). Callouts need the desktop panels,
 * so below 1024px only the welcome toast shows. `disabled` holds it back (shared view, model loading)
 * without marking it seen.
 */
export interface FirstVisitTipsProps {
  disabled?: boolean
}

export function FirstVisitTips({ disabled = false }: FirstVisitTipsProps) {
  const [open, setOpen] = useState(() => !seen())
  const [wide, setWide] = useState(() => window.matchMedia(WIDE).matches)
  const visible = open && !disabled

  useEffect(() => {
    const mq = window.matchMedia(WIDE)
    const onChange = () => setWide(mq.matches)
    mq.addEventListener('change', onChange)
    return () => mq.removeEventListener('change', onChange)
  }, [])

  useEffect(() => {
    if (!visible) return
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dismiss()
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [visible])

  function dismiss() {
    setOpen(false)
    try {
      localStorage.setItem(STORAGE_KEY, '1')
    } catch {
      // Private mode: tips just reappear next visit.
    }
  }

  if (!visible) return null

  return (
    <div className="fv" role="region" aria-label="Quick tips">
      {wide &&
        TIPS.map((t) => (
          <div key={t.n} className="fv-tip" data-tip={t.n} data-side={t.side} role="note">
            <span className="fv-num" aria-hidden="true">
              {t.n}
            </span>
            <div>
              <p className="fv-tip-title">{t.title}</p>
              <p className="fv-tip-body">{t.body}</p>
            </div>
          </div>
        ))}

      <div className="fv-toast" role="status">
        <span className="fv-toast-icon" aria-hidden="true">
          <PenLine size={16} />
        </span>
        <div className="fv-toast-text">
          <p className="fv-toast-title">This sample is writing itself</p>
          <p className="fv-toast-body">Free, no sign-up. Everything runs in your browser.</p>
        </div>
        <Button onClick={dismiss}>Got it</Button>
      </div>
    </div>
  )
}
