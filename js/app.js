import { METH, TOOLS } from './data/methods.js';
import { mountSimulator } from './tools/simulator.js';
import { startSpecimens, specState, setSpecState } from './ui/specimen.js';
import { stainPicker, STAINS } from './ui/stains.js';
import { mountCVAE } from './tools/cvae.js';
import { mountNeural } from './tools/neural.js';
const LIVE = { sim: mountSimulator, cvae: mountCVAE, neural: mountNeural, compare: (p, h) => mountNeural(p, h, { compare: true }) };

const { samples: S, methods: M } = await (await fetch('data/samples.json')).json();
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
  let k = 0, h = ''; mixAged = 0;
  for (const row of L) for (const c of row.split(' ')) {
    if (c === 'x') h += '<div class="cell x"></div>';
    else if (c === 'g') h += '<div class="cell g x"></div>';
    else { const s = S[ORDER[k++]];
      h += `<a class="cell i" href="#s${s.n}" aria-label="Sample ${s.n}">${spec(s, null, { stain: MIX_STAIN[(k - 1) % 4], view: s.aged ? MIX_VIEW[mixAged++ % 2] : 'line' })}<span class="tag">${s.n} · ${M[s.src].name}</span></a>`; }
  }
  $('home').innerHTML = h;
  const cells = [...document.querySelectorAll('.cell.i')];
  cells.forEach((c, i) => setTimeout(() => c.classList.add('on'), 120 + ((i * 7919) % cells.length) * 55));
}

/* ---------- helpers ---------- */
const spec = (s, at, own) => `<canvas class="spec" data-n="${s.n}"${at != null ? ` data-at="${at}"` : ''}${own ? ` data-stain="${own.stain}" data-view="${own.view}"` : ''} role="img" aria-label="Sample ${s.n}"></canvas>`;
// home grid: every specimen in its own stain and view, so the grid shows the range
const MIX_STAIN = ['histology', 'microscopy', 'coral', 'magma'], MIX_VIEW = ['line', 'overlay'];   // the landing shows linework only, no filled bodies
let mixAged = 0;
const tile = (s, label, href, at) => `<${href ? `a href="${href}"` : 'div'} class="tile">${spec(s, at)}<span class="tag">${label}</span></${href ? 'a' : 'div'}>`;
const wide = (s, label) => `<div class="tile wide fixed zoom">${spec(s).replace('<canvas ', '<canvas data-zoom ')}
  <div class="zoombar"><button type="button" data-z="out" aria-label="Zoom out">−</button><button type="button" class="zk" data-z="reset" aria-label="Reset zoom">100%</button><button type="button" data-z="in" aria-label="Zoom in">+</button></div>
  <span class="tag">${label} · scroll or pinch to zoom</span></div>`;
const stainBox = () => { const { stain, view } = specState(); return `<div class="stainbox">${stainPicker(stain, ['line', 'fill', 'overlay'], view)}</div>`; };
const dl = rows => `<dl>${rows.map(([a,b]) => `<dt>${a}:</dt><dd>${b}</dd>`).join('')}</dl>`;
const head2 = (name, back, label) => `<div style="display:grid;grid-template-columns:1fr 1fr;gap:8px"><div class="pill">${name}</div><a class="pill dim" href="${back}">${label}<span class="tri">▼</span></a></div>`;
function showPane(html){ $('overview').classList.add('hide'); const p = $('pane'); p.classList.remove('hide'); p.innerHTML = html; }

/* ---------- samples ---------- */
let filter = 'all';
const FILTERS = [['all','All'],['sim','Simulator'],['v42','v4.2 prior'],['v5','V5 prior'],['kept','V5 kept'],['mask','Masked prior'],['rep','Masked + repair'],['g65','V6.5 growth net']];
function overview(){
  $('overview').classList.remove('hide'); $('pane').classList.add('hide');
  $('stainBox').innerHTML = stainBox();
  $('filters').innerHTML = FILTERS.map(([k,n]) => `<button data-f="${k}" class="${k===filter?'on':''}">${n}</button>`).join('');
  const list = S.filter(s => filter === 'all' || s.src === filter);
  $('list').innerHTML = list.map(s =>
    `<a class="row" href="#s${s.n}" data-n="${s.n}"><span>${s.n}</span><span>${M[s.src].name}</span><span>${cap(s.shape)}</span><span class="c4">${s.pieces ?? '—'}</span><span>2026</span></a>`).join('');
  $('tiles').innerHTML = list.map(s => tile(s, `Sample ${s.n} · ${M[s.src].name}`, `#s${s.n}`)).join('');
}
function sample(s){
  const m = M[s.src], st = s.stages.concat([{img: s.img, label: s.src === 'sim' ? 'Final state' : 'Output'}]);
  const meth = METH.find(x => x.src.includes(s.src));
  showPane(head2(`Sample ${s.n} · ${m.name}`, '#index', 'Back to samples') + `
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

/* ---------- methods ---------- */
function methods(){
  showPane(`<div class="panel">
    <div class="row mrow head"><span>#</span><span>Method</span><span>By</span><span class="c4">Samples</span></div>
    <div class="list">${METH.map(m => `<a class="row mrow" href="#m-${m.k}" data-n="${m.rep}"><span>${m.n}</span><span>${m.name}</span><span>${m.by.replace(/ \(.*?\)/g,'')}</span><span class="c4">${S.filter(s => m.src.includes(s.src)).length}</span></a>`).join('')}</div>
  </div>`);
  $('tiles').innerHTML = METH.map(m => tile(byN(m.rep), `${m.n} · ${m.name}`, `#m-${m.k}`)).join('');
}
function method(m){
  const t = TOOLS.find(x => x.k === m.tool);
  const mine = S.filter(s => m.src.includes(s.src));
  showPane(head2(`Method ${m.n} · ${m.name}`, '#methods', 'Back to methods') + `
    <div class="panel" style="width:50%;min-width:280px">
      <div class="h">Information</div>
      ${dl([['Method', m.n], ['By', m.by], ['Type', m.type], ['Samples', mine.length], ['Year', '2026']])}
      <div class="h">Description</div>
      <p class="p">${m.desc}</p>
      <div class="h">Results${m.k === 'sim' ? '' : ' · test runs'}</div>
      ${dl(m.res)}
      <div class="h">Tool</div>
      ${t ? (t.status !== 'Coming soon' ? `<a class="lines" href="#t-${t.k}"><u>${t.name}</u> · ${t.status}</a>` : `<div class="soon">${t.name} · ${t.status}</div>`) : '<div class="soon">No public tool yet</div>'}
    </div>`);
  $('tiles').innerHTML = wide(byN(m.rep), `${m.name}`) + mine.filter(s => s.n !== m.rep).map(s => tile(s, `Sample ${s.n}`, `#s${s.n}`)).join('');
}

/* ---------- tools ---------- */
function tools(){
  showPane(`<div class="panel">
    <div class="row mrow head"><span>#</span><span>Tool</span><span>Method</span><span class="c4">Status</span></div>
    <div class="list">${TOOLS.map(t => `<a class="row mrow" href="#t-${t.k}" data-n="${t.reps[0]}"><span>${t.n}</span><span>${t.name}</span><span>${t.method ? mBy(t.method).name : 'All methods'}</span><span class="c4 ${t.status === 'Coming soon' ? 'soon' : ''}">${t.status}</span></a>`).join('')}</div>
  </div>`);
  $('tiles').innerHTML = TOOLS.map(t => tile(byN(t.reps[0]), `${t.n} · ${t.name}`, `#t-${t.k}`)).join('');
}
let stopTool = null;
function liveTool(t){
  showPane(head2(`Tool ${t.n} · ${t.name}`, '#tools', 'Back to tools') + `
    <div class="panel simpanel"><div id="simPanel"></div></div>`);
  $('tiles').innerHTML = '<div id="simHost" style="grid-column:1/-1"></div>';
  stopTool = LIVE[t.k]($('simPanel'), $('simHost'));
}
function tool(t){
  if (LIVE[t.k]) return liveTool(t);
  const ext = t.url && t.url.startsWith('http');
  showPane(head2(`Tool ${t.n} · ${t.name}`, '#tools', 'Back to tools') + `
    <div class="panel" style="width:50%;min-width:280px">
      <div class="h">Information</div>
      ${dl([['Tool', t.n], ['Method', t.method ? `<a href="#m-${t.method}"><u>${mBy(t.method).name}</u></a>` : 'All methods'], ['Runs in', 'Your browser'], ['Status', t.status]])}
      <div class="h">Description</div>
      <p class="p">${t.desc}</p>
      ${t.url ? `<a class="pill open-tool" href="${t.url}" ${ext ? 'target="_blank" rel="noopener"' : ''}>Open ${t.name} ${ext ? '↗' : '→'}</a>` : '<div class="pill open-tool" style="background:var(--pill);color:var(--mute);cursor:default">Coming soon</div>'}
    </div>`);
  $('tiles').innerHTML = wide(byN(t.reps[0]), t.name) + t.reps.slice(1).map(n => tile(byN(n), `Sample ${n}`, `#s${n}`)).join('');
}

/* ---------- routing ---------- */
function setAbout(o){ $('dAbout').classList.toggle('open', o); $('bAbout').setAttribute('aria-expanded', o); }
function route(){
  const h = location.hash.slice(1);
  if (stopTool) { stopTool(); stopTool = null; }
  const sec = !h || h === 'about' && false ? '' : /^(index|s\d+)$/.test(h) ? 'samples' : /^(methods|m-)/.test(h) ? 'methods' : /^(tools|t-)/.test(h) ? 'tools' : 'samples';
  document.querySelectorAll('.pill.nav').forEach(p => p.setAttribute('aria-expanded', !!h && p.dataset.sec === sec));
  if (!h) { $('arch').classList.add('hide'); $('home').classList.remove('hide'); setAbout(false); home(); scrollTo(0,0); return; }
  $('home').classList.add('hide'); $('arch').classList.remove('hide');
  let m;
  if ((m = h.match(/^s(\d+)$/)) && byN(m[1])) sample(byN(m[1]));
  else if (h === 'methods') methods();
  else if ((m = h.match(/^m-(\w+)$/)) && mBy(m[1])) method(mBy(m[1]));
  else if (h === 'tools') tools();
  else if ((m = h.match(/^t-(\w+)$/)) && TOOLS.find(x => x.k === m[1])) tool(TOOLS.find(x => x.k === m[1]));
  else overview();
  setAbout(h === 'about');
  scrollTo(0,0);
}
addEventListener('hashchange', route);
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
  const f = e.target.closest('[data-f]'); if (f) { filter = f.dataset.f; overview(); }
});
$('bAbout').onclick = () => {
  if (!location.hash) { location.hash = 'about'; return; }
  setAbout(!$('dAbout').classList.contains('open'));
};

/* hover preview on any table row */
const peek = $('peek'), pimg = peek.querySelector('img');
document.addEventListener('mousemove', e => {
  const r = e.target.closest('.list [data-n]');
  if (!r) { peek.classList.remove('on'); return; }
  pimg.src = byN(r.dataset.n).img;
  peek.style.left = (e.clientX + 70) + 'px'; peek.style.top = e.clientY + 'px'; peek.classList.add('on');
});

startSpecimens(S);
route();
