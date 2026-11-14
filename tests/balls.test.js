const test = require('node:test');
const assert = require('node:assert/strict');
const E = require('../js/engines/balls.js');

// Small seeded generator so the gas preset is repeatable.
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

test('kinetic energy is conserved with restitution 1 (gas, closed walls, 20 s)', () => {
  const world = E.createWorld({ W: 800, H: 500 });
  world.balls = E.preset(world, 'gas', mulberry32(42));
  assert.equal(world.e, 1); assert.equal(world.ew, 1); assert.equal(world.drag, 0); assert.equal(world.g, 0);
  const E0 = E.energy(world.balls);
  for (let i = 0; i < 20 * 60; i++) E.advance(world, 1 / 60);
  assert.ok(world.collisions > 100, `expected plenty of collisions, got ${world.collisions}`);
  const rel = Math.abs(E.energy(world.balls) - E0) / E0;
  assert.ok(rel < 1e-9, `relative energy change ${rel}`);
});

for (const fps of [30, 60, 144]) {
  test(`heavy vs light (100:1) gives exactly 31 collisions at ${fps} fps`, () => {
    const world = E.createWorld({ W: 800, H: 500 });
    world.balls = E.preset(world, 'massive');
    for (let i = 0; i < 120 * fps && world.balls.length; i++) E.advance(world, 1 / fps);
    assert.equal(world.balls.length, 0, 'both balls should have escaped');
    assert.equal(world.collisions + world.wallHits, 31, `${world.collisions} ball + ${world.wallHits} wall`);
  });
}
