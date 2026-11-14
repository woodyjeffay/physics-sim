/* Balls engine — no DOM. Loads as a classic <script> (sets Sim.BallsEngine) or via require() in Node.
 *
 * 2D circle collisions: semi-implicit Euler with adaptive substeps, sort-and-sweep broad phase,
 * impulse resolution with a coefficient of restitution, positional correction weighted by inverse mass.
 *
 * A world is { g, e, ew, drag, speed, walls: {top,right,bottom,left}, W, H, balls: [],
 *              t, collisions, wallHits, escaped }. Extra fields (UI flags, ball trails) are ignored.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Sim = root.Sim || {}).BallsEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const PALETTE = ['#2f5bea', '#e4572e', '#17a398', '#f3a712', '#8e44ad', '#d81b60', '#3d405b', '#6a994e'];
  const SIDES = ['top', 'right', 'bottom', 'left'];
  const MIN_COUNTED_SPEED = 5;   // impacts slower than this (px/s) aren't counted: resting contact

  function createWorld(o = {}) {
    return Object.assign({
      g: 0, e: 1, ew: 1, drag: 0, speed: 1,
      walls: { top: true, right: true, bottom: true, left: true },
      W: 800, H: 500, balls: [], t: 0, collisions: 0, wallHits: 0, escaped: 0,
    }, o);
  }

  function resetCounters(world) { world.t = 0; world.collisions = 0; world.wallHits = 0; world.escaped = 0; }

  let nextId = 1;
  const resetIds = () => { nextId = 1; };
  function makeBall(o) {
    const id = nextId++;
    return Object.assign({ id, x: 100, y: 100, vx: 0, vy: 0, r: 20, m: null, color: PALETTE[nextId % PALETTE.length], trail: [] }, o,
      { m: o.m ?? Math.round(Math.PI * (o.r ?? 20) ** 2 / 100) / 10 });  // default mass ∝ area
  }

  // One integration substep: semi-implicit Euler, then walls, then pairwise impulse resolution.
  function substep(world, dt) {
    const damp = Math.exp(-world.drag * dt);
    for (const b of world.balls) {
      b.vy += world.g * dt;
      b.vx *= damp; b.vy *= damp;
      b.x += b.vx * dt; b.y += b.vy * dt;
      wallCollide(world, b);
    }
    // Broad phase: sort-and-sweep on x. Narrow phase: circle overlap.
    const order = world.balls.slice().sort((a, b) => (a.x - a.r) - (b.x - b.r));
    for (let i = 0; i < order.length; i++) {
      const a = order[i];
      for (let j = i + 1; j < order.length; j++) {
        const b = order[j];
        if (b.x - b.r > a.x + a.r) break;
        resolve(world, a, b);
      }
    }
  }

  function wallCollide(world, b) {
    const { W, H, ew, walls } = world;
    const hit = s => { if (s > MIN_COUNTED_SPEED) world.wallHits++; };
    if (walls.left   && b.x - b.r < 0) { b.x = b.r;     if (b.vx < 0) { hit(-b.vx); b.vx = -b.vx * ew; } }
    if (walls.right  && b.x + b.r > W) { b.x = W - b.r; if (b.vx > 0) { hit(b.vx);  b.vx = -b.vx * ew; } }
    if (walls.top    && b.y - b.r < 0) { b.y = b.r;     if (b.vy < 0) { hit(-b.vy); b.vy = -b.vy * ew; } }
    if (walls.bottom && b.y + b.r > H) { b.y = H - b.r; if (b.vy > 0) { hit(b.vy);  b.vy = -b.vy * ew; } }
  }

  // Balls that have passed fully through an open side leave the simulation.
  function removeEscaped(world) {
    const { W, H } = world, before = world.balls.length;
    world.balls = world.balls.filter(b => b.x > -b.r && b.x < W + b.r && b.y > -b.r && b.y < H + b.r);
    world.escaped += before - world.balls.length;
  }

  // Impulse-based collision with coefficient of restitution e.
  // J = -(1+e) (v_rel · n) / (1/m_a + 1/m_b), applied along the contact normal n.
  function resolve(world, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y;
    const R = a.r + b.r, d2 = dx * dx + dy * dy;
    if (d2 >= R * R || d2 === 0) return;
    const d = Math.sqrt(d2), nx = dx / d, ny = dy / d;
    const ia = 1 / a.m, ib = 1 / b.m;
    // Positional correction: separate in proportion to inverse mass (heavier ball moves less).
    const pen = R - d, share = pen / (ia + ib);
    a.x -= nx * share * ia; a.y -= ny * share * ia;
    b.x += nx * share * ib; b.y += ny * share * ib;
    const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (vn > 0) return;                     // already separating
    const J = -(1 + world.e) * vn / (ia + ib);
    a.vx -= J * ia * nx; a.vy -= J * ia * ny;
    b.vx += J * ib * nx; b.vy += J * ib * ny;
    if (-vn > MIN_COUNTED_SPEED) world.collisions++;
  }

  // Advance one frame. The frame time is capped at 1/30 s, then scaled by world.speed.
  function advance(world, frameDt) {
    const dt = Math.min(frameDt, 1 / 30) * world.speed;
    // Substep so the fastest ball moves at most ~1/4 of the smallest radius per substep (limits tunnelling).
    let vmax = 0, rmin = Infinity;
    for (const b of world.balls) { vmax = Math.max(vmax, Math.hypot(b.vx, b.vy)); rmin = Math.min(rmin, b.r); }
    const n = Math.min(64, Math.max(4, Math.ceil(vmax * dt / (rmin * 0.25 || 1))));
    for (let i = 0; i < n; i++) substep(world, dt / n);
    removeEscaped(world);
    world.t += dt;
  }

  const energy = balls => balls.reduce((s, b) => s + 0.5 * b.m * (b.vx ** 2 + b.vy ** 2), 0);
  function momentum(balls) {
    let px = 0, py = 0; for (const b of balls) { px += b.m * b.vx; py += b.m * b.vy; }
    return Math.hypot(px, py);
  }

  /* Presets (starting situations). Each may change world settings and returns the starting balls. */
  const PRESETS = {
    headon: w => {
      w.g = 0; w.e = 1; w.drag = 0;
      return [makeBall({ x: w.W * .25, y: w.H / 2, vx: 220, r: 28, color: PALETTE[0] }),
              makeBall({ x: w.W * .75, y: w.H / 2, vx: -220, r: 28, color: PALETTE[1] })];
    },
    cradle: w => {
      w.g = 0; w.e = 1; w.drag = 0;
      const r = 22, cx = w.W * .55, y = w.H / 2, out = [];
      for (let i = 0; i < 5; i++) out.push(makeBall({ x: cx + i * 2 * r, y, r, color: PALETTE[6] }));
      out.push(makeBall({ x: w.W * .12, y, r, vx: 300, color: PALETTE[1] }));
      return out;
    },
    break: w => {
      w.g = 0; w.e = 0.95; w.drag = 0.15;
      const r = 16, out = [], ox = w.W * .62, oy = w.H / 2;
      let k = 0;
      for (let row = 0; row < 5; row++)
        for (let i = 0; i <= row; i++)
          out.push(makeBall({ x: ox + row * r * 1.75, y: oy + (i - row / 2) * r * 2.02, r, color: PALETTE[k++ % PALETTE.length] }));
      out.push(makeBall({ x: w.W * .18, y: oy, r, vx: 700, color: '#1d1d1f' }));
      return out;
    },
    gas: (w, rng) => {
      w.g = 0; w.e = 1; w.drag = 0;
      const out = [];
      for (let i = 0; i < 60; i++) {
        const r = 6 + rng() * 10, a = rng() * Math.PI * 2, s = 60 + rng() * 160;
        const b = makeBall({ x: r + rng() * (w.W - 2 * r), y: r + rng() * (w.H - 2 * r), r, vx: Math.cos(a) * s, vy: Math.sin(a) * s });
        if (!out.some(o => Math.hypot(o.x - b.x, o.y - b.y) < o.r + b.r)) out.push(b);
      }
      return out;
    },
    // 100:1 mass ratio with a single wall behind the light ball: Galperin's π setup, so the
    // total of ball hits plus wall bounces comes to 31.
    massive: w => {
      w.g = 0; w.e = 1; w.ew = 1; w.drag = 0;
      w.walls = { top: false, right: true, bottom: false, left: false };
      return [makeBall({ x: w.W * .3, y: w.H / 2, r: 50, m: 100, vx: 120, color: PALETTE[6] }),
              makeBall({ x: w.W * .7, y: w.H / 2, r: 12, m: 1, color: PALETTE[3] })];
    },
    empty: () => [],
  };

  // Apply a preset's settings to `world` and return its starting balls (world.balls is untouched).
  function preset(world, name, rng = Math.random) {
    resetIds();
    world.walls = { top: true, right: true, bottom: true, left: true };   // presets may override
    return PRESETS[name](world, rng);
  }

  return { PALETTE, SIDES, createWorld, resetCounters, resetIds, makeBall, substep, wallCollide,
           removeEscaped, resolve, advance, energy, momentum, PRESETS, preset };
});
