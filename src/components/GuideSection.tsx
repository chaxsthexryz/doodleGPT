/* Motion inspired by Motion Brew blur-accordion (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/blur-accordion */
import { Fragment, memo, useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ChevronDown } from 'lucide-react'
import { enableMotion, observeReveal } from './site/motion'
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
  { icon: STEP_ICONS.type, title: 'Type or import your text', text: 'Write or upload a .txt/.docx document, then pick a handwriting style, ink, pen, and paper.' },
  { icon: STEP_ICONS.spark, title: 'Add doodles or images', text: 'Generate pen doodles or upload images and drag them anywhere on your handwritten page.' },
  { icon: STEP_ICONS.download, title: 'Download, print or share', text: 'Export print-ready PNG, PDF, or single-line SVG, or send a link that replays your letter.' },
]

const FAQ: { q: string; a: string; link?: { text: string; href: string } }[] = [
  {
    q: 'How do I convert text to handwritten pages?',
    a: 'Type or paste your text (or import a .txt or .docx file) on the left, choose a handwriting style, ink, and paper such as lined notebook, then export your handwritten pages as PNG, PDF, or SVG.',
  },
  {
    q: 'Does tackii look like real handwriting or just a font?',
    a: 'Every letter is drawn stroke by stroke by a pen model rather than stamped from a fixed font file, so shapes connect and vary naturally from line to line like real handwrite output.',
  },
  { q: 'Is tackii free?', a: 'Yes. Every text to handwriting feature is free with no account required.' },
  { q: 'Does my text leave my device?', a: 'No. The handwriting and doodle models run inside your browser, so what you type and draw is never uploaded. Download it or share its link to keep a copy.' },
  {
    q: 'Can I upload my own lined paper, worksheet, or images?',
    a: 'Yes. Open Paper to upload a PNG, JPG, WEBP, or PDF background as your writing sheet, or click Image to place logos, photos, and transparent PNG stickers anywhere on a page.',
  },
  {
    q: 'Can I use what I make commercially?',
    a: 'Yes. Your letters and doodles are yours to print, sell or use in products like cards and Cricut projects. See the Terms for the details.',
    link: { text: 'Terms', href: '/terms' },
  },
  { q: 'How do I print my handwritten pages?', a: 'Choose Download, then PDF, pick Letter, A4 or a folded card size, and print at 100% scale.' },
  { q: 'What is a doodle?', a: "Type a short idea like 'a cat with a balloon'. A small sketch model draws four options stroke by stroke in your ink; pick one and move it anywhere on the page." },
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

/** Section title that blurs in word by word (see site/motion.ts), with `mark` styled in orange handwriting. */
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

export const GuideSection = memo(function GuideSection() {
  const ref = useRef<HTMLElement>(null)
  useEffect(() => {
    if (enableMotion() && ref.current) return observeReveal(ref.current)
  }, [])

  return (
    <>
      <section ref={ref} id="guide" className="guide" aria-labelledby="guide-title">
        <div className="guide-strip" aria-hidden="true">
          <span className="guide-strip-pill">
            Guide &amp; FAQ
            <ArrowDown size={14} strokeWidth={2} />
          </span>
        </div>

        <div className="guide-block">
          <p className="pg-eyebrow">Guide</p>
          <RevealTitle id="guide-title" text="Convert text to handwriting in about a minute" mark="handwriting" />
          <p className="pg-section-lede" data-reveal="line">
            tackii is a free text to handwritten converter that writes your words stroke by stroke with a real pen model
            — plus matching doodles and uploaded images. Everything runs privately in your browser tab.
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
          <aside className="guide-aside" aria-label="Help">
            <div className="guide-help">
              <p className="guide-help-title">Still stuck?</p>
              <p>
                Email us at <a href="mailto:contact@tackii.com">contact@tackii.com</a> and we will help.
              </p>
            </div>
          </aside>
        </div>

        <section id="about" className="guide-block guide-block-last" aria-labelledby="about-us-title">
          <p className="pg-eyebrow">About us</p>
          <RevealTitle id="about-us-title" text="About tackii" mark="tackii" />
          <div className="guide-about-grid">
            <div className="guide-about-copy">
              <p>
                Most text to handwrite generators stamp a static font where every letter repeats identically.{' '}
                <strong>tackii</strong> is built to convert typed words into genuine pen-stroke movement — so notes,
                study sheets, cards, and letters look naturally handwritten on lined paper, vintage stationery, or your
                own uploaded PDF templates.
              </p>
              <p>
                Because the handwriting and doodle engines run locally inside your browser with WebAssembly, nothing you
                write or upload ever leaves your device. Need a quick sketch or sticker on the page? Switch to Doodle
                Pad or upload your own PNG, JPG, or WEBP image, arrange pages freely, and export to PNG, PDF, or
                single-line SVG for Cricut and pen plotters.
              </p>
            </div>
            <div className="guide-about-card">
              <ul className="guide-about-list">
                <li>
                  <strong>Real pen strokes</strong>
                  <span>Natural stroke-by-stroke variation instead of flat copy-paste handwriting fonts.</span>
                </li>
                <li>
                  <strong>Private in your browser</strong>
                  <span>No sign-up and no server uploads — your typed text and documents stay on your device.</span>
                </li>
                <li>
                  <strong>Ready for print &amp; SVG</strong>
                  <span>Multi-page PNG/PDF exports, single-line plotter SVGs, custom papers, and replay links.</span>
                </li>
              </ul>
              <div className="guide-about-links">
                <a href="/guides/">Read step-by-step guides</a>
                <a href="/about">More about us &amp; contact</a>
                <a href="/about#credits">Open-source credits</a>
              </div>
            </div>
          </div>
        </section>

        <script type="application/ld+json" dangerouslySetInnerHTML={FAQ_JSON_LD} />
      </section>
      <SiteFooter />
    </>
  )
})
