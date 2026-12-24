import { planSeconds, penMoves, takeSeconds, type InkTake } from './penMoves'

// Half a second of a flat line whose middle is written with the pen lifted, then one stroke drawn by hand.
const n = 260
const plan = {
  x: Float32Array.from({ length: n }, (_, i) => i),
  y: new Float32Array(n),
  height: Float32Array.from({ length: n }, (_, i) => (i > 100 && i < 150 ? 1 : 0)),
  pressure: new Float32Array(n).fill(0.5),
  turn: new Float32Array(n),
  duration: 0.5,
  highlightFrom: 0,
}
const own = { tremor: 0 }
const segments = [0, 1].map((k) => ({ at: k, seconds: 0.1, from: { x: k, y: 0 }, to: { x: k + 1, y: 0 }, pressure: 0.4, turn: 0 }))
const take: InkTake = { plan, settings: { tremor: 0 }, seed: 1, strokes: [{ start: 0, settings: own, segments }] }

const moves = [...penMoves(take)]
const ok = (cond: boolean, what: string) => {
  if (!cond) throw new Error(what)
}
ok(planSeconds(plan) === 0.5, 'plan length')
ok(Math.abs(moves.reduce((s, m) => s + m.seconds, 0) - takeSeconds(take)) < 1e-6, 'moves add up to the clip length')
ok(moves.slice(0, 100).every((m) => m.touching) && !moves[120].touching, 'the pen lifts where the plan lifts it')
ok(moves[99].to.x === 100 && moves[249].to.x === 250, 'the words follow the plan to its end')
ok(moves.slice(-2).every((m) => m.touching && m.settings === own), 'hand-drawn strokes come last with their own pen')
ok([...penMoves({ ...take, plan: { ...plan, x: new Float32Array(0), duration: 0 }, strokes: [] })].length === 0, 'nothing to write')
console.log('penMoves.check: all assertions passed')
