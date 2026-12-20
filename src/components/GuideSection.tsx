/* Motion inspired by Motion Brew blur-accordion (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/blur-accordion */
import { Fragment, memo, useEffect, useRef, type CSSProperties, type MouseEvent, type ReactNode } from 'react'
import { ArrowDown, ChevronDown } from 'lucide-react'
import { enableMotion, observeReveal } from './site/motion'
import { SiteFooter } from './site/SiteFooter'

/* Below-the-editor Guide & FAQ (Doop P-06), followed by the site footer. */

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

const USE_CASES: { title: string; text: string; formats: string; preview: ReactNode }[] = [
  {
    title: 'Birthday cards',
    text: 'A handwritten wish and a cake doodle, printed on card stock or sent as a link.',
    formats: 'PNG · PDF',
    preview: (
      <div className="use-card-art">
        <img
          src="/demo/showcase/tth-birthday.webp"
          alt="Handwritten birthday wish with an ink birthday cake sketch on cream cotton stationery"
          width={640}
          height={400}
          loading="lazy"
          decoding="async"
        />
      </div>
    ),
  },
  {
    title: 'Thank-you notes',
    text: 'Thank a teacher, a host or a whole team without the hand cramp.',
    formats: 'PNG · Share link',
    preview: (
      <div className="use-card-art">
        <img
          src="/demo/showcase/tth-thankyou.webp"
          alt="Thank-you letter written in Clara cursive with a green flower sketch on warm parchment"
          width={640}
          height={400}
          loading="lazy"
          decoding="async"
        />
      </div>
    ),
  },
  {
    title: 'Cricut and pen plotters',
    text: 'Export single-line SVG so your machine draws the letter with a real pen.',
    formats: 'Single-line SVG',
    preview: (
      <div className="use-card-art">
        <img
          src="/demo/showcase/tth-plotter.webp"
          alt="Single-line cursive SVG layout with registration marks for Cricut and AxiDraw plotters"
          width={640}
          height={400}
          loading="lazy"
          decoding="async"
        />
      </div>
    ),
  },
  {
    title: 'Classroom worksheets',
    text: 'Make tracing sheets and labeled drawings in neat, friendly handwriting.',
    formats: 'PDF · A4 / Letter',
    preview: (
      <div className="use-card-art">
        <img
          src="/demo/showcase/tth-notes.webp"
          alt="Handwritten study notes and a red apple sketch on ruled notebook paper"
          width={640}
          height={400}
          loading="lazy"
          decoding="async"
        />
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
      <section ref={ref} id="guide" className="guide" aria-labelledby="guide-use-cases">
        <div className="guide-strip" aria-hidden="true">
          <span className="guide-strip-pill">
            Guide &amp; FAQ
            <ArrowDown size={14} strokeWidth={2} />
          </span>
        </div>

        <div className="guide-block guide-block-wide">
          <RevealTitle id="guide-use-cases" text="What people make with it" mark="make" />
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
                <strong>tackii</strong> is built to convert typed words into genuine pen-stroke movement, so notes,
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
                  <span>No sign-up and no server uploads. Your typed text and documents stay on your device.</span>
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

      </section>
      <SiteFooter />
    </>
  )
})
