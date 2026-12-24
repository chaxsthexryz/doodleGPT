import type { ChangeEvent, CSSProperties } from 'react'
import { AlignCenter, AlignLeft, AlignRight, Bold, Italic, Underline } from 'lucide-react'
import type { CanvasTextData } from '../../utils/canvasOverlays'
import { textFont } from '../../utils/textFonts'
import { BarIcon } from './Dock'

/** A font box's size number stays the same from font to font: it is its letter scale, not its width. */
const UNITS = 300
export const MIN_FONT_SIZE = 8
export const fontSizeOf = (widthPct: number, naturalWidth: number) => Math.round((widthPct * UNITS) / Math.max(1, naturalWidth))
/** The size at which the box is as wide as the page. */
export const maxFontSize = (naturalWidth: number) => Math.max(MIN_FONT_SIZE, Math.floor((100 * UNITS) / Math.max(1, naturalWidth)))
export const widthForFontSize = (size: number, naturalWidth: number) => Math.min(100, (size * naturalWidth) / UNITS)

interface ToolProps {
  data: CanvasTextData
  onPatch: (patch: Partial<CanvasTextData>) => void
}

const ALIGNS = [
  { id: 'left', label: 'Align left', Icon: AlignLeft },
  { id: 'center', label: 'Align center', Icon: AlignCenter },
  { id: 'right', label: 'Align right', Icon: AlignRight },
] as const

function toggles({ data, onPatch }: ToolProps) {
  const font = textFont(data.font)
  const make = (key: 'bold' | 'italic' | 'underline', name: string, Icon: typeof Bold, has: boolean) => {
    const on = has && Boolean(data[key])
    return {
      key,
      name,
      Icon,
      props: {
        type: 'button' as const,
        'aria-label': name,
        'aria-pressed': on,
        disabled: !has,
        title: has ? name : `${font.label} has no ${name.toLowerCase()}`,
        onClick: () => onPatch({ [key]: !on }),
      },
    }
  }
  return [
    make('bold', 'Bold', Bold, Boolean(font.bold)),
    make('italic', 'Italic', Italic, Boolean(font.italic)),
    make('underline', 'Underline', Underline, true),
  ]
}

/** One line looks the same wherever it is aligned, so aligning waits for a second one. */
const oneLine = (data: CanvasTextData) => !data.text.trim().includes('\n')
const ALIGN_HINT = 'Type a second line to use this'

/** Desktop top bar: bold and italic in the Neat box's place, underline in the dice's. */
export function FontStyleSlots(props: ToolProps) {
  const [bold, italic, underline] = toggles(props)
  return (
    <>
      <div className="ed-font-group ed-pill-neat">
        {[bold, italic].map(({ key, Icon, props: p }) => (
          <button key={key} className="ed-pill ed-font-btn" {...p}>
            <Icon size={15} aria-hidden="true" />
          </button>
        ))}
      </div>
      <button className="ed-pill ed-pill-dice ed-font-btn" {...underline.props}>
        <underline.Icon size={15} aria-hidden="true" />
      </button>
    </>
  )
}

/** Desktop top bar: alignment in the Pen box's place. */
export function FontAlignSlot({ data, onPatch }: ToolProps) {
  return (
    <div className="ed-font-group ed-pill-pen" role="group" aria-label="Alignment">
      {ALIGNS.map(({ id, label, Icon }) => (
        <button
          key={id}
          type="button"
          className="ed-pill ed-font-btn"
          aria-label={label}
          aria-pressed={(data.align ?? 'center') === id}
          disabled={oneLine(data)}
          title={oneLine(data) ? ALIGN_HINT : label}
          onClick={() => onPatch({ align: id })}
        >
          <Icon size={15} aria-hidden="true" />
        </button>
      ))}
    </div>
  )
}

/** Phones: the same tools among the text box's own, with one button that steps through the alignments. */
export function FontPhoneTools(props: ToolProps) {
  const at = ALIGNS.findIndex((a) => a.id === (props.data.align ?? 'center'))
  const next = ALIGNS[(at + 1) % ALIGNS.length]
  return (
    <>
      {toggles(props).map(({ key, name, Icon, props: p }) => (
        <button key={key} className="canva-float-btn" {...p}>
          <BarIcon icon={Icon} />
          {name}
        </button>
      ))}
      <button type="button" className="canva-float-btn" disabled={oneLine(props.data)} title={ALIGN_HINT} onClick={() => props.onPatch({ align: next.id })}>
        <BarIcon icon={ALIGNS[at].Icon} />
        Align
      </button>
    </>
  )
}

interface SizeProps {
  widthPct: number
  naturalWidth: number
  onWidth: (widthPct: number) => void
}

function sizeInput({ widthPct, naturalWidth, onWidth }: SizeProps) {
  const max = maxFontSize(naturalWidth)
  const value = Math.max(MIN_FONT_SIZE, Math.min(max, fontSizeOf(widthPct, naturalWidth)))
  return {
    type: 'range',
    'aria-label': 'Font size',
    min: MIN_FONT_SIZE,
    max,
    step: 1,
    value,
    style: { '--fill': `${((value - MIN_FONT_SIZE) / Math.max(1, max - MIN_FONT_SIZE)) * 100}%` } as CSSProperties,
    onChange: (e: ChangeEvent<HTMLInputElement>) => onWidth(widthForFontSize(Number(e.target.value), naturalWidth)),
  }
}

/** The slider inside the top bar's Size list. */
export function FontSizeSlider(props: SizeProps) {
  return (
    <label className="ri-slider">
      <span className="ri-slider-labels">
        <span>Font size</span>
        <span className="ri-slider-value">{fontSizeOf(props.widthPct, props.naturalWidth)}</span>
      </span>
      <input {...sizeInput(props)} />
    </label>
  )
}

/** The same slider among a phone's text box tools. */
export function FontSizeBar(props: SizeProps) {
  return (
    <label className="canva-float-btn" title="Font size">
      <span className="canva-float-label">Size</span>
      <input {...sizeInput(props)} className="float-range" />
      <span className="canva-float-value">{fontSizeOf(props.widthPct, props.naturalWidth)}</span>
    </label>
  )
}
