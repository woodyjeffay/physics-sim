/* Pendulums tab: drawing, bob dragging, panels. Physics lives in engines/pendulum.js. Sets Sim.PendulumTab. */
(function () {
  'use strict';
  const P = Sim.PendulumEngine, { $, bindPair, segmented, fitCanvas } = Sim.ui;
  const cv = $('pdcv'), ctx = cv.getContext('2d');
  const COLORS = ['#2f5bea', '#e4572e', '#17a398'];
  // S doubles as the engine's parameter object ({ g, damp, links }).
  const S = { n: 2, g: 980, damp: 0, speed: 1, trail: true, ghost: false,
    links: [{ L: 150, m: 1, a: 120 }, { L: 150, m: 1, a: 150 }, { L: 120, m: 1, a: 170 }] };
  const PRESETS = { gentle: [25, 15, 10], wild: [120, 150, 170], upright: [179, 179.5, 180] };
  const GHOST_OFFSET = 1e-3, TRAIL_MAX = 1800;
  let sim, ghost, playing = false, W = 800, H = 600, trail = [], gtrail = [], drag = null;

  const make = (off = 0) => P.makeState(S.links.slice(0, S.n).map(l => l.a * Math.PI / 180), off);
  const isSetup = () => !playing && sim.t === 0;
  const positions = s => P.positions(S, s);

  function reset() {
    sim = make(); ghost = make(GHOST_OFFSET); sim.E0 = P.energy(S, sim);
    trail = []; gtrail = []; playing = false; ui();
  }
  function stepSims(dt) {
    P.advance(S, sim, dt); if (S.ghost) P.advance(S, ghost, dt);
    const p = positions(sim); trail.push(p[p.length - 1]); if (trail.length > TRAIL_MAX) trail.shift();
    if (S.ghost) { const q = positions(ghost); gtrail.push(q[q.length - 1]); if (gtrail.length > TRAIL_MAX) gtrail.shift(); }
  }
  function frame(realDt) {
    if (playing) { stepSims(Math.min(realDt, 1 / 20) * S.speed); ui(); }
    draw();
  }

  // --- drawing ---
  let scale = 1, px = 0, py = 0;
  function layout() {
    const reach = S.links.slice(0, S.n).reduce((s, l) => s + l.L, 0);
    scale = Math.min(1.6, (Math.min(W, H) / 2 - 30) / reach);
    px = W / 2; py = H / 2;
  }
  const toScreen = ([x, y]) => [px + x * scale, py + y * scale];
  const bobR = m => 6 + 4 * Math.sqrt(m);
  function drawTrail(tr, color) {
    if (tr.length < 2) return;
    ctx.lineWidth = 1.5;
    for (let i = 1; i < tr.length; i++) {
      const [x1, y1] = toScreen(tr[i - 1]), [x2, y2] = toScreen(tr[i]);
      ctx.strokeStyle = color.replace('A', (0.05 + 0.6 * i / tr.length).toFixed(3));
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
    }
  }
  function drawPendulum(s, alpha) {
    const pts = positions(s).map(toScreen);
    ctx.globalAlpha = alpha;
    ctx.strokeStyle = '#3d3d42'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(px, py); for (const [x, y] of pts) ctx.lineTo(x, y); ctx.stroke();
    pts.forEach(([x, y], i) => {
      ctx.fillStyle = COLORS[i]; ctx.beginPath(); ctx.arc(x, y, bobR(S.links[i].m), 0, Math.PI * 2); ctx.fill();
      if (drag && drag.i === i) { ctx.lineWidth = 3; ctx.strokeStyle = '#1d1d1f'; ctx.stroke(); }
    });
    ctx.globalAlpha = 1;
  }
  function draw() {
    ctx.clearRect(0, 0, W, H); layout();
    // reach circle and pivot mount
    const reach = S.links.slice(0, S.n).reduce((s, l) => s + l.L, 0) * scale;
    ctx.strokeStyle = 'rgba(0,0,0,0.06)'; ctx.setLineDash([4, 6]); ctx.lineWidth = 1;
    ctx.beginPath(); ctx.arc(px, py, reach, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
    if (S.trail) {
      const h = COLORS[S.n - 1], rgb = [1, 3, 5].map(k => parseInt(h.slice(k, k + 2), 16)).join(',');
      if (S.ghost) drawTrail(gtrail, 'rgba(110,110,115,A)');
      drawTrail(trail, `rgba(${rgb},A)`);
    }
    if (S.ghost) drawPendulum(ghost, 0.35);
    drawPendulum(sim, 1);
    ctx.fillStyle = '#ece9e2'; ctx.fillRect(px - 26, py - 6, 52, 6);
    ctx.fillStyle = '#1d1d1f'; ctx.beginPath(); ctx.arc(px, py, 4, 0, Math.PI * 2); ctx.fill();
    // setup affordance: show starting angles
    if (isSetup()) {
      ctx.font = '11px system-ui'; ctx.fillStyle = '#6b6b70'; ctx.textAlign = 'left';
      positions(sim).map(toScreen).forEach(([x, y], i) => ctx.fillText(`${S.links[i].a.toFixed(0)}°`, x + bobR(S.links[i].m) + 6, y + 4));
    }
  }

  // --- interaction: drag a bob to set its starting angle (relative to straight down) ---
  function canvasPos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('pointerdown', e => {
    if (playing) return;
    if (!isSetup()) reset();
    const [x, y] = canvasPos(e), pts = positions(sim).map(toScreen);
    for (let i = pts.length - 1; i >= 0; i--) {
      if (Math.hypot(x - pts[i][0], y - pts[i][1]) < bobR(S.links[i].m) + 8) { drag = { i }; cv.setPointerCapture(e.pointerId); return; }
    }
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = canvasPos(e);
    if (!drag) {
      const near = isSetup() && positions(sim).map(toScreen).some(([bx, by], i) => Math.hypot(x - bx, y - by) < bobR(S.links[i].m) + 8);
      cv.style.cursor = near ? 'grab' : 'default'; return;
    }
    const pts = positions(sim).map(toScreen), [jx, jy] = drag.i ? pts[drag.i - 1] : [px, py];
    S.links[drag.i].a = Math.round(Math.atan2(x - jx, y - jy) * 180 / Math.PI);
    reset(); syncLinkInputs();
  });
  cv.addEventListener('pointerup', () => { drag = null; });

  // --- controls ---
  function renderLinks() {
    const el = $('plinkPanel');
    el.innerHTML = S.links.slice(0, S.n).map((l, i) => `
      <div class="linkhead"><span class="swatch" style="background:${COLORS[i]}"></span>Link ${i + 1}</div>
      <div class="row"><label>Length (px)</label><input type="number" data-i="${i}" data-k="L" step="5" value="${l.L}"><input type="range" data-i="${i}" data-k="L" min="40" max="250" step="5" value="${l.L}"></div>
      <div class="row"><label>Mass</label><input type="number" data-i="${i}" data-k="m" step="0.1" value="${l.m}"><input type="range" data-i="${i}" data-k="m" min="0.1" max="10" step="0.1" value="${l.m}"></div>
      <div class="row"><label>Starting angle (°)</label><input type="number" data-i="${i}" data-k="a" step="1" value="${l.a}"><input type="range" data-i="${i}" data-k="a" min="-180" max="180" step="1" value="${l.a}"></div>`).join('');
    el.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      const l = S.links[+inp.dataset.i], k = inp.dataset.k;
      l[k] = k === 'm' ? Math.max(0.1, +inp.value) : k === 'L' ? Math.max(10, +inp.value) : +inp.value;
      reset(); syncLinkInputs(inp);
    }));
  }
  function syncLinkInputs(except) {
    $('plinkPanel').querySelectorAll('input').forEach(inp => { if (inp !== except) inp.value = S.links[+inp.dataset.i][inp.dataset.k]; });
  }
  bindPair(S, 'g', 'pg'); bindPair(S, 'damp', 'pdamp'); bindPair(S, 'speed', 'pspeed');
  $('ptrail').addEventListener('change', e => { S.trail = e.target.checked; });
  $('pghost').addEventListener('change', e => {
    S.ghost = e.target.checked;
    ghost = make(GHOST_OFFSET); ghost.th = sim.th.slice(); ghost.w = sim.w.slice(); ghost.t = sim.t;
    ghost.th[S.n - 1] += GHOST_OFFSET; gtrail = []; ui();
  });
  segmented('#plinks', b => { S.n = +b.dataset.n; renderLinks(); reset(); });
  segmented('#ppresets', b => { PRESETS[b.dataset.p].forEach((a, i) => S.links[i].a = a); syncLinkInputs(); reset(); }, false);
  $('pplay').onclick = () => toggle();
  $('preset').onclick = () => reset();
  function toggle() { playing = !playing; ui(); }
  function onKey(e) { if (e.key === ' ') { e.preventDefault(); toggle(); } }

  function ui() {
    $('pplay').textContent = playing ? '❚❚ Pause' : (isSetup() ? '▶ Play' : '▶ Resume');
    $('ptime').textContent = `t = ${sim.t.toFixed(2)} s`;
    const drift = (P.energy(S, sim) - sim.E0) / P.energyScale(S, S.n) * 100;
    const ad = Math.abs(drift);
    $('pdrift').textContent = ad < 1e-4 ? '< 0.0001%' : (drift > 0 ? '+' : '−') + ad.toFixed(ad < 1 ? 4 : 1) + '%';
    $('pdriftLbl').textContent = S.damp > 0 ? 'Energy change' : 'Energy drift';
    $('pgapStat').style.display = S.ghost ? '' : 'none';
    if (S.ghost) {
      const a = positions(sim), b = positions(ghost), [x1, y1] = a[a.length - 1], [x2, y2] = b[b.length - 1];
      const gap = Math.hypot(x1 - x2, y1 - y2);
      $('pgap').textContent = gap.toFixed(gap < 1 ? 3 : 0) + ' px';
    }
    $('phint').style.display = isSetup() ? '' : 'none';
    $('pmodeLabel').innerHTML = isSetup() ? '<b>Setup</b> — drag the bobs or use the sliders' : playing ? '<b>Running</b>' : '<b>Paused</b> — Reset to change the start';
  }
  function resize() { const r = fitCanvas(cv, ctx); W = r.width; H = r.height; }

  renderLinks(); reset();
  Sim.PendulumTab = { frame, onKey, resize, show() { resize(); ui(); }, toggle, reset, S,
                      get sim() { return sim; }, get ghost() { return ghost; } };
})();
