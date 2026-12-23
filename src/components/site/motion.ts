/* Motion inspired by Motion Brew blur-text (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/blur-text */
/* Motion inspired by Motion Brew annotation-text (MIT, (c) 2026 Md Eftakher) https://motion-brew.com/components/annotation-text */
/*
 * Scroll reveals for the Guide and the content pages. Styles live in styles/pages.css
 * (`.js-motion [data-reveal]`). Text is only hidden once `js-motion` is on <html>, and that
 * class is never added under prefers-reduced-motion, so no-JS and reduced-motion visitors
 * get the finished state.
 */

const REDUCED = '(prefers-reduced-motion: reduce)'

/** Turns the reveal styles on. Returns false when motion should stay off. */
export function enableMotion(): boolean {
  if (matchMedia(REDUCED).matches || typeof IntersectionObserver === 'undefined') return false
  document.documentElement.classList.add('js-motion')
  return true
}

/**
 * Wraps each word of `el` in `<span class="bw" style="--i:n">` for the word-by-word reveal.
 * Element children (e.g. a `.pg-mark`) count as one word.
 */
export function splitWords(el: HTMLElement) {
  let i = 0
  for (const node of [...el.childNodes]) {
    if (node instanceof HTMLElement) {
      node.classList.add('bw')
      node.style.setProperty('--i', String(i++))
    } else if (node.nodeType === Node.TEXT_NODE) {
      const frag = document.createDocumentFragment()
      for (const part of (node.textContent ?? '').split(/(\s+)/)) {
        if (!part) continue
        if (/^\s+$/.test(part)) {
          frag.append(part)
          continue
        }
        const span = document.createElement('span')
        span.className = 'bw'
        span.style.setProperty('--i', String(i++))
        span.textContent = part
        frag.append(span)
      }
      node.replaceWith(frag)
    }
  }
  el.dataset.reveal = 'words'
}

/** Adds `is-in` to every `[data-reveal]` under `root` the first time it scrolls into view. */
export function observeReveal(root: ParentNode): () => void {
  if (!document.documentElement.classList.contains('js-motion')) return () => {}
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue
        e.target.classList.add('is-in')
        io.unobserve(e.target)
      }
    },
    { threshold: 0.4 }
  )
  root.querySelectorAll('[data-reveal]').forEach((el) => io.observe(el))
  return () => io.disconnect()
}

/** Looping clips play while enough of them is on screen: 40%, or data-play-at. With reduced motion they wait for the play button. */
export function playClipsInView() {
  if (matchMedia(REDUCED).matches) return
  const clips = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        const video = e.target as HTMLVideoElement
        if (e.intersectionRatio >= Number(video.dataset.playAt ?? 0.4) - 0.01) video.play().catch(() => {})
        else video.pause()
      }
    },
    { threshold: [0.4, 0.65] }
  )
  document.querySelectorAll('video[loop]').forEach((v) => clips.observe(v))
}
