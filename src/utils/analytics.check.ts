// Self-check: nothing people write may reach analytics. Run: npx tsx src/utils/analytics.check.ts
import { cleanException, cleanProps } from './analytics'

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

const frame = (filename: string) => ({ filename, function: 'draw', lineno: 1, colno: 2, context_line: 'Dear Ana', pre_context: ['Dear Ana'] })
const report = (value: string, filename = 'https://tackii.com/assets/main-abc.js?v=1') => ({
  $exception_list: [{ type: 'Error', value, stacktrace: { type: 'raw', frames: [frame(filename)] } }],
  $exception_steps: [{ $message: 'Dear Ana' }],
})
const sent = new Set<string>()
const clean = (value: string, filename?: string) => cleanException(report(value, filename), sent)
const text = JSON.stringify([
  clean(`Unexpected token 'D', "Dear Ana, "hi"... is not valid JSON`),
  clean(`Can't open 'Dear Ana's letter.png'`),
  clean('Failed at https://tackii.com/cursive-generator/?text=Dear+Ana#letter=z.abc'),
  clean('Bad link #letter=z.DearAna'),
  clean('Cannot load blob:https://tackii.com/1234-Dear and data:text/plain,Dear Ana'),
  clean(`Unterminated "Dear Ana`),
])
if (/Dear|Ana|letter=|text=|1234|\?v=|context/.test(text)) throw new Error(`writing leaked: ${text}`)
if (!text.includes('https://tackii.com/assets/main-abc.js') || !text.includes('"lineno":1,"colno":2')) throw new Error(text)
if ((sent.size as number) !== 6) throw new Error(`expected 6 reports: ${sent.size}`)
if (clean('Bad link #letter=z.DearAna')) throw new Error('repeat was sent twice')
if (clean('boom', 'chrome-extension://abc/content.js')) throw new Error('extension error was sent')
if (clean('boom', 'https://www.googletagmanager.com/gtm.js')) throw new Error('tag manager error was sent')
if (clean('ResizeObserver loop completed with undelivered notifications.')) throw new Error('ResizeObserver was sent')
if ((clean('x'.repeat(500)) as { $exception_list: { value: string }[] }).$exception_list[0].value.length !== 200) throw new Error('not cut')
for (let i = 0; i < 20; i++) clean(`boom ${i}`)
if (sent.size !== 10) throw new Error(`flood not stopped: ${sent.size}`)
if (!cleanException({ ...report('worker died', ''), error_name: 'engine_worker' }, new Set())) throw new Error('caught failure dropped')
console.log('analytics.check: all assertions passed')
