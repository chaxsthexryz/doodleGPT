// Self-check for canvas overlay snap math. Run:
//   npx esbuild src/utils/canvasOverlays.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/canvasoverlays-check.mjs && node node_modules/.cache/canvasoverlays-check.mjs
import { computeCornerResizeSnap, computeEdgeSnap, computeMoveSnap, isTextEntry, regroupCopies, tiltedBox, withGroups, type SelectItem, type SnapBox } from './canvasOverlays'

function assert(cond: unknown, msg: string): void {
  if (!cond) throw new Error(`canvasOverlays.check failed: ${msg}`)
}

const peers: SnapBox[] = [{ left: 20, right: 40, top: 20, bottom: 30, cx: 30, cy: 25 }]

// 1. Move snap hits paper center (50%) and peer right edge (40%)
const centerSnap = computeMoveSnap({ cx: 50.8, cy: 49.1, widthPct: 20, heightPct: 10, peers })
assert(centerSnap.cx === 50 && centerSnap.guideX === 50, `expected cx=50 guideX=50, got ${centerSnap.cx}/${centerSnap.guideX}`)
assert(centerSnap.cy === 50 && centerSnap.guideY === 50, `expected cy=50 guideY=50, got ${centerSnap.cy}/${centerSnap.guideY}`)

// Left edge (cx - width/2 = 30.4) near peer center (30%) without paper-center tie
const edgeToPeer = computeMoveSnap({ cx: 39.4, cy: 80, widthPct: 18, heightPct: 10, peers })
assert(edgeToPeer.cx === 39 && edgeToPeer.guideX === 30, `expected peer center snap cx=39 guideX=30, got ${edgeToPeer.cx}/${edgeToPeer.guideX}`)

// 2. Corner resize snap keeps opposite corner anchored and snaps right edge to 94% margin
const cornerSnap = computeCornerResizeSnap({
  corner: 'se',
  anchorX: 20,
  anchorY: 20,
  rawWidthPct: 73.2,
  aspectRatio: 2,
  stageAspect: 1,
  minW: 6,
  maxW: 95,
  peers,
})
assert(Math.abs(cornerSnap.widthPct - 74) < 1e-6, `expected snapped width 74, got ${cornerSnap.widthPct}`)
assert(cornerSnap.guideX === 94, `expected guideX=94, got ${cornerSnap.guideX}`)
assert(Math.abs(cornerSnap.cx - 57) < 1e-6, `expected anchored cx=57, got ${cornerSnap.cx}`)

// 3. Edge snap aligns horizontal edge to 94% margin
const eSnap = computeEdgeSnap({ edgeX: 93.1, peers })
assert(eSnap.edgeX === 94 && eSnap.guideX === 94, `expected edgeX=94, got ${eSnap.edgeX}`)

// 4. Alt-key disabled skips snapping
const noSnap = computeMoveSnap({ cx: 50.5, cy: 50.5, widthPct: 20, heightPct: 10, peers, disabled: true })
assert(noSnap.cx === 50.5 && noSnap.guideX === null, 'disabled snap must pass through raw coords')

// 5. Groups: picking one member picks them all, and copies form their own group
const at = { left: 0, top: 0, right: 1, bottom: 1 }
const grouped: SelectItem[] = [{ id: 'a', groupId: 'g', ...at }, { id: 'b', ...at }, { id: 'c', groupId: 'g', ...at }]
assert(withGroups(['a'], grouped).join() === 'a,c', 'a grouped item brings its group')
assert(withGroups(['b'], grouped).join() === 'b', 'an ungrouped item stays alone')
const copies = regroupCopies(grouped)
assert(copies[0].groupId === copies[2].groupId && copies[0].groupId !== 'g' && !copies[1].groupId, 'copies get their own group')

// 6. A quarter turn swaps width and height on a 2:1 page (20% wide = 40% of the height)
const turned = tiltedBox(50, 50, 20, 10, 90, 2)
assert(Math.abs(turned.right - turned.left - 5) < 1e-6 && Math.abs(turned.bottom - turned.top - 40) < 1e-6, 'tilted box')

// 7. Sliders, checkboxes and buttons keep the canvas shortcuts; fields you type in do not
const el = (tagName: string, type?: string) => ({ tagName, type }) as unknown as Element
assert(isTextEntry(el('INPUT', 'text')) && isTextEntry(el('TEXTAREA')) && isTextEntry(el('SELECT')), 'typing fields')
assert(!isTextEntry(el('INPUT', 'range')) && !isTextEntry(el('INPUT', 'checkbox')) && !isTextEntry(el('BUTTON')) && !isTextEntry(null), 'other controls')

console.log('canvasOverlays.check ok')
