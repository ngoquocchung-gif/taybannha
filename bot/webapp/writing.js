(function () {
  'use strict';
  const EX = window.EX, PX = window.PX, esc = EX.esc, view = PX.view;
  const DRAFTS_KEY = 'vz_px_writing_drafts_v2', OLD_DRAFT_KEY = 'vz_px_writing_draft_v1';
  const DRAFT_TTL = 30 * 86400000, DRAFT_MAX = 12;
  const Lx = (k, v) => window.AppI18n.t(k, v);
  const Hx = (k, v) => esc(Lx(k, v));
  const CRIT = ['task', 'grammar', 'vocabulary', 'structure', 'spelling'];
  const critName = (k) => Lx((k === 'structure' || k === 'spelling' ? 'wr.c_' : 'wp.c_') + k);
  const MODES = [
    ['paragraph', '📝', 'var(--k-write,#d97706)'],
    ['email', '📧', 'var(--k-listen,#0e8fb3)'],
    ['opinion', '💭', 'var(--k-speak,#e0457b)'],
    ['story', '📖', 'var(--k-quiz,#7c3aed)'],
    ['practical', '🧾', 'var(--k-grammar,#9d2449)'],
  ];
  const modeName = (id) => (MODES.some((m) => m[0] === id) ? Lx('wr.m_' + id) : Lx('wr.item'));
  let ov = null;
  let W = null;
  let saveT = 0;

  const dKey = (d) => (d && d.challenge && d.challenge.id ? 'c' + d.challenge.id : 'a' + (d && d.attempt_id));
  function writeDrafts(m) {
    try { const keys = Object.keys(m).sort((x, y) => m[y].ts - m[x].ts).slice(0, DRAFT_MAX), o = {}; keys.forEach((k) => { o[k] = m[k]; }); localStorage.setItem(DRAFTS_KEY, JSON.stringify(o)); } catch (_) {}
  }
  function readDrafts() {
    let m = {};
    try { m = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {}; } catch (_) { m = {}; }
    try {
      const o = JSON.parse(localStorage.getItem(OLD_DRAFT_KEY) || 'null');
      if (o && o.data && o.text) { m[dKey(o.data)] = { text: o.text, checks: o.checks || [], prev: o.prev == null ? null : o.prev, ts: o.ts || Date.now() }; writeDrafts(m); }
      if (o !== null || localStorage.getItem(OLD_DRAFT_KEY)) localStorage.removeItem(OLD_DRAFT_KEY);
    } catch (_) {}
    const now = Date.now(); Object.keys(m).forEach((k) => { if (!m[k] || !m[k].text || now - m[k].ts > DRAFT_TTL) delete m[k]; });
    return m;
  }
  const getDraft = (key) => readDrafts()[key] || null;
  function saveDraft() {
    if (!W || !W.text || W.text.trim().length <= 8) return;
    const m = readDrafts(); m[dKey(W.data)] = { text: W.text, checks: W.checks, prev: W.prev, ts: Date.now() }; writeDrafts(m);
  }
  function clearDraft(key) { clearTimeout(saveT); const k = key || (W && dKey(W.data)); if (!k) return; const m = readDrafts(); delete m[k]; writeDrafts(m); }

  async function home() {
    PX.screen('home', Lx('wr.title'), Lx('wr.sub'));
    PX.onBack(() => false);
    W = null;
    view.innerHTML = '<div class="ex-load sm"><div class="ex-spin"></div></div>';
    const [o, lib] = await Promise.all([PX.api('GET', '/api/practice/overview?skill=writing').catch(() => null), PX.libLoad()]);
    ov = o;
    if (PX.cur !== 'home') return;
    const st = (ov && ov.writing) || { completed: 0, avg: 0, best: 0, recent: [] };
    const lv = (ov && ov.profile && ov.profile.level) || '';
    const tg = (ov && ov.plan && ov.plan.write) || { min: 80, max: 130 };
    const recent = st.recent || [];
    const hist = recent.slice(0, 8).map((r) => ({ icon: (MODES.find((m) => m[0] === r.mode) || [0, '✍️'])[1], title: r.title || Lx('wr.item'), sub: modeName(r.mode) + ' · ' + PX.ago(r.created_at), text: PX.num(r.score) + '/10', cls: PX.cls10(r.score) }));
    const drafts = readDrafts();
    const modeIcon = (it) => (MODES.find((m) => m[0] === it.kind) || [0, '✍️'])[1];
    const draftOf = (it) => drafts[it.draft_key] || null;
    const resumeList = lib ? lib.map((it) => (it.state === 'done' && draftOf(it) ? Object.assign({}, it, { state: 'doing' }) : it)) : [];
    view.innerHTML = PX.keyBanner() +
      (lib ? PX.libResume(resumeList, { icon: modeIcon, cta: () => Lx('wr.cont'), line: (it) => (draftOf(it) ? Lx('wr.draft_n', { n: EX.words(draftOf(it).text) }) : Lx('wr.not_graded')) + ' · ' + it.level }) : '') +
      PX.hero({ has: st.completed > 0, value: st.avg, max: 10, label: PX.num(st.avg), sub: '/10', title: st.completed >= 5 ? Lx('wr.avg_title') : Lx('wp.beginning'),
        stats: [[st.completed, Lx('wr.graded_n')], [PX.num(st.best), Lx('wp.best')], [lv || '–', Lx('wp.level')]], spark: recent.map((r) => r.score).reverse(), sparkMax: 10,
        emptyTitle: Lx('wr.empty_title'), emptyText: Lx('wr.empty_text', tg) }) +
      '<div class="px-sec"><h3>' + Hx('wr.choose') + '</h3><small>' + Hx('wr.range', { min: tg.min, max: tg.max, level: lv || '–' }) + '</small></div>' +
      '<div class="px-modes">' + MODES.map((m, i) => '<button class="px-mode' + (i === 4 ? ' wide' : '') + '" data-mode="' + m[0] + '" style="--mk:' + m[2] + '"><span class="mi">' + m[1] + '</span><span class="mt"><b>' + Hx('wr.m_' + m[0]) + '</b><br><small>' + Hx('wr.d_' + m[0]) + '</small></span><span class="mgo">' + Hx('wr.go') + '</span></button>').join('') + '</div>' +
      '<details class="px-box fold"><summary>' + Hx('wr.tips_title') + '</summary><div><ul class="px-ul"><li>' + Lx('wr.tip1') + '</li><li>' + Lx('wr.tip2') + '</li><li>' + Lx('wr.tip3') + '</li></ul></div></details>' +
      (lib ? '<div class="px-sec"><h3>' + Hx('wr.yours') + '</h3><small>' + Hx('wp.n_tasks', { n: lib.length }) + '</small></div>' +
          PX.libList(lib, { icon: modeIcon, empty: Lx('wr.none'), badge: (it) => (draftOf(it) ? Lx('wr.has_draft') : '') })
        : '<div class="px-sec"><h3>' + Hx('wr.recent') + '</h3></div>' + PX.hist(hist, Lx('wr.none')));
    PX.bindKeys(view);
    EX.qsa('[data-mode]', view).forEach((b) => { b.onclick = () => start(b.dataset.mode); });
    if (lib) PX.libBind(view, lib, {
      resume: (it) => openItem(it, it.state === 'done' ? 'redo' : 'resume', false),
      actions: (it) => {
        const dr = draftOf(it), acts = [];
        if (dr) acts.push({ label: Lx('wr.act_cont', { n: EX.words(dr.text) }), cls: 'pri', run: (x) => openItem(x, x.state === 'done' ? 'redo' : 'resume', false) });
        else if (it.state !== 'done') acts.push({ label: Lx('wr.act_write'), cls: 'pri', run: (x) => openItem(x, 'resume', false) });
        else acts.push({ label: Lx('wr.act_redo'), cls: 'pri', run: (x) => openItem(x, 'redo', true) });
        if (dr || it.state !== 'done') acts.push({ label: Lx('wr.act_fresh'), cls: 'ghost', run: (x) => openItem(x, 'redo', true) });
        if (it.review_id) acts.push({ label: Lx('wr.act_review'), cls: 'ghost', run: (x) => review(x) });
        return acts;
      },
    });
  }

  async function openItem(it, mode, fresh) {
    PX.screen('run', Lx('wr.title'), Lx('wp.opening_task')); PX.onBack(leave);
    const b = PX.busy(Lx('wr.opening_t'), [Lx('wp.load_saved')], Lx('wr.no_ai_new'));
    try {
      const data = await PX.libOpen(it.id, mode);
      b.stop();
      if (fresh) clearDraft(dKey(data));
      const dr = fresh ? null : getDraft(dKey(data));
      W = { data, text: dr ? dr.text : '', checks: dr ? dr.checks || [] : [], prev: dr && dr.prev != null ? dr.prev : null };
      run();
    } catch (e) { b.stop(); PX.fail(e, () => openItem(it, mode, fresh), Lx('wr.back_home'), home); }
  }

  async function review(it) {
    PX.screen('run', Lx('wr.title'), Lx('wr.opening_piece')); PX.onBack(() => { home(); return true; });
    const b = PX.busy(Lx('wr.opening_graded'), [Lx('wr.load_graded')], Lx('wp.moment'));
    try {
      const j = await PX.libReview(it.review_id);
      b.stop();
      W = { data: { mode: j.mode, level: j.level, target: j.target, challenge: { title: j.title } }, text: j.text, checks: [], prev: null };
      result({ score: j.score, previous: j.previous, words: j.words, cefr: '', criteria: {}, errors: [], stats: null, corrected: j.corrected, natural: j.natural, model_answer: j.model_answer,
        feedback: j.feedback, strengths: j.strengths, improvements: j.improvements, next_task: j.next_task }, j.text, { id: it.review_id, at: j.at, title: j.title, prompt_en: j.prompt_en, prompt_vi: j.prompt_vi });
    } catch (e) { b.stop(); PX.fail(e, () => review(it), Lx('wr.back_home'), home); }
  }

  async function start(mode) {
    PX.screen('run', Lx('wr.title'), Lx('wr.composing')); PX.onBack(leave);
    const b = PX.busy(Lx('wr.ai_task'), [Lx('wr.b1'), Lx('wr.b2')], Lx('wr.b_note'));
    try {
      const data = await PX.api('POST', '/api/practice/writing/new', { mode });
      b.stop();
      W = { data, text: '', checks: [], prev: null };
      run();
    } catch (e) { b.stop(); PX.fail(e, () => start(mode), Lx('wr.back_home'), home); }
  }

  function run(error) {
    const d = W.data, ch = d.challenge;
    PX.screen('run', Lx('wr.title'), modeName(d.mode) + ' · ' + d.level);
    PX.onBack(leave);
    view.innerHTML = PX.steps([Lx('wr.s_read'), Lx('wr.s_write'), Lx('wp.step_fb')], 1) +
      '<div class="px-task"><div class="tt"><small>' + Hx('wr.m_' + d.mode) + ' · ' + esc(d.level) + '</small>' + PX.spk(ch.prompt_en) + '</div><h2>' + esc(ch.title) + '</h2><p class="en">' + esc(ch.prompt_en) + '</p>' +
      (ch.prompt_vi ? '<details><summary>' + Hx('wp.see_tr') + '</summary><p class="vi">' + esc(ch.prompt_vi) + '</p></details>' : '') +
      (ch.requirements && ch.requirements.length ? '<div class="px-lab">' + Hx('wr.reqs') + '</div><ul class="px-req">' + ch.requirements.map((r, i) => '<li><input type="checkbox" id="rq' + i + '" data-rq="' + i + '"' + (W.checks[i] ? ' checked' : '') + '><label for="rq' + i + '">' + esc(r) + '</label></li>').join('') + '</ul>' : '') +
      (ch.vocabulary && ch.vocabulary.length ? '<div class="px-lab">' + Hx('wr.insert') + '</div><div class="px-chips">' + ch.vocabulary.map((w) => '<button class="px-chip" data-ins="' + esc(w) + '">+ ' + esc(w) + '</button>').join('') + '</div>' : '') +
      (ch.grammar_focus ? '<div class="px-lab">' + Hx('wp.try_grammar') + '</div><div class="px-chips"><span class="px-chip">' + esc(ch.grammar_focus) + '</span></div>' : '') + '</div>' +
      (error ? '<div class="px-box warn"><b>' + esc(error) + '</b><p class="muted small">' + Hx('wr.kept') + '</p></div>' : '') +
      (W.prev != null ? '<div class="px-box focus"><p style="margin:0">' + Lx('wr.revising', { prev: PX.num(W.prev) }) + '</p></div>' : '') +
      '<div class="px-ed"><textarea id="ta" placeholder="' + Hx('wr.ph') + '" spellcheck="false" autocomplete="off" autocapitalize="sentences" aria-label="' + Hx('wr.item') + '"></textarea>' +
      '<div class="em"><span>' + Lx('wr.counter', { n: '<b id="wc">0</b>', min: d.target.min, max: d.target.max }) + '</span>' + EX.bar(0) + '<span class="st" id="st"></span></div></div>' +
      '<div class="px-draft" id="draftNote"></div>' +
      '<div class="px-bar"><button class="ex-btn ghost" id="other">' + Hx('wr.other') + '</button><button class="ex-btn pri" id="send">' + Hx('wr.grade') + '</button></div>';
    PX.bindSay(view);
    const ta = EX.$('ta'); ta.value = W.text;
    const sync = () => {
      W.text = ta.value;
      const n = EX.words(W.text), t = d.target, bar = EX.qs('.em .ex-bar i', view), st = EX.$('st');
      EX.$('wc').textContent = n;
      bar.style.width = Math.min(100, n / t.max * 100) + '%';
      st.className = 'st ' + (n >= t.min && n <= t.max * 1.25 ? 'ok' : n < t.min ? 'low' : 'hi');
      st.textContent = n === 0 ? '' : n < t.min ? Lx('wr.more', { n: t.min - n }) : n <= t.max * 1.25 ? Lx('wp.len_ok') : Lx('wr.long');
      clearTimeout(saveT); saveT = setTimeout(() => { saveDraft(); const dn = EX.$('draftNote'); if (dn && W.text.trim().length > 8) dn.textContent = Lx('wr.draft_saved'); }, 700);
    };
    ta.oninput = sync; sync();
    EX.qsa('[data-rq]', view).forEach((c) => { c.onchange = () => { W.checks[Number(c.dataset.rq)] = c.checked; saveDraft(); }; });
    EX.qsa('[data-ins]', view).forEach((b) => { b.onclick = () => { const s = ta.selectionStart == null ? ta.value.length : ta.selectionStart, e = ta.selectionEnd == null ? s : ta.selectionEnd; const w = b.dataset.ins; ta.value = ta.value.slice(0, s) + w + ' ' + ta.value.slice(e); ta.focus(); ta.selectionStart = ta.selectionEnd = s + w.length + 1; sync(); }; });
    EX.$('send').onclick = submit;
    EX.$('other').onclick = () => {
      const keep = W.text.trim().length > 8; saveDraft();
      if (keep) EX.toast(Lx('wr.saved_yours'));
      start(W.data.mode);
    };
  }

  async function submit() {
    const d = W.data, text = W.text.trim(), n = EX.words(text);
    if (n < 8) { EX.toast(Lx('wr.too_short'), 'err'); return; }
    saveDraft();
    PX.screen('run', Lx('wr.title'), Lx('wp.grading')); PX.onBack(leave);
    const b = PX.busy(Lx('wr.grading_t'), [Lx('wr.g1'), Lx('wr.g2'), Lx('wr.g3')], Lx('wr.g_note'));
    try {
      const j = await PX.api('POST', '/api/practice/writing/submit', { attempt_id: d.attempt_id, text });
      b.stop();
      clearDraft(dKey(d));
      result(j, text);
    } catch (e) {
      b.stop();
      if (e.status === 404) { PX.fail(e, null, Lx('wr.back_home'), home); return; }
      run(PX.msg(e));
    }
  }

  function result(j, text, rv) {
    const d = W.data;
    PX.screen('result', rv ? Lx('wr.review_title') : Lx('wr.fb_title'), modeName(d.mode) + ' · ' + d.level);
    PX.onBack(() => { home(); return true; });
    const f = j.feedback || {};
    const fbRows = [[Lx('wp.c_grammar'), f.grammar], [Lx('wp.c_vocabulary'), f.vocabulary], [Lx('wr.f_structure'), f.structure], [Lx('wr.f_style'), f.style], [Lx('wr.f_spelling'), f.spelling]].filter((x) => x[1]);
    const lenNote = Lx(j.words < d.target.min ? 'wr.short_len' : j.words > d.target.max * 1.25 ? 'wr.long_len' : 'wr.ok_len', { n: j.words, min: d.target.min, max: d.target.max });
    view.innerHTML = PX.steps([Lx('wr.s_read'), Lx('wr.s_write'), Lx('wp.step_fb')], 3) +
      (rv ? '<div class="px-task"><div class="tt"><small>' + Hx('wr.prompt') + '</small>' + PX.spk(rv.prompt_en) + '</div><h2>' + esc(rv.title) + '</h2><p class="en">' + esc(rv.prompt_en) + '</p>' + (rv.prompt_vi ? '<details><summary>' + Hx('wp.see_tr') + '</summary><p class="vi">' + esc(rv.prompt_vi) + '</p></details>' : '') + '</div>' : '') +
      '<div class="px-res">' + EX.ring(j.score, 10, PX.num(j.score), '/10', 112) +
      '<div class="px-res-r"><b>' + (j.score >= 8 ? Lx('wr.great') : j.score >= 6.5 ? Lx('wp.fairly') : j.score >= 5 ? Lx('wp.improving') : Lx('wp.practise')) + (j.cefr ? '<span class="px-badge">' + esc(j.cefr) + '</span>' : '') + '</b>' +
      '<small>' + esc(lenNote) + '</small>' + (j.previous != null ? PX.delta(j.score, j.previous) : '') + '</div></div>' +
      (j.strengths ? '<div class="px-box good"><h4>' + Hx('wr.strengths') + '</h4><p>' + EX.nl(j.strengths) + '</p></div>' : '') +
      (j.improvements ? '<div class="px-box focus"><h4>' + Hx('wr.improve') + '</h4><p>' + EX.nl(j.improvements) + '</p></div>' : '') +
      (Object.keys(j.criteria || {}).length ? '<div class="px-box"><h4>' + Hx('wp.crit_title') + '</h4>' + PX.crit(j.criteria, CRIT.map((k) => [k, critName(k)])) + '</div>' : '') +
      (j.corrected ? '<div class="px-box"><h4>' + Hx('wr.changes') + '</h4><p class="px-say px-diff">' + PX.diff(text, j.corrected) + '</p><p class="muted small">' + Lx('wr.legend', { removed: '<del style="text-decoration:line-through">' + Hx('wr.red') + '</del>', added: '<ins style="text-decoration:none;font-weight:700;color:var(--ok-t)">' + Hx('wr.green') + '</ins>' }) + '</p></div>' : '') +
      (j.errors && j.errors.length ? '<div class="px-box"><h4>' + Hx('wr.remember') + '</h4><div class="px-mis">' + j.errors.map((e) => '<div class="m"><div class="fx"><s>' + esc(e.wrong) + '</s><span class="ar">→</span><span class="ok">' + esc(e.right) + '</span>' + (e.type ? '<span class="tag">' + esc(e.type) + '</span>' : '') + '</div>' + (e.why ? '<small>' + esc(e.why) + '</small>' : '') + '</div>').join('') + '</div><p class="muted small" style="margin-top:8px">' + Hx('wr.saved_errors') + '</p></div>' : '') +
      (j.natural ? '<div class="px-box"><h4>' + Hx('wr.natural') + ' ' + PX.spk(j.natural.slice(0, 500)) + '</h4><p class="px-say">' + EX.nl(j.natural) + '</p></div>' : '') +
      (j.model_answer ? '<details class="px-box fold"><summary>' + Hx('wr.model') + '</summary><div><p class="px-say">' + EX.nl(j.model_answer) + '</p><p class="muted small">' + Hx('wr.model_note') + '</p></div></details>' : '') +
      (fbRows.length ? '<details class="px-box fold"><summary>' + Hx('wp.detail') + '</summary><div>' + fbRows.map((x) => '<p><b>' + esc(x[0]) + ':</b> ' + esc(x[1]) + '</p>').join('') + '</div></details>' : '') +
      (j.next_task ? '<div class="px-box focus"><h4>' + Hx('wr.next_challenge') + '</h4><p>' + esc(j.next_task) + '</p></div>' : '') +
      '<div class="px-bar"><button class="ex-btn ghost" id="redo">' + Hx(rv ? 'wr.redo_task' : 'wr.revise') + '</button><button class="ex-btn pri" id="next">' + Hx('wp.new_task') + ' ›</button></div>' +
      '<div class="ex-row" style="justify-content:center"><button class="lnk" id="toHome">' + Hx('wr.to_menu') + '</button></div>' +
      (rv ? '<p class="ex-foot">' + Hx('wr.graded_on', { date: PX.date(rv.at) }) + '</p>'
        : '<p class="ex-foot">' + Hx('wr.saved', { n: j.stats ? j.stats.completed : '', avg: j.stats ? PX.num(j.stats.avg) : '' }) + '</p>');
    PX.bindSay(view);
    EX.$('redo').onclick = () => { if (rv) { openItem({ id: rv.id }, 'redo', true); return; } W.data.attempt_id = j.attempt_id; W.text = text; W.prev = j.score; run(); };
    EX.$('next').onclick = () => start(W.data.mode);
    EX.$('toHome').onclick = () => home();
  }

  function leave() {
    if (W && W.text && W.text.trim().length > 8) { saveDraft(); EX.toast(Lx('wr.draft_kept')); }
    home(); return true;
  }

  window.addEventListener('app-lang', () => { if (PX.cur === 'home') home(); });
  home();
})();
