/*
 * Entry for the homepage tools hub (index.html): adds motion reveals and cookie consent banner.
 */
import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { HeroDoodleRain } from '../components/HeroDoodleRain'
import { HeroMacShowcase } from '../components/HeroMacShowcase'
import { enableMotion, observeReveal, splitWords } from '../components/site/motion'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/pages.css'
import '../styles/tools.css'

initConsent()

// Text a visitor can already see never hides again to fade in.
if (!performance.getEntriesByName('first-contentful-paint').length && enableMotion()) {
  document.querySelectorAll<HTMLElement>('.pg-hero .pg-title').forEach(splitWords)
  document.querySelectorAll<HTMLElement>('.pg-hero :is(.pg-lede, .pg-updated)').forEach((el) => (el.dataset.reveal = 'line'))
  observeReveal(document)
}

const rainHost = document.getElementById('hero-doodle-rain')
if (rainHost) {
  createRoot(rainHost).render(<HeroDoodleRain />)
}

const macHost = document.getElementById('hero-mac-window')
if (macHost) {
  createRoot(macHost).render(<HeroMacShowcase />)
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
