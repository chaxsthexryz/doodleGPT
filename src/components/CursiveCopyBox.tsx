import { useId, useState } from 'react'
import { TEXT_STYLES, styleText, type TextStyle } from '../utils/cursiveText'
import { toast } from './ui/Toast'

const SAMPLE = 'Write something in cursive'
const LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ')

async function copyText(value: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(value)
      return true
    } catch {
      // Fallback below when Clipboard API is blocked
    }
  }
  try {
    const ta = document.createElement('textarea')
    ta.value = value
    ta.setAttribute('readonly', '')
    ta.style.position = 'fixed'
    ta.style.opacity = '0'
    document.body.appendChild(ta)
    ta.select()
    const ok = document.execCommand('copy')
    document.body.removeChild(ta)
    return ok
  } catch {
    return false
  }
}

/** One copy button at a time says "Copied"; screen readers hear it from the status line. */
function useCopy() {
  const [copied, setCopied] = useState<string | null>(null)
  const [status, setStatus] = useState('')
  const copy = async (id: string, value: string, what: string) => {
    if (!(await copyText(value))) {
      toast('Copying is blocked here. Select the text and copy it instead', 'error')
      return
    }
    setCopied(id)
    setStatus(`Copied ${what}.`)
    window.setTimeout(() => setCopied((cur) => (cur === id ? null : cur)), 1600)
  }
  const live = (
    <span className="ccopy-sr" role="status" aria-live="polite">
      {status}
    </span>
  )
  return { copied, copy, live }
}

/** The three cursive looks people paste most, right under the editor, made from the words already typed there. */
export function CursiveCopyStrip({ text }: { text: string }) {
  const { copied, copy, live } = useCopy()
  const words = text.trim() || SAMPLE
  return (
    <section className="ccopy-strip" aria-label="Copy as text">
      <div className="ccopy-strip-head">
        <h2 className="ccopy-strip-title">Copy as text</h2>
        <p>Cursive characters you can paste into a bio or caption.</p>
        <a href="#copy-paste-cursive">See all {TEXT_STYLES.length} styles</a>
      </div>
      <div className="ccopy-strip-row">
        {TEXT_STYLES.slice(0, 3).map((style) => (
          <button
            key={style.id}
            type="button"
            className="ccopy-strip-item"
            aria-label={`Copy as ${style.label.toLowerCase()} text`}
            onClick={() => void copy(style.id, styleText(words, style), `${style.label} text`)}
          >
            <span className="ccopy-strip-text">{styleText(words, style)}</span>
            <span className="ccopy-strip-action">{copied === style.id ? 'Copied' : 'Copy'}</span>
          </button>
        ))}
      </div>
      {live}
    </section>
  )
}

/** The full copy-and-paste section: every style plus an A to Z table. Shares its text with the editor above. */
export function CursiveCopyBox({ text, onTextChange }: { text: string; onTextChange: (text: string) => void }) {
  const inputId = useId()
  const { copied, copy, live } = useCopy()
  const [azStyle, setAzStyle] = useState<TextStyle>(TEXT_STYLES[0])
  const words = text.trim() || SAMPLE

  return (
    <div className="ccopy-wrap">
      <div className="ccopy-input-row">
        <label className="ccopy-label" htmlFor={inputId}>
          Your text
        </label>
        <div className="ccopy-input-box">
          <textarea
            id={inputId}
            className="ccopy-input"
            rows={2}
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
            placeholder="Type a name, quote, or bio..."
          />
          {text.length > 0 && (
            <button type="button" className="ccopy-clear" onClick={() => onTextChange('')} aria-label="Clear text">
              Clear
            </button>
          )}
        </div>
      </div>

      <ul className="ccopy-grid">
        {TEXT_STYLES.map((style) => {
          const styled = styleText(words, style)
          return (
            <li key={style.id} className="ccopy-card">
              <div className="ccopy-meta">
                <span className="ccopy-name">{style.label}</span>
                <span className="ccopy-tag">{style.tag}</span>
              </div>
              <div className="ccopy-row">
                <output className="ccopy-preview" htmlFor={inputId}>
                  {styled}
                </output>
                <button
                  type="button"
                  className="ui-btn ccopy-btn"
                  data-tone="ghost"
                  data-size="sm"
                  aria-label={`Copy ${style.label} text`}
                  onClick={() => void copy(style.id, styled, `${style.label} text`)}
                >
                  {copied === style.id ? 'Copied' : 'Copy'}
                </button>
              </div>
            </li>
          )
        })}
      </ul>

      <div className="ccopy-az">
        <div className="ccopy-az-head">
          <h3>Cursive letters A to Z</h3>
          <div className="ccopy-az-tabs" role="group" aria-label="Letter style">
            {TEXT_STYLES.slice(0, 2).map((style) => (
              <button key={style.id} type="button" aria-pressed={azStyle === style} onClick={() => setAzStyle(style)}>
                {style.label}
              </button>
            ))}
          </div>
        </div>
        <p className="ccopy-az-lede">Tap a capital or small letter to copy it.</p>
        <ul className="ccopy-az-grid">
          {LETTERS.map((upper) => (
            <li key={upper}>
              {[upper, upper.toLowerCase()].map((ch, k) => {
                const id = `az-${ch}`
                return (
                  <button
                    key={ch}
                    type="button"
                    aria-label={`Copy ${k ? 'small' : 'capital'} ${upper} in ${azStyle.label.toLowerCase()}`}
                    data-copied={copied === id || undefined}
                    onClick={() => void copy(id, styleText(ch, azStyle), `${k ? 'small' : 'capital'} ${upper}`)}
                  >
                    {copied === id ? <span className="ccopy-az-done">Copied</span> : styleText(ch, azStyle)}
                  </button>
                )
              })}
              <span aria-hidden="true">{upper}</span>
            </li>
          ))}
        </ul>
      </div>
      {live}
    </div>
  )
}
