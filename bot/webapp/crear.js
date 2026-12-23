(function () {
  'use strict';
  const U = window.EsUI, { t, esc, say, store } = U, Core = window.VipLessonCore, Files = window.LessonFiles, I = window.AppI18n, app = window.AppWebView;
  const view = document.getElementById('view'), CL = window.CommunityLib, IDEAS = window.ES_CONTENT.ideas, LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'];
  const JOB = 'vz_vip_active_job', DRAFT = 'vz_vip_draft_', FORM = 'vz_crear_form';
  const geminiState = {};
  const form = Object.assign({ topic: '', level: LEVELS.includes(localStorage.getItem('vz_user_level')) ? localStorage.getItem('vz_user_level') : 'A1' }, store.get(FORM, {}));
  let control = null, tick = 0;

  const drop = (key) => { try { localStorage.removeItem(key); } catch (_) { return; } };
  const drafts = { get: (id) => store.get(DRAFT + id, null), set: (id, v) => store.set(DRAFT + id, v), del: (id) => drop(DRAFT + id) };
  function keys() {
    const list = store.get('vz_gemini_keys', []);
    return Array.isArray(list) ? list : [];
  }
  async function call(path, options) {
    let r;
    try { r = await fetch(path, options); } catch (_) { throw { kind: 'network' }; }
    return r;
  }
  const api = {
    async post(path, body) {
      const r = await call(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }), data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) throw { httpStatus: r.status, data };
      return data;
    },
    async get(path) {
      const r = await call(path), data = await r.json().catch(() => ({}));
      if (!r.ok || !data.ok) throw { httpStatus: r.status, data };
      return data;
    },
    async blob(path) { const r = await call(path); if (!r.ok) throw { httpStatus: r.status, data: {} }; return r.blob(); },
  };
  const wantImage = () => store.get('vz_cloudflare', []).length > 0;
  const makeGemini = (ctx) => Core.createGemini({ fetch: (url, init) => window.fetch(url, init), getKeys: keys, models: ctx.models, limits: ctx.limits, state: geminiState, signal: control.signal });
  const deps = (ui) => ({ ui, api, drafts, makeGemini, store: Files, onJob: (id) => store.set(JOB, { id, topic: form.topic, level: form.level }), wantImage });

  function home(message, code) {
    control = null; app.setTitle(t('c.title'));
    const job = store.get(JOB, null), kept = job && (job.written || drafts.get(job.id)), top = LEVELS.indexOf(form.level);
    const ideas = IDEAS.filter((x) => LEVELS.indexOf(x.from) <= top).slice(-8);
    view.innerHTML = `<h1>${esc(t('c.title'))}</h1><p class="vz-muted">${esc(t('c.sub'))}</p>
      ${message ? `<div class="vz-fb bad" role="alert"><p>${esc(message)}</p>${kept ? `<p>${esc(t('c.kept'))}</p>` : ''}</div>` : ''}
      ${job && !message ? `<p class="vz-note">${esc(t('c.unfinished', { topic: job.topic || t('c.any_topic') }))}</p>` : ''}
      ${job ? `<div class="vz-acts" style="margin-bottom:14px"><button type="button" class="vz-btn pri" id="resume">${esc(t(kept ? 'c.finish' : 'c.retry'))}</button></div>` : ''}
      ${code === 'no_key' || code === 'all_keys_invalid' ? `<div class="vz-acts" style="margin-bottom:14px"><button type="button" class="vz-btn" id="keys">${esc(t('c.keys'))}</button></div>` : ''}
      <form class="vz-card" id="form">
        <label class="vz-label" for="topic">${esc(t('c.topic'))}</label>
        <input class="vz-input" id="topic" maxlength="160" autocomplete="off" value="${esc(form.topic)}" placeholder="${esc(t('c.topic_ph'))}">
        <div class="vz-pick" role="group" aria-label="${esc(t('c.ideas'))}">${ideas.map((x) => `<button type="button" data-idea="${esc(x.id)}"><span aria-hidden="true">${esc(x.icon)}</span> ${esc(say(x.label, I.ui()))}</button>`).join('')}</div>
        <p class="vz-label" id="lv">${esc(t('c.level'))}</p>
        <div class="vz-pick" role="group" aria-labelledby="lv">${LEVELS.map((x) => `<button type="button" data-level="${x}" aria-pressed="${x === form.level}">${x}</button>`).join('')}</div>
        <p class="vz-muted">${esc(t('c.languages', { region: U.regionName(), support: I.nameOf(U.support()) }))}</p>
        <div class="vz-acts"><button type="submit" class="vz-btn pri">${esc(t('c.create'))}</button></div>
        <p class="vz-muted" style="margin:12px 0 0">${esc(t('c.cost'))}</p>
      </form>`;
    const topic = view.querySelector('#topic');
    const keep = () => { form.topic = topic.value.trim(); store.set(FORM, form); };
    topic.oninput = keep;
    view.querySelectorAll('[data-idea]').forEach((b) => { b.onclick = () => { topic.value = say(IDEAS.find((x) => x.id === b.dataset.idea).label, I.ui()); keep(); }; });
    view.querySelectorAll('[data-level]').forEach((b) => { b.onclick = () => { form.level = b.dataset.level; keep(); home(message, code); view.querySelector(`[data-level="${form.level}"]`).focus({ preventScroll: true }); }; });
    view.querySelector('#form').onsubmit = (e) => { e.preventDefault(); keep(); create({ requestId: Core.uid() }); };
    const resume = view.querySelector('#resume'); if (resume) resume.onclick = () => { form.topic = job.topic; form.level = job.level; create({ resumeJobId: job.id }); };
    const open = view.querySelector('#keys'); if (open) open.onclick = () => app.openKeys(t('c.title'));
  }

  function working(steps) {
    view.innerHTML = `<h1>${esc(t('c.working'))}</h1><p class="vz-muted">${esc(t('c.wait'))}</p>
      <ol class="vz-steps" role="status" aria-live="polite">${steps.map((s) => `<li id="st-${s}"><span class="ic" aria-hidden="true">○</span><span class="tx"><b>${esc(t('c.step_' + s))}</b><small></small></span></li>`).join('')}</ol>
      <div class="vz-acts"><button type="button" class="vz-btn" id="cancel">${esc(t('c.cancel'))}</button></div>`;
    view.querySelector('#cancel').onclick = cancel;
    const mark = { run: '…', ok: '✓', warn: '!', fail: '×', skip: '–' };
    return (id, state, text) => {
      const li = view.querySelector('#st-' + id); if (!li) return;
      li.className = state; li.querySelector('.ic').textContent = mark[state]; li.querySelector('small').textContent = text || '';
      const stop = view.querySelector('#cancel'); if (stop && !['prepare', 'generate', 'speak', 'time'].includes(id)) stop.hidden = true;
    };
  }
  function cancel() { if (control) control.abort(); }

  async function create(request) {
    if (control) return;
    if (!keys().length) { home(Core.KIND_VI.no_key, 'no_key'); return; }
    const mine = ++tick;
    control = new AbortController();
    const step = working(Core.STEPS.filter((x) => x !== 'image' || wantImage()));
    const r = await Core.createLesson(deps({ step }), Object.assign({ topic: form.topic, level: form.level }, request));
    if (mine !== tick) return;
    if (r.ok) { drop(JOB); drop(FORM); done(r.lesson, r.image === 'fail'); return; }
    if (r.retry === 'new') drop(JOB);
    if (r.code === 'storage') store.set(JOB, Object.assign(store.get(JOB, {}), { written: true }));
    home(r.retry === 'new' ? r.error + ' ' + t('c.again') : r.error, r.code);
  }

  const share = (id) => { if (CL && CL.state().consent) CL.share(id).catch((e) => console.warn('[community]', e)); };
  function done(lesson, noImage) {
    control = null;
    view.innerHTML = `<div class="vz-end"><div class="ico" aria-hidden="true">${esc(lesson.icon)}</div><h1>${esc(say(lesson.title, I.ui()))}</h1><p class="vz-muted">${esc(t('c.done'))}${noImage ? ' ' + esc(t('c.no_image')) : ''}</p>
      <div class="vz-acts"><button type="button" class="vz-btn pri" id="open">${esc(t('c.open'))}</button><button type="button" class="vz-btn" id="voice">${esc(t('a.make'))}</button><button type="button" class="vz-btn" id="more">${esc(t('c.more'))}</button></div></div>`;
    share(lesson.lessonId);
    view.querySelector('#voice').onclick = () => { location.href = 'crear.html?audio=' + encodeURIComponent(lesson.lessonId); };
    view.querySelector('#open').onclick = () => { location.href = 'leccion.html?id=' + encodeURIComponent(lesson.lessonId); };
    view.querySelector('#more').onclick = () => { form.topic = ''; home(); };
  }

  async function localize(id) {
    const lesson = await Files.get(id), support = U.support();
    if (!Files.valid(lesson)) { home(t('l.not_found')); return; }
    app.setTitle(t('c.localize'));
    const show = (message, code) => {
      control = null;
      view.innerHTML = `<h1>${esc(say(lesson.title, I.ui()))}</h1><p class="vz-muted">${esc(t('c.localize_sub', { support: I.nameOf(support) }))}</p>${message ? `<div class="vz-fb bad" role="alert"><p>${esc(message)}</p></div>` : ''}
        <div class="vz-acts"><button type="button" class="vz-btn pri" id="go">${esc(t('c.localize_go'))}</button>${code === 'no_key' ? `<button type="button" class="vz-btn" id="keys">${esc(t('c.keys'))}</button>` : ''}<button type="button" class="vz-btn" id="back">${esc(t('c.localize_back'))}</button></div>
        <p class="vz-muted" style="margin:12px 0 0">${esc(t('c.cost'))}</p>`;
      view.querySelector('#go').onclick = go;
      view.querySelector('#back').onclick = back;
      const open = view.querySelector('#keys'); if (open) open.onclick = () => app.openKeys(t('c.title'));
    };
    const back = () => { location.replace('leccion.html?id=' + encodeURIComponent(id)); };
    async function go() {
      if (control) return;
      if (!keys().length) { show(Core.KIND_VI.no_key, 'no_key'); return; }
      const mine = ++tick;
      control = new AbortController();
      working(['generate'])('generate', 'run', '');
      try {
        const plain = Object.assign({}, lesson); ['imageBlob', 'jobId', 'createdAt'].forEach((k) => delete plain[k]);
        await Core.localizeLesson(deps({}), plain, support);
        if (mine === tick) back();
      } catch (e) { if (mine === tick) show(Core.apiErrorVi(e, t('c.localize')), e.kind); }
    }
    show();
  }

  async function audio(id) {
    const V = window.LessonVoice, lesson = window.ES_CONTENT.lessons.find((x) => x.lessonId === id) || (window.WorkApi && window.WorkApi.owns(id) ? await window.WorkApi.lesson(id).catch(() => null) : await Files.get(id));
    if (!Files.valid(lesson)) { home(t('l.not_found')); return; }
    const script = await V.buildScript(lesson, U.support(), lesson.targetLocale || U.locale()), back = () => { location.replace('leccion.html?id=' + encodeURIComponent(id)); };
    app.setTitle(t('a.make'));
    async function show(message, code) {
      control = null;
      const found = await V.find(lesson, script), ready = found.state === 'ready';
      view.innerHTML = `<h1>${esc(say(lesson.title, I.ui()))}</h1><p class="vz-muted">${esc(t(ready ? 'a.time_sub' : 'a.sub', { support: I.nameOf(U.support()) }))}</p>
        ${message ? `<div class="vz-fb bad" role="alert"><p>${esc(message)}</p></div>` : ''}${found.sent ? `<p class="vz-note">${esc(t('a.unknown'))}</p>` : ''}
        <div class="vz-acts"><button type="button" class="vz-btn pri" id="go">${esc(t(ready ? 'a.time_again' : 'a.go'))}</button>${code === 'no_key' ? `<button type="button" class="vz-btn" id="keys">${esc(t('c.keys'))}</button>` : ''}<button type="button" class="vz-btn" id="back">${esc(t('c.localize_back'))}</button></div>
        <p class="vz-muted" style="margin:12px 0 0">${esc(t(ready ? 'a.time_cost' : 'a.cost'))}</p>`;
      view.querySelector('#go').onclick = () => go(ready);
      view.querySelector('#back').onclick = back;
      const open = view.querySelector('#keys'); if (open) open.onclick = () => app.openKeys(t('c.title'));
    }
    async function go(ready) {
      if (control) return;
      if (!keys().length) { show(Core.KIND_VI.no_key, 'no_key'); return; }
      const mine = ++tick; let step = null, at = ready ? 'time' : 'speak';
      control = new AbortController();
      try {
        step = working(ready ? ['time'] : ['speak', 'time']); step(at, 'run', '');
        const config = await api.get('/api/vip/lesson/config');
        const gemini = Core.createGemini({ fetch: (url, init) => window.fetch(url, init), getKeys: keys, models: [], ttsModels: config.tts_models, ttsVoiceCatalog: config.tts_voice_catalog, limits: config.limits, state: geminiState, signal: control.signal });
        const tools = { gemini, store: V.store };
        if (!ready) {
          await window.parent.AppTts.run('lesson:' + V.recordId(lesson, script), async (budget) => {
            budget.spend();
            try { return await V.speak(tools, lesson, script); } catch (e) { if (e.kind === 'quota') budget.pause(); throw e; }
          }, control.signal);
          if (mine !== tick) return; step('speak', 'ok', ''); at = 'time'; step('time', 'run', '');
        }
        const timeline = await V.time(tools, lesson, script);
        if (mine !== tick) return;
        if (timeline.state === 'failed') show(t('a.time_failed')); else back();
      } catch (e) {
        if (mine !== tick) return;
        const text = e.name === 'ScriptError' ? t('a.bad_script') : e.kind === 'tts_budget' || e.kind === 'tts_paused' ? U.ttsNote(e) : Core.apiErrorVi(e, t('a.make'));
        show(at === 'time' && !ready ? t('a.saved_no_time') + ' ' + text : text, e.kind);
      }
    }
    show();
  }

  U.back(() => { if (!control) return false; cancel(); return true; });
  window.addEventListener('pagehide', cancel);
  const params = new URLSearchParams(location.search);
  if (params.get('localize')) localize(params.get('localize')); else if (params.get('audio')) audio(params.get('audio')); else home();
})();
