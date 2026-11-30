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
// Pages in the Prada Index language (pradaindex.com/projects): every entry opens with a six-cell ruled bar,
// then a two-tone headline (title in ink, description in grey, same size), then a row of captioned images.
const WHEN = { sim: 'Nov 2026', v42: 'Oct 2026', v5: 'Nov 2026', mask: 'Nov 2026', rep: 'Nov 2026', g65: 'Nov 2026', v9: '29 Nov 2026' };
const GROUP_DESC = {
  sim: 'Real differential-growth runs: a line that lengthens, pushes against itself and folds.',
  v42: 'Patterns the v4.2 CVAE invents from its own learned prior.',
  v5: 'The V5 prior writes the code grid square by square; the kept ones come out as one clean line.',
  mask: 'The masked prior fills the whole code grid in a few fast passes.',
  rep: 'Masked-prior patterns after repair passes join broken pieces back on.',
  g65: 'Grown step by step by the V6.5 growth network, from images alone.',
  v9: 'The 99 kept patterns: invented by the CVAE, then joined into one piece by the nearest-neighbour bridge.' };
const firstSentence = t => (t || '').split(/(?<=\.)\s/)[0];
const pbar = cells => `<div class="pbar">${cells.map(c => `<span>${c}</span>`).join('')}</div>`;
const phead = (title, desc) => `<h2 class="phead"><b>${title}</b>${desc ? `<span>${desc}</span>` : ''}</h2>`;
const ownLook = x => ({ stain: MIX_STAIN[+x.n % 4], view: x.aged ? MIX_VIEW[+x.n % 2] : 'line' });   // each specimen in its own stain
const pcard = x => `<a class="pcard" href="#s${x.n}"><span class="pimg">${spec(x, null, ownLook(x))}</span>
  <b>Sample ${x.n}</b><span>${cap(x.shape)}</span><i>${x.pieces != null ? `${x.pieces} pc` : (x.run || M[x.src].name)}</i></a>`;
// home: the well plate, column numbers across the top, row letters down the side, every position a dish
function home(){
  $('home').className = '';
  let k = 0, h = '<div class="plab"></div>' + Array.from({ length: 9 }, (_, i) => `<div class="plab">${i + 1}</div>`).join(''); mixAged = 0;
  L.forEach((row, r) => { h += `<div class="plab">${'ABCDE'[r]}</div>`; for (const c of row.split(' ')) {
    if (c === 'x' || c === 'g') h += '<div class="cell dish x"></div>';
    else { const x = S[ORDER[k++]];
      h += `<a class="cell i dish" href="#s${x.n}" aria-label="Sample ${x.n}">${spec(x, null, { stain: MIX_STAIN[(k - 1) % 4], view: x.aged ? MIX_VIEW[mixAged++ % 2] : 'line' })}<span class="tag">${x.n} · ${M[x.src].name}</span></a>`; }
  } });
  $('home').innerHTML = h;
  const cells = [...document.querySelectorAll('#home .cell.i')];
  cells.forEach((c, i) => setTimeout(() => c.classList.add('on'), 120 + ((i * 7919) % cells.length) * 55));
  // one well opens into the featured specimen as you scroll
  const f = byN('57'), fm = methOf(f);
  $('feat').innerHTML = `<div class="fstick"><div class="fclip"><a class="fimg" href="#s${f.n}">${spec(f, null, { stain: 'ink', view: 'line' })}</a>
    <div class="ftxt">${sbar(f)}<a href="#s${f.n}">${phead(`Sample ${f.n}`, `Invented by the V9 CVAE from ${f.shape}, then joined into one line by the nearest-neighbour bridge.`)}</a></div></div></div>`;
  const cards = ['01','23','45','34','49','57','03','26','46','36','52','61','10','21','70'].map(byN).filter(Boolean);
  $('after').innerHTML = `<p class="pintro">${S.length} samples of differential growth, grown by a simulator or invented by our models. Every one is kept, labelled and drawn from its saved geometry.</p>
    <div class="pgrid">${cards.map(pcard).join('')}</div>
    <section class="pband"><div><p>Growth Lab is a research archive of differential growth, the rule behind coral, brain folds and lettuce leaves, and of the machine-learning models we trained to learn it.</p>
      <a class="pbtn" href="#about">ABOUT</a></div><a class="pbandimg" href="#s01">${spec(byN('01'), null, { stain: 'ink', view: 'line' })}</a></section>
    <section class="pindex"><input class="psearch" type="search" placeholder="TYPE TO SEARCH" aria-label="Search samples">
      <div class="ptable"><div class="ptr pth"><span>Sample</span><span>Method</span><span>Start shape</span><span>Run</span><span>Pieces</span><span>Kept</span><span>Date</span><span>Method mark</span></div>
      ${S.map(x => { const mm = methOf(x); return `<a class="ptr" href="#s${x.n}" data-n="${x.n}"><span>Sample ${x.n}</span><span>${M[x.src].name}</span><span>${cap(x.shape)}</span><span>${x.run || '—'}</span><span>${x.pieces ?? '—'}</span><span>${/kept/i.test(x.run || '') || x.src === 'kept' || x.src === 'v9' ? 'Kept' : '—'}</span><span>${WHEN[groupOf(x)] || ''}</span><span class="pmk">${mm.n}</span></a>`; }).join('')}</div></section>`;
  $('after').querySelector('.psearch').oninput = e => { const q = e.target.value.trim().toLowerCase();
    $('after').querySelectorAll('.ptr:not(.pth)').forEach(r => r.classList.toggle('hide', !!q && !r.textContent.toLowerCase().includes(q))); };
}
const methOf = x => METH.find(m => m.src.includes(x.src));
const groupOf = x => (GROUPS.find(g => g[2].includes(x.src)) || [''])[0];
// the six-cell bar every sample carries: Method | Sample | Start shape | Run | Pieces | GROWTH LAB
const sbar = x => pbar([methOf(x).name, `Sample ${x.n}`, cap(x.shape), x.run || M[x.src].name, x.pieces != null ? `${x.pieces} pc` : (x.aged ? 'Aged line' : 'Line'), 'GROWTH LAB']);
// samples: the well table, one lettered row per method, ten wells across, paging through each method's samples
const wellPage = {}, PER = 10;
function samplesPage(){
  $('home').className = 'wells';
  let h = '<div class="plab"></div>' + Array.from({ length: PER }, (_, i) => `<div class="plab">${i + 1}</div>`).join('');
  GROUPS.forEach(([k, name, srcs], r) => {
    const all = S.filter(x => srcs.includes(x.src)), at = Math.min(wellPage[k] || 0, Math.max(0, all.length - PER)), show = all.slice(at, at + PER);
    const meth = METH.find(m => m.src.some(q => srcs.includes(q)));
    const pager = all.length > PER ? `<span class="wpager"><button type="button" data-wp="${k}" data-d="-${PER}" ${at === 0 ? 'disabled' : ''} aria-label="Previous">‹</button>${at + 1}–${at + show.length} of ${all.length}<button type="button" data-wp="${k}" data-d="${PER}" ${at + PER >= all.length ? 'disabled' : ''} aria-label="Next">›</button></span>` : `<span class="wpager">${all.length} samples</span>`;
    h += `<div class="plab wlab"><b>(${'ABCDEFG'[r]}) ${name}</b>${meth ? `<a href="#m-${meth.k}">Method →</a>` : ''}${pager}</div>`;
    for (let c = 0; c < PER; c++) {
      const x = show[c];
      h += x ? `<a class="cell i dish on" href="#s${x.n}" aria-label="Sample ${x.n}">${spec(x, null, ownLook(x))}<span class="tag">${'ABCDEFG'[r]}${c + 1} · ${x.n}</span></a>` : '<div class="cell dish x"></div>';
    }
  });
  $('home').innerHTML = h;
}
document.addEventListener('click', e => {
  const b = e.target.closest('[data-wp]'); if (!b) return;
  const k = b.dataset.wp, n = S.filter(x => GROUPS.find(g => g[0] === k)[2].includes(x.src)).length;
  wellPage[k] = Math.max(0, Math.min(n - 1, (wellPage[k] || 0) + +b.dataset.d)); samplesPage();
});
// methods: one entry per method, its results as the grey line
function methodsPage(){
  $('home').className = 'pdoc';
  $('home').innerHTML = METH.map(m => `<section class="pentry">
    ${pbar([`${m.n} · ${m.name}`, m.type, m.by, `${S.filter(x => m.src.includes(x.src)).length} samples`, WHEN[m.k] || '', TOOL_OF[m.k] ? 'In the playground' : 'Samples only'])}
    <a href="#m-${m.k}">${phead(m.name, firstSentence(m.desc))}</a>
    <p class="pres">${m.res.map(([k, v]) => `<span><i>${k}</i> ${v}</span>`).join('')}</p></section>`).join('');
}
function aboutPage(){
  $('home').className = 'pdoc';
  $('home').innerHTML = `<section class="pabout"><h1 class="pbig">About</h1>
    <div class="pnarrow"><p>Growth Lab is a research archive of differential growth, the rule behind coral, brain folds and lettuce leaves, and of the machine-learning models we trained to learn it.</p>
    <p>Every pattern is kept as a sample: grown by the simulator, or invented by one of our models. Each method shows its redraw of real patterns next to the new patterns it invents. The models with a live tool run in the Playground.</p>
    <p class="pgrey">2,500 simulator runs · 21 start shapes · 2,000 / 250 / 250 split · ${S.length} samples kept here</p></div>
    <dl class="pcred"><dt>Research</dt><dd>Ali Chaaraoui &amp; Jay Anupoju</dd><dt>Advisor</dt><dd>Dr. Ferdousi</dd><dt>Institution</dt><dd>A research project at UNC Charlotte</dd>
    <dt>Contact</dt><dd><a href="https://alichaaraoui.com" target="_blank" rel="noopener">alichaaraoui.com</a></dd></dl></section>`;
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
// a pill that opens the one Menu at a section (samples | methods | colours | about)
const menuPill = (sub, label) => `<a class="pill dim" href="${sub === 'methods' ? '#methods' : '#samples'}">${label}<span>→</span></a>`;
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
    <span class="${TOOL_OF[m.k] ? '' : 'soon'}">${TOOL_OF[m.k] ? 'In the playground' : S.filter(s => m.src.includes(s.src)).length + ' samples'}</span></a>`).join('');
}
function closeMenus(except){
  document.querySelectorAll('.menu.open').forEach(m => { if (m.id !== except) m.classList.remove('open'); });
  document.querySelectorAll('[data-menu]').forEach(b => b.setAttribute('aria-expanded', !!except && b.dataset.menu === except && $(except).classList.contains('open')));
}
function openSub(k, on){   // one section of the menu open at a time
  document.querySelectorAll('#mMenu [data-sub]').forEach(b => {
    const o = b.dataset.sub === k && (on ?? b.getAttribute('aria-expanded') !== 'true');
    b.setAttribute('aria-expanded', o); $('sub-' + b.dataset.sub).classList.toggle('open', o);
  });
}
function openMenu(id, on, sub){
  const m = $(id), o = on ?? (sub ? true : !m.classList.contains('open'));
  if (o && $('lib')) { fillSamples(); fillMethods(); $('stainSlot').innerHTML = stainBox(); }
  m.classList.toggle('open', o); closeMenus(o ? id : null);
  if (o && sub) openSub(sub, true);
}

/* ---------- a sample: ruled bar (sticks, fills as you read, drops the method's other samples on hover), headline, stages two up ---------- */
function sample(s){
  const m = M[s.src], meth = methOf(s), st = s.stages.map((x, k) => ({ label: x.label, at: s.stageAt?.[k] })).concat([{ label: s.src === 'sim' ? 'Final state' : 'Output' }]);
  const sib = S.filter(x => meth.src.includes(x.src)), i = sib.indexOf(s), near = sib.slice(Math.max(0, i - 6), i + 7);
  $('home').className = 'pdoc';
  $('home').innerHTML = `<article class="psample">
    <div class="pstick">${sbar(s).replace('<span>' + meth.name + '</span>', `<span><a href="#m-${meth.k}">${meth.name}</a></span>`)}
      <div class="psw">${near.map(x => `<a href="#s${x.n}" class="${x === s ? 'on' : ''}"><span class="pimg">${spec(x, null, ownLook(x))}</span>${x.n}</a>`).join('')}</div></div>
    ${phead(`Sample ${s.n}`, `${cap(s.shape)} start · ${m.name}`)}
    <p class="pintro c">${m.desc.replace('{s}', s.shape)}${s.aged ? '' : ' No growth frames were saved for this output, so it is drawn in one colour, not by age.'}</p>
    <div class="pstages">${st.map((x, k) => `<figure${st.length === 1 ? ' class="one"' : ''}><div class="pimg">${spec(s, x.at, { stain: 'ink', view: s.aged ? 'overlay' : 'line' })}</div><figcaption>${String(k + 1).padStart(2, '0')} · ${x.label}</figcaption></figure>`).join('')}</div>
    <nav class="pnext">${sib[i - 1] ? `<a href="#s${sib[i - 1].n}">← Sample ${sib[i - 1].n}</a>` : '<span></span>'}<a href="#m-${meth.k}">${meth.name}</a>${sib[i + 1] ? `<a href="#s${sib[i + 1].n}">Sample ${sib[i + 1].n} →</a>` : '<span></span>'}</nav></article>`;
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
function method(m){
  const live = TOOL_OF[m.k], mine = S.filter(s => m.src.includes(s.src)), R = RESEARCH[m.k] || {}, f = FIGS[m.k], g65 = m.k === 'g65';
  const sec = (n, t, body) => `<section class="psec"><h3><span>${n}</span>${t}</h3>${body}</section>`;
  const parts = [];
  if (f) parts.push(sec('01', g65 ? 'Regrow' : 'Redraw', `<p>${g65 ? 'The model is given a real run\'s start and grows it. Fig. 1a: what the simulator grew. Fig. 1b: what the model grew from the same start.'
      : 'The model is given the code of a real pattern and draws it back. Fig. 1a: the original from the simulator. Fig. 1b: the model\'s redraw' + (f.redraw.length > 2 ? '. Fig. 1c: the redraw through the tiles the prior writes.' : '.')}</p>${figGrid(f, f.redraw, 1)}${R.rs ? `<p>${R.rs}</p>` : ''}`));
  if (f?.new) parts.push(sec('02', 'New patterns', `<p>No real pattern is given: the model invents one from a start shape. Fig. 2a: a real simulator run from the same start, for reference only (the new pattern is not a copy of it). Fig. 2b: what the model made${f.new.length > 2 ? '. Fig. 2c: the same pattern after post-processing' : ''}.</p>${figGrid(f, f.new, 2)}${R.ns ? `<p>${R.ns}</p>` : ''}`));
  let n = parts.length;
  if (R.steps) parts.push(sec(String(++n).padStart(2, '0'), 'How it works', R.steps.map(([k, v]) => `<p><b>${k}</b> ${v}</p>`).join('')));
  if (R.did) parts.push(sec(String(++n).padStart(2, '0'), 'What we did', R.did.map(([k, v]) => `<p><b>${k}</b> ${v}</p>`).join('')));
  parts.push(sec(String(++n).padStart(2, '0'), 'Results', R.tables ? R.tables.map(rtable).join('') + (R.note ? `<p>${R.note}</p>` : '') : `${dl(m.res)}`));
  $('home').className = 'pdoc';
  $('home').innerHTML = `<article class="pmethod">
    ${pbar([`${m.n} · Method`, m.type, m.by, `${mine.length} samples`, WHEN[m.k] || '', live ? 'Live tool' : 'Samples only'])}
    ${phead(m.name, firstSentence(m.desc))}
    <div class="pstrip">${mine.slice(0, 14).map((x, j) => `<a class="pcard${j % 3 === 1 ? ' w2' : ''}" href="#s${x.n}"><span class="pimg">${spec(x, null, ownLook(x))}</span><b>Sample ${x.n}</b><span>${cap(x.shape)}</span></a>`).join('')}</div>
    <div class="pread"><p class="plead">${R.lead || m.desc}</p>${parts.join('')}
      ${live ? `<a class="ptry" href="#play-${live}">Try in playground →</a>` : '<p class="pgrey">No live tool for this method yet.</p>'}</div></article>`;
}

/* ---------- playground: every live method in one place, the start shape carries across, a tray to compare ---------- */
const PLAY = [['sim', 'Simulator'], ['cvae', 'v4.2 prior'], ['neural', 'V6.5 growth network'], ['compare', 'V6.5 vs simulator'], ['v9', 'V9 CVAE + bridge']];
let playKey = 'v9', picked = null;
const tray = [];
const normShape = t => (t || '').toLowerCase().replace(/random|shape|point|[()\s-]/g, '');
function playground(key){
  if (key && PLAY.some(p => p[0] === key)) playKey = key;
  showPane(head2('Playground', menuPill('methods', 'All methods')) + `
    <div class="playlist">${PLAY.map(([k, n]) => `<button type="button" class="pill dim${k === playKey ? ' on' : ''}" data-play="${k}">${n}</button>`).join('')}</div>
    <div class="panel simpanel"><div id="simPanel"></div></div>`);
  $('tiles').innerHTML = `<div id="simHost" style="grid-column:1/-1"></div>
    <div class="panel traybox" style="grid-column:1/-1"><div class="trayhead"><span class="h">Tray · <span id="trayN">0</span> kept this visit</span>
      <button type="button" class="pill" id="bKeep">Keep this pattern</button><button type="button" class="pill dim" id="bClear">Clear</button></div>
      <div class="tray" id="tray"></div></div>`;
  drawTray(); mountPlay();
  document.querySelectorAll('[data-play]').forEach(b => b.onclick = () => {
    playKey = b.dataset.play; history.replaceState(null, '', '#play-' + playKey);
    document.querySelectorAll('[data-play]').forEach(x => x.classList.toggle('on', x === b)); mountPlay();
  });
  $('bKeep').onclick = keep;
  $('bClear').onclick = () => { tray.length = 0; drawTray(); };
}
function mountPlay(){
  if (stopTool) stopTool();
  const stop = LIVE[playKey]($('simPanel'), $('simHost'));
  let t = 0, alive = true;
  const carry = () => {   // pick the same start shape in the method just opened, when it has one
    if (!alive || !picked) return;
    const bs = [...$('simPanel').querySelectorAll('.shapes button[data-label]')];
    if (!bs.length) { if (t++ < 40) setTimeout(carry, 250); return; }
    const b = bs.find(x => normShape(x.dataset.label) === normShape(picked));
    if (b && !b.classList.contains('on')) b.click();
  };
  carry();
  stopTool = () => { alive = false; stop?.(); };
}
document.addEventListener('click', e => {
  const b = e.target.closest('#simPanel .shapes button[data-label]');
  if (b && /^#play/.test(location.hash)) picked = b.dataset.label;
}, true);
function keep(){
  const cvs = [...$('simHost').querySelectorAll('.simtile canvas')].filter(c => c.width && c.height);
  if (!cvs.length) return;
  const H = 320, out = document.createElement('canvas'); out.width = H * cvs.length; out.height = H;
  const g = out.getContext('2d'); g.fillStyle = '#efefef'; g.fillRect(0, 0, out.width, H);
  cvs.forEach((c, i) => { const sz = Math.min(c.width, c.height); g.drawImage(c, (c.width - sz) / 2, (c.height - sz) / 2, sz, sz, i * H, 0, H, H); });
  const name = PLAY.find(p => p[0] === playKey)[1], shape = $('simPanel').querySelector('.pick-name')?.textContent || '';
  tray.unshift({ img: out.toDataURL('image/png'), label: `${name}${shape ? ' · ' + shape : ''}`, wide: cvs.length > 1 });
  drawTray();
}
function drawTray(){
  $('trayN').textContent = tray.length;
  $('tray').innerHTML = tray.length ? tray.map((t, i) => `<figure class="${t.wide ? 'wide' : ''}"><img src="${t.img}" alt="${t.label}"><figcaption>${t.label}<a download="growth-lab-${i + 1}.png" href="${t.img}">Download</a></figcaption></figure>`).join('')
    : '<p class="soon">Make a pattern above and press Keep to line it up here, next to other methods.</p>';
}

/* ---------- routing ---------- */
const OLD = { index: ['samples'], tools: ['methods'],
  't-sim': ['play-sim'], 't-cvae': ['play-cvae'], 't-neural': ['play-neural'], 't-compare': ['play-compare'], 't-archive': [''],
  'm-g65:compare': ['play-compare'] };
function route(){
  let h = location.hash.slice(1);
  if (OLD[h]) { const [to] = OLD[h]; history.replaceState(null, '', '#' + to); h = to; }
  if (stopTool) { stopTool(); stopTool = null; }
  closeMenus();
  const sec = h === 'samples' || /^s\d+$/.test(h) ? 'samples' : /^m-|^methods$/.test(h) ? 'methods' : /^play/.test(h) ? 'play' : h === 'about' ? 'about' : '';
  document.querySelectorAll('.pnav [data-sec]').forEach(b => b.classList.toggle('here', b.dataset.sec === sec));
  const isHome = h === '';
  // the wide first cell of the nav says where you are
  const wm = h.match(/^s(\d+)$/), mm = h.match(/^m-(\w+)$/);
  $('where').textContent = isHome ? 'A Differential Growth Archive' : h === 'samples' ? 'Samples · well table' : h === 'methods' ? 'Methods'
    : h === 'about' ? 'About' : /^play/.test(h) ? 'Playground' : wm && byN(wm[1]) ? `Sample ${wm[1]} · ${M[byN(wm[1]).src].name}` : mm && mBy(mm[1]) ? mBy(mm[1]).name : '';
  ['cover', 'feat', 'after'].forEach(id => $(id).classList.toggle('hide', !isHome));
  document.body.classList.toggle('onhome', isHome);
  const PAGES = { '': home, samples: samplesPage, methods: methodsPage, about: aboutPage };
  let m;
  const inHome = PAGES[h] || ((m = h.match(/^s(\d+)$/)) && byN(m[1])) || ((m = h.match(/^m-(\w+)$/)) && mBy(m[1]));
  if (inHome) {
    $('arch').classList.add('hide'); $('home').classList.remove('hide');
    if (PAGES[h]) PAGES[h](); else if (h[0] === 's') sample(byN(m[1])); else method(mBy(m[1]));
  } else if ((m = h.match(/^play(?:-(\w+))?$/))) { $('home').classList.add('hide'); $('arch').classList.remove('hide'); playground(m[1]); }
  else { location.hash = ''; return; }
  scrollTo(0,0); onScroll();
}
// scroll: the opening well on the home page, the reading fill on a sample's bar
function onScroll(){
  const fe = $('feat'), fc = fe.querySelector('.fclip');
  if (fc && !fe.classList.contains('hide')) {
    const r = fe.getBoundingClientRect(), t = Math.min(1, Math.max(0, -r.top / (r.height - innerHeight) * 1.6));
    fc.style.setProperty('--r', (5 + t * 95) + 'vmax'); fe.classList.toggle('open', t > .55);
  }
  // the nav bar fills grey from left to right as you move down the page
  const d = document.documentElement; $('nav').style.setProperty('--p', Math.min(1, scrollY / Math.max(1, d.scrollHeight - innerHeight)));
}
addEventListener('scroll', onScroll, { passive: true });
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
  const sb = e.target.closest('#mMenu [data-sub]'); if (sb) { openSub(sb.dataset.sub); return; }
  if (e.target.closest('#mMenu a[href]')) { closeMenus(); return; }
  const b = e.target.closest('[data-menu]'); if (b) { openMenu(b.dataset.menu, null, b.dataset.openSub); return; }
  if (!e.target.closest('.menu')) closeMenus();
});
addEventListener('keydown', e => { if (e.key === 'Escape') closeMenus(); });

/* hover preview on any table row */
const peek = $('peek'), pimg = peek.querySelector('img');
document.addEventListener('mousemove', e => {
  const r = e.target.closest('.menu .list [data-n], .ptable [data-n]');
  if (!r) { peek.classList.remove('on'); return; }
  pimg.src = byN(r.dataset.n).img;
  peek.style.left = (e.clientX + 70) + 'px'; peek.style.top = e.clientY + 'px'; peek.classList.add('on');
});

startSpecimens(S);
route();
