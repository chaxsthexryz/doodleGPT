/*
 * Site header, footer and open-credits markup as plain HTML strings: one source for
 * the static pages (injected at build time by the `site-chrome` plugin in vite.config.ts,
 * so crawlers and no-JS visitors get real markup) and for the editor's SiteFooter.
 * No DOM or React imports here: vite.config.ts loads this file in Node.
 */

import { letterRowHtml, madeRowHtml, madeStripHtml } from './madePictures'

export type SitePage =
  | 'home'
  | 'editor'
  | 'cursive'
  | 'signature'
  | 'wet_ink'
  | 'doodle'
  | 'how'
  | 'guides'
  | 'about'
  | 'privacy'
  | 'terms'

/** Caveat Bold handwritten "tackii" wordmark served from /logo.svg to keep static HTML slim and cacheable. */
const wordmark = (cls: string) =>
  `<img class="${cls}" src="/logo.svg" alt="tackii" width="95" height="36" decoding="async" />`

const TOOL_GROUPS: Array<{
  heading: string
  items: Array<{ href: string; label: string; desc: string; page: SitePage }>
}> = [
  {
    heading: 'Handwriting & Script',
    items: [
      {
        href: '/text-to-handwriting/',
        label: 'Text to Handwriting',
        desc: 'Full letters, notes & custom PDFs',
        page: 'editor',
      },
      {
        href: '/cursive-generator/',
        label: 'Cursive Generator',
        desc: 'Connected cursive phrases & quotes',
        page: 'cursive',
      },
    ],
  },
  {
    heading: 'Signatures, Ink & Drawing',
    items: [
      {
        href: '/signature-generator/',
        label: 'Signature Generator',
        desc: 'Transparent signature PNG for docs',
        page: 'signature',
      },
      {
        href: '/wet-ink/',
        label: 'Calligraphy & Wet Ink',
        desc: 'Fountain pen & wet ink canvas',
        page: 'wet_ink',
      },
      {
        href: '/doodle-generator/',
        label: 'Doodle Generator',
        desc: 'Hand-drawn sketches & Cricut SVGs',
        page: 'doodle',
      },
    ],
  },
]

const NAV: { href: string; label: string; page?: SitePage }[] = [
  { href: '/how-it-works/', label: 'How it works', page: 'how' },
  { href: '/guides/', label: 'Guides', page: 'guides' },
]

export function siteHeaderHtml(active: SitePage): string {
  const isToolActive =
    active === 'home' ||
    active === 'editor' ||
    active === 'cursive' ||
    active === 'signature' ||
    active === 'wet_ink' ||
    active === 'doodle'
  const groups = TOOL_GROUPS.map(
    (g) =>
      `<div class="site-nav-drop-group"><span class="site-nav-drop-heading">${g.heading}</span>${g.items
        .map(
          (item) =>
            `<a class="site-nav-drop-item" href="${item.href}"${item.page === active ? ' aria-current="page"' : ''}><span class="site-nav-drop-title">${item.label}</span><span class="site-nav-drop-sub">${item.desc}</span></a>`
        )
        .join('')}</div>`
  ).join('')
  const isToolWorkspace =
    active === 'editor' ||
    active === 'cursive' ||
    active === 'signature' ||
    active === 'wet_ink' ||
    active === 'doodle'
  const toolsDropdown = `<details class="site-nav-drop">
<summary class="site-nav-link site-nav-drop-btn"${isToolActive ? ' data-active="true"' : ''}>Tools <svg class="site-nav-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
<div class="site-nav-drop-menu" role="region" aria-label="tackii tools">${groups}${
    isToolWorkspace
      ? `<div class="site-nav-drop-group site-nav-drop-phone">${NAV.map((n) => `<a class="site-nav-drop-item" href="${n.href}"><span class="site-nav-drop-title">${n.label}</span></a>`).join('')}<a class="site-nav-drop-item" data-feedback href="mailto:contact@tackii.com?subject=tackii%20feedback"><span class="site-nav-drop-title">Feedback</span></a></div>`
      : ''
  }<a class="site-nav-drop-all" href="/"${active === 'home' ? ' aria-current="page"' : ''}>View all tools →</a></div>
</details>`
  const ctaHtml = isToolWorkspace
    ? `<a class="ui-btn site-header-cta site-header-feedback" data-tone="ghost" data-size="md" href="mailto:contact@tackii.com?subject=tackii%20feedback"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>Feedback</a>`
    : `<a class="ui-btn site-header-cta" data-tone="primary" data-size="md" href="/text-to-handwriting/">Start writing</a>`
  const links = NAV.map(
    (n) =>
      `<a class="site-nav-link" href="${n.href}"${n.page === active ? ' aria-current="page"' : ''}>${n.label}</a>`
  ).join('')
  return `<a class="pg-skip" href="#main">Skip to content</a>
<header class="site-header"><div class="site-header-in">
<a class="site-brand" href="/">${wordmark('site-wordmark')}</a>
<nav class="site-nav" aria-label="Site">${toolsDropdown}${links}</nav>
${ctaHtml}
</div></header>`
}

/** Inner markup of the footer; wrap it in <footer class="site-footer">. */
export function siteFooterInnerHtml(): string {
  return `<div class="site-footer-in">
<div class="site-footer-brandcol">
<a class="site-footer-brand" href="/">${wordmark('site-wordmark site-wordmark-sm')}</a>
</div>
<nav class="site-footer-nav" aria-label="Footer">
<a href="/">Tools</a><a href="/text-to-handwriting/">Text to Handwriting</a><a href="/cursive-generator/">Cursive</a><a href="/signature-generator/">Signature</a><a href="/wet-ink/">Calligraphy</a><a href="/doodle-generator/">Doodles</a><a href="/how-it-works/">How it works</a><a href="/guides/">Guides</a><a href="/about">About &amp; contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a><a href="/privacy" data-cookie-settings>Cookie settings</a>
</nav>
</div>
<div class="site-footer-in site-footer-bottom"><span>© 2026 tackii</span></div>`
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
    name: 'Wet Ink',
    href: 'https://github.com/public/pen',
    use: 'Real-time WebGL2 pen, wet ink, and paper physics simulation',
    license: 'MIT',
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

const GOOGLE_TAG_HEAD = `<script>
      window.dataLayer = window.dataLayer || [];
      function gtag(){dataLayer.push(arguments);}
      window.gtag = gtag;
      gtag('consent', 'default', {
        ad_storage: 'granted',
        ad_user_data: 'granted',
        ad_personalization: 'granted',
        analytics_storage: 'granted'
      });
      gtag('consent', 'default', {
        ad_storage: 'denied',
        ad_user_data: 'denied',
        ad_personalization: 'denied',
        analytics_storage: 'denied',
        region: ['AT','BE','BG','HR','CY','CZ','DK','EE','FI','FR','DE','GR','HU','IS','IE','IT','LV','LI','LT','LU','MT','NL','NO','PL','PT','RO','SK','SI','ES','SE','GB','CH'],
        wait_for_update: 500
      });
      try {
        // A choice made on an earlier visit counts before Google's script runs.
        const c = JSON.parse(localStorage.getItem('drawgpt.consent.v1'));
        if (c && typeof c.ads === 'boolean') {
          const s = (v) => (v ? 'granted' : 'denied');
          const n = typeof c.analytics === 'boolean' ? c.analytics : c.ads;
          gtag('consent', 'update', { ad_storage: s(c.ads), ad_user_data: s(c.ads), ad_personalization: s(c.ads), analytics_storage: s(n) });
        }
      } catch (e) {}
      // Old ?text= links: move the text after the #, so Google Analytics never gets it.
      if (/[?&]text=/.test(location.search)) history.replaceState(null, '', location.pathname + '#' + location.search.slice(1));
      gtag('js', new Date());
      // Google's scripts are bigger than the page, so they start once it is on screen (or 3 s after load).
      function afterPaint(src, cors) {
        let done = false;
        const run = () => {
          if (done) return;
          done = true;
          const s = document.createElement('script');
          s.async = true;
          if (cors) s.crossOrigin = cors;
          s.src = src;
          document.head.append(s);
        };
        try {
          new PerformanceObserver((list) => {
            if (list.getEntriesByName('first-contentful-paint').length) run();
          }).observe({ type: 'paint', buffered: true });
        } catch (e) {}
        addEventListener('load', () => setTimeout(run, 3000));
      }
      afterPaint('https://www.googletagmanager.com/gtm.js?id=GTM-PF469NNG');
    </script>
    <link rel="alternate" type="text/plain" title="LLMs Context" href="/llms.txt" />`

const ADSENSE_TAG = /<script\s+async\s+src="(https:\/\/pagead2\.googlesyndication\.com\/[^"]+)"\s+crossorigin="anonymous"\s*><\/script>/

/** Replaces <head> (with Google Tag + Consent Mode), <!--site-header:PAGE-->, <!--site-footer-->, <!--site-credits-->, and wraps mailto links for Cloudflare email obfuscation. */
export function injectSiteChrome(html: string): string {
  const withTag = html.includes('GTM-PF469NNG') ? html : html.replace('<head>', `<head>\n    ${GOOGLE_TAG_HEAD}`)
  return withTag
    .replace(ADSENSE_TAG, (_m, src: string) => `<script>afterPaint('${src}', 'anonymous')</script>`)
    .replace(/<!--site-header:(\w+)-->/, (_m, page: string) => siteHeaderHtml(page as SitePage))
    .replace('<!--site-footer-->', siteFooterHtml())
    .replace('<!--site-credits-->', creditsHtml())
    .replace('<!--made-strip-->', madeStripHtml())
    .replace('<!--made-row-->', madeRowHtml())
    .replace('<!--letter-row-->', letterRowHtml())
    .replace(/<a\b[^>]*href="mailto:[^"]+"[^>]*>[\s\S]*?<\/a>/g, (m, offset, src: string) => {
      const prev = src.slice(Math.max(0, offset - 20), offset)
      return prev.includes('<!--email_off-->') ? m : `<!--email_off-->${m}<!--/email_off-->`
    })
}
