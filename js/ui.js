/* Shared DOM helpers for the tabs. Sets Sim.ui. */
(function () {
  'use strict';
  const $ = id => document.getElementById(id);

  // A range slider #id paired with an optional number box #id_n, both bound to obj[key].
  function bindPair(obj, key, id, after) {
    const r = $(id), n = $(id + '_n');
    r.value = obj[key]; if (n) n.value = obj[key];
    r.addEventListener('input', () => { obj[key] = +r.value; if (n) n.value = r.value; if (after) after(); });
    if (n) n.addEventListener('change', () => { obj[key] = +n.value; r.value = n.value; if (after) after(); });
  }

  // Buttons inside `selector`: clicking one calls onPick(button). With mark, the clicked one gets .on.
  function segmented(selector, onPick, mark = true) {
    const buttons = document.querySelectorAll(selector + ' button');
    buttons.forEach(btn => btn.onclick = () => {
      if (mark) buttons.forEach(b => b.classList.toggle('on', b === btn));
      onPick(btn);
    });
  }

  // Size a canvas's backing store to `box` (default: the canvas itself) at device pixel ratio.
  function fitCanvas(canvas, ctx, box = canvas) {
    const r = box.getBoundingClientRect(), dpr = devicePixelRatio || 1;
    canvas.width = r.width * dpr; canvas.height = r.height * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    return r;
  }

  const fmt = v => Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2).replace(/\.?0+$/, '') || '0';
  const SUP = n => String(n).replace(/\d/g, d => '⁰¹²³⁴⁵⁶⁷⁸⁹'[d]);

  (window.Sim = window.Sim || {}).ui = { $, bindPair, segmented, fitCanvas, fmt, SUP };
})();
