// Motion inspired by Motion Brew pill-tabs (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/pill-tabs
import { useLayoutEffect, useRef, type ButtonHTMLAttributes, type KeyboardEvent, type ReactNode } from 'react'

export interface ChipProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  active?: boolean
}

/** Doop `Chip`: one segment of a ChipTrack. Active = white raised segment. */
export function Chip({ active = false, className, type = 'button', ...rest }: ChipProps) {
  return (
    <button
      type={type}
      role="radio"
      aria-checked={active}
      tabIndex={active ? 0 : -1}
      className={className ? `ui-chip ${className}` : 'ui-chip'}
      data-state={active ? 'active' : 'default'}
      {...rest}
    />
  )
}

export interface ChipTrackProps<T extends string> {
  /** Accessible name of the group, e.g. "Pen type". */
  label: string
  value: T
  options: ReadonlyArray<{ value: T; label: ReactNode }>
  onChange: (value: T) => void
  variant?: 'pill' | 'dark' | 'segment'
  className?: string
}

/**
 * Pill track of Chips; a radiogroup with arrow-key navigation (roving tabindex).
 * One raised pill slides under the active chip; its leading edge moves first so it stretches in transit.
 */
export function ChipTrack<T extends string>({
  label,
  value,
  options,
  onChange,
  variant = 'pill',
  className,
}: ChipTrackProps<T>) {
  const ref = useRef<HTMLDivElement>(null)
  const pillRef = useRef<HTMLSpanElement>(null)
  const lastLeft = useRef<number | null>(null)

  const place = (instant: boolean) => {
    const track = ref.current
    const pill = pillRef.current
    if (!track || !pill) return
    const chip = track.querySelector<HTMLElement>('[aria-checked="true"]')
    if (!chip || chip.offsetWidth === 0) {
      pill.style.opacity = '0'
      return
    }
    const left = chip.offsetLeft
    // Leading edge darts ahead, trailing edge lags (CSS delays keyed off data-dir).
    if (lastLeft.current !== null && left !== lastLeft.current) {
      track.dataset.dir = left > lastLeft.current ? 'right' : 'left'
    }
    const jump = instant || lastLeft.current === null
    if (jump) pill.style.transition = 'none'
    pill.style.opacity = '1'
    pill.style.top = `${chip.offsetTop}px`
    pill.style.height = `${chip.offsetHeight}px`
    pill.style.left = `${left}px`
    pill.style.right = `${track.clientWidth - left - chip.offsetWidth}px`
    pill.style.borderRadius = getComputedStyle(chip).borderRadius
    if (jump) {
      void pill.offsetWidth // commit the jump before transitions come back
      pill.style.transition = ''
    }
    lastLeft.current = left
  }

  useLayoutEffect(() => place(false), [value, options.length])

  // Resizes (sheet opening, fonts, breakpoints) jump without motion. place() reads only refs.
  useLayoutEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(() => place(true))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [])

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[e.key]
    if (!step) return
    e.preventDefault()
    const i = options.findIndex((o) => o.value === value)
    const next = (i + step + options.length) % options.length
    onChange(options[next].value)
    ref.current?.querySelectorAll<HTMLButtonElement>('[role="radio"]')[next]?.focus()
  }
  return (
    <div
      ref={ref}
      role="radiogroup"
      aria-label={label}
      data-variant={variant}
      className={className ? `ui-chip-track ${className}` : 'ui-chip-track'}
      onKeyDown={onKeyDown}
    >
      <span ref={pillRef} className="ui-chip-pill" aria-hidden="true" />
      {options.map((o) => (
        <Chip key={o.value} active={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </Chip>
      ))}
    </div>
  )
}
