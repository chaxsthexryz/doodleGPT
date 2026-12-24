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
  /** Line height, 1.25 when not set. */
  line?: number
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
  textData?: { renderMode?: string; font?: string; keptLetters?: KeptLetters }
}

/** What a box has to keep when its text goes from `box.textData` to `next`. `letter` is its letter size now, in picture units. */
export function keepLetters(box: LetterBox, next: { renderMode?: string; font?: string }, letter: number): KeptLetters | undefined {
  const face = (d: { renderMode?: string; font?: string }) => (d.renderMode === 'font' ? `font ${d.font}` : 'ink')
  const kept = box.textData?.keptLetters
  if (!box.textData || face(box.textData) === face(next)) return kept
  // A size already kept stands until the box is resized, so switching to and fro never creeps.
  const stands = kept && (kept.widthPct === undefined || Math.abs(kept.widthPct - box.widthPct) < 0.01)
  return { pct: stands ? kept.pct : (box.widthPct * letter) / Math.max(1, box.naturalWidth), fromWidth: box.naturalWidth }
}

/** The box width that gives a new picture the kept letter size, never wider than the page. */
export function fitLetters(kept: KeptLetters, naturalWidth: number, letter: number): { widthPct: number; keptLetters?: KeptLetters } {
  const wanted = (kept.pct * naturalWidth) / letter
  return wanted > 100 ? { widthPct: 100, keptLetters: { pct: kept.pct, widthPct: 100 } } : { widthPct: wanted }
}
