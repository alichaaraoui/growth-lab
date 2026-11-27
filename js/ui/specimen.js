// Samples drawn as stained specimens from vector paths (tools/build_specimens.py), so they stay
// sharp at any size and zoom. Any <canvas class="spec" data-n="07"> is drawn with the page's stain
// and view, or its own data-stain / data-view (the home grid mixes them), up to data-at (0..1).
// A canvas with data-zoom gets wheel / pinch zoom, drag to pan and double-click to reset.
import { rampRGB, DEFAULT_STAIN, STAINS } from './stains.js';

const S = 512, INSET = 0.82, cache = new Map();
let SAMPLES = [], stain = DEFAULT_STAIN, view = 'fill';
try { stain = localStorage.getItem('gl-stain') || stain; view = localStorage.getItem('gl-view') || view; } catch {}
if (!STAINS[stain]) stain = DEFAULT_STAIN;

export const specState = () => ({ stain, view });
export function setSpecState(next) {
  if (next.stain) stain = next.stain; if (next.view) view = next.view;
  try { localStorage.setItem('gl-stain', stain); localStorage.setItem('gl-view', view); } catch {}
  document.querySelectorAll('canvas.spec').forEach(draw);
}

// "M x y L x y ... Z" polylines -> a Path2D of quadratic curves through their midpoints (smooth when zoomed)
function curvePath(d) {
  const P = new Path2D();
  for (const part of d.split('M')) {
    if (!part) continue;
    const loop = part.endsWith('Z'), n = part.replace('Z', '').split('L').map(q => q.split(' ').map(Number));
    if (n.length < 3) { n.forEach(([x, y], i) => i ? P.lineTo(x, y) : P.moveTo(x, y)); continue; }
    const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
    if (loop) {
      let m = mid(n[n.length - 1], n[0]); P.moveTo(m[0], m[1]);
      for (let i = 0; i < n.length; i++) { m = mid(n[i], n[(i + 1) % n.length]); P.quadraticCurveTo(n[i][0], n[i][1], m[0], m[1]); }
      P.closePath();
    } else {
      P.moveTo(n[0][0], n[0][1]);
      for (let i = 1; i < n.length - 1; i++) { const m = mid(n[i], n[i + 1]); P.quadraticCurveTo(n[i][0], n[i][1], m[0], m[1]); }
      P.lineTo(n[n.length - 1][0], n[n.length - 1][1]);
    }
  }
  return P;
}

function load(url) {
  if (!cache.has(url)) cache.set(url, fetch(url).then(r => r.json()).then(j => {
    j.frames.forEach(f => { f.p = curvePath(f.d); }); j.line.forEach(l => { l.p = curvePath(l.d); });
    return j;
  }));
  return cache.get(url);
}
const css = (c, a = 1) => `rgba(${c[0]},${c[1]},${c[2]},${a})`;

async function draw(cv) {
  const s = SAMPLES.find(x => x.n === cv.dataset.n); if (!s || !s.spec) return;
  const sp = await load(s.spec);
  const st = cv.dataset.stain || stain, vw = cv.dataset.view || view, at = cv.dataset.at ? +cv.dataset.at : 1;
  const r = cv.getBoundingClientRect(), d = devicePixelRatio || 1;
  if (!r.width) return;
  const W = Math.round(r.width * d), H = Math.round(r.height * d);
  if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
  const z = cv._z || { k: 1, x: 0, y: 0 };
  const base = INSET * Math.min(W, H) / S, k = base * z.k;
  const g = cv.getContext('2d');
  g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, W, H);
  g.setTransform(k, 0, 0, k, W / 2 - S / 2 * k + z.x * d, H / 2 - S / 2 * k + z.y * d);
  g.lineJoin = 'round'; g.lineCap = 'round';
  const px = cssPx => cssPx * d / k;                         // a line width that stays the same on screen
  const tone = t => rampRGB(st, s.aged ? Math.min(1, t / Math.max(at, 1e-3)) : 0.45);
  const frames = sp.frames.filter(f => f.t <= at + 1e-6);
  if (!frames.length) return;
  const last = frames[frames.length - 1];

  if (vw === 'fill') {
    // newest (largest) body first, older bodies on top: every part shows the colour of when it grew
    for (let i = frames.length - 1; i >= 0; i--) { g.fillStyle = css(tone(frames[i].t), 0.92); g.fill(frames[i].p, 'evenodd'); }
    g.strokeStyle = css(tone(at).map(v => v * 0.55)); g.lineWidth = px(0.9); g.stroke(last.p);
  } else if (vw === 'overlay') {
    g.lineWidth = px(0.7);
    for (const f of frames) { g.strokeStyle = css(tone(f.t), 0.85); g.stroke(f.p); }
  } else if (at >= 1) {
    g.lineWidth = px(1.1);
    for (const l of sp.line) { g.strokeStyle = css(tone(l.t)); g.stroke(l.p); }
  } else {
    g.lineWidth = px(1.1); g.strokeStyle = css(tone(at)); g.stroke(last.p);
  }
  // the colour glow behind the glass: a small copy of the specimen, blurred by CSS
  const glow = cv.previousElementSibling;
  if (glow && glow.classList.contains('glow')) {
    glow.width = Math.max(1, Math.round(W / 6)); glow.height = Math.max(1, Math.round(H / 6));
    const gg = glow.getContext('2d'); gg.clearRect(0, 0, glow.width, glow.height); gg.drawImage(cv, 0, 0, glow.width, glow.height);
  }
}

/* ---------- zoom: wheel / pinch zoom around the pointer, drag to pan, double-click resets ---------- */
function zoomable(cv) {
  if (cv._zoomable) return; cv._zoomable = true;
  cv._z = { k: 1, x: 0, y: 0 };
  const pts = new Map();
  const tell = () => cv.dispatchEvent(new CustomEvent('zoom', { detail: cv._z.k }));
  const zoomAt = (f, cx, cy) => {
    const r = cv.getBoundingClientRect(), z = cv._z, nk = Math.min(40, Math.max(1, z.k * f)), q = nk / z.k;
    const ox = cx - r.left - r.width / 2, oy = cy - r.top - r.height / 2;
    z.x = ox - (ox - z.x) * q; z.y = oy - (oy - z.y) * q; z.k = nk;
    if (nk === 1) { z.x = 0; z.y = 0; }
    draw(cv); tell();
  };
  cv.addEventListener('wheel', e => { e.preventDefault(); zoomAt(Math.exp(-e.deltaY * 0.0022), e.clientX, e.clientY); }, { passive: false });
  cv.addEventListener('pointerdown', e => { cv.setPointerCapture(e.pointerId); pts.set(e.pointerId, [e.clientX, e.clientY]); });
  cv.addEventListener('pointermove', e => {
    if (!pts.has(e.pointerId)) return;
    const prev = pts.get(e.pointerId);
    if (pts.size === 2) {
      const [a, b] = [...pts.values()], d0 = Math.hypot(a[0] - b[0], a[1] - b[1]);
      pts.set(e.pointerId, [e.clientX, e.clientY]);
      const [a2, b2] = [...pts.values()], d1 = Math.hypot(a2[0] - b2[0], a2[1] - b2[1]);
      if (d0 > 0) zoomAt(d1 / d0, (a2[0] + b2[0]) / 2, (a2[1] + b2[1]) / 2);
      return;
    }
    pts.set(e.pointerId, [e.clientX, e.clientY]);
    if (cv._z.k > 1) { cv._z.x += e.clientX - prev[0]; cv._z.y += e.clientY - prev[1]; draw(cv); }
  });
  const up = e => pts.delete(e.pointerId);
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.zoomBy = f => { const r = cv.getBoundingClientRect(); zoomAt(f, r.left + r.width / 2, r.top + r.height / 2); };
  cv.zoomReset = () => { cv._z = { k: 1, x: 0, y: 0 }; draw(cv); tell(); };
  cv.addEventListener('dblclick', cv.zoomReset);
}

// draw every specimen canvas now, whenever new ones appear, and when their size changes
export function startSpecimens(samples) {
  SAMPLES = samples;
  const ro = new ResizeObserver(es => es.forEach(e => draw(e.target)));
  const add = c => { if (c.dataset.zoom != null) zoomable(c); ro.observe(c); draw(c); };
  const run = root => root.querySelectorAll && root.querySelectorAll('canvas.spec').forEach(add);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.('canvas.spec')) add(n); run(n); } })))
    .observe(document.body, { childList: true, subtree: true });
  run(document);
}
