// Samples drawn as stained specimens. Each sample has a 512 px specimen map (tools/build_specimens.py):
//   R = when each body pixel first grew (0 old .. 254 new, 255 outside) · G = every saved outline, by frame
// Any <canvas class="spec" data-n="07" data-at="0.5"> on the page is painted with the current stain and view.
import { rampLUT, DEFAULT_STAIN, STAINS } from './stains.js';

const S = 512, maps = new Map();
let SAMPLES = [], stain = DEFAULT_STAIN, view = 'fill';
try { stain = localStorage.getItem('gl-stain') || stain; view = localStorage.getItem('gl-view') || view; } catch {}
if (!STAINS[stain]) stain = DEFAULT_STAIN;

export const specState = () => ({ stain, view });
export function setSpecState(next) {
  if (next.stain) stain = next.stain; if (next.view) view = next.view;
  try { localStorage.setItem('gl-stain', stain); localStorage.setItem('gl-view', view); } catch {}
  document.querySelectorAll('canvas.spec').forEach(c => { c.dataset.key = ''; paint(c); });
}

function load(url) {
  if (!maps.has(url)) maps.set(url, new Promise((res, rej) => {
    const im = new Image();
    im.onload = () => {
      const c = document.createElement('canvas'); c.width = c.height = S;
      const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
      const d = g.getImageData(0, 0, S, S).data, R = new Uint8Array(S * S), G = new Uint8Array(S * S);
      for (let i = 0; i < S * S; i++) { R[i] = d[i * 4]; G[i] = d[i * 4 + 1]; }
      res({ R, G });
    };
    im.onerror = rej; im.src = url;
  }));
  return maps.get(url);
}

async function paint(cv) {
  const s = SAMPLES.find(x => x.n === cv.dataset.n); if (!s || !s.spec) return;
  // a canvas can carry its own stain / view (the home grid mixes them); otherwise the page choice
  const st = cv.dataset.stain || stain, vw = cv.dataset.view || view;
  const at = cv.dataset.at ? +cv.dataset.at : 1, key = `${st}|${vw}|${at}`;
  if (cv.dataset.key === key) return; cv.dataset.key = key;
  const { R, G } = await load(s.spec);
  if (cv.dataset.key !== key) return;
  cv.width = cv.height = S;
  const g = cv.getContext('2d'), img = g.createImageData(S, S), px = img.data, lut = rampLUT(st);
  const lim = Math.round(254 * at), span = Math.max(1, lim);
  const inside = i => R[i] < 255 && R[i] <= lim;
  // not aged (model samples): one honest colour, no growth history implied
  const ageOf = v => s.aged ? Math.round(255 * Math.min(1, v / span)) : 115;
  for (let i = 0; i < S * S; i++) {
    let c = null, a = 0;
    // the run's own last outline (keeps every fold); thickened by a pixel so it reads at tile size
    const isFinal = j => j >= 0 && j < S * S && G[j] === 254;
    const finalLine = at >= 1 && (isFinal(i) || isFinal(i - 1) || isFinal(i + 1) || isFinal(i - S) || isFinal(i + S));
    const nearR = j => { for (const t of [j - 1, j + 1, j - S, j + S]) if (t >= 0 && t < S * S && R[t] < 255) return R[t]; return 254; };
    const edge = () => { const x = i % S; return x === 0 || x === S - 1 || !inside(i - 1) || !inside(i + 1) || !inside(i - S) || !inside(i + S); };
    if (vw === 'fill') {
      if (inside(i)) {
        const base = lut[ageOf(R[i])];
        // the membrane: the outline drawn darker over the body
        if (finalLine || (at < 1 && edge())) { c = base.map(v => Math.round(v * 0.55)); a = 255; } else { c = base; a = 210; }
      }
    }
    else if (vw === 'overlay') {
      // newest saved outline touching this pixel (thickened by a pixel)
      let gv = 255; for (const j of [i, i - 1, i + 1, i - S, i + S]) if (j >= 0 && j < S * S && G[j] < 255 && G[j] <= lim && (gv === 255 || G[j] > gv)) gv = G[j];
      if (gv < 255) { c = lut[ageOf(gv)]; a = 225; }
    }
    else if (at >= 1 ? finalLine : inside(i) && edge()) { c = lut[ageOf(R[i] < 255 ? R[i] : nearR(i))]; a = 255; }
    if (c) { px[i * 4] = c[0]; px[i * 4 + 1] = c[1]; px[i * 4 + 2] = c[2]; px[i * 4 + 3] = a; }
  }
  g.putImageData(img, 0, 0);
}

// paint every specimen canvas now and whenever new ones appear
export function startSpecimens(samples) {
  SAMPLES = samples;
  const run = root => root.querySelectorAll && root.querySelectorAll('canvas.spec').forEach(paint);
  new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => { if (n.nodeType === 1) { if (n.matches?.('canvas.spec')) paint(n); run(n); } })))
    .observe(document.body, { childList: true, subtree: true });
  run(document);
}
