/*
 * Site header, footer and open-credits markup as plain HTML strings: one source for
 * the static pages (injected at build time by the `site-chrome` plugin in vite.config.ts,
 * so crawlers and no-JS visitors get real markup) and for the editor's SiteFooter.
 * No DOM or React imports here: vite.config.ts loads this file in Node.
 */

export type SitePage = 'editor' | 'about' | 'privacy' | 'terms'

const LOCK_PATHS = '<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>'

const icon = (size: number, paths: string, stroke = '#fff') =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" style="stroke:${stroke}" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths}</svg>`

/** Pure-vector geometric Telegraf-style "tackii" wordmark with signature black + orange i dots. */
const wordmark = (cls: string) =>
  `<svg class="${cls}" viewBox="0 0 154 52" fill="none" role="img" aria-label="tackii">
  <g fill="#111111">
    <path d="M10.4 9.5h5.2v8.5h5.2v4.3h-5.2v13.2c0 2.5 1.1 3.7 3.4 3.7.7 0 1.4-.1 2-.3v4.4c-1 .3-2.2.5-3.4.5-4.7 0-7.2-2.6-7.2-7.6V22.3H5.2V18h5.2V9.5Z"/>
    <path d="M36.2 17.5c6.9 0 10.6 3.5 10.6 9.8v16h-5v-3.5c-1.5 2.5-4.3 4-7.9 4-5.1 0-8.6-3.1-8.6-7.7 0-4.9 3.8-7.5 10.4-8l6.1-.4v-.6c0-3.3-2.1-5.2-5.7-5.2-2.9 0-5 1.3-5.9 3.6l-4.7-1.6c1.4-4 5.2-6.4 10.7-6.4Zm5.6 13.7-5.4.4c-3.9.3-5.8 1.6-5.8 4.2 0 2.4 1.9 3.9 4.7 3.9 3.9 0 6.5-2.6 6.5-6.4v-2.1Z"/>
    <path d="M65.8 17.5c5.7 0 9.8 3.2 10.9 8.2l-5 1.2c-.7-3-2.8-4.9-5.9-4.9-4.4 0-7.4 3.4-7.4 8.7s3 8.7 7.4 8.7c3.2 0 5.3-1.8 6.1-4.8l4.9 1.2c-1.2 5-5.3 8.1-11 8.1-7.6 0-12.8-5.4-12.8-13.2s5.2-13.2 12.8-13.2Z"/>
    <path d="M82.4 6.5h5.2v21.8L98 18h6.4L93.5 28.7l11.6 14.6h-6.4l-9.1-11.5-2 2v9.5h-5.2V6.5Z"/>
    <rect x="110.8" y="18" width="5.2" height="25.3"/>
    <rect x="110.4" y="6.8" width="6" height="6" rx="0.4"/>
    <rect x="123.8" y="18" width="5.2" height="25.3"/>
  </g>
  <rect x="123.4" y="6.8" width="6" height="6" rx="0.4" fill="#F25C05"/>
</svg>`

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
<a class="site-brand" href="/">${wordmark('site-wordmark')}</a>
<nav class="site-nav" aria-label="Site">${links}</nav>
<a class="ui-btn site-header-cta" data-tone="primary" data-size="md" href="/">Open editor</a>
</div></header>`
}

/** Inner markup of the footer; wrap it in <footer class="site-footer">. */
export function siteFooterInnerHtml(): string {
  return `<div class="site-footer-in">
<div class="site-footer-brandcol">
<a class="site-footer-brand" href="/">${wordmark('site-wordmark site-wordmark-sm')}</a>
<p class="site-footer-tag">${icon(13, LOCK_PATHS, 'var(--color-success)')}Your words and drawings never leave your browser.</p>
</div>
<nav class="site-footer-nav" aria-label="Footer">
<a href="/">Editor</a><a href="/#guide">Guide &amp; FAQ</a><a href="/about.html">About &amp; contact</a><a href="/privacy.html">Privacy</a><a href="/terms.html">Terms</a><a href="/privacy.html#opting-out" data-cookie-settings>Cookie settings</a>
</nav>
</div>
<div class="site-footer-in site-footer-bottom"><span>© 2026 tackii</span><span>Free, ad-supported, runs on open models.</span></div>`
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
