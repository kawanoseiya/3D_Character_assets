const assert = require('node:assert/strict')
const {measure} = require('../tools/expression-check.cjs')

const xy = values => values.map(v => [3*v, 4*v])
const split = xy([2, 3, 2, 1, 0, 1, 2])
const a = measure(split, 10, {reference: 4})
const b = measure(split, 10, {reference: 4, loop: true})
assert.equal(a.onset.seconds, 0.2)
assert.deepEqual(b, {
  onset: {start: 0, end: 3, seconds: 0.3, mm: 15},
  offset: {start: 3, end: 6, seconds: 0.3, mm: 15}
})
const left = xy([0, 1, 2, 3, 3, 2, 1, 0])
const right = xy([0, 0, 1, 2, 3, 2, 1, 0])
const l = measure(left, 10, {loop: true})
const r = measure(right, 10, {loop: true})
assert.deepEqual(l, measure(left, 10))
assert.equal(l.offset.start, 4)
assert.equal(r.onset.start - l.onset.start, 1)
assert.deepEqual(measure(xy([0, 0, 0]), 10, {loop: true}), {onset: null, offset: null})
assert.equal(measure(xy([0, 1, 2]), 10).offset, null)
// Equal distances from the reference can still hide a position jump.
assert.throws(() => measure(xy([-1, 0, 1]), 10, {reference: 1, loop: true}), /一致/)
assert.throws(() => measure(xy([0, NaN, 0]), 10), /追跡点/)
assert.throws(() => measure(left, 0))
assert.throws(() => measure(left, 10, {reference: left.length - 1}))
console.log('表情の固定例 OK')
