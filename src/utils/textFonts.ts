/**
 * Normal fonts for added text boxes. All web fonts are Google Fonts under the SIL Open Font License.
 * The ids are saved in drafts: never rename one.
 */
const list = [
  { id: 'sans', label: 'Inter', family: 'Inter, system-ui, sans-serif', weight: 600, size: 60, bold: 800, italic: true },
  { id: 'poppins', label: 'Poppins', family: '"Poppins", sans-serif', weight: 500, size: 60, google: 'Poppins', bold: 700, italic: true },
  { id: 'montserrat', label: 'Montserrat', family: '"Montserrat", sans-serif', weight: 600, size: 60, google: 'Montserrat', bold: 800, italic: true },
  { id: 'quicksand', label: 'Quicksand', family: '"Quicksand", sans-serif', weight: 600, size: 62, google: 'Quicksand', bold: 700 },
  { id: 'josefin', label: 'Josefin Sans', family: '"Josefin Sans", sans-serif', weight: 500, size: 62, google: 'Josefin Sans', bold: 700, italic: true },
  { id: 'oswald', label: 'Oswald', family: '"Oswald", sans-serif', weight: 500, size: 62, google: 'Oswald', bold: 700 },
  { id: 'bebas', label: 'Bebas Neue', family: '"Bebas Neue", sans-serif', weight: 400, size: 70, google: 'Bebas Neue' },
  { id: 'playfair', label: 'Playfair Display', family: '"Playfair Display", serif', weight: 600, size: 62, google: 'Playfair Display', bold: 800, italic: true },
  { id: 'lora', label: 'Lora', family: '"Lora", serif', weight: 500, size: 62, google: 'Lora', bold: 700, italic: true },
  { id: 'cormorant', label: 'Cormorant Garamond', family: '"Cormorant Garamond", serif', weight: 600, size: 72, google: 'Cormorant Garamond', bold: 700, italic: true },
  { id: 'cinzel', label: 'Cinzel', family: '"Cinzel", serif', weight: 600, size: 60, google: 'Cinzel', bold: 800 },
  { id: 'abril', label: 'Abril Fatface', family: '"Abril Fatface", serif', weight: 400, size: 64, google: 'Abril Fatface', line: 1 },
  { id: 'berkshire', label: 'Berkshire Swash', family: '"Berkshire Swash", serif', weight: 400, size: 66, google: 'Berkshire Swash', line: 0.95 },
  { id: 'elsie', label: 'Elsie Swash Caps', family: '"Elsie Swash Caps", serif', weight: 900, size: 62, google: 'Elsie Swash Caps', line: 1 },
  { id: 'sansita', label: 'Sansita Swashed', family: '"Sansita Swashed", sans-serif', weight: 800, size: 62, google: 'Sansita Swashed', line: 1 },
  { id: 'mystery', label: 'Mystery Quest', family: '"Mystery Quest", serif', weight: 400, size: 68, google: 'Mystery Quest', line: 0.95 },
  { id: 'italiana', label: 'Italiana', family: '"Italiana", serif', weight: 400, size: 72, google: 'Italiana', line: 1 },
  { id: 'limelight', label: 'Limelight', family: '"Limelight", serif', weight: 400, size: 58, google: 'Limelight', line: 1.05 },
  { id: 'shrikhand', label: 'Shrikhand', family: '"Shrikhand", serif', weight: 400, size: 60, google: 'Shrikhand', line: 1 },
  { id: 'bagel', label: 'Bagel Fat One', family: '"Bagel Fat One", sans-serif', weight: 400, size: 64, google: 'Bagel Fat One', line: 0.95 },
  { id: 'titan', label: 'Titan One', family: '"Titan One", sans-serif', weight: 400, size: 58, google: 'Titan One', line: 1 },
  { id: 'bungee', label: 'Bungee', family: '"Bungee", sans-serif', weight: 400, size: 54, google: 'Bungee', line: 0.98 },
  { id: 'amatic', label: 'Amatic SC', family: '"Amatic SC", cursive', weight: 700, size: 92, google: 'Amatic SC', line: 0.95 },
  { id: 'monoton', label: 'Monoton', family: '"Monoton", sans-serif', weight: 400, size: 56, google: 'Monoton', line: 1.15 },
  { id: 'courier', label: 'Courier Prime', family: '"Courier Prime", monospace', weight: 400, size: 60, google: 'Courier Prime', bold: 700, italic: true },
  { id: 'pacifico', label: 'Pacifico', family: '"Pacifico", cursive', weight: 400, size: 60, google: 'Pacifico' },
  // Older drafts only. 'serif' is offered only while a box still uses it; 'hand' is the stand-in drawn before the pen.
  { id: 'serif', label: 'Serif', family: 'Georgia, "Times New Roman", serif', weight: 500, size: 66, hidden: true, bold: 700, italic: true },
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
  /** Line height, 1.25 when not set. */
  line?: number
  hidden?: boolean
  /** The weight Bold uses, when the font has one. */
  bold?: number
  italic?: boolean
}

/** What a box asks of its font. What the font does not have is ignored. */
export interface FontStyle {
  bold?: boolean
  italic?: boolean
}

export const TEXT_FONTS: readonly TextFont[] = list

/** A saved id is untrusted: anything unknown is drawn in Inter. */
export const textFont = (id: unknown): TextFont => TEXT_FONTS.find((f) => f.id === id) ?? TEXT_FONTS[0]

const variant = (f: TextFont, style: FontStyle) => ({ weight: (style.bold && f.bold) || f.weight, italic: Boolean(style.italic && f.italic) })

export function fontCss(f: TextFont, style: FontStyle = {}) {
  const { weight, italic } = variant(f, style)
  return `${italic ? 'italic ' : ''}${weight} ${f.size}px ${f.family}`
}

/** Pixels per layout unit of a font picture, so it stays sharp when large and in 4K downloads. */
export const fontBitmapScale = (w: number, h: number) => Math.max(1, Math.min(10, 3600 / Math.max(w, h), Math.sqrt(6e6 / (w * h))))

const sheets = new Map<string, Promise<boolean>>()
const linked = new Set<string>()

interface Sheet {
  key: string
  href: string
}

/** The Google Fonts stylesheet a style needs, or null when the page or the system already has it. */
function sheetFor(f: TextFont, style: FontStyle): Sheet | null {
  const { weight, italic } = variant(f, style)
  const plain = !italic && weight === f.weight
  // The page itself loads Inter, but only upright and not extra bold.
  const name = f.google ?? (f.id === 'sans' && !plain ? 'Inter' : null)
  if (!name) return null
  const axis = italic ? 'ital,wght@1,' : 'wght@'
  return {
    key: plain ? f.id : `${f.id}-${weight}${italic ? 'i' : ''}`,
    href: `https://fonts.googleapis.com/css2?family=${name.replace(/ /g, '+')}:${axis}${weight}&display=swap`,
  }
}

function loadSheet({ key, href }: Sheet): Promise<boolean> {
  let p = sheets.get(key)
  if (!p) {
    p = new Promise<boolean>((resolve) => {
      const link = document.createElement('link')
      link.rel = 'stylesheet'
      link.href = href
      link.dataset.textFont = key
      link.onload = () => {
        linked.add(key)
        resolve(true)
      }
      link.onerror = () => resolve(false)
      document.head.appendChild(link)
    })
    sheets.set(key, p)
  }
  return p
}

/** A failed font is forgotten, so the next try asks for it again. */
function dropSheet(key: string) {
  sheets.delete(key)
  linked.delete(key)
  document.querySelector(`link[data-text-font="${key}"]`)?.remove()
}

/** True when the canvas can draw `text` in this font right now. */
export function textFontReady(id: unknown, text: string, style: FontStyle = {}): boolean {
  const f = textFont(id)
  const sheet = sheetFor(f, style)
  if (sheet && !linked.has(sheet.key)) return false
  return document.fonts.check(fontCss(f, style), text)
}

/** Fetches what `text` needs of a font. False when it could not be had within 8 seconds. */
export async function loadTextFont(id: unknown, text: string, style: FontStyle = {}): Promise<boolean> {
  const f = textFont(id)
  const sheet = sheetFor(f, style)
  const load = async () => {
    if (sheet && !(await loadSheet(sheet))) return false
    // 'a' keeps the answer non-empty for text the font has no letters for (it falls back, which is fine).
    const faces = await document.fonts.load(fontCss(f, style), `a${text}`)
    return !sheet || faces.length > 0
  }
  const ok = await Promise.race([load().catch(() => false), new Promise<boolean>((r) => setTimeout(() => r(false), 8000))])
  if (!ok && sheet) dropSheet(sheet.key)
  return ok
}

/** Letter size a switch between handwriting and a font has to keep. `pct` is a share of the page width. */
export interface KeptLetters {
  pct: number
  /** Set while the new picture is not drawn yet: the width of the old one. */
  fromWidth?: number
  /** Set when the letters did not fit: the box's width, at which `pct` still stands. */
  widthPct?: number
}

/** A font's small letters, in its picture's units (the sizes above are tuned to look alike). */
export const FONT_LETTER = 30

interface LetterBox {
  widthPct: number
  naturalWidth: number
  textData?: Face & { keptLetters?: KeptLetters }
}

interface Face extends FontStyle {
  renderMode?: string
  font?: string
}

/** What a box has to keep when its text goes from `box.textData` to `next`. `letter` is its letter size now, in picture units. */
export function keepLetters(box: LetterBox, next: Face, letter: number): KeptLetters | undefined {
  // Bold and italic change a picture's width, so they keep the letter size the same way.
  const face = (d: Face) => (d.renderMode === 'font' ? `font ${d.font} ${Boolean(d.bold)} ${Boolean(d.italic)}` : 'ink')
  const kept = box.textData?.keptLetters
  if (!box.textData || face(box.textData) === face(next)) return kept
  // A size already kept stands until the box is resized, so switching to and fro never creeps.
  const stands = kept && (kept.widthPct === undefined || Math.abs(kept.widthPct - box.widthPct) < 0.01)
  return { pct: stands ? kept.pct : (box.widthPct * letter) / Math.max(1, box.naturalWidth), fromWidth: box.naturalWidth }
}

/**
 * The box width for a new picture whose letters stay as big as `box` shows them, at most `max`.
 * There is no smallest width: one would stretch the first letter typed, and every letter after it would stay that big.
 */
export const sameLetterWidth = (box: Pick<LetterBox, 'widthPct' | 'naturalWidth'>, width: number, max: number) =>
  Math.min(max, (box.widthPct * width) / Math.max(1, box.naturalWidth))

/** The box width that gives a new picture the kept letter size, never wider than the page. */
export function fitLetters(kept: KeptLetters, naturalWidth: number, letter: number): { widthPct: number; keptLetters?: KeptLetters } {
  const wanted = (kept.pct * naturalWidth) / letter
  return wanted > 100 ? { widthPct: 100, keptLetters: { pct: kept.pct, widthPct: 100 } } : { widthPct: wanted }
}
