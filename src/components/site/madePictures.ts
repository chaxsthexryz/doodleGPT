/*
 * The example pictures on the home page and under Wet Ink (public/art/made/<id>.webp, 520 px high) and the pages under
 * Text to Handwriting (public/art/letters/<id>.webp, 760 px high, made with tools/ready-art/letters.mjs),
 * as plain HTML that siteChrome.ts puts into the pages at build time. We made them, so never call them customer work.
 */

type Picture = [id: string, width: number, alt: string]

/** The home page shows ten per row, which fills a 2560 px screen. */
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

/** Written and drawn in the Text to Handwriting editor. */
const LETTERS: Picture[] = [
  ['poem', 592, 'Handwritten poem about the moon with a drawn moon and a sleeping cat on a newspaper'],
  ['recipe', 585, 'Handwritten lemon cake recipe with a taped photo and drawings of a lemon, a whisk and a bowl'],
  ['letter', 585, 'Handwritten letter to an old pal with drawn tulips, an envelope and a wax seal'],
  ['postcard', 1140, 'Handwritten postcard from the sea with a lighthouse photo, a drawn sailboat and a shell'],
  ['birthday', 585, 'Happy Birthday card in crayon with a cake, balloons and a gift'],
  ['notes', 585, 'Handwritten class notes on lined paper about how a leaf makes food, with labels and arrows'],
  ['thanks', 950, 'Handwritten thank you card with a drawn bouquet on a linen table'],
  ['journal', 585, 'Nature journal in pencil with pressed flowers, a butterfly, mushrooms and a snail'],
]

/** Phones take the 360 px high copy unless the screen is very sharp. Heights as in .made-track img (pages.css). */
const smaller = (id: string, r: number) =>
  ` srcset="/art/made/${id}-360.webp ${Math.round(r * 360)}w, /art/made/${id}.webp ${Math.round(r * 520)}w" sizes="(max-width: 767px) ${Math.round(r * 180)}px, ${Math.round(r * 250)}px"`

/** Each row holds its pictures twice so the loop has no seam; only the first copy has descriptions. */
const row = (pictures: Picture[], folder = 'made', height = 520) => {
  const img = ([id, width]: Picture, alt: string) =>
    `<img src="/art/${folder}/${id}.webp"${folder === 'made' ? smaller(id, width / height) : ''} alt="${alt}" width="${width}" height="${height}" loading="lazy" decoding="async" style="--r:${(width / height).toFixed(3)}" />`
  return `<div class="made-row"><div class="made-track">${pictures.map((p) => img(p, p[2])).join('')}${pictures.map((p) => img(p, '')).join('')}</div></div>`
}

/** Two rows that drift past each other. */
export const madeStripHtml = () => `<div class="made-strip">${row(PICTURES.slice(0, 10))}${row(PICTURES.slice(10))}</div>`

/** Under Wet Ink: one row that moves from left to right. A click opens the picture's template (ReadyPageGallery), and the wildflowers have none. */
export const madeRowHtml = () => `<div class="made-strip is-one is-templates">${row(PICTURES.filter(([id]) => id !== 'thanks-wildflowers'))}</div>`

/** The example pages in one row that moves from left to right. */
export const letterRowHtml = () => `<div class="made-strip is-one is-tall">${row(LETTERS, 'letters', 760)}</div>`
