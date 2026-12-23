import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { ERROR_CATEGORIES } from './engine.js';
import { h, clear, norm, fmtWhen, toast, Lx } from './util.js';
const STATUS_VI = Lx.map({ new: '@@v6.errors.moi', practicing: '@@v6.errors.dang_luyen', improving: '@@v6.errors.dang_tien_bo', resolved: '@@v6.errors.da_sua' });
const STATUS_COLOR = { new: 'var(--bad)', practicing: 'var(--warn)', improving: 'var(--A2)', resolved: 'var(--ok)' };
const clean = (s) => norm(s).replace(/[^a-z0-9' ]/g, '').trim();

function causeOf(e) {
  if (e.cause_vi) return e.cause_vi;
  if ((e.count || 0) < 3) return null;
  return Lx('v6.errors.lap_lai_lan_voi_cung_mot', { count_v: e.count });
}

function explain(e, w) {
  if (L10n.isSource || !w) return e.explanation_vi;
  if (e.category === 'listening') return Lx('v6.l10n.explain_listen', { answer: e.wrong || '…', word: w.word });
  if (e.category === 'pronunciation') return Lx('v6.l10n.explain_pron', { answer: e.wrong || '…', word: w.word });
  if (e.category !== 'vocabulary' && e.category !== 'confusion') return e.explanation_vi;
  return L10n.meaning(w) ? Lx('v6.l10n.explain_wrong', { word: w.word, meaning: L10n.meaning(w) }) : '';
}

export async function renderErrors(view, params = {}, go) {
  const all = Object.values(Store.state.errors);
  const now = Date.now() / 1000;
  const cat = params.c || '';
  const showResolved = params.r === '1';
  const list = all.filter((e) => (!cat || e.category === cat) && (showResolved || e.status !== 'resolved')).sort((a, b) => (a.next_review || 0) - (b.next_review || 0));
  const due = all.filter((e) => e.status !== 'resolved' && (e.next_review || 0) <= now);
  const counts = {};
  for (const e of all) if (e.status !== 'resolved') counts[e.category] = (counts[e.category] || 0) + 1;
  await L10n.ensure({ words: list.slice(0, 60).map((e) => e.word_id).filter((id) => Vocab.byId.has(id)) });
  const card = (e) => {
    const w = e.word_id ? Vocab.byId.get(e.word_id) : null;
    const cause = causeOf(e);
    return h('div', { class: 'card' }, h('div', { class: 'row between' }, h('span', { class: 'chip' }, ERROR_CATEGORIES[e.category] || e.category), h('span', { class: 'chip', style: { background: STATUS_COLOR[e.status], color: '#fff' } }, STATUS_VI[e.status] || e.status)),
      h('div', { class: 'tiny muted' }, Lx('v6.errors.ma_loi_gap_lan_on_lai', { id: e.id, count_v: e.count, next_review: fmtWhen(e.next_review) })),
      h('div', { style: { margin: '6px 0' } }, e.wrong ? h('s', { style: { color: 'var(--bad)' } }, e.wrong) : h('span', { class: 'muted' }, Lx('v6.errors.khong_tra_loi')), ' → ', h('b', { style: { color: 'var(--ok)' } }, e.correct), w ? h('span', { class: 'muted small' }, ` · ${L10n.label(w)}`) : null),
      explain(e, w) ? h('p', { class: 'small' }, explain(e, w)) : null,
      cause ? h('p', { class: 'small', style: { background: 'var(--panel2)', padding: '6px 8px', borderRadius: '8px' } }, Lx('v6.errors.nguyen_nhan_co_the', { cause })) : h('p', { class: 'tiny muted' }, Lx('v6.errors.nguyen_nhan_chi_duoc_phan_tich')),
      h('div', { class: 'tiny muted' }, Lx('v6.errors.da_sua_dung_3_ngay_khac', { fix_days: (e.fix_days || []).length })),
      e.status !== 'resolved' ? h('button', { class: 'btn sm pri', style: { marginTop: '6px' }, onclick: () => practice(view, [e], go) }, Lx('v6.errors.luyen_sua_loi_nay')) : null);
  };
  clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.errors.error_intelligence_ban_do_loi_ca')),
    h('p', { class: 'small muted' }, Lx('v6.errors.loi_duoc_ghi_lai_tu_bai')),
    h('div', { class: 'row' }, h('button', { class: 'btn pri', disabled: !due.length, onclick: () => practice(view, due.slice(0, 15), go) }, Lx('v6.errors.luyen_loi_den_han', { due: due.length })),
      h('a', { class: 'btn sm', href: showResolved ? `#/errors?c=${cat}` : `#/errors?c=${cat}&r=1` }, showResolved ? Lx('v6.errors.an_loi_da_sua') : Lx('v6.errors.hien_ca_loi_da_sua'))),
    h('div', { class: 'tabs', style: { marginTop: '10px' } }, h('button', { class: cat ? '' : 'on', onclick: () => go('#/errors') }, Lx('v6.errors.tat_ca', { num: Object.values(counts).reduce((a, b) => a + b, 0) })),
      ...Object.entries(ERROR_CATEGORIES).map(([k, l]) => h('button', { class: cat === k ? 'on' : '', onclick: () => go(`#/errors?c=${k}`) }, `${l} (${counts[k] || 0})`)))),
    list.length ? h('div', { class: 'grid g2', style: { marginTop: '12px' } }, ...list.slice(0, 60).map(card)) : h('div', { class: 'card', style: { marginTop: '12px' } }, h('p', { class: 'muted' }, Lx('v6.errors.chua_co_loi_nao_trong_nhom'))));
}

async function practice(view, items, go) {
  const box = h('div', { class: 'card' });
  clear(view).append(h('div', { class: 'row' }, h('a', { class: 'btn sm', href: '#/errors' }, Lx('v6.errors.ban_do_loi'))), box);
  const { lessons } = await Vocab.smart('contrast');
  let i = 0, ok = 0;
  const next = async () => {
    if (i >= items.length) { clear(box).append(h('h3', {}, Lx('v6.errors.hoan_thanh_loi_sua_dung', { ok, items: items.length })), h('a', { class: 'btn pri', href: '#/errors' }, Lx('v6.errors.xem_ban_do_loi'))); return; }
    const e = items[i];
    const w = e.word_id ? await Vocab.word(e.word_id) : null;
    await L10n.ensure({ words: w ? [w] : [] });
    const done = async (good) => { if (good) ok++; await Store.fixError(e.id, good); };
    const out = h('div');
    const nextBtn = () => h('button', { class: 'btn pri', style: { marginTop: '8px' }, onclick: () => { i++; next(); } }, Lx('v6.contrast.tiep'));
    clear(box).append(h('div', { class: 'tiny muted' }, Lx('v6.errors.loi', { i: i + 1, items: items.length, category: ERROR_CATEGORIES[e.category] })), out);
    const ex = (e.exercise && e.exercise.type) || ({ confusion: 'contrast', listening: 'dictation', pronunciation: 'pron_say', vocabulary: 'type_word' }[e.category] || 'rewrite');
    if (ex === 'contrast' && w) {
      const l = lessons.find((x) => x.word_ids.includes(w.id));
      if (l) {
        const its = l.exercises.filter((x) => x.word === w.word).slice(0, 2);
        await L10n.ensure({ notes: its.map((x) => x.explain_vi) });
        const sub = h('div');
        out.append(h('p', {}, Lx('v6.errors.phan_biet', { title: L10n.lessonTitle(l) })), sub);
        let k = 0, good = 0;
        const step = () => {
          if (k >= its.length) { done(good === its.length).then(() => out.append(h('p', {}, good === its.length ? Lx('v6.errors.da_sua_dung') : Lx('v6.errors.chua_dung_het_loi_se_quay')), nextBtn())); return; }
          const x = its[k];
          clear(sub).append(h('p', { style: { fontSize: '18px' } }, x.sentence), h('div', { class: 'row' }, ...x.options.map((o) => h('button', { class: 'btn', onclick: () => { if (o.toLowerCase() === x.word.toLowerCase()) good++; else toast(Lx('v6.errors.dap_an', { answer: x.answer, explain_vi: L10n.note(x.explain_vi) }), 4000); k++; step(); } }, o))));
        };
        step();
        return;
      }
    }
    if (ex === 'pron_say' && w) {
      out.append(h('p', {}, Lx('v6.errors.phat_am_lai'), h('b', {}, w.word), ` ${w.ipa_uk || w.ipa_us || ''} `, h('button', { class: 'btn sm', onclick: () => Pron.speak(w.word) }, '🔊')),
        h('a', { class: 'btn', href: `#/pronlab?tab=say&w=${w.id}` }, Lx('v6.errors.mo_pronunciation_lab')),
        h('div', { class: 'row', style: { marginTop: '8px' } }, h('span', { class: 'small' }, Lx('v6.errors.sau_khi_luyen')), h('button', { class: 'btn sm ok', onclick: async () => { await done(true); i++; next(); } }, Lx('v6.errors.da_phat_am_dung')), h('button', { class: 'btn sm', onclick: () => { i++; next(); } }, Lx('v6.errors.bo_qua'))));
      return;
    }
    const target = w ? w.word : e.correct;
    const inp = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', style: { width: '100%', fontSize: '18px' } });
    const check = async () => {
      if (!inp.value.trim()) return;
      const good = clean(inp.value) === clean(target);
      await done(good);
      out.append(h('div', { class: `card fbk ${good ? 'good' : 'bad'}`, style: { marginTop: '8px' } }, good ? Lx('v6.errors.chinh_xac') : Lx('v6.errors.dung_la', { target }), explain(e, w) ? h('div', { class: 'small' }, explain(e, w)) : null), nextBtn());
      inp.disabled = true;
    };
    inp.addEventListener('keydown', (ev) => { if (ev.key === 'Enter') check(); });
    if (w && (ex === 'dictation' || (ex === 'type_word' && !L10n.meaning(w)))) { out.append(h('p', {}, Lx('v6.errors.nghe_va_viet_lai_tu')), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => Pron.speak(w.word) }, '🔊'), h('button', { class: 'btn', onclick: () => Pron.speak(w.word, { rate: 0.75 }) }, '🐢'))); setTimeout(() => Pron.speak(w.word), 200); }
    else if (ex === 'rewrite') out.append(h('p', {}, Lx('v6.errors.viet_lai_cau_cho_dung')), h('p', { style: { fontSize: '18px' } }, h('s', {}, e.wrong)));
    else out.append(h('p', {}, Lx('v6.errors.go_tu_tieng_anh_co_nghia')), h('p', { style: { fontSize: '20px' } }, w ? L10n.meaning(w) : e.correct));
    out.append(h('div', { class: 'row' }, inp, h('button', { class: 'btn pri', onclick: check }, Lx('v6.app.kiem_tra'))));
    inp.focus();
  };
  next();
}
