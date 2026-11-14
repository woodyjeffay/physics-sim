/* Pendulum engine — no DOM. Loads as a classic <script> (sets Sim.PendulumEngine) or via require() in Node.
 *
 * An N-link pendulum (N ≤ 3) of light rods and point masses. Angles are measured from straight down.
 * Lagrange's equations give, for each link i:
 *   Σ_j μ_ij L_i L_j [cos(θi−θj) θ̈j + sin(θi−θj) θ̇j²] + μ_i g L_i sin θi = 0,
 * where μ_i is the total mass at or below link i and μ_ij = μ_max(i,j).
 * We solve that small linear system for the θ̈ and integrate with RK4 at a fixed 1/1200 s step.
 *
 * `p` is the parameter object { g, damp, links: [{ L, m }, …] }. A state is { th: [], w: [], t }.
 * Only the first th.length links are used.
 */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else (root.Sim = root.Sim || {}).PendulumEngine = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const H_STEP = 1 / 1200;

  // Angles in radians; the last link is nudged by `off` (used for the ghost copy).
  function makeState(angles, off = 0) {
    const th = angles.slice();
    th[th.length - 1] += off;
    return { th, w: new Array(th.length).fill(0), t: 0 };
  }

  function accel(p, th, w) {
    const n = th.length, L = p.links.map(l => l.L), m = p.links.map(l => l.m);
    const mu = i => { let s = 0; for (let k = i; k < n; k++) s += m[k]; return s; };
    const A = [], b = [];
    for (let i = 0; i < n; i++) {
      A.push([]);
      let f = -mu(i) * p.g * L[i] * Math.sin(th[i]) - p.damp * mu(i) * L[i] * L[i] * w[i];
      for (let j = 0; j < n; j++) {
        const M = mu(Math.max(i, j)) * L[i] * L[j];
        A[i].push(M * Math.cos(th[i] - th[j]));
        f -= M * Math.sin(th[i] - th[j]) * w[j] * w[j];
      }
      b.push(f);
    }
    return solve(A, b);
  }

  function solve(A, b) {           // Gaussian elimination with partial pivoting
    const n = b.length;
    for (let c = 0; c < n; c++) {
      let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
      [A[c], A[p]] = [A[p], A[c]]; [b[c], b[p]] = [b[p], b[c]];
      for (let r = c + 1; r < n; r++) { const f = A[r][c] / A[c][c]; for (let k = c; k < n; k++) A[r][k] -= f * A[c][k]; b[r] -= f * b[c]; }
    }
    const x = new Array(n);
    for (let r = n - 1; r >= 0; r--) { let s = b[r]; for (let k = r + 1; k < n; k++) s -= A[r][k] * x[k]; x[r] = s / A[r][r]; }
    return x;
  }

  function rk4(p, s, h) {
    const add = (a, d, k) => a.map((v, i) => v + d[i] * k);
    const k1t = s.w, k1w = accel(p, s.th, s.w);
    const t2 = add(s.th, k1t, h / 2), w2 = add(s.w, k1w, h / 2), k2w = accel(p, t2, w2);
    const t3 = add(s.th, w2, h / 2), w3 = add(s.w, k2w, h / 2), k3w = accel(p, t3, w3);
    const t4 = add(s.th, w3, h), w4 = add(s.w, k3w, h), k4w = accel(p, t4, w4);
    s.th = s.th.map((v, i) => v + h / 6 * (k1t[i] + 2 * w2[i] + 2 * w3[i] + w4[i]));
    s.w = s.w.map((v, i) => v + h / 6 * (k1w[i] + 2 * k2w[i] + 2 * k3w[i] + k4w[i]));
    s.t += h;
  }

  // Advance by about dt seconds in whole fixed steps (at least one).
  function advance(p, s, dt) {
    const steps = Math.max(1, Math.round(dt / H_STEP));
    for (let i = 0; i < steps; i++) rk4(p, s, H_STEP);
  }

  function positions(p, s) {         // bob positions relative to the pivot, y pointing down
    let x = 0, y = 0; const out = [];
    for (let i = 0; i < s.th.length; i++) { x += p.links[i].L * Math.sin(s.th[i]); y += p.links[i].L * Math.cos(s.th[i]); out.push([x, y]); }
    return out;
  }

  function energy(p, s) {
    let y = 0, vx = 0, vy = 0, E = 0;
    for (let i = 0; i < s.th.length; i++) {
      const { L, m } = p.links[i];
      y += L * Math.cos(s.th[i]); vx += L * Math.cos(s.th[i]) * s.w[i]; vy -= L * Math.sin(s.th[i]) * s.w[i];
      E += 0.5 * m * (vx * vx + vy * vy) - m * p.g * y;
    }
    return E;
  }

  // Energy scale for reporting drift: total weight × reach, so drift doesn't blow up when E0 ≈ 0.
  function energyScale(p, n) {
    let reach = 0, s = 0;
    for (let i = 0; i < n; i++) { reach += p.links[i].L; s += p.links[i].m * Math.max(p.g, 1) * reach; }
    return s;
  }

  return { H_STEP, makeState, accel, solve, rk4, advance, positions, energy, energyScale };
});
