import { siteHeaderHtml } from './siteChrome'

const inner = { __html: siteHeaderHtml('editor') }

/** Doop `SiteHeader` with Editor current. Same markup as the static pages (static strings, no user data). */
export function SiteHeader() {
  return <div className="site-header-slot" dangerouslySetInnerHTML={inner} />
}
