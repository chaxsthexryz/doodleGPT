/* Motion inspired by Motion Brew blur-accordion (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/blur-accordion */
import { Fragment, useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ChevronDown } from 'lucide-react'
import { enableMotion, observeReveal } from './site/motion'
import { CREDITS } from './site/siteChrome'
import { SiteFooter } from './site/SiteFooter'

/* Below-the-editor Guide & FAQ (Doop P-06), followed by the site footer. */

const STEP_ICONS = {
  type: <path d="M4 7V5h16v2M9 19h6M12 5v14" />,
  spark: (
    <>
      <path d="M12 3l1.8 4.7L18.5 9.5l-4.7 1.8L12 16l-1.8-4.7L5.5 9.5l4.7-1.8Z" />
      <path d="M19 15l.8 2.2L22 18l-2.2.8L19 21l-.8-2.2L16 18l2.2-.8Z" />
    </>
  ),
  download: (
    <>
      <path d="M12 4v11" />
      <path d="m7 10 5 5 5-5" />
      <path d="M5 20h14" />
    </>
  ),
}

const STEPS = [
  { icon: STEP_ICONS.type, title: 'Type your message', text: 'Write it in the Text panel, then pick a handwriting style, an ink and a pen.' },
  { icon: STEP_ICONS.spark, title: 'Add an AI doodle', text: "Type what to draw, like 'a birthday cake'. Pick one of four drawings and drag it where you want." },
  { icon: STEP_ICONS.download, title: 'Download, print or share', text: 'Save as PNG, SVG or PDF, or send a link that replays the letter being written.' },
]

const FAQ: { q: string; a: string; link?: { text: string; href: string } }[] = [
  { q: 'Is DrawGPT free?', a: 'Yes. Every feature is free and there is no account to create. Small ads next to the editor pay for hosting.' },
  { q: 'Does my text leave my device?', a: 'No. The handwriting and doodle models run inside your browser, so what you type and draw is never uploaded. Download it or share its link to keep a copy.' },
  { q: 'Why does the first load take a while?', a: 'The first time, your browser downloads the pen and doodle models. They are cached afterwards, so later visits open almost instantly, even offline.' },
  {
    q: 'Can I use what I make commercially?',
    a: 'Yes. Your letters and doodles are yours to print, sell or use in products like cards and Cricut projects. See the Terms for the details.',
    link: { text: 'Terms', href: '/terms.html' },
  },
  { q: 'Which browsers does it work in?', a: 'Any recent version of Chrome, Edge, Firefox or Safari, on a computer, tablet or phone.' },
  { q: 'How do I print my letter?', a: 'Choose Download, then PDF, pick Letter, A4 or a folded card size, and print at 100% scale.' },
  { q: 'What is the AI doodle?', a: "Type a short idea like 'a cat with a balloon'. A small sketch model draws four options stroke by stroke in your ink; pick one and move it anywhere on the page." },
  { q: 'How do I share a letter?', a: 'Choose Share and copy the link. Whoever opens it watches your letter being written, then can save it or write one back. The letter travels inside the link.' },
]

const FAQ_JSON_LD = {
  __html: JSON.stringify({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: FAQ.map(({ q, a }) => ({ '@type': 'Question', name: q, acceptedAnswer: { '@type': 'Answer', text: a } })),
  }),
}

/** Puts a link on the first occurrence of `link.text` inside the answer. */
function answer({ a, link }: (typeof FAQ)[number]): ReactNode {
  if (!link) return a
  const i = a.indexOf(link.text)
  return (
    <>
      {a.slice(0, i)}
      <a href={link.href}>{link.text}</a>
      {a.slice(i + link.text.length)}
    </>
  )
}

/** Hand-drawn underline; pathLength 1 lets pages.css draw it with stroke-dashoffset. */
const MarkInk = () => (
  <svg className="pg-mark-ink" viewBox="0 0 100 10" preserveAspectRatio="none" aria-hidden="true" focusable="false">
    <path d="M1.5 6.4C18 4.4 36 7.6 54 5.6S86 4.3 98.5 6.6" pathLength={1} />
  </svg>
)

/** Section title that blurs in word by word (see site/motion.ts), with `mark` underlined in ink. */
function RevealTitle({ text, mark, id }: { text: string; mark: string; id?: string }) {
  const at = text.indexOf(mark)
  const words = (s: string) => s.split(' ').filter(Boolean)
  const before = words(text.slice(0, at))
  const units = [...before, mark, ...words(text.slice(at + mark.length))]
  return (
    <h2 id={id} className="pg-section-title" data-reveal="words">
      {units.map((u, i) => (
        <Fragment key={i}>
          {i > 0 && ' '}
          <span className={i === before.length ? 'bw pg-mark' : 'bw'} style={{ '--i': i } as CSSProperties}>
            {u}
            {i === before.length && <MarkInk />}
          </span>
        </Fragment>
      ))}
    </h2>
  )
}

const faqAnims = new WeakMap<HTMLDetailsElement, Animation>()

/** Animates <details> open/close (height, answer out of a light blur); native toggle when motion is off. */
function onFaqSummaryClick(e: MouseEvent<HTMLElement>) {
  const summary = e.currentTarget
  const d = summary.parentElement
  if (!(d instanceof HTMLDetailsElement) || !d.animate || matchMedia('(prefers-reduced-motion: reduce)').matches) return
  e.preventDefault()
  const closing = d.open && !d.classList.contains('is-closing')
  const from = d.offsetHeight
  faqAnims.get(d)?.cancel()
  d.classList.toggle('is-closing', closing)
  d.open = true
  const to = closing ? summary.offsetHeight + (d.offsetHeight - d.clientHeight) : d.offsetHeight
  d.style.overflow = 'hidden'
  const anim = d.animate({ height: [`${from}px`, `${to}px`] }, { duration: 320, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' })
  faqAnims.set(d, anim)
  if (!closing) {
    d.querySelector('p')?.animate(
      { opacity: [0, 1], filter: ['blur(4px)', 'blur(0)'], transform: ['translateY(-4px)', 'none'] },
      { duration: 360, delay: 60, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', fill: 'backwards' }
    )
  }
  anim.onfinish = () => {
    if (closing) d.open = false
    d.classList.remove('is-closing')
    d.style.overflow = ''
    faqAnims.delete(d)
  }
}

const doodle = (stroke: string, children: ReactNode) => (
  <svg width="44" height="44" viewBox="0 0 40 40" fill="none" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" style={{ stroke }} aria-hidden="true">
    {children}
  </svg>
)

const USE_CASES: { title: string; text: string; formats: string; preview: ReactNode }[] = [
  {
    title: 'Birthday cards',
    text: 'A handwritten wish and a cake doodle, printed on card stock or sent as a link.',
    formats: 'PNG · PDF',
    preview: (
      <div className="use-card-note" style={{ transform: 'rotate(-2deg)' }}>
        <span style={{ fontSize: 24, color: 'var(--color-ink-red)' }}>Happy birthday!</span>
        {doodle(
          'var(--color-ink-orange)',
          <>
            <path d="M9 22h22v11H9Z" />
            <path d="M9 26c3 2 5-2 7 0s5 2 7 0 5-2 8 0" />
            <path d="M14 22v-4M20 22v-5M26 22v-4" />
          </>
        )}
      </div>
    ),
  },
  {
    title: 'Thank-you notes',
    text: 'Thank a teacher, a host or a whole team without the hand cramp.',
    formats: 'PNG · Share link',
    preview: (
      <div className="use-card-note" style={{ transform: 'rotate(1.5deg)' }}>
        <span style={{ fontSize: 23, color: 'var(--color-ink-navy)' }}>Thank you, Ms. Lee</span>
        {doodle(
          'var(--color-ink-green)',
          <>
            <circle cx="20" cy="15" r="4" />
            <path d="M20 11c0-4 6-4 4 0M24 15c4 0 4 6 0 4M20 19c0 4-6 4-4 0M16 15c-4 0-4-6 0-4" />
            <path d="M20 19v14M20 27c-3-3-7-2-8 0 3 2 6 2 8 0Z" />
          </>
        )}
      </div>
    ),
  },
  {
    title: 'Cricut and pen plotters',
    text: 'Export single-line SVG so your machine draws the letter with a real pen.',
    formats: 'Single-line SVG',
    preview: (
      <div className="use-card-note use-card-note-plot">
        <span style={{ fontSize: 26 }}>Welcome home</span>
        <small>1 path · 0.4 mm pen</small>
      </div>
    ),
  },
  {
    title: 'Classroom worksheets',
    text: 'Make tracing sheets and labeled drawings in neat, friendly handwriting.',
    formats: 'PDF · A4 / Letter',
    preview: (
      <div className="use-card-note use-card-note-lined">
        {doodle(
          'var(--color-ink-red)',
          <>
            <path d="M20 14c-4-3-11-1-11 7 0 7 5 13 8 13 2 0 2-1 3-1s1 1 3 1c3 0 8-6 8-13 0-8-7-10-11-7Z" />
            <path d="M20 14c0-3 1-5 3-6" />
          </>
        )}
        <span>apple</span>
      </div>
    ),
  },
]

export function GuideSection() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (enableMotion() && ref.current) return observeReveal(ref.current)
  }, [])

  return (
    <>
      <section ref={ref} id="guide" className="guide" aria-labelledby="guide-title">
        <div className="guide-strip" aria-hidden="true">
          <div className="guide-strip-paper" />
          <span className="guide-strip-pill">
            Guide &amp; FAQ
            <ArrowDown size={14} strokeWidth={2} />
          </span>
        </div>

        <div className="guide-block">
          <p className="pg-eyebrow">Guide</p>
          <RevealTitle id="guide-title" text="Write a letter by hand in about a minute" mark="by hand" />
          <p className="pg-section-lede" data-reveal="line">
            DrawGPT draws your words with a real pen model, stroke by stroke, and adds doodles that match. Everything
            runs in this browser tab.
          </p>
          <ol className="step-grid">
            {STEPS.map((s, i) => (
              <li key={s.title} className="step-card">
                <div className="step-card-top">
                  <span className="step-card-icon">
                    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                      {s.icon}
                    </svg>
                  </span>
                  <span className="step-card-n">Step {i + 1}</span>
                </div>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
        </div>

        <div className="guide-block guide-block-wide">
          <RevealTitle text="What people make with it" mark="make" />
          <ul className="use-grid">
            {USE_CASES.map((u) => (
              <li key={u.title} className="use-card">
                <div className="use-card-preview" aria-hidden="true">
                  {u.preview}
                </div>
                <div className="use-card-body">
                  <h3>{u.title}</h3>
                  <p>{u.text}</p>
                  <span className="use-card-formats">{u.formats}</span>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <div className="guide-block guide-block-wide guide-faq">
          <div>
            <RevealTitle text="Questions people ask" mark="ask" />
            <div className="faq-list">
              {FAQ.map((f, i) => (
                <details key={f.q} className="faq-item" open={i === 0}>
                  <summary onClick={onFaqSummaryClick}>
                    {f.q}
                    <ChevronDown className="faq-chevron" size={18} strokeWidth={2} aria-hidden="true" />
                  </summary>
                  <p>{answer(f)}</p>
                </details>
              ))}
            </div>
          </div>
          <aside className="guide-aside" aria-label="Advertisement and help">
            {/* Ad placeholder: swap the box for the AdSense <ins> unit (see src/revamp_notes/G.md). */}
            <div className="guide-ad">
              <span className="guide-ad-label">Advertisement</span>
              <div className="guide-ad-box">
                <strong>Google AdSense</strong>
                <span>300 × 250 medium rectangle</span>
              </div>
            </div>
            <div className="guide-help">
              <p className="guide-help-title">Still stuck?</p>
              <p>
                {/* TODO: replace placeholder contact email */}
                Email us at <a href="mailto:contact@yourdomain.com">contact@yourdomain.com</a> and we will help.
              </p>
            </div>
          </aside>
        </div>

        <div className="guide-block guide-block-last">
          <RevealTitle text="Open credits" mark="Open" />
          <p className="pg-section-lede" data-reveal="line">
            DrawGPT stands on open research and open-source work. Thank you to these projects.
          </p>
          <ul className="credit-list">
            {CREDITS.map((c) => (
              <li key={c.name} className="credit-row">
                <a href={c.href} target="_blank" rel="noopener noreferrer">
                  {c.name}
                </a>
                <span>{c.use}</span>
                <span className="credit-license">{c.license}</span>
              </li>
            ))}
          </ul>
        </div>

        <script type="application/ld+json" dangerouslySetInnerHTML={FAQ_JSON_LD} />
      </section>
      <SiteFooter />
    </>
  )
}
