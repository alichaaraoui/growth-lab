// Live differential growth simulator, drawn in the Growth Lab look:
// black line on the grey tile, controls in the left panel.
import { DifferentialGrowth, DEFAULTS } from '../engine/growth.js';
import { SEEDS, fromStroke } from '../engine/seeds.js';
import { rangeRow, bindRows } from '../ui/controls.js';
import { shapePicker, onPick, setPicked } from '../ui/shapes.js';
import { stainPicker, onStain, applySlide, rampCSS, rampRGB, DEFAULT_STAIN, STAINS } from '../ui/stains.js';

const SNAP_MAX = 80;   // overlay: at most this many past outlines kept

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

export function mountSimulator(panel, tileHost) {
  const sim = new DifferentialGrowth();
  let shape = 'circle', running = !matchMedia('(prefers-reduced-motion: reduce)').matches, drawing = false;
  let stroke = null, raf = 0, alive = true, view = null, done = false;
  let stain = DEFAULT_STAIN, viewMode = 'line', snaps = [], snapEvery = 6, lastSnap = 0;

  /* ---------- panel ---------- */
  panel.innerHTML = `
    ${shapePicker('simShape', Object.keys(SEEDS).map(k => { const s = SEEDS[k](); return { value: k, label: k[0].toUpperCase() + k.slice(1), pts: s.points, closed: s.closed }; })
      .concat([{ value: 'draw', label: 'Draw your own', special: 'draw' }]), 'circle')}
    ${stainPicker(stain, ['line', 'fill', 'overlay'], viewMode)}
    <div class="h">Forces</div>
    ${RULES.map(([, label, key, lo, hi, st]) => rangeRow({ key, label, min: lo, max: hi, step: st, value: DEFAULTS[key], dp: 3 })).join('')}
    <div class="h">Geometry</div>
    ${GEOMETRY.map(([label, key, lo, hi, st]) => rangeRow({ key, label, min: lo, max: hi, step: st, value: DEFAULTS[key], dp: 2 })).join('')}
    <div class="h ro">Readout</div>
    <dl><dt>Nodes:</dt><dd id="rNodes">0</dd><dt>Iteration:</dt><dd id="rIter">0</dd><dt>Longest edge:</dt><dd id="rEdge">0</dd></dl>
    <div class="acts">
      <button class="pill open-tool" id="simPlay"></button>
      <button class="pill" id="simStep">Step</button>
      <button class="pill" id="simReset">Reset</button>
      <button class="pill" id="simSave">Download</button>
    </div>`;
  const q = s => panel.querySelector(s);
  bindRows(panel);
  onPick(q('#simShape'), v => choose(v));

  /* ---------- tile ---------- */
  tileHost.innerHTML = `<div class="tile wide fixed simtile"><canvas></canvas><span class="tag" id="simTag"></span></div>`;
  const tile = tileHost.querySelector('.simtile'), cv = tile.querySelector('canvas'), ctx = cv.getContext('2d');
  const tag = tile.querySelector('#simTag');
  applySlide(tile, stain);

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

  // paint the specimen into any 2D context: age-coloured line, optional body, optional overlay of past outlines
  function paint(c, P, lw) {
    const cols = rampCSS(stain, 24), it = Math.max(1, sim.iteration);
    c.lineJoin = 'round'; c.lineCap = 'round';
    if (drawing) {
      if (!stroke || stroke.length < 2) return;
      c.strokeStyle = cols[23]; c.lineWidth = lw; c.beginPath();
      stroke.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.stroke(); return;
    }
    const pts = sim.nodes, n = pts.length; if (n < 2) return;
    if (viewMode === 'overlay') {
      c.lineWidth = lw * 0.75; c.globalAlpha = 0.6;
      for (const sn of snaps) {
        c.strokeStyle = cols[Math.round(23 * sn.it / it)]; c.beginPath();
        for (let i = 0; i < sn.pts.length; i += 2) { const [x, y] = P({ x: sn.pts[i], y: sn.pts[i + 1] }); i ? c.lineTo(x, y) : c.moveTo(x, y); }
        if (sim.closed) c.closePath(); c.stroke();
      }
      c.globalAlpha = 1;
    }
    if (viewMode === 'fill' && sim.closed) {
      const [r, g, b] = rampRGB(stain, 0.8); c.fillStyle = `rgba(${r},${g},${b},0.55)`; c.beginPath();
      pts.forEach((p, i) => { const [x, y] = P(p); i ? c.lineTo(x, y) : c.moveTo(x, y); }); c.closePath(); c.fill();
    }
    // the outline, each segment coloured by when its newer end was born: old growth -> new growth
    // ages are spread by rank (most nodes are young because edges keep splitting), so the whole ramp shows
    const births = Float64Array.from(pts, p => p.b || 0).sort();
    const rank = v => { let lo = 0, hi = n; while (lo < hi) { const m = (lo + hi) >> 1; births[m] < v ? lo = m + 1 : hi = m; } return lo / n; };
    const paths = Array.from({ length: 24 }, () => new Path2D()), last = sim.closed ? n : n - 1;
    for (let i = 0; i < last; i++) {
      const a = pts[i], b = pts[(i + 1) % n], k = Math.round(23 * rank(Math.max(a.b || 0, b.b || 0)));
      const [x0, y0] = P(a), [x1, y1] = P(b); paths[k].moveTo(x0, y0); paths[k].lineTo(x1, y1);
    }
    c.lineWidth = lw; paths.forEach((p, k) => { c.strokeStyle = cols[k]; c.stroke(p); });
  }
  function draw() {
    if (!view) return;
    ctx.clearRect(0, 0, cv.width, cv.height);
    paint(ctx, toPx, 1.5 * (devicePixelRatio || 1));
  }
  function snapshot() {
    if (sim.iteration - lastSnap < snapEvery) return;
    lastSnap = sim.iteration;
    const a = new Float32Array(sim.nodes.length * 2); sim.nodes.forEach((p, i) => { a[2 * i] = p.x; a[2 * i + 1] = p.y; });
    snaps.push({ it: sim.iteration, pts: a });
    if (snaps.length > SNAP_MAX) { snaps = snaps.filter((_, i) => i % 2 === 0); snapEvery *= 2; }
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
    sim.seed(points, closed); done = false; view = null; snaps = []; snapEvery = 6; lastSnap = -99; snapshot(); fit(); draw(); readout();
  }
  function choose(k) {
    shape = k;
    const pk = q('#simShape'); if (pk) setPicked(pk, k);
    if (k === 'draw') { drawing = true; stroke = null; running = false; sim.nodes = []; view = { cx: 0, cy: 0, half: 30 }; draw(); readout(); return; }
    drawing = false; const s = SEEDS[k](); seed(s.points, s.closed);
  }

  /* ---------- loop: as many steps per frame as fit in ~10 ms ---------- */
  let lastRead = 0;
  function frame(t) {
    if (!alive) return;
    if (running && !done && !document.hidden) {
      const t0 = performance.now();
      do { sim.step(); snapshot(); } while (performance.now() - t0 < 10 && sim.nodes.length < MAX_NODES);
      if (sim.nodes.length >= MAX_NODES) { done = true; running = false; view = null; }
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
    sim.params[k] = +e.target.value;
  });
  q('#simPlay').onclick = () => { if (done) return; if (!sim.nodes.length) return; running = !running; readout(); };
  q('#simStep').onclick = () => { if (!sim.nodes.length || done) return; running = false; sim.step(); snapshot(); fit(); draw(); readout(); };
  onStain(panel, ({ stain: s, view: v }) => { if (s) { stain = s; applySlide(tile, s); } if (v) viewMode = v; draw(); });
  q('#simReset').onclick = () => choose(shape === 'draw' ? 'circle' : shape);
  q('#simSave').onclick = () => {
    const out = document.createElement('canvas'); out.width = out.height = 2048; const o = out.getContext('2d');
    o.fillStyle = STAINS[stain].slide; o.fillRect(0, 0, 2048, 2048);
    const s = 2048 / (2 * view.half);
    paint(o, p => [1024 + (p.x - view.cx) * s, 1024 + (p.y - view.cy) * s], 3);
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
