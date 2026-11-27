// Row controls for the live tools: one rounded row per control, label inside, value on the right.
//   selectRow  — "Shape ......... Circle ⇕" (a native select laid over the whole row)
//   rangeRow   — the row itself is the slider: a shaded fill up to the value, a thin handle at its
//                edge, dotted ticks across the rest, the number on the right
// syncRow(input) redraws a row after its value is changed from code.

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

export function selectRow(id, label, options, value) {
  const opts = options.map(([v, t]) => `<option value="${esc(v)}"${v === value ? ' selected' : ''}>${esc(t)}</option>`).join('');
  return `<label class="rc rc-sel"><span class="rc-l">${esc(label)}</span><span class="rc-v"></span>
    <svg class="rc-chev" viewBox="0 0 10 14" aria-hidden="true"><path d="M2 5.5l3-3 3 3M2 8.5l3 3 3-3" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round"/></svg>
    <select id="${id}" aria-label="${esc(label)}">${opts}</select></label>`;
}

export function rangeRow({ id = '', key = '', label, min, max, step, value, dp = 2, suffix = '' }) {
  return `<label class="rc rc-rng"><span class="rc-fill"></span><span class="rc-l">${esc(label)}</span><span class="rc-n"></span>
    <input type="range" ${id ? `id="${id}"` : ''} ${key ? `data-key="${key}"` : ''} min="${min}" max="${max}" step="${step}" value="${value}"
      data-dp="${dp}" data-suffix="${suffix}" aria-label="${esc(label)}"></label>`;
}

export function syncRow(el) {
  const row = el.closest('.rc'); if (!row) return;
  if (el.tagName === 'SELECT') { row.querySelector('.rc-v').textContent = el.options[el.selectedIndex]?.text ?? ''; return; }
  const lo = +el.min, hi = +el.max, v = +el.value, p = hi > lo ? (v - lo) / (hi - lo) : 0;
  row.style.setProperty('--p', p);
  const dp = +el.dataset.dp, n = dp ? v.toFixed(dp).replace(/0+$/, '').replace(/\.$/, '') : String(Math.round(v));
  row.querySelector('.rc-n').textContent = n + (el.dataset.suffix || '');
  row.classList.toggle('off', v === lo && lo === 0);
}

// keep every row in `root` in sync as the user drags or picks
export function bindRows(root) {
  root.querySelectorAll('.rc input, .rc select').forEach(syncRow);
  root.addEventListener('input', e => { if (e.target.closest('.rc')) syncRow(e.target); });
  root.addEventListener('change', e => { if (e.target.closest('.rc')) syncRow(e.target); });
}
