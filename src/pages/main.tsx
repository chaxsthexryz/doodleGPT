/*
 * Entry for the static content pages (about/privacy/terms.html, how-it-works, guides). The content itself is
 * static HTML; this adds the consent banner, the "On this page" highlight and Copy address.
 */
import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { HeroDoodleRain } from '../components/HeroDoodleRain'
import { enableMotion, observeReveal, splitWords } from '../components/site/motion'
import '../styles/tokens.css'
import '../styles/ui.css'
import '../styles/pages.css'

initConsent()

// Hero: title blurs in word by word (the about page's ink underline draws after), then the lede line.
if (enableMotion()) {
  document.querySelectorAll<HTMLElement>('.pg-hero .pg-title').forEach(splitWords)
  document.querySelectorAll<HTMLElement>('.pg-hero :is(.pg-lede, .pg-updated)').forEach((el) => (el.dataset.reveal = 'line'))
  observeReveal(document)
}

// Looping clips play only while on screen. With reduced motion they wait for the play button.
if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const clips = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const video = e.target as HTMLVideoElement
        if (e.isIntersecting) video.play().catch(() => {})
        else video.pause()
      }
    },
    { threshold: 0.4 }
  )
  document.querySelectorAll('video[loop]').forEach((v) => clips.observe(v))
}

// "On this page": mark the section whose heading last crossed the top band of the viewport.
const tocLinks = [...document.querySelectorAll<HTMLAnchorElement>('.legal-toc a[href^="#"]')]
const headings = tocLinks
  .map((a) => document.getElementById(a.hash.slice(1)))
  .filter((h): h is HTMLElement => h !== null)

function setCurrent(id: string) {
  for (const a of tocLinks) {
    if (a.hash === `#${id}`) a.setAttribute('aria-current', 'location')
    else a.removeAttribute('aria-current')
  }
}

if (headings.length) {
  const observer = new IntersectionObserver(
    (entries) => {
      const hit = entries.filter((e) => e.isIntersecting).at(-1)
      if (hit) setCurrent(hit.target.id)
    },
    { rootMargin: '0px 0px -70% 0px' }
  )
  headings.forEach((h) => observer.observe(h))
  // The last short sections never reach the top band; select the last one at the bottom of the page.
  window.addEventListener(
    'scroll',
    () => {
      if (window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2) {
        setCurrent(headings[headings.length - 1].id)
      }
    },
    { passive: true }
  )
}

// About page: copy the contact address.
for (const btn of document.querySelectorAll<HTMLButtonElement>('[data-copy]')) {
  const label = btn.textContent
  btn.addEventListener('click', async () => {
    try {
      await navigator.clipboard.writeText(btn.dataset.copy ?? '')
      btn.textContent = 'Copied'
    } catch {
      btn.textContent = 'Copy failed'
    }
    setTimeout(() => (btn.textContent = label), 2000)
  })
}

const rainEl = document.getElementById('hero-doodle-rain')
if (rainEl) createRoot(rainEl).render(<HeroDoodleRain />)

const host = document.createElement('div')
document.body.append(host)
createRoot(host).render(<CookieBanner />)
