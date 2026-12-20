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
  | 'how'
  | 'guides'
  | 'about'
  | 'privacy'
  | 'terms'

/** Pure-vector Caveat Bold handwritten "tackii" wordmark in black with orange last i dot. */
const wordmark = (cls: string) =>
  `<svg class="${cls}" viewBox="0 0 257.25 98.00" fill="none" role="img" aria-label="tackii">
  <g fill="#000000">
    <path d="M13.21 91.28Q11.78 91.02 10.10 89.53Q8.41 88.03 7.05 86.15Q5.69 84.27 5.30 82.98Q5.30 82.72 4.97 82.33Q4.65 81.94 4.65 81.94Q4.13 81.55 4.06 78.50Q4.00 75.46 4.39 71.69Q4.78 67.93 5.30 65.73Q5.95 63.65 7.24 60.09Q8.54 56.52 9.45 53.67L12.95 46.15L7.76 44.72Q6.85 44.46 6.27 43.68Q5.69 42.90 5.69 42.39Q5.69 41.35 6.85 39.40Q8.02 37.46 8.54 37.46Q9.19 37.59 10.94 37.59Q12.69 37.59 14.37 37.46Q16.06 37.33 16.45 37.20Q16.97 36.94 17.49 36.49Q18.01 36.03 18.27 35.12Q18.91 33.70 19.43 32.92Q19.95 32.14 20.86 30.59Q21.77 28.90 22.35 27.73Q22.93 26.56 24.23 24.49Q24.88 23.58 25.66 22.29Q26.44 20.99 27.60 20.08Q28.77 19.04 31.43 18.59Q34.09 18.14 36.03 19.82Q37.07 21.12 37.20 22.29Q37.33 23.45 36.16 25.27Q35.12 27.47 33.76 29.22Q32.40 30.97 31.23 33.18Q29.16 36.03 30.46 36.42Q31.75 36.81 37.72 35.90Q41.48 35.25 43.16 36.68Q44.85 38.11 45.11 40.31Q45.50 43.42 44.46 44.07Q43.42 44.72 38.50 44.72Q35.38 45.24 33.18 45.30Q30.97 45.37 29.94 45.37Q28.25 45.50 27.73 45.50Q27.21 45.50 26.18 45.76Q25.14 46.02 24.68 46.60Q24.23 47.18 23.71 48.22Q23.19 48.74 22.16 50.95Q21.12 53.15 19.56 55.74Q17.75 61.19 16.51 66.18Q15.28 71.18 14.37 76.10Q13.99 78.57 14.57 79.67Q15.15 80.77 17.88 81.03Q19.30 81.16 22.03 80.97Q24.75 80.77 26.56 80.25Q27.99 79.61 29.55 78.89Q31.10 78.18 32.40 77.40Q33.57 76.75 34.73 76.04Q35.90 75.33 35.90 75.33Q36.55 74.29 37.78 75.65Q39.01 77.01 39.53 78.57Q39.53 80.12 38.88 82.26Q38.24 84.40 34.09 86.74Q28.25 90.37 22.41 91.15Q16.58 91.93 13.21 91.28Z"/>
    <path d="M50.04 88.42Q49.52 87.39 47.77 86.35Q46.02 85.31 46.02 84.79Q46.02 84.27 45.43 83.17Q44.85 82.07 44.33 81.55Q43.68 80.77 44.72 77.72Q45.76 74.68 47.83 70.27Q49.91 65.86 52.37 61.32Q53.41 60.28 54.45 58.60Q55.48 56.91 56.00 56.39Q56.00 55.87 56.39 55.42Q56.78 54.97 57.30 54.97L58.34 52.89Q58.60 52.37 59.96 50.82Q61.32 49.26 63.27 47.38Q65.21 45.50 67.22 43.81Q69.23 42.13 70.53 41.35Q73.25 39.53 76.17 39.66Q79.09 39.79 81.16 41.48Q81.55 41.87 82.91 43.03Q84.27 44.20 86.02 45.63Q87.78 47.05 89.07 48.22L93.87 52.50L91.67 58.99Q89.98 64.17 90.82 68.06Q91.67 71.95 93.22 74.81Q93.87 76.23 94.97 77.01Q96.07 77.79 97.89 78.05Q98.93 78.18 99.84 78.83Q100.74 79.48 100.74 80.90Q100.74 84.01 99.64 85.38Q98.54 86.74 97.24 87.00Q92.96 87.52 89.07 86.09Q85.18 84.66 82.07 78.70Q81.55 77.92 80.71 75.78Q79.86 73.64 79.73 72.99Q79.22 73.64 78.37 74.61Q77.53 75.59 76.75 76.36Q67.54 85.70 61.00 88.49Q54.45 91.28 50.04 88.42ZM57.17 77.66Q58.08 77.79 60.02 76.69Q61.97 75.59 65.21 72.99Q69.62 69.23 72.47 66.77Q75.33 64.30 78.05 60.41L80.90 55.74Q79.61 52.76 78.57 51.85Q77.53 50.95 76.49 50.95Q74.81 50.95 72.47 53.09Q70.14 55.22 67.22 59.31Q64.30 63.39 60.67 69.49Q58.99 72.34 58.08 75.00Q57.17 77.66 57.17 77.66Z"/>
    <path d="M120.46 91.67Q116.69 92.31 113.00 91.02Q109.30 89.72 106.90 86.80Q104.50 83.88 104.50 79.73Q104.12 75.84 105.22 70.46Q106.32 65.08 108.59 59.63Q110.86 54.19 113.84 50.43Q116.44 47.31 119.03 44.72Q121.62 42.13 123.70 41.22Q125.51 40.44 128.17 39.99Q130.83 39.53 131.87 39.53Q133.94 40.05 136.47 41.22Q139.00 42.39 139.00 43.94Q139.00 43.94 139.32 44.27Q139.65 44.59 139.65 44.59Q140.43 44.59 141.40 46.47Q142.37 48.35 142.89 50.75Q143.41 53.15 142.63 54.58Q142.11 57.04 140.62 59.37Q139.13 61.71 138.09 61.71Q137.57 61.71 137.12 61.77Q136.67 61.84 136.67 62.49Q136.67 63.14 135.30 63.14Q133.94 63.14 132.52 62.62Q131.09 62.10 130.70 61.06Q130.70 60.41 130.96 59.37Q131.22 58.34 131.74 55.87Q132.52 52.24 131.87 51.01Q131.22 49.78 128.63 50.82Q125.38 52.63 123.31 55.03Q121.23 57.43 119.61 61.71Q117.99 65.99 116.05 73.64Q115.27 76.62 115.85 78.31Q116.44 79.99 116.82 80.12Q118.64 80.64 120.78 80.32Q122.92 79.99 124.35 79.22Q126.42 78.18 128.04 76.95Q129.66 75.71 131.61 74.29Q132.26 73.90 132.78 72.80Q133.29 71.69 134.33 71.18Q135.37 69.62 136.99 69.55Q138.61 69.49 140.17 69.49Q141.20 69.75 142.37 70.79Q143.54 71.82 144.12 72.80Q144.71 73.77 143.93 74.16Q143.41 74.16 143.34 74.48Q143.28 74.81 143.28 74.81Q143.54 75.33 142.18 77.14Q140.82 78.96 138.74 81.03Q136.67 83.11 134.79 84.60Q132.90 86.09 132.13 86.09Q130.83 86.09 130.83 86.87Q130.83 87.13 128.95 88.16Q127.07 89.20 124.67 90.24Q122.27 91.28 120.46 91.67Z"/>
    <path d="M155.60 91.54Q154.56 91.15 152.88 89.40Q151.19 87.65 149.89 85.51Q148.60 83.37 148.60 81.94Q149.24 80.51 150.35 76.88Q151.45 73.25 152.88 68.71Q153.91 67.29 154.50 65.40Q155.08 63.52 155.60 61.97Q156.64 59.63 157.93 56.65Q159.23 53.67 160.46 50.56Q161.69 47.44 162.73 45.11Q164.55 41.22 165.78 38.30Q167.01 35.38 168.24 32.53Q169.48 29.68 170.90 26.18Q172.85 22.16 174.47 18.20Q176.09 14.24 177.32 11.13Q178.55 8.02 178.81 6.72Q178.68 5.69 179.07 5.23Q179.46 4.78 180.11 4.65Q180.76 4.26 182.18 4.13Q183.61 4.00 184.13 4.00Q185.69 4.26 187.31 6.53Q188.93 8.80 188.93 10.35Q188.93 12.43 186.92 18.07Q184.91 23.71 181.15 31.36Q176.61 41.09 174.34 46.41Q172.07 51.72 171.29 53.93Q170.51 56.13 170.64 56.78Q170.64 56.78 171.68 56.39Q172.72 56.00 174.79 54.58Q176.22 53.67 178.03 52.24Q179.85 50.82 181.60 49.65Q183.35 48.48 184.39 48.22Q185.04 47.70 186.20 46.93Q187.37 46.15 188.41 45.50Q190.87 43.68 192.30 44.33Q193.73 44.98 194.89 46.54Q196.32 48.22 196.00 50.10Q195.67 51.98 191.91 54.97Q189.06 57.04 185.82 58.92Q182.57 60.80 179.91 62.23Q177.26 63.65 176.09 64.56Q176.09 64.56 177.26 66.25Q178.42 67.93 179.46 69.49Q180.50 71.56 182.05 74.74Q183.61 77.92 184.39 79.22Q185.82 81.29 187.31 81.94Q188.80 82.59 191.78 81.55Q193.73 81.03 195.09 81.62Q196.45 82.20 197.36 83.50Q197.88 84.53 197.88 85.57Q197.88 86.61 196.19 88.03Q192.56 90.50 189.12 92.25Q185.69 94.00 182.57 91.93Q179.85 89.85 177.45 87.19Q175.05 84.53 172.07 80.64Q172.07 80.12 171.29 78.44Q170.51 76.75 170.25 76.49Q169.73 75.46 169.15 74.61Q168.57 73.77 168.57 73.77Q168.18 72.34 167.60 71.44Q167.01 70.53 166.10 70.40Q165.59 70.79 164.94 71.69Q164.29 72.60 163.64 73.90Q162.86 75.84 162.08 77.72Q161.31 79.61 160.79 81.74Q160.27 83.88 160.14 86.87Q160.27 88.29 158.97 89.91Q157.67 91.54 155.60 91.54Z"/>
    <path d="M200.86 88.94Q199.82 87.90 199.37 85.83Q198.91 83.76 199.04 81.74Q199.17 79.73 199.69 78.70Q199.69 77.66 200.02 77.08Q200.34 76.49 200.21 75.97Q200.08 75.46 200.47 74.16Q200.86 72.86 201.25 71.69Q202.16 69.62 203.32 66.31Q204.49 63.01 205.66 59.57Q206.82 56.13 207.60 53.60Q208.38 51.07 208.51 50.56Q208.51 49.00 210.59 48.87Q212.14 48.35 214.35 50.17Q216.55 51.98 217.85 54.06Q218.88 55.10 218.63 56.78Q218.37 58.47 216.94 61.58Q216.42 62.62 215.71 65.02Q214.99 67.41 214.73 68.97Q214.22 70.01 213.50 71.89Q212.79 73.77 212.27 75.46Q212.01 76.10 211.75 77.85Q211.49 79.61 211.10 81.42Q210.71 83.24 210.07 84.27Q208.90 89.59 205.98 90.50Q203.06 91.41 200.86 88.94ZM214.86 36.94Q213.44 35.90 212.72 34.41Q212.01 32.92 211.95 31.75Q211.88 30.59 212.14 30.33Q213.44 28.90 214.41 26.56Q215.38 24.23 216.55 22.29Q216.81 21.90 217.26 21.18Q217.72 20.47 218.24 20.34Q219.79 19.30 222.58 20.47Q225.37 21.64 226.67 23.71Q227.83 26.18 227.38 28.77Q226.93 31.36 224.59 34.22Q222.65 36.81 219.66 37.52Q216.68 38.24 214.86 36.94Z"/>
    <path d="M226.28 88.94Q225.24 87.90 224.79 85.83Q224.33 83.76 224.46 81.74Q224.59 79.73 225.11 78.70Q225.11 77.66 225.43 77.08Q225.76 76.49 225.63 75.97Q225.50 75.46 225.89 74.16Q226.28 72.86 226.67 71.69Q227.57 69.62 228.74 66.31Q229.91 63.01 231.07 59.57Q232.24 56.13 233.02 53.60Q233.80 51.07 233.93 50.56Q233.93 49.00 236.00 48.87Q237.56 48.35 239.76 50.17Q241.97 51.98 243.27 54.06Q244.30 55.10 244.04 56.78Q243.78 58.47 242.36 61.58Q241.84 62.62 241.13 65.02Q240.41 67.41 240.15 68.97Q239.63 70.01 238.92 71.89Q238.21 73.77 237.69 75.46Q237.43 76.10 237.17 77.85Q236.91 79.61 236.52 81.42Q236.13 83.24 235.48 84.27Q234.32 89.59 231.40 90.50Q228.48 91.41 226.28 88.94Z"/>
  </g>
  <path d="M240.28 36.94Q238.86 35.90 238.14 34.41Q237.43 32.92 237.36 31.75Q237.30 30.59 237.56 30.33Q238.86 28.90 239.83 26.56Q240.80 24.23 241.97 22.29Q242.23 21.90 242.68 21.18Q243.14 20.47 243.65 20.34Q245.21 19.30 248.00 20.47Q250.79 21.64 252.08 23.71Q253.25 26.18 252.80 28.77Q252.34 31.36 250.01 34.22Q248.06 36.81 245.08 37.52Q242.10 38.24 240.28 36.94Z" fill="#f25c05"/>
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
  const toolsDropdown = `<details class="site-nav-drop">
<summary class="site-nav-link site-nav-drop-btn"${isToolActive ? ' data-active="true"' : ''}>Tools <svg class="site-nav-chevron" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg></summary>
<div class="site-nav-drop-menu" role="region" aria-label="tackii tools">${groups}<a class="site-nav-drop-all" href="/"${active === 'home' ? ' aria-current="page"' : ''}>View all tools →</a></div>
</details>`
  const isToolWorkspace =
    active === 'editor' ||
    active === 'cursive' ||
    active === 'signature' ||
    active === 'wet_ink' ||
    active === 'doodle'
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
<a href="/">Tools</a><a href="/text-to-handwriting/">Text to Handwriting</a><a href="/cursive-generator/">Cursive</a><a href="/signature-generator/">Signature</a><a href="/wet-ink/">Calligraphy</a><a href="/doodle-generator/">Doodles</a><a href="/how-it-works/">How it works</a><a href="/guides/">Guides</a><a href="/about">About &amp; contact</a><a href="/privacy">Privacy</a><a href="/terms">Terms</a>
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
