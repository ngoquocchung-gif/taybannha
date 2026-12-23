import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, shuffle, norm, Lx } from './util.js';

export function modeTabs(active) {
  const modes = [['mindmap', Lx('v6.reverse.kham_pha')], ['reverse', Lx('v6.knowledge.tai_tao')], ['semantic', Lx('v6.knowledge.mang_ngu_nghia')], ['palace', Lx('v6.reverse.memory_palace')], ['mymap', Lx('v6.reverse.ban_do_cua_toi')]];
  return h('div', { class: 'tabs mode-tabs' }, ...modes.map(([k, l]) => h('button', { class: active === k ? 'on' : '', onclick: () => { location.hash = `#/${k}`; } }, l)));
}

const clean = (s) => norm(s).replace(/[^a-z0-9' -]/g, '').trim();
const MAX_SLOTS = 6;

function weakBranches() { try { return JSON.parse(localStorage.getItem('vz_v6_weak_branches') || '{}'); } catch { return {}; } }
function saveWeak(map) { try { localStorage.setItem('vz_v6_weak_branches', JSON.stringify(map)); } catch {} }

export async function renderReverse(view, params = {}, go) {
  const learnedIds = new Set(Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => r.word_id));
  const topicScores = Vocab.topics.topics.map((t) => [t.id, Vocab.index.filter((w) => w.topic_id === t.id && learnedIds.has(w.id)).length]);
  const best = topicScores.sort((a, b) => b[1] - a[1])[0];
  const tid = params.t && Vocab.topic(params.t) ? params.t : best[0];
  const topic = Vocab.topic(tid);
  const scope = params.scope || (Vocab.index.some((w) => w.topic_id === tid && learnedIds.has(w.id)) ? 'learned' : 'all');
  const hide = params.hide || 'all';
  const hint = params.hint || 'letter';
  const input = params.input || 'drag';
  const nav = (p) => go(`#/reverse?${new URLSearchParams({ t: tid, scope, hide, hint, input, ...p })}`);
  const sel = (label, key, cur, opts) => h('label', { class: 'small row' }, label, h('select', { onchange: (e) => nav({ [key]: e.target.value }) }, ...opts.map(([v, l]) => h('option', { value: v, selected: v === cur }, l))));
  const branches = topic.branches.map((b) => {
    let ws = Vocab.index.filter((w) => w.branch_id === b.id && (scope === 'all' || learnedIds.has(w.id)));
    ws = ws.slice(0, MAX_SLOTS);
    const hidden = hide === 'all' ? ws : ws.filter((_, i) => i % 2 === 0);
    return { b, ws, hidden: new Set(hidden.map((w) => w.id)) };
  }).filter((x) => x.ws.length || input === 'drag');
  const weak = weakBranches();
  clear(view).append(modeTabs('reverse'),
    h('div', { class: 'card' }, h('h2', {}, Lx('v6.reverse.reverse_mindmap_tu_tai_tao_so')),
      h('p', { class: 'small muted' }, Lx('v6.reverse.cac_tu_trong_nhanh_bi_an')),
      h('div', { class: 'row' }, sel(Lx('v6.app.chu_de'), 't', tid, Vocab.topics.topics.map((t) => [t.id, `${t.icon} ${L10n.name(t.name_vi, t.name_en)}`])), sel(Lx('v6.reverse.pham_vi'), 'scope', scope, [['learned', Lx('v6.quiz.tu_da_hoc')], ['all', Lx('v6.reverse.tat_ca_6_tu_nhanh')]]),
        sel(Lx('v6.reverse.an'), 'hide', hide, [['all', Lx('v6.reverse.toan_bo_tu')], ['half', Lx('v6.reverse.mot_phan')]]), sel(Lx('v6.reverse.goi_y'), 'hint', hint, [['letter', Lx('v6.reverse.chu_cai_dau')], ['vi', Lx('v6.reverse.nghia')], ['image', Lx('v6.reverse.hinh_anh')], ['audio', Lx('v6.reverse.am_thanh')], ['none', Lx('v6.reverse.khong_goi_y')]]),
        sel(Lx('v6.reverse.cach_lam'), 'input', input, [['drag', Lx('v6.reverse.keo_tha')], ['type', Lx('v6.reverse.tu_go')]]))));
  if (!branches.some((x) => x.ws.length)) { view.append(h('div', { class: 'card' }, h('p', {}, Lx('v6.reverse.ban_chua_hoc_tu_nao_cua')), h('button', { class: 'btn', onclick: () => nav({ scope: 'all' }) }, Lx('v6.reverse.dung_tat_ca_tu_cua_chu')))); return; }
  const visuals = (await Vocab.smart('visuals')).items;
  await L10n.ensure({ words: branches.flatMap((x) => x.ws), names: [topic, ...topic.branches].map((x) => [x.name_vi, x.name_en]) });
  const placed = new Map();
  let selected = null;
  const root = h('div', { class: 'rev-root card' }, `${topic.icon} ${topic.name_en}`, h('div', { class: 'small muted' }, L10n.line(topic.name_vi, topic.name_en)));
  const grid = h('div', { class: 'rev-grid' });
  const hintFor = (w) => hint === 'letter' ? `${w.word[0]}${'·'.repeat(Math.max(0, w.word.length - 1))}` : hint === 'vi' ? L10n.meaning(w) || '?' : hint === 'image' ? (visuals[w.id]?.emoji || L10n.meaning(w) || '?') : hint === 'audio' ? '🔊' : '?';
  const slotEls = new Map();
  for (const x of branches) {
    const box = h('div', { class: `rev-branch card ${weak[x.b.id] ? 'weakb' : ''}`, 'data-b': x.b.id });
    box.append(h('div', { class: 'row between' }, h('b', {}, x.b.name_en), weak[x.b.id] ? h('span', { class: 'chip warn' }, Lx('v6.reverse.nhanh_hay_quen')) : null), h('div', { class: 'tiny muted' }, L10n.name(x.b.name_vi, x.b.name_en)));
    const slots = h('div', { class: 'rev-slots' });
    if (!x.ws.length) slots.append(h('span', { class: 'tiny muted' }, Lx('v6.reverse.tha_tu_vao_day_neu_thuoc')));
    for (const w of x.ws) {
      if (!x.hidden.has(w.id)) { slots.append(h('span', { class: 'chip', style: { opacity: 0.8 } }, w.word)); continue; }
      if (input === 'type') {
        const inp = h('input', { type: 'text', placeholder: hintFor(w), 'data-w': w.id, style: { width: '130px' }, autocomplete: 'off', autocapitalize: 'off' });
        const btn = hint === 'audio' ? h('button', { class: 'btn sm', onclick: () => Pron.speak(w.word) }, '🔊') : null;
        slots.append(h('span', { class: 'row', style: { gap: '4px' } }, inp, btn));
        slotEls.set(w.id, inp);
      } else {
        const slot = h('span', { class: 'rev-slot', title: hint === 'audio' ? Lx('v6.reverse.nhan_de_nghe') : '', onclick: () => { if (hint === 'audio') Pron.speak(w.word); } }, hintFor(w));
        slots.append(slot); slotEls.set(w.id, slot);
      }
    }
    box.append(slots);
    if (input === 'drag') {
      box.addEventListener('dragover', (e) => { e.preventDefault(); box.classList.add('over'); });
      box.addEventListener('dragleave', () => box.classList.remove('over'));
      box.addEventListener('drop', (e) => { e.preventDefault(); box.classList.remove('over'); drop(e.dataTransfer.getData('text/plain'), x.b.id); });
      box.addEventListener('click', () => { if (selected) { drop(selected, x.b.id); selected = null; } });
    }
    grid.append(box);
  }
  const bank = h('div', { class: 'rev-bank row' });
  const allHidden = branches.flatMap((x) => x.ws.filter((w) => x.hidden.has(w.id)));
  const chipFor = new Map();
  if (input === 'drag') for (const w of shuffle(allHidden)) {
    const c = h('span', { class: 'chip rev-chip', draggable: 'true', onclick: (e) => { e.stopPropagation(); selected = w.id; bank.querySelectorAll('.rev-chip').forEach((el) => el.classList.toggle('sel', el === c)); } }, w.word);
    c.addEventListener('dragstart', (e) => e.dataTransfer.setData('text/plain', w.id));
    chipFor.set(w.id, c); bank.append(c);
  }
  function drop(wid, bid) {
    if (!wid) return;
    placed.set(wid, bid);
    const c = chipFor.get(wid);
    const target = grid.querySelector(`[data-b="${bid}"] .rev-slots`);
    if (c && target) { c.classList.remove('sel'); target.append(c); }
  }
  const t0 = performance.now();
  const result = h('div');
  const check = async () => {
    const items = [];
    const perBranch = new Map();
    if (input === 'drag') {
      for (const x of branches) for (const w of x.ws) if (x.hidden.has(w.id)) {
        const ok = placed.get(w.id) === x.b.id;
        items.push({ word_id: w.id, activity: 'reverse_map', correct: ok, answer: placed.has(w.id) ? L10n.name(Vocab.branch(placed.get(w.id))?.name_vi, Vocab.branch(placed.get(w.id))?.name_en) : '', expected: L10n.name(x.b.name_vi, x.b.name_en) });
        const pb = perBranch.get(x.b.id) || { ok: 0, n: 0 }; pb.n++; if (ok) pb.ok++; perBranch.set(x.b.id, pb);
        const c = chipFor.get(w.id); if (c) c.style.background = ok ? 'var(--ok)' : 'var(--bad)', c.style.color = '#fff';
      }
    } else {
      for (const x of branches) {
        const want = new Map(x.ws.filter((w) => x.hidden.has(w.id)).map((w) => [clean(w.word), w]));
        const used = new Set();
        const pb = { ok: 0, n: want.size };
        for (const w of x.ws) if (x.hidden.has(w.id)) {
          const inp = slotEls.get(w.id); const v = clean(inp.value);
          const hit = want.get(v);
          const ok = !!hit && !used.has(hit.id);
          if (ok) { used.add(hit.id); pb.ok++; }
          inp.style.borderColor = ok ? 'var(--ok)' : 'var(--bad)';
          if (!ok) inp.title = Lx('v6.reverse.dung', { word: w.word });
        }
        for (const w of want.values()) items.push({ word_id: w.id, activity: 'reverse_map', correct: used.has(w.id), answer: '', expected: w.word });
        perBranch.set(x.b.id, pb);
      }
    }
    const rt = performance.now() - t0;
    items.forEach((it) => { it.rt_ms = Math.round(rt / Math.max(1, items.length)); });
    await Store.attempt(items);
    const ok = items.filter((x) => x.correct).length;
    const wk = weakBranches();
    for (const [bid, pb] of perBranch) { if (pb.n && pb.ok / pb.n < 0.6) wk[bid] = { at: Date.now(), ok: pb.ok, n: pb.n }; else delete wk[bid]; }
    saveWeak(wk);
    clear(result).append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.reverse.ket_qua_tu_dung_nhanh', { ok, items: items.length })),
      ...branches.filter((x) => x.ws.length).map((x) => { const pb = perBranch.get(x.b.id) || { ok: 0, n: 0 }; return h('div', { class: 'small', style: { margin: '6px 0' } }, h('b', {}, `${L10n.name(x.b.name_vi, x.b.name_en)} (${pb.ok}/${pb.n}): `), x.ws.filter((w) => x.hidden.has(w.id)).map((w) => `${w.word} – ${L10n.label(w)}`).join(' · ')); }),
      h('p', { class: 'small muted' }, Lx('v6.reverse.nhanh_dat_duoi_60_duoc_danh')),
      h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => nav({ r: Date.now() }) }, Lx('v6.app.lam_lai')), h('a', { class: 'btn', href: `#/mindmap?focus=${tid}` }, Lx('v6.reverse.xem_lai_mindmap')))));
  };
  view.append(h('div', { class: 'rev-wrap' }, root, grid), input === 'drag' ? h('div', { class: 'card', style: { marginTop: '10px' } }, h('div', { class: 'small muted' }, Lx('v6.reverse.ngan_hang_tu')), bank) : null,
    h('div', { class: 'row', style: { marginTop: '10px' } }, h('button', { class: 'btn pri', onclick: check }, Lx('v6.reverse.cham_diem'))), result);
  if (!Object.keys(weak).length) return;
  const wl = Object.keys(weak).map((b) => Vocab.branch(b)).filter(Boolean);
  if (wl.length) view.append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.reverse.nhanh_chua_nho_da_luu')), h('div', { class: 'row' }, ...wl.map((b) => h('a', { class: 'chip', href: `#/reverse?t=${b.id.split('-')[0]}` }, L10n.nameNode(b.name_vi, b.name_en))))));
}
