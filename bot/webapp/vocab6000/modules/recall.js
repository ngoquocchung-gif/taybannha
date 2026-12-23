import { Vocab } from './vocabulary.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { masteryFrom, levelFor, STATES } from './engine.js';
import { todaySession } from './statistics.js';
import { h, clear, shuffle, sample, cefrChip, blankWord, norm, toast, Lx, errText } from './util.js';
import { recognize } from './audio.js';
import { checkSentence } from './examples.js';
import { L10n } from './l10n.js';

export const TYPES = Lx.map({
  mc_meaning: { label: '@@v6.recall.nhin_tu_nho_nghia', level: 1 }, image_pick: { label: '@@v6.recall.nhin_hinh_chon_tu', level: 1 }, listen_pick: { label: '@@v6.recall.nghe_nhan_dien_tu', level: 1 },
  type_word: { label: '@@v6.recall.nhin_nghia_go_tu_tieng_anh', level: 2 }, image_type: { label: '@@v6.recall.nhin_hinh_go_tu', level: 2 }, cloze_type: { label: '@@v6.recall.dien_tu_vao_cau', level: 2 },
  dictation: { label: '@@v6.recall.nghe_viet_lai_tu', level: 2 }, topic_recall: { label: '@@v6.recall.nhin_chu_de_nho_tu_lien', level: 2 },
  sentence: { label: '@@v6.recall.nhin_cum_tu_tao_cau', level: 3 }, speak_answer: { label: '@@v6.recall.tu_noi_cau_bang_tieng_anh', level: 3 }, question: { label: '@@v6.recall.tra_loi_cau_hoi_bang_tieng', level: 3 },
});

const now = () => performance.now();
const clean = (s) => norm(s).replace(/[^a-z0-9' -]/g, '').trim();

export async function pickWords(src, n) {
  const learned = Object.values(Store.state.progress).filter((r) => r.reviews);
  const byDue = learned.slice().sort((a, b) => (a.next_review || 0) - (b.next_review || 0)).map((r) => r.word_id);
  const m = masteryFrom(Store.state.events, Object.values(Store.state.progress));
  let ids = [];
  if (src === 'due') { const s = await todaySession(); ids = s.due.length ? s.due : byDue; }
  else if (src === 'today') { const s = await todaySession(); ids = [...s.due, ...s.fresh, ...s.check]; }
  else if (src === 'weak') ids = Object.entries(m).filter(([, s]) => s.recall_n + s.recog_n >= 2 && (s.recall_ok + s.recog_ok) / (s.recall_n + s.recog_n) < 0.7).map(([w]) => w);
  else if (src === 'production') ids = Object.entries(m).filter(([, s]) => s.state === 'RECALLED').map(([w]) => w);
  else if (src === 'listening') ids = Object.entries(m).filter(([, s]) => s.last_listen_wrong > s.last_listen_ok).map(([w]) => w);
  else if (src && src.startsWith('topic:')) ids = Vocab.index.filter((w) => w.topic_id === src.slice(6)).map((w) => w.id);
  else if (src && src.startsWith('branch:')) ids = Vocab.index.filter((w) => w.branch_id === src.slice(7)).map((w) => w.id);
  else if (src && src.startsWith('cefr:')) ids = Vocab.index.filter((w) => w.cefr === src.slice(5) && Store.rec(w.id)?.reviews).map((w) => w.id);
  else if (src && src.startsWith('ids:')) ids = src.slice(4).split(',');
  else ids = byDue;
  if (src === 'mixed' || !ids.length) ids = interleave(shuffle(byDue.length ? byDue : Vocab.index.slice(0, 200).map((w) => w.id)));
  return ids.filter((id) => Vocab.byId.has(id)).slice(0, n);
}

export function interleave(ids) {
  const groups = new Map();
  for (const id of ids) { const t = Vocab.byId.get(id).topic_id; if (!groups.has(t)) groups.set(t, []); groups.get(t).push(id); }
  const out = [], queues = [...groups.values()];
  while (out.length < ids.length) for (const q of queues) if (q.length) out.push(q.shift());
  return out;
}

async function typeFor(w, mstate, level, visual, allowed) {
  const can = (t) => !allowed || allowed.includes(t);
  const opts = [];
  const st = STATES.indexOf(mstate || 'NEW');
  if (st <= 1 || level === 1) opts.push('mc_meaning', 'listen_pick', ...(visual ? ['image_pick'] : []));
  if ((st >= 2 && level >= 1) || level === 2) opts.push('type_word', ...(blankWord(w.example_en, w.word) ? ['cloze_type'] : []), 'dictation', ...(visual ? ['image_type'] : []));
  if (st >= 3 || level === 3) opts.push('sentence', 'speak_answer', ...((w.question_examples || []).length ? ['question'] : []));
  const ok = opts.filter(can);
  return ok.length ? ok[Math.floor(Math.random() * ok.length)] : (allowed ? allowed.find((t) => t !== 'topic_recall') || 'mc_meaning' : 'mc_meaning');
}

function distractors(w, k = 3, field = 'meaning_vi') {
  const same = Vocab.index.filter((x) => x.id !== w.id && x.topic_id === w.topic_id && x[field] !== w[field]);
  const pool = same.length >= k ? same : Vocab.index.filter((x) => x.id !== w.id);
  return sample(pool, k);
}

function hintText(w, level, type) {
  if (level === 1) return Lx('v6.recall.chu_cai_dau_ky_tu', { word: w.word[0], word2: w.word.length, word3: w.word.replace(/[A-Za-z]/g, '_ ').trim() });
  if (level === 2) return type === 'type_word' || type === 'image_type' ? (blankWord(w.example_en, w.word) || Lx('v6.recall.tu_loai', { part_of_speech: (w.part_of_speech || []).join(', ') })) : Lx('v6.palace.nghia', { meaning_vi: L10n.label(w) });
  return Lx('v6.recall.nghe_phat_am_cua_tu');
}

function diffView(answer, correct) {
  const a = String(answer || ''), c = String(correct);
  return h('span', { class: 'diff' }, ...[...c].map((ch, i) => h('b', { style: { color: a[i] && a[i].toLowerCase() === ch.toLowerCase() ? 'var(--ok)' : 'var(--bad)' } }, ch)));
}

export function feedback(w, ok, extra = {}) {
  const box = h('div', { class: `card fbk ${ok ? 'good' : 'bad'}`, style: { marginTop: '10px' } },
    h('div', { class: 'row between' }, h('b', {}, ok ? Lx('v6.errors.chinh_xac') : Lx('v6.recall.chua_dung')), extra.hintsUsed ? h('span', { class: 'chip' }, Lx('v6.recall.da_dung_goi_y', { hintsUsed: extra.hintsUsed })) : null),
    h('div', { class: 'row', style: { marginTop: '6px' } }, h('b', { style: { fontSize: '20px' } }, w.word), h('span', { class: 'muted' }, w.ipa_uk || w.ipa_us || ''),
      h('button', { class: 'btn sm', onclick: () => Pron.speak(w.word) }, '🔊'), cefrChip(w.cefr)),
    h('div', {}, L10n.isSource ? '🇻🇳 ' : '💡 ', L10n.gloss(w), (w.part_of_speech || []).length ? h('span', { class: 'muted small' }, ` · ${w.part_of_speech.join(', ')}`) : null),
    !ok && extra.answer ? h('div', { class: 'small' }, Lx('v6.recall.ban_tra_loi'), h('s', {}, extra.answer), Lx('v6.recall.dung'), diffView(extra.answer, w.word)) : null,
    L10n.usageNote(w) ? h('div', { class: 'small' }, `📝 ${L10n.usageNote(w)}`) : null,
    w.example_en ? h('div', { class: 'small' }, h('button', { class: 'btn sm', onclick: () => Pron.speak(w.example_en) }, '🔊'), ` ${w.example_en}`, h('div', { class: 'muted' }, L10n.exampleTr(w))) : null,
    !ok ? h('div', { class: 'tiny muted' }, Lx('v6.recall.cach_sua_doc_to_tu_3')) : null);
  return box;
}

export async function renderRecall(view, params = {}, go) {
  const n = Math.max(5, Math.min(50, Number(params.n || 12)));
  const src = params.src || 'due';
  const allowed = params.types ? params.types.split(',').filter((t) => t in TYPES) : null;
  const ids = await pickWords(src, n);
  const head = h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.recall.active_recall')), h('span', { class: 'muted small', id: 'rc-prog' }, '')),
    h('p', { class: 'small muted' }, Lx('v6.recall.tu_nho_lai_truoc_khi_xem')),
    h('div', { class: 'row' }, ...[['due', Lx('v6.flashcards.den_han')], ['today', Lx('v6.app.hom_nay')], ['mixed', Lx('v6.recall.xen_ke_chu_de')], ['weak', Lx('v6.flashcards.tu_yeu')], ['production', Lx('v6.recall.biet_nghia_chua_dung_duoc')]].map(([k, l]) =>
      h('button', { class: `btn sm ${src === k ? 'pri' : ''}`, onclick: () => go(`#/recall?src=${k}&n=${n}${params.types ? `&types=${params.types}` : ''}`) }, l))));
  clear(view).append(head);
  if (params.types === 'topic_recall' || src.startsWith('topicrecall:')) { await topicRecall(view, (src.split(':')[1]) || Vocab.byId.get(ids[0] || Vocab.index[0].id).branch_id); return; }
  if (!ids.length) { view.append(h('div', { class: 'card' }, h('p', {}, Lx('v6.recall.chua_co_tu_nao_cho_nguon')), h('a', { class: 'btn pri', href: '#/review' }, Lx('v6.recall.hoc_tu_moi_hom_nay')))); return; }
  const words = await Vocab.words(ids);
  const m = masteryFrom(Store.state.events, Object.values(Store.state.progress));
  const level = levelFor(Store.state.events, Date.now() / 1000, Store.state.smart.difficulty);
  const visuals = (await Vocab.smart('visuals')).items;
  const stage = h('div', { class: 'card', style: { marginTop: '12px' } });
  view.append(stage);
  const score = { ok: 0, n: 0 };
  let i = 0;
  const next = async () => {
    document.getElementById('rc-prog').textContent = Lx('v6.recall.dung_do_kho', { num2: Math.min(i + 1, words.length), words: words.length, ok: score.ok, num: score.n, level });
    if (i >= words.length) return summary();
    const w = words[i];
    const type = await typeFor(w, m[w.id]?.state, level, visuals[w.id], allowed);
    await runItem(stage, w, type, visuals[w.id], async (ok) => { score.n++; if (ok) score.ok++; }, () => { i++; next(); });
  };
  const summary = () => {
    clear(stage).append(h('h3', {}, Lx('v6.recall.hoan_thanh')), h('p', {}, Lx('v6.recall.dung_2', { ok: score.ok, num: score.n })),
      h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => go(`#/recall?src=${src}&n=${n}&r=${Date.now()}`) }, Lx('v6.pronlab.lam_luot_moi')), h('a', { class: 'btn', href: '#/errors' }, Lx('v6.recall.xem_loi_can_sua')), h('a', { class: 'btn', href: '#/mymap' }, Lx('v6.app.ban_do_kien_thuc'))));
  };
  next();
}

export async function runItem(stage, w, type, visual, onResult, onNext) {
  const t0 = now();
  let hints = 0, conf = null, done = false;
  const hintBox = h('div', { class: 'small muted', style: { minHeight: '1.4em' } });
  const confRow = h('div', { class: 'row tiny' }, Lx('v6.recall.do_tu_tin'), ...[[3, Lx('v6.recall.chac_chan')], [2, Lx('v6.recall.hoi_chac')], [1, Lx('v6.recall.doan')]].map(([v, l]) => h('button', { class: 'btn sm', 'data-c': v, onclick: (e) => { conf = v; confRow.querySelectorAll('button').forEach((b) => b.classList.toggle('pri', b === e.currentTarget)); } }, l)));
  const hintBtn = h('button', { class: 'btn sm', onclick: () => { if (done || hints >= 3) return; hints++; hintBox.textContent = hintText(w, hints, type); if (hints === 3) Pron.speak(w.word); if (hints >= 3) hintBtn.disabled = true; } }, Lx('v6.chat.goi_y'));
  const giveUp = h('button', { class: 'btn sm', onclick: () => { if (hints < 3) { hintBtn.click(); return; } finish(false, Lx('v6.recall.khong_nho')); } }, Lx('v6.recall.khong_nho_2'));
  const out = h('div');
  const choices = type === 'mc_meaning' ? shuffle([Vocab.byId.get(w.id), ...distractors(w)]) : [];
  await L10n.ensure({ words: [w, ...choices], notes: type === 'image_type' ? [visual.gesture_vi] : [] });
  if (type === 'mc_meaning' && !choices.every((o) => L10n.meaning(o))) type = 'listen_pick';
  else if (type === 'type_word' && !L10n.meaning(w)) type = 'dictation';
  const finish = async (ok, answer, extraEvent = {}) => {
    if (done) return; done = true;
    const rt = now() - t0;
    const activity = type === 'question' ? 'speak_answer' : type;
    if (!extraEvent.skipRecord) await Store.attempt([{ word_id: w.id, activity, correct: ok, rt_ms: rt, confidence: conf, hint: hints, answer, expected: w.word }]);
    await onResult(ok);
    out.append(feedback(w, ok, { answer, hintsUsed: hints }), h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn pri', autofocus: true, onclick: onNext }, Lx('v6.contrast.tiep'))));
  };
  const prompt = h('div', { class: 'fc', style: { minHeight: '160px' } });
  const body = h('div');
  clear(stage).append(h('div', { class: 'row between' }, h('span', { class: 'chip' }, TYPES[type]?.label || type), cefrChip(w.cefr)), prompt, body, h('div', { class: 'row', style: { marginTop: '8px' } }, hintBtn, giveUp), hintBox, confRow, out);
  const typed = (placeholder) => {
    const inp = h('input', { type: 'text', placeholder, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', style: { width: '100%', fontSize: '18px' } });
    const submit = () => { const a = inp.value.trim(); if (!a) return; finish(clean(a) === clean(w.word), a); inp.disabled = true; };
    inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') submit(); });
    body.append(h('div', { class: 'row' }, inp, h('button', { class: 'btn pri', onclick: submit }, Lx('v6.app.kiem_tra'))));
    setTimeout(() => inp.focus(), 50);
  };
  const mc = (opts, labelOf, okId) => {
    for (const o of opts) body.append(h('button', { class: 'opt', onclick: (e) => {
      if (done) return;
      const ok = o.id === okId;
      e.currentTarget.classList.add(ok ? 'right' : 'wrong');
      body.querySelectorAll('.opt').forEach((b, k) => { if (opts[k].id === okId) b.classList.add('right'); });
      finish(ok, o.word);
    } }, labelOf(o)));
  };
  if (type === 'mc_meaning') {
    prompt.append(h('div', { class: 'big' }, w.word), h('div', { class: 'ipa' }, w.ipa_uk || w.ipa_us || ''));
    mc(choices, (o) => L10n.meaning(o), w.id);
  } else if (type === 'listen_pick') {
    prompt.append(h('button', { class: 'btn pri', onclick: () => Pron.speak(w.word) }, Lx('v6.listening.nghe')), h('div', { class: 'muted small' }, Lx('v6.recall.chon_tu_ban_nghe_duoc')));
    setTimeout(() => Pron.speak(w.word), 200);
    mc(shuffle([Vocab.byId.get(w.id), ...distractors(w, 3, 'word')]), (o) => o.word, w.id);
  } else if (type === 'image_pick') {
    prompt.append(h('div', { style: { fontSize: '64px' } }, visual.emoji), h('div', { class: 'muted small' }, Lx('v6.recall.hinh_nay_la_tu_nao')));
    mc(shuffle([Vocab.byId.get(w.id), ...distractors(w, 3, 'word')]), (o) => o.word, w.id);
  } else if (type === 'type_word') {
    prompt.append(h('div', { class: 'big', style: { fontSize: '24px' } }, L10n.meaning(w)), h('div', { class: 'muted small' }, (w.part_of_speech || []).join(', ')));
    typed(Lx('v6.palace.go_tu_tieng_anh'));
  } else if (type === 'image_type') {
    prompt.append(h('div', { style: { fontSize: '64px' } }, visual.emoji), L10n.note(visual.gesture_vi) ? h('div', { class: 'small muted' }, Lx('v6.recall.cu_chi_goi_nho', { gesture_vi: L10n.note(visual.gesture_vi) })) : null);
    typed(Lx('v6.palace.go_tu_tieng_anh'));
  } else if (type === 'cloze_type') {
    prompt.append(h('div', { style: { fontSize: '20px' } }, blankWord(w.example_en, w.word)), h('div', { class: 'muted small' }, Lx('v6.recall.dien_dang_goc_cua_tu_con')));
    typed(Lx('v6.listening.tu_con_thieu'));
  } else if (type === 'dictation') {
    prompt.append(h('button', { class: 'btn pri', onclick: () => Pron.speak(w.word) }, Lx('v6.listening.nghe')), h('button', { class: 'btn', onclick: () => Pron.speak(w.word, { rate: 0.75 }) }, '🐢 0.75x'));
    setTimeout(() => Pron.speak(w.word), 200);
    typed(Lx('v6.recall.viet_tu_ban_nghe_duoc'));
  } else if (type === 'sentence' || type === 'speak_answer' || type === 'question') {
    const q = type === 'question' ? (w.question_examples || [])[0] : null;
    prompt.append(h('div', { class: 'big', style: { fontSize: '26px' } }, w.word), h('div', { class: 'muted' }, L10n.meaning(w)),
      q ? h('div', { style: { marginTop: '8px' } }, h('button', { class: 'btn sm', onclick: () => Pron.speak(q) }, '🔊'), ` ${q}`) : h('div', { class: 'small muted' }, type === 'speak_answer' ? Lx('v6.recall.noi_mot_cau_co_dung_tu') : Lx('v6.recall.viet_mot_cau_cua_rieng_ban')));
    const ta = h('textarea', { rows: 2, style: { width: '100%' }, placeholder: Lx('v6.recall.cau_tieng_anh_cua_ban') });
    const mic = h('button', { class: 'btn', onclick: async () => {
      mic.disabled = true; mic.textContent = Lx('v6.recall.dang_nghe');
      try { const alts = await recognize(Store.state.settings.accent === 'uk' ? 'en-GB' : 'en-US'); ta.value = alts[0] || ''; if (!alts.length) toast(Lx('v6.recall.khong_nghe_ro_hay_thu_lai')); }
      catch (e) { toast(Lx('v6.recall.hay_go_cau_thay_vi_noi', { message: errText(e) })); }
      mic.disabled = false; mic.textContent = Lx('v6.contrast.noi');
    } }, Lx('v6.contrast.noi'));
    const submit = h('button', { class: 'btn pri', onclick: async () => {
      const text = ta.value.trim(); if (!text || done) return;
      submit.disabled = true;
      const res = await checkSentence(w, text, type === 'question' ? { mode: 'elaborate', question: q } : {});
      body.append(res.node);
      if (res.verified) { done = true; await onResult(res.good); out.append(h('div', { class: 'row', style: { marginTop: '8px' } }, h('button', { class: 'btn pri', onclick: onNext }, Lx('v6.contrast.tiep')))); }
      else if (res.selfAssess) {
        out.append(h('div', { class: 'row' }, h('span', { class: 'small' }, Lx('v6.recall.tu_danh_gia_khong_tinh_la')),
          h('button', { class: 'btn sm ok', onclick: async () => { done = true; await onResult(true); onNext(); } }, Lx('v6.recall.cau_on')), h('button', { class: 'btn sm warn', onclick: async () => { done = true; await onResult(false); onNext(); } }, Lx('v6.recall.can_sua'))));
      } else submit.disabled = false;
    } }, Lx('v6.chat.gui'));
    body.append(ta, h('div', { class: 'row' }, type !== 'sentence' ? mic : null, submit));
    hintBtn.style.display = type === 'sentence' ? 'none' : '';
    giveUp.style.display = 'none';
  }
}

async function topicRecall(view, branchId) {
  const br = Vocab.branch(branchId) || Vocab.topics.topics[0].branches[0];
  const t = Vocab.topic(br.id.split('-')[0]);
  const all = Vocab.index.filter((w) => w.branch_id === br.id);
  const known = all.filter((w) => Store.rec(w.id)?.reviews);
  const target = known.length >= 3 ? known : all;
  const found = new Set();
  const t0 = performance.now();
  const list = h('div', { class: 'row' });
  const inp = h('input', { type: 'text', placeholder: Lx('v6.recall.go_mot_tu_roi_enter'), style: { flex: 1 } });
  const status = h('div', { class: 'small muted' });
  const check = () => {
    const v = clean(inp.value); inp.value = '';
    const hit = target.find((w) => clean(w.word) === v);
    if (hit && !found.has(hit.id)) { found.add(hit.id); list.append(h('span', { class: 'chip', style: { background: 'var(--ok)', color: '#fff' } }, hit.word)); }
    else if (v) toast(hit ? Lx('v6.recall.da_co_tu_nay') : Lx('v6.recall.khong_thuoc_nhanh_nay', { v }));
    status.textContent = Lx('v6.recall.da_nho_tu', { size: found.size, target: target.length });
  };
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') check(); });
  const finish = async () => {
    const rt = performance.now() - t0;
    await Store.attempt(target.map((w) => ({ word_id: w.id, activity: 'topic_recall', correct: found.has(w.id), rt_ms: Math.round(rt / Math.max(1, found.size)), answer: found.has(w.id) ? w.word : '' })).filter((x) => x.correct || known.length >= 3));
    view.append(h('div', { class: 'card', style: { marginTop: '10px' } }, h('h3', {}, Lx('v6.recall.ket_qua', { size: found.size, target: target.length })),
      h('div', { class: 'row' }, ...target.map((w) => h('span', { class: 'chip', style: found.has(w.id) ? { background: 'var(--ok)', color: '#fff' } : {} }, `${w.word} · `, L10n.gloss(w))))));
  };
  view.append(h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, `${t.icon} `, L10n.nameNode(t.name_vi, t.name_en), ' › ', L10n.nameNode(br.name_vi, br.name_en)),
    h('p', { class: 'small muted' }, Lx('v6.recall.nho_lai_cang_nhieu_tu_thuoc', { target: target.length, x: known.length >= 3 ? Lx('v6.recall.ban_da_hoc') : '' })),
    h('div', { class: 'row' }, inp, h('button', { class: 'btn', onclick: check }, Lx('v6.recall.them')), h('button', { class: 'btn pri', onclick: finish }, Lx('v6.recall.ket_thuc_cham'))), status, list));
  inp.focus();
}

