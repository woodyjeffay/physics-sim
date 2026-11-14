/* Blocks and π tab: drawing, phase-space panel, clack sound. Physics lives in engines/blocks.js. Sets Sim.BlocksTab. */
(function () {
  'use strict';
  const B = Sim.BlocksEngine, { $, bindPair, fitCanvas, SUP } = Sim.ui;
  const cv = $('bcv'), ctx = cv.getContext('2d'), pcv = $('pcv'), pctx = pcv.getContext('2d');
  const S = { n: 2, v0: 150, speed: 1, sound: true };
  const WALL = 70, W1 = 34;
  const W2 = () => 46 + 12 * S.n;
  let st = null, playing = false, W = 800, H = 500;
  let pts = [], every = 1, R = 1;       // phase-space trace: every `every`-th collision, scaled by R

  const expected = () => B.piDigits(S.n);
  const massLabel = m => m < 1e7 ? m.toLocaleString() + ' kg' : '10' + SUP(Math.round(Math.log10(m))) + ' kg';

  function reset() {
    const span = W - WALL;
    st = B.create({ n: S.n, v0: S.v0, x1: span * 0.3, x2: span * 0.58, w1: W1 });
    R = Math.sqrt(st.m2) * S.v0;                          // phase-space circle radius
    every = Math.max(1, Math.floor(Math.PI * Math.pow(10, S.n) / 12000));
    pts = []; record(); playing = false; ui();
  }
  function record() {
    if (st.count % every === 0) pts.push(Math.sqrt(st.m1) * st.v1 / R, Math.sqrt(st.m2) * st.v2 / R);
  }

  // --- sound: a short filtered noise burst, rate-limited ---
  let actx = null, buf = null, lastClack = 0;
  function initAudio() {
    try {
      if (!actx) {
        actx = new (window.AudioContext || window.webkitAudioContext)();
        const len = Math.floor(actx.sampleRate * 0.03);
        buf = actx.createBuffer(1, len, actx.sampleRate);
        const d = buf.getChannelData(0);
        for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 8);
      }
      actx.resume();
    } catch (e) { actx = null; }
  }
  function clack() {
    if (!S.sound || !actx) return;
    const now = performance.now(); if (now - lastClack < 30) return; lastClack = now;
    try {
      const s = actx.createBufferSource(); s.buffer = buf;
      const f = actx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 2200; f.Q.value = 1.5;
      const g = actx.createGain(); g.gain.value = 0.6;
      s.connect(f).connect(g).connect(actx.destination); s.start();
    } catch (e) {}
  }

  function frame(realDt) {
    if (playing) {
      const n = B.advanceBy(st, Math.min(realDt, 1 / 20) * S.speed, 60000, record);
      if (n) clack();
      // stop once both blocks have left the screen, or a few seconds after the last collision
      if (st.done && (st.x1 > W || st.t - st.doneT > 8)) playing = false;
      ui();
    }
    draw(); drawPhase();
  }

  // --- drawing ---
  function resize() {
    const r = fitCanvas(cv, ctx); W = r.width; H = r.height; fitCanvas(pcv, pctx);
  }
  function draw() {
    ctx.clearRect(0, 0, W, H);
    const floor = Math.round(H * 0.68);
    // floor and wall
    ctx.fillStyle = '#ece9e2'; ctx.fillRect(0, floor, W, H - floor);
    ctx.strokeStyle = '#3d3d42'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(0, floor); ctx.lineTo(W, floor); ctx.stroke();
    ctx.fillStyle = '#ece9e2'; ctx.fillRect(0, 0, WALL, floor);
    ctx.beginPath(); ctx.moveTo(WALL, 0); ctx.lineTo(WALL, floor); ctx.stroke();
    ctx.strokeStyle = 'rgba(0,0,0,.12)'; ctx.lineWidth = 1;
    for (let y = -WALL; y < floor; y += 14) { ctx.beginPath(); ctx.moveTo(0, y + WALL); ctx.lineTo(WALL, y); ctx.stroke(); }
    // blocks
    const block = (x, w, fill, label) => {
      const sx = WALL + x;
      ctx.fillStyle = fill; ctx.beginPath(); ctx.roundRect(sx, floor - w, w, w, 3); ctx.fill();
      ctx.fillStyle = '#1d1d1f'; ctx.font = '600 12px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'bottom';
      ctx.fillText(label, sx + w / 2, floor - w - 8);
    };
    block(st.x1, W1, '#2f5bea', massLabel(st.m1));
    block(st.x2, W2(), '#3d405b', massLabel(st.m2));
    // counter
    ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic'; ctx.fillStyle = '#1d1d1f';
    ctx.font = '700 64px system-ui'; ctx.fillText(st.count.toLocaleString(), W / 2, H * 0.24);
    ctx.font = '500 13px system-ui'; ctx.fillStyle = '#6b6b70';
    ctx.fillText('collisions', W / 2, H * 0.24 + 28);
    // π with the target digits highlighted
    const digits = B.PI_DIGITS, k = S.n + 1, hit = st.done && String(st.count) === expected();
    const parts = [['π = ', '#6b6b70', 400], ['3', hit ? '#17a398' : '#1d1d1f', 700], ['.', '#6b6b70', 400],
      [digits.slice(1, k), hit ? '#17a398' : '#1d1d1f', 700], [digits.slice(k) + '…', '#b9b5ad', 400]];
    let total = 0; for (const [s, , w] of parts) { ctx.font = `${w} 18px ui-monospace, Menlo, monospace`; total += ctx.measureText(s).width; }
    let x = W / 2 - total / 2; ctx.textAlign = 'left';
    for (const [s, c, w] of parts) { ctx.font = `${w} 18px ui-monospace, Menlo, monospace`; ctx.fillStyle = c; ctx.fillText(s, x, H * 0.24 + 62); x += ctx.measureText(s).width; }
    // velocities
    ctx.font = '12px system-ui'; ctx.fillStyle = '#6b6b70'; ctx.textAlign = 'left';
    ctx.fillText(`small block v = ${st.v1.toFixed(2)} px/s     big block v = ${st.v2.toFixed(2)} px/s`, WALL + 12, floor + 26);
  }
  function drawPhase() {
    const s = pcv.clientWidth; if (!s) return;
    const c = s / 2, Rp = s / 2 - 16;
    pctx.clearRect(0, 0, s, s);
    // end zone: v1 ≥ 0 and v1 ≤ v2, i.e. x ≥ 0 and y ≥ x·√(m2/m1)
    const a = Math.atan(Math.sqrt(st.m2 / st.m1));
    pctx.fillStyle = 'rgba(23,163,152,.14)';
    pctx.beginPath(); pctx.moveTo(c, c); pctx.arc(c, c, Rp, -Math.PI / 2, -a); pctx.closePath(); pctx.fill();
    // axes and circle
    pctx.strokeStyle = '#e2dfd8'; pctx.lineWidth = 1;
    pctx.beginPath(); pctx.moveTo(4, c); pctx.lineTo(s - 4, c); pctx.moveTo(c, 4); pctx.lineTo(c, s - 4); pctx.stroke();
    pctx.strokeStyle = '#c9c5bc'; pctx.beginPath(); pctx.arc(c, c, Rp, 0, Math.PI * 2); pctx.stroke();
    pctx.fillStyle = '#6b6b70'; pctx.font = '10px system-ui'; pctx.textAlign = 'right'; pctx.fillText('√m₁·v₁', s - 4, c - 5);
    pctx.textAlign = 'left'; pctx.fillText('√m₂·v₂', c + 5, 11);
    // trace
    const n = pts.length / 2;
    if (every === 1) {
      pctx.strokeStyle = 'rgba(47,91,234,.7)'; pctx.lineWidth = 1; pctx.beginPath();
      for (let i = 0; i < n; i++) { const X = c + pts[2 * i] * Rp, Y = c - pts[2 * i + 1] * Rp; i ? pctx.lineTo(X, Y) : pctx.moveTo(X, Y); }
      pctx.stroke();
    } else {
      pctx.fillStyle = 'rgba(47,91,234,.55)';
      for (let i = 0; i < n; i++) pctx.fillRect(c + pts[2 * i] * Rp - 0.75, c - pts[2 * i + 1] * Rp - 0.75, 1.5, 1.5);
    }
    // current state
    const X = c + Math.sqrt(st.m1) * st.v1 / R * Rp, Y = c - Math.sqrt(st.m2) * st.v2 / R * Rp;
    pctx.fillStyle = '#e4572e'; pctx.beginPath(); pctx.arc(X, Y, 4, 0, Math.PI * 2); pctx.fill();
  }
  function ui() {
    $('bcount').textContent = st.count.toLocaleString();
    $('bexp').textContent = Number(expected()).toLocaleString();
    $('btime').textContent = `t = ${st.t.toFixed(2)} s`;
    const ok = String(st.count) === expected();
    $('bstatus').textContent = st.done ? (ok ? 'Done ✓' : 'Done') : playing ? 'Running' : st.count ? 'Paused' : 'Ready';
    $('bplay').textContent = playing ? '❚❚ Pause' : '▶ Play';
    const ratio = S.n < 4 ? Math.pow(100, S.n).toLocaleString() : '10' + SUP(2 * S.n);
    $('ratioLbl').textContent = `100${SUP(S.n)} = ${ratio}`;
    $('bmodeLabel').innerHTML = `Big block is <b>${ratio}×</b> the small one — expect <b>${Number(expected()).toLocaleString()}</b> collisions`;
  }
  function toggle() {
    initAudio();
    if (st.done && !playing) reset();
    playing = !playing; ui();
  }
  function onKey(e) { if (e.key === ' ') { e.preventDefault(); toggle(); } }

  // controls
  bindPair(S, 'n', 'bn', reset); bindPair(S, 'v0', 'bv', reset); bindPair(S, 'speed', 'bs');
  $('bsound').addEventListener('change', e => { S.sound = e.target.checked; });
  $('bplay').onclick = toggle;
  $('breset').onclick = reset;

  Sim.BlocksTab = { frame, onKey, resize, show() { resize(); if (!st) reset(); else ui(); },
                    get state() { return st; }, S };
})();
