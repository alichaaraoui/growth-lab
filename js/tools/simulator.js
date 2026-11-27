// Live differential growth simulator, drawn in the Growth Lab look:
// black line on the grey tile, controls in the left panel.
import { DifferentialGrowth, DEFAULTS } from '../engine/growth.js';
import { SEEDS, fromStroke } from '../engine/seeds.js';

const MAX_NODES = 8000;
const RULES = [
  ['repulsion', 'Repulsion', 'repulsionForce', 0, 0.15, 0.005],
  ['attraction', 'Attraction', 'attractionForce', 0, 0.15, 0.005],
  ['alignment', 'Alignment', 'alignmentForce', 0, 0.05, 0.001],
  ['brownian', 'Jitter', 'brownianRange', 0, 0.5, 0.01],
];
const GEOMETRY = [
  ['Edge length', 'maxDistance', 0.5, 2, 0.05],
  ['Repulsion radius', 'repulsionRadius', 1, 4, 0.1],
];
const fmt = v => (Math.abs(v) < 1 ? v.toFixed(3) : v.toFixed(2)).replace(/0+$/, '').replace(/\.$/, '');

export function mountSimulator(panel, tileHost) {
  const sim = new DifferentialGrowth();
  let shape = 'circle', running = !matchMedia('(prefers-reduced-motion: reduce)').matches, drawing = false;
  let stroke = null, raf = 0, alive = true, view = null, done = false;

  /* ---------- panel ---------- */
  panel.innerHTML = `
    <div class="h">Start shape</div>
    <div class="chips" id="simShapes">${Object.keys(SEEDS).map(k => `<button data-shape="${k}">${k[0].toUpperCase() + k.slice(1)}</button>`).join('')}<button data-shape="draw">Draw</button></div>
    <div class="h">Rules</div>
    ${RULES.map(([r, label, key, lo, hi, st]) => `
      <div class="ctl"><button class="dot on" data-rule="${r}" aria-label="Toggle ${label}"></button><span>${label}</span>
        <input type="range" min="${lo}" max="${hi}" step="${st}" value="${DEFAULTS[key]}" data-key="${key}"><output>${fmt(DEFAULTS[key])}</output></div>`).join('')}
    <div class="h">Geometry</div>
    ${GEOMETRY.map(([label, key, lo, hi, st]) => `
      <div class="ctl"><span></span><span>${label}</span>
        <input type="range" min="${lo}" max="${hi}" step="${st}" value="${DEFAULTS[key]}" data-key="${key}"><output>${fmt(DEFAULTS[key])}</output></div>`).join('')}
    <div class="h ro">Readout</div>
    <dl><dt>Nodes:</dt><dd id="rNodes">0</dd><dt>Iteration:</dt><dd id="rIter">0</dd><dt>Longest edge:</dt><dd id="rEdge">0</dd></dl>
    <div class="acts">
      <button class="pill open-tool" id="simPlay"></button>
      <button class="pill" id="simStep">Step</button>
      <button class="pill" id="simReset">Reset</button>
      <button class="pill" id="simSave">Download</button>
    </div>`;
  const q = s => panel.querySelector(s);

  /* ---------- tile ---------- */
  tileHost.innerHTML = `<div class="tile wide fixed simtile"><canvas></canvas><span class="tag" id="simTag"></span></div>`;
  const tile = tileHost.querySelector('.simtile'), cv = tile.querySelector('canvas'), ctx = cv.getContext('2d');
  const tag = tile.querySelector('#simTag');

  function size() {
    const r = tile.getBoundingClientRect(), d = devicePixelRatio || 1;
    cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
  }
  const ro = new ResizeObserver(() => { size(); draw(); });
  ro.observe(tile);

  /* view: fit the curve, eased so it zooms out smoothly as it grows */
  function fit() {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const p of sim.nodes) { if (p.x < x0) x0 = p.x; if (p.x > x1) x1 = p.x; if (p.y < y0) y0 = p.y; if (p.y > y1) y1 = p.y; }
    const half = Math.max(24, (x1 - x0) / 2, (y1 - y0) / 2) * 1.35;
    const target = { cx: (x0 + x1) / 2 || 0, cy: (y0 + y1) / 2 || 0, half };
    if (!view || drawing) view = target;
    else for (const k in target) view[k] += (target[k] - view[k]) * 0.08;
  }
  const scale = () => Math.min(cv.width, cv.height) / (2 * view.half);
  const toPx = p => [cv.width / 2 + (p.x - view.cx) * scale(), cv.height / 2 + (p.y - view.cy) * scale()];
  const toWorld = (px, py) => ({ x: view.cx + (px - cv.width / 2) / scale(), y: view.cy + (py - cv.height / 2) / scale() });

  function draw() {
    if (!view) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    ctx.lineWidth = 1.4 * (devicePixelRatio || 1); ctx.lineJoin = 'round'; ctx.strokeStyle = '#111';
    const pts = drawing && stroke ? stroke : sim.nodes;
    if (pts.length < 2) return;
    ctx.beginPath();
    pts.forEach((p, i) => { const [x, y] = toPx(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
    if (!drawing && sim.closed) ctx.closePath();
    ctx.stroke();
  }

  function readout() {
    q('#rNodes').textContent = sim.nodes.length.toLocaleString();
    q('#rIter').textContent = sim.iteration;
    q('#rEdge').textContent = sim.longestEdge().toFixed(2);
    q('#simPlay').textContent = done ? 'Done' : running ? 'Pause' : 'Grow';
    tag.textContent = drawing ? 'Draw a shape' : done ? `Done · ${sim.iteration} iterations` : `${shape === 'draw' ? 'Your drawing' : shape[0].toUpperCase() + shape.slice(1)} · iteration ${sim.iteration}`;
    panel.querySelectorAll('[data-shape]').forEach(b => b.classList.toggle('on', b.dataset.shape === shape));
  }

  function seed(points, closed) {
    sim.seed(points, closed); done = false; view = null; fit(); draw(); readout();
  }
  function choose(k) {
    shape = k;
    if (k === 'draw') { drawing = true; stroke = null; running = false; sim.nodes = []; view = { cx: 0, cy: 0, half: 30 }; draw(); readout(); return; }
    drawing = false; const s = SEEDS[k](); seed(s.points, s.closed);
  }

  /* ---------- loop: as many steps per frame as fit in ~10 ms ---------- */
  let lastRead = 0;
  function frame(t) {
    if (!alive) return;
    if (running && !done && !document.hidden) {
      const t0 = performance.now();
      do sim.step(); while (performance.now() - t0 < 10 && sim.nodes.length < MAX_NODES);
      if (sim.nodes.length >= MAX_NODES) { done = true; running = false; }
      fit(); draw();
    }
    if (t - lastRead > 250) { readout(); lastRead = t; }
    raf = requestAnimationFrame(frame);
  }

  /* ---------- events ---------- */
  panel.addEventListener('click', e => {
    const s = e.target.closest('[data-shape]'); if (s) { choose(s.dataset.shape); return; }
    const r = e.target.closest('[data-rule]');
    if (r) { sim.rules[r.dataset.rule] = !sim.rules[r.dataset.rule]; r.classList.toggle('on', sim.rules[r.dataset.rule]); }
  });
  panel.addEventListener('input', e => {
    const k = e.target.dataset.key; if (!k) return;
    sim.params[k] = +e.target.value; e.target.nextElementSibling.textContent = fmt(+e.target.value);
  });
  q('#simPlay').onclick = () => { if (done) return; if (!sim.nodes.length) return; running = !running; readout(); };
  q('#simStep').onclick = () => { if (!sim.nodes.length || done) return; running = false; sim.step(); fit(); draw(); readout(); };
  q('#simReset').onclick = () => choose(shape === 'draw' ? 'circle' : shape);
  q('#simSave').onclick = () => {
    const out = document.createElement('canvas'); out.width = out.height = 2048; const o = out.getContext('2d');
    o.fillStyle = '#fff'; o.fillRect(0, 0, 2048, 2048);
    const s = 2048 / (2 * view.half); o.lineWidth = 3; o.lineJoin = 'round'; o.strokeStyle = '#111'; o.beginPath();
    sim.nodes.forEach((p, i) => { const x = 1024 + (p.x - view.cx) * s, y = 1024 + (p.y - view.cy) * s; i ? o.lineTo(x, y) : o.moveTo(x, y); });
    if (sim.closed) o.closePath(); o.stroke();
    const a = document.createElement('a'); a.download = `growth-lab-${shape}-${sim.iteration}.png`; a.href = out.toDataURL('image/png'); a.click();
  };

  cv.addEventListener('pointerdown', e => {
    if (!drawing) return;
    cv.setPointerCapture(e.pointerId);
    const r = cv.getBoundingClientRect(), d = cv.width / r.width;
    stroke = [toWorld((e.clientX - r.left) * d, (e.clientY - r.top) * d)];
  });
  cv.addEventListener('pointermove', e => {
    if (!drawing || !stroke) return;
    const r = cv.getBoundingClientRect(), d = cv.width / r.width;
    stroke.push(toWorld((e.clientX - r.left) * d, (e.clientY - r.top) * d)); draw();
  });
  cv.addEventListener('pointerup', () => {
    if (!drawing || !stroke) return;
    const s = fromStroke(stroke, sim.params.maxDistance);
    stroke = null;
    if (!s) { draw(); return; }
    drawing = false; seed(s.points, s.closed); running = true; readout();
  });

  size(); choose('circle'); raf = requestAnimationFrame(frame);
  return () => { alive = false; cancelAnimationFrame(raf); ro.disconnect(); };
}
