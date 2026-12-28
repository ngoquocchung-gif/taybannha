(function () {
  'use strict';
  const I = window.AppI18n, U = window.EsUI, { t, esc, say } = U, C = window.ES_CONTENT, G = U.grader, LV = window.LessonView, app = window.AppWebView;
  const view = document.getElementById('view'), LOCAL = C.lessons, AI = !!C.ideas, Files = window.LessonFiles, CL = window.CommunityLib, Work = window.WorkApi;
  const ui = (o) => say(o, window.AppI18n.ui());
  const cards = new Set();
  let gone = false; window.addEventListener('pagehide', () => { gone = true; });
  let L = null, S = null, picture = '', player = null, voiceState = 'none';
  const itemOf = (id) => (L.items && L.items[id]) || G.items[id];

  async function resolve(id) {
    const local = LOCAL.find((x) => x.lessonId === id);
    if (local) return { source: 'local', lesson: local };
    if (Work && Work.owns(id)) return { source: 'work', lesson: await Work.lesson(id) };
    const file = await Files.get(id);
    return Files.valid(file) ? { source: 'downloaded', lesson: file } : { source: 'create', lesson: null };
  }

  const key = () => 'vz_lesson_' + L.lessonId;
  function load() { const x = U.store.get(key(), null); return x && x.revision === L.revision ? x : { revision: L.revision, done: {}, errors: {}, path: [], node: L.roleplay.start, completed: 0 }; }
  const save = () => U.store.set(key(), S);
  const seg = (id) => L.segments.find((x) => x.id === id);
  const who = (id) => L.characters.find((c) => c.characterId === id);
  const acts = (type) => L.activities.filter((a) => a.type === type);

  function row(x, own) {
    const p = LV.progress(x.lessonId), s = U.store.get('vz_lesson_' + x.lessonId, {});
    return `<li class="vz-item"><button type="button" class="vz-row" data-id="${esc(x.lessonId)}"><span class="ic" aria-hidden="true">${esc(x.icon)}</span><span class="tx"><b>${esc(ui(x.title))}</b><small>${esc(x.level)} · ${esc(ui(x.goal))}</small>${s.completed ? `<span class="vz-tag">✓ ${esc(t('l.done_mark'))}</span>` : p && p.d ? `<span class="vz-tag due">${p.d}/${p.n}</span>` : ''}</span></button>${own ? `<button type="button" class="vz-del" data-del="${esc(x.lessonId)}" aria-label="${esc(t('l.delete'))}: ${esc(ui(x.title))}"><span aria-hidden="true">🗑</span></button>` : ''}</li>`;
  }
  async function list() {
    const turn = ++opening, mine = AI ? await Files.all() : [];
    if (turn !== opening) return;
    app.setTitle(t('l.title')); view.className = 'vz-page';
    view.innerHTML = `${AI ? `<h2>${esc(t('l.mine'))}</h2>${mine.length ? `<ul class="vz-rows">${mine.map((x) => row(x, true)).join('')}</ul>` : `<p class="vz-muted">${esc(t('l.mine_empty'))}</p>`}
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-create>${esc(t('c.title'))}</button>${net() ? `<button type="button" class="vz-btn" data-community>${esc(I.t('cl.title'))}</button>` : ''}</div><h2>${esc(t('l.ready'))}</h2>` : ''}<ul class="vz-rows">${LOCAL.map((x) => row(x)).join('')}</ul>`;
    view.querySelectorAll('[data-id]').forEach((b) => { b.onclick = () => open(b.dataset.id); });
    view.querySelectorAll('[data-del]').forEach((b) => { b.onclick = () => app.showConfirm(t('l.delete_ask'), (yes) => { if (yes) remove(mine.find((x) => x.lessonId === b.dataset.del)); }); });
  }
  async function remove(x) {
    await Files.remove(x.lessonId);
    await window.LessonVoice.store.removeLesson(x.lessonId).catch(() => {});
    ['vz_lesson_', 'vz_lv_prog_', 'vz_lv_done_', 'vz_lv_pos_'].forEach((k) => localStorage.removeItem(k + x.lessonId));
    if (x.jobId) fetch('/api/vip/lesson/delete', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job_id: x.jobId }) }).catch(() => {});
    list();
  }

  const isWork = () => L.origin === 'work';
  const canMake = () => AI && Array.isArray(L.scenes);
  function lineBtn(id, text, gender) {
    if (!player) return U.sayBtn(text, gender);
    return player.has(id) ? `<button type="button" class="vz-say" data-line="${esc(id)}" aria-label="${esc(t('p.listen'))}: ${esc(text)}"><span aria-hidden="true">🔊</span></button>` : '';
  }
  function audioHtml() {
    if (player) return player.count === L.segments.length ? '' : `<p class="vz-note">${esc(t(player.count ? 'a.some' : 'a.whole_only'))}</p>${AI ? `<div class="vz-acts"><button type="button" class="vz-btn" data-audio>${esc(t('a.time_again'))}</button></div>` : ''}`;
    return `<p class="vz-note" id="audioState">${esc(t(voiceState === 'stale' ? 'a.stale' : 'l.no_audio'))}${U.voice.supported() ? ' ' + esc(t('l.device_voice')) + '.' : ''}</p>${canMake() ? `<div class="vz-acts"><button type="button" class="vz-btn" data-audio>${esc(t('a.make'))}</button></div>` : ''}`;
  }
  function playerHtml() { return player ? `<div class="vz-player"><button type="button" class="vz-btn pri" data-play><span aria-hidden="true">▶</span> <span class="lb">${esc(t('a.play'))}</span></button><button type="button" class="vz-btn" data-replay>${esc(t('a.again'))}</button></div>` : ''; }
  function loadAudio(found) {
    if (player) { player.destroy(); player = null; }
    voiceState = found.state;
    if (found.state !== 'ready') return;
    player = window.LessonPlayer.create(found.blob, found.durationMs, found.timeline, {
      segment: (id) => view.querySelectorAll('[data-seg]').forEach((b) => { const on = b.dataset.seg === id; b.classList.toggle('now', on); const s = b.querySelector('[data-line]'); if (s) s.classList.toggle('on', on); }),
      state: (s) => view.querySelectorAll('[data-play]').forEach((b) => { b.firstElementChild.textContent = s === 'all' ? '⏸' : '▶'; b.querySelector('.lb').textContent = t(s === 'all' ? 'a.pause' : 'a.play'); }),
      error: () => { view.querySelector('#playerBox').insertAdjacentHTML('beforeend', `<p class="vz-note" role="alert">${esc(t('a.broken'))}</p>`); },
    });
  }
  function quiet() { U.voice.stop(); if (player) player.stop(); cards.forEach((c) => c.stop()); }

  function introHtml() {
    const foreign = AI && L.supports && !L.supports.includes(U.support());
    return `${picture ? `<img class="vz-hero" src="${picture}" alt="">` : ''}<p class="vz-muted">${esc(t('l.goal'))}</p><p class="vz-prompt">${esc(ui(L.goal))}</p><div id="audioBox"></div>${foreign ? `<p class="vz-note">${esc(t('l.other_support', { made: window.AppI18n.nameOf(L.supports[0]), support: window.AppI18n.nameOf(U.support()) }))}</p><div class="vz-acts"><button type="button" class="vz-btn" data-localize>${esc(t('c.localize_go'))}</button></div>` : ''}
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-open="dialogue">${esc(t('l.start'))}</button></div><div id="shareBox">${shareHtml()}</div>`;
  }
  const net = () => !!CL && CL.state().enabled;
  function shareHtml() {
    if (!net() || L.origin !== 'ai' || L.community) return '';
    const on = CL.isShared(L.lessonId);
    return `<p class="vz-muted" role="status">${on ? esc(I.t('cl.sent')) : ''}</p><div class="vz-acts"><button type="button" class="vz-btn" data-share="${on ? 'off' : 'on'}">${esc(I.t(on ? 'cl.withdraw' : 'cl.share'))}</button></div>`;
  }
  function toggleShare(b) {
    const id = L.lessonId, box = view.querySelector('#shareBox'), show = (text, end) => { if (L.lessonId !== id) return; if (end) box.innerHTML = shareHtml(); else b.disabled = true; box.querySelector('[role=status]').textContent = text; };
    if (b.dataset.share === 'on') CL.ask(id, show); else { show(''); CL.withdraw(id).then((r) => show(r.ok ? I.t('cl.withdrawn') : CL.message(r), r)); }
  }
  function syncShared() {
    const id = L.lessonId;
    if (!net() || L.origin !== 'ai') return;
    CL.share(id).then(() => CL.refresh(L)).then((fresh) => { if (fresh && L.lessonId === id && LV.current() === 'intro') open(id); }).catch((e) => console.warn('[community]', e));
  }
  function dialogueHtml() {
    const order = [];
    return `<div id="playerBox"></div><div class="vz-acts" style="margin:0 0 12px"><button type="button" class="vz-btn" id="meaning" aria-pressed="false">${esc(t('l.show_meaning'))}</button></div>${L.scenes.map((sc) => `<section class="vz-scene"><h2>${esc(ui(sc.title))}</h2>${sc.segmentIds.map((id) => {
      const x = seg(id), c = who(x.characterId);
      if (x.kind === 'guide') return `<p class="vz-guide" lang="${esc(U.support())}">${esc(say(x.text))}</p>`;
      if (!order.includes(x.characterId)) order.push(x.characterId);
      const es = U.regional(x.text), g = U.gloss(x.gloss);
      return `<div class="vz-chat"><div class="vz-bub${order.indexOf(x.characterId) % 2 ? ' r' : ''}" data-seg="${esc(x.id)}"><span class="who">${esc(c.name)}</span><span class="vz-line">${g ? `<button type="button" class="ln" aria-expanded="false"><span lang="es">${esc(es)}</span><span class="mean" lang="${esc(U.support())}" hidden>${esc(g)}</span></button>` : `<span lang="es">${esc(es)}</span>`}${lineBtn(x.id, es, c.gender)}</span></div></div>`;
    }).join('')}</section>`).join('')}`;
  }
  function wordsHtml() {
    return `<p class="vz-muted">${esc(t('l.tap_word'))}</p>${L.glossary.map((w) => {
      const es = U.regional(w.text), mean = [U.gloss(w.gloss), w.note && U.gloss(w.note)].filter(Boolean).join('. ');
      return `<div class="vz-word">${mean ? `<button type="button" class="flip" aria-expanded="false"><b lang="es">${esc(es)}</b><small lang="${esc(U.support())}" hidden>${esc(mean)}</small></button>` : `<p class="flip"><b lang="es">${esc(es)}</b></p>`}${U.sayBtn(es)}</div>`;
    }).join('')}`;
  }
  function caseHtml() {
    const c = who(L.case.character);
    return `<div class="vz-chat"><div class="vz-bub"><span class="who">${esc(c.name)}</span><span class="vz-line"><span lang="es">${esc(L.case.say)}</span>${U.sayBtn(L.case.say, c.gender)}</span></div></div><div id="caseSlot" style="margin-top:18px"></div>`;
  }
  const slots = (type) => acts(type).map((a) => `<div class="slot" data-act="${esc(a.id)}"></div>`).join('');

  function sections() {
    const make = (id, icon, label, html) => ({ id, icon, title: t('l.' + label), short: t('l.' + label), html });
    return [make('intro', '🎯', 'intro', introHtml()), make('dialogue', '💬', 'dialogue', dialogueHtml()), make('vocab', '📚', 'words', wordsHtml()), make('quiz', '✅', 'choose', slots('choice')),
      make('write', '✍️', 'write', slots('open')), ...(isWork() ? [make('address', '🤝', 'address', `<p class="vz-muted">${esc(t('k.address_sub'))}</p>${slots('usted')}`)] : []), make('speak', '🎭', 'roleplay', '<div id="rp"></div>'), make('practice', '🔁', 'transfer', slots('transfer')), ...(isWork() ? [make('case', '🧯', 'case', caseHtml())] : []), make('review', '🏁', 'wrap', '<div id="wrap"></div>')];
  }
  const GROUP = { quiz: 'choice', write: 'open', practice: 'transfer', address: 'usted' };
  function settle() {
    Object.entries(GROUP).forEach(([page, type]) => { if (acts(type).every((a) => S.done[a.id])) LV.complete(page); });
    if (S.path.length && L.roleplay.nodes[S.node].end) LV.complete('speak');
    if (S.done.case) LV.complete('case');
    if (S.completed) LV.complete('review');
  }
  const attempts = () => (isWork() ? Work.attempt(L.lessonId, 'lesson') : null);
  function mountActivity(a) {
    const slot = view.querySelector(a.id === 'case' ? '#caseSlot' : `[data-act="${a.id}"]`), item = itemOf(a.item);
    if (S.done[a.id]) {
      slot.innerHTML = `<div class="vz-card ok"><p class="vz-prompt" lang="${esc(U.support())}">${esc(say(item.prompt))}</p><p class="vz-tag">✓ ${esc(t('l.done_mark'))}</p><p class="vz-line"><span lang="es">${esc(item.mode === 'choice' ? item.choices[item.correct] : U.regional(item.model))}</span></p></div>`;
      return;
    }
    cards.add(U.card(slot, item, { module: 'lesson', mic: item.mode !== 'choice', onAttempt: attempts(), onError: ({ code }) => { S.errors[a.item] = { code, fixed: false }; save(); wrap(); },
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
    cards.add(U.card(turn, itemOf(n.item), { module: 'lesson', mic: true, onAttempt: attempts(), why: t('l.your_turn'), nextLabel: t('p.next'), onError: ({ code }) => { S.errors[n.item] = { code, fixed: false }; save(); wrap(); },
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
    const names = { intro: 'intro', dialogue: 'dialogue', vocab: 'words', quiz: 'choose', write: 'write', speak: 'roleplay', practice: 'transfer', address: 'address', case: 'case' };
    const i = LOCAL.findIndex((x) => x.lessonId === L.lessonId), next = i < 0 ? null : LOCAL[i + 1];
    box.innerHTML = `${errs.length ? `<h2>${esc(t('l.errors'))}</h2>${errs.map(([id, e]) => `<div class="vz-ex" lang="${esc(U.support())}"><p>${esc(say(itemOf(id).prompt))}</p><small>${esc(say(C.grading.errors[e.code].message))}</small>${e.fixed ? `<span class="vz-tag">✓ ${esc(t('l.fixed'))}</span>` : ''}</div>`).join('')}` : `<p>${esc(t('l.no_errors'))}</p>`}
      ${S.completed ? `<p class="vz-prompt" role="status">${esc(t('l.completed'))}</p>` : left.length ? `<p class="vz-note">${esc(t('l.need', { n: left.length, list: left.map((x) => t('l.' + names[x])).join(', ') }))}</p>` : ''}
      <div class="vz-acts">${S.completed ? (next ? `<button type="button" class="vz-btn pri" data-next="${esc(next.lessonId)}">${esc(t('l.next_lesson'))}</button>` : `<button type="button" class="vz-btn pri" data-list>${esc(t(isWork() ? 'k.all' : 'l.all'))}</button>`) : `<button type="button" class="vz-btn pri" data-complete>${esc(t('l.complete'))}</button>`}
      ${L.topics.length ? `<button type="button" class="vz-btn" data-grammar="${esc(L.topics[0])}">${esc(t('l.grammar_link'))}</button>` : ''}</div>`;
  }
  function complete() {
    const left = LV.pending().filter((id) => id !== 'review');
    if (left.length) { LV.open(left[0]); return; }
    if (!S.completed) {
      S.completed = Date.now(); save();
      window.LearningEvents.record({ event_id: `lesson:${L.lessonId}:r${L.revision}:complete`, source_module: isWork() ? 'career' : 'lesson', source_ref: `${L.lessonId}:r${L.revision}`, activity_type: 'lesson_complete', skill: 'general', target_type: 'lesson', target_key: L.lessonId, outcome: 'completed', level: L.level, occurred_at: Date.now(), metadata: { locale: U.locale(), support: U.support() } });
      if (isWork()) Work.complete(L.lessonId).catch(() => U.toast(t('k.not_saved')));
      settle();
    }
    wrap();
  }

  let page = '';
  function onPage(id) {
    if (page && page !== id && ['intro', 'dialogue', 'vocab'].includes(page)) { const from = page; page = id; LV.complete(from); }
    page = id; quiet();
    if (id === 'review') wrap();
  }
  function flip(b, target) { const on = target.hidden; target.hidden = !on; b.setAttribute('aria-expanded', String(on)); }
  let opening = 0;
  const voiceOf = async (x) => window.LessonVoice.find(x, await window.LessonVoice.buildScript(x, U.support(), x.targetLocale || U.locale()));
  async function open(id) {
    const mine = ++opening, r = await resolve(id).catch(() => null), found = r && r.lesson ? await voiceOf(r.lesson) : null;
    if (mine !== opening) return;
    if (!r) { if (!gone) location.replace(new URL('trabajo.html', location.href).href); return; }
    if (!r.lesson) {
      view.className = 'vz-page'; app.setTitle(t('l.title'));
      view.innerHTML = `<div class="vz-end"><div class="ico" aria-hidden="true">📭</div><h1>${esc(t('l.not_found'))}</h1><p class="vz-muted">${esc(t('l.needs_create'))}</p><div class="vz-acts"><button type="button" class="vz-btn pri" id="all">${esc(t('l.all'))}</button></div></div>`;
      view.querySelector('#all').onclick = list; return;
    }
    L = r.lesson; S = load(); loadAudio(found); if (picture) URL.revokeObjectURL(picture); picture = L.imageBlob ? URL.createObjectURL(L.imageBlob) : ''; cards.clear(); page = '';
    if (new URLSearchParams(location.search).get('id') !== id) history.replaceState(null, '', location.pathname + '?id=' + encodeURIComponent(id));
    app.setTitle(ui(L.title)); view.className = 'vz-lesson';
    LV.render(view, { title: ui(L.title), level: L.level }, { key: L.lessonId, compact: true, sections: sections(), onPage, onFinish: complete });
    view.querySelector('#audioBox').innerHTML = audioHtml(); view.querySelector('#playerBox').innerHTML = playerHtml();
    L.activities.forEach(mountActivity); if (isWork()) mountActivity({ id: 'case', item: 'case' }); roleplay(); wrap(); settle(); wrap();
    page = LV.current(); syncShared();
  }

  view.addEventListener('click', (e) => {
    const x = (s) => e.target.closest(s);
    const line = x('[data-line]'); if (line) { U.voice.stop(); player.segment(line.dataset.line); return; }
    if (x('[data-play]')) { U.voice.stop(); player.toggle(); return; }
    if (x('[data-replay]')) { U.voice.stop(); player.restart(); return; }
    if (x('[data-audio]')) { location.href = 'crear.html?audio=' + encodeURIComponent(L.lessonId); return; }
    const ln = x('.ln'); if (ln) { flip(ln, ln.querySelector('.mean')); return; }
    const f = x('button.flip'); if (f) { flip(f, f.querySelector('small')); return; }
    const m = x('#meaning');
    if (m) { const on = m.getAttribute('aria-pressed') !== 'true'; m.setAttribute('aria-pressed', String(on)); m.textContent = t(on ? 'l.hide_meaning' : 'l.show_meaning'); view.querySelectorAll('.ln').forEach((b) => { b.querySelector('.mean').hidden = !on; b.setAttribute('aria-expanded', String(on)); }); return; }
    const o = x('[data-open]'); if (o) { LV.open(o.dataset.open); return; }
    if (x('[data-complete]')) { complete(); return; }
    const n = x('[data-next]'); if (n) { open(n.dataset.next); return; }
    if (x('[data-list]')) { if (isWork()) location.href = 'trabajo.html'; else list(); return; }
    const sh = x('[data-share]'); if (sh) { toggleShare(sh); return; }
    if (x('[data-community]')) { location.href = 'comunidad.html'; return; }
    if (x('[data-create]')) { location.href = 'crear.html'; return; }
    if (x('[data-localize]')) { location.href = 'crear.html?localize=' + encodeURIComponent(L.lessonId); return; }
    const g = x('[data-grammar]'); if (g) location.href = 'grammar.html?topic=' + encodeURIComponent(g.dataset.grammar);
  });
  window.addEventListener('cl-sent', (e) => { const box = view.querySelector('#shareBox'); if (box && L && L.lessonId === e.detail) box.innerHTML = shareHtml(); });
  U.back(() => { quiet(); return false; });
  app.pro.onChange(() => { if (L && isWork() && app.pro.locked('career')) location.replace(new URL('trabajo.html', location.href).href); });
  const id = new URLSearchParams(location.search).get('id');
  if (id) open(id); else list();
})();
