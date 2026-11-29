import { METH } from './data/methods.js';
import { RESEARCH } from './data/research.js';
import { mountSimulator } from './tools/simulator.js';
import { startSpecimens, specState, setSpecState } from './ui/specimen.js';
import { stainPicker, STAINS } from './ui/stains.js';
import { mountCVAE } from './tools/cvae.js';
import { mountNeural } from './tools/neural.js';
const LIVE = { sim: mountSimulator, cvae: mountCVAE, neural: mountNeural, compare: (p, h) => mountNeural(p, h, { compare: true }),
  v9: (p, h) => mountCVAE(p, h, { meta: 'models/model_v9.json', bridge: true }) };

const { samples: S, methods: M } = await (await fetch('data/samples.json')).json();
const FIGS = await (await fetch('data/figs.json')).json();   // original / redraw / new-pattern figures (tools/build_method_figs.py)
const $ = id => document.getElementById(id);
const cap = t => t.replace(/^./, c => c.toUpperCase());
const byN = n => S.find(x => x.n === n);

/* ---------- methods + tools ---------- */
const mBy = k => METH.find(m => m.k === k);

/* ---------- home ---------- */
const L = [
 'i x g x i x x i x',
 'x i x x x g x x i',
 'g x x i x x i x x',
 'x x i x g x x x i',
 'i x x x i x g x x'];
const ORDER = [0,48,4,33,9,13,22,6,51,16,12];   // 7 simulator runs (aged) + 4 model outputs
function home(){
  // a well plate: column numbers across the top, row letters down the side, every position a dish
  let k = 0, h = '<div class="plab"></div>' + Array.from({ length: 9 }, (_, i) => `<div class="plab">${i + 1}</div>`).join(''); mixAged = 0;
  L.forEach((row, r) => { h += `<div class="plab">${'ABCDE'[r]}</div>`; for (const c of row.split(' ')) {
    if (c === 'x' || c === 'g') h += '<div class="cell dish x"></div>';
    else { const s = S[ORDER[k++]];
      h += `<a class="cell i dish" href="#s${s.n}" aria-label="Sample ${s.n}">${spec(s, null, { stain: MIX_STAIN[(k - 1) % 4], view: s.aged ? MIX_VIEW[mixAged++ % 2] : 'line' })}<span class="tag">${s.n} · ${M[s.src].name}</span></a>`; }
  } });
  $('home').innerHTML = h;
  const cells = [...document.querySelectorAll('.cell.i')];
  cells.forEach((c, i) => setTimeout(() => c.classList.add('on'), 120 + ((i * 7919) % cells.length) * 55));
}

/* ---------- helpers ---------- */
const spec = (s, at, own) => `<canvas class="glow" aria-hidden="true"></canvas><canvas class="spec" data-n="${s.n}"${at != null ? ` data-at="${at}"` : ''}${own ? ` data-stain="${own.stain}" data-view="${own.view}"` : ''} role="img" aria-label="Sample ${s.n}"></canvas>`;
// home grid: every specimen in its own stain and view, so the grid shows the range
const MIX_STAIN = ['histology', 'microscopy', 'coral', 'magma'], MIX_VIEW = ['line', 'overlay'];   // the landing shows linework only, no filled bodies
let mixAged = 0;
const tile = (s, label, href, at) => `<${href ? `a href="${href}"` : 'div'} class="tile">${spec(s, at)}<span class="tag">${label}</span></${href ? 'a' : 'div'}>`;
const wide = (s, label) => `<div class="tile wide fixed zoom">${spec(s).replace('<canvas class="spec"', '<canvas data-zoom class="spec"')}
  <div class="zoombar"><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" class="zk" data-z="reset" aria-label="Reset zoom">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button></div>
  <span class="tag">${label} · scroll or pinch to zoom</span></div>`;
const stainBox = () => { const { stain, view } = specState(); return `<div class="stainbox">${stainPicker(stain, ['line', 'fill', 'overlay'], view)}</div>`; };
const dl = rows => `<dl>${rows.map(([a,b]) => `<dt>${a}:</dt><dd>${b}</dd>`).join('')}</dl>`;
const head2 = (name, right) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="pill">${name}</div>${right}</div>`;
const menuPill = (id, label) => `<button type="button" class="pill dim" data-menu="${id}">${label}<span class="tri">▼</span></button>`;
function showPane(html){ $('pane').innerHTML = html; }

/* ---------- menus (Samples, Methods, About): dropdowns over the page ---------- */
// the Samples menu is a small library: a few specimens per method, "See all" opens the rest of a group
const GROUPS = [['sim', 'Simulator', ['sim']], ['v42', 'v4.2 prior', ['v42']], ['v5', 'V5 prior', ['v5', 'kept']],
  ['mask', 'Masked prior', ['mask']], ['rep', 'Masked + repair', ['rep']], ['g65', 'V6.5 growth network', ['g65']], ['v9', 'V9 CVAE + bridge', ['v9']]];
const page = {};   // first sample shown in each group
function fillSamples(){
  $('lib').innerHTML = GROUPS.map(([k, name, srcs]) => {
    const all = S.filter(s => srcs.includes(s.src)), at = Math.min(page[k] || 0, Math.max(0, all.length - 4)), show = all.slice(at, at + 4);
    const pager = all.length > 4 ? `<div class="pager"><button type="button" data-pg="${k}" data-d="-4" ${at === 0 ? 'disabled' : ''} aria-label="Previous samples">‹</button>
      <span>${at + 1}–${at + show.length} of ${all.length}</span>
      <button type="button" data-pg="${k}" data-d="4" ${at + 4 >= all.length ? 'disabled' : ''} aria-label="Next samples">›</button></div>` : `<span class="soon">${all.length} samples</span>`;
    return `<div class="libgroup"><div class="libhead"><span>${name}</span>${pager}</div>
      <div class="libthumbs">${show.map(s => `<a href="#s${s.n}" class="libthumb" title="Sample ${s.n} · ${cap(s.shape)}">${spec(s, null, { stain: specState().stain, view: 'line' })}<span>${s.n}</span></a>`).join('')}</div></div>`;
  }).join('');
}
const TOOL_OF = { sim: 'sim', v42: 'cvae', g65: 'neural', v9: 'v9' };   // methods that run live in the page
function fillMethods(){
  $('mlist').innerHTML = METH.map(m => `<a class="row mrow" href="#m-${m.k}" data-n="${m.rep || ''}"><span>${m.n}</span><span>${m.name}</span>
    <span class="${TOOL_OF[m.k] ? '' : 'soon'}">${TOOL_OF[m.k] ? 'Live tool' : S.filter(s => m.src.includes(s.src)).length + ' samples'}</span></a>`).join('');
}
function closeMenus(except){
  document.querySelectorAll('.menu.open').forEach(m => { if (m.id !== except) m.classList.remove('open'); });
  document.querySelectorAll('[data-menu]').forEach(b => b.setAttribute('aria-expanded', !!except && b.dataset.menu === except && $(except).classList.contains('open')));
}
function openMenu(id, on){
  const m = $(id), o = on ?? !m.classList.contains('open');
  if (id === 'mSamples') fillSamples(); if (id === 'mMethods') fillMethods();
  m.classList.toggle('open', o); closeMenus(o ? id : null);
}

/* ---------- a sample ---------- */
function sample(s){
  const m = M[s.src], st = s.stages.concat([{img: s.img, label: s.src === 'sim' ? 'Final state' : 'Output'}]);
  const meth = METH.find(x => x.src.includes(s.src));
  showPane(head2(`Sample ${s.n} · ${m.name}`, menuPill('mSamples', 'All samples')) + `
    <div class="panel" style="width:50%;min-width:280px">
      <div class="h">Information</div>
      ${dl([['Sample', s.n], ['Method', `<a href="#m-${meth.k}"><u>${meth.name}</u></a>`], ['By', m.by], ['Start shape', cap(s.shape)]].concat(s.run ? [['Run', s.run]] : [], s.pieces != null ? [['Pieces', s.pieces]] : []))}
      <div class="h">Description</div>
      <p class="p">${m.desc.replace('{s}', s.shape)}</p>
      ${st.length > 1 ? `<div class="h">Stages</div>${dl(st.map((x,k) => [String(k+1).padStart(2,'0'), x.label]))}` : ''}
      ${stainBox()}
      ${s.aged ? '' : '<p class="p soon" style="margin-top:10px">No saved growth frames for this output, so it is shown in one colour, not by age.</p>'}
    </div>`);
  $('tiles').innerHTML = wide(s, st[st.length-1].label) + st.slice(0,-1).map((x, k) => tile(s, x.label, null, s.stageAt?.[k])).join('');
}

/* ---------- a method: its live tool when it has one, with the method behind "About this method" ---------- */
let stopTool = null;
// the method's research, as expandable grey sections: About · 01 Redraw · 02 New patterns · How it works · What we did · Results
const figGrid = (f, rows, n) => `<div class="fig" style="--n:${f.shapes.length}"><span></span>${f.shapes.map(x => `<span class="fhead">${cap(x)}</span>`).join('')}
  ${rows.map((r, j) => `<span class="flab"><b>Fig. ${n}${'abcd'[j]}</b>${r.label}</span>${r.cells.map(c => `<div class="fcell"><img class="ink" src="${c.img}" alt="${r.label}" loading="lazy">${c.pieces != null ? `<span class="fpc">${c.pieces} pc</span>` : ''}</div>`).join('')}`).join('')}</div>`;
const rtable = t => `<div class="rt"><div class="h">${t.title}${t.test ? ` · <span class="soon">${t.test}</span>` : ''}</div>
  <div class="rtable" style="--cols:${t.cols.length}"><div class="rr rh"><span></span>${t.cols.map(c => `<span>${c}</span>`).join('')}</div>
  ${t.rows.map(r => `<div class="rr">${r.map((v, j) => `<span${j ? '' : ' class="rk"'}>${v}</span>`).join('')}</div>`).join('')}</div></div>`;
function researchSections(m){
  const R = RESEARCH[m.k] || {}, f = FIGS[m.k], g65 = m.k === 'g65', out = [];
  out.push(['About this method', `<div class="h">By</div><div class="lines"><div>${m.by}</div></div>
    <div class="h">Type</div><div class="lines"><div>${m.type}</div></div>
    <div class="h">Description</div><p class="p">${R.lead || m.desc}</p>`]);
  if (f) out.push([`01 · ${g65 ? 'Regrow' : 'Redraw'}`, `<p class="p">${g65 ? 'The model is given a real run\'s start and grows it. Fig. 1a: what the simulator grew. Fig. 1b: what the model grew from the same start.'
      : 'The model is given the code of a real pattern and draws it back. Fig. 1a: the original from the simulator. Fig. 1b: the model\'s redraw' + (f.redraw.length > 2 ? '. Fig. 1c: the redraw through the tiles the prior writes.' : '.')}</p>
    ${figGrid(f, f.redraw, 1)}${R.rs ? `<p class="p">${R.rs}</p>` : ''}`]);
  if (f?.new) out.push(['02 · New patterns', `<p class="p">No real pattern is given: the model invents one from a start shape. Fig. 2a: a real simulator run from the same start, for reference only (the new pattern is not a copy of it). Fig. 2b: what the model made${f.new.length > 2 ? '. Fig. 2c: the same pattern after post-processing' : ''}.</p>
    ${figGrid(f, f.new, 2)}${R.ns ? `<p class="p">${R.ns}</p>` : ''}`]);
  if (R.steps) out.push(['How it works', R.steps.map(([k, v], j) => `<div class="h">${String(j + 1).padStart(2, '0')} · ${k}</div><p class="p">${v}</p>`).join('')]);
  if (R.did) out.push(['What we did', R.did.map(([k, v]) => `<div class="h">${k}</div><p class="p">${v}</p>`).join('')]);
  out.push(['Results', R.tables ? R.tables.map(rtable).join('') + (R.note ? `<p class="p">${R.note}</p>` : '')
    : `<div class="h">Results${m.k === 'sim' ? '' : ' · test runs'}</div>${dl(m.res)}`]);
  return out.map(([t, body], i) => `<button type="button" class="pill dim acc" data-acc="${i}" aria-expanded="false">${t}<span class="tri">▼</span></button>
    <div class="drop" id="acc${i}"><div><div class="panel">${body}</div></div></div>`).join('');
}
function method(m, compare){
  const live = TOOL_OF[m.k], mine = S.filter(s => m.src.includes(s.src));
  if (live) {
    showPane(head2(`${m.name}`, menuPill('mMethods', 'All methods')) + `<div class="accs">${researchSections(m)}</div>
      ${m.k === 'g65' ? `<div class="seg modeseg"><a href="#m-g65" class="${compare ? '' : 'on'}">Network</a><a href="#m-g65:compare" class="${compare ? 'on' : ''}">Compare with simulator</a></div>` : ''}
      <div class="panel simpanel"><div id="simPanel"></div></div>`);
    $('tiles').innerHTML = '<div id="simHost" style="grid-column:1/-1"></div>';
    const key = m.k === 'g65' && compare ? 'compare' : live;
    stopTool = LIVE[key]($('simPanel'), $('simHost'));
    return;
  }
  showPane(head2(`${m.name}`, menuPill('mMethods', 'All methods')) + `
    <div class="accs">${researchSections(m)}</div>
    <div class="panel"><div class="h">Tool</div><div class="soon">No live tool for this method yet</div>${stainBox()}</div>`);
  $('tiles').innerHTML = (m.rep ? wide(byN(m.rep), `${m.name}`) : '') + mine.filter(s => s.n !== m.rep).map(s => tile(s, `Sample ${s.n}`, `#s${s.n}`)).join('');
}

/* ---------- routing ---------- */
const OLD = { index: ['', 'mSamples'], methods: ['', 'mMethods'], tools: ['', 'mMethods'], about: ['', 'mAbout'],
  't-sim': ['m-sim'], 't-cvae': ['m-v42'], 't-neural': ['m-g65'], 't-compare': ['m-g65:compare'], 't-archive': ['', 'mSamples'] };
function route(){
  let h = location.hash.slice(1);
  if (OLD[h]) { const [to, menu] = OLD[h]; history.replaceState(null, '', '#' + to); h = to; if (menu) setTimeout(() => openMenu(menu, true)); }
  if (stopTool) { stopTool(); stopTool = null; }
  closeMenus();
  const sec = /^s\d+$/.test(h) ? 'mSamples' : /^m-/.test(h) ? 'mMethods' : '';
  document.querySelectorAll('.top [data-menu]').forEach(b => b.classList.toggle('here', b.dataset.menu === sec));
  if (!h) { $('arch').classList.add('hide'); $('home').classList.remove('hide'); home(); scrollTo(0,0); return; }
  $('home').classList.add('hide'); $('arch').classList.remove('hide');
  let m;
  if ((m = h.match(/^s(\d+)$/)) && byN(m[1])) sample(byN(m[1]));
  else if ((m = h.match(/^m-(\w+)(:compare)?$/)) && mBy(m[1])) method(mBy(m[1]), !!m[2]);
  else { location.hash = ''; return; }
  scrollTo(0,0);
}
addEventListener('hashchange', route);
document.addEventListener('click', e => {
  const b = e.target.closest('[data-acc]'); if (!b) return;
  const d = $('acc' + b.dataset.acc), o = !d.classList.contains('open');
  d.classList.toggle('open', o); b.setAttribute('aria-expanded', o);
});
document.addEventListener('click', e => {
  const b = e.target.closest('.zoombar [data-z]'); if (!b) return;
  const cv = b.closest('.tile').querySelector('canvas.spec');
  if (b.dataset.z === 'in') cv.zoomBy(1.6); else if (b.dataset.z === 'out') cv.zoomBy(1 / 1.6); else cv.zoomReset();
});
document.addEventListener('zoom', e => { const k = e.target.closest('.tile')?.querySelector('.zk'); if (k) k.textContent = Math.round(e.detail * 100) + '%'; }, true);
// stain + view for the archive (the live tools have their own, in .simpanel)
document.addEventListener('click', e => {
  if (e.target.closest('.simpanel')) return;
  const st = e.target.closest('.stainbox [data-stain]'), v = e.target.closest('.stainbox [data-view]');
  if (!st && !v) return;
  const box = (st || v).closest('.stainbox');
  if (st) { box.querySelectorAll('[data-stain]').forEach(b => b.classList.toggle('on', b === st)); box.querySelector('.stain-name').textContent = STAINS[st.dataset.stain].name; setSpecState({ stain: st.dataset.stain }); }
  if (v) { box.querySelectorAll('[data-view]').forEach(b => b.classList.toggle('on', b === v)); setSpecState({ view: v.dataset.view }); }
});
document.addEventListener('click', e => {
  const pg = e.target.closest('[data-pg]'); if (pg) { e.stopPropagation(); const k = pg.dataset.pg, n = S.filter(x => GROUPS.find(g => g[0] === k)[2].includes(x.src)).length; page[k] = Math.max(0, Math.min(n - 1, (page[k] || 0) + +pg.dataset.d)); fillSamples(); return; }
  const b = e.target.closest('[data-menu]'); if (b) { openMenu(b.dataset.menu); return; }
  if (!e.target.closest('.menu')) closeMenus();
});
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });

/* hover preview on any table row */
const peek = $('peek'), pimg = peek.querySelector('img');
document.addEventListener('mousemove', e => {
  const r = e.target.closest('.menu .list [data-n]');
  if (!r) { peek.classList.remove('on'); return; }
  pimg.src = byN(r.dataset.n).img;
  peek.style.left = (e.clientX + 70) + 'px'; peek.style.top = e.clientY + 'px'; peek.classList.add('on');
});

startSpecimens(S);
route();
