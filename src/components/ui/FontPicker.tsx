import { useEffect, useLayoutEffect, useRef, useState, type Dispatch, type SetStateAction } from 'react'
import { Type } from 'lucide-react'
import { renderTextLayerDataUrl, type CanvasTextData, type CanvasTextFont } from '../../utils/canvasOverlays'
import { fitLetters, loadTextFont, textFont, textFontReady, TEXT_FONTS } from '../../utils/textFonts'
import { BarIcon } from './Dock'
import { Popover } from './Popover'
import { toast } from './Toast'

const failed = (id: unknown) => toast(`Could not load ${textFont(id).label}. Check your connection.`, 'error')

/** The text box bar's font list: the handwriting first, then each font in its own face. */
export function FontPicker(props: {
  data: CanvasTextData
  handLabel: string
  onHand: () => void
  onFont: (id: CanvasTextFont) => void
}) {
  const [open, setOpen] = useState(false)
  const current = props.data.renderMode === 'font' ? textFont(props.data.font) : null
  const latest = useRef(props)
  latest.current = props
  const pickNo = useRef(0)
  const alive = useRef(true)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])
  const shown = TEXT_FONTS.filter((f) => !f.hidden || f.id === current?.id)

  // The fonts are fetched only now, to show each name in its own face.
  useEffect(() => {
    if (open) shown.forEach((f) => void loadTextFont(f.id, f.label))
  }, [open])

  const pickFont = async (id: CanvasTextFont) => {
    setOpen(false)
    const no = ++pickNo.current
    const ok = await loadTextFont(id, latest.current.data.text)
    if (!ok) return failed(id)
    if (alive.current && no === pickNo.current) latest.current.onFont(id)
  }

  return (
    <Popover
      label="Font"
      open={open}
      onOpenChange={setOpen}
      className="ed-popover tk-font-pop"
      triggerClassName="canva-float-btn"
      triggerProps={{ title: 'Font' }}
      trigger={
        <>
          <BarIcon icon={Type} />
          {current?.label ?? props.handLabel}
        </>
      }
    >
      <div className="tk-font-list">
        <button
          type="button"
          className="tool-pop-item"
          aria-pressed={!current}
          style={{ fontFamily: 'Caveat, cursive', fontWeight: 700 }}
          onClick={() => {
            pickNo.current++
            setOpen(false)
            if (current) props.onHand()
          }}
        >
          {props.handLabel} handwriting
        </button>
        {shown.map((f) => (
          <button
            key={f.id}
            type="button"
            className="tool-pop-item"
            aria-pressed={current?.id === f.id}
            style={{ fontFamily: f.family, fontWeight: f.weight }}
            onClick={() => void pickFont(f.id)}
          >
            {f.label}
          </button>
        ))}
      </div>
    </Popover>
  )
}

interface FontItem {
  id: string
  naturalWidth: number
  naturalHeight: number
  widthPct: number
  textData?: CanvasTextData
}

/** True when a font box must wait for its font before it can be drawn. It stays `pending` until then. */
export const awaitsFont = (data: CanvasTextData) => !textFontReady(data.font, data.text)

/** Sizes a box that changed between handwriting and a font once its new picture is in, however long that took. */
export function useKeptLetters<T extends FontItem>(images: T[], setImages: Dispatch<SetStateAction<T[]>>, letter: (data: CanvasTextData) => number) {
  useLayoutEffect(() => {
    const drawn = ({ textData: d, naturalWidth }: T) =>
      d?.keptLetters?.fromWidth !== undefined && !d.pending && (d.renderMode === 'font' || naturalWidth !== d.keptLetters.fromWidth)
    if (!images.some(drawn)) return
    setImages((prev) =>
      prev.map((im) => {
        const d = im.textData
        if (!d?.keptLetters || !drawn(im)) return im
        const { widthPct, keptLetters } = fitLetters(d.keptLetters, im.naturalWidth, letter(d))
        return { ...im, widthPct, textData: { ...d, keptLetters } }
      })
    )
  }, [images])
}

/** Draws the font boxes that are waiting, also after undo, redo, a reload or a page switch. */
export function useFontRedraw<T extends FontItem>(images: T[], setImages: Dispatch<SetStateAction<T[]>>) {
  const busy = useRef(new Set<string>())
  useEffect(() => {
    for (const { id, textData: data } of images) {
      if (data?.renderMode !== 'font' || !data.pending || !data.text.trim()) continue
      const key = JSON.stringify([id, data.font, data.text, data.color])
      if (busy.current.has(key)) continue
      busy.current.add(key)
      void loadTextFont(data.font, data.text).then((ok) => {
        busy.current.delete(key)
        if (!ok) failed(data.font)
        setImages((prev) => {
          let changed = false
          const next = prev.map((im) => {
            const now = im.textData
            // Changed again meanwhile: the newer words or font get their own turn.
            if (im.id !== id || now?.renderMode !== 'font' || !now.pending || now.font !== data.font || now.text !== data.text) return im
            changed = true
            // Without the font the words are still shown, in a standard face.
            const pic = renderTextLayerDataUrl(now)
            return {
              ...im,
              src: pic.src,
              naturalWidth: pic.width,
              naturalHeight: pic.height,
              widthPct: Math.max(8, Math.min(90, im.widthPct * (pic.width / Math.max(1, im.naturalWidth)))),
              textData: { ...now, pending: false },
            }
          })
          return changed ? next : prev
        })
      })
    }
  }, [images, setImages])
}
