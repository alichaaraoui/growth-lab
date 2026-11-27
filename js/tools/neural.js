// Live V6.5 growth network: pick a shape, place points or draw, and the network grows it
// one step (16 simulator iterations) at a time. Images only: input = the shape now and one
// step ago, output = the shape one step later. Drawn as a black line in the Growth Lab look.
import * as S from '../engine/v6sim.js';

const R = S.RES, N = R * R, MAX_STEPS = 200;
let worker = null, ready = null, jobs = new Map(), jobId = 0, ep = '', META = { iters_per_step: 16 };
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

function load(onProgress) {
  if (ready) return ready;
  ready = (async () => {
    META = await (await fetch('models/model_v65.json')).json();
    worker = new Worker('js/tools/neural-worker.js');
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data: m }) => {
        if (m.type === 'progress') { onProgress?.(m.p); return; }
        if (m.type === 'loaded') { ep = m.ep; m.ok ? resolve() : reject(new Error('model failed to load')); return; }
        const job = jobs.get(m.id); if (!job) return;
        jobs.delete(m.id);
        m.type === 'result' ? job.resolve(m) : job.reject(new Error(m.msg));
      };
      worker.postMessage({ type: 'load', url: new URL('models/' + META.onnx, location.href).href,
        base: new URL('.', location.href).href, eps: isIOS || !navigator.gpu ? ['wasm'] : ['webgpu', 'wasm'] });
    });
  })();
  ready.catch(() => { ready = null; });
  return ready;
}
let queue = Promise.resolve();
function modelStep(fill, prev) {
  const job = queue.then(() => new Promise((resolve, reject) => {
    const id = ++jobId; jobs.set(id, { resolve, reject });
    worker.postMessage({ type: 'run', id, R, fill: fill.slice(), prev: prev.slice(), params: null });
  }));
  queue = job.catch(() => {});
  return job;
}

/* ---------- one closed line: largest 8-connected piece, holes filled ---------- */
const _lab = new Int32Array(N), _q = new Int32Array(N);
function oneLine(fill) {
  _lab.fill(0);
  let best = 0, bestN = 0, id = 0;
  for (let s = 0; s < N; s++) {
    if (!fill[s] || _lab[s]) continue;
    id++; let h = 0, t = 0, n = 0; _q[t++] = s; _lab[s] = id;
    while (h < t) {
      const i = _q[h++], x = i % R, y = (i / R) | 0; n++;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx, yy = y + dy;
        if ((dx || dy) && xx >= 0 && xx < R && yy >= 0 && yy < R) { const j = yy * R + xx; if (fill[j] && !_lab[j]) { _lab[j] = id; _q[t++] = j; } }
      }
    }
    if (n > bestN) { bestN = n; best = id; }
  }
  const out = new Float32Array(N);
  if (!best) return out;
  for (let i = 0; i < N; i++) out[i] = _lab[i] === best ? 1 : 0;
  const seen = _lab; seen.fill(0); let h = 0, t = 0;
  for (let k = 0; k < R; k++) for (const i of [k, (R - 1) * R + k, k * R, k * R + R - 1]) if (!out[i] && !seen[i]) { seen[i] = 1; _q[t++] = i; }
  while (h < t) { const i = _q[h++], x = i % R; for (const j of [x > 0 ? i - 1 : -1, x < R - 1 ? i + 1 : -1, i - R, i + R]) if (j >= 0 && j < N && !out[j] && !seen[j]) { seen[j] = 1; _q[t++] = j; } }
  for (let i = 0; i < N; i++) if (!out[i] && !seen[i]) out[i] = 1;
  return out;
}

/* ---------- signed distance field, so the outline can morph smoothly between steps ---------- */
const CLAMP = 14, SQ2 = Math.SQRT2, _din = new Float32Array(N), _dout = new Float32Array(N);
function chamfer(d) {
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    const i = y * R + x; let v = d[i]; if (v === 0) continue;
    if (x > 0) v = Math.min(v, d[i - 1] + 1);
    if (y > 0) { v = Math.min(v, d[i - R] + 1); if (x > 0) v = Math.min(v, d[i - R - 1] + SQ2); if (x < R - 1) v = Math.min(v, d[i - R + 1] + SQ2); }
    d[i] = v;
  }
  for (let y = R - 1; y >= 0; y--) for (let x = R - 1; x >= 0; x--) {
    const i = y * R + x; let v = d[i]; if (v === 0) continue;
    if (x < R - 1) v = Math.min(v, d[i + 1] + 1);
    if (y < R - 1) { v = Math.min(v, d[i + R] + 1); if (x < R - 1) v = Math.min(v, d[i + R + 1] + SQ2); if (x > 0) v = Math.min(v, d[i + R - 1] + SQ2); }
    d[i] = v;
  }
}
function sdf(fill) {
  for (let i = 0; i < N; i++) { _din[i] = fill[i] ? 1e4 : 0; _dout[i] = fill[i] ? 0 : 1e4; }
  chamfer(_din); chamfer(_dout);
  const v = new Float32Array(N);
  for (let i = 0; i < N; i++) v[i] = Math.max(-CLAMP, Math.min(CLAMP, fill[i] ? 0.5 - _din[i] : _dout[i] - 0.5));
  return v;
}
const CASES = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], []];
function trace(v) {
  const segs = [], f = (a, b) => a / (a - b);
  for (let y = 0; y < R - 1; y++) for (let x = 0; x < R - 1; x++) {
    const a = v[y * R + x], b = v[y * R + x + 1], c = v[(y + 1) * R + x + 1], d = v[(y + 1) * R + x];
    const k = (a < 0) | ((b < 0) << 1) | ((c < 0) << 2) | ((d < 0) << 3);
    if (k === 0 || k === 15) continue;
    const E = [[x + f(a, b), y], [x + 1, y + f(b, c)], [x + f(d, c), y + 1], [x, y + f(a, d)]];
    for (const [i, j] of CASES[k]) segs.push(E[i][0], E[i][1], E[j][0], E[j][1]);
  }
  return segs;
}
function touchesEdge(fill, m = 3) {
  for (let i = 0; i < R; i++) for (let j = 0; j < m; j++)
    if (fill[j * R + i] || fill[(R - 1 - j) * R + i] || fill[i * R + j] || fill[i * R + R - 1 - j]) return true;
  return false;
}

/* ---------- start shapes (world units; the canvas spans +/-54, same scale as training) ---------- */
const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i * 2 * Math.PI / n));
const poly = (n, r, rot = -Math.PI / 2) => ring(n, a => [r * Math.cos(a + rot), r * Math.sin(a + rot)]);
const star = (k, r1, r2) => ring(2 * k, a => { const i = Math.round(a / (Math.PI / k)), r = i % 2 ? r2 : r1; return [r * Math.cos(a - Math.PI / 2), r * Math.sin(a - Math.PI / 2)]; });
function crescent() {
  const out = [], d = Math.PI / 180;
  for (let t = 36; t <= 324; t += 12) out.push([18 * Math.cos(t * d), 18 * Math.sin(t * d)]);
  for (let t = 305; t >= 55; t -= 12) out.push([7 + 13 * Math.cos(t * d), 13 * Math.sin(t * d)]);
  return out;
}
const SHAPES = {
  Circle: poly(24, 16), Ellipse: ring(24, a => [21 * Math.cos(a), 11 * Math.sin(a)]), Triangle: poly(3, 19),
  Square: [[-14, -14], [14, -14], [14, 14], [-14, 14]], Rectangle: [[-21, -10], [21, -10], [21, 10], [-21, 10]],
  Pentagon: poly(5, 18), Hexagon: poly(6, 18), Heptagon: poly(7, 18), Octagon: poly(8, 18, -Math.PI / 8),
  'Star 5': star(5, 20, 8), 'Star 6': star(6, 20, 10), 'Star 8': star(8, 20, 11),
  Cross: [[-5, -18], [5, -18], [5, -5], [18, -5], [18, 5], [5, 5], [5, 18], [-5, 18], [-5, 5], [-18, 5], [-18, -5], [-5, -5]],
  'L-shape': [[-14, -19], [-4, -19], [-4, 8], [16, 8], [16, 18], [-14, 18]],
  Crescent: crescent(),
  Blob: ring(32, a => { const r = 16 + 3 * Math.sin(3 * a) + 2 * Math.cos(5 * a + 1); return [r * Math.cos(a), r * Math.sin(a)]; }),
};

export function mountNeural(panel, host, opts = {}) {
  const CMP = !!opts.compare;   // M4: grow the real simulator beside the network from the same start
  let startPts = null, simGen = null, curve = null, hist = [], view = -1, viewField = null;
  let alive = true, mode = 'Circle', state = 'input', run = 0, stepMs = 420;
  let points = [], stroke = null, fill = null, prev = null, step = 0, msAvg = 0, done = '';
  let fieldA = null, fieldB = null, t0 = 0, raf = 0, loaded = false;

  panel.innerHTML = `
    <div class="h">Start</div>
    <div class="chips" id="nnShapes">${Object.keys(SHAPES).map(k => `<button data-nn="${k}">${k}</button>`).join('')}<button data-nn="Points">Points</button><button data-nn="Draw">Draw</button><button data-nn="Random">Random</button></div>
    <div class="h">Playback</div>
    <div class="ctl"><span></span><span>Speed</span><input type="range" min="0.25" max="3" step="0.25" value="1" id="nnSpeed"><output>1×</output></div>
    ${CMP ? '<div class="ctl"><span></span><span>Stage</span><input type="range" min="0" max="0" step="1" value="0" id="nnScrub"><output>0</output></div>' : ''}
    <div class="h ro">Readout</div>
    <dl><dt>Step:</dt><dd id="nnStep">0</dd><dt>Simulator iterations:</dt><dd id="nnIters">0</dd><dt>Time per step:</dt><dd id="nnMs">—</dd><dt>Runs on:</dt><dd id="nnEp">—</dd></dl>
    <div class="acts">
      <button class="pill open-tool" id="nnGrow">Grow</button>
      <button class="pill" id="nnStepBtn">Step</button>
      <button class="pill" id="nnReset">Reset</button>
      <button class="pill" id="nnSave">Download</button>
    </div>`;
  host.innerHTML = CMP
    ? `<div class="cmp"><div class="tile fixed simtile"><canvas></canvas><span class="tag" id="nnTag">Loading the network</span></div><div class="tile fixed simtile" style="cursor:default"><canvas id="simCv"></canvas><span class="tag" id="simTag">Simulator</span></div></div>`
    : `<div class="tile wide fixed simtile"><canvas></canvas><span class="tag" id="nnTag">Loading the network</span></div>`;
  const q = s => panel.querySelector(s), cv = host.querySelector('canvas'), ctx = cv.getContext('2d'), tag = host.querySelector('#nnTag');
  const cv2 = host.querySelector('#simCv'), ctx2 = cv2 && cv2.getContext('2d'), tag2 = host.querySelector('#simTag');

  const size = () => { for (const c of [cv, cv2]) { if (!c) continue; const r = c.getBoundingClientRect(), d = devicePixelRatio || 1; c.width = Math.round(r.width * d); c.height = Math.round(r.height * d); } };
  const ro = new ResizeObserver(() => { size(); draw(); }); ro.observe(host);
  const k = () => Math.min(cv.width, cv.height) / R;
  const off = () => [(cv.width - R * k()) / 2, (cv.height - R * k()) / 2];
  const toPx = p => (p + S.WIN) * (R / (2 * S.WIN));

  function field() {
    if (!fieldB) return null;
    const a = Math.min(1, (performance.now() - t0) / stepMs);
    if (!fieldA || a >= 1) return fieldB;
    const v = new Float32Array(N); for (let i = 0; i < N; i++) v[i] = fieldA[i] + a * (fieldB[i] - fieldA[i]); return v;
  }
  function draw() {
    ctx.clearRect(0, 0, cv.width, cv.height);
    const s = k(), [ox, oy] = off(), d = devicePixelRatio || 1;
    ctx.save(); ctx.translate(ox, oy);
    ctx.strokeStyle = '#111'; ctx.fillStyle = '#111'; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const v = view >= 0 ? viewField : field();
    if (v) {
      const segs = trace(v); ctx.lineWidth = 1.5 * d; ctx.beginPath();
      for (let i = 0; i < segs.length; i += 4) { ctx.moveTo(segs[i] * s, segs[i + 1] * s); ctx.lineTo(segs[i + 2] * s, segs[i + 3] * s); }
      ctx.stroke();
    } else if (mode === 'Points') {
      for (const p of points) { ctx.beginPath(); ctx.arc(toPx(p[0]) * s, toPx(p[1]) * s, 3 * d, 0, 7); ctx.fill(); }
      if (points.length >= 3) { const o = S.orderPoints(points); ctx.lineWidth = 1 * d; ctx.setLineDash([4 * d, 4 * d]); ctx.beginPath(); o.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, toPx(p[0]) * s, toPx(p[1]) * s)); ctx.closePath(); ctx.stroke(); }
    } else if (stroke) {
      ctx.lineWidth = 1.5 * d; ctx.beginPath(); stroke.forEach((p, i) => (i ? ctx.lineTo : ctx.moveTo).call(ctx, toPx(p[0]) * s, toPx(p[1]) * s)); ctx.stroke();
    }
    ctx.restore();
    if (CMP) {
      ctx2.clearRect(0, 0, cv2.width, cv2.height);
      const c = view >= 0 ? hist[view].curve : curve;
      if (c && c.length > 2) {
        ctx2.save(); ctx2.translate(ox, oy); ctx2.strokeStyle = '#111'; ctx2.lineWidth = 1.5 * d; ctx2.lineJoin = 'round'; ctx2.beginPath();
        c.forEach((p, i) => (i ? ctx2.lineTo : ctx2.moveTo).call(ctx2, toPx(p[0]) * s, toPx(p[1]) * s)); ctx2.closePath(); ctx2.stroke(); ctx2.restore();
      }
    }
  }
  function loop() { if (!alive) return; draw(); raf = requestAnimationFrame(loop); }

  function readout() {
    q('#nnStep').textContent = step;
    q('#nnIters').textContent = (step * (META.iters_per_step || 16)).toLocaleString();
    q('#nnMs').textContent = msAvg ? `${Math.round(msAvg)} ms` : '—';
    q('#nnEp').textContent = ep ? (ep === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)') : '—';
    q('#nnGrow').textContent = state === 'growing' ? 'Pause' : done ? 'Done' : 'Grow';
    tag.textContent = !loaded ? tag.textContent : done ? done
      : state === 'input' ? (mode === 'Points' ? `Click to place points · ${points.length} placed` : mode === 'Draw' ? 'Draw a closed shape' : `${mode} · press Grow`)
      : `${mode} · step ${step}`;
    panel.querySelectorAll('[data-nn]').forEach(b => b.classList.toggle('on', b.dataset.nn === mode));
    if (CMP) {
      const at = view >= 0 ? view : step, it = (at * (META.iters_per_step || 16)).toLocaleString();
      if (loaded && state !== 'input' && !done || view >= 0) tag.textContent = `V6.5 growth network · step ${at}`;
      tag2.textContent = `Simulator · ${it} iterations`;
      const sc = q('#nnScrub'); sc.max = Math.max(0, hist.length - 1); sc.value = at; sc.nextElementSibling.textContent = at; sc.disabled = state === 'growing';
    }
  }

  function setStart(pts) {
    run++; state = 'input'; step = 0; done = ''; msAvg = 0;
    fill = pts ? S.renderFill(pts) : null; prev = fill;
    fieldA = null; fieldB = fill ? sdf(fill) : null; t0 = 0;
    startPts = pts; view = -1; hist = []; curve = pts;
    if (CMP && pts) { simGen = S.grow(pts.map(p => [p[0], p[1]]), META.iters_per_step || 16); hist.push({ fill: Uint8Array.from(fill), curve: pts }); }
    readout();
  }
  function choose(m) {
    mode = m; points = []; stroke = null;
    if (m === 'Points' || m === 'Draw') setStart(null);
    else if (m === 'Random') setStart(S.randomStart());
    else setStart(SHAPES[m]);
  }
  function startFromInput() {
    if (fill) return true;
    let pts = null;
    if (mode === 'Points' && points.length >= 3) pts = S.orderPoints(points);
    if (!pts || S.polygonArea(pts) < 20) { tag.textContent = 'Place at least three points, spread out'; return false; }
    setStart(pts); return true;
  }

  async function grow(once = false) {
    if (!startFromInput()) return;
    const my = run; state = 'growing'; view = -1; readout();
    while (alive && my === run && state === 'growing') {
      const t = performance.now();
      const r = await modelStep(fill, prev);
      if (!alive || my !== run) return;
      const next = oneLine(r.next);
      msAvg = msAvg ? msAvg * 0.8 + r.ms * 0.2 : r.ms;
      prev = fill; fill = next; step++;
      if (CMP) { curve = simGen.next().value; hist.push({ fill: Uint8Array.from(fill), curve }); }
      fieldA = field() || fieldB; fieldB = sdf(fill); t0 = performance.now();
      readout();
      if (!fill.some(v => v)) { done = 'The shape vanished'; state = 'paused'; }
      else if (touchesEdge(fill)) { done = `Reached the edge · step ${step}`; state = 'paused'; }
      else if (step >= MAX_STEPS) { done = `Stopped at ${MAX_STEPS} steps`; state = 'paused'; }
      if (once) { state = 'paused'; }
      readout();
      const wait = stepMs - (performance.now() - t);
      if (wait > 0) await new Promise(res => setTimeout(res, wait));
    }
  }

  /* ---------- events ---------- */
  panel.addEventListener('click', e => { const b = e.target.closest('[data-nn]'); if (b) choose(b.dataset.nn); });
  q('#nnSpeed').addEventListener('input', e => { const v = +e.target.value; stepMs = 420 / v; e.target.nextElementSibling.textContent = v + '×'; });
  q('#nnGrow').onclick = () => { if (!loaded || done) return; if (state === 'growing') { state = 'paused'; readout(); } else grow(); };
  q('#nnStepBtn').onclick = () => { if (!loaded || done || state === 'growing') return; grow(true); };
  q('#nnReset').onclick = () => choose(mode);
  if (CMP) q('#nnScrub').addEventListener('input', e => {
    if (state === 'growing') return;
    const i = +e.target.value; view = i >= hist.length - 1 ? -1 : i;
    viewField = view >= 0 ? sdf(Float32Array.from(hist[view].fill)) : null; readout();
  });
  q('#nnSave').onclick = () => {
    if (!fieldB) return;
    const out = document.createElement('canvas'); out.width = out.height = 2048;
    const g = out.getContext('2d'), s = 2048 / R, segs = trace(fieldB);
    g.fillStyle = '#fff'; g.fillRect(0, 0, 2048, 2048); g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#111'; g.beginPath();
    for (let i = 0; i < segs.length; i += 4) { g.moveTo(segs[i] * s, segs[i + 1] * s); g.lineTo(segs[i + 2] * s, segs[i + 3] * s); }
    g.stroke();
    const a = document.createElement('a'); a.download = `growth-lab-v65-${mode.replace(/\W+/g, '-').toLowerCase()}-step${step}.png`; a.href = out.toDataURL('image/png'); a.click();
  };

  const toWorld = e => {
    const r = cv.getBoundingClientRect(), d = cv.width / r.width, s = k(), [ox, oy] = off();
    const px = ((e.clientX - r.left) * d - ox) / s, py = ((e.clientY - r.top) * d - oy) / s;
    return [px * (2 * S.WIN) / R - S.WIN, py * (2 * S.WIN) / R - S.WIN];
  };
  cv.addEventListener('pointerdown', e => {
    if (state !== 'input' || fill) return;
    if (mode === 'Points') { points.push(toWorld(e)); readout(); return; }
    if (mode === 'Draw') { cv.setPointerCapture(e.pointerId); stroke = [toWorld(e)]; }
  });
  cv.addEventListener('pointermove', e => { if (mode === 'Draw' && stroke && !fill) stroke.push(toWorld(e)); });
  cv.addEventListener('pointerup', () => {
    if (mode !== 'Draw' || !stroke || fill) return;
    const pts = stroke.length > 8 ? S.resampleClosed(stroke, 1) : null; stroke = null;
    if (pts && S.polygonArea(pts) >= 20) { setStart(pts); if (loaded) grow(); } else tag.textContent = 'Draw a bigger closed shape';
  });

  size(); choose('Circle'); loop();
  load(p => { if (alive) tag.textContent = `Loading the network · ${Math.round(p * 100)}%`; })
    .then(() => { loaded = true; if (alive) readout(); })
    .catch(() => { tag.textContent = 'The network could not load in this browser'; });
  return () => { alive = false; run++; cancelAnimationFrame(raf); ro.disconnect(); };
}
