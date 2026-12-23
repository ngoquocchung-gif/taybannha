import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { statusOf, STATUS_LABEL } from './spaced-repetition.js';
import { byTopic, byBranch } from './statistics.js';
import { Pron } from './pronunciation.js';
import { h, clear, norm, cefrChip, pct, bar, Lx } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const COL = [0, 230, 490, 760, 960];
const W = [200, 230, 240, 170, 300];
const HGT = [40, 34, 32, 28, 26];
const GAP = 8;
const GROUP_COLOR = { A: '#0ea5e9', B: '#ec4899', C: '#14b8a6', D: '#6366f1', E: '#84cc16' };
const CEFR_COLOR = { A1: '#22c55e', A2: '#3b82f6', B1: '#eab308', B2: '#f97316', C1: '#a855f7' };

function s(tag, attrs = {}, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs)) if (v !== null && v !== undefined) el.setAttribute(k, v);
  kids.forEach((k) => el.append(k instanceof Node ? k : document.createTextNode(String(k))));
  return el;
}

function trunc(t, n) { t = String(t); return t.length > n ? t.slice(0, n - 1) + '…' : t; }

export function createMindmap(container, { go, focus } = {}) {
  const st = { expanded: new Set(['root']), selected: null, highlight: new Set(), k: 0.85, tx: 30, ty: 0, cefr: new Set(['A1', 'A2', 'B1', 'B2', 'C1']), status: 'all', topic: 'all', focusMode: false, wordCache: new Map(), nodes: new Map(), asked: new Set() };
  const tProg = byTopic();

  const cefrBoxes = ['A1', 'A2', 'B1', 'B2', 'C1'].map((lv) => h('label', { class: 'chip', style: { cursor: 'pointer' } },
    h('input', { type: 'checkbox', checked: true, onchange: (e) => { e.target.checked ? st.cefr.add(lv) : st.cefr.delete(lv); render(); } }), cefrChip(lv)));
  const statusSel = h('select', { onchange: (e) => { st.status = e.target.value; render(); }, 'aria-label': Lx('v6.mindmap.loc_theo_trang_thai_hoc') },
    h('option', { value: 'all' }, Lx('v6.app.moi_trang_thai')), ...Object.entries(STATUS_LABEL).map(([k, v]) => h('option', { value: k }, v)), h('option', { value: 'favorite' }, Lx('v6.mindmap.yeu_thich')));
  const topicSel = h('select', { onchange: (e) => { st.topic = e.target.value; if (st.topic !== 'all') st.expanded.add(st.topic); render(); setTimeout(fit, 0); }, 'aria-label': Lx('v6.mindmap.loc_theo_chu_de') },
    h('option', { value: 'all' }, Lx('v6.mindmap.tat_ca_30_chu_de')), ...Vocab.topics.topics.map((t) => h('option', { value: t.id }, `${t.num}. ${L10n.name(t.name_vi, t.name_en)}`)));
  const findInput = h('input', { type: 'search', placeholder: Lx('v6.mindmap.tim_node_trong_mindmap'), style: { minWidth: '180px', flex: '1' }, onkeydown: (e) => { if (e.key === 'Enter') findNode(e.target.value); } });
  const focusBtn = h('button', { class: 'btn sm', onclick: () => { st.focusMode = !st.focusMode; focusBtn.classList.toggle('pri', st.focusMode); render(); } }, Lx('v6.mindmap.focus'));
  const tools = h('div', { class: 'mm-tools' },
    h('button', { class: 'btn sm', title: Lx('v6.mindmap.phong_to'), onclick: () => zoom(1.2) }, '＋'),
    h('button', { class: 'btn sm', title: Lx('v6.mindmap.thu_nho'), onclick: () => zoom(1 / 1.2) }, '－'),
    h('button', { class: 'btn sm', onclick: () => { st.expanded = new Set(['root']); st.selected = null; st.highlight.clear(); st.topic = 'all'; topicSel.value = 'all'; render(); fit(); } }, Lx('v6.mindmap.dat_lai')),
    h('button', { class: 'btn sm', onclick: () => { Vocab.topics.topics.forEach((t) => st.expanded.add(t.id)); render(); fit(); } }, Lx('v6.mindmap.mo_30_chu_de')),
    h('button', { class: 'btn sm', onclick: () => { st.expanded = new Set(['root']); render(); fit(); } }, Lx('v6.mindmap.thu_gon')),
    focusBtn, findInput, h('button', { class: 'btn sm', onclick: () => findNode(findInput.value) }, Lx('v6.mindmap.tim')));
  const filters = h('div', { class: 'mm-tools' }, ...cefrBoxes, statusSel, topicSel);
  const svg = s('svg', { role: 'img', 'aria-label': Lx('v6.mindmap.so_do_tu_duy_6000_tu') });
  const vp = s('g');
  svg.append(vp);
  const info = h('div', { class: 'card mm-info', hidden: true });
  const wrap = h('div', { class: 'mm-wrap' }, svg, info);
  clear(container).append(tools, filters, wrap);

  function wordVisible(w) {
    if (!st.cefr.has(w.cefr)) return false;
    if (st.status === 'all') return true;
    const r = Store.rec(w.id);
    if (st.status === 'favorite') return !!(r && r.favorite);
    return statusOf(r) === st.status;
  }

  function children(node) {
    if (node.id === 'root') {
      let ts = Vocab.topics.topics;
      if (st.topic !== 'all') ts = ts.filter((t) => t.id === st.topic);
      return ts.map((t) => ({ id: t.id, level: 1, t, label: `${t.icon} ${t.num}. ${L10n.name(t.name_vi, t.name_en)}`, sub: `${t.name_en} · ${pct(tProg[t.id].learned, 200)}%` }));
    }
    if (node.level === 1) return node.t.branches.map((b) => ({ id: b.id, level: 2, b, label: L10n.name(b.name_vi, b.name_en), sub: Lx('v6.app.tu', { name_en: b.name_en, count_v: b.count }) }));
    if (node.level === 2) return Vocab.index.filter((w) => w.branch_id === node.id && wordVisible(w)).map((w) => ({ id: w.id, level: 3, w, label: w.word, sub: L10n.meaning(w) }));
    if (node.level === 3) {
      const full = st.wordCache.get(node.id);
      if (!full) return [];
      const kids = [];
      (full.related_phrases || []).forEach((p, i) => kids.push({ id: `P:${node.id}:r${i}`, level: 4, label: `🧩 ${p}` }));
      (full.collocations || []).forEach((p, i) => kids.push({ id: `P:${node.id}:c${i}`, level: 4, label: `🔗 ${p}` }));
      (full.speaking_examples || []).slice(0, 2).forEach((p, i) => kids.push({ id: `P:${node.id}:s${i}`, level: 4, label: `💬 ${p.en}` }));
      if (!kids.length && full.example_en) kids.push({ id: `P:${node.id}:e`, level: 4, label: `💬 ${full.example_en}` });
      if (!kids.length) kids.push({ id: `P:${node.id}:none`, level: 4, label: Lx('v6.mindmap.mo_chi_tiet_de_xem_tao') });
      return kids;
    }
    return [];
  }

  function pathTo(id) {
    if (id === 'root') return ['root'];
    if (/^T\d\d$/.test(id)) return ['root', id];
    if (/^T\d\d-[A-Z]$/.test(id)) return ['root', id.split('-')[0], id];
    const w = Vocab.byId.get(id);
    return w ? ['root', w.topic_id, w.branch_id, id] : ['root'];
  }

  function build() {
    const root = { id: 'root', level: 0, label: '6,000 ENGLISH VOCABULARY', sub: Lx('v6.mindmap.30_chu_de_5_cap_do') };
    let focusPath = null;
    if (st.focusMode && st.selected) focusPath = new Set(pathTo(st.selected));
    const rec = (node) => {
      node.children = [];
      if (st.expanded.has(node.id)) {
        let kids = children(node);
        if (focusPath && node.level < 3 && kids.some((k) => focusPath.has(k.id))) kids = kids.filter((k) => focusPath.has(k.id));
        node.children = kids;
        kids.forEach(rec);
      }
      return node;
    };
    return rec(root);
  }

  function layout(root) {
    let y = 0;
    const place = (n) => {
      if (!n.children.length) { n.y = y + HGT[n.level] / 2; y += HGT[n.level] + GAP; }
      else { n.children.forEach(place); n.y = (n.children[0].y + n.children[n.children.length - 1].y) / 2; }
      n.x = COL[n.level];
    };
    place(root);
    return y;
  }

  function nodeColors(n) {
    if (n.level === 0) return { fill: 'var(--brand)', text: '#fff', stroke: 'var(--brand)' };
    if (n.level === 1) return { fill: GROUP_COLOR[n.t.group], text: '#fff', stroke: GROUP_COLOR[n.t.group] };
    if (n.level === 2) return { fill: 'var(--panel2)', text: 'var(--text)', stroke: 'var(--line)' };
    if (n.level === 3) {
      const r = Store.rec(n.id);
      const learned = r && r.reviews;
      return { fill: learned ? CEFR_COLOR[n.w.cefr] : 'var(--panel)', text: learned ? (n.w.cefr === 'B1' ? '#2a2100' : '#fff') : 'var(--text)', stroke: CEFR_COLOR[n.w.cefr] };
    }
    return { fill: 'var(--panel)', text: 'var(--muted)', stroke: 'var(--line)' };
  }

  function translate(root) {
    const need = { words: [], names: [] };
    const walk = (n) => {
      if (!st.asked.has(n.id)) {
        st.asked.add(n.id);
        if (n.level === 3) need.words.push(n.id);
        const item = n.t || n.b;
        if (item) need.names.push([item.name_vi, item.name_en]);
      }
      n.children.forEach(walk);
    };
    walk(root);
    if (L10n.missing(need).length) L10n.ensure(need).then((ok) => { if (ok && svg.isConnected) render(); });
  }

  function render() {
    const root = build();
    translate(root);
    layout(root);
    while (vp.firstChild) vp.removeChild(vp.firstChild);
    st.nodes.clear();
    const links = s('g'), nodes = s('g');
    vp.append(links, nodes);
    const walk = (n) => {
      st.nodes.set(n.id, n);
      for (const c of n.children) {
        const x1 = n.x + W[n.level], y1 = n.y, x2 = c.x, y2 = c.y, mx = (x1 + x2) / 2;
        links.append(s('path', { class: 'mm-link', d: `M${x1},${y1} C${mx},${y1} ${mx},${y2} ${x2},${y2}` }));
        walk(c);
      }
      const col = nodeColors(n);
      const hl = st.highlight.size && st.highlight.has(n.id);
      const dim = st.highlight.size && n.level === 3 && !st.highlight.has(n.id);
      const g = s('g', { class: `mm-node${hl || st.selected === n.id ? ' hl' : ''}${dim ? ' dim' : ''}`, transform: `translate(${n.x},${n.y - HGT[n.level] / 2})`, tabindex: '0', 'data-id': n.id, role: 'button' });
      g.append(s('rect', { width: W[n.level], height: HGT[n.level], rx: 9, fill: col.fill, stroke: col.stroke, 'stroke-width': n.level === 3 ? 2 : 1 }));
      const label = n.level === 4 ? trunc(n.label, 42) : trunc(n.label, n.level === 3 ? 20 : 28);
      g.append(s('text', { x: 10, y: n.level >= 3 ? HGT[n.level] / 2 + 4 : 15, fill: col.text, 'font-weight': n.level <= 1 ? 700 : 500 }, label));
      if (n.sub && n.level <= 2) g.append(s('text', { x: 10, y: 28, fill: col.text, 'font-size': 10, opacity: 0.85 }, trunc(n.sub, 38)));
      if (n.level <= 2 || (n.level === 3)) {
        const open = st.expanded.has(n.id);
        g.append(s('text', { x: W[n.level] - 16, y: HGT[n.level] / 2 + 4, fill: col.text }, open ? '−' : '+'));
      }
      if (n.level === 3 && Store.rec(n.id)?.favorite) g.append(s('text', { x: W[3] - 30, y: HGT[3] / 2 + 4, fill: col.text }, '★'));
      g.addEventListener('click', (e) => { e.stopPropagation(); onNode(n); });
      g.addEventListener('keydown', (e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onNode(n); } });
      nodes.append(g);
    };
    walk(root);
    apply();
  }

  async function onNode(n) {
    st.selected = n.id;
    if (n.level === 0) { st.expanded.add('root'); render(); return; }
    if (n.level === 1 || n.level === 2) {
      if (st.expanded.has(n.id)) st.expanded.delete(n.id);
      else {
        if (st.focusMode) for (const id of [...st.expanded]) if (id !== 'root' && id.length === n.id.length && id !== n.id) st.expanded.delete(id);
        st.expanded.add(n.id);
      }
      st.highlight.clear();
      render();
      focusSubtree(n.id);
      showInfo(n);
      return;
    }
    if (n.level === 3) {
      if (!st.wordCache.has(n.id)) st.wordCache.set(n.id, await Vocab.word(n.id));
      st.expanded.has(n.id) ? st.expanded.delete(n.id) : st.expanded.add(n.id);
      const full = st.wordCache.get(n.id);
      st.highlight = new Set([n.id]);
      const fam = new Set([...(full.word_family || []), ...(full.synonyms || []), ...(full.antonyms || [])].map((x) => x.toLowerCase()));
      for (const w of Vocab.index) if (w.branch_id === n.w.branch_id || fam.has(w.word.toLowerCase())) st.highlight.add(w.id);
      for (const w of Vocab.index) if (fam.has(w.word.toLowerCase())) { st.expanded.add(w.topic_id); st.expanded.add(w.branch_id); }
      render();
      centerOn(n.id, 0.3, 0.3);
      showInfo(n, full);
    }
  }

  function showInfo(n, full) {
    clear(info).hidden = false;
    const close = h('button', { class: 'btn sm', style: { float: 'right' }, onclick: () => { info.hidden = true; st.highlight.clear(); render(); } }, '✕');
    if (n.level === 1) {
      const p = tProg[n.id];
      info.append(close, h('h3', {}, `${n.t.icon} ${L10n.name(n.t.name_vi, n.t.name_en)}`), h('div', { class: 'muted small' }, n.t.name_en),
        h('p', {}, Lx('v6.mindmap.tu_nhanh_da_hoc_nho_tot', { count_v: n.t.count, branches: n.t.branches.length, learned: p.learned, learned2: pct(p.learned, n.t.count), mastered: p.mastered })), bar(p.learned, n.t.count),
        h('div', { class: 'row', style: { marginTop: '8px' } }, ...Object.entries(n.t.cefr_counts).sort().map(([k, v]) => h('span', { class: 'row' }, cefrChip(k), v))),
        h('div', { class: 'row', style: { marginTop: '10px' } },
          h('a', { class: 'btn sm pri', href: `#/topic/${n.id}` }, Lx('v6.mindmap.kham_pha_chu_de')), h('a', { class: 'btn sm', href: `#/flashcards?topic=${n.id}` }, Lx('v6.mindmap.flashcard')),
          h('a', { class: 'btn sm', href: `#/communication?topic=${n.id}` }, Lx('v6.mindmap.luyen_giao_tiep'))));
    } else if (n.level === 2) {
      const bs = byBranch(n.id);
      info.append(close, h('h3', {}, `🌿 ${L10n.name(n.b.name_vi, n.b.name_en)}`), h('div', { class: 'muted small' }, n.b.name_en),
        h('p', {}, Lx('v6.mindmap.tu_da_hoc', { total: bs.total, learned: bs.learned, learned2: pct(bs.learned, bs.total) })), bar(bs.learned, bs.total),
        h('div', { class: 'row', style: { margin: '8px 0' } }, ...Object.entries(bs.cefr).sort().map(([k, v]) => h('span', { class: 'row' }, cefrChip(k), v))),
        h('div', { class: 'small muted' }, Lx('v6.mindmap.chua_hoc', { unlearned: bs.unlearned.length })),
        h('div', { class: 'small' }, bs.unlearned.slice(0, 40).map((w) => w.word).join(', ') || '—'),
        h('div', { class: 'row', style: { marginTop: '10px' } }, h('a', { class: 'btn sm pri', href: `#/flashcards?branch=${n.id}` }, Lx('v6.mindmap.hoc_nhanh_nay'))));
    } else if (n.level === 3 && full) {
      const r = Store.rec(n.id);
      const accent = Store.state.settings.accent || 'us';
      info.append(close, h('h3', {}, full.word, ' ', cefrChip(full.cefr)),
        h('div', { class: 'muted' }, `${accent === 'uk' ? 'UK' : 'US'} ${(accent === 'uk' ? full.ipa_uk : full.ipa_us) || full.ipa_us || full.ipa_uk || '—'}`),
        h('p', {}, h('b', {}, L10n.gloss(full)), L10n.others(full).length ? ` · ${L10n.others(full).join('; ')}` : ''),
        full.example_en ? h('p', { class: 'small' }, `💬 ${full.example_en}`, h('br'), h('span', { class: 'muted' }, L10n.exampleTr(full))) : null,
        h('div', { class: 'small muted' }, Lx('v6.mindmap.trang_thai', { status: STATUS_LABEL[statusOf(r)] })),
        h('div', { class: 'small muted' }, Lx('v6.mindmap.danh_dau_xanh_vien_tu_cung')),
        h('div', { class: 'row', style: { marginTop: '10px' } },
          h('button', { class: 'btn sm', onclick: () => Pron.speak(full.word) }, Lx('v6.listening.nghe')),
          h('a', { class: 'btn sm pri', href: `#/word/${n.id}` }, Lx('v6.mindmap.chi_tiet')),
          h('button', { class: 'btn sm', onclick: async () => { await Store.toggleFavorite(n.id); render(); showInfo(n, full); } }, r && r.favorite ? Lx('v6.mindmap.bo_thich') : Lx('v6.app.yeu_thich'))));
    }
  }

  function apply() { vp.setAttribute('transform', `translate(${st.tx},${st.ty}) scale(${st.k})`); }
  function zoom(f, cx, cy) {
    const rect = svg.getBoundingClientRect();
    cx = cx ?? rect.width / 2; cy = cy ?? rect.height / 2;
    const k2 = Math.min(3, Math.max(0.15, st.k * f));
    st.tx = cx - ((cx - st.tx) * k2) / st.k; st.ty = cy - ((cy - st.ty) * k2) / st.k; st.k = k2;
    apply();
  }
  function fit() {
    const rect = svg.getBoundingClientRect();
    let bb;
    try { bb = vp.getBBox(); } catch { return; }
    if (!bb.width || !rect.width) return;
    const k = Math.min(1.1, Math.max(0.15, Math.min((rect.width - 40) / bb.width, (rect.height - 40) / bb.height)));
    st.k = k; st.tx = 20 - bb.x * k; st.ty = (rect.height - bb.height * k) / 2 - bb.y * k; apply();
  }
  function focusSubtree(id) {
    const n = st.nodes.get(id); if (!n) return;
    const rect = svg.getBoundingClientRect();
    const ys = (n.children && n.children.length ? n.children : [n]).map((c) => c.y);
    const lo = Math.min(n.y, ...ys) - 30, hi = Math.max(n.y, ...ys) + 30;
    const maxX = n.children && n.children.length ? n.children[0].x + W[n.children[0].level] : n.x + W[n.level];
    const k = Math.max(0.25, Math.min(1, (rect.height * 0.55) / (hi - lo), (rect.width * 0.92) / (maxX - n.x + 40)));
    st.k = k; st.tx = 16 - n.x * k + (n.level === 0 ? 0 : 0); st.ty = rect.height * 0.32 - ((lo + hi) / 2) * k; apply();
  }
  function centerOn(id, fx = 0.5, fy = 0.4) {
    const n = st.nodes.get(id); if (!n) return;
    const rect = svg.getBoundingClientRect();
    st.k = Math.max(st.k, 0.9);
    st.tx = rect.width * fx - (n.x + W[n.level] / 2) * st.k; st.ty = rect.height * fy - n.y * st.k; apply();
  }
  async function reveal(id) {
    const path = pathTo(id);
    path.slice(0, -1).forEach((p) => st.expanded.add(p));
    if (/^T\d\d-[A-Z]$/.test(id)) st.expanded.add(id);
    st.selected = id;
    if (/^V\d+$/.test(id)) { const w = Vocab.byId.get(id); st.cefr.add(w.cefr); st.status = 'all'; statusSel.value = 'all'; cefrBoxes.forEach((b) => { b.querySelector('input').checked = true; }); st.cefr = new Set(['A1', 'A2', 'B1', 'B2', 'C1']); }
    st.highlight = new Set([id]);
    render();
    centerOn(id, 0.4, 0.3);
    const n = st.nodes.get(id);
    if (n && n.level === 3) { st.wordCache.set(id, st.wordCache.get(id) || await Vocab.word(id)); showInfo(n, st.wordCache.get(id)); }
    else if (n) showInfo(n);
  }
  function findNode(q) {
    const n = norm(q); if (!n) return;
    const named = (x) => norm(L10n.name(x.name_vi, x.name_en)).includes(n) || norm(x.name_en).includes(n);
    const w = Vocab.index.find((x) => norm(x.word) === n) || Vocab.index.find((x) => norm(x.word).startsWith(n)) || Vocab.index.find((x) => norm(L10n.meaning(x)).includes(n));
    const b = Vocab.topics.topics.flatMap((t) => t.branches).find(named);
    const t = Vocab.topics.topics.find(named);
    const target = (w && w.id) || (t && t.id) || (b && b.id);
    if (target) reveal(target); else findInput.setCustomValidity(Lx('v6.mindmap.khong_tim_thay')), findInput.reportValidity(), setTimeout(() => findInput.setCustomValidity(''), 1500);
  }

  const pointers = new Map();
  let last = null, pinch = null;
  svg.addEventListener('pointerdown', (e) => {
    if (e.target.closest && e.target.closest('.mm-node')) return;
    svg.setPointerCapture(e.pointerId); pointers.set(e.pointerId, { x: e.clientX, y: e.clientY }); svg.classList.add('drag');
    if (pointers.size === 1) last = { x: e.clientX, y: e.clientY };
    if (pointers.size === 2) { const [a, b] = [...pointers.values()]; pinch = Math.hypot(a.x - b.x, a.y - b.y); }
  });
  svg.addEventListener('pointermove', (e) => {
    if (!pointers.has(e.pointerId)) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2 && pinch) {
      const [a, b] = [...pointers.values()]; const d = Math.hypot(a.x - b.x, a.y - b.y); const rect = svg.getBoundingClientRect();
      zoom(d / pinch, (a.x + b.x) / 2 - rect.left, (a.y + b.y) / 2 - rect.top); pinch = d; return;
    }
    if (last) { st.tx += e.clientX - last.x; st.ty += e.clientY - last.y; last = { x: e.clientX, y: e.clientY }; apply(); }
  });
  const up = (e) => { pointers.delete(e.pointerId); if (pointers.size < 2) pinch = null; if (!pointers.size) { last = null; svg.classList.remove('drag'); } };
  svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up);
  svg.addEventListener('wheel', (e) => { e.preventDefault(); const rect = svg.getBoundingClientRect(); zoom(e.deltaY < 0 ? 1.12 : 1 / 1.12, e.clientX - rect.left, e.clientY - rect.top); }, { passive: false });

  render();
  setTimeout(() => { if (focus) reveal(focus); else fit(); }, 30);
  return { render, reveal, fit, state: st };
}
