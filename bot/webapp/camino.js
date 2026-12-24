(function () {
  'use strict';
  const U = window.EsUI, { t: tr, esc, say } = U, t = (k, v) => tr('m.' + k, v), app = window.AppWebView, view = document.getElementById('view');
  const LEVELS = window.COURSE, byLevel = (id) => LEVELS.find((x) => x.level === id), KEY = 'vz_course', NOTHING = -1;
  const S = Object.assign({ level: LEVELS[0].level, goals: {}, read: {}, final: {}, bad: {} }, U.store.get(KEY, {}));
  if (!byLevel(S.level)) S.level = LEVELS[0].level;
  const save = () => U.store.set(KEY, S);
  const items = new Map();
  LEVELS.forEach((L) => { L.goals.forEach((g) => { items.set(g.pick.id, g.pick); g.tasks.forEach((x) => items.set(x.id, x)); }); items.set(L.question.id, L.question); items.set(L.final.id, L.final); });
  let at = 'home', card = null, playing = 0;

  const btn = (act, label, pri) => `<button type="button" class="vz-btn${pri ? ' pri' : ''}" data-a="${act}">${esc(label)}</button>`;
  const bar = (i, n) => `<div class="vz-bar"><span>${i}/${n}</span><i aria-hidden="true"><b style="width:${Math.round((i - 1) * 100 / n)}%"></b></i></div>`;
  const line = (es) => `<p class="vz-line"><span lang="es">${esc(es)}</span>${U.sayBtn(es)}</p>`;
  function paint(name, html) { at = name; playing++; U.voice.stop(); if (card) { card.stop(); card = null; } view.innerHTML = html; app.setTitle(t('title')); window.scrollTo(0, 0); }
  function put(item, opts) { card = U.card(view.querySelector('#slot'), item, Object.assign({ module: 'lesson', mic: true, onError: () => { S.bad[item.id] = 1; save(); } }, opts)); }
  function log(activity, skill, key, outcome) {
    window.LearningEvents.record({ event_id: `course:${key}:${outcome}:${U.sid}`, source_module: 'lesson', activity_type: activity, skill, target_type: 'topic', target_key: 'course-' + key.replace(/[^a-z0-9-]/gi, '-'), outcome, level: S.level, occurred_at: Date.now(), metadata: { locale: U.locale(), support: U.support() } });
  }

  function home() {
    const L = byLevel(S.level), done = L.goals.filter((g) => S.goals[g.id] === 3).length, bad = Object.keys(S.bad).filter((id) => items.has(id)).length;
    const row = (act, icon, title, sub, tag) => `<li><button type="button" class="vz-row" ${act}><span class="ic" aria-hidden="true">${icon}</span><span class="tx"><b>${esc(title)}</b>${sub ? `<small>${esc(sub)}</small>` : ''}${tag || ''}</span></button></li>`;
    paint('home', `<p class="vz-muted" id="lv">${esc(t('level'))}</p><div class="vz-chips even" role="group" aria-labelledby="lv">${LEVELS.map((x) => `<button type="button" data-level="${x.level}" aria-pressed="${x.level === S.level}">${x.level}</button>`).join('')}</div>
      <p>${esc(t('progress', { done, total: L.goals.length, level: L.level }))}</p>
      <div class="vz-acts" style="margin:0 0 14px">${bad ? btn('review', t('review', { n: bad }), true) : ''}${LEVELS.length > 1 ? btn('place', t('find')) : ''}</div>
      <ul class="vz-rows">${L.goals.map((g, i) => { const s = S.goals[g.id] || 0; return row(`data-goal="${i}"`, ['○', '◔', '◑', '✓'][s], say(g.title), '', s ? `<span class="vz-tag${s === 3 ? '' : ' due'}">${esc(t('s' + s))}</span>` : ''); }).join('')}
      ${row('data-a="read"', '🎧', t('read'), '', S.read[L.level] ? `<span class="vz-tag">✓ ${esc(tr('l.done_mark'))}</span>` : '')}${row('data-a="final"', '🎯', t('final'), t('final_sub'), S.final[L.level] ? `<span class="vz-tag">✓ ${esc(t('s3'))}</span>` : '')}</ul>
      <div class="vz-acts"><button type="button" class="vz-btn" data-a="verbs">${esc(tr('home.t_verbs'))}</button></div><p class="vz-muted" style="margin-top:16px">${esc(t('not_cert'))}${L.reviewed ? '' : ` ${esc(t('unreviewed'))}`}</p>`);
  }

  const other = (item) => (item.alt ? `<p class="vz-muted">${esc(t('alt'))}</p>${line(item.alt)}` : '');
  function goal(i) {
    const g = byLevel(S.level).goals[i], up = (n) => { S.goals[g.id] = Math.max(S.goals[g.id] || 0, n); save(); };
    const step = (n) => {
      if (n === 3) {
        const s = S.goals[g.id] || 0; log('topic_practice_complete', 'speaking', g.id, 'completed');
        paint('done', `<div class="vz-end"><div class="ico" aria-hidden="true">${s === 3 ? '✅' : '🌱'}</div><h1>${esc(t('goal_done'))}</h1><p class="vz-prompt">${esc(say(g.title))}</p><p>${esc(t('s' + s))}</p><div class="vz-acts">${s < 3 ? `<button type="button" class="vz-btn" data-goal="${i}">${esc(tr('p.again'))}</button>` : ''}${btn('home', t('back'), true)}</div></div>`);
        return;
      }
      const item = n ? g.tasks[n - 1] : g.pick;
      paint('goal', `${bar(n + 1, 3)}<div id="slot"></div><div id="more"></div>`);
      const lead = [t('which'), `${t('guided')}. ${t('try', { cue: say(item.cue || {}) })}`, t('free')][n];
      put(item, { why: lead, onNext: () => step(n + 1), onDone: ({ independent }) => { if (n === 0) up(1); else if (n === 1) up(2); else if (independent) { up(3); delete S.bad[item.id]; save(); } view.querySelector('#more').innerHTML = other(item); } });
    };
    step(0);
  }

  function readAll(lines) {
    const mine = ++playing; let i = 0;
    U.voice.stop();
    const next = () => { if (mine !== playing || i >= lines.length) return; U.voice.play(lines[i++], 'female', null, 0.88); const wait = () => { if (mine !== playing) return; if (window.speechSynthesis.speaking) setTimeout(wait, 150); else next(); }; setTimeout(wait, 350); };
    next();
  }
  function read() {
    const L = byLevel(S.level), voice = U.voice.supported();
    paint('read', `<h1>${esc(t('read'))}</h1>${voice ? `<p class="vz-muted">${esc(t('listen_first'))}</p><div class="vz-acts" style="margin:0 0 14px">${btn('play', t('play'), true)}${btn('show', t('show'))}</div>` : ''}<div id="text" class="vz-card"${voice ? ' hidden' : ''}>${L.text.map(line).join('')}</div><div id="slot"></div>`);
    put(L.question, { onNext: home, nextLabel: t('back'), onDone: ({ failed }) => { if (!failed) { S.read[L.level] = 1; save(); } view.querySelector('#text').hidden = false; log('listening_complete', 'reading', L.question.id, failed ? 'partial' : 'completed'); } });
  }
  function final() {
    const L = byLevel(S.level), F = L.final;
    paint('final', `<h1>${esc(t('final'))} · ${L.level}</h1><p class="vz-muted">${esc(t('final_sub'))}</p><div id="slot"></div><div id="more"><details><summary>${esc(t('fail'))}</summary><div class="vz-ex"><p class="es" lang="es">${esc(F.fail)}</p><small>${esc(say(F.why))}</small></div></details></div>`);
    put(F, { onNext: home, nextLabel: t('back'), onDone: ({ independent }) => { if (independent) { S.final[L.level] = 1; delete S.bad[F.id]; save(); } log('topic_practice_complete', 'writing', F.id, independent ? 'completed' : 'partial'); view.querySelector('#more').insertAdjacentHTML('afterbegin', other(F)); } });
  }

  function review() {
    const list = Object.keys(S.bad).filter((id) => items.has(id)).slice(0, 10);
    const step = (i) => {
      if (i >= list.length) { home(); return; }
      const item = items.get(list[i]);
      paint('review', `${bar(i + 1, list.length)}<div id="slot"></div><div id="more"></div>`);
      put(item, { onNext: () => step(i + 1), onDone: ({ independent }) => { if (independent) { delete S.bad[item.id]; save(); } view.querySelector('#more').innerHTML = other(item); } });
    };
    step(0);
  }

  function place() {
    const asks = LEVELS.map((L) => [L.goals[0].pick, L.goals[3].pick, L.goals[4].pick, L.question]), got = { use: NOTHING, read: NOTHING };
    const finish = () => {
      const best = Math.min(LEVELS.length - 1, Math.min(got.use, got.read) + 1), name = (n) => (n < 0 ? t('below') : LEVELS[n].level);
      S.level = LEVELS[best].level; save(); log('placement_complete', 'general', 'placement', 'completed');
      paint('placed', `<div class="vz-end"><div class="ico" aria-hidden="true">🧭</div><h1>${esc(t('place_done', { level: S.level }))}</h1><p>${esc(t('place_use', { level: name(got.use) }))}<br>${esc(t('place_read', { level: name(got.read) }))}</p><p class="vz-muted">${esc(t('place_pick'))}</p><div class="vz-acts">${btn('home', t('back'), true)}</div></div>`);
    };
    const step = (n, k, ok) => {
      if (k === 4) {
        const use = ok.slice(0, 3).filter(Boolean).length >= 2;
        if (use && got.use === n - 1) got.use = n;
        if (ok[3] && got.read === n - 1) got.read = n;
        if ((!use && !ok[3]) || n === LEVELS.length - 1) finish(); else step(n + 1, 0, []);
        return;
      }
      const item = asks[n][k];
      paint('place', `${n || k ? '' : `<p class="vz-muted">${esc(t('place_sub'))}</p>`}${k === 3 ? `<div class="vz-card">${LEVELS[n].text.map((x) => `<p lang="es">${esc(x)}</p>`).join('')}</div>` : `<p class="vz-why">${esc(t('which'))}</p>`}<p class="vz-prompt" lang="${esc(U.support())}">${esc(say(item.prompt))}</p>
        <div class="vz-opts">${item.choices.map((x, i) => `<button type="button" class="vz-opt" data-pick="${i}" lang="es">${esc(x)}</button>`).join('')}</div><div class="vz-acts"><button type="button" class="vz-btn ghost" data-pick="${NOTHING}">${esc(t('skip'))}</button></div>`);
      view.querySelectorAll('[data-pick]').forEach((b) => { b.onclick = () => step(n, k + 1, ok.concat(Number(b.dataset.pick) === item.correct)); });
    };
    step(0, 0, []);
  }

  const ACTS = { home, read, final, review, place, verbs: () => { location.href = 'grammar.html#/verbs'; }, play: () => readAll(byLevel(S.level).text), show: () => { view.querySelector('#text').hidden = false; } };
  view.addEventListener('click', (e) => {
    const x = (s) => e.target.closest(s), a = x('button[data-a]'), g = x('[data-goal]'), l = x('[data-level]');
    if (a && !a.closest('.vz-card') && ACTS[a.dataset.a]) ACTS[a.dataset.a]();
    else if (g) goal(Number(g.dataset.goal));
    else if (l) { S.level = l.dataset.level; save(); home(); }
  });
  U.back(() => { if (at === 'home') return false; home(); return true; });
  home();
})();
