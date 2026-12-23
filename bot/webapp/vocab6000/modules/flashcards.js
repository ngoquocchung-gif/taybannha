import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { statusOf, STATUS_LABEL } from './spaced-repetition.js';
import { todaySession } from './statistics.js';
import { Pron } from './pronunciation.js';
import { h, clear, shuffle, cefrChip, blankWord, norm, fmtWhen, Lx } from './util.js';
import { getExtra } from './enrich.js';

export const MODES = Lx.map({
  en_vi: '@@v6.flashcards.english', vi_en: '@@v6.flashcards.english_2', audio_en: '@@v6.flashcards.nghe_english', example: '@@v6.flashcards.vi_du_doan_tu', phrase: '@@v6.flashcards.cum_tu_nghia',
});

export async function poolFor(params) {
  let pool = Vocab.index;
  if (params.topic) pool = pool.filter((w) => w.topic_id === params.topic);
  if (params.branch) pool = pool.filter((w) => w.branch_id === params.branch);
  if (params.cefr) pool = pool.filter((w) => w.cefr === params.cefr);
  const set = params.set || 'new';
  const now = Date.now() / 1000;
  if (params.ids) return params.ids.split(',').filter((id) => Vocab.byId.has(id));
  if (set === 'due') return pool.filter((w) => { const r = Store.rec(w.id); return r && r.reviews && r.next_review <= now; }).sort((a, b) => Store.rec(a.id).next_review - Store.rec(b.id).next_review).map((w) => w.id);
  if (set === 'weak') return pool.filter((w) => { const r = Store.rec(w.id); return r && r.reviews && (r.lapses > 0 || r.wrong > r.correct); }).sort((a, b) => (Store.rec(b.id).lapses - Store.rec(a.id).lapses) || (Store.rec(b.id).wrong - Store.rec(a.id).wrong)).map((w) => w.id);
  if (set === 'favorites') return pool.filter((w) => Store.rec(w.id)?.favorite).map((w) => w.id);
  if (set === 'random') return shuffle(pool).map((w) => w.id);
  if (set === 'today') { const s = await todaySession(); return [...s.due, ...s.fresh]; }
  const plan = await Vocab.getPlan();
  const allowed = new Set(pool.map((w) => w.id));
  return plan.order.filter((id) => allowed.has(id) && !(Store.rec(id)?.reviews));
}

function ipaLine(w) {
  return h('div', { class: 'ipa' },
    w.ipa_uk ? h('span', {}, '🇬🇧 ', w.ipa_uk, ' ') : null, w.ipa_us ? h('span', {}, ' 🇺🇸 ', w.ipa_us) : null,
    !w.ipa_uk && !w.ipa_us ? h('span', { class: 'small' }, Lx('v6.flashcards.chua_co_ipa_da_kiem_chung')) : null);
}

function audioBtns(text) {
  return h('div', { class: 'row', style: { justifyContent: 'center' } },
    h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); Pron.speak(text, { accent: 'uk' }); } }, '🔊 UK'),
    h('button', { class: 'btn sm', onclick: (e) => { e.stopPropagation(); Pron.speak(text, { accent: 'us' }); } }, '🔊 US'));
}

export async function renderFlashcards(view, params, go) {
  const mode = params.mode || 'en_vi';
  const size = Math.min(100, Number(params.n || 20));
  const ids = (await poolFor(params)).slice(0, size);
  const head = h('div', { class: 'row between' },
    h('div', { class: 'row' }, h('h2', { style: { margin: 0 } }, Lx('v6.flashcards.flashcards')), h('span', { class: 'muted small' }, sourceLabel(params))),
    h('select', { onchange: (e) => go(withParam(params, 'mode', e.target.value)), 'aria-label': Lx('v6.flashcards.che_do_the') }, ...Object.entries(MODES).map(([k, v]) => h('option', { value: k, selected: k === mode }, v))));
  const sources = h('div', { class: 'tabs' }, ...[['new', Lx('v6.engine.tu_moi')], ['due', Lx('v6.flashcards.den_han')], ['weak', Lx('v6.flashcards.tu_yeu')], ['random', Lx('v6.flashcards.ngau_nhien')], ['favorites', Lx('v6.dashboard.yeu_thich')]]
    .map(([k, v]) => h('button', { class: (params.set || 'new') === k && !params.ids ? 'on' : '', onclick: () => go(`#/flashcards?${new URLSearchParams({ ...strip(params), set: k, mode }).toString()}`) }, v)),
    h('select', { onchange: (e) => go(`#/flashcards?${new URLSearchParams({ ...strip(params), topic: e.target.value, mode }).toString()}`), 'aria-label': Lx('v6.flashcards.theo_chu_de') },
      h('option', { value: '' }, Lx('v6.flashcards.moi_chu_de')), ...Vocab.topics.topics.map((t) => h('option', { value: t.id, selected: params.topic === t.id }, `${t.num}. ${L10n.name(t.name_vi, t.name_en)}`))),
    h('select', { onchange: (e) => go(`#/flashcards?${new URLSearchParams({ ...strip(params), cefr: e.target.value, mode }).toString()}`), 'aria-label': Lx('v6.flashcards.theo_cefr') },
      h('option', { value: '' }, Lx('v6.flashcards.moi_cefr')), ...['A1', 'A2', 'B1', 'B2', 'C1'].map((l) => h('option', { value: l, selected: params.cefr === l }, l))));
  const stage = h('div', { class: 'card' });
  clear(view).append(head, sources, stage);
  if (!ids.length) {
    stage.append(h('p', {}, Lx('v6.flashcards.khong_co_the_nao_trong_nhom')), h('div', { class: 'row' }, h('a', { class: 'btn pri', href: '#/flashcards?set=new' }, Lx('v6.flashcards.hoc_tu_moi')), h('a', { class: 'btn', href: '#/review' }, Lx('v6.flashcards.on_tap_hom_nay'))));
    return;
  }
  const words = await Vocab.words(ids);
  let i = 0, done = 0;
  const results = { again: 0, hard: 0, good: 0, easy: 0 };
  const showCard = async () => {
    const pair = words[i]?.speaking_examples?.[0];
    await L10n.ensure({ words: words.slice(i, i + 1), lines: pair && mode === 'phrase' ? [[pair.vi, pair.en]] : [], notes: [words[i]?.example_context] });
    clear(stage);
    if (i >= words.length) {
      stage.append(h('h3', {}, Lx('v6.flashcards.hoan_thanh_phien_hoc')), h('p', {}, Lx('v6.flashcards.da_danh_gia_the_again_hard', { done, again: results.again, hard: results.hard, good: results.good, easy: results.easy })),
        h('div', { class: 'row' }, h('a', { class: 'btn pri', href: '#/review' }, Lx('v6.flashcards.on_tap_hom_nay')), h('a', { class: 'btn', href: `#/quiz?ids=${ids.join(',')}&n=${Math.min(20, ids.length)}` }, Lx('v6.flashcards.kiem_tra_cac_tu_vua_hoc')), h('a', { class: 'btn', href: '#/dashboard' }, Lx('v6.flashcards.dashboard'))));
      return;
    }
    const w = words[i];
    const r = Store.rec(w.id);
    const prog = h('div', { class: 'row between small muted' }, h('span', {}, Lx('v6.flashcards.the', { i: i + 1, words: words.length, mode: MODES[mode] })), h('span', {}, `${STATUS_LABEL[statusOf(r)]}${r && r.reviews ? Lx('v6.flashcards.on') + fmtWhen(r.next_review) : ''}`));
    let effMode = mode;
    let front;
    const example = w.example_en ? blankWord(w.example_en, w.word) : null;
    const phrase = (w.speaking_examples || [])[0] || null;
    if (mode === 'example' && !example) effMode = 'en_vi';
    if (mode === 'phrase' && !phrase) effMode = 'en_vi';
    if (mode === 'vi_en' && !L10n.meaning(w)) effMode = 'en_vi';
    const input = h('input', { type: 'text', placeholder: effMode === 'vi_en' || effMode === 'audio_en' || effMode === 'example' ? Lx('v6.flashcards.go_tu_tieng_anh_khong_bat') : Lx('v6.flashcards.go_nghia_bang_khong_bat_buoc'), style: { width: '100%', maxWidth: '360px' }, onkeydown: (e) => { if (e.key === 'Enter') reveal(); } });
    if (effMode === 'en_vi') front = [h('div', { class: 'big' }, w.word), ipaLine(w), h('div', {}, cefrChip(w.cefr), ' ', h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—')), audioBtns(w.word)];
    else if (effMode === 'vi_en') front = [h('div', { class: 'big', style: { fontSize: '26px' } }, L10n.meaning(w)), h('div', {}, cefrChip(w.cefr), ' ', h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—')), h('div', { class: 'muted small' }, L10n.name(Vocab.topic(w.topic_id).name_vi, Vocab.topic(w.topic_id).name_en))];
    else if (effMode === 'audio_en') { front = [h('div', { class: 'big' }, '🎧'), h('div', { class: 'muted' }, Lx('v6.flashcards.nghe_va_go_doan_tu')), audioBtns(w.word), h('div', { class: 'tiny muted' }, Pron.label(Store.state.settings.accent))]; setTimeout(() => Pron.speak(w.word), 200); }
    else if (effMode === 'example') front = [h('div', { style: { fontSize: '20px' } }, example), h('div', { class: 'muted small' }, L10n.exampleTr(w)), h('div', { class: 'tiny muted' }, L10n.note(w.example_context))];
    else front = [h('div', { style: { fontSize: '22px', fontWeight: 700 } }, phrase.en), h('div', { class: 'muted small' }, Lx('v6.flashcards.cum_cau_nay_nghia_la_gi')), audioBtns(phrase.en)];
    if (effMode !== mode) front.unshift(h('div', { class: 'tiny muted' }, Lx('v6.flashcards.tu_nay_chua_co_vi_du')));
    const fc = h('div', { class: 'fc' }, ...front, input, h('button', { class: 'btn pri', onclick: () => reveal() }, Lx('v6.flashcards.lat_the')));
    stage.append(prog, fc);
    setTimeout(() => input.focus({ preventScroll: true }), 50);
    async function reveal() {
      const typed = input.value.trim();
      let verdict = null;
      const target = effMode === 'vi_en' || effMode === 'audio_en' || effMode === 'example' ? [w.word] : L10n.senses(w);
      if (typed && target.length) {
        const ok = target.some((t) => norm(t).split(/[;,、，；،؛]/).some((p) => p.trim() && (norm(typed) === p.trim() || p.trim().includes(norm(typed)) && norm(typed).length >= 3)));
        verdict = h('div', { class: ok ? 'chip' : 'chip', style: { background: ok ? 'var(--ok)' : 'var(--bad)', color: '#fff', border: 0 } }, ok ? Lx('v6.flashcards.khop_dap_an') : Lx('v6.flashcards.ban_go', { typed }));
      }
      const extra = await getExtra(w);
      clear(fc).append(
        verdict,
        h('div', { class: 'big' }, w.word), ipaLine(w), audioBtns(w.word),
        h('div', {}, cefrChip(w.cefr), ' ', h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—')),
        h('div', { style: { fontSize: '20px', fontWeight: 700 } }, L10n.label(w)), L10n.others(w).length ? h('div', { class: 'muted small' }, L10n.others(w).join('; ')) : null,
        effMode === 'phrase' && phrase ? h('div', { class: 'small' }, [`🧩 ${phrase.en}`, L10n.line(phrase.vi, phrase.en)].filter(Boolean).join(' — ')) : null,
        (w.example_en || extra?.example_en) ? h('div', { class: 'small' }, `💬 ${w.example_en || extra.example_en}`, h('br'), h('span', { class: 'muted' }, w.example_en ? L10n.exampleTr(w) : extra.example_vi), extra && !w.example_en ? h('span', { class: 'chip tiny' }, 'AI') : null) : null,
        (w.example_context || extra?.example_context) ? h('div', { class: 'tiny muted' }, Lx('v6.app.tinh_huong', { example_context: w.example_context ? L10n.note(w.example_context) : extra.example_context })) : null,
        extra?.collocations?.length ? h('div', { class: 'small' }, '🔗 ', extra.collocations.join(' · ')) : null,
        w.related_phrases?.length ? h('div', { class: 'small' }, '🧩 ', w.related_phrases.join(' · ')) : null,
        h('a', { class: 'small', href: `#/word/${w.id}` }, Lx('v6.flashcards.xem_chi_tiet_tu')));
      const grades = h('div', { class: 'grades' },
        ...[['again', Lx('v6.flashcards.again'), 'bad'], ['hard', Lx('v6.flashcards.hard'), 'warn'], ['good', Lx('v6.flashcards.good'), 'ok'], ['easy', Lx('v6.flashcards.easy'), 'pri']].map(([g, label, cls]) =>
          h('button', { class: `btn ${cls}`, onclick: async () => { await Store.review(w.id, g); results[g]++; done++; i++; showCard(); } }, label)));
      stage.append(grades, h('div', { class: 'tiny muted', style: { marginTop: '6px' } }, Lx('v6.flashcards.muc_nho_chi_duoc_cap_nhat')));
    }
  };
  showCard();
}

function strip(p) { const o = { ...p }; delete o.mode; return Object.fromEntries(Object.entries(o).filter(([, v]) => v)); }
function withParam(p, k, v) { return `#/flashcards?${new URLSearchParams({ ...strip(p), [k]: v }).toString()}`; }
function sourceLabel(p) {
  if (p.ids) return Lx('v6.flashcards.danh_sach_duoc_chon');
  const parts = [{ new: Lx('v6.engine.tu_moi'), due: Lx('v6.dashboard.den_han_on'), weak: Lx('v6.flashcards.tu_yeu'), random: Lx('v6.flashcards.ngau_nhien'), favorites: Lx('v6.dashboard.yeu_thich'), today: Lx('v6.app.hom_nay') }[p.set || 'new']];
  if (p.topic) parts.push(L10n.name(Vocab.topic(p.topic)?.name_vi, Vocab.topic(p.topic)?.name_en));
  if (p.branch) parts.push(L10n.name(Vocab.branch(p.branch)?.name_vi, Vocab.branch(p.branch)?.name_en));
  if (p.cefr) parts.push(p.cefr);
  return parts.filter(Boolean).join(' · ');
}

export async function renderDailyReview(view) {
  const s = await todaySession();
  const today = [...s.due, ...s.fresh];
  const topicIds = [...new Set(s.fresh.map((id) => Vocab.byId.get(id).topic_id))];
  const topicForTalk = topicIds[0] || (today[0] && Vocab.byId.get(today[0]).topic_id) || 'T01';
  const phase = s.plan.phases[s.phase - 1];
  const talk = Vocab.topic(topicForTalk);
  await L10n.ensure({ names: [[phase.name_vi, phase.name_en], [talk.name_vi, talk.name_en]], notes: [s.plan.note] });
  const step = (min, title, desc, href, disabled) => h('div', { class: 'item' }, h('b', { style: { width: '70px' } }, min), h('div', { class: 'grow' }, h('div', { class: 'w' }, title), h('div', { class: 'small muted' }, desc)),
    disabled ? h('span', { class: 'chip' }, Lx('v6.flashcards.khong_co')) : h('a', { class: 'btn sm pri', href }, Lx('v6.app.bat_dau')));
  clear(view).append(
    h('div', { class: 'card' }, h('h2', {}, Lx('v6.flashcards.ngay_300_giai_doan', { planDay: s.planDay, phase: s.phase, name_vi: L10n.name(phase.name_vi, phase.name_en) })),
      h('p', { class: 'muted small' }, Lx('v6.flashcards.trong_tam', { name_en: phase.name_en, focus: phase.focus, note: L10n.note(s.plan.note) })),
      h('div', { class: 'grid g4' },
        stat(s.due.length, Lx('v6.flashcards.tu_den_han_on')), stat(`${s.learnedToday}/${s.quota}`, Lx('v6.flashcards.tu_moi_hom_nay')), stat(s.goal, Lx('v6.flashcards.muc_tieu_ngay')), stat(s.fresh.length, Lx('v6.flashcards.tu_moi_con_lai'))),
      s.reason ? h('p', { class: 'chip', style: { background: 'var(--warn)', color: '#fff', border: 0, marginTop: '10px' } }, `⚠️ ${s.reason}`) : null),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.flashcards.lich_hoc_de_xuat_45_60')),
      h('div', { class: 'list' },
        step(Lx('v6.flashcards.10_phut'), Lx('v6.flashcards.on_tu_cu'), Lx('v6.flashcards.tu_den_han_theo_sm_2', { due: s.due.length }), '#/flashcards?set=due', !s.due.length),
        step(Lx('v6.flashcards.15_phut'), Lx('v6.flashcards.hoc_tu_moi'), Lx('v6.flashcards.tu_moi_theo_lo_trinh', { fresh: s.fresh.length }), `#/flashcards?ids=${s.fresh.join(',')}`, !s.fresh.length),
        step(Lx('v6.flashcards.10_phut'), Lx('v6.flashcards.nghe_va_phat_am'), Lx('v6.flashcards.nghe_tu_cum_tu_va_chon'), `#/listening?ids=${today.join(',')}`, !today.length),
        step(Lx('v6.flashcards.10_phut'), Lx('v6.flashcards.luyen_cau'), Lx('v6.flashcards.nghe_mau_thu_am_shadowing'), `#/speaking?ids=${today.join(',')}`, !today.length),
        step(Lx('v6.flashcards.10_15_phut'), Lx('v6.flashcards.hoi_thoai_va_kiem_tra'), Lx('v6.flashcards.bai_kiem_tra_ngan', { name_vi: L10n.name(talk.name_vi, talk.name_en) }), `#/communication?topic=${topicForTalk}`, false),
        step('', Lx('v6.flashcards.kiem_tra_ngan_10_cau'), Lx('v6.flashcards.cung_co_cac_tu_hom_nay'), `#/quiz?ids=${today.join(',')}&n=10`, today.length < 4))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.app.tu_cua_hom_nay')),
      h('div', { class: 'row' }, ...(await Vocab.words(today.slice(0, 60))).map((w) => h('a', { class: 'chip', href: `#/word/${w.id}` }, cefrChip(w.cefr), w.word))),
      today.length ? null : h('p', { class: 'muted' }, Lx('v6.flashcards.ban_da_hoan_thanh_muc_tieu'))));
}

function stat(v, label) { return h('div', { class: 'card stat' }, h('b', {}, v), h('span', {}, label)); }

