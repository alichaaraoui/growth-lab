// Live V6.5 growth network: pick a shape, place points or draw, and the network grows it
// one step (16 simulator iterations) at a time. Images only: input = the shape now and one
// step ago, output = the shape one step later. Drawn as a black line in the Growth Lab look.
import * as S from '../engine/v6sim.js';
import { rangeRow, bindRows, syncRow } from '../ui/controls.js';
import { SHAPES, shapePicker, onPick, setPicked } from '../ui/shapes.js';
import { stainPicker, onStain, applySlide, rampCSS, rampLUT, rampRGB, DEFAULT_STAIN, STAINS } from '../ui/stains.js';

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

export function mountNeural(panel, host, opts = {}) {
  const CMP = !!opts.compare;   // M4: grow the real simulator beside the network from the same start
  let startPts = null, simGen = null, curve = null, hist = [], view = -1, viewField = null;
  let alive = true, mode = 'Circle', state = 'input', run = 0, stepMs = 420;
  let points = [], stroke = null, fill = null, prev = null, step = 0, msAvg = 0, done = '';
  let fieldA = null, fieldB = null, t0 = 0, raf = 0, loaded = false;
  let stain = DEFAULT_STAIN, viewMode = 'line', born = null, segHist = [], ageKey = '';
  const ageCv = document.createElement('canvas'); ageCv.width = ageCv.height = R; const ageG = ageCv.getContext('2d'), ageImg = ageG.createImageData(R, R);

  panel.innerHTML = `
    ${shapePicker('nnShape', Object.keys(SHAPES).map(k => ({ value: k, label: k, pts: SHAPES[k] }))
      .concat([{ value: 'Points', label: 'Place points', special: 'points' }, { value: 'Draw', label: 'Draw your own', special: 'draw' }, { value: 'Random', label: 'Random', special: 'random' }]), 'Circle')}
    ${stainPicker(stain, ['line', 'fill', 'overlay'], viewMode)}
    <div class="h">Playback</div>
    ${rangeRow({ id: 'nnSpeed', label: 'Speed', min: 0.25, max: 3, step: 0.25, value: 1, suffix: '×' })}
    ${CMP ? rangeRow({ id: 'nnScrub', label: 'Stage', min: 0, max: 0, step: 1, value: 0, dp: 0 }) : ''}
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
    const cols = rampCSS(stain, 24), lw = 1.5 * d, at = view >= 0 ? view : step;
    ctx.strokeStyle = cols[20]; ctx.fillStyle = cols[20]; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
    const v = view >= 0 ? viewField : field();
    if (v) {
      if (viewMode === 'fill') { paintAge(at); ctx.drawImage(ageCv, 0, 0, R * s, R * s); }
      if (viewMode === 'overlay') {
        ctx.globalAlpha = 0.6; ctx.lineWidth = lw * 0.75;
        for (let j = 0; j <= Math.min(at, segHist.length - 1); j++) {
          const sg = segHist[j]; ctx.strokeStyle = cols[Math.round(23 * j / Math.max(1, at))]; ctx.beginPath();
          for (let i = 0; i < sg.length; i += 4) { ctx.moveTo(sg[i] * s, sg[i + 1] * s); ctx.lineTo(sg[i + 2] * s, sg[i + 3] * s); }
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }
      // the outline, each piece coloured by the step its pixels first filled: old growth -> new growth
      const segs = trace(v), paths = Array.from({ length: 24 }, () => new Path2D());
      for (let i = 0; i < segs.length; i += 4) {
        const mx = (segs[i] + segs[i + 2]) / 2, my = (segs[i + 1] + segs[i + 3]) / 2;
        let b = Infinity; const x0 = Math.floor(mx), y0 = Math.floor(my);
        for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) { const x = x0 + dx, y = y0 + dy; if (x >= 0 && y >= 0 && x < R && y < R && born[y * R + x] < b) b = born[y * R + x]; }
        const kk = b === Infinity ? 23 : Math.round(23 * Math.min(1, b / Math.max(1, at)));
        paths[kk].moveTo(segs[i] * s, segs[i + 1] * s); paths[kk].lineTo(segs[i + 2] * s, segs[i + 3] * s);
      }
      ctx.lineWidth = lw; paths.forEach((p, j) => { ctx.strokeStyle = cols[j]; ctx.stroke(p); });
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
        const pathOf = cc => { const P = new Path2D(); cc.forEach((p, i) => (i ? P.lineTo : P.moveTo).call(P, toPx(p[0]) * s, toPx(p[1]) * s)); P.closePath(); return P; };
        ctx2.save(); ctx2.translate(ox, oy); ctx2.lineJoin = 'round';
        if (viewMode === 'overlay') {
          ctx2.globalAlpha = 0.6; ctx2.lineWidth = lw * 0.75;
          for (let j = 0; j <= Math.min(at, hist.length - 1); j++) { ctx2.strokeStyle = cols[Math.round(23 * j / Math.max(1, at))]; ctx2.stroke(pathOf(hist[j].curve)); }
          ctx2.globalAlpha = 1;
        }
        const P = pathOf(c);
        if (viewMode === 'fill') { const [r, g, b] = rampRGB(stain, 0.8); ctx2.fillStyle = `rgba(${r},${g},${b},0.55)`; ctx2.fill(P); }
        ctx2.strokeStyle = cols[16]; ctx2.lineWidth = lw; ctx2.stroke(P); ctx2.restore();
      }
    }
  }
  // the body, each pixel coloured by the step it first filled (cached per stage and stain)
  function paintAge(at) {
    const key = `${at}|${stain}|${view}|${step}`; if (key === ageKey) return; ageKey = key;
    const f = view >= 0 ? hist[view].fill : fill, lut = rampLUT(stain), px = ageImg.data;
    for (let i = 0; i < N; i++) {
      if (!f || !f[i]) { px[i * 4 + 3] = 0; continue; }
      const c = lut[Math.round(255 * Math.min(1, born[i] / Math.max(1, at)))];
      px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = 215;
    }
    ageG.putImageData(ageImg, 0, 0);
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
      const sc = q('#nnScrub'); sc.max = Math.max(0, hist.length - 1); sc.value = at; sc.disabled = state === 'growing'; syncRow(sc);
    }
  }

  function setStart(pts) {
    run++; state = 'input'; step = 0; done = ''; msAvg = 0;
    fill = pts ? S.renderFill(pts) : null; prev = fill;
    fieldA = null; fieldB = fill ? sdf(fill) : null; t0 = 0;
    startPts = pts; view = -1; hist = []; curve = pts; ageKey = '';
    born = new Float32Array(N).fill(Infinity); if (fill) for (let i = 0; i < N; i++) if (fill[i]) born[i] = 0;
    segHist = fieldB ? [trace(fieldB)] : [];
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
      for (let i = 0; i < N; i++) if (fill[i] && born[i] === Infinity) born[i] = step;
      segHist.push(trace(fieldB));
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
  bindRows(panel);
  host.querySelectorAll('.simtile').forEach(t => applySlide(t, stain));
  onStain(panel, ({ stain: st, view: v }) => { if (st) { stain = st; ageKey = ''; host.querySelectorAll('.simtile').forEach(t => applySlide(t, st)); } if (v) { viewMode = v; } });
  onPick(q('#nnShape'), v => choose(v));
  q('#nnSpeed').addEventListener('input', e => { const v = +e.target.value; stepMs = 420 / v; });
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
    const g = out.getContext('2d'), sz = Math.min(cv.width, cv.height), [ox, oy] = off();
    g.fillStyle = STAINS[stain].slide; g.fillRect(0, 0, 2048, 2048);
    g.drawImage(cv, ox, oy, sz, sz, 0, 0, 2048, 2048);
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
