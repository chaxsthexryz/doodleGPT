import { siteFooterInnerHtml } from './siteChrome'

const inner = { __html: siteFooterInnerHtml() }

/**
 * Doop `SiteFooter`. Same markup as the static pages (static strings, no user data).
 * "Cookie settings" carries `data-cookie-settings`; CookieBanner handles that click.
 */
export function SiteFooter() {
  return <footer className="site-footer" dangerouslySetInnerHTML={inner} />
}
