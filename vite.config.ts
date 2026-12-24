import { rmSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { resolve } from 'node:path'
import { defineConfig, type Connect } from 'vite'
import react from '@vitejs/plugin-react'
import { HeroMacShowcase } from './src/components/HeroMacShowcase'
import { injectSiteChrome } from './src/components/site/siteChrome'

function prettyMpaRewrite(req: Connect.IncomingMessage, _res: unknown, next: Connect.NextFunction) {
  if (req.url) {
    const [pathname, query] = req.url.split('?')
    const q = query ? `?${query}` : ''
    if (pathname === '/text-to-handwriting' || pathname === '/text-to-handwriting/') {
      req.url = `/text-to-handwriting/index.html${q}`
    } else if (pathname === '/cursive-generator' || pathname === '/cursive-generator/') {
      req.url = `/cursive-generator/index.html${q}`
    } else if (pathname === '/signature-generator' || pathname === '/signature-generator/') {
      req.url = `/signature-generator/index.html${q}`
    } else if (pathname === '/wet-ink' || pathname === '/wet-ink/') {
      req.url = `/wet-ink/index.html${q}`
    } else if (pathname === '/doodle-generator' || pathname === '/doodle-generator/') {
      req.url = `/doodle-generator/index.html${q}`
    } else if (pathname === '/how-it-works' || pathname === '/how-it-works/') {
      req.url = `/how-it-works/index.html${q}`
    } else if (pathname === '/guides' || pathname === '/guides/') {
      req.url = `/guides/index.html${q}`
    } else if (pathname.startsWith('/guides/') && !pathname.endsWith('.html')) {
      const slug = pathname.replace(/\/+$/, '')
      req.url = `${slug}/index.html${q}`
    } else if (pathname === '/about' || pathname === '/privacy' || pathname === '/terms') {
      req.url = `${pathname}.html${q}`
    }
  }
  next()
}

export default defineConfig({
  plugins: [
    react(),
    // Static header/footer/credits for the content pages (see src/components/site/siteChrome.ts).
    { name: 'site-chrome', transformIndexHtml: injectSiteChrome },
    {
      // The home page shows its demo window before any script has loaded; React then takes it over.
      name: 'hero-window',
      transformIndexHtml: (html) =>
        html.replace('<!--hero-window-->', () => renderToStaticMarkup(createElement(HeroMacShowcase))),
    },
    {
      name: 'pretty-mpa-routes',
      configureServer(server) {
        server.middlewares.use(prettyMpaRewrite)
      },
      configurePreviewServer(server) {
        server.middlewares.use(prettyMpaRewrite)
      },
    },
    {
      // Shared chunks reach a page in any order, but the phone styles only work as the last ones.
      name: 'phone-styles-last',
      apply: 'build',
      transformIndexHtml: {
        order: 'post',
        handler(html) {
          const link = html.match(/\s*<link rel="stylesheet"[^>]*\/assets\/phone-[^>]*>/)?.[0]
          return link ? html.replace(link, '').replace('</head>', `${link}\n</head>`) : html
        },
      },
    },
    {
      name: 'strip-prod-models',
      apply: 'build',
      closeBundle() {
        // Production loads large .npz models from Cloudflare R2 (models.tackii.com),
        // keeping the Pages bundle well under Cloudflare's 25 MiB per-file limit.
        if (process.env.VITE_KEEP_LOCAL_MODELS !== '1') {
          rmSync(resolve(__dirname, 'dist/models'), { recursive: true, force: true })
        }
      },
    },
  ],
  server: {
    port: 5185,
  },
  worker: {
    format: 'es',
  },
  build: {
    rollupOptions: {
      output: {
        manualChunks: (id) => (/styles[\\/](mobile|dock)\.css/.test(id) ? 'phone' : undefined),
      },
      input: {
        main: resolve(__dirname, 'index.html'),
        'text-to-handwriting': resolve(__dirname, 'text-to-handwriting/index.html'),
        'cursive-generator': resolve(__dirname, 'cursive-generator/index.html'),
        'signature-generator': resolve(__dirname, 'signature-generator/index.html'),
        'wet-ink': resolve(__dirname, 'wet-ink/index.html'),
        'doodle-generator': resolve(__dirname, 'doodle-generator/index.html'),
        'how-it-works': resolve(__dirname, 'how-it-works/index.html'),
        guides: resolve(__dirname, 'guides/index.html'),
        'guide-text-to-handwriting': resolve(__dirname, 'guides/text-to-handwriting-guide/index.html'),
        'guide-custom-paper': resolve(__dirname, 'guides/custom-lined-paper-pdf/index.html'),
        'guide-svg-cricut': resolve(__dirname, 'guides/single-line-svg-cricut-plotter/index.html'),
        'guide-vs-fonts': resolve(__dirname, 'guides/handwriting-model-vs-fonts/index.html'),
        'guide-cards-letters': resolve(__dirname, 'guides/printable-handwritten-cards-letters/index.html'),
        'guide-doodles-images': resolve(__dirname, 'guides/doodles-and-images-on-notes/index.html'),
        'guide-signature-doc': resolve(__dirname, 'guides/add-signature-to-pdf-word/index.html'),
        'guide-wet-ink': resolve(__dirname, 'guides/wet-ink-pens-inks-paper/index.html'),
        'guide-cursive': resolve(__dirname, 'guides/readable-cursive-lettering/index.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        terms: resolve(__dirname, 'terms.html'),
        about: resolve(__dirname, 'about.html'),
      },
    },
  },
})
