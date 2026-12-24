// Self-check for canvas overlay snap math. Run:
//   npx esbuild src/utils/canvasOverlays.check.ts --bundle --platform=node --format=esm --log-level=warning --outfile=node_modules/.cache/canvasoverlays-check.mjs && node node_modules/.cache/canvasoverlays-check.mjs
import { DOODLE_BOX, buildImageInkLayers, computeCornerResizeSnap, computeEdgeSnap, computeMoveSnap, fitDoodleStrokes, isTextEntry, regroupCopies, tiltedBox, withGroups, type SelectItem, type SnapBox } from './canvasOverlays'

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

// 8. A small doodle fills the box without changing shape, a single dot lands in the middle, and layers call it a doodle
const [fitted] = fitDoodleStrokes([[[10, 10], [60, 35]]])
assert(fitted[0].join() === '0,130' && fitted[1].join() === `${DOODLE_BOX},390`, `fitted doodle, got ${fitted.join(' / ')}`)
assert(fitDoodleStrokes([[[7, 7]]])[0][0].join() === '260,260', 'a dot is centred')
const doodleItem = { id: 'd', kind: 'doodle' as const, name: 'a cat', src: '', naturalWidth: 1, naturalHeight: 1, xPct: 50, yPct: 50, widthPct: 20, rotation: 0, opacity: 1, zOrder: 'front' as const }
const [row] = buildImageInkLayers({ images: [doodleItem], selectedId: null, hasInk: false, inkLabel: '', inkHidden: false })
assert(row.kind === 'doodle' && row.label === 'a cat', 'doodle layer row')

console.log('canvasOverlays.check ok')
