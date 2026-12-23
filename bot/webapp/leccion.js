(function () {
  'use strict';
  const U = window.EsUI, { t, esc, say } = U, C = window.ES_CONTENT, G = U.grader, LV = window.LessonView, app = window.AppWebView;
  const view = document.getElementById('view'), LOCAL = C.lessons;
  const ui = (o) => say(o, window.AppI18n.ui());
  const cards = new Set();
  let L = null, S = null;

  const valid = (x) => !!(x && x.schemaVersion === 1 && x.target === 'es' && x.lessonId && Array.isArray(x.scenes) && Array.isArray(x.segments) && x.roleplay && x.roleplay.nodes);
  function downloaded(id) {
    return new Promise((done) => {
      let r; try { r = indexedDB.open('vozneli_lesson_files', 1); } catch (_) { done(null); return; }
      r.onupgradeneeded = () => r.result.createObjectStore('lessons', { keyPath: 'lessonId' });
      r.onerror = () => done(null);
      r.onsuccess = () => { const db = r.result, q = db.transaction('lessons').objectStore('lessons').get(id); q.onsuccess = () => { db.close(); done(q.result || null); }; q.onerror = () => { db.close(); done(null); }; };
    });
  }
  async function resolve(id) {
    const local = LOCAL.find((x) => x.lessonId === id);
    if (local) return { source: 'local', lesson: local };
    const file = await downloaded(id);
    return valid(file) ? { source: 'downloaded', lesson: file } : { source: 'create', lesson: null };
  }

  const key = () => 'vz_lesson_' + L.lessonId;
  function load() { const x = U.store.get(key(), null); return x && x.revision === L.revision ? x : { revision: L.revision, done: {}, errors: {}, path: [], node: L.roleplay.start, completed: 0 }; }
  const save = () => U.store.set(key(), S);
  const seg = (id) => L.segments.find((x) => x.id === id);
  const who = (id) => L.characters.find((c) => c.characterId === id);
  const acts = (type) => L.activities.filter((a) => a.type === type);

  function list() {
    app.setTitle(t('l.title')); view.className = 'vz-page';
    view.innerHTML = `<ul class="vz-rows">${LOCAL.map((x) => {
      const p = LV.progress(x.lessonId), s = U.store.get('vz_lesson_' + x.lessonId, {});
      return `<li><button type="button" class="vz-row" data-id="${esc(x.lessonId)}"><span class="ic" aria-hidden="true">${esc(x.icon)}</span><span class="tx"><b>${esc(ui(x.title))}</b><small>${esc(x.level)} · ${esc(ui(x.goal))}</small>${s.completed ? `<span class="vz-tag">✓ ${esc(t('l.done_mark'))}</span>` : p && p.d ? `<span class="vz-tag due">${p.d}/${p.n}</span>` : ''}</span></button></li>`;
    }).join('')}</ul>`;
    view.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => open(b.dataset.id); });
  }

  function introHtml() {
    return `<p class="vz-muted">${esc(t('l.goal'))}</p><p class="vz-prompt">${esc(ui(L.goal))}</p>${L.audio.state === 'ready' ? '' : `<p class="vz-note" id="audioState">${esc(t('l.no_audio'))}${U.voice.supported() ? ' ' + esc(t('l.device_voice')) + '.' : ''}</p>`}
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-open="dialogue">${esc(t('l.start'))}</button></div>`;
  }
  function dialogueHtml() {
    const order = [];
    return `<div class="vz-acts" style="margin:0 0 12px"><button type="button" class="vz-btn" id="meaning" aria-pressed="false">${esc(t('l.show_meaning'))}</button></div>${L.scenes.map((sc) => `<section class="vz-scene"><h2>${esc(ui(sc.title))}</h2>${sc.segmentIds.map((id) => {
      const x = seg(id), c = who(x.characterId);
      if (x.kind === 'guide') return `<p class="vz-guide" lang="${esc(U.support())}">${esc(say(x.text))}</p>`;
      if (!order.includes(x.characterId)) order.push(x.characterId);
      const es = U.regional(x.text), g = U.gloss(x.gloss);
      return `<div class="vz-chat"><div class="vz-bub${order.indexOf(x.characterId) % 2 ? ' r' : ''}" data-seg="${esc(x.id)}"><span class="who">${esc(c.name)}</span><span class="vz-line">${g ? `<button type="button" class="ln" aria-expanded="false"><span lang="es">${esc(es)}</span><span class="mean" lang="${esc(U.support())}" hidden>${esc(g)}</span></button>` : `<span lang="es">${esc(es)}</span>`}${U.sayBtn(es, c.gender)}</span></div></div>`;
    }).join('')}</section>`).join('')}`;
  }
  function wordsHtml() {
    return `<p class="vz-muted">${esc(t('l.tap_word'))}</p>${L.glossary.map((w) => { const es = U.regional(w.text); return `<div class="vz-word"><button type="button" class="flip" aria-expanded="false"><b lang="es">${esc(es)}</b><small lang="${esc(U.support())}" hidden>${esc(say(w.gloss))}${w.note ? '. ' + esc(say(w.note)) : ''}</small></button>${U.sayBtn(es)}</div>`; }).join('')}`;
  }
  const slots = (type) => acts(type).map((a) => `<div class="slot" data-act="${esc(a.id)}"></div>`).join('');

  function sections() {
    const make = (id, icon, label, html) => ({ id, icon, title: t('l.' + label), short: t('l.' + label), html });
    return [make('intro', '🎯', 'intro', introHtml()), make('dialogue', '💬', 'dialogue', dialogueHtml()), make('vocab', '📚', 'words', wordsHtml()), make('quiz', '✅', 'choose', slots('choice')),
      make('write', '✍️', 'write', slots('open')), make('speak', '🎭', 'roleplay', '<div id="rp"></div>'), make('practice', '🔁', 'transfer', slots('transfer')), make('review', '🏁', 'wrap', '<div id="wrap"></div>')];
  }
  const GROUP = { quiz: 'choice', write: 'open', practice: 'transfer' };
  function settle() {
    Object.entries(GROUP).forEach(([page, type]) => { if (acts(type).every((a) => S.done[a.id])) LV.complete(page); });
    if (S.path.length && L.roleplay.nodes[S.node].end) LV.complete('speak');
    if (S.completed) LV.complete('review');
  }
  function mountActivity(a) {
    const slot = view.querySelector(`[data-act="${a.id}"]`), item = G.items[a.item];
    if (S.done[a.id]) {
      slot.innerHTML = `<div class="vz-card ok"><p class="vz-prompt" lang="${esc(U.support())}">${esc(say(item.prompt))}</p><p class="vz-tag">✓ ${esc(t('l.done_mark'))}</p><p class="vz-line"><span lang="es">${esc(item.mode === 'choice' ? item.choices[item.correct] : U.regional(item.model))}</span></p></div>`;
      return;
    }
    cards.add(U.card(slot, a.item, { module: 'lesson', mic: item.mode === 'open', onError: ({ code }) => { S.errors[a.item] = { code, fixed: false }; save(); wrap(); },
      onDone: ({ failed }) => { S.done[a.id] = 1; if (failed && S.errors[a.item]) S.errors[a.item].fixed = true; save(); settle(); wrap(); } }));
  }

  function bubble(node, tag) {
    const n = L.roleplay.nodes[node], c = who(n.character), es = U.regional(n.say);
    return `<div class="vz-bub"><span class="who">${esc(c.name)}</span><span class="vz-line"><span lang="es">${esc(es)}</span>${U.sayBtn(es, c.gender)}</span></div>${tag == null ? '' : `<div class="vz-bub r"><span class="who">${esc(t('l.you'))}</span>✓</div>`}`;
  }
  function roleplay() {
    const box = view.querySelector('#rp'), n = L.roleplay.nodes[S.node];
    box.innerHTML = `<p class="vz-muted">${esc(ui(L.roleplay.title))}</p><div class="vz-chat">${S.path.map((p) => bubble(p.node, p.tag)).join('')}${bubble(S.node)}</div><div id="turn" style="margin-top:18px"></div>`;
    const turn = box.querySelector('#turn');
    if (n.end) {
      turn.innerHTML = `<p class="vz-prompt">${esc(t('l.rp_done'))}</p>${S.path.some((p) => L.roleplay.nodes[p.node].branches) ? `<p class="vz-muted">${esc(t('l.try_other'))}</p>` : ''}<div class="vz-acts"><button type="button" class="vz-btn" id="rpAgain">${esc(t('l.restart'))}</button></div>`;
      turn.querySelector('#rpAgain').onclick = () => { S.path = []; S.node = L.roleplay.start; save(); roleplay(); };
      return;
    }
    let tag = '';
    cards.add(U.card(turn, n.item, { module: 'lesson', mic: true, why: t('l.your_turn'), nextLabel: t('p.next'), onError: ({ code }) => { S.errors[n.item] = { code, fixed: false }; save(); wrap(); },
      onDone: (r) => {
        tag = r.tag; if (r.failed && S.errors[n.item]) S.errors[n.item].fixed = true;
        const next = n.next || n.branches[tag];
        S.path.push({ node: S.node, tag }); S.node = next; save(); settle(); wrap();
      },
      onNext: roleplay }));
  }

  function wrap() {
    const box = view.querySelector('#wrap'); if (!box) return;
    const errs = Object.entries(S.errors), left = LV.pending().filter((id) => id !== 'review');
    const names = { intro: 'intro', dialogue: 'dialogue', vocab: 'words', quiz: 'choose', write: 'write', speak: 'roleplay', practice: 'transfer' };
    const i = LOCAL.findIndex((x) => x.lessonId === L.lessonId), next = LOCAL[i + 1];
    box.innerHTML = `${errs.length ? `<h2>${esc(t('l.errors'))}</h2>${errs.map(([id, e]) => `<div class="vz-ex" lang="${esc(U.support())}"><p>${esc(say(G.items[id].prompt))}</p><small>${esc(say(C.grading.errors[e.code].message))}</small>${e.fixed ? `<span class="vz-tag">✓ ${esc(t('l.fixed'))}</span>` : ''}</div>`).join('')}` : `<p>${esc(t('l.no_errors'))}</p>`}
      ${S.completed ? `<p class="vz-prompt" role="status">${esc(t('l.completed'))}</p>` : left.length ? `<p class="vz-note">${esc(t('l.need', { n: left.length, list: left.map((x) => t('l.' + names[x])).join(', ') }))}</p>` : ''}
      <div class="vz-acts">${S.completed ? (next ? `<button type="button" class="vz-btn pri" data-next="${esc(next.lessonId)}">${esc(t('l.next_lesson'))}</button>` : `<button type="button" class="vz-btn pri" data-list>${esc(t('l.all'))}</button>`) : `<button type="button" class="vz-btn pri" data-complete>${esc(t('l.complete'))}</button>`}
      ${L.topics.length ? `<button type="button" class="vz-btn" data-grammar="${esc(L.topics[0])}">${esc(t('l.grammar_link'))}</button>` : ''}</div>`;
  }
  function complete() {
    const left = LV.pending().filter((id) => id !== 'review');
    if (left.length) { LV.open(left[0]); return; }
    if (!S.completed) {
      S.completed = Date.now(); save();
      window.LearningEvents.record({ event_id: `lesson:${L.lessonId}:r${L.revision}:complete`, source_module: 'lesson', source_ref: `${L.lessonId}:r${L.revision}`, activity_type: 'lesson_complete', skill: 'general', target_type: 'lesson', target_key: L.lessonId, outcome: 'completed', level: L.level, occurred_at: Date.now(), metadata: { locale: U.locale(), support: U.support() } });
      settle();
    }
    wrap();
  }

  let page = '';
  function onPage(id) {
    if (page && page !== id && ['intro', 'dialogue', 'vocab'].includes(page)) { const from = page; page = id; LV.complete(from); }
    page = id; U.voice.stop(); cards.forEach((c) => c.stop());
    if (id === 'review') wrap();
  }
  function flip(b, target) { const on = target.hidden; target.hidden = !on; b.setAttribute('aria-expanded', String(on)); }
  async function open(id) {
    const r = await resolve(id);
    if (!r.lesson) {
      view.className = 'vz-page'; app.setTitle(t('l.title'));
      view.innerHTML = `<div class="vz-end"><div class="ico" aria-hidden="true">📭</div><h1>${esc(t('l.not_found'))}</h1><p class="vz-muted">${esc(t('l.needs_create'))}</p><div class="vz-acts"><button type="button" class="vz-btn pri" id="all">${esc(t('l.all'))}</button></div></div>`;
      view.querySelector('#all').onclick = list; return;
    }
    L = r.lesson; S = load(); cards.clear(); page = '';
    if (new URLSearchParams(location.search).get('id') !== id) history.replaceState(null, '', location.pathname + '?id=' + encodeURIComponent(id));
    app.setTitle(ui(L.title)); view.className = 'vz-lesson';
    LV.render(view, { title: ui(L.title), level: L.level }, { key: L.lessonId, compact: true, sections: sections(), onPage, onFinish: complete });
    L.activities.forEach(mountActivity); roleplay(); wrap(); settle(); wrap();
    page = LV.current();
  }

  view.addEventListener('click', (e) => {
    const x = (s) => e.target.closest(s);
    const ln = x('.ln'); if (ln) { flip(ln, ln.querySelector('.mean')); return; }
    const f = x('.flip'); if (f) { flip(f, f.querySelector('small')); return; }
    const m = x('#meaning');
    if (m) { const on = m.getAttribute('aria-pressed') !== 'true'; m.setAttribute('aria-pressed', String(on)); m.textContent = t(on ? 'l.hide_meaning' : 'l.show_meaning'); view.querySelectorAll('.ln').forEach((b) => { b.querySelector('.mean').hidden = !on; b.setAttribute('aria-expanded', String(on)); }); return; }
    const o = x('[data-open]'); if (o) { LV.open(o.dataset.open); return; }
    if (x('[data-complete]')) { complete(); return; }
    const n = x('[data-next]'); if (n) { open(n.dataset.next); return; }
    if (x('[data-list]')) { list(); return; }
    const g = x('[data-grammar]'); if (g) location.href = 'grammar.html?topic=' + encodeURIComponent(g.dataset.grammar);
  });
  U.back(() => { U.voice.stop(); cards.forEach((c) => c.stop()); return false; });
  const id = new URLSearchParams(location.search).get('id');
  if (id) open(id); else list();
})();
