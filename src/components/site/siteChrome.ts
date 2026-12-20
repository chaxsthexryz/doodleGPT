/*
 * Site header, footer and open-credits markup as plain HTML strings: one source for
 * the static pages (injected at build time by the `site-chrome` plugin in vite.config.ts,
 * so crawlers and no-JS visitors get real markup) and for the editor's SiteFooter.
 * No DOM or React imports here: vite.config.ts loads this file in Node.
 */

export type SitePage =
  | 'home'
  | 'editor'
  | 'cursive'
  | 'signature'
  | 'wet_ink'
  | 'doodle'
  | 'photo_line'
  | 'how'
  | 'guides'
  | 'about'
  | 'privacy'
  | 'terms'

/** Pure-vector 1:1 Telegraf "tackii" wordmark with black + orange i dots. */
const wordmark = (cls: string) =>
  `<svg class="${cls}" viewBox="0 0 290 98" fill="none" role="img" aria-label="tackii">
  <g fill="#000000">
    <path fill-rule="evenodd" d="M19.05 13.70C18.42 14.82 18.10 15.94 17.84 17.20C16.59 20.45 16.11 23.98 14.68 27.13C13.41 27.91 12.30 27.96 10.85 28.16C9.45 28.73 8.25 28.95 6.77 29.17L4.60 29.97C3.35 30.08 2.50 30.10 1.48 30.89L1.16 31.75C1.24 33.38 1.16 35.07 1.40 36.65C5.09 37.32 9.25 36.91 13.05 36.91L13.68 37.18L13.97 37.81L13.91 50.04L13.91 74.03C13.91 77.60 13.92 81.14 14.22 84.65L15.28 88.46L17.49 91.55L18.98 92.78L20.82 93.76L25.10 94.91L35.29 95.03C38.73 95.03 42.36 95.29 45.72 94.84L46.03 94.22C45.92 91.61 46.16 88.87 45.73 86.35C43.83 86.00 41.82 86.09 39.84 86.09L30.84 86.09L25.39 86.08L24.79 85.73C24.49 82.55 24.66 79.11 24.66 75.84L24.66 58.84L24.66 45.34L24.59 37.86L24.85 37.22L25.70 36.86L30.91 36.91L40.41 36.91C42.47 36.91 44.57 37.01 46.56 36.66L46.84 36.04L46.84 28.95L46.55 28.34C44.57 27.99 42.47 28.09 40.41 28.09L30.91 28.09L25.69 28.13L24.84 27.78L24.62 27.37L24.66 19.66C24.66 17.67 24.74 15.68 24.44 13.75C22.95 13.20 21.28 13.43 19.66 13.34L19.05 13.70Z"/>
    <path fill-rule="evenodd" d="M52.49 48.80L53.32 49.22L57.01 49.22L62.24 49.28L62.85 48.96L64.22 43.78L65.22 41.69C66.58 39.88 68.00 38.47 69.78 37.09L71.65 36.16L74.70 35.09C81.00 34.55 86.22 34.74 92.29 36.17C93.46 37.05 94.63 37.76 95.71 38.77C96.61 40.02 97.26 41.22 97.84 42.64C98.09 44.53 98.26 46.27 98.09 48.18C96.98 52.24 93.06 53.82 89.19 54.16C87.28 54.76 85.58 55.01 83.58 55.09C81.52 55.67 79.64 56.00 77.50 56.09C74.05 56.94 70.35 57.79 66.83 58.09C62.57 59.91 58.64 61.05 55.22 64.47C53.95 65.99 52.98 67.65 52.09 69.42L51.16 72.78L50.91 79.68C51.25 82.29 51.95 84.63 53.04 87.04L55.38 90.32C61.44 96.03 69.24 97.25 77.34 96.91C78.99 96.59 80.50 96.09 82.17 95.89L87.04 93.77C90.19 91.78 92.63 89.40 94.91 86.44C95.84 85.00 96.66 83.52 97.22 81.90L97.60 81.59L97.98 81.79C98.29 82.97 98.22 84.20 98.22 85.44L98.99 94.37L99.26 94.76C102.10 95.18 105.23 94.98 108.16 94.96L108.78 94.65C108.87 93.28 108.69 91.79 108.41 90.41L108.09 84.54L108.09 55.80L107.97 43.35L106.84 38.82C105.91 36.97 105.02 35.26 103.73 33.61L99.86 30.28L95.97 28.22C94.86 27.91 93.94 27.72 92.89 27.20C91.00 26.97 89.21 26.52 87.35 26.09L82.38 26.03C78.19 25.85 74.45 26.74 70.38 27.09C69.17 27.53 68.10 27.91 66.84 28.22L62.70 30.30C60.68 31.67 58.92 33.29 57.23 35.09C56.10 36.63 55.21 38.21 54.31 39.88L53.09 43.62C52.82 45.35 52.55 47.10 52.49 48.80ZM97.85 58.29L98.22 58.89L98.03 66.56C97.44 73.41 94.24 80.31 88.43 84.25C86.67 85.54 84.74 86.61 82.61 87.09L79.97 87.97L70.83 87.97L67.56 86.81L64.31 84.38C63.45 83.10 62.79 81.92 62.16 80.52C61.73 78.13 61.77 75.96 62.09 73.55L63.16 70.99L64.64 69.11C66.41 67.64 68.29 66.36 70.54 65.84C71.69 65.23 72.61 64.99 73.90 64.91C75.63 64.31 77.15 64.03 78.96 63.84L81.15 63.10L84.27 62.78C85.66 62.22 86.91 62.00 88.41 61.91C89.72 61.44 90.81 61.03 92.22 60.84C93.93 59.88 95.74 59.33 97.41 58.28L97.85 58.29Z"/>
    <path fill-rule="evenodd" d="M179.99 69.36C177.05 68.80 173.43 68.90 170.42 69.27L170.03 69.86C169.77 71.81 169.26 73.64 168.72 75.56L166.88 79.30C165.37 81.38 163.72 83.11 161.69 84.68L157.59 86.84C156.31 87.10 155.20 87.31 154.00 87.84C150.36 88.16 146.58 88.22 142.93 87.91C141.55 87.52 140.27 87.13 138.87 86.84L134.95 84.83C133.25 83.54 131.78 82.12 130.41 80.47C128.16 76.91 127.08 73.30 126.16 69.23L125.66 61.19L126.16 53.89C126.91 50.65 127.80 47.66 129.17 44.64L131.20 41.73C132.89 39.94 134.71 38.50 136.81 37.25C137.74 36.94 138.48 36.60 139.33 36.10C140.67 35.91 141.88 35.54 143.17 35.09C146.65 34.79 150.28 34.79 153.76 35.09C157.20 36.24 160.05 37.19 162.95 39.45C165.07 41.57 166.50 43.74 167.84 46.39L168.72 48.78C168.98 50.05 169.04 51.27 169.69 52.38C171.11 52.72 172.56 52.59 174.05 52.59C175.75 52.59 177.55 52.76 179.17 52.41L179.41 52.03C179.12 48.77 178.71 45.41 177.22 42.44C175.29 37.00 171.31 33.46 166.79 30.17L162.40 28.09C161.31 28.00 160.53 27.57 159.54 27.16C157.64 26.90 155.85 26.46 153.98 26.10L143.08 26.09C141.36 26.37 139.75 26.91 138.00 27.09C136.86 27.53 135.88 27.91 134.69 28.16L130.52 30.17L127.40 32.29C125.12 34.19 123.19 36.30 121.30 38.58L118.29 43.83C117.02 47.24 116.08 50.54 115.29 54.09C114.96 57.69 114.91 61.28 114.91 64.93C115.14 67.64 115.63 70.26 116.09 72.94L118.28 79.28L121.16 84.34L123.76 87.51C128.07 91.82 132.58 93.33 137.79 95.91L140.18 96.16C141.42 96.55 142.55 96.89 143.85 96.97L154.24 96.84C155.96 96.42 157.56 96.03 159.33 95.84C160.30 95.36 161.12 95.08 162.18 94.88L166.59 92.84C171.65 89.19 176.09 85.29 178.24 79.20C179.52 76.17 180.08 73.02 180.22 69.76L179.99 69.36Z"/>
    <path fill-rule="evenodd" d="M187.12 1.25L186.84 1.89L186.91 7.61L186.91 17.11L186.91 47.12L186.91 78.38L186.91 88.38L186.84 94.11L187.12 94.74C190.21 95.24 194.05 95.23 197.19 94.75L197.47 94.37L197.41 84.39C197.41 81.69 197.29 78.89 197.53 76.24C199.50 73.46 202.51 71.16 205.01 68.81C207.05 66.88 209.02 64.55 211.42 63.16C213.39 65.43 215.39 67.93 217.17 70.42L223.09 77.97L236.31 94.75C238.79 95.14 241.43 94.97 243.97 94.97L249.22 94.97L249.78 94.59L249.65 94.15L226.78 66.65L218.28 56.42C220.09 54.07 222.51 52.05 224.69 50.00L239.02 36.30L247.08 28.79L247.14 28.33L246.54 27.97L241.81 28.03L234.32 28.05C233.00 28.68 232.03 29.85 230.99 30.88L223.68 37.89L205.25 55.50L201.22 59.47L198.70 62.43L197.85 62.78L197.35 62.35L197.41 56.62L197.41 45.62L197.41 16.62L197.47 1.64L197.19 1.25C194.06 0.76 190.22 0.77 187.12 1.25Z"/>
    <rect x="254.84" y="28.00" width="10.60" height="67.00"/>
    <rect x="253.24" y="5.90" width="13.80" height="11.20"/>
    <rect x="277.20" y="28.00" width="10.60" height="67.00"/>
  </g>
  <rect x="275.60" y="5.90" width="13.80" height="11.20" fill="#F96300"/>
</svg>`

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
        desc: 'Multi-page letters, notes & custom PDFs',
        page: 'editor',
      },
      {
        href: '/cursive-generator/',
        label: 'Cursive Generator',
        desc: 'Flowing script hands & fountain nibs',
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
        desc: 'Transparent handwritten signature PNG',
        page: 'signature',
      },
      {
        href: '/wet-ink/',
        label: 'Calligraphy & Wet Ink',
        desc: 'Live fountain pen & liquid ink physics',
        page: 'wet_ink',
      },
      {
        href: '/doodle-generator/',
        label: 'Doodle Generator',
        desc: 'Single-line SVG sketches for Cricut & Figma',
        page: 'doodle',
      },
      {
        href: '/photo-to-line-drawing/',
        label: 'Photo to Line Drawing',
        desc: 'Pen sketch & single-line SVG from a photo',
        page: 'photo_line',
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
    active === 'doodle' ||
    active === 'photo_line'
  const groups = TOOL_GROUPS.map(
    (g) =>
      `<div class="site-nav-drop-group"><span class="site-nav-drop-heading">${g.heading}</span>${g.items
        .map(
          (item) =>
            `<a class="site-nav-drop-item" href="${item.href}"${item.page === active ? ' aria-current="page"' : ''}><span class="site-nav-drop-title">${item.label}</span><span class="site-nav-drop-sub">${item.desc}</span></a>`
        )
        .join('')}</div>`
  ).join('')
  const toolsDropdown = `<details class="site-nav-drop">
<summary class="site-nav-link site-nav-drop-btn"${isToolActive ? ' data-active="true"' : ''}>Tools <svg class="site-nav-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
<div class="site-nav-drop-menu" role="region" aria-label="tackii tools">${groups}<a class="site-nav-drop-all" href="/"${active === 'home' ? ' aria-current="page"' : ''}>View all tools →</a></div>
</details>`
  const links = NAV.map(
    (n) =>
      `<a class="site-nav-link" href="${n.href}"${n.page === active ? ' aria-current="page"' : ''}>${n.label}</a>`
  ).join('')
  return `<a class="pg-skip" href="#main">Skip to content</a>
<header class="site-header"><div class="site-header-in">
<a class="site-brand" href="/">${wordmark('site-wordmark')}</a>
<nav class="site-nav" aria-label="Site">${toolsDropdown}${links}</nav>
<a class="ui-btn site-header-cta" data-tone="primary" data-size="md" href="/text-to-handwriting/">Open editor</a>
</div></header>`
}

/** Inner markup of the footer; wrap it in <footer class="site-footer">. */
export function siteFooterInnerHtml(): string {
  return `<div class="site-footer-in">
<div class="site-footer-brandcol">
<a class="site-footer-brand" href="/">${wordmark('site-wordmark site-wordmark-sm')}</a>
</div>
<nav class="site-footer-nav" aria-label="Footer">
<a href="/">Tools</a><a href="/text-to-handwriting/">Text to Handwriting</a><a href="/cursive-generator/">Cursive</a><a href="/signature-generator/">Signature</a><a href="/wet-ink/">Calligraphy</a><a href="/doodle-generator/">Doodles</a><a href="/photo-to-line-drawing/">Photo to Line Drawing</a><a href="/how-it-works/">How it works</a><a href="/guides/">Guides</a><a href="/about">About &amp; contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a>
</nav>
</div>
<div class="site-footer-in site-footer-bottom"><span>© 2026 tackii</span><span>Free, runs on open models.</span></div>`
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
  {
    name: 'Informative Drawings',
    href: 'https://github.com/carolineec/informative-drawings',
    use: 'Photo to line drawing model (Caroline Chan et al.)',
    license: 'MIT',
  },
  {
    name: 'ONNX Runtime Web',
    href: 'https://github.com/microsoft/onnxruntime',
    use: 'Runs the line drawing model in your browser',
    license: 'MIT',
  },
  {
    name: 'MODNet',
    href: 'https://github.com/ZHKKKe/MODNet',
    use: 'Finds the person in a photo for background removal',
    license: 'Apache-2.0',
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
      gtag('js', new Date());
    </script>
    <script async src="https://www.googletagmanager.com/gtm.js?id=GTM-PF469NNG"></script>
    <link rel="alternate" type="text/plain" title="LLMs Context" href="/llms.txt" />`

/** Replaces <head> (with Google Tag + Consent Mode), <!--site-header:PAGE-->, <!--site-footer--> and <!--site-credits--> markers. */
export function injectSiteChrome(html: string): string {
  const withTag = html.includes('GTM-PF469NNG') ? html : html.replace('<head>', `<head>\n    ${GOOGLE_TAG_HEAD}`)
  return withTag
    .replace(/<!--site-header:(\w+)-->/, (_m, page: string) => siteHeaderHtml(page as SitePage))
    .replace('<!--site-footer-->', siteFooterHtml())
    .replace('<!--site-credits-->', creditsHtml())
}
