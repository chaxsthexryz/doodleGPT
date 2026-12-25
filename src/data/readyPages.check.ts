// Self-check for the ready-made pages of Wet Ink: every hand, pen, paper and preview they name exists.
// Run: npx tsx src/data/readyPages.check.ts
// @ts-expect-error This project has no Node types.
import { existsSync } from 'node:fs'
import { WET_NIB_PRESETS } from '../utils/wetInkPresets'
import { TEXT_FONTS } from '../utils/textFonts'
import { LEARNED_HANDS } from '../vendor/wet-ink/hand/learned-hands.js'
import { PAPER_PRESETS } from '../vendor/wet-ink/presets/paper-presets.js'
import { madeRowHtml } from '../components/site/madePictures'
import { READY_PAGES } from './readyPages'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`readyPages.check failed: ${msg}`)
}

assert(new Set(READY_PAGES.map((p) => p.id)).size === READY_PAGES.length, 'ids are unique')
for (const p of READY_PAGES) {
  assert(existsSync(`public/art/ready/${p.id}.webp`), `${p.id} has a preview`)
  assert(p.paper !== 'photo' || existsSync(`public/art/ready/${p.id}-photo.jpg`), `${p.id} has its photo`)
  assert(p.paper === 'photo' || /^#[0-9a-f]{6}$/.test(p.paper) || PAPER_PRESETS.some((x: { name: string }) => x.name === p.paper), `${p.id} names a real paper`)
  for (const t of [p.main, ...p.texts]) {
    assert(t.hand === 'own' || t.hand in LEARNED_HANDS, `${p.id}: hand ${t.hand}`)
    assert(WET_NIB_PRESETS.some((n) => n.id === t.nib), `${p.id}: pen ${t.nib}`)
    assert(t.text.trim() && !t.text.includes('\u2014'), `${p.id}: words`)
  }
  for (const t of p.fonts ?? []) {
    assert(TEXT_FONTS.some((f) => f.id === t.font && !f.hidden), `${p.id}: font ${t.font}`)
    assert(t.text.trim() && !t.text.includes('\u2014'), `${p.id}: words`)
  }
  for (const it of [...p.texts, ...(p.fonts ?? []), ...p.doodles]) assert(it.x > 0 && it.x < 100 && it.y > 0 && it.y < 100, `${p.id}: everything is on the page`)
}

for (const [, id] of madeRowHtml().matchAll(/src="[^"]*\/([\w-]+)\.webp"/g)) assert(READY_PAGES.some((p) => p.id === id), `${id} in the row under Wet Ink opens a template`)

console.log('readyPages.check: all assertions passed')
