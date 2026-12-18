import type { HTMLAttributes, ReactNode } from 'react'

/** Floating white card (Doop `.float`): 1px border, 12px radius, soft shadow. Position it from the area CSS. */
export function Panel({ className, ...rest }: HTMLAttributes<HTMLDivElement>) {
  return <div className={className ? `ui-panel ${className}` : 'ui-panel'} {...rest} />
}

export interface PanelSectionProps extends Omit<HTMLAttributes<HTMLElement>, 'title'> {
  /** Section heading (13px semibold). */
  title?: ReactNode
  /** Muted meta on the right of the heading, e.g. "4 drawings". */
  aside?: ReactNode
}

/** Panel section; consecutive sections get a hairline separator. */
function PanelSection({ title, aside, className, children, ...rest }: PanelSectionProps) {
  return (
    <section className={className ? `ui-panel-section ${className}` : 'ui-panel-section'} {...rest}>
      {(title || aside) && (
        <div className="ui-panel-head">
          {title && <h2 className="ui-panel-title">{title}</h2>}
          {aside && <span className="ui-panel-aside">{aside}</span>}
        </div>
      )}
      {children}
    </section>
  )
}

Panel.Section = PanelSection
