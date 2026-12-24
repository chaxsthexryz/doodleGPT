/**
 * Normal fonts for added text boxes. All web fonts are Google Fonts under the SIL Open Font License.
 * The ids are saved in drafts: never rename one.
 */
const list = [
  { id: 'sans', label: 'Inter', family: 'Inter, system-ui, sans-serif', weight: 600, size: 60 },
  { id: 'poppins', label: 'Poppins', family: '"Poppins", sans-serif', weight: 500, size: 60, google: 'Poppins' },
  { id: 'montserrat', label: 'Montserrat', family: '"Montserrat", sans-serif', weight: 600, size: 60, google: 'Montserrat' },
  { id: 'quicksand', label: 'Quicksand', family: '"Quicksand", sans-serif', weight: 600, size: 62, google: 'Quicksand' },
  { id: 'josefin', label: 'Josefin Sans', family: '"Josefin Sans", sans-serif', weight: 500, size: 62, google: 'Josefin Sans' },
  { id: 'oswald', label: 'Oswald', family: '"Oswald", sans-serif', weight: 500, size: 62, google: 'Oswald' },
  { id: 'bebas', label: 'Bebas Neue', family: '"Bebas Neue", sans-serif', weight: 400, size: 70, google: 'Bebas Neue' },
  { id: 'playfair', label: 'Playfair Display', family: '"Playfair Display", serif', weight: 600, size: 62, google: 'Playfair Display' },
  { id: 'lora', label: 'Lora', family: '"Lora", serif', weight: 500, size: 62, google: 'Lora' },
  { id: 'cormorant', label: 'Cormorant Garamond', family: '"Cormorant Garamond", serif', weight: 600, size: 72, google: 'Cormorant Garamond' },
  { id: 'cinzel', label: 'Cinzel', family: '"Cinzel", serif', weight: 600, size: 60, google: 'Cinzel' },
  { id: 'abril', label: 'Abril Fatface', family: '"Abril Fatface", serif', weight: 400, size: 64, google: 'Abril Fatface' },
  { id: 'courier', label: 'Courier Prime', family: '"Courier Prime", monospace', weight: 400, size: 60, google: 'Courier Prime' },
  { id: 'pacifico', label: 'Pacifico', family: '"Pacifico", cursive', weight: 400, size: 60, google: 'Pacifico' },
  // Older drafts only. 'serif' is offered only while a box still uses it; 'hand' is the stand-in drawn before the pen.
  { id: 'serif', label: 'Serif', family: 'Georgia, "Times New Roman", serif', weight: 500, size: 66, hidden: true },
  { id: 'hand', label: 'Hand', family: 'Caveat, cursive', weight: 700, size: 84, hidden: true },
] as const

export type CanvasTextFont = (typeof list)[number]['id']

export interface TextFont {
  id: CanvasTextFont
  label: string
  family: string
  weight: number
  size: number
  google?: string
  hidden?: boolean
}

export const TEXT_FONTS: readonly TextFont[] = list

/** A saved id is untrusted: anything unknown is drawn in Inter. */
export const textFont = (id: unknown): TextFont => TEXT_FONTS.find((f) => f.id === id) ?? TEXT_FONTS[0]

export const fontCss = (f: TextFont) => `${f.weight} ${f.size}px ${f.family}`

/** Pixels per layout unit of a font picture, so it stays sharp when large and in 4K downloads. */
export const fontBitmapScale = (w: number, h: number) => Math.max(1, Math.min(10, 3600 / Math.max(w, h), Math.sqrt(6e6 / (w * h))))

const sheets = new Map<string, Promise<boolean>>()
const linked = new Set<string>()

function loadSheet(f: TextFont): Promise<boolean> {
  let p = sheets.get(f.id)
  if (!p) {
    p = new Promise<boolean>((resolve) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = `https://fonts.googleapis.com/css2?family=${f.google!.replace(/ /g, '+')}:wght@${f.weight}&display=swap`
      link.dataset.textFont = f.id
      link.onload = () => {
        linked.add(f.id)
        resolve(true)
      }
      link.onerror = () => resolve(false)
      document.head.appendChild(link)
    })
    sheets.set(f.id, p)
  }
  return p
}

/** A failed font is forgotten, so the next try asks for it again. */
function dropSheet(id: string) {
  sheets.delete(id)
  linked.delete(id)
  document.querySelector(`link[data-text-font="${id}"]`)?.remove()
}

/** True when the canvas can draw `text` in this font right now. */
export function textFontReady(id: unknown, text: string): boolean {
  const f = textFont(id)
  if (f.google && !linked.has(f.id)) return false
  return document.fonts.check(fontCss(f), text)
}

/** Fetches what `text` needs of a font. False when it could not be had within 8 seconds. */
export async function loadTextFont(id: unknown, text: string): Promise<boolean> {
  const f = textFont(id)
  const load = async () => {
    if (f.google && !(await loadSheet(f))) return false
    // 'a' keeps the answer non-empty for text the font has no letters for (it falls back, which is fine).
    const faces = await document.fonts.load(fontCss(f), `a${text}`)
    return !f.google || faces.length > 0
  }
  const ok = await Promise.race([load().catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))])
  if (!ok && f.google) dropSheet(f.id)
  return ok
}
