import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { h, clear, norm, sample, Lx, errText } from './util.js';

const SR = window.SpeechRecognition || window.webkitSpeechRecognition;

export const Recorder = {
  supported() { return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia && window.MediaRecorder); },
  opening: null,
  active: null,
  start() {
    if (!this.opening) this.opening = this.open().then((r) => { this.active = r; return r; }).finally(() => { this.opening = null; });
    return this.opening;
  },
  async open() {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const chunks = [];
    const rec = new MediaRecorder(stream);
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const done = new Promise((res) => { rec.onstop = () => { stream.getTracks().forEach((t) => t.stop()); res(new Blob(chunks, { type: rec.mimeType || 'audio/webm' })); }; });
    rec.start();
    return { stop: () => { if (rec.state !== 'inactive') rec.stop(); return done; } };
  },
};
window.addEventListener('hashchange', () => { if (Recorder.active) Recorder.active.stop(); });

function similarity(a, b) {
  const A = norm(a).replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
  const B = norm(b).replace(/[^a-z0-9' ]/g, ' ').split(/\s+/).filter(Boolean);
  if (!A.length) return 0;
  const bag = new Map(); B.forEach((w) => bag.set(w, (bag.get(w) || 0) + 1));
  let hit = 0; A.forEach((w) => { if (bag.get(w)) { hit++; bag.set(w, bag.get(w) - 1); } });
  return Math.round((100 * hit) / A.length);
}

export function practiceBox(target, { vi = '', mode = 'repeat', question = null, onAssess } = {}) {
  const box = h('div', { class: 'card col' });
  const audioEl = h('audio', { controls: true, hidden: true, style: { width: '100%' } });
  const status = h('div', { class: 'small muted' });
  const srOut = h('div', { class: 'small' });
  let current = null;
  const recBtn = h('button', { class: 'btn', disabled: !Recorder.supported() }, Lx('v6.speaking.thu_am'));
  const stopRec = async () => { if (!current) return; const blob = await current.stop(); current = null; recBtn.textContent = Lx('v6.speaking.thu_am_lai'); status.textContent = Lx('v6.speaking.da_thu_xong_nghe_lai_de'); audioEl.src = URL.createObjectURL(blob); audioEl.hidden = false; };
  recBtn.onclick = async () => {
    if (current) { await stopRec(); return; }
    try { current = await Recorder.start(); recBtn.textContent = Lx('v6.conversation.dung_thu'); status.replaceChildren(h('span', { class: 'rec' }), Lx('v6.speaking.dang_thu_am')); } catch (e) { status.textContent = Lx('v6.speaking.khong_truy_cap_duoc_micro') + errText(e); }
  };
  const shadow = async () => {
    if (!Recorder.supported()) { status.textContent = Lx('v6.speaking.thiet_bi_khong_ho_tro_thu'); return; }
    status.textContent = Lx('v6.speaking.nghe_cau_mau');
    await Pron.speakAsync(target);
    try { current = await Recorder.start(); } catch (e) { status.textContent = Lx('v6.speaking.khong_truy_cap_duoc_micro') + errText(e); return; }
    status.replaceChildren(h('span', { class: 'rec' }), Lx('v6.speaking.noi_lap_lai_ngay_bay_gio'));
    recBtn.textContent = Lx('v6.conversation.dung_thu');
    const ms = Math.min(15000, Math.max(2500, target.split(' ').length * 650));
    setTimeout(stopRec, ms);
  };
  const recognize = () => {
    if (!SR) return;
    const r = new SR(); r.lang = (Store.state.settings.accent === 'uk') ? 'en-GB' : 'en-US'; r.interimResults = false; r.maxAlternatives = 1;
    status.textContent = Lx('v6.speaking.dang_nghe_de_nhan_dang_dung');
    r.onresult = (e) => { const said = e.results[0][0].transcript; const sim = mode === 'answer' ? null : similarity(target, said); srOut.replaceChildren(h('div', {}, Lx('v6.speaking.trinh_duyet_nghe_duoc', { said })), sim === null ? null : h('div', {}, Lx('v6.speaking.muc_khop_tu_voi_cau_mau', { sim }))); status.textContent = ''; };
    r.onerror = (e) => { status.textContent = Lx('v6.speaking.nhan_dang_loi') + e.error; };
    r.start();
  };
  const show = mode === 'answer' ? h('div', { class: 'small', hidden: true }, Lx('v6.speaking.cau_tra_loi_mau', { target }), h('br'), h('span', { class: 'muted' }, vi)) : null;
  box.append(
    question ? h('div', {}, h('b', {}, Lx('v6.speaking.cau_hoi')), question.en, h('div', { class: 'small muted' }, question.vi)) : h('div', { style: { fontSize: '20px', fontWeight: 700 } }, target),
    mode !== 'answer' && vi ? h('div', { class: 'muted small' }, vi) : null,
    h('div', { class: 'row' },
      h('button', { class: 'btn', onclick: () => Pron.speak(question ? question.en : target) }, question ? Lx('v6.speaking.nghe_cau_hoi') : Lx('v6.pronlab.nghe_mau')),
      h('button', { class: 'btn', onclick: () => Pron.speak(question ? question.en : target, { rate: 0.75 }) }, Lx('v6.quiz.cham')),
      recBtn,
      mode !== 'answer' ? h('button', { class: 'btn', onclick: shadow, disabled: !Recorder.supported() }, Lx('v6.speaking.shadowing')) : null,
      SR ? h('button', { class: 'btn', onclick: recognize }, Lx('v6.speaking.nhan_dang_giong_noi')) : null,
      show ? h('button', { class: 'btn', onclick: () => { show.hidden = false; } }, Lx('v6.speaking.xem_cau_tra_loi_mau')) : null),
    status, audioEl, srOut, show,
    h('div', { class: 'row' }, h('span', { class: 'small muted' }, Lx('v6.speaking.tu_danh_gia')),
      h('button', { class: 'btn sm ok', onclick: () => { Store.pushSkill('speaking', true); onAssess && onAssess(true); status.textContent = Lx('v6.speaking.da_ghi_nhan_noi_tot'); } }, Lx('v6.speaking.toi_noi_tot')),
      h('button', { class: 'btn sm warn', onclick: () => { Store.pushSkill('speaking', false); onAssess && onAssess(false); status.textContent = Lx('v6.speaking.da_ghi_nhan_can_luyen_them'); } }, Lx('v6.speaking.can_luyen_them'))),
    h('div', { class: 'tiny muted' }, SR
      ? Lx('v6.speaking.luu_y_nhan_dang_giong_noi')
      : Lx('v6.speaking.trinh_duyet_nay_khong_co_nhan')),
    Recorder.supported() ? null : h('div', { class: 'tiny', style: { color: 'var(--bad)' } }, Lx('v6.speaking.thiet_bi_trinh_duyet_khong_ho')));
  return box;
}

export async function renderSpeaking(view, params, go) {
  const tid = params.topic || (params.ids ? Vocab.byId.get(params.ids.split(',')[0])?.topic_id : null) || 'T01';
  const tab = params.tab || 'repeat';
  const tabs = { repeat: Lx('v6.speaking.noi_theo_cau_mau'), shadow: Lx('v6.plisten.shadowing'), answer: Lx('v6.plisten.tra_loi_cau_hoi'), roleplay: Lx('v6.speaking.hoi_thoai_theo_vai'), words: Lx('v6.speaking.tu_hom_nay') };
  const head = h('div', { class: 'card' }, h('h2', {}, Lx('v6.speaking.speaking_lab')),
    h('div', { class: 'row' }, h('select', { onchange: (e) => go(`#/speaking?topic=${e.target.value}&tab=${tab}`) }, ...Vocab.topics.topics.map((t) => h('option', { value: t.id, selected: t.id === tid }, `${t.num}. ${L10n.name(t.name_vi, t.name_en)}`)))),
    h('div', { class: 'tabs', style: { marginTop: '8px' } }, ...Object.entries(tabs).map(([k, v]) => h('button', { class: k === tab ? 'on' : '', onclick: () => go(`#/speaking?topic=${tid}&tab=${k}${params.ids ? '&ids=' + params.ids : ''}`) }, v))),
    h('div', { class: 'tiny muted' }, Pron.label(Store.state.settings.accent)));
  const stage = h('div', { class: 'col', style: { marginTop: '12px' } });
  clear(view).append(head, stage);
  const ex = await Vocab.expressions(tid);
  if (tab === 'repeat' || tab === 'shadow') {
    let i = 0;
    const list = ex.phrases;
    const draw = () => { clear(stage).append(practiceBox(list[i].en, { vi: L10n.lineNode(list[i].vi, list[i].en), mode: tab }), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { i = (i - 1 + list.length) % list.length; draw(); } }, Lx('v6.speaking.cau_truoc')), h('span', { class: 'small muted' }, `${i + 1}/${list.length}`), h('button', { class: 'btn pri', onclick: () => { i = (i + 1) % list.length; draw(); } }, Lx('v6.quiz.cau_tiep')))); };
    draw();
  } else if (tab === 'answer') {
    let i = 0;
    const draw = () => { const q = ex.qa[i]; clear(stage).append(practiceBox(q.a, { vi: L10n.lineNode(q.a_vi, q.a), mode: 'answer', question: { en: q.q, vi: L10n.lineNode(q.q_vi, q.q) } }), h('div', { class: 'row' }, h('span', { class: 'small muted' }, `${i + 1}/${ex.qa.length}`), h('button', { class: 'btn pri', onclick: () => { i = (i + 1) % ex.qa.length; draw(); } }, Lx('v6.speaking.cau_hoi_tiep')))); };
    draw();
  } else if (tab === 'roleplay') {
    stage.append(h('div', { class: 'card' }, h('p', {}, Lx('v6.speaking.chon_mot_hoi_thoai_de_luyen')),
      h('div', { class: 'list' }, ...(await Vocab.dialogues(tid)).map((d) => h('div', { class: 'item' }, h('div', { class: 'grow' }, h('b', {}, d.title), h('div', { class: 'small muted' }, L10n.lineNode(d.title_vi, d.title))), h('a', { class: 'btn sm pri', href: `#/communication?topic=${tid}&tab=dialogues&roleplay=${d.id}` }, Lx('v6.speaking.dong_vai')))))));
  } else {
    const ids = params.ids ? params.ids.split(',') : (await Vocab.topicWords(tid)).slice(0, 20).map((w) => w.id);
    const words = (await Vocab.words(ids)).filter((w) => w.example_en || (w.speaking_examples || []).length);
    if (!words.length) { stage.append(h('div', { class: 'card' }, Lx('v6.speaking.cac_tu_nay_chua_co_cau'))); return; }
    const picked = sample(words, Math.min(8, words.length));
    const own = picked.filter((w) => !w.example_en).map((w) => w.speaking_examples[0]);
    await L10n.ensure({ words: picked, lines: own.map((x) => [x.vi, x.en]) });
    for (const w of picked) {
      const s = w.example_en ? { en: w.example_en, vi: L10n.exampleTr(w) } : { en: w.speaking_examples[0].en, vi: L10n.line(w.speaking_examples[0].vi, w.speaking_examples[0].en) };
      stage.append(practiceBox(s.en, { vi: [`${w.word}: ${L10n.label(w)}`, s.vi].filter(Boolean).join(' · ') }));
    }
  }
}
