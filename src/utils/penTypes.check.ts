// Self-check for pen looks and freehand simplification. Run (no extra deps):
//   npx esbuild src/utils/penTypes.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/pen-check.mjs && node node_modules/.cache/pen-check.mjs
import { pushIfFar, simplifyStroke } from './freehand'
import { mixHex, penLook, penStrokePath, resolvePenType, slicePenStrokes } from './penTypes'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`penTypes.check failed: ${msg}`)
}

// Legacy nibStyle mapping
assert(resolvePenType({}) === 'fountain', 'default is fountain')
assert(resolvePenType({ nibStyle: 'monoline' }) === 'gel', 'monoline maps to gel')
assert(resolvePenType({ nibStyle: 'monoline', penType: 'crayon' }) === 'crayon', 'penType wins')

// Looks
assert(penLook('fountain', 2, '#000000').filled, 'fountain is a filled outline')
assert(!penLook('gel', 2, '#000000').filled && penLook('gel', 2, '#000000').opacity === 1, 'gel is a plain stroke')
assert(penLook('crayon', 2, '#000000').width > 2 && penLook('crayon', 2, '#000000').filterId, 'crayon wider + filtered')
const pencil = penLook('pencil', 2, '#000000')
assert(Math.abs(pencil.width - 1.4) < 1e-9 && pencil.opacity < 1 && pencil.color !== '#000000', 'pencil thin graphite')
assert(mixHex('#000000', '#ffffff', 0.5) === '#808080', 'mixHex midpoint')
assert(mixHex('red', '#ffffff', 0.5) === 'red', 'mixHex passes non-hex through')

// Paths: deterministic jitter, dots, reveal slicing
const line: Array<[number, number]> = [[0, 0], [10, 0], [20, 5], [30, 5]]
assert(penStrokePath(line, 'crayon', 3, 2) === penStrokePath(line, 'crayon', 3, 2), 'jitter is stable')
assert(penStrokePath(line, 'gel', 2).startsWith('M0.00 0.00'), 'gel is unjittered')
assert(penStrokePath([[5, 5]], 'gel', 2).includes('l0.01'), 'single point draws a dot')
assert(penStrokePath(line, 'fountain', 2).endsWith('Z'), 'fountain outline is closed')
const half = slicePenStrokes([line, line], 6, 'gel', 2)
assert(half.paths.length === 2 && half.penTip?.[0] === 10, 'reveal 6 of 8 points stops mid second stroke')
assert(slicePenStrokes([line], 99, 'gel', 2).penTip === null, 'finished strokes have no pen tip')

// Freehand input: min distance + RDP
const flat: number[] = []
pushIfFar(flat, 0, 0)
assert(!pushIfFar(flat, 1, 1), 'points closer than 1.5px are dropped')
for (let x = 2; x <= 100; x += 2) pushIfFar(flat, x, x * 0.5 + (x % 4 ? 0.2 : -0.2))
const simple = simplifyStroke(flat)
assert(simple.length === 4, `near-straight stroke collapses to its endpoints (got ${simple.length / 2} points)`)
assert(simple[0] === 0 && simple[2] === 100, 'endpoints kept')
const corner = simplifyStroke([0, 0, 5, 0, 10, 0, 10, 5, 10, 10])
assert(corner.length === 6 && corner[2] === 10 && corner[3] === 0, 'corner survives simplification')

console.log('penTypes.check: all assertions passed')
