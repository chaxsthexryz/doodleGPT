/*
 * Entry for the homepage tools hub (index.html): adds the live 3-act DemoPlayer,
 * motion reveals, and cookie consent banner.
 */
import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { DemoPlayer } from '../components/DemoPlayer'
import { enableMotion, observeReveal, splitWords } from '../components/site/motion'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/pages.css'
import '../styles/tools.css'

initConsent()

if (enableMotion()) {
  document.querySelectorAll<HTMLElement>('.pg-hero .pg-title').forEach(splitWords)
  document.querySelectorAll<HTMLElement>('.pg-hero :is(.pg-lede, .pg-updated)').forEach((el) => (el.dataset.reveal = 'line'))
  observeReveal(document)
}

const demoHost = document.getElementById('hero-demo')
if (demoHost) {
  createRoot(demoHost).render(<DemoPlayer />)
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
