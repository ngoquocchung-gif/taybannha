import { Vocab } from './vocabulary.js';
import { L10n } from './l10n.js';
import { Store } from './storage.js';
import { Pron } from './pronunciation.js';
import { practiceBox, Recorder } from './speaking.js';
import { h, clear, shuffle, pct, Lx } from './util.js';

const TABS = Lx.map({ phrases: '@@v6.conversation.20_mau_cau', qa: '@@v6.conversation.hoi_dap', dialogues: '@@v6.conversation.5_hoi_thoai', situations: '@@v6.conversation.tinh_huong_thuc_hanh', test: '@@v6.conversation.bai_kiem_tra_giao_tiep' });

export async function renderCommunication(view, params, go) {
  const tid = params.topic || 'T01';
  const tab = params.tab || 'phrases';
  const t = Vocab.topic(tid);
  const ex = await Vocab.expressions(tid);
  const dialogues = await Vocab.dialogues(tid);
  const showVi = { v: true };
  const head = h('div', { class: 'card' }, h('h2', {}, Lx('v6.conversation.communication_practice', { icon: t.icon, name_vi: L10n.name(t.name_vi, t.name_en) })), h('div', { class: 'muted small' }, t.name_en),
    h('div', { class: 'row', style: { marginTop: '8px' } },
      h('select', { onchange: (e) => go(`#/communication?topic=${e.target.value}&tab=${tab}`), 'aria-label': Lx('v6.app.chu_de') }, ...Vocab.topics.topics.map((x) => h('option', { value: x.id, selected: x.id === tid }, `${x.num}. ${L10n.name(x.name_vi, x.name_en)}`))),
      h('label', { class: 'chip' }, h('input', { type: 'checkbox', checked: true, onchange: (e) => { showVi.v = e.target.checked; view.querySelectorAll('.vi').forEach((el) => { el.hidden = !showVi.v; }); } }), Lx('v6.conversation.hien_ban_dich'))),
    h('div', { class: 'tabs', style: { marginTop: '8px' } }, ...Object.entries(TABS).map(([k, v]) => h('button', { class: k === tab ? 'on' : '', onclick: () => go(`#/communication?topic=${tid}&tab=${k}`) }, v))));
  const stage = h('div', { style: { marginTop: '12px' } });
  clear(view).append(head, stage);

  if (tab === 'phrases') {
    stage.append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', {}, Lx('v6.conversation.mau_cau_giao_tiep')), h('a', { class: 'btn sm', href: `#/speaking?topic=${tid}&tab=repeat` }, Lx('v6.conversation.luyen_noi_cac_cau_nay'))),
      h('div', { class: 'list' }, ...ex.phrases.map((p, i) => h('div', { class: 'item' }, h('b', {}, i + 1), h('div', { class: 'grow' }, h('div', {}, p.en), h('div', { class: 'small muted vi' }, L10n.lineNode(p.vi, p.en))),
        h('button', { class: 'btn sm', onclick: () => Pron.speak(p.en, { accent: 'uk' }) }, '🇬🇧'), h('button', { class: 'btn sm', onclick: () => Pron.speak(p.en, { accent: 'us' }) }, '🇺🇸'))))));
  } else if (tab === 'qa') {
    stage.append(h('div', { class: 'card' }, h('div', { class: 'row between' }, h('h3', {}, Lx('v6.conversation.10_cau_hoi_thuong_gap_cau')), h('a', { class: 'btn sm', href: `#/speaking?topic=${tid}&tab=answer` }, Lx('v6.conversation.luyen_tra_loi'))),
      h('div', { class: 'list' }, ...ex.qa.map((q) => {
        const ans = h('div', { hidden: true }, h('div', {}, '↳ ', q.a, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(q.a) }, '🔊')), h('div', { class: 'small muted vi' }, L10n.lineNode(q.a_vi, q.a)));
        return h('div', { class: 'item' }, h('div', { class: 'grow' }, h('div', { class: 'w' }, q.q, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(q.q) }, '🔊')), h('div', { class: 'small muted vi' }, L10n.lineNode(q.q_vi, q.q)), ans),
          h('button', { class: 'btn sm', onclick: () => { ans.hidden = !ans.hidden; } }, Lx('v6.conversation.tra_loi')));
      }))));
  } else if (tab === 'dialogues') {
    if (params.roleplay) { await roleplay(stage, dialogues.find((d) => d.id === params.roleplay) || dialogues[0], () => go(`#/communication?topic=${tid}&tab=dialogues`)); return; }
    for (const d of dialogues) {
      const playAll = async () => { const sp = [...new Set(d.lines.map((l) => l.speaker))]; for (const l of d.lines) { await Pron.speakAsync(l.en, { accent: sp.indexOf(l.speaker) % 2 ? 'uk' : 'us' }); } };
      stage.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('div', { class: 'row between' }, h('div', {}, h('h3', { style: { margin: 0 } }, d.title), h('div', { class: 'small muted' }, L10n.lineNode(d.title_vi, d.title))),
        h('div', { class: 'row' }, h('button', { class: 'btn sm', onclick: playAll }, Lx('v6.conversation.nghe_ca_bai')), h('button', { class: 'btn sm', onclick: () => Pron.stop() }, '⏹'), h('a', { class: 'btn sm pri', href: `#/communication?topic=${tid}&tab=dialogues&roleplay=${d.id}` }, Lx('v6.conversation.dong_vai')))),
        h('div', { class: 'dlg', style: { marginTop: '8px' } }, ...d.lines.map((l) => h('div', { class: 'line' }, h('b', {}, l.speaker), l.en, ' ', h('button', { class: 'btn sm', onclick: () => Pron.speak(l.en) }, '🔊'), h('div', { class: 'small muted vi' }, L10n.lineNode(l.vi, l.en)))))));
    }
  } else if (tab === 'situations') {
    for (const s of ex.situations) {
      const fb = h('div', {});
      const opts = shuffle([s.correct, ...s.wrong]).map((o) => h('button', { class: 'opt', onclick: () => {
        if (opts.some((b) => b.disabled)) return;
        opts.forEach((b) => { b.disabled = true; if (b.textContent === s.correct) b.classList.add('right'); });
        const ok = o === s.correct; if (!ok) opts.find((b) => b.textContent === o).classList.add('wrong');
        Store.pushSkill('speaking', ok);
        fb.append(h('p', { class: 'small' }, ok ? '✓ ' : '✗ ', L10n.noteNode(s.explanation_vi)), h('button', { class: 'btn sm', onclick: () => Pron.speak(s.correct) }, Lx('v6.conversation.nghe_cau_dung')));
      } }, o));
      stage.append(h('div', { class: 'card', style: { marginBottom: '12px' } }, h('h3', {}, '🧭 ', s.prompt), ...opts, fb));
    }
  } else if (tab === 'test') {
    const items = ex.test.items;
    let i = 0; const answers = [];
    const box = h('div', { class: 'card' });
    stage.append(box);
    const draw = () => {
      clear(box);
      if (i >= items.length) {
        const c = answers.filter(Boolean).length;
        Store.saveQuiz('communication', tid, answers.map((ok) => ({ correct: ok, skill: 'speaking' })));
        box.append(h('h3', {}, Lx('v6.conversation.ket_qua', { c, items: items.length, c2: pct(c, items.length) })), h('p', {}, c >= items.length * 0.8 ? Lx('v6.conversation.ban_da_san_sang_giao_tiep') : Lx('v6.conversation.hay_on_lai_phan_hoi_thoai')),
          h('div', { class: 'row' }, h('button', { class: 'btn pri', onclick: () => { i = 0; answers.length = 0; draw(); } }, Lx('v6.app.lam_lai')), h('a', { class: 'btn', href: `#/communication?topic=${tid}&tab=dialogues` }, Lx('v6.conversation.on_hoi_thoai'))));
        return;
      }
      const it = items[i];
      const fb = h('div', {});
      const next = h('button', { class: 'btn pri', hidden: true, onclick: () => { i++; draw(); } }, Lx('v6.contrast.tiep'));
      box.append(h('div', { class: 'small muted' }, Lx('v6.contrast.cau', { i: i + 1, items: items.length })), h('h3', {}, it.type === 'dialogue_completion' ? Lx('v6.conversation.chon_cau_noi_tiep_theo') : it.prompt));
      if (it.context) box.append(h('div', { class: 'dlg' }, ...it.context.map((l) => h('div', { class: 'line' }, l)), h('div', { class: 'line me' }, h('b', {}, it.speaker), '…')));
      const opts = it.options.map((o) => h('button', { class: 'opt', onclick: () => {
        if (opts.some((b) => b.disabled)) return;
        opts.forEach((b) => { b.disabled = true; if (b.textContent === it.answer) b.classList.add('right'); });
        const ok = o === it.answer; if (!ok) opts.find((b) => b.textContent === o).classList.add('wrong');
        answers.push(ok); fb.append(h('p', { class: 'small' }, L10n.noteNode(it.explanation_vi))); next.hidden = false;
      } }, o));
      box.append(...opts, fb, next);
    };
    draw();
  }
  if (!showVi.v) view.querySelectorAll('.vi').forEach((el) => { el.hidden = true; });
}

async function roleplay(stage, d, back) {
  const speakers = [...new Set(d.lines.map((l) => l.speaker))];
  let role = null, i = 0, rec = null;
  await L10n.ensure({ lines: d.lines.map((l) => [l.vi, l.en]) });
  const box = h('div', { class: 'card' });
  stage.append(box);
  const pick = () => {
    clear(box).append(h('h3', {}, Lx('v6.conversation.dong_vai_2', { title: d.title })), h('p', { class: 'muted' }, L10n.lineNode(d.title_vi, d.title)), h('p', {}, Lx('v6.conversation.ban_muon_dong_vai_nao')),
      h('div', { class: 'row' }, ...speakers.map((s) => h('button', { class: 'btn pri', onclick: () => { role = s; i = 0; step(); } }, s))), h('button', { class: 'btn', style: { marginTop: '8px' }, onclick: back }, Lx('v6.conversation.quay_lai')));
  };
  const log = h('div', { class: 'dlg' });
  const step = async () => {
    if (i === 0) clear(box).append(h('h3', {}, Lx('v6.conversation.ban_la', { role })), log, h('div', { id: 'rp-ctl' }));
    const ctl = box.querySelector('#rp-ctl');
    clear(ctl);
    if (i >= d.lines.length) {
      ctl.append(h('p', {}, Lx('v6.conversation.hoan_thanh_hoi_thoai')), h('div', { class: 'row' }, h('button', { class: 'btn', onclick: () => { clear(log); pick(); } }, Lx('v6.conversation.doi_vai_lam_lai')), h('button', { class: 'btn', onclick: back }, Lx('v6.conversation.danh_sach_hoi_thoai'))));
      Store.pushSkill('speaking', true);
      return;
    }
    const l = d.lines[i];
    if (l.speaker !== role) {
      log.append(h('div', { class: 'line' }, h('b', {}, l.speaker), l.en, h('div', { class: 'tiny muted vi' }, L10n.line(l.vi, l.en))));
      await Pron.speakAsync(l.en);
      i++; step();
    } else {
      const hint = h('div', { class: 'small muted', hidden: !!L10n.line(l.vi, l.en) }, l.en);
      ctl.append(h('p', {}, h('b', {}, Lx('v6.conversation.den_luot_ban')), L10n.line(l.vi, l.en)), hint,
        h('div', { class: 'row' },
          h('button', { class: 'btn', onclick: () => { hint.hidden = false; } }, Lx('v6.conversation.goi_y_cau_tieng_anh')),
          Recorder.supported() ? h('button', { class: 'btn', onclick: async (e) => {
            if (rec) { const blob = await rec.stop(); rec = null; e.target.textContent = Lx('v6.conversation.thu_am_cau_noi'); ctl.append(h('audio', { controls: true, src: URL.createObjectURL(blob) })); return; }
            try { rec = await Recorder.start(); e.target.textContent = Lx('v6.conversation.dung_thu'); } catch (err) { ctl.append(h('p', { class: 'small' }, Lx('v6.conversation.khong_truy_cap_duoc_micro'))); }
          } }, Lx('v6.conversation.thu_am_cau_noi')) : null,
          h('button', { class: 'btn pri', onclick: () => { if (rec) { rec.stop(); rec = null; } log.append(h('div', { class: 'line me' }, h('b', {}, Lx('v6.conversation.ban', { role })), l.en)); i++; step(); } }, Lx('v6.conversation.toi_da_noi_xong'))));
    }
  };
  pick();
}

export { practiceBox };
