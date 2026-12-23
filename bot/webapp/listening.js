(function () {
  'use strict';
  const EX = window.EX, PX = window.PX, esc = EX.esc, view = PX.view;
  const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const LETTERS = ['A', 'B', 'C', 'D'];
  const Lx = (k, v) => window.AppI18n.t(k, v);
  const Hx = (k, v) => esc(Lx(k, v));
  let ov = null, pick = '';
  let L = null;

  async function home() {
    PX.screen('home', Lx('ls.title'), Lx('ls.sub'));
    PX.onBack(() => false);
    if (L && L.url) PX.freeUrl(L.url);
    L = null;
    view.innerHTML = '<div class="ex-load sm"><div class="ex-spin"></div></div>';
    const [o, lib] = await Promise.all([PX.api('GET', '/api/practice/overview?skill=listening').catch(() => null), PX.libLoad()]);
    ov = o;
    if (PX.cur !== 'home') return;
    const st = (ov && ov.listening) || { completed: 0, avg: 0, best: 0, recent: [] };
    const lv = (ov && ov.profile && ov.profile.level) || 'A2';
    if (!pick) pick = lv;
    const recent = st.recent || [];
    const hist = recent.slice(0, 8).map((r) => ({ icon: '🎧', title: r.title || Lx('ls.item'), sub: (r.level || '') + ' · ' + (r.topic || '') + ' · ' + PX.ago(r.completed_at), text: Math.round(r.score) + '%', cls: PX.cls100(r.score) }));
    view.innerHTML = PX.keyBanner() +
      (lib ? PX.libResume(lib, { icon: () => '🎧', line: (it) => (it.progress && it.progress.i ? Lx('ls.answered', { i: it.progress.i, total: it.progress.n }) : Lx('ls.none_answered')) + ' · ' + it.level, cta: () => Lx('ls.resume') }) : '') +
      PX.hero({ has: st.completed > 0, value: st.avg, max: 100, label: Math.round(st.avg) + '%', sub: Lx('wp.avg'), title: st.completed >= 5 ? Lx('ls.yours_skill') : Lx('wp.beginning'),
        stats: [[st.completed, Lx('ls.heard')], [Math.round(st.best) + '%', Lx('wp.best')], [lv, Lx('wp.level')]], spark: recent.map((r) => r.score).reverse(), sparkMax: 100,
        emptyTitle: Lx('ls.first'), emptyText: Lx('ls.first_d') }) +
      '<div class="px-sec"><h3>' + Hx('ls.difficulty') + '</h3><small>' + Hx('ls.default_level', { level: lv }) + '</small></div>' +
      '<div class="px-pick" id="lvPick">' + LEVELS.map((l) => '<button data-lv="' + l + '" class="' + (l === pick ? 'on' : '') + '">' + l + '</button>').join('') + '</div>' +
      '<button class="ex-btn pri wide" id="go" style="min-height:54px;font-size:16.5px">' + Hx('ls.new') + '</button>' +
      '<p class="muted small center" style="margin:6px 0 0">' + Hx('ls.new_note') + '</p>' +
      '<details class="px-box fold"><summary>' + Hx('ls.how') + '</summary><div><ul class="px-ul"><li>' + Lx('ls.tip1') + '</li><li>' + Lx('ls.tip2') + '</li><li>' + Lx('ls.tip3') + '</li><li>' + Lx('ls.tip4') + '</li></ul></div></details>' +
      (lib ? '<div class="px-sec"><h3>' + Hx('ls.mine') + '</h3><small>' + Hx('ls.items', { n: lib.length }) + '</small></div>' + PX.libList(lib, { icon: () => '🎧', empty: Lx('ls.mine_empty') })
        : '<div class="px-sec"><h3>' + Hx('ls.recent') + '</h3></div>' + PX.hist(hist, Lx('ls.recent_empty')));
    PX.bindKeys(view);
    if (lib) PX.libBind(view, lib, {
      resume: (it) => openItem(it, 'resume'),
      actions: (it) => it.state === 'done'
        ? [{ label: Lx('ls.again'), cls: 'pri', run: (x) => openItem(x, 'redo') }, { label: Lx('wp.view_result'), cls: 'ghost', run: (x) => review(x) }]
        : [{ label: Lx('ls.resume_btn'), cls: 'pri', run: (x) => openItem(x, 'resume') }, { label: Lx('ls.restart'), cls: 'ghost', run: (x) => openItem(x, 'redo') }, it.review_id ? { label: Lx('wp.view_last'), cls: 'ghost', run: (x) => review(x) } : null],
    });
    EX.qsa('[data-lv]', view).forEach((b) => { b.onclick = () => { pick = b.dataset.lv; EX.qsa('[data-lv]', view).forEach((x) => x.classList.toggle('on', x === b)); }; });
    EX.$('go').onclick = () => start();
  }

  const community = () => (window.AppWebView && window.AppWebView.community) || null;
  function cloudOn() { const c = community(); try { return !!(c && c.state().enabled); } catch (_) { return false; } }
  function blobB64(blob) {
    return new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result || '').split(',')[1] || ''); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
  }

  async function fromCommunity(level) {
    if (!cloudOn()) return null;
    const c = community();
    const b = PX.busy(Lx('cl.loading'), [Lx('cl.src_community'), Lx('ls.step_audio')], Lx('ls.open_note'));
    try {
      const seen = await PX.api('GET', '/api/practice/listening/cloud?level=' + encodeURIComponent(level));
      const r = await c.call('random', seen.locale, 'listening', seen.level || level, seen.exclude || []);
      const item = r && r.ok && r.item;
      if (!item || !item.master || !item.content) return null;
      const a = ((item.manifest && item.manifest.audio) || []).find((x) => /^audio\/(mpeg|wav|x-wav|wave)/.test(x.mime_type || '')) || null;
      let audio = null;
      if (a) {
        try {
          const blob = await c.call('blob', a.url);
          if (blob && blob.size > 1000) audio = { data: await blobB64(blob), mime: a.mime_type, audio_id: a.audio_id, duration_ms: a.duration_ms || 0, voice: (a.voice_profile && a.voice_profile.voice) || '' };
        } catch (_) { audio = null; }
      }
      const data = await PX.api('POST', '/api/practice/listening/import', { level: seen.level || level, master: { master_lesson_id: item.master.master_lesson_id, cefr: item.master.cefr, title: item.master.title }, content: item.content, audio });
      Promise.resolve(c.call('countDownload', item.master.master_lesson_id)).catch(() => {});
      return data;
    } catch (_) { return null; } finally { b.stop(); }
  }

  async function start() {
    PX.screen('run', Lx('ls.title'), Lx('ls.creating'));
    PX.onBack(leave);
    const got = await fromCommunity(pick).catch(() => null);
    if (got) {
      begin(got); EX.toast(Lx('cl.downloaded_tag'));
      const c = community(); if (c && cloudOn()) Promise.resolve(c.sync()).catch(() => {});
      return;
    }
    const b = PX.busy(Lx('ls.creating_t', { level: pick }), [Lx('ls.step_write'), Lx('ls.step_voice'), Lx('ls.step_q')], Lx('ls.create_note'));
    try {
      const data = await PX.api('POST', '/api/practice/listening/new', { level: pick });
      b.stop();
      begin(data);
      const c = community(); if (c && cloudOn()) Promise.resolve(c.sync()).catch(() => {});
    } catch (e) { b.stop(); PX.fail(e, start, Lx('ls.home_btn'), home); }
  }

  function begin(data) {
    L = { data, url: PX.b64ToUrl(data.audio_data, data.mime, true), qi: data.index || 0, results: [], player: null };
    L.results = (data.results || []).map((r, n) => ({ q: data.questions[n].question, options: data.questions[n].options, picked: LETTERS.indexOf(r.picked), right: LETTERS.indexOf(r.right), correct: !!r.correct, why: r.explanation || '' }));
    data.audio_data = '';
    if (L.results.length) question(); else listen();
  }

  async function openItem(it, mode) {
    PX.screen('run', Lx('ls.title'), Lx('ls.opening')); PX.onBack(leave);
    const b = PX.busy(Lx('ls.opening_t'), [Lx('ls.step_audio'), Lx('ls.step_restore')], Lx('ls.open_note'));
    try {
      const data = await PX.libOpen(it.id, mode);
      b.stop();
      begin(data);
    } catch (e) { b.stop(); PX.fail(e, () => openItem(it, mode), Lx('ls.home_btn'), home); }
  }

  async function review(it) {
    PX.screen('run', Lx('ls.title'), Lx('wp.opening_result')); PX.onBack(() => { home(); return true; });
    const b = PX.busy(Lx('wp.opening_result_t'), [Lx('ls.step_work')], Lx('wp.moment'));
    try {
      const j = await PX.libReview(it.review_id);
      b.stop();
      L = { data: { title: j.title, level: j.level, questions: j.items }, url: '', qi: 0, player: null, review: { at: j.at, id: it.review_id },
        results: j.items.map((x) => ({ q: x.question, options: x.options, picked: LETTERS.indexOf(x.picked), right: LETTERS.indexOf(x.right), correct: !!x.correct, why: x.explanation || '' })),
        done: { score: j.score, correct_count: j.correct_count, transcript: j.transcript, vocabulary: j.vocabulary } };
      result();
    } catch (e) { b.stop(); PX.fail(e, () => review(it), Lx('ls.home_btn'), home); }
  }

  function head(stage) {
    const d = L.data;
    return PX.steps([Lx('ls.s_listen'), Lx('ls.s_answer'), Lx('ls.s_result')], stage) +
      '<div class="px-task"><div class="tt"><small>' + Hx('ls.item') + ' · ' + esc(d.level) + '</small></div><h2>' + esc(d.title) + '</h2>' +
      (d.situation ? '<p class="muted" style="margin:0 0 6px">' + esc(d.situation) + '</p>' : '') + (d.topic ? '<div class="px-chips"><span class="px-chip">' + Hx('ls.topic', { topic: d.topic }) + '</span><span class="px-chip">' + Hx('ls.n_q', { n: d.questions.length }) + '</span></div>' : '') + '</div>';
  }
  function mountPlayer(restart) {
    L.player = PX.player(EX.$('playerBox'), L.url, {});
    if (restart) L.player.restart();
  }
  function listen() {
    PX.screen('run', Lx('ls.title'), L.data.level + ' · ' + Lx('ls.n_q', { n: L.data.questions.length }));
    PX.onBack(leave);
    view.innerHTML = head(0) + '<div class="px-sticky" id="playerBox"></div>' +
      '<div class="px-box focus"><h4>' + Hx('ls.first_listen') + '</h4><p>' + Hx('ls.first_listen_d') + '</p></div>' +
      '<div class="px-bar"><button class="ex-btn pri" id="ans">' + Hx('ls.to_questions') + '</button></div>';
    mountPlayer();
    EX.$('ans').onclick = () => question();
  }
  function question() {
    const d = L.data, i = L.qi, q = d.questions[i], total = d.questions.length;
    PX.screen('run', Lx('ls.title'), Lx('wp.q_of', { i: i + 1, total }));
    PX.onBack(leave);
    view.innerHTML = PX.steps([Lx('ls.s_listen'), Lx('ls.s_answer'), Lx('ls.s_result')], 1) + '<div class="px-sticky" id="playerBox"></div>' +
      '<div class="px-prog"><b>' + Hx('wp.q_of', { i: i + 1, total }) + '</b>' + EX.bar(i / total) + '<b>' + L.results.filter((r) => r.correct).length + ' ✓</b></div>' +
      '<div class="px-q"><h3>' + esc(q.question) + '</h3><div class="px-opts" id="opts">' + q.options.map((o, k) => '<button class="px-opt" data-k="' + k + '"><span class="ol">' + LETTERS[k] + '</span><span>' + esc(o) + '</span></button>').join('') + '</div><div id="fb"></div></div>' +
      '<div class="px-bar" id="nextBar" hidden><button class="ex-btn pri" id="next"></button></div>';
    mountPlayer();
    EX.qsa('.px-opt', view).forEach((b) => { b.onclick = () => choose(Number(b.dataset.k)); });
  }
  let sending = false;
  async function choose(k) {
    if (sending) return;
    sending = true;
    const d = L.data, i = L.qi, q = d.questions[i];
    const opts = EX.qsa('.px-opt', view); opts.forEach((o) => { o.disabled = true; });
    try {
      const j = await PX.api('POST', '/api/practice/listening/answer', { attempt_id: d.attempt_id, index: i, answer: LETTERS[k] });
      const right = LETTERS.indexOf(j.right);
      opts.forEach((o, n) => { o.classList.add(n === right ? 'ok' : n === k ? 'bad' : 'dim'); });
      EX.$('fb').innerHTML = '<div class="px-fb ' + (j.correct ? 'ok' : 'bad') + '"><b>' + Hx(j.correct ? 'wp.correct' : 'wp.wrong', { a: j.right }) + '</b>' + esc(j.explanation || '') + '</div>';
      L.results.push({ q: q.question, options: q.options, picked: k, right, correct: j.correct, why: j.explanation || '' });
      const last = j.completed;
      if (last) L.done = j;
      const nb = EX.$('nextBar'); nb.hidden = false;
      const nx = EX.$('next'); nx.textContent = Lx(last ? 'wp.see_result' : 'wp.next_q');
      nx.onclick = () => { if (last) result(); else { L.qi = j.next_index; question(); } };
      try { nb.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); } catch (_) {}
    } catch (e) {
      opts.forEach((o) => { o.disabled = false; });
      if (e.status === 409 || e.status === 404) { PX.fail(e, null, Lx('ls.home_btn'), home); }
      else EX.toast(PX.msg(e), 'err');
    } finally { sending = false; }
  }

  function result() {
    const d = L.data, j = L.done, total = d.questions.length, score = j.score;
    PX.screen('result', Lx(L.review ? 'ls.review_title' : 'ls.result_title'), d.title);
    PX.onBack(() => { home(); return true; });
    const wrong = L.results.filter((r) => !r.correct), rv = L.review;
    const sents = String(j.transcript || '').split(/(?<=[.!?])\s+/).filter(Boolean);
    view.innerHTML = PX.steps([Lx('ls.s_listen'), Lx('ls.s_answer'), Lx('ls.s_result')], 3) +
      '<div class="px-res">' + EX.ring(score, 100, Math.round(score) + '%', Lx('ls.n_right', { i: j.correct_count, total }), 112) +
      '<div class="px-res-r"><b>' + Hx(score >= 90 ? 'wp.great' : score >= 70 ? 'wp.good' : score >= 50 ? 'ls.fair' : 'ls.low') + '</b>' +
      '<small>' + (wrong.length ? Hx('ls.wrong_n', { n: wrong.length }) : Hx('ls.all_right')) + '</small></div></div>' +
      (L.url ? '<div class="px-sticky" id="playerBox" style="position:static"></div>' : '') +
      '<div class="px-box"><h4>' + Hx('ls.each') + '</h4><div class="px-mis">' + L.results.map((r, n) => '<div class="m"><div class="fx"><span>' + (r.correct ? '✅' : '❌') + '</span><span>' + (n + 1) + '. ' + esc(r.q) + '</span></div><small>' +
        (r.correct ? Hx('ls.answer') + ' <b>' + LETTERS[r.right] + '. ' + esc(r.options[r.right]) + '</b>' : (r.picked >= 0 ? Hx('wp.you_picked') + ' <s>' + LETTERS[r.picked] + '. ' + esc(r.options[r.picked]) + '</s> → ' : '') + Hx('wp.right_is') + ' <b>' + LETTERS[r.right] + '. ' + esc(r.options[r.right]) + '</b>') + (r.why ? '<br>' + esc(r.why) : '') + '</small></div>').join('') + '</div></div>' +
      '<div class="px-box px-tr"><h4>' + Hx('ls.transcript') + '</h4>' + sents.map((s) => '<p>' + esc(s) + '</p>').join('') + '<p class="muted small">' + Hx('ls.shadow') + '</p></div>' +
      (j.vocabulary && j.vocabulary.length ? '<div class="px-box"><h4>' + Hx('ls.words') + '</h4><div class="px-vocab">' + j.vocabulary.map((v) => '<div class="v"><span><b>' + esc(v.word) + '</b><small>' + esc(v.meaning) + '</small></span>' + PX.spk(v.word) + '</div>').join('') + '</div></div>' : '') +
      '<div class="px-bar"><button class="ex-btn ghost" id="toHome">' + Hx('wp.to_menu') + '</button><button class="ex-btn pri" id="again">' + Hx(rv ? 'ls.again' : 'ls.other') + '</button></div>' +
      (rv ? '<p class="ex-foot">' + Hx('ls.at_note', { date: PX.date(rv.at) }) + '</p>'
        : '<p class="ex-foot">' + Hx('ls.saved', { n: j.stats ? j.stats.completed : '', avg: j.stats ? Math.round(j.stats.avg) : '' }) + '</p>');
    PX.bindSay(view);
    if (L.url) mountPlayer();
    EX.$('toHome').onclick = () => home();
    EX.$('again').onclick = () => { if (rv) { openItem({ id: rv.id }, 'redo'); return; } if (L && L.url) PX.freeUrl(L.url); start(); };
  }

  function leave() {
    if (L && !L.done && !L.review) EX.toast(Lx('ls.left'));
    home(); return true;
  }

  window.addEventListener('app-lang', () => { if (PX.cur === 'home') home(); });
  home();
})();
