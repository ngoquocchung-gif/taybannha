import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, shuffle, toast, Lx, errText } from './util.js';
import { recognize, matchRatio } from './audio.js';

export async function renderContrast(view, params = {}, go) {
  const { lessons } = await Vocab.smart('contrast');
  if (params.l === 'mixed') {
    const items = shuffle(lessons.flatMap((x) => x.exercises.map((e) => ({ ...e, title: L10n.lessonTitle(x) })))).slice(0, 12);
    const box = h('div');
    clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, Lx('v6.contrast.luyen_xen_ke_cac_cap_de')), h('a', { class: 'btn sm', href: '#/contrast' }, Lx('v6.contrast.danh_sach'))),
      h('p', { class: 'small muted' }, Lx('v6.contrast.cac_cau_duoc_tron_tu_nhieu')), box));
    runExercises(box, items);
    return;
  }
  const l = lessons.find((x) => x.id === params.l);
  if (!l) {
    const errs = Object.values(Store.state.errors).filter((e) => e.category === 'confusion' && e.status !== 'resolved').map((e) => e.word_id);
    const flagged = new Set(lessons.filter((x) => x.word_ids.some((w) => errs.includes(w))).map((x) => x.id));
    clear(view).append(h('div', { class: 'card' }, h('h2', {}, Lx('v6.contrast.contrast_learning_cap_tu_de_nham')),
      h('p', { class: 'small muted' }, Lx('v6.contrast.moi_bai_co_khac_biet_nghia')),
      h('div', { class: 'row' }, h('a', { class: 'btn pri', href: '#/contrast?l=mixed' }, Lx('v6.contrast.luyen_xen_ke_nhieu_cap')))),
    h('div', { class: 'grid g3', style: { marginTop: '12px' } }, ...lessons.map((x) => {
      const done = new Set(Store.state.events.filter((e) => e.activity === 'contrast_choice' && e.correct && x.word_ids.includes(e.word_id)).map((e) => e.word_id)).size;
      return h('a', { class: 'card', href: `#/contrast?l=${x.id}`, style: { textDecoration: 'none', color: 'inherit' } }, h('b', {}, `${flagged.has(x.id) ? '⚠️ ' : ''}${L10n.lessonTitle(x)}`), h('div', { class: 'tiny muted' }, Lx('v6.contrast.bai_tap_da_dung_tu', { exercises: x.exercises.length, done, word_ids: x.word_ids.length })));
    })));
    return;
  }
  return lessonView(view, l, lessons, go);
}

async function lessonView(view, l, lessons, go) {
  const ex = (e) => h('div', { class: 'item' }, h('span', { class: 'chip' }, e.word), h('span', { class: 'grow' }, e.en, h('div', { class: 'tiny muted' }, L10n.lineNode(e.vi, e.en))), h('button', { class: 'btn sm', onclick: () => Pron.speak(e.en) }, '🔊'));
  const practice = h('div');
  clear(view).append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h2', {}, `⚖️ ${L10n.lessonTitle(l)}`), h('a', { class: 'btn sm', href: '#/contrast' }, Lx('v6.contrast.danh_sach'))),
    h('h3', {}, Lx('v6.contrast.1_khac_biet_ve_nghia')), h('div', { class: 'list' }, ...l.meanings.map((m) => h('div', { class: 'item' }, h('b', {}, m.word), h('span', { class: 'grow' }, L10n.noteNode(m.vi)), h('button', { class: 'btn sm', onclick: () => Pron.speak(m.word) }, '🔊')))),
    h('h3', { style: { marginTop: '10px' } }, Lx('v6.contrast.2_khac_biet_ngu_phap')), h('ul', {}, ...l.grammar.map((g) => h('li', {}, L10n.noteNode(g)))),
    h('h3', {}, Lx('v6.contrast.3_ngu_canh_su_dung')), h('ul', {}, ...l.context.map((c) => h('li', {}, L10n.noteNode(c)))),
    h('h3', {}, Lx('v6.contrast.4_cau_doi_chieu')), h('div', { class: 'list' }, ...l.examples.map(ex))),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.contrast.5_bai_tap_chon_tu')), practice),
    h('div', { class: 'card', style: { marginTop: '12px' } }, h('h3', {}, Lx('v6.contrast.6_bai_tap_noi_cau')), ...l.speaking.map((s) => speakTask(s))));
  runExercises(practice, l.exercises);
}

export function runExercises(box, items) {
  let i = 0, ok = 0;
  const show = () => {
    if (i >= items.length) { clear(box).append(h('p', {}, Lx('v6.contrast.ket_qua', { ok, items: items.length })), h('button', { class: 'btn', onclick: () => { i = 0; ok = 0; show(); } }, Lx('v6.app.lam_lai'))); return; }
    const x = items[i];
    const t0 = performance.now();
    const out = h('div');
    clear(box).append(h('div', { class: 'tiny muted' }, Lx('v6.contrast.cau', { i: i + 1, items: items.length })), h('p', { style: { fontSize: '18px' } }, x.sentence),
      h('div', { class: 'row' }, ...shuffle(x.options).map((o) => h('button', { class: 'btn', onclick: async (e) => {
        if (out.childNodes.length) return;
        const good = o.toLowerCase() === x.word.toLowerCase();
        if (good) ok++;
        e.currentTarget.classList.add(good ? 'ok' : 'bad');
        const wid = Vocab.index.find((w) => w.word.toLowerCase() === x.word.toLowerCase())?.id;
        if (wid) await Store.attempt([{ word_id: wid, activity: 'contrast_choice', correct: good, rt_ms: performance.now() - t0, answer: o, expected: x.word }]);
        out.append(h('div', { class: `card fbk ${good ? 'good' : 'bad'}`, style: { marginTop: '8px' } }, h('b', {}, good ? Lx('v6.contrast.dung') : Lx('v6.contrast.dap_an', { answer: x.answer })), h('p', { class: 'small' }, L10n.noteNode(x.explain_vi)),
          h('div', { class: 'small' }, h('button', { class: 'btn sm', onclick: () => Pron.speak(x.sentence.replace('___', x.answer)) }, '🔊'), ' ', x.sentence.replace('___', x.answer))),
          h('button', { class: 'btn pri', style: { marginTop: '8px' }, onclick: () => { i++; show(); } }, Lx('v6.contrast.tiep')));
      } }, o))), out);
  };
  show();
}

function speakTask(s) {
  const out = h('div', { class: 'small' });
  const ta = h('textarea', { rows: 2, style: { width: '100%' }, placeholder: Lx('v6.contrast.noi_hoac_go_cau_cua_ban') });
  return h('div', { class: 'item', style: { display: 'block' } }, h('p', {}, '🗣️ ', L10n.noteNode(s.prompt_vi)), ta,
    h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: async () => { try { const a = await recognize(Store.state.settings.accent === 'uk' ? 'en-GB' : 'en-US'); ta.value = a[0] || ''; } catch (e) { toast(Lx('v6.chat.hay_go_cau', { message: errText(e) })); } } }, Lx('v6.contrast.noi')),
      h('button', { class: 'btn sm', onclick: () => { clear(out).append(h('div', {}, Lx('v6.contrast.cau_mau'), h('b', {}, s.model_en), ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(s.model_en) }, '🔊')),
        ta.value.trim() ? h('div', { class: 'tiny muted' }, Lx('v6.contrast.muc_trung_voi_cau_mau_chi', { num: Math.round(matchRatio(s.model_en, ta.value).ratio * 100) })) : null); } }, Lx('v6.contrast.so_voi_cau_mau'))), out);
}
