(function () {
  'use strict';
  const EX = window.EX, PX = window.PX, esc = EX.esc, view = PX.view;
  const LETTERS = ['A', 'B', 'C', 'D'];
  const TOPICS = [
    ['vocab', '🧠', 'var(--k-vocab,#0e9f6e)'],
    ['grammar', '📖', 'var(--k-grammar,#9d2449)'],
    ['listening', '🎧', 'var(--k-listen,#0e8fb3)'],
    ['mixed', '🎯', 'var(--k-quiz,#7c3aed)'],
  ];
  const Lx = (k, v) => window.AppI18n.t(k, v);
  const Hx = (k, v) => esc(Lx(k, v));
  let ov = null, count = 10;
  let Q = null;
  const topicName = () => Lx('qz.' + Q.topic);

  async function home() {
    PX.screen('home', Lx('qz.title'), Lx('qz.sub'));
    PX.onBack(() => false);
    Q = null;
    view.innerHTML = '<div class="ex-load sm"><div class="ex-spin"></div></div>';
    const [o, lib] = await Promise.all([PX.api('GET', '/api/practice/overview?skill=quiz').catch(() => null), PX.libLoad()]);
    ov = o;
    if (PX.cur !== 'home') return;
    (lib || []).forEach((it) => { it.title = Lx('qz.' + it.kind); it.sub = it.sub.replace(/^(\d+)[^·]*/, (_, n) => Lx('qz.n_q', { n }) + ' '); });
    const st = (ov && ov.quiz) || { rounds: 0, avg: 0, best: 0, recent: [] };
    const lv = (ov && ov.profile && ov.profile.level) || '';
    const recent = st.recent || [];
    const hist = recent.slice(0, 8).map((r) => ({ icon: '📝', title: Lx('qz.item'), sub: PX.ago(r.created_at) + ' · ' + PX.date(r.created_at), text: Math.round(r.score) + '%', cls: PX.cls100(r.score) }));
    const topicIcon = (it) => (TOPICS.find((t) => t[0] === it.kind) || [0, '📝'])[1];
    view.innerHTML = PX.keyBanner() +
      (lib ? PX.libResume(lib, { icon: topicIcon, cta: () => Lx('qz.resume'), line: (it) => Lx('qz.done_n', { i: it.progress ? it.progress.i : 0, total: it.progress ? it.progress.n : 0, level: it.level }) }) : '') +
      PX.hero({ has: st.rounds > 0, value: st.avg, max: 100, label: Math.round(st.avg) + '%', sub: Lx('wp.avg'), title: st.rounds >= 5 ? Lx('qz.your_results') : Lx('wp.beginning'),
        stats: [[st.rounds, Lx('qz.rounds')], [Math.round(st.best) + '%', Lx('wp.best')], [lv || '–', Lx('wp.level')]], spark: recent.map((r) => r.score).reverse(), sparkMax: 100,
        emptyTitle: Lx('qz.first'), emptyText: Lx('qz.first_d') }) +
      '<div class="px-sec"><h3>' + Hx('qz.count') + '</h3></div>' +
      '<div class="px-pick" id="cnt">' + [5, 10, 15].map((n) => '<button data-n="' + n + '" class="' + (n === count ? 'on' : '') + '">' + Hx('qz.n_q', { n }) + '</button>').join('') + '</div>' +
      '<div class="px-sec"><h3>' + Hx('qz.pick_topic') + '</h3><small>' + Hx('qz.level_is', { level: lv || Lx('qz.yours') }) + '</small></div>' +
      '<div class="px-modes">' + TOPICS.map((t) => '<button class="px-mode" data-t="' + t[0] + '" style="--mk:' + t[2] + '"><span class="mi">' + t[1] + '</span><b>' + Hx('qz.' + t[0]) + '</b><small>' + Hx('qz.' + t[0] + '_d') + '</small><span class="mgo">' + Hx('qz.start') + '</span></button>').join('') + '</div>' +
      '<details class="px-box fold"><summary>' + Hx('qz.tips') + '</summary><div><ul class="px-ul"><li>' + Lx('qz.tip1') + '</li><li>' + Lx('qz.tip2') + '</li><li>' + Hx('qz.tip3', { level: lv || Lx('qz.yours') }) + '</li></ul></div></details>' +
      (lib ? '<div class="px-sec"><h3>' + Hx('qz.mine') + '</h3><small>' + Hx('qz.sets', { n: lib.length }) + '</small></div>' + PX.libList(lib, { icon: topicIcon, empty: Lx('qz.mine_empty') })
        : '<div class="px-sec"><h3>' + Hx('qz.recent') + '</h3></div>' + PX.hist(hist, Lx('qz.recent_empty')));
    PX.bindKeys(view);
    if (lib) PX.libBind(view, lib, {
      resume: (it) => openItem(it, 'resume'),
      actions: (it) => it.state === 'done'
        ? [{ label: Lx('qz.redo_set'), cls: 'pri', run: (x) => openItem(x, 'redo') }, { label: Lx('wp.view_result'), cls: 'ghost', run: (x) => review(x) }]
        : [{ label: Lx('qz.resume_btn'), cls: 'pri', run: (x) => openItem(x, 'resume') }, { label: Lx('qz.restart'), cls: 'ghost', run: (x) => openItem(x, 'redo') }, it.review_id ? { label: Lx('wp.view_last'), cls: 'ghost', run: (x) => review(x) } : null],
    });
    EX.qsa('[data-n]', view).forEach((b) => { b.onclick = () => { count = Number(b.dataset.n); EX.qsa('[data-n]', view).forEach((x) => x.classList.toggle('on', x === b)); }; });
    EX.qsa('[data-t]', view).forEach((b) => { b.onclick = () => start(b.dataset.t); });
  }

  async function start(topic) {
    PX.screen('run', Lx('qz.title'), Lx('qz.preparing')); PX.onBack(leave);
    const b = PX.busy(Lx('qz.preparing_t'), [Lx('qz.step_pick'), Lx('qz.step_more')], Lx('qz.prep_note'));
    try {
      const j = await PX.api('POST', '/api/practice/quiz/start', { topic, count });
      b.stop();
      begin(j);
    } catch (e) { b.stop(); PX.fail(e, () => start(topic), Lx('qz.home_btn'), home); }
  }

  function begin(j) {
    const picks = (j.picks || []).slice(), qs = j.questions;
    let streak = 0, best = 0;
    picks.forEach((p, n) => { streak = p === qs[n].answer ? streak + 1 : 0; best = Math.max(best, streak); });
    Q = { setId: j.set_id, topic: j.topic, label: j.label, level: j.level, questions: qs, i: Math.min(picks.length, qs.length - 1), picks, streak, best, t0: Date.now(), retry: false, review: null, resumed: picks.length > 0 };
    if (picks.length >= qs.length) result(); else question();
  }

  async function openItem(it, mode) {
    PX.screen('run', Lx('qz.title'), Lx('qz.opening')); PX.onBack(leave);
    const b = PX.busy(Lx('qz.opening_t'), [Lx('qz.step_load')], Lx('qz.open_note'));
    try {
      const j = await PX.libOpen(it.id, mode);
      b.stop();
      begin(j);
    } catch (e) { b.stop(); PX.fail(e, () => openItem(it, mode), Lx('qz.home_btn'), home); }
  }

  async function review(it) {
    PX.screen('run', Lx('qz.title'), Lx('wp.opening_result')); PX.onBack(() => { home(); return true; });
    const b = PX.busy(Lx('wp.opening_result_t'), [Lx('qz.step_done')], Lx('wp.moment'));
    try {
      const j = await PX.libReview(it.review_id);
      b.stop();
      Q = { setId: it.review_id, topic: j.topic, label: j.label, level: j.level, questions: j.questions.map((x) => ({ question: x.question, options: x.options, answer: x.answer, explanation: x.explanation })),
        i: 0, picks: j.questions.map((x) => x.pick), streak: 0, best: 0, t0: Date.now(), retry: false, review: { id: it.review_id, at: j.at } };
      result();
    } catch (e) { b.stop(); PX.fail(e, () => review(it), Lx('qz.home_btn'), home); }
  }

  function question() {
    const q = Q.questions[Q.i], total = Q.questions.length;
    PX.screen('run', Lx('qz.title') + ' · ' + topicName(), (Q.retry ? Lx('qz.retry_tag') + ' · ' : '') + Lx('wp.q_of', { i: Q.i + 1, total }));
    PX.onBack(leave);
    const right = Q.picks.filter((p, n) => p === Q.questions[n].answer).length;
    view.innerHTML = '<div class="px-prog"><b>' + Hx('wp.q_of', { i: Q.i + 1, total }) + '</b>' + EX.bar(Q.i / total) + '<b>' + right + ' ✓</b></div>' +
      (Q.streak >= 3 ? '<div style="margin:-2px 0 6px"><span class="px-streak">' + Hx('qz.streak', { n: Q.streak }) + '</span></div>' : '') +
      '<div class="px-q"><h3>' + esc(q.question) + '</h3><div class="px-opts">' + q.options.map((o, k) => '<button class="px-opt" data-k="' + k + '"><span class="ol">' + LETTERS[k] + '</span><span>' + esc(o) + '</span></button>').join('') + '</div><div id="fb"></div></div>' +
      '<div class="px-bar" id="nextBar" hidden><button class="ex-btn pri" id="next"></button></div>';
    EX.qsa('.px-opt', view).forEach((b) => { b.onclick = () => choose(Number(b.dataset.k)); });
  }
  function choose(k) {
    const q = Q.questions[Q.i], opts = EX.qsa('.px-opt', view);
    if (opts.some((o) => o.disabled)) return;
    const ok = k === q.answer;
    Q.picks[Q.i] = k;
    if (!Q.retry && Q.setId) PX.api('POST', '/api/practice/quiz/progress', { set_id: Q.setId, picks: Q.picks }).catch(() => {});
    Q.streak = ok ? Q.streak + 1 : 0; Q.best = Math.max(Q.best, Q.streak);
    opts.forEach((o, n) => { o.disabled = true; o.classList.add(n === q.answer ? 'ok' : n === k ? 'bad' : 'dim'); });
    EX.$('fb').innerHTML = '<div class="px-fb ' + (ok ? 'ok' : 'bad') + '"><b>' + Hx(ok ? 'wp.correct' : 'wp.wrong', { a: LETTERS[q.answer] }) + '</b>' + esc(q.explanation || (ok ? Lx('qz.you_right') : Lx('qz.answer_is', { a: q.options[q.answer] }))) + '</div>';
    const last = Q.i === Q.questions.length - 1;
    EX.$('nextBar').hidden = false;
    const nx = EX.$('next'); nx.textContent = Lx(last ? 'wp.see_result' : 'wp.next_q');
    nx.onclick = () => { if (last) result(); else { Q.i++; question(); } };
    EX.haptic(ok ? 'success' : 'error');
    try { EX.$('nextBar').scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
  }

  async function result() {
    const total = Q.questions.length, right = Q.picks.filter((p, n) => p === Q.questions[n].answer).length, pct = Math.round(right / total * 100);
    const wrong = Q.questions.map((q, n) => ({ q, pick: Q.picks[n] })).filter((x) => x.pick !== x.q.answer);
    const rv = Q.retry ? null : Q.review;
    PX.screen('result', Lx(rv ? 'qz.review_title' : 'qz.result_title'), topicName());
    PX.onBack(() => { home(); return true; });
    const secs = Math.round((Date.now() - Q.t0) / 1000);
    view.innerHTML = '<div class="px-res">' + EX.ring(pct, 100, pct + '%', Lx('qz.n_right', { i: right, total }), 112) +
      '<div class="px-res-r"><b>' + Hx(pct >= 90 ? 'wp.great' : pct >= 70 ? 'wp.good' : pct >= 50 ? 'qz.fair' : 'qz.low') + '</b><small>' + esc(Q.retry ? Lx('qz.retry_note') : rv ? topicName() + ' · ' + Q.level + ' · ' + Lx('qz.date', { date: PX.date(rv.at) }) : topicName() + ' · ' + Q.level + (Q.resumed ? '' : ' · ' + PX.sec(secs)) + (Q.best >= 3 ? ' · ' + Lx('qz.best_streak', { n: Q.best }) : '')) + '</small></div></div>' +
      (wrong.length ? '<div class="px-box"><h4>' + Hx('qz.review_wrong', { n: wrong.length }) + '</h4><div class="px-mis">' + wrong.map((x, n) => '<div class="m"><div class="fx"><span>' + (n + 1) + '. ' + esc(x.q.question) + '</span></div><small>' + (x.pick == null ? '' : Hx('wp.you_picked') + ' <s>' + LETTERS[x.pick] + '. ' + esc(x.q.options[x.pick]) + '</s> → ') + Hx('wp.right_is') + ' <b>' + LETTERS[x.q.answer] + '. ' + esc(x.q.options[x.q.answer]) + '</b>' + (x.q.explanation ? '<br>' + esc(x.q.explanation) : '') + '</small></div>').join('') + '</div></div>'
        : '<div class="px-box good"><h4>' + Hx('qz.perfect') + '</h4><p>' + Hx('qz.perfect_d') + '</p></div>') +
      '<div class="px-bar">' + (wrong.length ? '<button class="ex-btn ghost" id="redo">' + Hx('qz.redo_wrong') + '</button>' : '<button class="ex-btn ghost" id="toHome">' + Hx('wp.to_menu') + '</button>') + '<button class="ex-btn pri" id="again">' + Hx(rv ? 'qz.redo_all' : 'qz.new_set') + '</button></div>' +
      (wrong.length ? '<div class="ex-row" style="justify-content:center"><button class="lnk" id="toHome">' + Hx('qz.menu') + '</button></div>' : '') +
      '<p class="ex-foot" id="saveNote">' + (Q.retry ? '' : Hx(rv ? 'qz.redo_note' : 'qz.saving')) + '</p>';
    const topic = Q.topic, retry = Q.retry;
    EX.$('toHome').onclick = () => home();
    EX.$('again').onclick = () => { if (rv) openItem({ id: rv.id }, 'redo'); else start(topic); };
    const rd = EX.$('redo'); if (rd) rd.onclick = () => { const w = wrong.map((x) => x.q); Q = Object.assign({}, Q, { questions: w, i: 0, picks: [], streak: 0, best: 0, t0: Date.now(), retry: true }); question(); };
    if (retry || rv) return;
    try {
      const j = await PX.api('POST', '/api/practice/quiz/finish', { set_id: Q.setId, topic, total, correct: right, picks: Q.picks });
      const sn = EX.$('saveNote'); if (sn) sn.textContent = Lx('qz.saved', { n: j.stats.rounds, avg: Math.round(j.stats.avg) });
      try { if (window.LearningEvents) { const at = Date.now(); window.LearningEvents.record({ event_id: 'quiz:' + at.toString(36) + Math.random().toString(36).slice(2, 6), source_module: 'quiz', source_ref: 'quiz:' + topic, activity_type: 'quiz_submit', skill: 'general', target_type: 'session', target_key: topic, outcome: pct >= 80 ? 'correct' : pct >= 50 ? 'partial' : 'struggled', score: right, max_score: total, level: Q.level, occurred_at: at, metadata: { correct: right, total, label: Q.label } }); } } catch (_) {}
    } catch (_) { const sn = EX.$('saveNote'); if (sn) sn.textContent = Lx('qz.save_fail'); }
  }

  function leave() {
    if (Q && Q.picks.length && !Q.retry && !Q.review && Q.setId) EX.toast(Lx('qz.left'));
    home(); return true;
  }

  window.addEventListener('app-lang', () => { if (PX.cur === 'home') home(); });
  home();
})();
