// Live CVAE v4.2: pick a start shape and growth stage, the network invents a pattern.
// Same network, inputs and one-line cleanup as the cvae-growth app; drawn in the Growth Lab look.
import { rangeRow, bindRows } from '../ui/controls.js';
import { shapePicker, onPick, CVAE_ICON } from '../ui/shapes.js';
import { stainPicker, onStain, applySlide, rampCSS, rampLUT, rampRGB, DEFAULT_STAIN, STAINS } from '../ui/stains.js';

let META = null, worker = null, ready = null, jobs = new Map(), jobId = 0, ep = '';
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

// load the model once per visit, only when the tool is opened
function load(onProgress) {
  if (ready) return ready;
  ready = (async () => {
    META = await (await fetch('models/model.json')).json();
    worker = new Worker('js/tools/cvae-worker.js');
    return new Promise((resolve, reject) => {
      worker.onmessage = ({ data: m }) => {
        if (m.type === 'progress') { onProgress?.(m.p); return; }
        if (m.type === 'loaded') { ep = m.ep; m.ok ? resolve() : reject(new Error('model failed to load')); return; }
        const job = jobs.get(m.id); if (!job) return;
        jobs.delete(m.id);
        m.type === 'result' ? job.resolve(m) : job.reject(new Error(m.msg));
      };
      worker.postMessage({ type: 'load', url: new URL('models/' + META.onnx + '?v=' + META.onnx_hash, location.href).href,
        base: new URL('.', location.href).href,
        eps: isIOS || !navigator.gpu ? ['wasm'] : ['webgpu', 'wasm'] });
    });
  })();
  ready.catch(() => { ready = null; });
  return ready;
}

/* ---------- random codes (same generator as the original app) ---------- */
function mulberry32(a) {
  return () => { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}
function gaussians(rand, n) {
  const out = new Float32Array(n);
  for (let i = 0; i < n; i += 2) {
    const u = Math.max(rand(), 1e-12), v = rand(), r = Math.sqrt(-2 * Math.log(u));
    out[i] = r * Math.cos(2 * Math.PI * v); if (i + 1 < n) out[i + 1] = r * Math.sin(2 * Math.PI * v);
  }
  return out;
}
const makeCode = s => { const r = mulberry32(s * 2654435761), ls = META.local_size, lc = Math.max(1, META.local_ch); return { zg: gaussians(r, META.latent), eps: gaussians(r, lc * ls * ls) }; };

let queue = Promise.resolve();
function generate(shape, stage, code, temp) {
  const job = queue.then(() => new Promise((resolve, reject) => {
    const id = ++jobId, nc = META.n_cond, cond = new Float32Array(nc), ls = META.local_size;
    const k = META.shapes.indexOf(shape); if (k >= 0) cond[k] = 1;
    cond[nc - 1] = stage;
    const eps = code.eps.map(v => v * temp);
    jobs.set(id, { resolve, reject });
    worker.postMessage({ type: 'run', id, feeds: {
      zg: { data: code.zg.slice(), dims: [1, META.latent] },
      eps: { data: eps, dims: [1, Math.max(1, META.local_ch), ls, ls] },
      cond: { data: cond, dims: [1, nc] },
    } }, [eps.buffer]);
  }));
  queue = job.catch(() => {});
  return job;
}

/* ---------- one closed line: largest 4-connected piece, holes filled (v4.2's one_line) ---------- */
function oneLine(logits) {
  const R = META.size, N = R * R, m = new Uint8Array(N), lab = new Int32Array(N), q = new Int32Array(N);
  for (let i = 0; i < N; i++) m[i] = logits[i] > 0 ? 1 : 0;
  let best = 0, bestN = 0, id = 0;
  const nb = (i, x) => [x > 0 ? i - 1 : -1, x < R - 1 ? i + 1 : -1, i - R, i + R];
  for (let s = 0; s < N; s++) {
    if (!m[s] || lab[s]) continue;
    id++; let h = 0, t = 0, n = 0; q[t++] = s; lab[s] = id;
    while (h < t) { const i = q[h++]; n++; for (const j of nb(i, i % R)) if (j >= 0 && j < N && m[j] && !lab[j]) { lab[j] = id; q[t++] = j; } }
    if (n > bestN) { bestN = n; best = id; }
  }
  const out = new Uint8Array(N);
  for (let i = 0; i < N; i++) out[i] = best && lab[i] === best ? 1 : 0;
  const seen = new Uint8Array(N); let h = 0, t = 0;
  for (let k = 0; k < R; k++) for (const i of [k, (R - 1) * R + k, k * R, k * R + R - 1]) if (!out[i] && !seen[i]) { seen[i] = 1; q[t++] = i; }
  while (h < t) { const i = q[h++]; for (const j of nb(i, i % R)) if (j >= 0 && j < N && !out[j] && !seen[j]) { seen[j] = 1; q[t++] = j; } }
  for (let i = 0; i < N; i++) if (!out[i] && !seen[i]) out[i] = 1;
  // a smooth field for the outline: the network's own logits where the cleanup kept them
  const L = 6, v = new Float32Array(N);
  for (let i = 0; i < N; i++) { const x = out[i] === m[i] ? -logits[i] : out[i] ? -L : L; v[i] = Math.max(-L, Math.min(L, x)); }
  return { field: v, pieces: id, mask: out };
}

/* marching squares at 0 -> segments in pixel units */
const CASES = [[], [[3, 0]], [[0, 1]], [[3, 1]], [[1, 2]], [[3, 0], [1, 2]], [[0, 2]], [[3, 2]],
  [[2, 3]], [[2, 0]], [[0, 1], [2, 3]], [[2, 1]], [[1, 3]], [[1, 0]], [[0, 3]], []];
function trace(v) {
  const R = META.size, segs = [], f = (a, b) => a / (a - b);
  for (let y = 0; y < R - 1; y++) for (let x = 0; x < R - 1; x++) {
    const a = v[y * R + x], b = v[y * R + x + 1], c = v[(y + 1) * R + x + 1], d = v[(y + 1) * R + x];
    const k = (a < 0) | ((b < 0) << 1) | ((c < 0) << 2) | ((d < 0) << 3);
    if (k === 0 || k === 15) continue;
    const E = [[x + f(a, b), y], [x + 1, y + f(b, c)], [x + f(d, c), y + 1], [x, y + f(a, d)]];
    for (const [i, j] of CASES[k]) segs.push(E[i][0], E[i][1], E[j][0], E[j][1]);
  }
  return segs;
}
// spec = { segs, mask?, born?, mode: 'line'|'fill'|'overlay', overlays?: [[segs, stage]], stain, color? }
// born = per pixel, the earliest growth stage (0..1) at which it is filled: colours the line / body by age
function paint(cv, spec, width) {
  if (!META) return;
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
  const g = cv.getContext('2d'), R = META.size, k = 0.86 * Math.min(cv.width, cv.height) / R;
  g.clearRect(0, 0, cv.width, cv.height);
  if (!spec || !spec.segs) return;
  const cols = rampCSS(spec.stain, 24), seg = (P, sg, i) => { P.moveTo(sg[i] * k, sg[i + 1] * k); P.lineTo(sg[i + 2] * k, sg[i + 3] * k); };
  g.save(); g.translate((cv.width - R * k) / 2, (cv.height - R * k) / 2); g.lineCap = 'round';
  if (spec.mode === 'fill' && spec.mask) {
    const img = new ImageData(R, R), lut = rampLUT(spec.stain);
    for (let i = 0; i < R * R; i++) if (spec.mask[i]) {
      const c = spec.born ? lut[Math.round(255 * Math.min(1, spec.born[i]))] : rampRGB(spec.stain, 0.8);
      img.data.set([c[0], c[1], c[2], 215], i * 4);
    }
    const o = document.createElement('canvas'); o.width = o.height = R; o.getContext('2d').putImageData(img, 0, 0);
    g.drawImage(o, 0, 0, R * k, R * k);
  }
  if (spec.mode === 'overlay' && spec.overlays) {
    g.globalAlpha = 0.65; g.lineWidth = width * d * 0.8;
    for (const [sg, st] of spec.overlays) { const P = new Path2D(); for (let i = 0; i < sg.length; i += 4) seg(P, sg, i); g.strokeStyle = cols[Math.round(23 * st)]; g.stroke(P); }
    g.globalAlpha = 1;
  }
  const paths = Array.from({ length: 24 }, () => new Path2D()), sg = spec.segs;
  for (let i = 0; i < sg.length; i += 4) {
    let kk = spec.color ?? 23;
    if (spec.born && spec.color == null) {
      const x = Math.floor((sg[i] + sg[i + 2]) / 2), y = Math.floor((sg[i + 1] + sg[i + 3]) / 2); let b = 1;
      for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) { const j = (y + dy) * R + x + dx; if (j >= 0 && j < R * R && spec.born[j] < b) b = spec.born[j]; }
      kk = Math.round(23 * b);
    }
    seg(paths[kk], sg, i);
  }
  g.lineWidth = width * d; paths.forEach((P, j) => { g.strokeStyle = cols[j]; g.stroke(P); });
  g.restore();
}

const cap = s => s[0].toUpperCase() + s.slice(1);

export function mountCVAE(panel, host) {
  let alive = true, shape = 'circle', stage = 1, temp = 0.4, seed = 1 + Math.floor(Math.random() * 99999);
  let main = null, strip = [], ms = 0, pieces = 0, token = 0;
  let stain = DEFAULT_STAIN, viewMode = 'line', mainMask = null, stripMasks = [], born = null;

  panel.innerHTML = `
    <div id="cvPick"><div class="h">Shape · <span class="pick-name">Loading the model…</span></div><div class="shapes"></div></div>
    ${stainPicker(stain, ['line', 'fill', 'overlay'], viewMode)}
    <div class="h">Pattern</div>
    ${rangeRow({ id: 'cvStage', label: 'Growth stage', min: 0.05, max: 1, step: 0.01, value: 1 })}
    ${rangeRow({ id: 'cvTemp', label: 'Randomness', min: 0, max: 1, step: 0.01, value: 0.4 })}
    <div class="h ro">Readout</div>
    <dl><dt>Code:</dt><dd id="cvSeed">—</dd><dt>Pieces:</dt><dd id="cvPieces">—</dd><dt>Time:</dt><dd id="cvMs">—</dd><dt>Runs on:</dt><dd id="cvEp">—</dd></dl>
    <div class="acts">
      <button class="pill open-tool" id="cvNew">New pattern</button>
      <button class="pill" id="cvSave">Download</button>
    </div>`;
  host.innerHTML = `
    <div class="tile wide fixed simtile" style="cursor:default"><canvas></canvas><span class="tag" id="cvTag">Loading the model</span></div>
    <div class="strip">${[0, 1, 2, 3, 4, 5].map(() => `<div class="tile mini"><canvas></canvas><span></span></div>`).join('')}</div>`;
  const q = s => panel.querySelector(s), mainCv = host.querySelector('.simtile canvas'), tag = host.querySelector('#cvTag');
  const minis = [...host.querySelectorAll('.mini')];
  bindRows(panel);

  function readout(busy) {
    q('#cvSeed').textContent = seed;
    q('#cvPieces').textContent = main ? `${pieces} before cleanup → 1 line` : '—';
    q('#cvMs').textContent = ms ? `${Math.round(ms)} ms per pattern` : '—';
    q('#cvEp').textContent = ep ? (ep === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)') : '—';
    tag.textContent = busy ? 'Thinking…' : `${cap(shape)} · stage ${stage.toFixed(2)}`;
    panel.querySelectorAll('[data-cv]').forEach(b => b.classList.toggle('on', b.dataset.cv === shape));
  }
  const G = () => META.grow_stages;
  const mainSpec = () => main && { segs: main, mask: mainMask, born, mode: viewMode, stain,
    overlays: strip.map((sg, i) => sg && [sg, G()[i]]).filter(Boolean) };
  const miniSpec = i => strip[i] && { segs: strip[i], mask: stripMasks[i], mode: viewMode === 'fill' ? 'fill' : 'line', stain, color: Math.round(23 * G()[i]) };
  const redraw = () => { paint(mainCv, mainSpec(), 1.6); minis.forEach((m, i) => paint(m.querySelector('canvas'), miniSpec(i), 1)); };
  // earliest stage at which each pixel is filled, from the strip (same code, six stages)
  function computeBorn() {
    const N = META.size ** 2; born = new Float32Array(N).fill(stage);
    for (let s = G().length - 1; s >= 0; s--) if (stripMasks[s]) for (let i = 0; i < N; i++) if (stripMasks[s][i]) born[i] = Math.min(born[i], G()[s]);
  }
  host.querySelectorAll('.simtile, .mini').forEach(t => applySlide(t, stain));
  onStain(panel, ({ stain: st, view: v }) => { if (st) { stain = st; host.querySelectorAll('.simtile, .mini').forEach(t => applySlide(t, st)); } if (v) viewMode = v; redraw(); });
  const ro = new ResizeObserver(redraw); ro.observe(host);

  async function run() {
    const my = ++token, code = makeCode(seed);
    readout(true);
    const r = await generate(shape, stage, code, temp);
    if (!alive || my !== token) return;
    const o = oneLine(r.out); main = trace(o.field); mainMask = o.mask; pieces = o.pieces; ms = r.ms; born = null;
    strip = []; stripMasks = [];
    paint(mainCv, mainSpec(), 1.6); readout(false);
    for (let i = 0; i < META.grow_stages.length; i++) {
      const s = META.grow_stages[i];
      minis[i].querySelector('span').textContent = s.toFixed(2);
      paint(minis[i].querySelector('canvas'), null, 1);
    }
    for (let i = 0; i < META.grow_stages.length; i++) {
      const rr = await generate(shape, META.grow_stages[i], code, temp);
      if (!alive || my !== token) return;
      const oo = oneLine(rr.out); strip[i] = trace(oo.field); stripMasks[i] = oo.mask;
      paint(minis[i].querySelector('canvas'), miniSpec(i), 1);
    }
    computeBorn(); paint(mainCv, mainSpec(), 1.6);
  }

  load(p => { if (alive) tag.textContent = `Loading the model · ${Math.round(p * 100)}%`; }).then(() => {
    if (!alive) return;
    q('#cvPick').innerHTML = shapePicker('cvShape', META.shapes.map(s => ({ value: s, label: cap(s), pts: CVAE_ICON[s] || CVAE_ICON.circle })), shape);
    onPick(q('#cvShape'), v => { shape = v; run(); });
    temp = META.sample_temp ?? 0.4;
    run();
  }).catch(() => { tag.textContent = 'The model could not load in this browser'; });

  let t = 0;
  const slide = (el, set) => el.addEventListener('input', () => {
    set(+el.value);
    clearTimeout(t); t = setTimeout(() => META && worker && run(), 120);
  });
  slide(q('#cvStage'), v => { stage = v; });
  slide(q('#cvTemp'), v => { temp = v; });
  q('#cvNew').onclick = () => { if (!META) return; seed = 1 + Math.floor(Math.random() * 99999); run(); };
  q('#cvSave').onclick = () => {
    if (!main) return;
    const out = document.createElement('canvas'); out.width = out.height = 2048;
    const g = out.getContext('2d'), sz = Math.min(mainCv.width, mainCv.height);
    g.fillStyle = STAINS[stain].slide; g.fillRect(0, 0, 2048, 2048);
    g.drawImage(mainCv, (mainCv.width - sz) / 2, (mainCv.height - sz) / 2, sz, sz, 0, 0, 2048, 2048);
    const a = document.createElement('a'); a.download = `growth-lab-cvae-${shape.replace(/\W+/g, '-')}-${seed}.png`; a.href = out.toDataURL('image/png'); a.click();
  };
  return () => { alive = false; token++; ro.disconnect(); };
}
