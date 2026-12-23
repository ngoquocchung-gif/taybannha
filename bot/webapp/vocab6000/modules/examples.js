import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, toast, cefrChip, Lx, errText } from './util.js';

const ELABORATE = Lx.map([
  ['relation', '@@v6.examples.tu_lien_quan_den_tu_nao'],
  ['contrast', '@@v6.examples.tu_khac_nhu_the_nao_viet'],
  ['when', '@@v6.examples.khi_nao_ban_se_dung_tu'],
  ['life', '@@v6.examples.ban_co_the_dung_de_noi'],
]);

export async function elaborationQuestions(w) {
  const rel = await Vocab.relations(w.id);
  const conf = rel.find((x) => x.type === 'confusable') || rel.find((x) => x.type === 'synonym');
  return ELABORATE.filter(([k]) => k !== 'contrast' || conf).map(([id, tpl]) => ({ id, question_vi: tpl.replace('{w}', w.word).replace('{o}', conf ? Vocab.byId.get(conf.target).word : ''), related: rel.slice(0, 6).map((x) => Vocab.byId.get(x.target).word) }));
}

function verdictNode(w, text, r) {
  const v = r.verdict;
  const mark = (ok, label) => h('span', { class: 'chip', style: { background: ok ? 'var(--ok)' : 'var(--bad)', color: '#fff' } }, `${ok ? '✓' : '✗'} ${label}`);
  return h('div', { class: `card fbk ${r.good ? 'good' : 'bad'}`, style: { marginTop: '8px' } },
    h('div', { class: 'row' }, h('b', {}, r.good ? Lx('v6.examples.cau_tot_da_luu_de_on') : Lx('v6.examples.can_chinh_sua')), h('span', { class: 'chip' }, Lx('v6.examples.ai_danh_gia'))),
    h('div', { class: 'row', style: { margin: '6px 0' } }, mark(v.grammar_ok, Lx('v6.engine.ngu_phap')), mark(v.meaning_ok, Lx('v6.examples.dung_nghia')), mark(v.context_ok, Lx('v6.examples.dung_ngu_canh')),
      h('span', { class: 'chip' }, Lx('v6.examples.tu_nhien', { v: '★'.repeat(v.natural), v2: '☆'.repeat(5 - v.natural) })), 'answers_question' in v ? mark(v.answers_question, Lx('v6.examples.tra_loi_dung_cau_hoi')) : null),
    v.corrected && v.corrected !== text ? h('div', {}, Lx('v6.examples.cau_sua'), h('b', {}, v.corrected), ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(v.corrected) }, '🔊')) : null,
    h('p', { class: 'small' }, v.explanation_vi),
    v.errors.length ? h('ul', { class: 'small' }, ...v.errors.map((e) => h('li', {}, h('s', {}, e.wrong), ' → ', h('b', {}, e.right), e.explain_vi ? ` — ${e.explain_vi}` : ''))) : null,
    v.better.length ? h('div', { class: 'small' }, Lx('v6.examples.cach_noi_tu_nhien_hon'), h('ul', {}, ...v.better.map((b) => h('li', {}, b, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(b) }, '🔊'))))) : null,
    r.error_ids && r.error_ids.length ? h('a', { class: 'small', href: '#/errors' }, Lx('v6.examples.da_ghi_loi_vao_ban_do', { error_ids: r.error_ids.length })) : null);
}

export async function checkSentence(w, text, { mode = 'example', question = null } = {}) {
  if (Store.mode === 'server' && Store.ai) {
    try {
      const d = await Store.api('/api/v6/s/sentence', { method: 'POST', body: JSON.stringify({ word_id: w.id, text, mode, question }) });
      const r = d.result;
      if (!r.contains && mode === 'example') return { node: h('p', { class: 'small', style: { color: 'var(--bad)' } }, r.message_vi), verified: false };
      if (!r.ai) return fallback(w, text, r.message_vi);
      Store.state.events.push({ ts: Date.now() / 1000, word_id: w.id, activity: 'sentence', correct: r.good ? 1 : 0, rt_ms: null, confidence: null, hint: 0, self: 0, interval_before: Store.rec(w.id)?.interval_days ?? null });
      Store.state.sentences.unshift({ word_id: w.id, text, verdict: r.verdict, good: r.good ? 1 : 0, source: 'ai', ts: Date.now() / 1000 });
      Store.refreshErrors(); Store.emit();
      return { node: verdictNode(w, text, r), verified: true, good: r.good };
    } catch (e) {
      return { node: h('p', { class: 'small', style: { color: 'var(--bad)' } }, Lx('v6.examples.khong_cham_duoc', { message: errText(e) })), verified: false };
    }
  }
  return fallback(w, text, Store.mode === 'server' ? Lx('v6.examples.may_chu_chua_bat_ai_cham') : Lx('v6.examples.cham_cau_bang_ai_can_bat'));
}

function fallback(w, text, why) {
  const lower = text.toLowerCase();
  const has = w.word.toLowerCase().split(' ').every((p) => lower.includes(p.slice(0, Math.max(3, p.length - 2))));
  Store.addLocalSentence({ word_id: w.id, text, verdict: null, good: 0, source: 'unverified', ts: Date.now() / 1000 });
  return {
    selfAssess: true, verified: false,
    node: h('div', { class: 'card', style: { marginTop: '8px' } }, h('b', {}, Lx('v6.examples.da_luu_chua_kiem_chung')), h('p', { class: 'small muted' }, Lx('v6.examples.cau_duoc_luu_nhung_khong_tinh', { why })),
      has ? null : h('p', { class: 'small', style: { color: 'var(--bad)' } }, Lx('v6.examples.cau_co_ve_chua_chua_tu', { word: w.word })),
      h('ul', { class: 'small' }, h('li', {}, Lx('v6.examples.cau_co_chu_ngu_va_dong')), h('li', {}, Lx('v6.examples.tu_co_dung_nghia_khong', { word: w.word, meaning_vi: L10n.label(w) })), h('li', {}, Lx('v6.examples.dong_tu_da_chia_dung_thi')), h('li', {}, Lx('v6.examples.doc_to_cau_nghe_co_tu'))),
      w.example_en ? h('p', { class: 'small' }, Lx('v6.contrast.cau_mau'), h('i', {}, w.example_en), ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(w.example_en) }, '🔊')) : null),
  };
}

export async function renderExamples(view, params = {}, go) {
  const learned = Object.values(Store.state.progress).filter((r) => r.reviews).map((r) => r.word_id);
  const wid = params.w && Vocab.byId.has(params.w) ? params.w : (learned[learned.length - 1] || Vocab.index[0].id);
  const w = await Vocab.word(wid);
  await L10n.ensure({ words: [w] });
  const qs = await elaborationQuestions(w);
  const mine = Store.state.sentences.filter((s) => s.word_id === w.id);
  const good = Store.state.sentences.filter((s) => s.good);
  const ta = h('textarea', { rows: 3, style: { width: '100%' }, placeholder: Lx('v6.examples.viet_mot_cau_ve_cuoc_song', { word: w.word }) });
  const res = h('div');
  let current = null;
  const qBox = h('div', { class: 'list' }, ...qs.map((q) => h('button', { class: 'item', style: { textAlign: 'left', cursor: 'pointer' }, onclick: (e) => {
    current = q; qBox.querySelectorAll('.item').forEach((b) => b.style.borderColor = ''); e.currentTarget.style.borderColor = 'var(--brand)';
    ta.placeholder = Lx('v6.examples.tra_loi_bang_tieng_anh'); ta.focus();
  } }, h('span', {}, '❓'), h('span', { class: 'grow' }, q.question_vi))));
  const send = h('button', { class: 'btn pri', onclick: async () => {
    const text = ta.value.trim();
    if (text.length < 3) { toast(Lx('v6.examples.hay_viet_mot_cau_tieng_anh')); return; }
    send.disabled = true;
    const r = await checkSentence(w, text, current ? { mode: 'elaborate', question: current.question_vi } : {});
    clear(res).append(r.node);
    send.disabled = false;
  } }, Lx('v6.examples.cham_cau'));
  const picker = h('select', { onchange: (e) => go(`#/examples?w=${e.target.value}`) }, ...[...new Set([wid, ...learned.slice(-60).reverse()])].map((id) => h('option', { value: id, selected: id === wid }, Vocab.byId.get(id).word)));
  clear(view).append(
    h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.examples.my_own_examples_lien_tuong')), picker),
      h('div', { class: 'row' }, h('b', { style: { fontSize: '22px' } }, w.word), h('span', { class: 'muted' }, w.ipa_uk || w.ipa_us || ''), cefrChip(w.cefr), h('button', { class: 'btn sm', onclick: () => Pron.speak(w.word) }, '🔊')),
      h('p', {}, L10n.label(w)), h('p', { class: 'small muted' }, Lx('v6.examples.tu_viet_cau_gan_voi_doi')),
      h('h3', {}, Lx('v6.examples.cau_hoi_lien_tuong_chon_mot')), qBox, ta, h('div', { class: 'row' }, send, h('a', { class: 'btn', href: `#/word/${w.id}` }, Lx('v6.app.chi_tiet_tu'))), res),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.examples.cau_cua_ban_voi', { word: w.word, mine: mine.length })),
      mine.length ? h('div', { class: 'list' }, ...mine.map((s) => h('div', { class: 'item' }, h('span', {}, s.good ? '✅' : s.source === 'unverified' ? '📝' : '✍️'), h('span', { class: 'grow' }, s.text, s.verdict && s.verdict.corrected && s.verdict.corrected !== s.text ? h('div', { class: 'small muted' }, `→ ${s.verdict.corrected}`) : null), h('span', { class: 'tiny muted' }, window.AppI18n.fmt.date(s.ts))))) : h('p', { class: 'muted small' }, Lx('v6.examples.chua_co_cau_nao'))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.examples.kho_cau_tot_de_on', { good: good.length })),
      good.length ? h('div', { class: 'list' }, ...good.slice(0, 30).map((s) => h('div', { class: 'item' }, h('b', {}, Vocab.byId.get(s.word_id)?.word || ''), h('span', { class: 'grow' }, s.verdict?.corrected || s.text), h('button', { class: 'btn sm', onclick: () => Pron.speak(s.verdict?.corrected || s.text) }, '🔊')))) : h('p', { class: 'muted small' }, Lx('v6.examples.khi_ai_cham_cau_dat_cau'))));
}
