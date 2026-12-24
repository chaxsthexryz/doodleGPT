/*
 * The example pictures (public/art/made/<id>.webp, 520 px high) on the home page and under Wet Ink,
 * as plain HTML that siteChrome.ts puts into the pages at build time. We made them, so never call them customer work.
 */

type Picture = [id: string, width: number, alt: string]

/** Two rows of about the same length, wide enough to fill a 2560 px screen. */
const ROWS: Picture[][] = [
  [
    ['everyday-coffee', 292, 'Good Morning poster with a coffee cup in an arch and coffee first in orange ink'],
    ['everyday-rain', 924, 'Rainy day banner with a line-drawn yellow umbrella and rain'],
    ['everyday-dog', 416, 'Blue dog poster with a drawn crown and glasses'],
    ['everyday-book', 520, 'Quiet hour picture with an open book, a drawn moon and a paper plane'],
    ['everyday-train', 924, 'Almost Home train ticket with save me a plate in handwriting'],
    ['everyday-bread', 416, 'Fresh Bread bakery poster with drawn wheat and come hungry in brown ink'],
    ['everyday-pasta', 520, 'Pasta Night card with a drawn noodle around the plate'],
    ['travel-kyoto', 924, 'Kyoto travel film cover with white lettering'],
    ['everyday-bike', 292, 'Out for a ride story with a red line-drawn bicycle'],
    ['garden-party', 416, 'Garden party invitation with handwriting'],
  ],
  [
    ['everyday-flowers', 292, 'Bring Flowers Home story with a thin frame that turns into flowers'],
    ['everyday-record', 924, 'One More Song cover with a record, music notes and turn it up in ink'],
    ['everyday-plant', 416, 'Grow Slow poster with a smiling plant pot and a drawn watering can'],
    ['everyday-cat', 520, 'Do Not Disturb picture of a sleeping cat with nap in progress in white ink'],
    ['everyday-morning', 924, 'Slow Morning card with a taped photo and a drawn sun'],
    ['everyday-market', 416, 'Market Day poster with a basket of vegetables under a striped awning'],
    ['everyday-sofa', 520, 'Stay in picture with a sofa, a blanket and a drawn lamp'],
    ['travel-rome', 924, 'Rome travel cover with calligraphy'],
    ['summer-sea', 292, 'Summer story by the sea with handwriting'],
    ['quote-forest', 520, 'Forest quote in white calligraphy'],
  ],
]

const img = ([id, width]: Picture, alt: string) =>
  `<img src="/art/made/${id}.webp" alt="${alt}" width="${width}" height="520" loading="lazy" decoding="async" style="--r:${(width / 520).toFixed(3)}" />`

/** Every picture once, in rows that fill the width. */
export const madeWallHtml = () =>
  `<div class="made-wall">${ROWS[0].flatMap((p, i) => [p, ROWS[1][i]]).map((p) => img(p, p[2])).join('')}</div>`

/** Two rows that drift past each other. Each holds its pictures twice so the loop has no seam. The link in the heading is the one for keyboards and screen readers. */
export const madeStripHtml = () =>
  `<a class="made-strip" href="/wet-ink/" tabindex="-1" aria-hidden="true">${ROWS.map(
    (row) => `<span class="made-row"><span class="made-track">${[...row, ...row].map((p) => img(p, '')).join('')}</span></span>`
  ).join('')}</a>`
