/*
 * Site header, footer and open-credits markup as plain HTML strings: one source for
 * the static pages (injected at build time by the `site-chrome` plugin in vite.config.ts,
 * so crawlers and no-JS visitors get real markup) and for the editor's SiteFooter.
 * No DOM or React imports here: vite.config.ts loads this file in Node.
 */

export type SitePage = 'editor' | 'about' | 'privacy' | 'terms'

const PEN_PATHS = '<path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z"/>'
const LOCK_PATHS = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'

const icon = (size: number, paths: string, stroke = '#fff') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="stroke:${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

const NAV: { href: string; label: string; page?: SitePage }[] = [
  { href: '/', label: 'Editor', page: 'editor' },
  { href: '/#guide', label: 'Guide' },
  { href: '/about.html', label: 'About', page: 'about' },
  { href: '/privacy.html', label: 'Privacy', page: 'privacy' },
  { href: '/terms.html', label: 'Terms', page: 'terms' },
]

export function siteHeaderHtml(active: SitePage): string {
  const links = NAV.map(
    (n) =>
      `<a class="site-nav-link" href="${n.href}"${n.page === active ? ' aria-current="page"' : ''}>${n.label}</a>`
  ).join('')
  return `<a class="pg-skip" href="#main">Skip to content</a>
<header class="site-header"><div class="site-header-in">
<a class="site-brand" href="/"><span class="site-logo">${icon(16, PEN_PATHS)}</span>DrawGPT</a>
<nav class="site-nav" aria-label="Site">${links}</nav>
<a class="ui-btn site-header-cta" data-tone="primary" data-size="md" href="/">Open editor</a>
</div></header>`
}

/** Inner markup of the footer; wrap it in <footer class="site-footer">. */
export function siteFooterInnerHtml(): string {
  return `<div class="site-footer-in">
<div class="site-footer-brandcol">
<a class="site-footer-brand" href="/"><span class="site-logo site-logo-sm">${icon(14, PEN_PATHS)}</span>DrawGPT</a>
<p class="site-footer-tag">${icon(13, LOCK_PATHS, 'var(--color-success)')}Your words and drawings never leave your browser.</p>
</div>
<nav class="site-footer-nav" aria-label="Footer">
<a href="/">Editor</a><a href="/#guide">Guide &amp; FAQ</a><a href="/about.html">About &amp; contact</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/privacy.html#opting-out" data-cookie-settings>Cookie settings</a>
</nav>
</div>
<div class="site-footer-in site-footer-bottom"><span>© 2026 DrawGPT</span><span>Free, ad-supported, runs on open models.</span></div>`
}

export function siteFooterHtml(): string {
  return `<footer class="site-footer">${siteFooterInnerHtml()}</footer>`
}

export const CREDITS = [
  {
    name: 'PenGPT',
    href: 'https://github.com/greydanus/pengpt',
    use: 'Handwriting model the pen strokes are drawn with',
    license: 'Apache 2.0',
  },
  {
    name: 'Google Quick, Draw!',
    href: 'https://github.com/googlecreativelab/quickdraw-dataset',
    use: 'Doodle dataset the sketch model is fine-tuned on',
    license: 'CC BY 4.0',
  },
  {
    name: 'FLUX.1-schnell',
    href: 'https://huggingface.co/black-forest-labs/FLUX.1-schnell',
    use: 'Image model used to prepare doodle references',
    license: 'Apache 2.0',
  },
  {
    name: 'Tabler Icons',
    href: 'https://github.com/tabler/tabler-icons',
    use: 'Curated line doodles and icons',
    license: 'MIT',
  },
  { name: 'Lucide', href: 'https://lucide.dev', use: 'Interface icons', license: 'ISC' },
]

export function creditsHtml(): string {
  return `<ul class="credit-list">${CREDITS.map(
    (c) =>
      `<li class="credit-row"><a href="${c.href}" rel="noopener">${c.name}</a><span>${c.use}</span><span class="credit-license">${c.license}</span></li>`
  ).join('')}</ul>`
}

/** Replaces <!--site-header:PAGE-->, <!--site-footer--> and <!--site-credits--> markers. */
export function injectSiteChrome(html: string): string {
  return html
    .replace(/<!--site-header:(\w+)-->/, (_m, page: string) => siteHeaderHtml(page as SitePage))
    .replace('<!--site-footer-->', siteFooterHtml())
    .replace('<!--site-credits-->', creditsHtml())
}
