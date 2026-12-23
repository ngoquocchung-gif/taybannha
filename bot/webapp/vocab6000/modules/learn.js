import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { todaySession } from './statistics.js';
import { poolFor } from './flashcards.js';
import { getExtra } from './enrich.js';
import { Pron, Clips } from './pronunciation.js';
import { h, clear, cefrChip, norm, toast, pct, Lx } from './util.js';

const GRADES_NEW = Lx.map([['again', '@@v6.learn.chua_nho', '@@v6.learn.hoc_lai'], ['hard', '@@v6.learn.hoi_kho', '@@v6.learn.on_som'], ['good', '@@v6.learn.nho_roi', ''], ['easy', '@@v6.learn.qua_de', '@@v6.learn.on_muon']]);
const GRADES_OLD = Lx.map([['again', '@@v6.learn.quen', '@@v6.learn.hoc_lai'], ['hard', '@@v6.learn.kho', '@@v6.learn.on_som'], ['good', '@@v6.learn.nho', ''], ['easy', '@@v6.learn.de', '@@v6.learn.on_muon']]);

function ipa(w) {
  const parts = [];
  if (w.ipa_uk) parts.push(`🇬🇧 ${w.ipa_uk}`);
  if (w.ipa_us && w.ipa_us !== w.ipa_uk) parts.push(`🇺🇸 ${w.ipa_us}`);
  return parts.length ? h('div', { class: 'ipa' }, parts.join('   ')) : null;
}

function sayBtns(text) {
  return h('div', { class: 'say2' },
    h('button', { class: 'btn sm', onclick: () => Pron.speak(text, { accent: 'uk' }) }, Lx('v6.learn.anh_anh')),
    h('button', { class: 'btn sm', onclick: () => Pron.speak(text, { accent: 'us' }) }, Lx('v6.learn.anh_my')));
}

async function idsFor(params) {
  const set = params.set || 'today';
  if (params.ids) return params.ids.split(',').filter((id) => Vocab.byId.has(id));
  if (set === 'today' || set === 'new' || set === 'due') {
    if (!params.topic) {
      const s = await todaySession();
      if (set === 'due') return s.due;
      if (set === 'new') return s.fresh;
      return [...s.due, ...s.fresh];
    }
  }
  const ids = await poolFor({ set, topic: params.topic, cefr: params.cefr });
  return set === 'new' ? ids.slice(0, Number(Store.state.settings.daily_goal || 20)) : ids;
}

export async function renderLearn(view, params = {}, go) {
  const all = await idsFor(params);
  const ids = all.slice(0, Math.min(100, Number(params.n || 50)));
  const topicAudio = params.set === 'new' && params.topic ? params.topic : '';
  if (topicAudio) Clips.learn(topicAudio, ids);
  Clips.warm(ids);
  const words = await Vocab.words(ids);
  document.body.classList.add('learning');
  const exit = () => { document.body.classList.remove('learning'); if (go.back) go.back(); else go('#/dashboard'); };

  if (!words.length) {
    clear(view).append(h('div', { class: 'card empty' }, h('div', { class: 'em' }, '🎉'), h('h2', {}, Lx('v6.learn.khong_con_tu_nao_o_day')),
      h('p', { class: 'muted' }, params.set === 'due' ? Lx('v6.learn.ban_da_on_het_cac_tu') : Lx('v6.learn.ban_da_hoc_du_tu_moi')),
      h('div', { class: 'col' }, h('a', { class: 'btn pri big', href: '#/recall?src=mixed' }, Lx('v6.learn.luyen_tu_nho_lai')), h('button', { type: 'button', class: 'btn block', onclick: exit }, Lx('v6.app.quay_lai')))));
    return;
  }

  let i = 0;
  const tally = { again: 0, hard: 0, good: 0, easy: 0 };
  const head = h('div', { class: 'lhead' }, h('button', { class: 'icon-btn', 'aria-label': Lx('v6.learn.thoat'), onclick: exit }, '✕'), h('div', { class: 'bar' }, h('i', { style: { width: '0%' } })), h('span', { class: 'cnt' }, ''));
  const stage = h('div', {});
  let gradebar = null;
  const dropBar = () => { if (gradebar) { gradebar.remove(); gradebar = null; } };
  clear(view).append(head, topicAudio ? Clips.status(topicAudio) || '' : '', stage);
  L10n.ensure({ words });

  const show = () => {
    dropBar();
    head.querySelector('.bar i').style.width = `${pct(i, words.length)}%`;
    head.querySelector('.cnt').textContent = `${Math.min(i + 1, words.length)} / ${words.length}`;
    if (i >= words.length) return finish();
    const w = words[i];
    const isNew = !(Store.rec(w.id) || {}).reviews;
    const card = h('div', { class: 'lcard' });
    stage.replaceChildren(card);
    window.scrollTo(0, 0);
    if (isNew) { reveal(card, w, true, null); Pron.speak(w.word); return; }
    const input = h('input', { type: 'text', autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false', enterkeyhint: 'done', placeholder: Lx('v6.learn.go_nghia_bang'), onkeydown: (e) => { if (e.key === 'Enter') { e.preventDefault(); input.blur(); go2(); } } });
    const go2 = () => reveal(card, w, false, input.value.trim());
    card.append(h('span', { class: 'tag due kind' }, Lx('v6.learn.on_tap')), h('div', { class: 'word' }, w.word), ipa(w), sayBtns(w.word),
      h('div', { class: 'meta' }, cefrChip(w.cefr), h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—')),
      h('p', { class: 'muted small', style: { marginTop: '10px' } }, Lx('v6.learn.nho_lai_nghia_cua_tu_nay')),
      h('div', { class: 'answer' }, h('label', {}, Lx('v6.learn.go_nghia_de_tu_kiem_tra')), input),
      h('button', { class: 'btn pri big reveal-btn', onclick: go2 }, Lx('v6.learn.xem_dap_an')));
  };

  async function reveal(card, w, isNew, typed) {
    await L10n.ensure({ words: [w], notes: [w.example_context] });
    let verdict = null;
    if (typed && L10n.senses(w).length) {
      const ok = L10n.senses(w).some((t) => norm(t).split(/[;,/、，；،؛]/).some((p) => { p = p.trim(); const n = norm(typed); return p && (n === p || (n.length >= 3 && (p.includes(n) || n.includes(p)))); }));
      verdict = h('div', { class: `verdict ${ok ? 'ok' : 'no'}` }, ok ? Lx('v6.learn.dung_roi') : Lx('v6.flashcards.ban_go', { typed }));
    }
    const extra = await getExtra(w).catch(() => null);
    const exEn = w.example_en || extra?.example_en, exVi = w.example_en ? L10n.exampleTr(w) : extra?.example_vi, ctx = w.example_context ? L10n.note(w.example_context) : extra?.example_context;
    if (!card.isConnected) return;
    card.replaceChildren(
      isNew ? h('span', { class: 'tag new kind' }, Lx('v6.learn.tu_moi')) : verdict,
      h('div', { class: 'word' }, w.word), ipa(w), sayBtns(w.word),
      h('div', { class: 'meta' }, cefrChip(w.cefr), h('span', { class: 'chip' }, (w.part_of_speech || []).join(', ') || '—'), h('span', { class: 'chip' }, `${Vocab.topic(w.topic_id)?.icon || ''} `, L10n.nameNode(Vocab.topic(w.topic_id)?.name_vi, Vocab.topic(w.topic_id)?.name_en))),
      h('div', { class: 'mean' }, L10n.label(w)),
      L10n.others(w).length ? h('div', { class: 'more-mean' }, Lx('v6.app.nghia_khac'), L10n.others(w).join('; ')) : null,
      exEn ? h('div', { class: 'ex' }, h('div', { class: 'hdr' }, h('span', {}, Lx('v6.learn.vi_du')), h('button', { class: 'btn sm', onclick: () => Pron.speak(exEn) }, '🔊')), h('div', { class: 'en' }, exEn), exVi ? h('div', { class: 'vi' }, exVi) : null, ctx ? h('div', { class: 'ctx' }, Lx('v6.learn.tinh_huong', { ctx })) : null) : null,
      extra?.collocations?.length ? h('div', { class: 'extra' }, h('b', {}, Lx('v6.learn.cum_hay_gap')), extra.collocations.slice(0, 4).join(' · ')) : null,
      w.related_phrases?.length ? h('div', { class: 'extra' }, h('b', {}, Lx('v6.learn.lien_quan')), w.related_phrases.slice(0, 4).join(' · ')) : null,
      h('div', { style: { marginTop: '14px' } }, h('a', { class: 'small', href: `#/word/${w.id}`, onclick: () => { document.body.classList.remove('learning'); dropBar(); } }, Lx('v6.flashcards.xem_chi_tiet_tu'))));
    dropBar();
    gradebar = h('div', { class: 'gradebar' }, h('div', { class: 'in' }, h('div', { class: 'q' }, isNew ? Lx('v6.learn.ban_nho_tu_nay_den_dau') : Lx('v6.learn.ban_da_nho_ra_chua')),
      h('div', { class: 'gb' }, ...(isNew ? GRADES_NEW : GRADES_OLD).map(([g, label, hint]) => h('button', { class: `g-${g}`, onclick: async (e) => {
        e.currentTarget.disabled = true;
        try {
          await Store.review(w.id, g);
          if (Store.mode === 'server') Store.bumpDaily({ new_count: isNew ? 1 : 0, review_count: isNew ? 0 : 1, correct: g === 'again' ? 0 : 1, wrong: g === 'again' ? 1 : 0 });
          tally[g]++; i++; show();
        } catch (err) { toast(err.message || String(err)); e.currentTarget.disabled = false; }
      } }, label, hint ? h('small', {}, hint) : null)))));
    document.body.append(gradebar);
  }

  function finish() {
    dropBar();
    document.body.classList.remove('learning');
    const remembered = tally.good + tally.easy;
    const more = all.length > ids.length;
    stage.replaceChildren(h('div', { class: 'card donebox' }, h('div', { class: 'em' }, '🎉'), h('h2', {}, Lx('v6.learn.hoan_thanh')),
      h('p', {}, Lx('v6.learn.ban_vua_hoc_tu_nho_tot', { words: words.length, remembered })),
      h('div', { class: 'sumrow' }, h('span', { class: 'chip' }, Lx('v6.learn.quen_2', { again: tally.again })), h('span', { class: 'chip' }, Lx('v6.learn.kho_2', { hard: tally.hard })), h('span', { class: 'chip' }, Lx('v6.learn.nho_2', { good: tally.good })), h('span', { class: 'chip' }, Lx('v6.learn.de_2', { easy: tally.easy }))),
      h('div', { class: 'col' },
        words.length >= 4 ? h('a', { class: 'btn pri big', href: `#/quiz?ids=${ids.join(',')}&n=${Math.min(10, ids.length)}&start=1` }, Lx('v6.learn.kiem_tra_nhanh_cac_tu_vua')) : null,
        more ? h('button', { type: 'button', class: 'btn block', onclick: () => (go.replace ? go.replace : go)(`#/learn?${new URLSearchParams({ ...params, r: Date.now() })}`) }, Lx('v6.learn.hoc_tiep')) : null,
        h('button', { type: 'button', class: 'btn block', onclick: exit }, Lx('v6.app.quay_lai')))));
    head.querySelector('.bar i').style.width = '100%';
  }

  show();
}

export function leaveLearn() {
  document.body.classList.remove('learning');
  document.querySelectorAll('.gradebar').forEach((x) => x.remove());
}
