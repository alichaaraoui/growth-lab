// Live CVAE v4.2: pick a start shape and growth stage, the network invents a pattern.
// Same network, inputs and one-line cleanup as the cvae-growth app; drawn in the Growth Lab look.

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
  return { field: v, pieces: id };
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
function paint(cv, segs, width) {
  if (!META) return;
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  cv.width = Math.round(r.width * d); cv.height = Math.round(r.height * d);
  const g = cv.getContext('2d'), k = 0.86 * Math.min(cv.width, cv.height) / META.size;
  g.clearRect(0, 0, cv.width, cv.height);
  if (!segs) return;
  g.save(); g.translate((cv.width - META.size * k) / 2, (cv.height - META.size * k) / 2);
  g.lineWidth = width * d; g.lineCap = 'round'; g.strokeStyle = '#111'; g.beginPath();
  for (let i = 0; i < segs.length; i += 4) { g.moveTo(segs[i] * k, segs[i + 1] * k); g.lineTo(segs[i + 2] * k, segs[i + 3] * k); }
  g.stroke(); g.restore();
}

const cap = s => s[0].toUpperCase() + s.slice(1);

export function mountCVAE(panel, host) {
  let alive = true, shape = 'circle', stage = 1, temp = 0.4, seed = 1 + Math.floor(Math.random() * 99999);
  let main = null, strip = [], ms = 0, pieces = 0, token = 0;

  panel.innerHTML = `
    <div class="h">Start shape</div>
    <div class="chips" id="cvShapes"><span style="color:#999">Loading the model…</span></div>
    <div class="h">Pattern</div>
    <div class="ctl"><span></span><span>Growth stage</span><input type="range" min="0.05" max="1" step="0.01" value="1" id="cvStage"><output>1</output></div>
    <div class="ctl"><span></span><span>Randomness</span><input type="range" min="0" max="1" step="0.01" value="0.4" id="cvTemp"><output>0.4</output></div>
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

  function readout(busy) {
    q('#cvSeed').textContent = seed;
    q('#cvPieces').textContent = main ? `${pieces} before cleanup → 1 line` : '—';
    q('#cvMs').textContent = ms ? `${Math.round(ms)} ms per pattern` : '—';
    q('#cvEp').textContent = ep ? (ep === 'webgpu' ? 'GPU (WebGPU)' : 'CPU (WASM)') : '—';
    tag.textContent = busy ? 'Thinking…' : `${cap(shape)} · stage ${stage.toFixed(2)}`;
    panel.querySelectorAll('[data-cv]').forEach(b => b.classList.toggle('on', b.dataset.cv === shape));
  }
  const redraw = () => { paint(mainCv, main, 1.6); minis.forEach((m, i) => paint(m.querySelector('canvas'), strip[i], 1)); };
  const ro = new ResizeObserver(redraw); ro.observe(host);

  async function run() {
    const my = ++token, code = makeCode(seed);
    readout(true);
    const r = await generate(shape, stage, code, temp);
    if (!alive || my !== token) return;
    const o = oneLine(r.out); main = trace(o.field); pieces = o.pieces; ms = r.ms;
    paint(mainCv, main, 1.6); readout(false);
    strip = [];
    for (let i = 0; i < META.grow_stages.length; i++) {
      const s = META.grow_stages[i];
      minis[i].querySelector('span').textContent = s.toFixed(2);
      paint(minis[i].querySelector('canvas'), null, 1);
    }
    for (let i = 0; i < META.grow_stages.length; i++) {
      const rr = await generate(shape, META.grow_stages[i], code, temp);
      if (!alive || my !== token) return;
      strip[i] = trace(oneLine(rr.out).field);
      paint(minis[i].querySelector('canvas'), strip[i], 1);
    }
  }

  load(p => { if (alive) tag.textContent = `Loading the model · ${Math.round(p * 100)}%`; }).then(() => {
    if (!alive) return;
    q('#cvShapes').innerHTML = META.shapes.map(s => `<button data-cv="${s}">${cap(s)}</button>`).join('');
    temp = META.sample_temp ?? 0.4;
    run();
  }).catch(() => { tag.textContent = 'The model could not load in this browser'; });

  panel.addEventListener('click', e => { const b = e.target.closest('[data-cv]'); if (b) { shape = b.dataset.cv; run(); } });
  let t = 0;
  const slide = (el, set) => el.addEventListener('input', () => {
    set(+el.value); el.nextElementSibling.textContent = (+el.value).toFixed(2).replace(/0$/, '');
    clearTimeout(t); t = setTimeout(() => META && worker && run(), 120);
  });
  slide(q('#cvStage'), v => { stage = v; });
  slide(q('#cvTemp'), v => { temp = v; });
  q('#cvNew').onclick = () => { if (!META) return; seed = 1 + Math.floor(Math.random() * 99999); run(); };
  q('#cvSave').onclick = () => {
    if (!main) return;
    const out = document.createElement('canvas'); out.width = out.height = 2048;
    const g = out.getContext('2d'), k = 2048 / META.size;
    g.fillStyle = '#fff'; g.fillRect(0, 0, 2048, 2048); g.lineWidth = 4; g.lineCap = 'round'; g.strokeStyle = '#111'; g.beginPath();
    for (let i = 0; i < main.length; i += 4) { g.moveTo(main[i] * k, main[i + 1] * k); g.lineTo(main[i + 2] * k, main[i + 3] * k); }
    g.stroke();
    const a = document.createElement('a'); a.download = `growth-lab-cvae-${shape.replace(/\W+/g, '-')}-${seed}.png`; a.href = out.toDataURL('image/png'); a.click();
  };
  return () => { alive = false; token++; ro.disconnect(); };
}
