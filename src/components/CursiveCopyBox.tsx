import { useId, useState } from 'react'

interface CursiveStyle {
  id: string
  label: string
  tag: string
  upper: string[]
  lower: string[]
}

const CURSIVE_STYLES: CursiveStyle[] = [
  {
    id: 'script',
    label: 'Cursive Script',
    tag: 'Instagram & bios',
    upper: Array.from('𝒜ℬ𝒞𝒟ℰℱ𝒢ℋℐ𝒥𝒦ℒℳ𝒩𝒪𝒫𝒬ℛ𝒮𝒯𝒰𝒱𝒲𝒳𝒴𝒵'),
    lower: Array.from('𝒶𝒷𝒸𝒹ℯ𝒻ℊ𝒽𝒾𝒿𝓀𝓁𝓂𝓃ℴ𝓅𝓆𝓇𝓈𝓉𝓊𝓋𝓌𝓍𝓎𝓏'),
  },
  {
    id: 'bold-script',
    label: 'Bold Cursive',
    tag: 'Headings & names',
    upper: Array.from('𝓐𝓑𝓒𝓓𝓔𝓕𝓖𝓗𝓘𝓙𝓚𝓛𝓜𝓝𝓞𝓟𝓠𝓡𝓢𝓣𝓤𝓥𝓦𝓧𝓨𝓩'),
    lower: Array.from('𝓪𝓫𝓬𝓭𝓮𝓯𝓰𝓱𝓲𝓳𝓴𝓵𝓶𝓷𝓸𝓹𝓺𝓻𝓼𝓽𝓾𝓿𝔀𝔁𝔂𝔃'),
  },
  {
    id: 'italic',
    label: 'Classic Italic',
    tag: 'Subtle emphasis',
    upper: Array.from('𝐴𝐵𝐶𝐷𝐸𝐹𝐺𝐻𝐼𝐽𝐾𝐿𝑀𝑁𝑂𝑃𝑄𝑅𝑆𝑇𝑈𝑉𝑊𝑋𝑌𝑍'),
    lower: Array.from('𝑎𝑏𝑐𝑑𝑒𝑓𝑔ℎ𝑖𝑗𝑘𝑙𝑚𝑛𝑜𝑝𝑞𝑟𝑠𝑡𝑢𝑣𝑤𝑥𝑦𝑧'),
  },
  {
    id: 'bold-italic',
    label: 'Bold Italic',
    tag: 'Strong italic',
    upper: Array.from('𝑨𝑩𝑪𝑫𝑬𝑭𝑮𝑯𝑰𝑱𝑲𝑳𝑴𝑵𝑶𝑷𝑸𝑹𝑺𝑻𝑼𝑽𝑾𝑿𝒀𝒁'),
    lower: Array.from('𝒂𝒃𝒄𝒅𝒆𝒇𝒈𝒉𝒊𝒋𝒌𝒍𝒎𝒏𝒐𝒑𝒒𝒓𝒔𝒕𝒖𝒗𝒘𝒙𝒚𝒛'),
  },
]

function toUnicodeCursive(text: string, style: CursiveStyle): string {
  let out = ''
  for (const ch of text) {
    const code = ch.charCodeAt(0)
    if (code >= 65 && code <= 90) {
      out += style.upper[code - 65] ?? ch
    } else if (code >= 97 && code <= 122) {
      out += style.lower[code - 97] ?? ch
    } else {
      out += ch
    }
  }
  return out
}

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

export function CursiveCopyBox() {
  const inputId = useId()
  const [text, setText] = useState('Write something in cursive')
  const [copiedId, setCopiedId] = useState<string | null>(null)
  const [statusMsg, setStatusMsg] = useState('')

  const sampleText = text.trim().length > 0 ? text : 'Write something in cursive'

  const handleCopy = async (style: CursiveStyle, rendered: string) => {
    const ok = await copyText(rendered)
    if (ok) {
      setCopiedId(style.id)
      setStatusMsg(`Copied ${style.label} text to clipboard.`)
      window.setTimeout(() => {
        setCopiedId((cur) => (cur === style.id ? null : cur))
      }, 1600)
    }
  }

  return (
    <div className="ccopy-wrap">
      <div className="ccopy-input-row">
        <label className="ccopy-label" htmlFor={inputId}>
          Type text for copy-and-paste cursive
        </label>
        <div className="ccopy-input-box">
          <input
            id={inputId}
            className="ccopy-input"
            type="text"
            value={text}
            onChange={(e) => setText(e.target.value)}
            placeholder="Type any name, quote, or bio..."
          />
          {text.length > 0 && (
            <button
              type="button"
              className="ccopy-clear"
              onClick={() => setText('')}
              aria-label="Clear text"
            >
              Clear
            </button>
          )}
        </div>
      </div>

      <div className="ccopy-grid">
        {CURSIVE_STYLES.map((style) => {
          const rendered = toUnicodeCursive(sampleText, style)
          const isCopied = copiedId === style.id
          return (
            <div key={style.id} className="ccopy-card">
              <div className="ccopy-meta">
                <span className="ccopy-name">{style.label}</span>
                <span className="ccopy-tag">{style.tag}</span>
              </div>
              <div className="ccopy-row">
                <output className="ccopy-preview" htmlFor={inputId}>
                  {rendered}
                </output>
                <button
                  type="button"
                  className="ui-btn ccopy-btn"
                  data-tone="ghost"
                  data-size="sm"
                  onClick={() => void handleCopy(style, rendered)}
                >
                  {isCopied ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          )
        })}
      </div>

      <span className="ccopy-sr" role="status" aria-live="polite">
        {statusMsg}
      </span>
    </div>
  )
}
