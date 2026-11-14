const test = require('node:test');
const assert = require('node:assert/strict');
const B = require('../js/engines/blocks.js');

for (let n = 0; n <= 7; n++) {
  test(`mass ratio 100^${n} gives ${B.piDigits(n)} collisions`, () => {
    const st = B.create({ n, v0: 150, x1: 200, x2: 400, w1: 34 });
    assert.equal(String(B.runToEnd(st)), B.piDigits(n));
  });
}

test('frame-by-frame play (capped events per frame) reaches the same count', () => {
  const st = B.create({ n: 3, v0: 150, x1: 200, x2: 400, w1: 34 });
  for (let i = 0; i < 100000 && !st.done; i++) B.advanceBy(st, 1 / 60, 500);
  assert.equal(String(st.count), B.piDigits(3));
});
