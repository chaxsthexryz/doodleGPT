import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from 'react'

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** primary = the one main action; accent = brand orange Download CTA; dark = small inline action; ghost = quiet text action. */
  tone?: 'primary' | 'dark' | 'ghost' | 'accent'
  /** md = 34px tall, sm = 26px. Defaults to sm for tone="dark", md otherwise. */
  size?: 'sm' | 'md'
  icon?: ReactNode
}

/** Doop `Button`. Forwards every native button prop and the ref. */
export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { tone = 'primary', size, icon, className, children, type = 'button', ...rest },
  ref
) {
  return (
    <button
      ref={ref}
      type={type}
      className={className ? `ui-btn ${className}` : 'ui-btn'}
      data-tone={tone}
      data-size={size ?? (tone === 'dark' ? 'sm' : 'md')}
      {...rest}
    >
      {icon && (
        <span className="ui-btn-icon" aria-hidden="true">
          {icon}
        </span>
      )}
      {children}
    </button>
  )
})
