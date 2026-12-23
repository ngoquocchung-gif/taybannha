(function () {
  'use strict';
  const U = window.EsUI, { esc, say, store } = U, C = window.ES_CONTENT, I = window.AppI18n, app = window.AppWebView, Level = window.LiveLevel, Calls = window.LiveCall;
  const t = (k, v) => U.t('t.' + k, v), view = document.getElementById('view'), Q = new URLSearchParams(location.search);
  const SAVE = 'vz_live_save', FILTER = 'vz_live_filter', FREE = window.parent.AppProduct.features.voice === true;
  const ORDER = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'], KINDS = ['role', 'talk', 'grammar'];
  const s = { at: 'home', topic: null, focus: '', channel: 'teacher_live', client: null, call: null, state: 'idle', turns: [], you: '', teacher: '', speaking: false, busy: false, error: '', summary: null, analysis: '', saved: null, due: 0, back: 'home' };
  const teacher = () => app.teacher.get();
  const keys = () => store.get('vz_gemini_keys', []).map((k) => String(k || '').trim()).filter(Boolean);
  const active = () => !!(s.client && s.client.active);
  const topics = () => C.topics.map((x) => Object.assign({ tag: x.kind }, x)).concat(C.grammar.topics.map((g) => ({ id: g.id, icon: g.icon, level: g.level, kind: 'grammar', tag: 'grammar', title: g.title, goal: g.goal, grammar: g,
    phrases: g.examples.map((x) => Object.assign({}, x.gloss, { es: x.es })), dialogue: [], questions: [] })));
  const find = (id) => topics().find((x) => x.id === id);
  const fits = (x) => ORDER.indexOf(x.level) <= ORDER.indexOf(Level.get()) + 1;
  const h1 = (title, sub) => `<h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p class="vz-muted">${esc(sub)}</p>` : ''}`;
  const face = (img, cls) => `<img class="vz-face ${cls || ''}" src="${esc(img)}" alt="" draggable="false">`;

  function paint(at, html) { s.at = at; view.innerHTML = html; window.scrollTo(0, 0); const h = view.querySelector('h1'); if (h) h.focus({ preventScroll: true }); }

  function home() {
    if (active()) { call(); return; }
    const T = teacher(), f = store.get(FILTER, { kind: '', all: false }), list = topics().filter((x) => (!f.kind || x.tag === f.kind) && (f.all || fits(x))), mins = Calls.minutes('teacher');
    app.setTitle(t('title'));
    paint('home', `<button type="button" class="vz-teacher" data-a="who">${face(T.img.still)}<span class="tx"><b>${esc(T.title)}</b><small>${esc(t('voice', { voice: T.voice, note: T.voiceVi }))}</small></span><span class="go">${esc(t('change'))}</span></button>
      ${levels()}
      <div class="vz-start"><button type="button" class="vz-btn pri" data-a="lesson">${esc(t('lesson'))}</button>
      ${FREE ? `<button type="button" class="vz-btn" data-a="free">${esc(t('free'))}</button>` : ''}${s.due ? `<button type="button" class="vz-btn" data-a="review">${esc(t('review', { n: s.due }))}</button>` : ''}</div>
      <p class="vz-muted">${esc(t('unlimited'))}${mins ? ' ' + esc(t('each', { n: mins })) : ''}</p>
      <h2>${esc(t('topics'))}</h2>
      <div class="vz-chips"><button type="button" data-kind="" aria-pressed="${!f.kind}">${esc(t('all'))}</button>${KINDS.map((k) => `<button type="button" data-kind="${k}" aria-pressed="${f.kind === k}">${esc(t('k_' + k))}</button>`).join('')}</div>
      <ul class="vz-rows">${list.map((x) => `<li><button type="button" class="vz-row" data-topic="${esc(x.id)}"><span class="ic" aria-hidden="true">${x.icon}</span><span class="tx"><b>${esc(say(x.title))}</b><small>${esc(x.level + ' · ' + say(x.goal))}</small></span></button></li>`).join('')}</ul>
      <div class="vz-acts"><button type="button" class="vz-btn ghost" data-a="more">${esc(t(f.all ? 'less' : 'more'))}</button></div>
      <label class="vz-check"><input type="checkbox" data-a="save"${store.get(SAVE, null) ? ' checked' : ''}><span><b>${esc(t('save'))}</b><small>${esc(t('save_sub'))}</small></span></label>`);
  }
  function levels() {
    const cur = Level.get();
    return `<div class="vz-levels" role="radiogroup" aria-label="${esc(t('level'))}">${Level.LEVELS.map((l) => `<button type="button" role="radio" aria-checked="${l.code === cur}" data-level="${l.code}">${l.code}</button>`).join('')}</div><p class="vz-muted" id="mix">${esc(Level.info(cur).short)}</p>`;
  }

  function who() {
    const T = app.teacher, cur = T.get();
    paint('who', `${h1(t('who'))}<div class="vz-who" role="radiogroup">${Object.values(T.TEACHERS).map((p) => `<button type="button" role="radio" aria-checked="${p.id === cur.id}" data-who="${p.id}">${face(p.img.still)}<b>${esc(p.title)}</b></button>`).join('')}</div>
      <h2>${esc(t('voices'))}</h2><div class="vz-opts">${T.VOICES[cur.id].map(([v, note]) => `<button type="button" class="vz-opt${v === cur.voice ? ' right' : ''}" data-voice="${v}" aria-pressed="${v === cur.voice}"><b>${v}</b> <small>${esc(note)}</small></button>`).join('')}</div>
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-a="home">${esc(t('done'))}</button></div>`);
  }

  function detail(x) {
    const r = window.LiveTeacherClient.lessonResume(x.id), role = x.role;
    s.topic = x;
    paint('detail', `${h1(say(x.title), x.level + ' · ' + t('k_' + x.tag))}<p>${esc(say(role ? role.scene : x.goal))}</p>${role ? `<p class="vz-muted">${esc(say(x.goal))}</p>` : ''}
      ${r ? `<p class="vz-note">${esc(t('resume', { n: r.step, total: r.total }))}</p>` : ''}
      <h2>${esc(t('phrases'))}</h2><div class="vz-card">${x.phrases.map((p) => `<div class="vz-line"><span><b lang="es" class="es">${esc(U.regional(p.es))}</b><small>${esc(U.gloss(p))}</small></span>${U.sayBtn(U.regional(p.es))}</div>`).join('')}</div>
      ${x.dialogue.length ? `<h2>${esc(t('sample'))}</h2><div class="vz-chat">${x.dialogue.map((d, i) => `<div class="vz-bub${i % 2 ? ' r' : ''}"><span lang="es">${esc(d)}</span></div>`).join('')}</div>` : ''}
      <div class="vz-acts sticky"><button type="button" class="vz-btn pri" data-a="call">📞 ${esc(t('call'))}</button></div>`);
  }

  function material(x) {
    if (!x) return null;
    const g = x.grammar, r = window.LiveTeacherClient.lessonResume(x.id), text = (o) => (o && o.en) || '';
    const out = { id: x.id, title: x.title.en, title_vi: say(x.title), kind: x.tag === 'role' ? 'roleplay' : x.tag, goals: [say(x.goal)], level: x.level, custom: false,
      phrases: x.phrases.map((p) => U.regional(p.es)).slice(0, 6), teacher_role: x.role ? x.role.teacher : '', learner_role: x.role ? x.role.learner : '', scene: x.role ? text(x.role.scene) : '',
      material: { phrases: x.phrases.map((p) => U.regional(p.es)), dialogue: x.dialogue, questions: x.questions, situations: x.situations || [], drills: g ? g.mistakes.map((m) => m.wrong + ' -> ' + m.right) : [] } };
    if (g) { out.structure = g.pattern.join(' | '); out.mistakes = g.mistakes.map((m) => m.wrong + ' → ' + m.right); }
    if (r) out.resume_step = r.step;
    return out;
  }

  function ask(next) {
    paint('ask', `${h1(t('ask'))}<p>${esc(t('ask_sub'))}</p><div class="vz-start"><button type="button" class="vz-btn pri" data-save="1">${esc(t('ask_yes'))}</button><button type="button" class="vz-btn" data-save="0">${esc(t('ask_no'))}</button></div>`);
    s.next = next;
  }

  async function dial() {
    if (s.busy || active()) return;
    if (!keys().length) { s.error = t('no_key'); s.state = 'ended'; s.client = null; call(); return; }
    if (store.get(SAVE, null) === null) { ask(dial); return; }
    s.busy = true;
    try {
      const pass = Calls.begin(s.channel === 'voice_live' ? 'voice' : 'teacher');
      if (!(await pass.admit())) { home(); return; }
      U.voice.stop();
      Object.assign(s, { call: pass, turns: [], you: '', teacher: '', speaking: false, error: '', summary: null, analysis: '', saved: null, state: 'connecting', paused: false });
      s.client = new window.LiveTeacherClient({ channel: s.channel, call: pass, getKeys: keys, save: () => store.get(SAVE, false) === true, liveLevel: () => Level.get(), focus: () => s.focus, lessonId: () => (s.topic ? s.topic.id : ''),
        clientContext: () => (s.topic ? { conversation_topic: material(s.topic) } : null), getInitData: () => app.initData || 'app-local', on: events(pass) });
      call();
      await s.client.start();
    } catch (e) { if (!s.error) s.error = e.message; status(); } finally { s.busy = false; }
  }

  function events(pass) {
    const mine = (fn) => (...a) => { if (s.call === pass) fn(...a); };
    return {
      status: mine((state, text) => { const was = s.state; s.state = state; s.note = text; if (state === 'dropped' || state === 'ended' || was === 'dropped') call(); else status(); }),
      error: mine((e) => { s.error = navigator.onLine === false && !e.mic ? I.t('rw.offline') : e.message; }),
      clock: mine((used, left) => { const el = document.getElementById('clock'); if (el) el.textContent = left === Infinity ? Calls.format(used) : Calls.format(left); }),
      speaking: mine((on) => { s.speaking = on; status(); }),
      level: mine((v) => { const el = document.getElementById('level'); if (el) el.style.transform = `scaleX(${v.toFixed(2)})`; }),
      paused: mine((on) => { s.paused = on; status(); }),
      userText: mine((x) => { s.you = x; chat(); }), teacherText: mine((x) => { s.teacher = x; chat(); }),
      turn: mine((x) => { s.turns.push(x); s.you = s.teacher = ''; chat(); }),
      ended: mine((x) => { s.summary = (x.session && x.session.summary) || x.summary || null; s.analysis = x.analysis === 'queued' ? 'running' : ''; s.saved = x.recorded === true; s.lost = x.recorded === false; if (s.at === 'call') call(); context(); }),
      analysis: mine((x) => { s.analysis = x.status === 'running' ? 'running' : x.status === 'done' ? '' : 'failed'; if (x.session && x.session.summary) s.summary = x.session.summary; if (s.at === 'call') call(); }),
    };
  }

  function call() {
    const T = teacher(), over = s.state === 'ended', dropped = s.state === 'dropped', x = s.topic;
    app.setTitle(x ? say(x.title) : t(s.focus ? 'review_title' : s.channel === 'voice_live' ? 'free' : 'lesson'));
    paint('call', `<div class="vz-stage${over || dropped ? ' off' : ''}">${face(T.img.still, 'big')}<b>${esc(T.title)}</b><p id="status" role="status"></p>${over ? '' : `<span class="clock" id="clock">${s.call && s.call.minutes ? Calls.format(s.call.left()) : '0:00'}</span>`}<i class="meter" aria-hidden="true"><b id="level"></b></i></div>
      ${dropped ? `<div class="vz-start"><button type="button" class="vz-btn pri" data-a="redial">${esc(t('redial'))}</button><button type="button" class="vz-btn" data-a="hangup">${esc(t('hangup'))}</button></div>` : ''}
      ${over ? report() : ''}
      <div class="vz-chat" id="chat" aria-live="polite"></div>
      ${!over && !dropped && x ? `<details class="vz-help"><summary>${esc(t('phrases'))}</summary>${x.phrases.map((p) => `<p><b lang="es">${esc(U.regional(p.es))}</b> <small>${esc(U.gloss(p))}</small></p>`).join('')}</details>` : ''}
      ${over ? `<div class="vz-acts"><button type="button" class="vz-btn pri" data-a="call">${esc(t('again'))}</button><button type="button" class="vz-btn" data-a="home">${esc(t('back'))}</button></div>`
        : dropped ? '' : `<div class="vz-ctl"><button type="button" class="vz-btn" data-a="mute" id="mute"></button><button type="button" class="vz-btn" data-a="hint" id="hint">${esc(t('hint'))}</button><button type="button" class="vz-btn end" data-a="hangup" id="end"></button></div>`}`);
    status(); chat();
  }
  function report() {
    const m = s.summary, line = (k, v) => (v && v.length ? `<p><b>${esc(t(k))}</b><br>${esc(Array.isArray(v) ? v.join('; ') : v)}</p>` : '');
    const bad = !s.turns.length && s.error;
    return `${bad ? `<p class="vz-note" role="alert">${esc(s.error)}</p>${keys().length ? '' : `<div class="vz-acts"><button type="button" class="vz-btn" data-a="keys">${esc(U.t('c.keys'))}</button></div>`}` : ''}
      ${m ? `<div class="vz-card">${line('did_well', m.did_well)}${line('mistakes', m.important_errors)}${line('needs', m.remaining_weaknesses)}${line('next', m.recommended_next_objective)}</div>` : ''}
      ${s.analysis ? `<p class="vz-muted" role="status">${esc(t(s.analysis === 'running' ? 'analysing' : 'analysis_failed'))}</p>` : ''}
      ${s.turns.length ? `<p class="vz-muted">${esc(t(s.lost ? 'save_failed' : s.saved ? 'saved' : 'not_saved'))}</p>` : ''}`;
  }
  function status() {
    const el = document.getElementById('status'); if (!el) return;
    const T = teacher().title, live = s.state === 'live';
    el.textContent = s.state === 'ended' ? (s.turns.length || s.note ? t('ended') : t('not_connected')) : s.state === 'dropped' ? t('dropped', { left: s.call.minutes ? Calls.format(s.call.left()) : '' })
      : live ? (s.paused ? t('muted') : s.speaking ? t('speaking', { name: T }) : t('your_turn')) : s.state === 'ending' ? t('ending') : t(s.state === 'reconnecting' ? 'reconnecting' : 'connecting');
    const mute = document.getElementById('mute'), end = document.getElementById('end'), hint = document.getElementById('hint');
    if (mute) { mute.disabled = !live; mute.textContent = t(s.paused ? 'mic_on' : 'mic_off'); mute.setAttribute('aria-pressed', String(!!s.paused)); }
    if (hint) hint.disabled = !live;
    if (end) end.textContent = t(s.state === 'ending' ? 'leave' : 'hangup');
  }
  function chat() {
    const box = document.getElementById('chat'); if (!box) return;
    const bub = (who2, text, r) => (text ? `<div class="vz-bub${r ? ' r' : ''}"><small class="who">${esc(who2)}</small>${esc(text)}</div>` : '');
    box.innerHTML = [...s.turns.slice(-60), { user: s.you, teacher: s.teacher }].map((x) => bub(t('you'), x.user, true) + bub(teacher().title, x.teacher)).join('');
    if (active()) box.scrollTop = box.scrollHeight;
  }

  function start(channel, topic, focus) { if (active()) { call(); return; } Object.assign(s, { channel, topic, focus: focus || '' }); dial(); }
  const act = {
    who, home,
    lesson: () => start('teacher_live', null), free: () => start('voice_live', null), review: () => start('teacher_live', null, 'review'),
    call: () => { if (s.at === 'detail') { s.channel = 'teacher_live'; s.focus = ''; } dial(); },
    more: () => { const f = store.get(FILTER, { kind: '' }); f.all = !f.all; store.set(FILTER, f); home(); },
    save: (b) => store.set(SAVE, b.checked), keys: () => app.openKeys(t('title')),
    hangup: () => { if (!s.client) return; if (s.state === 'dropped') s.client.stop('user'); else s.client.end(); },
    mute: () => { if (s.client.paused) s.client.resumeMic(); else s.client.pause(); }, hint: () => s.client.hint(),
    redial: () => { s.error = ''; s.client.redial(); },
  };
  view.addEventListener('click', (e) => {
    const b = e.target.closest('button,input'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.a) act[d.a](b);
    else if (d.topic) detail(find(d.topic));
    else if (d.level) { Level.set(d.level); home(); }
    else if ('kind' in d) { const f = store.get(FILTER, {}); f.kind = d.kind; store.set(FILTER, f); home(); }
    else if (d.who) { app.teacher.save(d.who, app.teacher.voiceOf(d.who)); who(); }
    else if (d.voice) { app.teacher.save(app.teacher.get().id, d.voice); who(); }
    else if (d.save) { store.set(SAVE, d.save === '1'); s.next(); }
  });

  async function context() {
    try {
      const r = await fetch('/api/learning/review?limit=60&source=teacher_live', { headers: { Accept: 'application/json' } }), j = await r.json();
      const n = (j.items || []).filter((x) => /^teacher:/.test(x.item_id)).length;
      if (n !== s.due) { s.due = n; if (s.at === 'home') home(); }
    } catch (e) { console.warn('[teacher] review', e); }
  }
  U.back(() => {
    if (active()) { app.showConfirm(t('leave_ask'), (ok) => { if (ok) { s.client.stop('user'); home(); } }); return true; }
    if (s.state === 'dropped') s.client.stop('user');
    if (s.at === 'home') { U.voice.stop(); return false; }
    s.state = 'idle'; home(); return true;
  });
  window.addEventListener('pagehide', () => { if (s.client) s.client.stop('pagehide'); });
  window.addEventListener('app-lang', () => { if (s.at === 'home') home(); });

  home();
  const wanted = find(Q.get('topic') || Q.get('grammar') || '');
  if (wanted) detail(wanted);
  context();
})();
