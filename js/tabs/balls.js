/* Balls tab: rendering, setup-mode editing and panels. Physics lives in engines/balls.js. Sets Sim.BallsTab. */
(function () {
  'use strict';
  const E = Sim.BallsEngine, { $, bindPair, segmented, fitCanvas, fmt } = Sim.ui;
  const PALETTE = E.PALETTE, SIDES = E.SIDES;

  const world = E.createWorld();
  world.trails = false; world.vecs = false;          // view options, ignored by the engine
  let initial = [];        // snapshot of the starting situation; world.balls is the live state
  let running = false, selected = null;
  const clone = bs => bs.map(b => ({ ...b, trail: [] }));
  const isSetup = () => !running && world.t === 0;

  function advance(frameDt) {
    E.advance(world, frameDt);
    if (world.trails) for (const b of world.balls) { b.trail.push(b.x, b.y); if (b.trail.length > 240) b.trail.splice(0, 2); }
  }

  function loadPreset(name) {
    selected = null;
    initial = E.preset(world, name);
    toSetup();
    syncWorldInputs();
  }

  /* ---------- Rendering ---------- */
  const cv = $('cv'), ctx = cv.getContext('2d');
  function resize() { const r = fitCanvas(cv, ctx, cv.parentElement); world.W = r.width; world.H = r.height; }
  const VSCALE = 0.25; // arrow length in px per (px/s)

  function draw() {
    ctx.clearRect(0, 0, world.W, world.H);
    // light grid
    ctx.strokeStyle = 'rgba(0,0,0,0.04)'; ctx.lineWidth = 1;
    for (let x = 40; x < world.W; x += 40) { ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, world.H); ctx.stroke(); }
    for (let y = 40; y < world.H; y += 40) { ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(world.W, y); ctx.stroke(); }
    // walls: solid when closed, faint dashes when open
    const w = world.W, h = world.H;
    const edges = { top: [0, 1.5, w, 1.5], bottom: [0, h - 1.5, w, h - 1.5], left: [1.5, 0, 1.5, h], right: [w - 1.5, 0, w - 1.5, h] };
    for (const [k, [x1, y1, x2, y2]] of Object.entries(edges)) {
      const on = world.walls[k];
      ctx.save(); ctx.lineWidth = 3; ctx.strokeStyle = on ? '#3d3d42' : 'rgba(0,0,0,0.15)'; ctx.setLineDash(on ? [] : [6, 6]);
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); ctx.restore();
    }

    const list = running || world.t > 0 ? world.balls : initial;
    if (world.trails) for (const b of list) {
      if (b.trail.length < 4) continue;
      ctx.strokeStyle = b.color + '55'; ctx.lineWidth = 2; ctx.beginPath();
      ctx.moveTo(b.trail[0], b.trail[1]);
      for (let i = 2; i < b.trail.length; i += 2) ctx.lineTo(b.trail[i], b.trail[i + 1]);
      ctx.stroke();
    }
    for (const b of list) {
      ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.fillStyle = b.color; ctx.fill();
      if (selected === b.id) { ctx.lineWidth = 3; ctx.strokeStyle = '#1d1d1f'; ctx.stroke(); }
      if (b.r >= 14) {
        ctx.fillStyle = 'rgba(255,255,255,.9)'; ctx.font = '600 11px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
        ctx.fillText(fmt(b.m), b.x, b.y);
      }
    }
    const showVec = isSetup() || world.vecs;
    if (showVec) for (const b of list) {
      const still = b.vx === 0 && b.vy === 0;
      if (still && !(isSetup() && selected === b.id)) continue;
      arrow(b.x, b.y, b.x + b.vx * VSCALE, b.y + b.vy * VSCALE, isSetup());
    }
  }
  function arrow(x1, y1, x2, y2, handle) {
    ctx.strokeStyle = '#1d1d1f'; ctx.fillStyle = '#1d1d1f'; ctx.lineWidth = 1.5;
    const L = Math.hypot(x2 - x1, y2 - y1);
    if (L > 2) {
      ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke();
      const a = Math.atan2(y2 - y1, x2 - x1);
      ctx.beginPath(); ctx.moveTo(x2, y2);
      ctx.lineTo(x2 - 8 * Math.cos(a - .4), y2 - 8 * Math.sin(a - .4));
      ctx.lineTo(x2 - 8 * Math.cos(a + .4), y2 - 8 * Math.sin(a + .4)); ctx.fill();
    }
    if (handle) { ctx.beginPath(); ctx.arc(x2, y2, 5, 0, Math.PI * 2); ctx.fillStyle = '#fff'; ctx.fill(); ctx.stroke(); }
  }

  /* ---------- Modes ---------- */
  function toSetup() {
    running = false; E.resetCounters(world);
    world.balls = clone(initial);
    updateUI();
  }
  function play() {
    if (isSetup()) world.balls = clone(initial);
    running = !running; updateUI();
  }
  function frame(dt) { if (running) advance(dt); draw(); updateStats(); }

  /* ---------- Setup-mode interaction ---------- */
  let drag = null;
  function pick(x, y) {
    for (let i = initial.length - 1; i >= 0; i--) {
      const b = initial[i];
      if (b.vx === 0 && b.vy === 0 && selected !== b.id) continue;
      const hx = b.x + b.vx * VSCALE, hy = b.y + b.vy * VSCALE;
      if (Math.hypot(x - hx, y - hy) < 9) return { b, kind: 'vel' };
    }
    for (let i = initial.length - 1; i >= 0; i--) {
      const b = initial[i];
      if (Math.hypot(x - b.x, y - b.y) < b.r) return { b, kind: 'move', ox: x - b.x, oy: y - b.y };
    }
    return null;
  }
  function pos(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('pointerdown', e => {
    if (!isSetup()) { // clicking during/after a run returns to setup first
      if (!running) toSetup(); else return;
    }
    const [x, y] = pos(e), hit = pick(x, y);
    if (hit) { drag = hit; selected = hit.b.id; }
    else {
      const b = E.makeBall({ x, y, r: 20, color: PALETTE[initial.length % PALETTE.length] });
      initial.push(b); selected = b.id; drag = { b, kind: 'vel' };
    }
    cv.setPointerCapture(e.pointerId);
    world.balls = clone(initial); renderBallPanel();
  });
  cv.addEventListener('pointermove', e => {
    const [x, y] = pos(e);
    if (!drag) { const h = isSetup() && pick(x, y); cv.style.cursor = h ? (h.kind === 'vel' ? 'grab' : 'move') : 'crosshair'; return; }
    const b = drag.b;
    if (drag.kind === 'move') { b.x = x - drag.ox; b.y = y - drag.oy; }
    else { b.vx = Math.round((x - b.x) / VSCALE); b.vy = Math.round((y - b.y) / VSCALE); }
    world.balls = clone(initial); renderBallPanel(true);
  });
  cv.addEventListener('pointerup', () => { drag = null; });

  function onKey(e) {
    if ((e.key === 'Delete' || e.key === 'Backspace') && isSetup() && selected) {
      initial = initial.filter(b => b.id !== selected); selected = null; toSetup(); renderBallPanel();
    }
    if (e.key === ' ') { e.preventDefault(); play(); }
  }

  /* ---------- Panels ---------- */
  const WORLD_KEYS = ['g', 'e', 'ew', 'drag', 'speed'];
  for (const k of WORLD_KEYS) bindPair(world, k, k);
  for (const k of ['trails', 'vecs']) {
    const c = $(k);
    c.addEventListener('change', () => { world[k] = c.checked; if (k === 'trails') world.balls.forEach(b => b.trail = []); });
  }
  // Wall picker: each side toggles independently; All / None set every side.
  document.querySelectorAll('#wallpick .w').forEach(btn => btn.onclick = () => {
    world.walls[btn.dataset.w] = !world.walls[btn.dataset.w]; syncWalls();
  });
  document.querySelectorAll('.quick button').forEach(btn => btn.onclick = () => {
    for (const s of SIDES) world.walls[s] = btn.dataset.all === '1'; syncWalls();
  });
  function syncWalls() {
    document.querySelectorAll('#wallpick .w').forEach(btn => btn.classList.toggle('off', !world.walls[btn.dataset.w]));
    const open = SIDES.filter(s => !world.walls[s]);
    $('wallsSummary').textContent = open.length === 0 ? 'All closed' : open.length === 4 ? 'All open'
      : 'Open: ' + open.join(', ');
  }
  function syncWorldInputs() {
    for (const k of WORLD_KEYS) { $(k).value = world[k]; $(k + '_n').value = world[k]; }
    for (const k of ['trails', 'vecs']) $(k).checked = world[k];
    syncWalls();
  }

  const FIELDS = [['m', 'Mass', 0.1, 0.1, 200], ['r', 'Radius (px)', 1, 4, 80], ['vx', 'Velocity x (px/s)', 1, -1500, 1500], ['vy', 'Velocity y (px/s)', 1, -1500, 1500]];
  function renderBallPanel(valuesOnly) {
    const el = $('ballPanel');
    const b = initial.find(b => b.id === selected);
    if (!b) { el.innerHTML = '<div class="empty">Click a ball in setup mode to edit its mass, size, and starting velocity.</div>'; return; }
    if (valuesOnly && el.dataset.id == b.id) {
      for (const [k] of FIELDS) { el.querySelector(`[data-k=${k}][type=number]`).value = +b[k].toFixed(2); el.querySelector(`[data-k=${k}][type=range]`).value = b[k]; }
      return;
    }
    el.dataset.id = b.id;
    el.innerHTML = `<div class="ballhead"><span class="swatch" style="background:${b.color}"></span><b>Ball ${b.id}</b>
      <input type="color" value="${b.color}" data-k="color" style="margin-left:auto;width:28px;height:22px;border:0;background:none"></div>` +
      FIELDS.map(([k, label, step, min, max]) => `<div class="row"><label>${label}</label>
        <input type="number" data-k="${k}" step="${step}" value="${+b[k].toFixed(2)}">
        <input type="range" data-k="${k}" step="${step}" min="${min}" max="${max}" value="${b[k]}"></div>`).join('') +
      `<button class="btn danger" id="del" style="width:100%">Delete ball</button>`;
    el.querySelectorAll('input').forEach(inp => inp.addEventListener('input', () => {
      if (!isSetup()) toSetup();
      const k = inp.dataset.k;
      b[k] = k === 'color' ? inp.value : +inp.value;
      if (k === 'm') b.m = Math.max(0.1, b.m);
      if (k === 'r') b.r = Math.max(2, b.r);
      world.balls = clone(initial); renderBallPanel(true);
    }));
    el.querySelector('#del').onclick = () => { initial = initial.filter(x => x.id !== b.id); selected = null; toSetup(); renderBallPanel(); };
  }

  function updateUI() {
    $('play').textContent = running ? '❚❚ Pause' : (isSetup() ? '▶ Play' : '▶ Resume');
    $('modeLabel').innerHTML = isSetup() ? '<b>Setup</b> — edit the starting situation'
      : running ? '<b>Running</b>' : '<b>Paused</b> — Reset to edit the start';
    $('hint').style.display = isSetup() ? '' : 'none';
  }
  function updateStats() {
    const list = isSetup() ? initial : world.balls;
    $('sN').textContent = list.length; $('sC').textContent = world.collisions + world.wallHits;
    $('sCb').textContent = `${world.collisions} ball · ${world.wallHits} wall`; $('sE').textContent = world.escaped;
    $('sKE').textContent = Math.round(E.energy(list) / 1000).toLocaleString() + 'k';
    $('sP').textContent = Math.round(E.momentum(list)).toLocaleString();
    $('time').textContent = `t = ${world.t.toFixed(2)} s`;
  }

  $('play').onclick = play;
  $('step').onclick = () => { if (isSetup()) world.balls = clone(initial); running = false; advance(1 / 60); updateUI(); };
  $('reset').onclick = () => { toSetup(); };
  $('clear').onclick = () => { initial = []; selected = null; toSetup(); renderBallPanel(); };
  segmented('#presets', btn => { loadPreset(btn.dataset.p); renderBallPanel(); });

  function init() { resize(); loadPreset('break'); renderBallPanel(); }
  function stop() { running = false; updateUI(); }

  Sim.BallsTab = { init, frame, onKey, resize, show: resize, stop, world };
})();
