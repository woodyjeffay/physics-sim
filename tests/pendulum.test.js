const test = require('node:test');
const assert = require('node:assert/strict');
const P = require('../js/engines/pendulum.js');
const rad = d => d * Math.PI / 180;

test('small-angle period of a single pendulum matches 2π√(L/g)', () => {
  const p = { g: 980, damp: 0, links: [{ L: 150, m: 1 }] };
  const s = P.makeState([rad(1)]);
  const crossings = [];   // times θ crosses zero, linearly interpolated
  let prev = s.th[0];
  while (crossings.length < 11) {
    P.rk4(p, s, P.H_STEP);
    const cur = s.th[0];
    if (prev * cur < 0) crossings.push(s.t - P.H_STEP * cur / (cur - prev));
    prev = cur;
  }
  const period = 2 * (crossings[10] - crossings[0]) / 10;
  const expected = 2 * Math.PI * Math.sqrt(150 / 980);
  assert.ok(Math.abs(period - expected) / expected < 1e-3, `period ${period.toFixed(5)} s vs ${expected.toFixed(5)} s`);
});

// Drift is measured as the app reports it: |E − E0| / (total weight × reach) × 100 %.
// Measured: 1.34e-6 % at 60 s (worst 1.94e-6 %) for "Wild"; worst 2.75e-6 % for "Near upright".
for (const [name, angles] of [['wild', [120, 150, 170]], ['near upright', [179, 179.5, 180]]]) {
  test(`energy drift of a chaotic triple pendulum (${name}) stays under 5e-6 % over 60 s`, () => {
    const p = { g: 980, damp: 0, links: [{ L: 150, m: 1 }, { L: 150, m: 1 }, { L: 120, m: 1 }] };
    const s = P.makeState(angles.map(rad));
    const E0 = P.energy(p, s);
    let worst = 0;
    while (s.t < 60) {
      P.advance(p, s, 1 / 60);
      worst = Math.max(worst, Math.abs(P.energy(p, s) - E0) / P.energyScale(p, 3) * 100);
    }
    assert.ok(worst < 5e-6, `worst drift ${worst.toExponential(2)} %`);
  });
}
