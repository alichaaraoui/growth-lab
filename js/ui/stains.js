// Stains: the colour of a specimen. Each one is a slide colour (the tile) and an age ramp,
// oldest growth first -> newest growth last. Palettes picked from the organism pins:
//   Microscopy (dark field, pins 1 3 4 5) · Histology (H&E, pins 11 14 17 18)
//   Coral (polyps, pins 33 34 35 39 40) · Magma (the neural-growth app's ramp) · Ink (plain black)

export const STAINS = {
  histology:  { name: 'Histology',  slide: '#f7eff4', stops: ['#2c1858', '#5f2f99', '#a93a95', '#e0569a', '#f6a3c4'] },
  microscopy: { name: 'Microscopy', slide: '#070b14', stops: ['#163a8f', '#1795d1', '#22c9c0', '#62e07f', '#f2ea6b'] },
  coral:      { name: 'Coral',      slide: '#0b1e23', stops: ['#11484f', '#2f9a7f', '#9fd39a', '#f5b086', '#ff6a5b'] },
  magma:      { name: 'Magma',      slide: '#fbf8f6', stops: ['#1c1044', '#4f127b', '#812581', '#b5367a', '#e55064', '#fb8761', '#fec287'] },
  ink:        { name: 'Ink',        slide: '#efefef', stops: ['#111111', '#111111'] },
};
export const DEFAULT_STAIN = 'histology';

const hex = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

// 0..1 (old -> new) -> [r, g, b]
export function rampRGB(key, t) {
  const s = (STAINS[key] || STAINS.ink).stops.map(hex), x = Math.max(0, Math.min(1, t)) * (s.length - 1);
  const k = Math.min(s.length - 2, Math.floor(x));
  return mix(s[k], s[k + 1], x - k);
}
// n css colours along the ramp (for drawing lines in buckets)
export function rampCSS(key, n = 24) {
  return Array.from({ length: n }, (_, i) => { const c = rampRGB(key, n > 1 ? i / (n - 1) : 1); return `rgb(${c[0]},${c[1]},${c[2]})`; });
}
// 256-entry table of [r, g, b] (for painting age fields pixel by pixel)
export function rampLUT(key) { return Array.from({ length: 256 }, (_, i) => rampRGB(key, i / 255)); }
export const isDark = key => { const c = hex((STAINS[key] || STAINS.ink).slide); return c[0] * .3 + c[1] * .59 + c[2] * .11 < 90; };

/* ---------- panel controls ---------- */
const chip = (k, on) => { const s = STAINS[k];
  return `<button type="button" data-stain="${k}" class="${on ? 'on' : ''}" title="${s.name}">
    <i style="background:${s.slide}"><b style="background:linear-gradient(90deg,${s.stops.join(',')})"></b></i><span>${s.name}</span></button>`; };

export function stainPicker(value = DEFAULT_STAIN, views = ['line', 'fill', 'overlay'], view = 'line') {
  const V = { line: 'Line', fill: 'Body', overlay: 'Overlay' };
  return `<div class="h">Stain · <span class="stain-name">${STAINS[value].name}</span></div>
    <div class="stains">${Object.keys(STAINS).map(k => chip(k, k === value)).join('')}</div>
    <div class="seg" role="radiogroup" aria-label="View">${views.map(v => `<button type="button" data-view="${v}" class="${v === view ? 'on' : ''}">${V[v]}</button>`).join('')}</div>`;
}
export function onStain(panel, fn) {
  panel.addEventListener('click', e => {
    const s = e.target.closest('[data-stain]');
    if (s) {
      panel.querySelectorAll('[data-stain]').forEach(b => b.classList.toggle('on', b === s));
      const n = panel.querySelector('.stain-name'); if (n) n.textContent = STAINS[s.dataset.stain].name;
      fn({ stain: s.dataset.stain });
    }
    const v = e.target.closest('[data-view]');
    if (v) { panel.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b === v)); fn({ view: v.dataset.view }); }
  });
}
// paint a tile's slide colour and flip its label for dark slides
export function applySlide(tile, key) {
  tile.style.background = (STAINS[key] || STAINS.ink).slide;
  tile.classList.toggle('dark', isDark(key));
}
