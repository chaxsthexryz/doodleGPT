// Self-check: nothing people write may reach analytics. Run: npx tsx src/utils/analytics.check.ts
import { cleanProps } from './analytics'

const out = cleanProps({
  $current_url: 'https://tackii.com/text-to-handwriting/?text=Dear+Ana#letter=z.abc',
  $referrer: 'https://tackii.com/cursive-generator/?text=Dear+Ana',
  title: 'Dear Ana | tackii',
  utm_source: 'tiktok',
  $set_once: { $initial_current_url: 'https://tackii.com/#text=Dear+Ana', $initial_utm_source: 'tiktok' },
})
const json = JSON.stringify(out)
if (/Dear|letter=|text=/.test(json)) throw new Error(`writing leaked: ${json}`)
if (out.$current_url !== 'https://tackii.com/text-to-handwriting/' || out.utm_source !== 'tiktok') throw new Error(json)
if (!json.includes('"$initial_utm_source":"tiktok"')) throw new Error(json)
console.log('analytics.check: all assertions passed')
