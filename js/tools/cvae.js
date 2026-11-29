// Live CVAE v4.2: pick a start shape and growth stage, the network invents a pattern.
// Same network, inputs and one-line cleanup as the cvae-growth app; drawn in the Growth Lab look.
import { rangeRow, bindRows } from '../ui/controls.js';
import { shapePicker, onPick, CVAE_ICON } from '../ui/shapes.js';
import { stainPicker, onStain, applySlide, rampCSS, rampLUT, rampRGB, DEFAULT_STAIN, STAINS } from '../ui/stains.js';

// one entry per model file (v4.2 = models/model.json, V9 = models/model_v9.json), each with its own worker
const MODELS = {};
let META = null;   // the model of the tool on screen (size and shapes for drawing)
const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const model = url => MODELS[url] ??= { url, meta: null, worker: null, ready: null, jobs: new Map(), jobId: 0, ep: '', queue: Promise.resolve() };

// load the model once per visit, only when the tool is opened
function load(md, onProgress) {
  if (md.ready) return md.ready;
  md.ready = (async () => {
    md.meta = await (await fetch(md.url)).json();
    md.worker = new Worker('js/tools/cvae-worker.js');
    return new Promise((resolve, reject) => {
      md.worker.onmessage = ({ data: m }) => {
        if (m.type === 'progress') { onProgress?.(m.p); return; }
        if (m.type === 'loaded') { md.ep = m.ep; m.ok ? resolve() : reject(new Error('model failed to load')); return; }
        const job = md.jobs.get(m.id); if (!job) return;
        md.jobs.delete(m.id);
        m.type === 'result' ? job.resolve(m) : job.reject(new Error(m.msg));
      };
      md.worker.postMessage({ type: 'load', url: new URL('models/' + md.meta.onnx + '?v=' + md.meta.onnx_hash, location.href).href,
        base: new URL('.', location.href).href,
        eps: isIOS || !navigator.gpu ? ['wasm'] : ['webgpu', 'wasm'] });
    });
  })();
  md.ready.catch(() => { md.ready = null; });
  return md.ready;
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
const makeCode = (mt, s) => { const r = mulberry32(s * 2654435761), ls = mt.local_size, lc = Math.max(1, mt.local_ch); return { zg: gaussians(r, mt.latent), eps: gaussians(r, lc * ls * ls) }; };

function generate(md, shape, stage, code, temp) {
  const mt = md.meta;
  const job = md.queue.then(() => new Promise((resolve, reject) => {
    const id = ++md.jobId, nc = mt.n_cond, cond = new Float32Array(nc), ls = mt.local_size;
    const k = mt.shapes.indexOf(shape); if (k >= 0) cond[k] = 1;
    cond[nc - 1] = stage;
    const eps = code.eps.map(v => v * temp);
    md.jobs.set(id, { resolve, reject });
    md.worker.postMessage({ type: 'run', id, feeds: {
      zg: { data: code.zg.slice(), dims: [1, mt.latent] },
      eps: { data: eps, dims: [1, Math.max(1, mt.local_ch), ls, ls] },
      cond: { data: cond, dims: [1, nc] },
    } }, [eps.buffer]);
  }));
  md.queue = job.catch(() => {});
  return job;
}

/* ---------- V9 cleanup: nearest-neighbour bridge (nn_bridge.py from the V9 notebook, ported) ----------
   8-connected pieces of the filled shape; the largest is the main piece. Every other piece (8 px or more)
   is joined, closest first, by a bar of `width` px between the nearest pair of outline pixels. Nothing is
   deleted. Nearest pairs by brute force or a KD tree (same answer, the tree is faster). */
const N8 = [[-1, -1], [-1, 0], [-1, 1], [0, -1], [0, 1], [1, -1], [1, 0], [1, 1]];
function outlinePts(mask, R) {   // pixels of the mask with an 8-neighbour outside it (edge counts as outside)
  const P = [];
  for (let y = 0; y < R; y++) for (let x = 0; x < R; x++) {
    if (!mask[y * R + x]) continue;
    for (const [dy, dx] of N8) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= R || xx >= R || !mask[yy * R + xx]) { P.push(y, x); break; } }
  }
  return P;   // flat [y0, x0, y1, x1, ...]
}
function nearestBrute(P, Q) {
  let best = Infinity, bi = -1, bj = -1;
  for (let i = 0; i < P.length; i += 2) for (let j = 0; j < Q.length; j += 2) {
    const dy = P[i] - Q[j], dx = P[i + 1] - Q[j + 1], d = dy * dy + dx * dx;
    if (d < best) { best = d; bi = i; bj = j; }
  }
  return [Math.sqrt(best), bi, bj];
}
function kdBuild(Q) {   // 2-d tree over point indices (into the flat array)
  const idx = Array.from({ length: Q.length / 2 }, (_, k) => 2 * k);
  const make = (a, depth) => {
    if (!a.length) return null;
    const ax = depth & 1; a.sort((u, v) => Q[u + ax] - Q[v + ax]);
    const m = a.length >> 1;
    return { p: a[m], ax, l: make(a.slice(0, m), depth + 1), r: make(a.slice(m + 1), depth + 1) };
  };
  return make(idx, 0);
}
function kdNearest(node, Q, y, x, best) {
  if (!node) return;
  const dy = y - Q[node.p], dx = x - Q[node.p + 1], d = dy * dy + dx * dx;
  if (d < best.d || (d === best.d && node.p < best.j)) { best.d = d; best.j = node.p; }
  const diff = (node.ax ? x : y) - Q[node.p + node.ax];
  const [near, far] = diff < 0 ? [node.l, node.r] : [node.r, node.l];
  kdNearest(near, Q, y, x, best);
  if (diff * diff <= best.d) kdNearest(far, Q, y, x, best);
}
const TREES = new WeakMap();   // one tree per outline: the main outline is shared by every piece's first search
function nearestKD(P, Q) {   // each point of P asks the tree on Q for its nearest point; keep the closest
  let tree = TREES.get(Q); if (!tree) TREES.set(Q, tree = kdBuild(Q));
  let bd = Infinity, bi = -1, bj = -1;
  for (let i = 0; i < P.length; i += 2) {
    const b = { d: Infinity, j: -1 }; kdNearest(tree, Q, P[i], P[i + 1], b);
    if (b.d < bd) { bd = b.d; bi = i; bj = b.j; }
  }
  return [Math.sqrt(bd), bi, bj];
}
function bar(R, ay, ax, by, bx, width) {   // filled bar between pixel centres a and b
  const r = width / 2, lim = Math.max(r, 0.71), out = [];
  const y0 = Math.max(0, Math.floor(Math.min(ay, by) - r - 1)), y1 = Math.min(R - 1, Math.ceil(Math.max(ay, by) + r + 1));
  const x0 = Math.max(0, Math.floor(Math.min(ax, bx) - r - 1)), x1 = Math.min(R - 1, Math.ceil(Math.max(ax, bx) + r + 1));
  const uy = by - ay, ux = bx - ax, L2 = uy * uy + ux * ux;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    const t = L2 === 0 ? 0 : Math.max(0, Math.min(1, ((y - ay) * uy + (x - ax) * ux) / L2));
    const dy = y - (ay + t * uy), dx = x - (ax + t * ux);
    if (Math.hypot(dy, dx) <= lim) out.push(y * R + x);
  }
  return out;
}
function bridge(logits, method = 'kdtree', width = 2, minArea = 8) {
  const R = META.size, N = R * R, m = new Uint8Array(N), lab = new Int32Array(N), q = new Int32Array(N);
  for (let i = 0; i < N; i++) m[i] = logits[i] > 0 ? 1 : 0;
  const sizes = [0]; let n = 0;
  for (let s = 0; s < N; s++) {
    if (!m[s] || lab[s]) continue;
    n++; let h = 0, t = 0, c = 0; q[t++] = s; lab[s] = n;
    while (h < t) {
      const i = q[h++], y = (i / R) | 0, x = i % R; c++;
      for (const [dy, dx] of N8) { const yy = y + dy, xx = x + dx; if (yy < 0 || xx < 0 || yy >= R || xx >= R) continue; const j = yy * R + xx; if (m[j] && !lab[j]) { lab[j] = n; q[t++] = j; } }
    }
    sizes.push(c);
  }
  const info = { before: n, bridged: 0, deleted: 0, gaps: [], ms: 0 }, t0 = performance.now();
  const out = new Uint8Array(N);
  if (n <= 1 || method === 'off') { out.set(m); return finish(); }   // 'off' = the raw decoder output
  let mainId = 1; for (let k = 2; k <= n; k++) if (sizes[k] > sizes[mainId]) mainId = k;
  for (let i = 0; i < N; i++) out[i] = lab[i] === mainId ? 1 : 0;
  const near = method === 'brute' ? nearestBrute : nearestKD, pieces = new Map();
  for (let k = 1; k <= n; k++) {
    if (k === mainId) continue;
    if (sizes[k] < minArea) { info.deleted++; continue; }
    const pm = new Uint8Array(N); for (let i = 0; i < N; i++) if (lab[i] === k) pm[i] = 1;
    pieces.set(k, { mask: pm, pts: outlinePts(pm, R) });
  }
  const M = outlinePts(out, R);
  for (const p of pieces.values()) { const [d, i, j] = near(p.pts, M); Object.assign(p, { d, a: [p.pts[i], p.pts[i + 1]], b: [M[j], M[j + 1]] }); }
  while (pieces.size) {
    let k = -1; for (const [kk, p] of pieces) if (k < 0 || p.d < pieces.get(k).d) k = kk;
    const p = pieces.get(k); pieces.delete(k);
    const br = bar(R, p.a[0], p.a[1], p.b[0], p.b[1], width);
    info.bridged++; info.gaps.push(p.d);
    const added = p.mask.slice(); for (const i of br) added[i] = 1;
    for (let i = 0; i < N; i++) if (added[i]) out[i] = 1;
    if (!pieces.size) break;
    const np = outlinePts(added, R);   // only the added pixels can be newly closest
    for (const r of pieces.values()) { const [d, i, j] = near(r.pts, np); if (d < r.d) Object.assign(r, { d, a: [r.pts[i], r.pts[i + 1]], b: [np[j], np[j + 1]] }); }
  }
  return finish();
  function finish() {
    info.ms = performance.now() - t0;
    const L = 6, v = new Float32Array(N);
    for (let i = 0; i < N; i++) { const x = out[i] === m[i] ? -logits[i] : out[i] ? -L : L; v[i] = Math.max(-L, Math.min(L, x)); }
    return { field: v, pieces: n, mask: out, info };
  }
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

// opts.meta: which model file (default v4.2). opts.bridge: V9 cleanup (nearest-neighbour bridge) instead of v4.2's one line
export function mountCVAE(panel, host, opts = {}) {
  const md = model(opts.meta || 'models/model.json'), useBridge = !!opts.bridge;
  let alive = true, shape = 'circle', stage = 1, temp = 0.4, seed = 1 + Math.floor(Math.random() * 99999);
  let main = null, strip = [], ms = 0, pieces = 0, token = 0, bInfo = null, bMode = 'kdtree';
  let stain = DEFAULT_STAIN, viewMode = 'line', mainMask = null, stripMasks = [], born = null;
  const clean = lg => useBridge ? bridge(lg, bMode) : oneLine(lg);   // V9 settings from val: no gap limit, width 2

  panel.innerHTML = `
    <div id="cvPick"><div class="h">Shape · <span class="pick-name">Loading the model…</span></div><div class="shapes"></div></div>
    ${stainPicker(stain, ['line', 'fill', 'overlay'], viewMode)}
    <div class="h">Pattern</div>
    ${rangeRow({ id: 'cvStage', label: 'Growth stage', min: 0.05, max: 1, step: 0.01, value: 1 })}
    ${rangeRow({ id: 'cvTemp', label: 'Randomness', min: 0, max: 1, step: 0.01, value: 0.4 })}
    ${useBridge ? `<div class="h">Nearest-neighbour bridge</div>
    <div class="seg" id="cvBr">${[['kdtree', 'KD tree'], ['brute', 'Brute force'], ['off', 'Off (raw)']].map(([v, l]) => `<button type="button" class="${v === bMode ? 'on' : ''}" data-br="${v}">${l}</button>`).join('')}</div>` : ''}
    <div class="h ro">Readout</div>
    <dl><dt>Code:</dt><dd id="cvSeed">—</dd><dt>Pieces:</dt><dd id="cvPieces">—</dd>${useBridge ? '<dt>Bridges:</dt><dd id="cvBridges">—</dd>' : ''}<dt>Time:</dt><dd id="cvMs">—</dd><dt>Runs on:</dt><dd id="cvEp">—</dd></dl>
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
    if (!useBridge) q('#cvPieces').textContent = main ? `${pieces} before cleanup → 1 line` : '—';
    else {
      q('#cvPieces').textContent = main ? (bMode === 'off' || pieces <= 1 ? `${pieces}${bMode === 'off' ? ' (raw, not joined)' : ''}` : `${pieces} → 1`) : '—';
      q('#cvBridges').textContent = main && bMode !== 'off' ? `${bInfo.bridged}${bInfo.gaps.length ? ` · mean gap ${(bInfo.gaps.reduce((a, b) => a + b, 0) / bInfo.gaps.length).toFixed(1)} px` : ''} · ${bInfo.ms.toFixed(1)} ms` : '—';
    }
    q('#cvMs').textContent = ms ? `${Math.round(ms)} ms per pattern` : '—';
    q('#cvEp').textContent = md.ep ? (md.ep === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)') : '—';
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
    const my = ++token, code = makeCode(md.meta, seed);
    readout(true);
    const r = await generate(md, shape, stage, code, temp);
    if (!alive || my !== token) return;
    META = md.meta; lastOut = r.out;
    const o = clean(r.out); main = trace(o.field); mainMask = o.mask; pieces = o.pieces; bInfo = o.info; ms = r.ms; born = null;
    strip = []; stripMasks = []; stripOut = [];
    paint(mainCv, mainSpec(), 1.6); readout(false);
    for (let i = 0; i < META.grow_stages.length; i++) {
      const s = META.grow_stages[i];
      minis[i].querySelector('span').textContent = s.toFixed(2);
      paint(minis[i].querySelector('canvas'), null, 1);
    }
    for (let i = 0; i < META.grow_stages.length; i++) {
      const rr = await generate(md, shape, META.grow_stages[i], code, temp);
      if (!alive || my !== token) return;
      stripOut[i] = rr.out;
      const oo = clean(rr.out); strip[i] = trace(oo.field); stripMasks[i] = oo.mask;
      paint(minis[i].querySelector('canvas'), miniSpec(i), 1);
    }
    computeBorn(); paint(mainCv, mainSpec(), 1.6);
  }

  // switching the bridge re-cleans the same network outputs (no new network run), so the three are comparable
  let lastOut = null, stripOut = [];
  panel.querySelectorAll('[data-br]').forEach(b => b.onclick = () => {
    bMode = b.dataset.br; panel.querySelectorAll('[data-br]').forEach(x => x.classList.toggle('on', x === b));
    if (!lastOut) return;
    const o = clean(lastOut); main = trace(o.field); mainMask = o.mask; pieces = o.pieces; bInfo = o.info;
    stripOut.forEach((lg, i) => { if (!lg) return; const oo = clean(lg); strip[i] = trace(oo.field); stripMasks[i] = oo.mask; });
    if (stripOut.length === G().length) computeBorn(); else born = null;
    redraw(); readout(false);
  });

  load(md, p => { if (alive) tag.textContent = `Loading the model · ${Math.round(p * 100)}%`; }).then(() => {
    if (!alive) return;
    META = md.meta;
    q('#cvPick').innerHTML = shapePicker('cvShape', META.shapes.map(s => ({ value: s, label: cap(s), pts: CVAE_ICON[s] || CVAE_ICON.circle })), shape);
    onPick(q('#cvShape'), v => { shape = v; run(); });
    temp = META.sample_temp ?? 0.4;
    run();
  }).catch(() => { tag.textContent = 'The model could not load in this browser'; });

  let t = 0;
  const slide = (el, set) => el.addEventListener('input', () => {
    set(+el.value);
    clearTimeout(t); t = setTimeout(() => md.meta && md.worker && run(), 120);
  });
  slide(q('#cvStage'), v => { stage = v; });
  slide(q('#cvTemp'), v => { temp = v; });
  q('#cvNew').onclick = () => { if (!md.meta) return; seed = 1 + Math.floor(Math.random() * 99999); run(); };
  q('#cvSave').onclick = () => {
    if (!main) return;
    const out = document.createElement('canvas'); out.width = out.height = 2048;
    const g = out.getContext('2d'), sz = Math.min(mainCv.width, mainCv.height);
    g.fillStyle = STAINS[stain].slide; g.fillRect(0, 0, 2048, 2048);
    g.drawImage(mainCv, (mainCv.width - sz) / 2, (mainCv.height - sz) / 2, sz, sz, 0, 0, 2048, 2048);
    const a = document.createElement('a'); a.download = `growth-lab-${useBridge ? 'v9' : 'cvae'}-${shape.replace(/\W+/g, '-')}-${seed}.png`; a.href = out.toDataURL('image/png'); a.click();
  };
  return () => { alive = false; token++; ro.disconnect(); };
}
