/*
 * The example pictures (public/art/made/<id>.webp, 520 px high) on the home page and under Wet Ink,
 * as plain HTML that siteChrome.ts puts into the pages at build time. We made them, so never call them customer work.
 */

type Picture = [id: string, width: number, alt: string]

/**
 * In the order of the wall: its rows are 4, 4, 5, 4 and 3 pictures of about the same total width (check that when you change the list).
 * The strip shows ten per row, which fills a 2560 px screen.
 */
const PICTURES: Picture[] = [
  ['everyday-train', 924, 'Almost Home train ticket with save me a plate in handwriting'],
  ['everyday-book', 520, 'Quiet hour picture with an open book, a drawn moon and a paper plane'],
  ['everyday-dog', 416, 'Blue dog poster with a drawn crown and glasses'],
  ['everyday-flowers', 292, 'Bring Flowers Home story with a thin frame that turns into flowers'],
  ['thanks-wildflowers', 416, 'Thank you card with calligraphy inside a wreath of wildflowers'],
  ['everyday-sofa', 520, 'Stay in picture with a sofa, a blanket and a drawn lamp'],
  ['summer-sea', 292, 'Hello Summer story by the sea with handwriting'],
  ['travel-kyoto', 924, 'Kyoto travel video cover with four slow days in written by hand'],
  ['birthday-balloons', 416, 'Happy birthday card in white calligraphy over hot air balloons'],
  ['everyday-pasta', 520, 'Pasta Night card with a drawn noodle around the plate'],
  ['garden-party', 416, 'Garden party invitation over yellow flowers'],
  ['everyday-plant', 416, 'Grow Slow poster with a smiling plant pot and a drawn watering can'],
  ['birthday-confetti', 416, 'Happy birthday card in white calligraphy over confetti'],
  ['christmas-stars', 924, 'Merry Christmas card in white calligraphy on red with silver stars'],
  ['everyday-cat', 520, 'Do Not Disturb picture of a sleeping cat with nap in progress in white ink'],
  ['get-well-sunflowers', 416, 'Get well soon card in white calligraphy over sunflowers'],
  ['everyday-market', 416, 'Market Day poster with a basket of vegetables under a striped awning'],
  ['quote-forest', 520, 'Take it slow quote with handwriting over a forest'],
  ['thanks-flowers', 416, 'Thank you card in white calligraphy with white roses'],
  ['travel-rome', 924, 'Ciao Roma travel cover with wish you were here in handwriting'],
]

const img = ([id, width]: Picture, alt: string) =>
  `<img src="/art/made/${id}.webp" alt="${alt}" width="${width}" height="520" loading="lazy" decoding="async" style="--r:${(width / 520).toFixed(3)}" />`

/** Every picture once, in rows that fill the width. */
export const madeWallHtml = () =>
  `<div class="made-wall">${PICTURES.map((p) => img(p, p[2])).join('')}</div>`

/** Two rows that drift past each other. Each holds its pictures twice so the loop has no seam. The link in the heading is the one for keyboards and screen readers. */
export const madeStripHtml = () =>
  `<a class="made-strip" href="/wet-ink/" tabindex="-1" aria-hidden="true">${[PICTURES.slice(0, 10), PICTURES.slice(10)].map(
    (row) => `<span class="made-row"><span class="made-track">${[...row, ...row].map((p) => img(p, '')).join('')}</span></span>`
  ).join('')}</a>`
