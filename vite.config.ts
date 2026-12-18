import { resolve } from 'node:path'
import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { injectSiteChrome } from './src/components/site/siteChrome'

export default defineConfig({
  plugins: [
    react(),
    // Static header/footer/credits for the content pages (see src/components/site/siteChrome.ts).
    { name: 'site-chrome', transformIndexHtml: injectSiteChrome },
  ],
  server: {
    port: 5185,
  },
  worker: {
    format: 'es',
  },
  build: {
    rollupOptions: {
      input: {
        main: resolve(__dirname, 'index.html'),
        privacy: resolve(__dirname, 'privacy.html'),
        terms: resolve(__dirname, 'terms.html'),
        about: resolve(__dirname, 'about.html'),
      },
    },
  },
})
