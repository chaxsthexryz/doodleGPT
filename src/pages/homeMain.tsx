/*
 * Entry for the homepage tools hub (index.html): adds motion reveals and cookie consent banner.
 */
import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { HeroMacShowcase } from '../components/HeroMacShowcase'
import { enableMotion, observeReveal, playClipsInView, splitWords } from '../components/site/motion'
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

playClipsInView()

const macHost = document.getElementById('hero-mac-window')
if (macHost) {
  createRoot(macHost).render(<HeroMacShowcase />)
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
