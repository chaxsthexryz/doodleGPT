import type { ButtonHTMLAttributes, ReactNode } from 'react'

export interface ToolButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  /** Accessible name and tooltip, e.g. "Pen (P)". */
  label: string
  icon: ReactNode
  /** Current tool: white raised button, ink icon. */
  active?: boolean
}

/** Doop `ToolButton`: 40px square icon button for the tool dock. */
export function ToolButton({ label, icon, active = false, className, type = 'button', ...rest }: ToolButtonProps) {
  return (
    <button
      type={type}
      aria-label={label}
      title={label}
      aria-pressed={active}
      className={className ? `ui-tool ${className}` : 'ui-tool'}
      data-state={active ? 'active' : 'default'}
      {...rest}
    >
      {icon}
    </button>
  )
}
