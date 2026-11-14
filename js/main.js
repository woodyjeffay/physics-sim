/* App shell: tab switching, #hash links, keyboard, resize, and the animation loop. */
(function () {
  'use strict';
  const TABS = { balls: Sim.BallsTab, blocks: Sim.BlocksTab, pend: Sim.PendulumTab };
  const HASH = { blocks: '#blocks', pend: '#pendulums' };
  let mode = 'balls';

  function setMode(m) {
    mode = m;
    document.body.dataset.mode = m;
    document.querySelectorAll('#modeSwitch button').forEach(b => b.classList.toggle('on', b.dataset.m === m));
    try { history.replaceState(null, '', HASH[m] || location.pathname + location.search); } catch (e) {}
    if (m !== 'balls') Sim.BallsTab.stop();
    TABS[m].show();
  }
  const modeFromHash = () => Object.keys(HASH).find(k => HASH[k] === location.hash) || 'balls';
  document.querySelectorAll('#modeSwitch button').forEach(b => b.onclick = () => setMode(b.dataset.m));
  addEventListener('hashchange', () => setMode(modeFromHash()));
  addEventListener('resize', () => TABS[mode].resize());
  addEventListener('keydown', e => { if (e.target.tagName !== 'INPUT') TABS[mode].onKey(e); });

  let last = performance.now();
  function loop(now) {
    const dt = (now - last) / 1000; last = now;
    TABS[mode].frame(dt);
    requestAnimationFrame(loop);
  }

  Sim.BallsTab.init();
  if (location.hash) setMode(modeFromHash());
  requestAnimationFrame(loop);
  Sim.app = { setMode, get mode() { return mode; } };
})();
