import { createRoot } from 'react-dom/client'
import { CookieBanner, initConsent } from '../components/CookieBanner'
import { HeroMacShowcase } from '../components/HeroMacShowcase'
import { enableMotion, observeReveal, splitWords } from '../components/site/motion'
import { WRITER_PREVIEWS } from '../data/writerPreviews'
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

const demoHost = document.getElementById('how-demo')
if (demoHost) {
  createRoot(demoHost).render(<HeroMacShowcase initialScene={1} />)
}

const HAND_SPECIMENS: Array<{ id: string; name: string; tag: string }> = [
  { id: 'y1i73', name: 'Casual', tag: 'Light Print' },
  { id: '1xbo4', name: 'Clara', tag: 'Classic Letter' },
  { id: 'sam', name: 'Sam', tag: 'Flowing Cursive' },
  { id: 'gvrbu', name: 'Journal', tag: 'Semi-Cursive' },
  { id: 'zxy14', name: 'Everyday', tag: 'Clean Print' },
  { id: '54psw', name: 'Pocket', tag: 'Compact Script' },
]

function HandSpecimens() {
  return (
    <>
      {HAND_SPECIMENS.map((item) => {
        const preview = WRITER_PREVIEWS[item.id]
        if (!preview) return null
        return (
          <div key={item.id} className="how-hand-tile">
            <div className="how-hand-paper">
              <svg
                className="how-hand-svg"
                viewBox={preview.viewBox}
                aria-label={`${item.name} handwriting sample`}
              >
                {preview.paths.map((d, i) => (
                  <path
                    key={i}
                    d={d}
                    fill="none"
                    stroke="#22358c"
                    strokeWidth="1.45"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
              </svg>
            </div>
            <div className="how-hand-label">
              <strong>{item.name}</strong>
              <span>{item.tag}</span>
            </div>
          </div>
        )
      })}
    </>
  )
}

const handsHost = document.getElementById('how-hands')
if (handsHost) {
  createRoot(handsHost).render(<HandSpecimens />)
}

const cookieHost = document.createElement('div')
document.body.append(cookieHost)
createRoot(cookieHost).render(<CookieBanner />)
