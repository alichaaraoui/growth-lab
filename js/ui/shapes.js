// Start shapes shared by the tools, and the shape picker: a grid of small outline icons drawn
// from the real start polygons, the chosen one in black.

const ring = (n, f) => Array.from({ length: n }, (_, i) => f(i * 2 * Math.PI / n));
const poly = (n, r, rot = -Math.PI / 2) => ring(n, a => [r * Math.cos(a + rot), r * Math.sin(a + rot)]);
const star = (k, r1, r2) => ring(2 * k, a => { const i = Math.round(a / (Math.PI / k)), r = i % 2 ? r2 : r1; return [r * Math.cos(a - Math.PI / 2), r * Math.sin(a - Math.PI / 2)]; });
function crescent() {
  const out = [], d = Math.PI / 180;
  for (let t = 36; t <= 324; t += 12) out.push([18 * Math.cos(t * d), 18 * Math.sin(t * d)]);
  for (let t = 305; t >= 55; t -= 12) out.push([7 + 13 * Math.cos(t * d), 13 * Math.sin(t * d)]);
  return out;
}

// world units; the V6 canvas spans +/-54 (same scale as training)
export const SHAPES = {
  Circle: poly(24, 16), Ellipse: ring(24, a => [21 * Math.cos(a), 11 * Math.sin(a)]), Triangle: poly(3, 19),
  Square: [[-14, -14], [14, -14], [14, 14], [-14, 14]], Rectangle: [[-21, -10], [21, -10], [21, 10], [-21, 10]],
  Pentagon: poly(5, 18), Hexagon: poly(6, 18), Heptagon: poly(7, 18), Octagon: poly(8, 18, -Math.PI / 8),
  'Star 5': star(5, 20, 8), 'Star 6': star(6, 20, 10), 'Star 8': star(8, 20, 11),
  Cross: [[-5, -18], [5, -18], [5, -5], [18, -5], [18, 5], [5, 5], [5, 18], [-5, 18], [-5, 5], [-18, 5], [-18, -5], [-5, -5]],
  'L-shape': [[-14, -19], [-4, -19], [-4, 8], [16, 8], [16, 18], [-14, 18]],
  Crescent: crescent(),
  Blob: ring(32, a => { const r = 16 + 3 * Math.sin(3 * a) + 2 * Math.cos(5 * a + 1); return [r * Math.cos(a), r * Math.sin(a)]; }),
};
const IRREGULAR = [[-12, -15], [7, -18], [19, -3], [9, 16], [-7, 11], [-19, 1]];

// the CVAE's training names -> the polygon used for its icon
export const CVAE_ICON = {
  'L-shape': SHAPES['L-shape'], circle: SHAPES.Circle, crescent: SHAPES.Crescent, cross: SHAPES.Cross,
  ellipse: SHAPES.Ellipse, heptagon: SHAPES.Heptagon, hexagon: SHAPES.Hexagon, octagon: SHAPES.Octagon,
  pentagon: SHAPES.Pentagon, 'random blob': SHAPES.Blob, 'random polygon': IRREGULAR, rectangle: SHAPES.Rectangle,
  square: SHAPES.Square, 'star (5-point)': SHAPES['Star 5'], 'star (6-point)': SHAPES['Star 6'],
  'star (8-point)': SHAPES['Star 8'], triangle: SHAPES.Triangle,
  // the four extra start shapes of the v6_4 data (V9)
  'T-shape': [[-18, -18], [18, -18], [18, -8], [5, -8], [5, 18], [-5, 18], [-5, -8], [-18, -8]],
  'U-shape': [[-18, -18], [-8, -18], [-8, 8], [8, 8], [8, -18], [18, -18], [18, 18], [-18, 18]],
  zigzag: [[-20, -6], [-10, -16], [0, -6], [10, -16], [20, -6], [20, 4], [10, -6], [0, 4], [-10, -6], [-20, 4]],
  'random points': [[-14, -12], [2, -17], [16, -6], [12, 13], [-4, 9], [-17, 5]],
};

// [x, y] or {x, y} points -> an SVG path scaled into a 48 x 48 box
function iconPath(pts, closed = true) {
  const P = pts.map(p => Array.isArray(p) ? p : [p.x, p.y]);
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = 36 / Math.max(x1 - x0, y1 - y0, 1e-6), cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  return P.map(([x, y], i) => `${i ? 'L' : 'M'}${(24 + (x - cx) * s).toFixed(1)} ${(24 + (y - cy) * s).toFixed(1)}`).join(' ') + (closed ? 'Z' : '');
}
const SPECIAL = {
  draw: '<path d="M10 38c6-2 9-10 15-12s9 6 14 2" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="39" cy="28" r="2.6" fill="currentColor"/>',
  points: '<g fill="currentColor"><circle cx="13" cy="16" r="3"/><circle cx="34" cy="11" r="3"/><circle cx="38" cy="33" r="3"/><circle cx="17" cy="37" r="3"/><circle cx="25" cy="24" r="3"/></g>',
  random: `<path d="${iconPath(IRREGULAR)}" fill="none" stroke="currentColor" stroke-width="2.2" stroke-dasharray="4 3" stroke-linejoin="round"/>`,
};
const svg = it => `<svg viewBox="0 0 48 48" aria-hidden="true">${it.special ? SPECIAL[it.special]
  : `<path d="${iconPath(it.pts, it.closed !== false)}" fill="currentColor" fill-opacity=".08" stroke="currentColor" stroke-width="2.8" stroke-linejoin="round"/>`}</svg>`;

// items: [{ value, label, pts? , closed?, special?: 'draw' | 'points' | 'random' }]
export function shapePicker(id, items, value) {
  const cur = items.find(i => i.value === value);
  return `<div class="h">Shape · <span class="pick-name">${cur ? cur.label : ''}</span></div>
    <div class="shapes" id="${id}" role="radiogroup" aria-label="Start shape">${items.map(it =>
      `<button type="button" role="radio" data-v="${it.value}" data-label="${it.label}" title="${it.label}" aria-label="${it.label}" aria-checked="${it.value === value}" class="${it.value === value ? 'on' : ''}">${svg(it)}</button>`).join('')}</div>`;
}
export function setPicked(el, value) {
  let label = '';
  el.querySelectorAll('[data-v]').forEach(b => { const on = b.dataset.v === value; b.classList.toggle('on', on); b.setAttribute('aria-checked', on); if (on) label = b.dataset.label; });
  const name = el.previousElementSibling?.querySelector('.pick-name'); if (name) name.textContent = label;
}
export function onPick(el, fn) {
  el.addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (b) { setPicked(el, b.dataset.v); fn(b.dataset.v); } });
}
