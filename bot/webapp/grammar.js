(function () {
  'use strict';
  const U = window.EsUI, { t, esc, say } = U, C = window.ES_CONTENT, G = U.grader, app = window.AppWebView;
  const view = document.getElementById('view'), TOPICS = C.grammar.topics, V = C.verbs;
  const PROGRESS = 'vz_grammar_progress_v1', DAY = 86400000, STEPS = [1, 3, 7, 14];
  const ui = (o) => say(o, window.AppI18n.ui());
  const progress = () => U.store.get(PROGRESS, {});
  const due = () => { const p = progress(), now = Date.now(); return TOPICS.filter((x) => p[x.id] && p[x.id].next && p[x.id].next <= now); };
  let hidePronouns = U.store.get('vz_verbs_hide', false), card = null;

  const go = (hash) => { location.hash = hash; };
  const row = (icon, title, sub, tag, hash) => `<li><button type="button" class="vz-row" data-go="${esc(hash)}"><span class="ic" aria-hidden="true">${icon}</span><span class="tx"><b>${title}</b><small>${sub}</small>${tag}</span></button></li>`;
  function tabs(on) {
    return `<div class="vz-tabs" role="tablist">${[['', 'g.topics'], ['verbs', 'g.verbs'], ['contrasts', 'g.contrasts']].map(([k, l]) => `<button type="button" role="tab" aria-selected="${k === on}" data-go="#/${k}">${esc(t(l))}</button>`).join('')}</div>`;
  }
  function paint(html, title) {
    U.voice.stop(); if (card) { card.stop(); card = null; }
    view.innerHTML = html; window.scrollTo(0, 0); app.setTitle(title || t('g.title'));
  }
  const example = (x) => { const es = U.regional(x.es), g = U.gloss(x.gloss); return `<div class="vz-ex"><p class="vz-line es"><span lang="es">${esc(es)}</span>${U.sayBtn(es)}</p>${g ? `<small lang="${esc(U.support())}">${esc(g)}</small>` : ''}</div>`; };

  function home() {
    const p = progress(), d = due();
    paint(`${tabs('')}${d.length ? `<div class="vz-acts" style="margin:0 0 14px"><button type="button" class="vz-btn pri" data-go="#/review">${esc(t('g.review', { n: d.length }))}</button></div>` : ''}
      <ul class="vz-rows">${TOPICS.map((x) => { const m = p[x.id]; return row(x.icon, esc(ui(x.title)), esc(ui(x.goal)), m ? `<span class="vz-tag${d.includes(x) ? ' due' : ''}">${esc(d.includes(x) ? t('g.due') : t('g.mastery', { m: m.m }))}</span>` : '', '#/topic/' + x.id); }).join('')}</ul>`);
  }
  function topic(id) {
    const x = TOPICS.find((k) => k.id === id); if (!x) return home();
    const L = U.support();
    paint(`<h1>${esc(ui(x.title))}</h1><p class="vz-muted">${esc(ui(x.goal))}</p>
      <section class="vz-card" lang="${esc(L)}">${x.explain.map((e) => `<p>${esc(say(e))}</p>`).join('')}</section>
      <h2>${esc(t('g.pattern'))}</h2><section class="vz-card" lang="es">${x.pattern.map((e) => `<p>${esc(e)}</p>`).join('')}</section>
      <h2>${esc(t('g.examples'))}</h2><section class="vz-card">${x.examples.map(example).join('')}</section>
      <h2>${esc(t('g.mistakes'))}</h2><section class="vz-card">${x.mistakes.map((m) => `<div class="vz-ex"><p class="vz-muted" lang="${esc(L)}">${esc(say(m.situation))}</p><p lang="es"><span class="vz-wrong">${esc(m.wrong)}</span></p><p class="vz-line" lang="es"><span class="vz-right">${esc(m.right)}</span>${U.sayBtn(m.right)}</p><small lang="${esc(L)}">${esc(say(m.why))}</small></div>`).join('')}</section>
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-go="#/drill/${esc(x.id)}">${esc(t('g.practice'))}</button>${x.verb ? `<button type="button" class="vz-btn" data-go="#/verbs/${esc(x.verb)}">${esc(x.verb)}</button>` : ''}</div>`, ui(x.title));
  }
  function saveTopic(id, ok, n) {
    const all = progress(), old = all[id] || { n: 0, step: 0 }, m = Math.round(ok * 100 / n), today = new Date().toDateString();
    const again = old.last && new Date(old.last).toDateString() === today;
    const step = m < 80 ? 0 : again ? old.step || 0 : Math.min((old.n ? old.step || 0 : -1) + 1, STEPS.length - 1);
    all[id] = { m, step, n: (old.n || 0) + 1, last: Date.now(), next: Date.now() + STEPS[step] * DAY };
    U.store.set(PROGRESS, all);
    window.LearningEvents.snapshot('grammar', { items: TOPICS.filter((x) => all[x.id]).map((x) => ({ id: x.id, title: ui(x.title), level: x.level, m: all[x.id].m, next: all[x.id].next, last: all[x.id].last, n: all[x.id].n })), total: TOPICS.length });
  }
  function drill(ids, isReview) {
    const queue = ids.flatMap((id) => { const x = TOPICS.find((k) => k.id === id); return x ? U.pick(x.drills, isReview ? 3 : 5).map((item) => ({ id, item })) : []; });
    if (!queue.length) return home();
    const score = {}; let at = 0;
    const step = () => {
      const q = queue[at];
      if (!q) {
        Object.entries(score).forEach(([id, s]) => {
          saveTopic(id, s.ok, s.n);
          window.LearningEvents.record({ event_id: `grammar:${U.sid}:${id}:${Date.now().toString(36)}`, source_module: 'grammar', activity_type: 'topic_practice_complete', skill: 'grammar', target_type: 'grammar_topic', target_key: id, outcome: s.ok === s.n ? 'correct' : 'partial', score: s.ok, max_score: s.n, level: TOPICS.find((k) => k.id === id).level, occurred_at: Date.now() });
        });
        if (isReview) window.LearningEvents.record({ event_id: `grammar:${U.sid}:review:${Date.now().toString(36)}`, source_module: 'grammar', activity_type: 'grammar_review_complete', skill: 'grammar', outcome: 'completed', occurred_at: Date.now() });
        const all = Object.values(score).reduce((a, s) => [a[0] + s.ok, a[1] + s.n], [0, 0]);
        paint(`<div class="vz-end" role="status"><div class="ico" aria-hidden="true">🎉</div><h1>${esc(t('p.done_title'))}</h1><p class="vz-muted">${esc(t('g.done', { ok: all[0], n: all[1] }))}</p><div class="vz-acts"><button type="button" class="vz-btn pri" data-go="#/">${esc(t('g.topics'))}</button></div></div>`);
        return;
      }
      paint(`<div class="vz-bar"><span>${esc(t('p.progress', { n: at + 1, total: queue.length }))}</span><i aria-hidden="true"><b style="width:${Math.round(at * 100 / queue.length)}%"></b></i></div><div id="slot"></div>`, t('g.practice'));
      card = U.card(view.querySelector('#slot'), q.item, { module: 'grammar', onNext: () => { at++; step(); }, onDone: ({ independent }) => { const s = score[q.id] = score[q.id] || { ok: 0, n: 0 }; s.n++; if (independent) s.ok++; } });
    };
    step();
  }

  const shown = (i) => (i === 4 ? U.locale() === 'es-ES' : true);
  const person = (i) => (i === 5 && U.locale() === 'es-MX' ? 'ellos/ellas/ustedes' : V.persons[i]);
  function finder(value) {
    const r = G.lookup(value), use = (u) => `<li lang="es"><b>${esc(u.verb)}</b> · <span lang="${esc(window.AppI18n.ui())}">${esc(ui(V.tenses[u.tense]))}</span> · ${esc(V.persons[u.person])}</li>`;
    if (!value.trim()) return '';
    if (r.exact) return `<p>${esc(t('g.found', { form: value.trim() }))}</p><ul class="vz-dl">${r.uses.map(use).join('')}</ul>${new Set(r.uses.map((u) => u.verb + u.tense)).size > 1 || new Set(r.uses.map((u) => u.person)).size > 1 ? `<p class="vz-muted">${esc(t('g.ambiguous'))}</p>` : ''}`;
    if (r.uses.length) return `<p>${esc(t('g.near', { form: [...new Set(r.uses.map((u) => u.form))].join(', ') }))}</p>`;
    return `<p>${esc(t('g.not_found'))}</p>`;
  }
  function verbs(verb, tense) {
    const list = V.featured, v = list.includes(verb) ? verb : list[0], T = Object.keys(V.verbs[v]).filter((k) => Array.isArray(V.verbs[v][k])), ten = T.includes(tense) ? tense : 'present';
    paint(`${tabs('verbs')}<form class="vz-find" role="search"><input type="search" id="find" lang="es" autocapitalize="off" autocomplete="off" spellcheck="false" aria-label="${esc(t('g.find'))}" placeholder="${esc(t('g.find_hint'))}"></form><div id="found" aria-live="polite"></div>
      <div class="vz-chips" role="group" aria-label="${esc(t('g.verbs'))}">${list.map((x) => `<button type="button" lang="es" aria-pressed="${x === v}" data-go="#/verbs/${x}/${ten}">${x}</button>`).join('')}</div>
      ${T.length > 1 ? `<div class="vz-chips" role="group" aria-label="${esc(t('g.tense'))}">${T.map((x) => `<button type="button" aria-pressed="${x === ten}" data-go="#/verbs/${v}/${x}">${esc(ui(V.tenses[x]))}</button>`).join('')}</div>` : ''}
      <section class="vz-card"><h1 lang="es" style="margin-top:0">${esc(v)}</h1><table class="vz-table"><tbody>${V.verbs[v][ten].map((f, i) => (shown(i) && f ? `<tr>${hidePronouns ? '' : `<th scope="row" lang="es">${esc(person(i))}</th>`}<td lang="es">${esc(f)}</td></tr>` : '')).join('')}</tbody></table>
      <div class="vz-acts"><button type="button" class="vz-btn" id="pron" aria-pressed="${hidePronouns}">${esc(t(hidePronouns ? 'g.show_pron' : 'g.hide_pron'))}</button></div></section>
      <p class="vz-muted">${esc(t('g.usted_note'))} ${esc(t(U.locale() === 'es-ES' ? 'g.vos_note_es' : 'g.vos_note_mx'))}</p>
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-go="#/conj/${esc(v)}">${esc(t('g.practice'))}</button></div>`, t('g.verbs'));
    const box = view.querySelector('#found'), input = view.querySelector('#find');
    input.oninput = () => { box.innerHTML = input.value.trim() ? `<section class="vz-card">${finder(input.value)}</section>` : ''; };
    view.querySelector('form').onsubmit = (e) => { e.preventDefault(); input.blur(); };
    view.querySelector('#pron').onclick = () => { hidePronouns = !hidePronouns; U.store.set('vz_verbs_hide', hidePronouns); verbs(v, ten); view.querySelector('#pron').focus({ preventScroll: true }); };
  }
  function conj(verb) {
    const goal = G.goals['conj_' + verb]; if (!goal) return verbs();
    const list = U.pick(goal.items, 5); let at = 0, ok = 0;
    const step = () => {
      if (!list[at]) {
        window.LearningEvents.record({ event_id: `grammar:${U.sid}:conj:${verb}:${Date.now().toString(36)}`, source_module: 'grammar', activity_type: 'drill_complete', skill: 'grammar', target_type: 'topic', target_key: verb, outcome: 'completed', score: ok, max_score: list.length, occurred_at: Date.now() });
        paint(`<div class="vz-end" role="status"><div class="ico" aria-hidden="true">🎉</div><h1>${esc(t('p.done_title'))}</h1><p class="vz-muted">${esc(t('g.done', { ok, n: list.length }))}</p><div class="vz-acts"><button type="button" class="vz-btn pri" data-go="#/verbs/${esc(verb)}">${esc(t('g.verbs'))}</button></div></div>`);
        return;
      }
      paint(`<div class="vz-bar"><span>${esc(t('p.progress', { n: at + 1, total: list.length }))}</span><i aria-hidden="true"><b style="width:${Math.round(at * 100 / list.length)}%"></b></i></div><div id="slot"></div>`, verb);
      card = U.card(view.querySelector('#slot'), list[at], { module: 'grammar', onNext: () => { at++; step(); }, onDone: ({ independent }) => { if (independent) ok++; } });
    };
    step();
  }
  function contrasts() {
    const L = U.support();
    paint(`${tabs('contrasts')}<p class="vz-muted">${esc(t('g.both_right'))}</p>${C.grammar.contrasts.map((c) => `<section class="vz-card" data-c="${esc(c.id)}"><h1 lang="es" style="margin-top:0">${esc(say(c.title))}</h1>${c.options.map((o) => `<div class="vz-ex"><p class="vz-line es"><span lang="es">${esc(o.es)}</span>${U.sayBtn(o.es)}</p><p lang="${esc(L)}">${esc(say(o.meaning))}</p><small lang="${esc(L)}">${esc(t('g.situation'))}: ${esc(say(o.situation))}</small></div>`).join('')}<div class="slot"></div></section>`).join('')}`, t('g.contrasts'));
    C.grammar.contrasts.forEach((c) => {
      const slot = view.querySelector(`[data-c="${c.id}"] .slot`), at = Math.floor(Math.random() * c.options.length);
      slot.innerHTML = `<h2>${esc(t('g.which'))}</h2><p lang="${esc(L)}">${esc(say(c.options[at].situation))}</p><div class="vz-opts">${c.options.map((o, i) => `<button type="button" class="vz-opt" data-i="${i}" lang="es">${esc(o.es)}</button>`).join('')}</div><div class="vz-fb" role="status"></div>`;
      slot.querySelectorAll('.vz-opt').forEach((b) => { b.onclick = () => {
        const right = Number(b.dataset.i) === at, fb = slot.querySelector('.vz-fb');
        b.classList.add(right ? 'right' : 'wrong'); fb.className = 'vz-fb ' + (right ? 'good' : 'bad');
        fb.innerHTML = `<p>${esc(right ? t('l.correct') : say(c.options[Number(b.dataset.i)].meaning))}</p>`;
        if (right) slot.querySelectorAll('.vz-opt').forEach((x) => { x.disabled = true; }); else b.disabled = true;
      }; });
    });
  }

  function route() {
    const [, name, a, b] = location.hash.split('/');
    if (name === 'topic') topic(a);
    else if (name === 'drill') drill([a]);
    else if (name === 'review') { const d = due(); if (d.length) drill(d.slice(0, 3).map((x) => x.id), true); else { home(); view.insertAdjacentHTML('afterbegin', `<p class="vz-note" role="status">${esc(t('g.no_review'))}</p>`); } }
    else if (name === 'verbs') verbs(a, b);
    else if (name === 'conj') conj(a);
    else if (name === 'contrasts') contrasts();
    else home();
  }
  view.addEventListener('click', (e) => {
    const b = e.target.closest('[data-go]'); if (!b) return;
    if (location.hash === b.dataset.go || (!location.hash && b.dataset.go === '#/')) route(); else go(b.dataset.go);
  });
  const parent = () => {
    const [, name, a] = location.hash.split('/');
    if (name === 'drill') return '#/topic/' + a;
    if (name === 'conj') return '#/verbs/' + a;
    return name === 'topic' || name === 'review' ? '#/' : '';
  };
  U.back(() => { const up = parent(); if (!up) return false; go(up); return true; });
  window.addEventListener('hashchange', route);
  const wanted = new URLSearchParams(location.search).get('topic');
  if (wanted && !location.hash && TOPICS.some((x) => x.id === wanted)) history.replaceState(null, '', '#/topic/' + wanted);
  route();
})();
