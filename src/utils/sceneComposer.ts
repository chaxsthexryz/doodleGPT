export type SceneRelation =
  | 'headwear'
  | 'neckwear'
  | 'holding_above'
  | 'holding_balloon'
  | 'holding_side'
  | 'on_top'
  | 'under'
  | 'inside'
  | 'beside'

export interface SceneSpec {
  subject: string
  prop: string
  relation: SceneRelation
}

const EYEWEAR_RE = /^(?:a\s+|an\s+|pair\s+of\s+)?(?:glasses|sunglasses|eyeglasses|spectacles|goggles|monocle)$/i
const HEADWEAR_RE = /\b(?:hat|top hat|crown|cap|beanie|helmet|halo|beret|party hat|wizard hat|witch hat|chef hat|tiara|headband|bow)\b/i
const NECKWEAR_RE = /\b(?:scarf|bowtie|bow tie|necktie|tie|necklace|collar)\b/i
const UMBRELLA_RE = /\b(?:umbrella|parasol)\b/i
const BALLOON_RE = /\bballoon\b/i
const HANDHELD_RE = /\b(?:flower|rose|tulip|cup|coffee|tea|mug|book|guitar|sword|cake|flag|candle|lantern|heart|star|ice cream|apple|wand|umbrella|balloon|present|gift|basket|bag)\b/i
const CONTAINER_RE = /\b(?:teacup|cup|mug|box|basket|pot|bowl|bucket|pocket|boot|shoe|boat|tub|cloud|nest|sock|stocking)\b/i

function cleanPhrase(raw: string): string {
  return raw
    .trim()
    .replace(/^[,.\-!?;:]+|[,.\-!?;:]+$/g, '')
    .replace(/\s+/g, ' ')
}

function wordCount(s: string): number {
  return s ? s.split(' ').length : 0
}

function withArticle(phrase: string): string {
  const s = cleanPhrase(phrase)
  if (!s) return s
  if (/^(?:a|an|the|two|three|some)\s+/i.test(s)) return s
  if (/^[aeiou]/i.test(s)) return `an ${s}`
  return `a ${s}`
}

function isValidPart(phrase: string): boolean {
  const n = wordCount(phrase)
  return n >= 1 && n <= 4 && /[a-z]/i.test(phrase)
}

/**
 * Parses a natural 2-object prompt (e.g. "a bear holding an umbrella", "a ghost sitting on a crescent moon")
 * into two clean single-object prompts and a geometric spatial layout relation.
 * Returns null for single objects or eyewear prompts where native single-shot generation is stronger.
 */
export function parseScenePrompt(raw: string): SceneSpec | null {
  const clean = cleanPhrase(raw.toLowerCase())
  if (!clean || wordCount(clean) > 12) return null

  // Native v9 draws eyewear integrated on faces better than floating prop composition
  const wearMatch = clean.match(/^(.+?)\s+(?:wearing|in a|with a|with)\s+(.+)$/)
  if (wearMatch) {
    const subj = cleanPhrase(wearMatch[1])
    const prop = cleanPhrase(wearMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    if (EYEWEAR_RE.test(prop)) return null

    if (HEADWEAR_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'headwear' }
    }
    if (NECKWEAR_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'neckwear' }
    }
    if (UMBRELLA_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_above' }
    }
    if (BALLOON_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_balloon' }
    }
    if (HANDHELD_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_side' }
    }
    return null
  }

  const holdMatch = clean.match(/^(.+?)\s+(?:holding|carrying)\s+(.+)$/)
  if (holdMatch) {
    const subj = cleanPhrase(holdMatch[1])
    const prop = cleanPhrase(holdMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    if (UMBRELLA_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_above' }
    }
    if (BALLOON_RE.test(prop)) {
      return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_balloon' }
    }
    return { subject: withArticle(subj), prop: withArticle(prop), relation: 'holding_side' }
  }

  const onTopMatch = clean.match(/^(.+?)\s+(?:sitting on|standing on|sleeping on|riding|perched on|on top of|on)\s+(.+)$/)
  if (onTopMatch) {
    const subj = cleanPhrase(onTopMatch[1])
    const prop = cleanPhrase(onTopMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    return { subject: withArticle(subj), prop: withArticle(prop), relation: 'on_top' }
  }

  const underMatch = clean.match(/^(.+?)\s+(?:underneath|under|beneath|below)\s+(.+)$/)
  if (underMatch) {
    const subj = cleanPhrase(underMatch[1])
    const prop = cleanPhrase(underMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    return { subject: withArticle(subj), prop: withArticle(prop), relation: 'under' }
  }

  const insideMatch = clean.match(/^(.+?)\s+(?:peeking out of|sitting in|inside|in)\s+(.+)$/)
  if (insideMatch) {
    const subj = cleanPhrase(insideMatch[1])
    const prop = cleanPhrase(insideMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    if (!CONTAINER_RE.test(prop)) return null
    return { subject: withArticle(subj), prop: withArticle(prop), relation: 'inside' }
  }

  const besideMatch = clean.match(/^(.+?)\s+(?:next to|beside)\s+(.+)$/)
  if (besideMatch) {
    const subj = cleanPhrase(besideMatch[1])
    const prop = cleanPhrase(besideMatch[2])
    if (!isValidPart(subj) || !isValidPart(prop)) return null
    return { subject: withArticle(subj), prop: withArticle(prop), relation: 'beside' }
  }

  return null
}

function getBounds(pts: Float32Array): [number, number, number, number] {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (let i = 0; i < pts.length; i += 3) {
    if (pts[i + 2] !== 1) continue
    const x = pts[i]
    const y = pts[i + 1]
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  if (!Number.isFinite(minX)) {
    for (let i = 0; i < pts.length; i += 3) {
      const x = pts[i]
      const y = pts[i + 1]
      if (x < minX) minX = x
      if (y < minY) minY = y
      if (x > maxX) maxX = x
      if (y > maxY) maxY = y
    }
  }
  return [minX, minY, maxX, maxY]
}

function fitIntoBox(
  pts: Float32Array,
  tx0: number,
  ty0: number,
  tx1: number,
  ty1: number,
  alignY: 'center' | 'bottom' | 'top' = 'center'
): Float32Array {
  if (!pts.length) return pts
  const [minX, minY, maxX, maxY] = getBounds(pts)
  if (!Number.isFinite(minX)) return pts

  const sw = Math.max(maxX - minX, 1e-4)
  const sh = Math.max(maxY - minY, 1e-4)
  const tw = Math.max(tx1 - tx0, 1e-4)
  const th = Math.max(ty1 - ty0, 1e-4)
  const scale = Math.min(tw / sw, th / sh)
  const nw = sw * scale
  const nh = sh * scale
  const ox = tx0 + (tw - nw) * 0.5
  const oy =
    alignY === 'top'
      ? ty0
      : alignY === 'bottom'
        ? ty1 - nh
        : ty0 + (th - nh) * 0.5

  const out = new Float32Array(pts.length)
  for (let i = 0; i < pts.length; i += 3) {
    out[i] = ox + (pts[i] - minX) * scale
    out[i + 1] = oy + (pts[i + 1] - minY) * scale
    out[i + 2] = pts[i + 2]
  }
  return out
}

function makeStroke(points: Array<[number, number]>): Float32Array {
  if (!points.length) return new Float32Array(0)
  const out = new Float32Array((points.length + 1) * 3)
  for (let i = 0; i < points.length; i++) {
    out[3 * i] = points[i][0]
    out[3 * i + 1] = points[i][1]
    out[3 * i + 2] = 1
  }
  const last = points[points.length - 1]
  out[3 * points.length] = last[0]
  out[3 * points.length + 1] = last[1]
  out[3 * points.length + 2] = 0
  return out
}

function concatClouds(clouds: Float32Array[]): Float32Array {
  let totalLen = 0
  for (const c of clouds) totalLen += c.length
  const out = new Float32Array(totalLen)
  let offset = 0
  for (const c of clouds) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

function recenterCloud(pts: Float32Array, targetLimit = 0.50): Float32Array {
  if (!pts.length) return pts
  const [minX, minY, maxX, maxY] = getBounds(pts)
  if (!Number.isFinite(minX)) return pts
  const sw = Math.max(maxX - minX, 1e-4)
  const sh = Math.max(maxY - minY, 1e-4)
  const maxSpan = Math.max(sw, sh)
  const desiredSpan = targetLimit * 2
  const scale = maxSpan > desiredSpan ? desiredSpan / maxSpan : 1
  const cx = (minX + maxX) * 0.5
  const cy = (minY + maxY) * 0.5
  const out = new Float32Array(pts.length)
  for (let i = 0; i < pts.length; i += 3) {
    out[i] = (pts[i] - cx) * scale
    out[i + 1] = (pts[i + 1] - cy) * scale
    out[i + 2] = pts[i + 2]
  }
  return out
}

/**
 * Combines two generated `[x, y, pen]` stroke clouds into one centered Tackii canvas cloud
 * using relation-specific bounding boxes.
 */
export function composePointClouds(
  subjectPts: Float32Array,
  propPts: Float32Array,
  relation: SceneRelation
): Float32Array {
  if (!subjectPts.length) return propPts
  if (!propPts.length) return subjectPts

  let subjFit: Float32Array
  let propFit: Float32Array
  const extras: Float32Array[] = []

  switch (relation) {
    case 'headwear': {
      subjFit = fitIntoBox(subjectPts, -0.42, -0.18, 0.42, 0.48, 'bottom')
      const [sMinX, sMinY, sMaxX, sMaxY] = getBounds(subjFit)
      const sH = Math.max(sMaxY - sMinY, 0.1)
      const sCx = (sMinX + sMaxX) * 0.5
      const hatW = 0.44
      const hatBottom = sMinY + sH * 0.10
      const hatTop = Math.max(-0.54, hatBottom - 0.34)
      propFit = fitIntoBox(propPts, sCx - hatW * 0.5, hatTop, sCx + hatW * 0.5, hatBottom, 'bottom')
      break
    }

    case 'neckwear': {
      subjFit = fitIntoBox(subjectPts, -0.44, -0.44, 0.44, 0.46, 'center')
      const [sMinX, sMinY, sMaxX, sMaxY] = getBounds(subjFit)
      const sH = Math.max(sMaxY - sMinY, 0.1)
      const sCx = (sMinX + sMaxX) * 0.5
      const neckY = sMinY + sH * 0.48
      propFit = fitIntoBox(propPts, sCx - 0.17, neckY - 0.11, sCx + 0.17, neckY + 0.11, 'center')
      break
    }

    case 'holding_above': {
      propFit = fitIntoBox(propPts, -0.46, -0.50, 0.46, 0.04, 'bottom')
      subjFit = fitIntoBox(subjectPts, -0.30, -0.04, 0.30, 0.48, 'top')
      break
    }

    case 'holding_balloon': {
      subjFit = fitIntoBox(subjectPts, -0.46, -0.06, 0.14, 0.48, 'bottom')
      propFit = fitIntoBox(propPts, 0.08, -0.50, 0.48, -0.06, 'center')
      const [bMinX, , bMaxX, bMaxY] = getBounds(propFit)
      const [sMinX, sMinY, sMaxX, sMaxY] = getBounds(subjFit)
      const bx = (bMinX + bMaxX) * 0.5
      const by = bMaxY
      const sx = sMinX + (sMaxX - sMinX) * 0.85
      const sy = sMinY + (sMaxY - sMinY) * 0.42
      const mx = (bx + sx) * 0.5 + 0.03
      const my = (by + sy) * 0.5
      extras.push(
        makeStroke([
          [bx, by],
          [mx, (by + my) * 0.5],
          [mx - 0.015, (my + sy) * 0.5],
          [sx, sy],
        ])
      )
      break
    }

    case 'holding_side': {
      subjFit = fitIntoBox(subjectPts, -0.48, -0.36, 0.14, 0.46, 'bottom')
      propFit = fitIntoBox(propPts, 0.06, -0.18, 0.48, 0.42, 'bottom')
      break
    }

    case 'on_top': {
      propFit = fitIntoBox(propPts, -0.48, 0.02, 0.48, 0.48, 'bottom')
      const [pMinX, pMinY, pMaxX] = getBounds(propFit)
      const pCx = (pMinX + pMaxX) * 0.5
      const baseTop = pMinY + 0.06
      subjFit = fitIntoBox(subjectPts, pCx - 0.32, -0.48, pCx + 0.32, Math.max(-0.10, baseTop), 'bottom')
      break
    }

    case 'under': {
      propFit = fitIntoBox(propPts, -0.48, -0.50, 0.48, 0.12, 'bottom')
      subjFit = fitIntoBox(subjectPts, -0.24, 0.04, 0.24, 0.48, 'bottom')
      break
    }

    case 'inside': {
      propFit = fitIntoBox(propPts, -0.44, -0.02, 0.44, 0.48, 'bottom')
      const [pMinX, pMinY, pMaxX] = getBounds(propFit)
      const pCx = (pMinX + pMaxX) * 0.5
      subjFit = fitIntoBox(subjectPts, pCx - 0.30, -0.46, pCx + 0.30, Math.max(-0.10, pMinY + 0.12), 'bottom')
      break
    }

    case 'beside':
    default: {
      subjFit = fitIntoBox(subjectPts, -0.48, -0.36, -0.02, 0.44, 'bottom')
      propFit = fitIntoBox(propPts, 0.02, -0.36, 0.48, 0.44, 'bottom')
      break
    }
  }

  return recenterCloud(concatClouds([propFit, subjFit, ...extras]), 0.50)
}
