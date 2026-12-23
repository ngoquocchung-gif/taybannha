(function () {
  'use strict';
  const EX = window.EX, PX = window.PX, esc = EX.esc, view = PX.view;
  const Lx = (k, v) => window.AppI18n.t(k, v);
  const Hx = (k, v) => esc(Lx(k, v));
  const CRIT = ['grammar', 'vocabulary', 'pronunciation', 'fluency', 'task'];
  const HARD_MAX = 150;
  let ov = null;
  let S = null;
  let rec = null;

  function teacherImg() {
    try { const T = window.AppWebView && AppWebView.teacher && AppWebView.teacher.get(); if (T && T.img && T.img.still) return T.img.still; } catch (_) {}
    return 'lily_avatar.webp';
  }

  async function home() {
    PX.screen('home', Lx('sp.title'), Lx('sp.sub'));
    PX.onBack(() => false);
    S = null; rec = null;
    view.innerHTML = '<div class="ex-load sm"><div class="ex-spin"></div></div>';
    const [o, lib] = await Promise.all([PX.api('GET', '/api/practice/overview?skill=speaking').catch(() => null), PX.libLoad()]);
    ov = o;
    if (PX.cur !== 'home') return;
    const st = (ov && ov.speaking) || { turns: 0, avg: 0, best: 0, recent: [] };
    const plan = (ov && ov.plan && ov.plan.speak) || { prep: 40, min: 30, max: 60 };
    const lv = (ov && ov.profile && ov.profile.level) || '';
    const recent = (st.recent || []).slice();
    const hist = recent.slice(0, 8).map((r) => ({
      icon: r.mode === 'picture' ? '🖼️' : '🎤', title: r.mode === 'picture' ? Lx('sp.picture') : String(r.title || Lx('sp.item')), sub: PX.ago(r.created_at) + ' · ' + PX.date(r.created_at),
      text: PX.num(r.score) + '/10', cls: PX.cls10(r.score),
    }));
    const kindIcon = (it) => (it.kind === 'picture' ? '🖼️' : '🎤');
    view.innerHTML = PX.keyBanner() +
      (lib ? PX.libResume(lib, { icon: kindIcon, cta: () => Lx('sp.speak_now'), line: (it) => (it.sub || '') + (it.level ? ' · ' + it.level : '') }) : '') +
      PX.hero({ has: st.turns > 0, value: st.avg, max: 10, label: PX.num(st.avg), sub: '/10', title: st.turns >= 5 ? Lx('sp.avg_title') : Lx('wp.beginning'),
        stats: [[st.turns, Lx('sp.turns')], [PX.num(st.best), Lx('wp.best')], [lv || '–', Lx('wp.level')]], spark: recent.map((r) => r.score).reverse(), sparkMax: 10,
        emptyTitle: Lx('sp.empty_title'), emptyText: Lx('sp.empty_text') }) +
      '<div class="px-sec"><h3>' + Hx('sp.choose') + '</h3></div>' +
      '<div class="px-modes">' +
      '<button class="px-mode" data-mode="task" style="--mk:var(--k-speak,#e0457b)"><span class="mi">🎤</span><b>' + Hx('sp.new_task') + '</b><small>' + Hx('sp.new_task_d', { level: lv || '–', prep: plan.prep, min: plan.min, max: plan.max }) + '</small><span class="mgo">' + Hx('sp.go') + '</span></button>' +
      '<button class="px-mode" data-mode="picture" style="--mk:var(--k-write,#d97706)"><span class="mi">🖼️</span><b>' + Hx('sp.picture') + '</b><small>' + Hx('sp.picture_d') + '</small><span class="mgo">' + Hx('sp.go') + '</span></button>' +
      '</div>' +
      (!window.parent.AppProduct.features.teacher ? '' : '<div class="px-sec"><h3>' + Hx('sp.deeper') + '</h3></div>' +
      '<button class="px-link" data-go="/webapp/profesor"><span class="li ava"><img class="t-ico" src="' + esc(teacherImg()) + '" alt="" width="40" height="40"></span><span class="lt"><b>' + Hx('app.lesson.gap_giao_vien') + '</b><small>' + Hx('sp.teacher_d') + '</small></span><span class="lc">›</span></button>') +
      '<details class="px-box fold"><summary>' + Hx('sp.tips_title') + '</summary><div><ul class="px-ul"><li>' + Lx('sp.tip1') + '</li><li>' + Lx('sp.tip2') + '</li><li>' + Lx('sp.tip3') + '</li><li>' + Lx('sp.tip4') + '</li></ul></div></details>' +
      (lib ? '<div class="px-sec"><h3>' + Hx('sp.yours') + '</h3><small>' + Hx('wp.n_tasks', { n: lib.length }) + '</small></div>' + PX.libList(lib, { icon: kindIcon, empty: Lx('sp.none') })
        : '<div class="px-sec"><h3>' + Hx('sp.recent') + '</h3></div>' + PX.hist(hist, Lx('sp.none_turn')));
    PX.bindKeys(view);
    EX.qsa('[data-mode]', view).forEach((b) => { b.onclick = () => start(b.dataset.mode); });
    EX.qsa('[data-go]', view).forEach((b) => { b.onclick = () => PX.openPage(b.dataset.go); });
    if (lib) PX.libBind(view, lib, {
      resume: (it) => openItem(it),
      actions: (it) => it.state === 'done'
        ? [{ label: Lx('sp.redo_this'), cls: 'pri', run: (x) => openItem(x) }, { label: Lx('sp.view_turns'), cls: 'ghost', run: (x) => review(x) }]
        : [{ label: Lx('sp.speak_this'), cls: 'pri', run: (x) => openItem(x) }],
    });
  }

  async function start(kind) {
    const pic = kind === 'picture';
    PX.screen('run', pic ? Lx('sp.picture') : Lx('sp.new_task'), Lx('sp.preparing'));
    PX.onBack(leave);
    const b = PX.busy(pic ? Lx('sp.busy_pic') : Lx('sp.busy_task'), pic ? [Lx('sp.bp1'), Lx('sp.bp2'), Lx('sp.bp3')] : [Lx('sp.bt1'), Lx('sp.bt2'), Lx('sp.bt3')]);
    try {
      const data = await PX.api('POST', '/api/practice/speaking/new', { kind });
      b.stop();
      begin(data);
    } catch (e) { b.stop(); PX.fail(e, () => start(kind), Lx('sp.back_home'), home); }
  }

  function begin(data) {
    S = { kind: data.kind === 'picture' ? 'picture' : 'task', data, tries: 0, prev: null, best: null, prepEnds: Date.now() + ((data.plan && data.plan.prep) || 40) * 1000 };
    rec = null; run();
  }

  async function openItem(it) {
    const pic = it.kind === 'picture';
    PX.screen('run', pic ? Lx('sp.picture') : Lx('sp.new_task'), Lx('wp.opening_task')); PX.onBack(leave);
    const b = PX.busy(Lx('sp.opening_t'), pic ? [Lx('wp.load_saved'), Lx('sp.load_pic')] : [Lx('wp.load_saved'), Lx('sp.bt3')], Lx('sp.no_ai_new'));
    try {
      const data = await PX.libOpen(it.id, 'redo');
      b.stop();
      begin(data);
    } catch (e) { b.stop(); PX.fail(e, () => openItem(it), Lx('sp.back_home'), home); }
  }

  async function review(it) {
    PX.screen('run', Lx('sp.title'), Lx('wp.opening_result')); PX.onBack(() => { home(); return true; });
    const b = PX.busy(Lx('wp.opening_result_t'), [Lx('sp.load_turns')], Lx('wp.moment'));
    try {
      const j = await PX.libReview(it.review_id);
      b.stop();
      reviewScreen(j, it);
    } catch (e) { b.stop(); PX.fail(e, () => review(it), Lx('sp.back_home'), home); }
  }
  function reviewScreen(j, it) {
    const pic = j.kind === 'picture', ch = j.challenge || {};
    PX.screen('result', Lx('sp.review_title'), pic ? Lx('sp.picture') : ch.title);
    PX.onBack(() => { home(); return true; });
    const task = pic
      ? '<div class="px-task"><div class="tt"><small>' + Hx('sp.picture') + ' · ' + esc(j.level) + '</small></div>' +
        (j.image_data ? '<img class="px-img" src="data:' + esc(j.image_mime || 'image/png') + ';base64,' + j.image_data + '" alt="' + Hx('sp.pic_alt_done') + '">' : '') +
        '<p class="vi" style="margin-top:6px">' + esc(j.scene_vi || j.scene_en || '') + '</p></div>'
      : '<div class="px-task"><div class="tt"><small>' + Hx('sp.task_label') + ' · ' + esc(j.level) + '</small>' + PX.spk(ch.prompt_en) + '</div><h2>' + esc(ch.title) + '</h2><p class="en">' + esc(ch.prompt_en) + '</p>' +
        (ch.prompt_vi ? '<details><summary>' + Hx('wp.see_tr') + '</summary><p class="vi">' + esc(ch.prompt_vi) + '</p></details>' : '') + '</div>';
    const n = j.turns.length;
    const turns = j.turns.map((t, k) => {
      const fb = t.feedback || {}, rows = CRIT.slice(0, 4).map((k) => [Lx('wp.c_' + k), fb[k]]).filter((x) => x[1]);
      return '<details class="px-box fold px-turn"' + (k === 0 ? ' open' : '') + '><summary><span>' + Hx('sp.turn_n', { n: n - k }) + ' <small>' + esc(PX.date(t.at)) + '</small></span><span class="ts ' + (t.score == null ? '' : PX.cls10(t.score)) + '">' + (t.score == null ? '–' : PX.num(t.score) + '/10') + '</span></summary><div>' +
        '<div class="px-lab">' + Hx('sp.you_said') + '</div><p class="px-say">' + esc(t.transcript) + '</p>' +
        (t.corrected ? '<div class="px-lab">' + Hx('sp.corrected') + ' ' + PX.spk(t.corrected) + '</div><p class="px-say px-diff">' + PX.diff(t.transcript, t.corrected) + '</p>' : '') +
        (t.natural && t.natural !== t.corrected ? '<div class="px-lab">' + Hx('sp.natural') + '</div><p class="px-say">' + esc(t.natural) + ' ' + PX.spk(t.natural) + '</p>' : '') +
        (t.retry_sentence ? '<div class="px-lab">' + Hx('sp.shadow') + ' ' + PX.spk(t.retry_sentence) + '</div><p class="px-say">' + esc(t.retry_sentence) + '</p>' : '') +
        rows.map((x) => '<p><b>' + esc(x[0]) + ':</b> ' + esc(x[1]) + '</p>').join('') +
        (t.encouragement ? '<p class="muted small">' + esc(t.encouragement) + '</p>' : '') + '</div></details>';
    }).join('');
    view.innerHTML = task + '<div class="px-sec"><h3>' + Hx('sp.turns_done') + '</h3><small>' + Hx('sp.turns_count', { n }) + '</small></div>' + turns +
      '<div class="px-bar"><button class="ex-btn ghost" id="toHome">' + Hx('wp.to_menu') + '</button><button class="ex-btn pri" id="again">' + Hx('sp.redo_this') + ' ›</button></div>' +
      '<p class="px-rv-note">' + Hx('sp.redo_note') + '</p>';
    PX.bindSay(view);
    EX.$('toHome').onclick = () => home();
    EX.$('again').onclick = () => openItem({ id: it.id, kind: it.kind });
  }

  function taskCard() {
    const d = S.data, ch = d.challenge;
    if (S.kind === 'picture') {
      const img = d.image_data ? '<img class="px-img" src="data:' + esc(d.image_mime || 'image/png') + ';base64,' + d.image_data + '" alt="' + Hx('sp.pic_alt') + '">'
        : '<div class="px-img-ph"><div><b>' + Hx('sp.imagine') + '</b>' + esc(d.scene_vi) + '<br><small class="muted">' + esc(d.image_note || '') + '</small></div></div>';
      return '<div class="px-task"><div class="tt"><small>' + Hx('sp.picture') + ' · ' + esc(d.level) + '</small></div>' + img +
        '<p class="en" lang="es">' + esc(ch.prompt_en) + '</p>' +
        '<p class="vi" style="margin-top:0">' + Hx('sp.pic_prompt') + '</p>' +
        (d.image_data ? '<details><summary>' + Hx('sp.text_desc') + '</summary><p class="vi">' + esc(d.scene_vi) + '</p></details>' : '') +
        '<div class="px-lab">' + Hx('sp.words_tap') + '</div><div class="px-chips">' + (d.vocab || []).map((v) => '<button class="px-chip" data-say="' + esc(v.word) + '">🔊 ' + esc(v.word) + ' <small>' + esc(v.meaning) + '</small></button>').join('') + '</div>' +
        '<div class="px-lab">' + Hx('sp.starters') + '</div><ul class="px-starters">' + (d.hints || []).map((h) => '<li>' + esc(h) + '</li>').join('') + '</ul></div>';
    }
    return '<div class="px-task"><div class="tt"><small>' + Hx('sp.task_label') + ' · ' + esc(d.level) + '</small>' + PX.spk(ch.prompt_en) + '</div>' +
      '<h2>' + esc(ch.title) + '</h2><p class="en">' + esc(ch.prompt_en) + '</p>' +
      (ch.prompt_vi ? '<details><summary>' + Hx('wp.see_tr') + '</summary><p class="vi">' + esc(ch.prompt_vi) + '</p></details>' : '') +
      (ch.followups && ch.followups.length ? '<div class="px-lab">' + Hx('sp.ideas') + '</div><ul class="px-ul">' + ch.followups.map((f) => '<li>' + esc(f) + '</li>').join('') + '</ul>' : '') +
      (ch.vocabulary && ch.vocabulary.length ? '<div class="px-lab">' + Hx('sp.phrases_tap') + '</div><div class="px-chips">' + ch.vocabulary.map((w) => '<button class="px-chip" data-say="' + esc(w) + '">🔊 ' + esc(w) + '</button>').join('') + '</div>' : '') +
      (ch.grammar_focus ? '<div class="px-lab">' + Hx('wp.try_grammar') + '</div><div class="px-chips"><span class="px-chip">' + esc(ch.grammar_focus) + '</span></div>' : '') + '</div>';
  }

  function run(opt) {
    opt = opt || {};
    const d = S.data, plan = d.plan || { prep: 40, min: 30, max: 60 };
    PX.screen('run', S.kind === 'picture' ? Lx('sp.picture') : Lx('sp.new_task'), S.tries ? Lx('sp.nth', { n: S.tries + 1 }) : Lx('sp.sub_run', { level: d.level, min: plan.min, max: plan.max }));
    PX.onBack(leave);
    const stage = rec ? 'review' : 'idle';
    view.innerHTML = PX.steps([Lx('sp.step_prep'), Lx('sp.step_speak'), Lx('wp.step_fb')], rec ? 1 : 0) + taskCard() + '<div id="recBox"></div>';
    PX.bindSay(view);
    drawRec(opt.stage || stage, opt.error);
  }

  function goalHtml(secs) {
    const plan = S.data.plan, top = Math.max(plan.max * 1.3, plan.min + 10);
    const l = plan.min / top * 100, r = 100 - plan.max / top * 100;
    return '<div class="px-goal" id="goal"><div class="gb"><span class="gz" style="inset-inline-start:' + l.toFixed(1) + '%;inset-inline-end:' + r.toFixed(1) + '%"></span><span class="gf" id="goalF" style="width:' + Math.min(100, secs / top * 100).toFixed(1) + '%"></span></div><small><span>' + Hx('sp.goal', { min: plan.min, max: plan.max }) + '</span><span id="goalS">' + Hx('sp.keep') + '</span></small></div>';
  }

  function drawRec(stage, error) {
    const box = EX.$('recBox'); if (!box) return;
    const plan = S.data.plan;
    if (stage === 'idle') {
      box.innerHTML = '<div class="px-rec"><div class="px-prep" id="prep"><span>⏳</span><span>' + Hx('sp.step_prep') + '</span><b id="prepT">' + PX.sec(plan.prep) + '</b><button class="ex-btn sm soft" id="prepGo">' + Hx('sp.speak_now') + '</button></div>' +
        '<button class="px-mic" id="mic" aria-label="' + Hx('sp.rec_start') + '">🎙️</button><p class="px-rec-h">' + Hx('sp.prep_hint') + '</p>' +
        (error ? '<p class="px-rec-h warnc"><b>' + esc(error) + '</b></p>' : '') + '<button class="lnk" id="typeIt">' + Hx('sp.type_instead') + '</button></div>';
      EX.$('typeIt').onclick = () => drawRec('type');
      const left = () => Math.max(0, Math.ceil((S.prepEnds - Date.now()) / 1000));
      if (left() > 0) EX.countdown(S.prepEnds, (s) => { const t = EX.$('prepT'); if (t) t.textContent = PX.sec(s); }, () => { const p = EX.$('prep'); if (p) p.innerHTML = '<span>✅</span><span>' + Hx('sp.prep_over') + '</span>'; });
      else { const p = EX.$('prep'); if (p) p.innerHTML = '<span>✅</span><span>' + Hx('sp.tap_mic') + '</span>'; }
      const early = EX.$('prepGo'); if (early) early.onclick = () => { S.prepEnds = 0; startRec(); };
      EX.$('mic').onclick = startRec;
    } else if (stage === 'type') {
      box.innerHTML = '<div class="px-ed"><textarea id="said" lang="es" rows="3" spellcheck="false" autocapitalize="sentences" placeholder="' + Hx('sp.type_ph') + '" aria-label="' + Hx('sp.type_ph') + '"></textarea></div><p class="px-rec-h">' + Hx('sp.type_note') + '</p>' +
        (error ? '<p class="px-rec-h warnc"><b>' + esc(error) + '</b></p>' : '') + '<div class="ex-row"><button class="ex-btn ghost" id="toMic">' + Hx('sp.rec_start') + '</button><button class="ex-btn pri" id="sendText">' + Hx('sp.send') + '</button></div>';
      const ta = EX.$('said'); ta.value = S.typed || ''; ta.focus();
      EX.$('toMic').onclick = () => { S.typed = ta.value; drawRec('idle'); };
      EX.$('sendText').onclick = () => { S.typed = ta.value.trim(); if (S.typed) submit(true); else ta.focus(); };
    } else if (stage === 'rec') {
      box.innerHTML = '<div class="px-rec"><button class="px-mic on" id="mic" aria-label="' + Hx('sp.rec_stop') + '">⏹</button><div class="px-rec-t" id="recT">0:00</div>' +
        '<div class="px-meter" id="meter">' + '<i></i>'.repeat(24) + '</div>' + goalHtml(0) +
        '<p class="px-rec-h">' + Hx('sp.recording') + '</p><div class="ex-row"><button class="ex-btn ghost sm" id="recCancel">' + Hx('wp.cancel') + '</button><button class="ex-btn pri" id="recDone">' + Hx('sp.done_listen') + '</button></div></div>';
    } else {
      const ok = rec.seconds >= 0.6;
      box.innerHTML = '<div class="px-rec"><div class="px-own"><b>' + Hx('sp.own', { dur: PX.sec(rec.seconds) }) + '</b><audio controls preload="metadata" src="' + rec.url + '"></audio></div>' +
        (rec.seconds < S.data.plan.min / 2 ? '<p class="px-rec-h warnc">' + Hx('sp.short', { min: S.data.plan.min, max: S.data.plan.max }) + '</p>' : '<p class="px-rec-h">' + Hx('sp.sounds_ok') + '</p>') +
        (error ? '<p class="px-rec-h warnc"><b>' + esc(error) + '</b></p>' : '') +
        '<div class="ex-row"><button class="ex-btn ghost" id="again">' + Hx('sp.rerecord') + '</button><button class="ex-btn pri" id="send"' + (ok ? '' : ' disabled') + '>' + Hx('sp.send') + '</button></div></div>';
      EX.$('again').onclick = () => { discardRec(); run(); };
      EX.$('send').onclick = submit;
    }
  }

  let R = null, starting = false;
  async function startRec() {
    if (R || starting) return;
    const box = EX.$('recBox');
    let r;
    starting = true;
    try {
      let auto = false;
      r = await PX.recorder({
        max: HARD_MAX,
        onTick: (s) => {
          const t = EX.$('recT'); if (t) t.textContent = PX.sec(s);
          const plan = S.data.plan, top = Math.max(plan.max * 1.3, plan.min + 10), f = EX.$('goalF'), gs = EX.$('goalS');
          if (f) f.style.width = Math.min(100, s / top * 100).toFixed(1) + '%';
          if (gs) gs.textContent = s < plan.min ? Lx('sp.more_secs', { n: Math.ceil(plan.min - s) }) : s <= plan.max ? Lx('wp.len_ok') : Lx('sp.can_stop');
        },
        onLevel: (v) => { const m = EX.$('meter'); if (!m) return; const bars = m.children; for (let i = 0; i < bars.length; i++) { const k = Math.max(0.08, v * (0.45 + 0.55 * Math.abs(Math.sin(i * 1.7 + Date.now() / 160)))); bars[i].style.height = Math.round(k * 34) + 'px'; } },
        onAuto: () => { if (!auto) { auto = true; finishRec(); } },
      });
    } catch (e) { if (box && box.isConnected) drawRec('idle', PX.msg(e)); return; } finally { starting = false; }
    if (!box || !box.isConnected) { r.cancel(); return; }
    R = r;
    drawRec('rec');
    EX.$('mic').onclick = finishRec; EX.$('recDone').onclick = finishRec;
    EX.$('recCancel').onclick = () => { if (R) R.cancel(); R = null; run(); };
  }
  async function finishRec() {
    if (!R) return;
    const r = R; R = null;
    const out = await r.stop(); if (!out) return;
    discardRec();
    rec = { blob: out.blob, mime: out.mime, seconds: out.seconds, url: URL.createObjectURL(out.blob) };
    run();
  }
  function discardRec() { if (rec && rec.url) { try { URL.revokeObjectURL(rec.url); } catch (_) {} } rec = null; }

  async function submit(typed) {
    if (typed !== true && !rec) return;
    const mine = rec;
    PX.screen('run', S.kind === 'picture' ? Lx('sp.picture') : Lx('sp.new_task'), Lx('wp.grading')); PX.onBack(leave);
    const b = PX.busy(Lx('sp.grading_t'), [Lx('sp.g1'), Lx('sp.g2'), Lx('sp.g3')], Lx('sp.g_note'));
    try {
      const said = typed === true ? { text: S.typed } : { audio_data: await EX.b64(mine.blob), mime: mine.mime, seconds: mine.seconds };
      const j = await PX.api('POST', '/api/practice/speaking/evaluate', Object.assign({ session_id: S.data.session_id }, said));
      S.typed = '';
      b.stop();
      S.tries++;
      result(j);
    } catch (e) {
      b.stop();
      if (e.status === 409) { discardRec(); PX.fail(e, null, Lx('sp.back_home'), home); return; }
      run({ error: PX.msg(e), stage: typed === true ? 'type' : '' });
    }
  }

  function result(r) {
    const d = S.data, prev = S.prev;
    PX.screen('result', Lx('sp.fb_title'), S.kind === 'picture' ? Lx('sp.picture') : Lx('sp.new_task'));
    PX.onBack(() => { discardRec(); home(); return true; });
    discardRec();
    const words = S.kind === 'picture' ? (d.vocab || []).map((v) => v.word) : (d.challenge.vocabulary || []);
    const used = PX.usedWords(r.transcript, words);
    const score = r.score;
    const first = r.mistakes && r.mistakes[0];
    const focus = r.next_focus || (first ? Lx('sp.watch', { why: first.why }) : '');
    const wb = r.wpm_band || {}, wpm = r.wpm;
    const paceTxt = wpm == null ? Lx('sp.pace_more') : wpm < wb.low ? Lx('sp.pace_slow', wb) : wpm > wb.high ? Lx('sp.pace_fast', wb) : Lx('sp.pace_ok', wb);
    const fb = r.feedback || {};
    const fbRows = CRIT.slice(0, 4).map((k) => [Lx('wp.c_' + k), fb[k]]).filter((x) => x[1]);
    view.innerHTML = PX.steps([Lx('sp.step_prep'), Lx('sp.step_speak'), Lx('wp.step_fb')], 3) +
      '<div class="px-res">' + EX.ring(score == null ? 0 : score, 10, PX.num(score), '/10', 112) +
      '<div class="px-res-r"><b>' + (score == null ? Lx('sp.graded') : score >= 8 ? Lx('sp.very_good') : score >= 6.5 ? Lx('wp.fairly') : score >= 5 ? Lx('wp.improving') : Lx('wp.practise')) + (r.cefr ? '<span class="px-badge">' + esc(r.cefr) + '</span>' : '') + '</b>' +
      '<small>' + esc(r.encouragement || Lx('sp.each_turn')) + '</small>' + (prev != null && score != null ? PX.delta(score, prev) : '') + '</div></div>' +
      (r.highlights && r.highlights.length ? '<div class="px-box good"><h4>' + Hx('sp.did_well') + '</h4><ul class="px-ul">' + r.highlights.map((h) => '<li>' + esc(h) + '</li>').join('') + '</ul></div>' : '') +
      (focus ? '<div class="px-box focus"><h4>' + Hx('sp.next_focus') + '</h4><p>' + esc(focus) + '</p></div>' : '') +
      (Object.keys(r.scores || {}).length ? '<div class="px-box"><h4>' + Hx('wp.crit_title') + '</h4>' + PX.crit(r.scores, CRIT.map((k) => [k, Lx('wp.c_' + k)])) + '</div>' : '') +
      (r.typed ? '' : '<div class="px-box"><h4>' + Hx('sp.pace') + '</h4><div class="px-pace"><span><b>' + r.words + '</b>' + Hx('sp.words') + '</span><span><b>' + PX.sec(r.seconds) + '</b>' + Hx('sp.duration') + '</span><span><b>' + (wpm == null ? '–' : wpm) + '</b>' + Hx('sp.wpm') + '</span></div><p class="muted small">' + esc(paceTxt) + '</p></div>') +
      '<div class="px-box"><h4>' + Hx('sp.you_said') + '</h4><p class="px-say">' + PX.markErrors(r.transcript, (r.mistakes || []).map((m) => m.said)) + '</p>' +
      (words.length ? '<div class="px-lab">' + Hx('sp.used_words', { n: used.length, total: words.length }) + '</div><div class="px-chips">' + words.map((w) => '<span class="px-chip' + (used.includes(w) ? ' used' : '') + '">' + esc(w) + '</span>').join('') + '</div>' : '') + '</div>' +
      (r.corrected ? '<div class="px-box"><h4>' + Hx('sp.corrected') + ' ' + PX.spk(r.corrected) + '</h4><p class="px-say px-diff">' + PX.diff(r.transcript, r.corrected) + '</p>' +
        (r.natural && r.natural !== r.corrected ? '<div class="px-lab">' + Hx('sp.natural') + '</div><p class="en px-say" style="margin:0">' + esc(r.natural) + ' ' + PX.spk(r.natural) + '</p>' : '') +
        '<p class="muted small">' + Hx('sp.shadow_tip') + '</p></div>' : '') +
      (r.mistakes && r.mistakes.length ? '<div class="px-box"><h4>' + Hx('sp.fix_errors') + '</h4><div class="px-mis">' + r.mistakes.map((m) => '<div class="m"><div class="fx"><s>' + esc(m.said) + '</s><span class="ar">→</span><span class="ok">' + esc(m.fix) + '</span>' + (m.impact === 'blocks_meaning' ? '<span class="tag">' + Hx('sp.affects') + '</span>' : '') + '</div>' + (m.why ? '<small>' + esc(m.why) + '</small>' : '') + '</div>').join('') + '</div>' +
        (r.memory && r.memory.recurring ? '<p class="muted small" style="margin-top:8px">' + Hx('sp.recurring') + '</p>' : '') + '</div>' : '') +
      (r.pron && r.pron.length ? '<div class="px-box"><h4>' + Hx('wp.c_pronunciation') + '</h4><div class="px-mis">' + r.pron.map((p) => '<div class="m"><div class="fx"><b>' + esc(p.word) + '</b>' + PX.spk(p.word) + '</div><small>' + esc(p.issue) + (p.tip ? ' <b>' + Hx('sp.how_fix') + '</b> ' + esc(p.tip) : '') + '</small></div>').join('') + '</div></div>' : '') +
      (fbRows.length ? '<details class="px-box fold"><summary>' + Hx('wp.detail') + '</summary><div>' + fbRows.map((x) => '<p><b>' + esc(x[0]) + ':</b> ' + esc(x[1]) + '</p>').join('') + '</div></details>' : '') +
      '<div class="px-bar"><button class="ex-btn ghost" id="again">' + Hx('sp.again') + '</button><button class="ex-btn pri" id="next">' + Hx(S.kind === 'picture' ? 'sp.new_pic' : 'wp.new_task') + ' ›</button></div>' +
      '<div class="ex-row" style="justify-content:center"><button class="lnk" id="toHome">' + Hx('sp.to_menu') + '</button></div>' +
      '<p class="ex-foot">' + Hx('sp.saved', { n: r.stats ? r.stats.turns : '', avg: r.stats ? PX.num(r.stats.avg) : '' }) + '</p>';
    PX.bindSay(view);
    S.prev = score;
    EX.$('again').onclick = () => { rec = null; S.prepEnds = 0; run(); };
    EX.$('next').onclick = () => start(S.kind);
    EX.$('toHome').onclick = () => home();
  }

  function leave() {
    if (R) { R.cancel(); R = null; run(); return true; }
    if (rec) { EX.confirm(Lx('sp.drop_t'), Lx('sp.drop_m'), Lx('sp.drop_ok'), true).then((ok) => { if (ok) { discardRec(); home(); } }); return true; }
    discardRec(); home(); return true;
  }

  window.addEventListener('app-lang', () => { if (PX.cur === 'home') home(); });
  home();
})();
