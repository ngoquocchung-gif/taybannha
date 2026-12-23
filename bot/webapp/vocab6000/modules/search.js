import { Vocab } from './vocabulary.js';
import { h, norm, clear, cefrChip, Lx } from './util.js';
import { L10n } from './l10n.js';

let normIndex = null;
function build() {
  normIndex = Vocab.index.map((w) => ({ w, en: norm(w.word) }));
  return normIndex;
}

export function search(q, limit = 30) {
  const n = norm(q);
  if (!n) return [];
  const idx = normIndex || build();
  const exact = [], starts = [], contains = [], local = [];
  for (const it of idx) {
    if (it.en === n) exact.push(it.w);
    else if (it.en.startsWith(n)) starts.push(it.w);
    else if (it.en.includes(n)) contains.push(it.w);
    else if (norm(L10n.meaning(it.w)).includes(n)) local.push(it.w);
  }
  starts.sort((a, b) => a.word.length - b.word.length);
  const hit = (x) => norm(x.name_en).includes(n) || norm(L10n.name(x.name_vi, x.name_en)).includes(n);
  const topics = Vocab.topics.topics.filter(hit);
  const branches = Vocab.topics.topics.flatMap((t) => t.branches).filter(hit);
  return { words: [...exact, ...starts, ...contains, ...local].slice(0, limit), topics: topics.slice(0, 5), branches: branches.slice(0, 5) };
}

export function mountSearch(input, box, go) {
  let sel = -1, items = [];
  const close = () => { box.hidden = true; sel = -1; };
  const render = () => {
    const r = search(input.value, 20);
    clear(box);
    items = [];
    if (!input.value.trim()) { close(); return; }
    for (const t of r.topics || []) items.push({ label: [h('span', {}, t.icon), h('b', {}, L10n.nameNode(t.name_vi, t.name_en)), h('span', { class: 'muted small' }, L10n.sub(t.name_vi, t.name_en))], href: `#/topic/${t.id}` });
    for (const b of r.branches || []) items.push({ label: [h('span', {}, '🌿'), h('b', {}, L10n.nameNode(b.name_vi, b.name_en)), h('span', { class: 'muted small' }, Lx('v6.app.tu', { name_en: b.name_en, count_v: b.count }))], href: `#/mindmap?focus=${b.id}` });
    for (const w of r.words || []) items.push({ label: [cefrChip(w.cefr), h('b', {}, w.word), h('span', { class: 'muted small' }, L10n.gloss(w))], href: `#/word/${w.id}` });
    if (!items.length) box.append(h('div', { class: 'muted small', style: { padding: '10px 12px' } }, Lx('v6.search.khong_tim_thay_ket_qua')));
    items.forEach((it, i) => box.append(h('button', { class: i === sel ? 'sel' : '', onmousedown: (e) => { e.preventDefault(); go(it.href); input.value = ''; close(); } }, it.label)));
    box.hidden = false;
  };
  input.addEventListener('input', () => { sel = -1; render(); });
  input.addEventListener('keydown', (e) => {
    if (box.hidden) return;
    if (e.key === 'ArrowDown') { sel = Math.min(items.length - 1, sel + 1); render(); e.preventDefault(); }
    else if (e.key === 'ArrowUp') { sel = Math.max(0, sel - 1); render(); e.preventDefault(); }
    else if (e.key === 'Enter') { const it = items[sel >= 0 ? sel : 0]; if (it) { go(it.href); input.value = ''; close(); } }
    else if (e.key === 'Escape') close();
  });
  input.addEventListener('blur', () => setTimeout(close, 150));
}
