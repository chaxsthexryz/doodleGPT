import type { ButtonHTMLAttributes } from 'react'

export interface SwatchProps extends Omit<ButtonHTMLAttributes<HTMLButtonElement>, 'color'> {
  /** Accessible name, e.g. "Navy". */
  label: string
  /** Any CSS color. Ignored when `custom`. */
  color?: string
  /** INK_PRESETS id; "gold" renders the metallic gradient. */
  ink?: string
  /** Rainbow conic swatch for the custom-color picker. */
  custom?: boolean
  selected?: boolean
}

/** Doop `Swatch`: 22px ink dot; selected = white gap + blue ring. */
export function Swatch({ label, color, ink, custom = false, selected = false, className, style, type = 'button', ...rest }: SwatchProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={selected}
      className={className ? `ui-swatch ${className}` : 'ui-swatch'}
      data-ink={custom ? 'custom' : ink}
      data-state={selected ? 'selected' : 'default'}
      style={custom || ink === 'gold' ? style : { background: color, ...style }}
      {...rest}
    />
  )
}
