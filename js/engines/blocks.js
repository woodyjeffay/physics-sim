/* Blocks-and-π engine — no DOM. Loads as a classic <script> (sets Sim.BlocksEngine) or via require() in Node.
 *
 * Galperin's billiard: two blocks on a frictionless line, a wall at x = 0, perfectly elastic.
 * Event-driven: between collisions both blocks move at constant speed, so we jump straight to the
 * next collision instead of time-stepping. That keeps the count exact up to float precision.
 *
 * x1 is the small block's left edge, x2 the big block's left edge, w1 the small block's width.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Sim = root.Sim || {}).BlocksEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PI_DIGITS = '314159265358979';
  const piDigits = n => PI_DIGITS.slice(0, n + 1);     // expected count for mass ratio 100^n

  function create({ n, v0, x1, x2, w1 }) {
    return { m1: 1, m2: Math.pow(100, n), x1, x2, w1, v1: 0, v2: -v0,
             t: 0, count: 0, last: null, done: false, doneT: 0 };
  }

  // Collisions strictly alternate (block, wall, block, …), which also guards against rounding
  // producing a spurious double hit. Returns [dt, kind] or null when no collision remains.
  function nextEvent(st) {
    if (st.last !== 'block' && st.v2 < st.v1) return [Math.max(st.x2 - st.x1 - st.w1, 0) / (st.v1 - st.v2), 'block'];
    if (st.last !== 'wall' && st.v1 < 0) return [Math.max(st.x1, 0) / -st.v1, 'wall'];
    return null;
  }

  function move(st, dt) { st.x1 += st.v1 * dt; st.x2 += st.v2 * dt; st.t += dt; }

  function collide(st, kind) {
    if (kind === 'block') {
      const { m1, m2, v1, v2 } = st;
      st.v1 = ((m1 - m2) * v1 + 2 * m2 * v2) / (m1 + m2);
      st.v2 = ((m2 - m1) * v2 + 2 * m1 * v1) / (m1 + m2);
      st.x2 = Math.max(st.x2, st.x1 + st.w1);
    } else { st.v1 = -st.v1; st.x1 = Math.max(st.x1, 0); }
    st.last = kind; st.count++;
  }

  // Advance by up to `budget` seconds. During dense bursts, cap the events handled per call;
  // simulated time then holds still, which plays the burst in slow motion.
  // onCollide(st) runs after each collision. Returns the number of events handled.
  function advanceBy(st, budget, cap = 60000, onCollide) {
    let events = 0;
    while (true) {
      const ev = st.done ? null : nextEvent(st);
      if (!ev) { if (!st.done) { st.done = true; st.doneT = st.t; } move(st, budget); break; }
      const [dt, kind] = ev;
      if (dt > budget) { move(st, budget); break; }
      move(st, dt); budget -= dt; collide(st, kind);
      if (onCollide) onCollide(st);
      if (++events >= cap) break;
    }
    return events;
  }

  // Run every remaining collision at once (headless use). Returns the final count.
  function runToEnd(st) {
    let ev;
    while (!st.done && (ev = nextEvent(st))) { move(st, ev[0]); collide(st, ev[1]); }
    if (!st.done) { st.done = true; st.doneT = st.t; }
    return st.count;
  }

  return { PI_DIGITS, piDigits, create, nextEvent, move, collide, advanceBy, runToEnd };
});
