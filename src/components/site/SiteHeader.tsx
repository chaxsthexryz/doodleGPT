import { useMemo } from 'react'
import { siteHeaderHtml, type SitePage } from './siteChrome'

/** Doop `SiteHeader` with active page highlight. Same markup as the static pages (static strings, no user data). */
export function SiteHeader({ active = 'editor' }: { active?: SitePage } = {}) {
  const inner = useMemo(() => ({ __html: siteHeaderHtml(active) }), [active])
  return <div className="site-header-slot" dangerouslySetInnerHTML={inner} />
}
