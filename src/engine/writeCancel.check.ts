// @ts-ignore run with tsx; the app build has no node types
import { readFileSync } from 'node:fs'
import { Pen } from './drawEngine'

// A cancelled job must stop inside a long word, not after it.
const pen = await Pen.create(new Uint8Array(readFileSync('public/models/hand.npz')))
let asked = 0
let items = 0
for await (const _ of pen.writeLines('a'.repeat(400), 'sam', 0.3, 1, 3, () => ++asked > 2)) items++
if (items !== 0 || asked !== 3) throw new Error(`stop ignored: ${items} items, ${asked} asks`)
console.log('writeCancel.check: all assertions passed')
