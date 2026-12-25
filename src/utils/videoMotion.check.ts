import { bend, fontTrace, penTrace } from './videoMotion'

const ok = (cond: boolean, what: string) => {
  if (!cond) throw new Error(what)
}
const near = (a: number, b: number) => Math.abs(a - b) < 1e-5

// A flat pen line from (10, 5) to (20, 5) and a dip to y = 0, in a picture 112 x 62 with 6 px around the ink.
const plan = { x: [10, 20, 15], y: [5, 5, 0], height: [0, 0, 0], duration: 1, highlightFrom: 0 }
const pen = penTrace(plan, 0, 112, 62)
ok(near(pen.x[0], 6 / 112) && near(pen.x[1], 106 / 112), 'the ink ends 6 px before the sides')
ok(near(pen.y[0], 6 / 62) && near(pen.y[2], 56 / 62), 'the plan counts up, a picture counts down')

const font = fontTrace('Two\nlines', 200, 100, 0)
ok(font.height[0] === 1 && font.height[60] === 1 && font.height[61] === 0, 'the pen lifts between lines')
ok(near(font.y[0], 0.25) && near(font.y[119], 0.75) && font.x[119] === 1, 'every line is uncovered to its end')

for (let beat = 0; beat < 40; beat++) {
  const by = bend(beat, 1920)
  for (let at = 0; at < 1920; at += 7) ok(Math.hypot(by.x(at), by.y(at)) < 3.7, 'the wiggle stays small')
}
ok(bend(1, 1920).x(100) !== bend(2, 1920).x(100) && near(bend(3, 960).x(50) * 2, bend(3, 1920).x(100)), 'it changes every beat and scales with the page')
console.log('videoMotion.check: all assertions passed')
