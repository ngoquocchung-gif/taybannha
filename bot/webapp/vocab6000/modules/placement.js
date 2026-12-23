import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { placementScore, LEVELS, PLACEMENT } from './engine.js';
import { h, clear, shuffle, sample, norm, cefrChip, Lx } from './util.js';
import { checkSentence } from './examples.js';

function buildTest() {
  const order = Vocab.index;
  const items = [];
  for (const lv of LEVELS) {
    const pool = order.filter((w) => w.cefr === lv && !w.word.includes(' '));
    for (const w of sample(pool, PLACEMENT.perLevel)) {
      const opts = shuffle([w, ...sample(pool.filter((x) => x.id !== w.id && x.meaning_vi !== w.meaning_vi), 3)]);
      items.push({ word_id: w.id, level: lv, word: w.word, options: opts.map((o) => ({ word_id: o.id })) });
    }
  }
  return items;
}

export async function renderPlacement(view, params = {}, go) {
  const prev = Store.state.smart.placement;
  const intro = h('div', { class: 'card' }, h('h2', {}, Lx('v6.placement.kiem_tra_dau_vao')),
    h('p', {}, Lx('v6.placement.bai_kiem_tra_giup_he_thong')),
    h('ol', { class: 'small' }, h('li', {}, Lx('v6.placement.nhan_biet_tu_vung_cau_chon', { num: LEVELS.length * PLACEMENT.perLevel })), h('li', {}, Lx('v6.placement.tu_nho_lai_5_cau_go')),
      h('li', {}, Lx('v6.placement.nghe_5_cau_nghe_va_chon')), h('li', {}, Lx('v6.placement.dat_cau_1_cau_tu_viet')), h('li', {}, Lx('v6.placement.hoi_thoai_tuy_chon_mo_ai'))),
    h('p', { class: 'small muted' }, Lx('v6.placement.neu_ban_dung_cau_cua_mot', { skip: PLACEMENT.skip, perLevel: PLACEMENT.perLevel })),
    prev ? h('div', { class: 'card', style: { background: 'var(--panel2)' } }, h('b', {}, Lx('v6.placement.ket_qua_lan_truoc')), Lx('v6.placement.bo_qua_uoc_luong_biet_tu', { x: prev.skip_levels.length ? prev.skip_levels.join(', ') : Lx('v6.placement.khong_cap_nao'), estimated_known: prev.estimated_known }),
      h('button', { class: 'btn sm', style: { marginLeft: '8px' }, onclick: async () => { await Store.setSmart({ placement: null }); go('#/placement'); } }, Lx('v6.placement.dung_lo_trinh_mac_dinh'))) : null,
    h('button', { class: 'btn pri', onclick: () => part1(view, go) }, Lx('v6.placement.bat_dau')));
  clear(view).append(intro);
}

function part1(view, go) {
  const items = buildTest();
  const answers = [];
  let i = 0;
  const box = h('div', { class: 'card' });
  clear(view).append(box);
  const show = async () => {
    if (i >= items.length) return finish1();
    const it = items[i];
    const options = it.options.map((o) => Vocab.byId.get(o.word_id));
    if (!L10n.isSource) await L10n.ensure({ words: items.slice(i, i + 5).flatMap((x) => x.options.map((o) => o.word_id)) });
    const known = options.every((o) => L10n.meaning(o));
    clear(box).append(h('div', { class: 'row between' }, h('span', { class: 'tiny muted' }, Lx('v6.placement.phan_1', { i: i + 1, items: items.length })), cefrChip(it.level)), h('div', { class: 'bar' }, h('i', { style: { width: `${(100 * i) / items.length}%` } })),
      h('div', { class: 'fc', style: { minHeight: '120px' } }, h('div', { class: 'big' }, it.word)),
      ...(known ? options.map((o) => h('button', { class: 'opt', onclick: () => { answers.push({ word_id: it.word_id, chosen: o.id }); i++; show(); } }, L10n.meaning(o))) : [h('p', { class: 'small muted' }, Lx('v6.l10n.no_meaning'))]),
      h('button', { class: 'opt', onclick: () => { answers.push({ word_id: it.word_id, chosen: null }); i++; show(); } }, Lx('v6.placement.toi_khong_biet_tu_nay')));
  };
  const finish1 = async () => {
    const scored = placementScore(answers, Object.fromEntries(Vocab.index.map((w) => [w.id, w])));
    const res = await Store.submitPlacement(answers, scored);
    part2(view, go, res);
  };
  show();
}

function part2(view, go, res) {
  const startLv = LEVELS[Math.min(LEVELS.length - 1, res.skip_levels.length)];
  const pool = sample(Vocab.index.filter((w) => w.cefr === startLv && !w.word.includes(' ')), 10);
  const recall = pool.slice(0, 5), listen = pool.slice(5, 10);
  const stats = { recall: 0, listen: 0, sentence: null };
  const box = h('div', { class: 'card' });
  clear(view).append(box);
  let i = 0;
  const showRecall = async () => {
    await L10n.ensure({ words: recall });
    if (i >= recall.length || !L10n.meaning(recall[i])) { i = 0; return showListen(); }
    const w = recall[i];
    const inp = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', style: { width: '100%', fontSize: '18px' } });
    const t0 = performance.now();
    const go2 = async () => { const ok = norm(inp.value) === norm(w.word); if (ok) stats.recall++; await Store.attempt([{ word_id: w.id, activity: 'type_word', correct: ok, rt_ms: performance.now() - t0, answer: inp.value, expected: w.word, schedule: false }]); i++; showRecall(); };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') go2(); });
    clear(box).append(h('div', { class: 'tiny muted' }, Lx('v6.placement.phan_2_tu_nho_lai_5', { i: i + 1, startLv })), h('p', { style: { fontSize: '22px' } }, L10n.meaning(w)), inp, h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: go2 }, Lx('v6.placement.tiep')), h('button', { class: 'btn', onclick: () => { inp.value = ''; go2(); } }, Lx('v6.placement.khong_nho'))));
    inp.focus();
  };
  const showListen = () => {
    if (i >= listen.length) return showSentence();
    const w = listen[i];
    const opts = shuffle([w, ...sample(Vocab.index.filter((x) => x.cefr === startLv && x.id !== w.id), 3)]);
    const t0 = performance.now();
    clear(box).append(h('div', { class: 'tiny muted' }, Lx('v6.placement.phan_3_nghe_5', { i: i + 1 })), h('button', { class: 'btn pri', onclick: () => Pron.speak(w.word) }, Lx('v6.listening.nghe')),
      ...opts.map((o) => h('button', { class: 'opt', onclick: async () => { const ok = o.id === w.id; if (ok) stats.listen++; await Store.attempt([{ word_id: w.id, activity: 'listen_pick', correct: ok, rt_ms: performance.now() - t0, answer: o.word, expected: w.word, schedule: false }]); i++; showListen(); } }, o.word)));
    setTimeout(() => Pron.speak(w.word), 200);
  };
  const showSentence = async () => {
    const w = await Vocab.word(recall[0].id);
    const ta = h('textarea', { rows: 3, style: { width: '100%' }, placeholder: Lx('v6.placement.viet_mot_cau_tieng_anh_co', { word: w.word }) });
    const out = h('div');
    clear(box).append(h('div', { class: 'tiny muted' }, Lx('v6.placement.phan_4_dat_cau')), h('p', {}, Lx('v6.placement.tu'), h('b', {}, w.word), ` (${L10n.label(w)})`), ta, out,
      h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: async () => { if (!ta.value.trim()) return; const r = await checkSentence(w, ta.value.trim()); clear(out).append(r.node); stats.sentence = r.verified ? (r.good ? Lx('v6.placement.dat') : Lx('v6.placement.can_cai_thien')) : Lx('v6.placement.chua_kiem_chung_khong_co_ai'); summaryBtn.hidden = false; } }, Lx('v6.examples.cham_cau')),
        h('button', { class: 'btn', onclick: () => { stats.sentence = Lx('v6.errors.bo_qua'); summary(); } }, Lx('v6.errors.bo_qua'))), summaryBtn);
  };
  const summaryBtn = h('button', { class: 'btn pri', hidden: true, onclick: () => summary() }, Lx('v6.placement.xem_ket_qua'));
  const summary = () => {
    clear(box).append(h('h2', {}, Lx('v6.placement.ket_qua_kiem_tra_dau_vao')),
      h('div', { class: 'list' }, ...LEVELS.map((lv) => { const b = res.levels[lv]; return h('div', { class: 'item' }, cefrChip(lv), h('span', { class: 'grow' }, Lx('v6.placement.dung_uoc_luong_biet', { ok: b.ok, num: b.n, num2: Math.round((b.known_estimate || 0) * 100) })), res.skip_levels.includes(lv) ? h('span', { class: 'chip', style: { background: 'var(--ok)', color: '#fff' } }, Lx('v6.placement.bo_qua_hoc_lai')) : null); })),
      h('p', {}, Lx('v6.placement.uoc_luong_von_tu_trong_bo', { estimated_known: res.estimated_known })),
      h('p', {}, Lx('v6.placement.tu_nho_lai_cap_5_nghe', { startLv, recall: stats.recall, listen: stats.listen, sentence: stats.sentence || '—' })),
      h('p', { class: 'small muted' }, res.skip_levels.length ? Lx('v6.placement.tu_moi_cua_cap_se_duoc', { skip_levels: res.skip_levels.join(', ') }) : Lx('v6.placement.lo_trinh_bat_dau_tu_a1')),
      h('div', { class: 'row' }, h('a', { class: 'btn pri', href: '#/session' }, Lx('v6.placement.bat_dau_buoi_hoc')), h('a', { class: 'btn', href: '#/chat?mode=beginner' }, Lx('v6.placement.phan_5_thu_hoi_thoai_ai'))));
  };
  showRecall();
}
