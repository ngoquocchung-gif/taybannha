(function () {
  'use strict';
  const U = window.EsUI, { esc } = U, K = window.WordCore, D = window.VOCAB, I = window.AppI18n, app = window.AppWebView, W = app.wordAudio, Q = new URLSearchParams(location.search);
  const t = (k, v) => U.t('w.' + k, v), view = document.getElementById('view'), API = '/api/words/', QUIZ = 10;
  const byId = new Map(), order = D.days.flat(), topicAt = new Map(), branchAt = new Map(), parts = {};
  D.topics.forEach((x) => x.branches.forEach((b) => b.items.forEach((i) => { topicAt.set(i, x); branchAt.set(i, b); })));
  const s = { at: 'home', stack: [], data: null, failed: false, day: 1, run: null, playing: 0, turn: 0, opening: 0, sound: new Audio(), busy: false, note: '' };
  const lang = () => U.support(), loc = () => U.locale(), es = (x) => K.text(x, loc()), noun = (x) => x.noun && K.side(x.noun, loc()), gloss = (x) => x.gloss[lang()] || x.gloss.en;
  const rec = (id) => (s.data ? s.data.map.get(id) : null), status = (id) => (rec(id) || {}).status || 'new';
  const topicOf = (id) => topicAt.get(id), branchOf = (id) => branchAt.get(id), pool = () => order.filter((i) => byId.has(i)).map((i) => byId.get(i)), name = (o) => o[I.ui()] || o.en;
  const h1 = (title, sub) => `<h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p class="vz-muted">${esc(sub)}</p>` : ''}`;
  const btn = (a, text, cls, more) => `<button type="button" class="vz-btn ${cls || ''}" data-a="${a}"${more || ''}>${esc(text)}</button>`;

  async function api(path, body) {
    const head = { 'Content-Type': 'application/json', 'X-App-Session': app.initData || 'app-local' };
    const r = await fetch(API + path, body ? { method: 'POST', headers: head, body: JSON.stringify(body) } : { headers: head }), j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.message || t('failed'));
    return j;
  }
  function take(j) { s.data = { settings: j.settings, session: j.session, streak: j.streak, map: new Map(j.progress.map((x) => [x.word_id, x])) }; s.failed = false; }
  async function load() {
    try { take(await api('state')); } catch (e) { s.failed = true; console.warn('[words]', e); }
    if (s.at === 'home') home(); else if (s.at === 'day' && !s.playing) day(s.day);
  }

  const file = (name) => fetch(name).then((r) => { if (!r.ok) throw new Error('HTTP ' + r.status); return r.json(); });
  async function fetchPart(id) {
    const code = lang(), rows = await file(`palabras_${id}.json`);
    if (rows[0] && !rows[0].gloss[code]) {
      const told = await file(`palabras_${id}.${code}.json`).catch((e) => { console.warn('[words]', code, e); return {}; });
      rows.forEach((x) => K.explain(x, code, told[x.id]));
    }
    rows.forEach((x) => byId.set(x.id, x));
  }
  function part(id) {
    if (!parts[id]) {
      parts[id] = fetchPart(id);
      parts[id].catch(() => { delete parts[id]; });
    }
    return parts[id];
  }
  const fetchWords = (ids) => Promise.all([...new Set(ids.filter((i) => !byId.has(i)).map((i) => topicOf(i).id))].map(part));
  function need(ids, show) {
    const turn = ++s.opening;
    if (ids.every((i) => byId.has(i))) { show(); return; }
    paint('wait', `<p class="vz-muted" role="status">${esc(U.t('p.loading'))}</p>`);
    const mine = () => turn === s.opening && s.at === 'wait';
    fetchWords(ids).then(() => { if (mine()) show(); }, (e) => { console.warn('[words]', e); if (mine()) view.innerHTML = `<p class="vz-note" role="alert">${esc(t('failed'))}</p><div class="vz-acts">${btn('again_open', t('retry'), 'pri')}</div>`; });
  }

  function quiet() { s.turn++; s.playing = 0; s.sound.pause(); U.voice.stop(); view.querySelectorAll('.on').forEach((x) => x.classList.remove('on')); }
  function paint(at, html, title) {
    quiet(); s.at = at; view.innerHTML = html; app.setTitle(title || t('title')); window.scrollTo(0, 0);
    const h = view.querySelector('h1'); if (h) h.focus({ preventScroll: true });
  }
  function go(fn) { s.stack.push(s.here); s.here = fn; fn(); }
  function back() { const prev = s.stack.pop(); if (!prev) return false; s.here = prev; prev(); return true; }

  const canSound = () => U.voice.supported() || !!W;
  function wait(audio) { return new Promise((done) => { audio.onended = () => done(true); audio.onerror = () => done(false); audio.play().catch(() => done(false)); }); }
  async function hear(x, button) {
    quiet(); const turn = s.turn, url = W && W.has(x.id, loc()) ? await W.clip(x.id, loc()).catch(() => null) : null;
    if (turn !== s.turn) return;
    if (url) { if (button) button.classList.add('on'); s.sound.src = url; const ok = await wait(s.sound); if (button) button.classList.remove('on'); if (ok || turn !== s.turn) return; }
    if (U.voice.supported()) U.voice.play(es(x), '', button); else U.toast(t('no_voice'));
  }
  const ear = (x) => (canSound() ? `<button type="button" class="vz-say" data-hear="${x.id}" aria-label="${esc(t('hear'))}: ${esc(es(x))}"><span aria-hidden="true">🔊</span></button>` : '');
  const word = (x) => { const n = noun(x); return n ? `<span class="pw-art">${esc(n.art)}</span> ${esc(n.w)}` : esc(es(x)); };
  const line = (x) => `<li data-row="${x.id}"><button type="button" class="open" data-word="${x.id}"><b lang="es">${word(x)}</b><small>${esc(gloss(x))}</small></button><span class="st ${status(x.id)}" title="${esc(t('st_' + status(x.id)))}"></span>${ear(x)}</li>`;
  const list = (items) => `<ul class="pw-list">${items.map(line).join('')}</ul>`;

  function dayRow(ids, i) {
    const b = branchOf(ids[0]), n = ids.filter((x) => (rec(x) || {}).reviews).length;
    return `<li><button type="button" class="vz-row" data-day="${i + 1}"><span class="ic" aria-hidden="true">${b.icon}</span><span class="tx"><b>${esc(t('day_name', { n: i + 1, name: name(b.name) }))}</b><small>${esc(t('day_sub', { n, total: ids.length }))}</small></span>${n === ids.length ? '<span class="vz-tag">✓</span>' : ''}</button></li>`;
  }
  function topicRows(x) {
    const rows = D.days.map((ids, i) => (topicOf(ids[0]) === x ? dayRow(ids, i) : '')).join(''), all = x.branches.flatMap((b) => b.items);
    return `<details class="pw-topic" data-topic="${x.id}"${x === now() ? ' open' : ''}><summary><b>${esc(x.icon)} ${esc(name(x.title))}</b><small>${esc(x.level)} · ${esc(t('day_sub', { n: all.filter((i) => (rec(i) || {}).reviews).length, total: all.length }))}</small></summary><ul class="vz-rows">${rows}</ul></details>`;
  }
  const now = () => topicOf(D.days[((s.data && s.data.session.plan_day) || 1) - 1][0]);
  function home() {
    const d = s.data, q = d && d.session, learned = q ? q.started : 0;
    const main = !q ? `<p class="vz-muted" role="status">${esc(t(s.failed ? 'no_state' : 'loading'))}</p>${s.failed ? `<div class="vz-acts">${btn('reload', t('retry'))}</div>` : ''}`
      : `<div class="vz-start">${q.due.length ? btn('review', t('review_n', { n: q.due.length }), 'pri') : ''}${q.new.length ? btn('learn', t('learn_n', { n: q.new.length }), q.due.length ? '' : 'pri') : ''}</div>
        ${!q.due.length && !q.new.length ? `<p class="vz-note">${esc(t(q.finished ? 'all_done' : 'today_done', { n: q.total }))}</p>` : ''}${q.reason ? `<p class="vz-note">${esc(q.reason)}</p>` : ''}`;
    paint('home', `<div class="pw-top"><h1 tabindex="-1">${esc(t('count', { n: learned, total: D.count }))}</h1>${q ? `<p class="vz-muted">${esc(t('goal_line', { n: Math.min(q.learned_today, q.goal), goal: q.goal }))}</p>` : ''}
        <div class="vz-bar"><i aria-hidden="true"><b style="width:${Math.round(learned * 100 / D.count)}%"></b></i></div></div>${main}
      <div class="pw-tools">${btn('find', t('find'))}${btn('map', t('map'))}${btn('test', t('test'))}${btn('settings', t('settings'))}</div>
      <h2>${esc(t('days'))}</h2>${D.topics.map(topicRows).join('')}`);
  }

  const pack = (n) => (W ? W.pack(n, loc()) : null);
  function audioBox(n) {
    const p = pack(n), making = W && W.state(n, loc()) === 'making';
    return `<div class="vz-acts"><button type="button" class="vz-btn pri" data-a="listen" id="listen"${canSound() ? '' : ' disabled'}>▶ ${esc(t('listen_all'))}</button>${btn('cards', t('cards'))}${btn('quizday', t('test'))}</div>
      <p class="vz-muted" style="margin-top:10px" role="status">${esc(p ? t('pack_ready') : making ? t('pack_making') : s.note || t(W ? 'pack_none' : 'pack_device'))}</p>${W && !p && !making ? `<div class="vz-acts" style="margin-top:0">${btn('make', t('pack_make'))}${s.noKey ? btn('keys', U.t('c.keys')) : ''}</div>` : ''}`;
  }
  function day(n) {
    const ids = D.days[n - 1]; if (!ids) { home(); return; }
    if (s.day !== n) { s.note = ''; s.noKey = false; }
    s.day = n; const b = branchOf(ids[0]);
    need(ids, () => paint('day', `${h1(t('day_name', { n, name: name(b.name) }), t('words_n', { n: ids.length }))}<div id="pack">${audioBox(n)}</div>${list(ids.map((i) => byId.get(i)))}`));
  }
  async function listen() {
    const b = document.getElementById('listen'); if (s.playing) { quiet(); b.textContent = '▶ ' + t('listen_all'); return; }
    quiet(); const turn = s.turn, ids = D.days[s.day - 1], p = pack(s.day); s.playing = 1; b.textContent = '■ ' + t('stop');
    const mark = (i) => { view.querySelectorAll('.pw-list li').forEach((li) => { const on = li.dataset.row === ids[i]; if (on !== li.classList.contains('on')) { li.classList.toggle('on', on); if (on) li.scrollIntoView({ block: 'nearest' }); } }); };
    const alive = () => turn === s.turn && s.at === 'day';
    if (p) {
      const url = URL.createObjectURL(p.blob); s.sound.src = url;
      const tick = () => { if (!alive()) return; const ms = s.sound.currentTime * 1000; mark(p.segs.findIndex(([, e]) => ms <= e + 150)); requestAnimationFrame(tick); };
      tick(); await wait(s.sound); URL.revokeObjectURL(url);
    } else for (let i = 0; i < ids.length && alive(); i++) { mark(i); await new Promise((r) => { const x = byId.get(ids[i]), u = new window.SpeechSynthesisUtterance(es(x)); u.lang = loc(); u.rate = 0.9; u.onend = u.onerror = r; window.speechSynthesis.speak(u); setTimeout(r, 6000); }); if (alive()) await new Promise((r) => setTimeout(r, 350)); }
    if (alive()) { s.playing = 0; mark(-1); const x = document.getElementById('listen'); if (x) x.textContent = '▶ ' + t('listen_all'); }
  }
  async function make() {
    if (!W || W.state(s.day, loc()) === 'making') return;
    const n = s.day, box = () => (s.at === 'day' && s.day === n && !s.playing ? document.getElementById('pack') : null);
    s.note = ''; s.noKey = false;
    const job = W.make(n, loc());
    const show = () => { const b = box(); if (b) b.innerHTML = audioBox(n); };
    setTimeout(show, 0);
    try { await job; } catch (e) {
      s.noKey = e.kind === 'no_key';
      s.note = e.kind === 'no_key' ? t('pack_no_key') : e.kind === 'tts_budget' || e.kind === 'tts_paused' ? U.ttsNote(e) : t(e.kind === 'unsplit' ? 'pack_unsplit' : 'pack_failed');
    }
    show();
  }

  const syl = (x) => { const v = x.stress && K.side(x.stress, loc()); return v && v.s.length > 1 ? `<span class="pw-syl" aria-label="${esc(t('stress'))}">${v.s.map((p, i) => (i === v.i ? `<b>${esc(p)}</b>` : esc(p))).join('·')}</span>` : ''; };
  const example = (x) => { const e = K.side(x.ex.t, loc()); return `<p lang="es">${esc(e.es.slice(0, e.at[0]))}<b>${esc(e.es.slice(e.at[0], e.at[1]))}</b>${esc(e.es.slice(e.at[1]))} ${U.sayBtn(e.es)}</p>${x.ex[lang()] ? `<p class="vz-muted">${esc(x.ex[lang()])}</p>` : ''}`; };
  const note = (x) => (x.note && (x.note[lang()] || (lang() === 'es' ? '' : x.note.en))) || '';
  const detail = (id) => need([id], () => wordPage(byId.get(id)));
  function wordPage(x) {
    const n = noun(x), r = rec(x.id), rows = [], other = typeof x.es === 'string' ? '' : x.es[loc() === 'es-MX' ? 'es-ES' : 'es-MX'];
    if (n) rows.push([t('gender'), t('g_' + n.g)], [t('plural'), n.pl ? `${n.plArt} ${n.pl}` : t('no_plural')]);
    if (x.fem) rows.push([t('feminine'), K.side(x.fem.es, loc())]);
    if (x.adj) rows.push([t('forms'), [x.adj.f, x.adj.pl].filter(Boolean).join(', ')]);
    if (other) rows.push([t(loc() === 'es-MX' ? 'in_spain' : 'in_mexico'), other]);
    if (x.chunks) rows.push([t('chunks'), x.chunks.join(' · ')]);
    const people = ['yo', 'tú', 'él, ella, usted', 'nosotros', 'vosotros', 'ustedes, ellos'];
    paint('word', `<div class="vz-card"><div class="vz-line"><h1 tabindex="-1" lang="es">${word(x)}</h1>${ear(x)}</div>${syl(x)}<p class="mean"><b>${esc(gloss(x))}</b></p><p class="vz-muted">${esc(t('pos_' + x.pos))} · ${esc(x.level)} · ${esc(t('st_' + status(x.id)))}</p>
        ${lang() !== 'es' ? `<p class="vz-muted" lang="es">${esc(x.gloss.es)}</p>` : ''}</div>
      <div class="vz-card">${example(x)}</div>${rows.length ? `<div class="vz-card"><dl class="pw-forms">${rows.map(([k, v]) => `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`).join('')}</dl></div>` : ''}
      ${x.verb && x.verb.present ? `<div class="vz-card"><h2 style="margin-top:0">${esc(t('present'))}</h2><dl class="pw-forms" lang="es">${x.verb.present.map((f, i) => (i === 4 && loc() === 'es-MX' ? '' : `<dt>${people[i]}</dt><dd>${esc(f)}</dd>`)).join('')}</dl></div>` : ''}
      ${note(x) ? `<p class="vz-note">${esc(note(x))}</p>` : ''}
      <div class="vz-acts">${btn('fav', t(r && r.favorite ? 'unfav' : 'fav'), '', ` data-id="${x.id}"`)}</div>`, es(x));
  }

  function cards(ids, title) {
    if (!ids.length) { home(); return; }
    need(ids, () => { s.run = { ids: ids.slice(), at: 0, flip: false, title, again: 0, done: 0 }; card(); });
  }
  function card() {
    const r = s.run, x = byId.get(r.ids[r.at]);
    if (!x) { paint('end', `<div class="vz-end"><p class="ico" aria-hidden="true">🎉</p>${h1(t('cards_done', { n: r.done }))}<div class="vz-acts">${btn('quizrun', t('test'), 'pri')}${btn('home', t('back'))}</div></div>`, r.title); load(); return; }
    paint('card', `<div class="vz-bar"><span>${r.at + 1}/${r.ids.length}</span><i aria-hidden="true"><b style="width:${Math.round(r.at * 100 / r.ids.length)}%"></b></i></div>
      <div class="pw-card" id="card">${r.flip ? `<p class="big" lang="es">${word(x)}</p>${syl(x)}<p class="mean">${esc(gloss(x))}</p>${example(x)}${note(x) ? `<p class="vz-muted">${esc(note(x))}</p>` : ''}` : `<h1 class="big" tabindex="-1" lang="es">${word(x)}</h1>${syl(x)}`}${ear(x)}</div>
      ${r.flip ? `<p class="vz-muted" style="margin:14px 0 0">${esc(t('grade_ask'))}</p><div class="pw-grade">${['again', 'hard', 'good', 'easy'].map((g) => `<button type="button" class="vz-btn${g === 'good' ? ' pri' : ''}" data-grade="${g}">${esc(t('g_' + g))}</button>`).join('')}</div>` : `<div class="vz-acts">${btn('flip', t('flip'), 'pri')}</div>`}`, r.title);
    if (!r.flip && U.store.get('vz_words_auto', true)) hear(x, view.querySelector('[data-hear]'));
  }
  async function send(id, grade, mode) {
    try { const j = await api('answer', { word_id: id, grade, mode }); if (s.data) { s.data.map.set(id, j.record); s.data.session = j.session; } return true; }
    catch (e) { U.toast(t('not_saved')); return false; }
  }
  async function grade(g) {
    if (s.busy) return; s.busy = true;
    const r = s.run, id = r.ids[r.at];
    view.querySelectorAll('[data-grade]').forEach((b) => { b.disabled = true; });
    const ok = await send(id, g, 'card'); s.busy = false;
    if (s.run !== r) return;
    if (!ok) { view.querySelectorAll('[data-grade]').forEach((b) => { b.disabled = false; }); return; }
    if (g === 'again' && r.ids.filter((x) => x === id).length < 3) r.ids.push(id); else r.done++;
    r.at++; r.flip = false; card();
  }

  const quiz = (ids, title) => need(ids, () => {
    const items = pool(), env = { locale: loc(), lang: lang(), sound: canSound() }, base = Math.floor(Math.random() * 5);
    s.run = { title, at: 0, ok: 0, wrong: [], qs: ids.map((id, i) => K.question(items, byId.get(id), base + i, env)) }; ask();
  });
  const pick = (from) => { const seen = from.filter((i) => (rec(i) || {}).reviews); return K.shuffle(seen.length >= 4 ? seen : from).slice(0, QUIZ); };
  function ask() {
    const r = s.run, q = r.qs[r.at];
    if (!q) {
      paint('end', `<div class="vz-end"><p class="ico" aria-hidden="true">${r.wrong.length ? '💪' : '🎉'}</p>${h1(t('score', { n: r.ok, total: r.total || r.qs.length }))}</div>${r.wrong.length ? `<h2>${esc(t('look_again'))}</h2>${list([...new Set(r.wrong)].map((i) => byId.get(i)))}` : ''}<div class="vz-acts">${btn('quizagain', t('again'), 'pri')}${btn('home', t('back'))}</div>`, r.title); load(); return;
    }
    r.total = r.total || r.qs.length;
    const x = q.item, ask1 = { mean: 'q_mean', form: 'q_form', hear: 'q_hear', art: 'q_art', gap: 'q_gap' }[q.kind];
    const top = q.kind === 'gap' ? `<p class="pw-gap" lang="es">${esc(q.before)}<i>&nbsp;</i>${esc(q.after)}</p><p class="vz-muted">${esc(gloss(x))}</p>` : q.kind === 'hear' ? `<p>${ear(x)}</p>` : `<p class="big"${q.kind === 'form' ? '' : ' lang="es"'}>${esc(q.show)}</p>`;
    paint('quiz', `<div class="vz-bar"><span>${r.at + 1}/${r.qs.length}</span><i aria-hidden="true"><b style="width:${Math.round(r.at * 100 / r.qs.length)}%"></b></i></div><div class="vz-card" id="q" data-kind="${q.kind}"><h1 tabindex="-1" class="vz-why">${esc(t(ask1))}</h1>${top}
      ${q.options ? `<div class="vz-opts">${q.options.map((o, i) => `<button type="button" class="vz-opt" data-opt="${i}"${q.kind === 'mean' ? '' : ' lang="es"'}>${esc(o)}</button>`).join('')}</div>` : `<label class="vz-label" for="typed">${esc(U.t('p.answer'))}</label><input class="vz-input" id="typed" lang="es" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false">`}
      <div class="vz-fb" role="status" aria-live="polite"></div><div class="vz-acts" id="acts">${q.options ? '' : btn('check', U.t('p.check'), 'pri')}</div></div>`, r.title);
    if (q.kind === 'hear') hear(x, view.querySelector('[data-hear]'));
  }
  async function answer(value, button) {
    const r = s.run, q = r.qs[r.at], x = q.item; if (q.done || s.busy) return;
    const res = q.options ? (value === q.right ? 'ok' : 'wrong') : K.typed(q, value), fb = view.querySelector('.vz-fb');
    if (res === 'empty') { document.getElementById('typed').focus(); return; }
    q.done = true; const ok = res !== 'wrong', full = q.kind === 'gap' ? q.before + q.right + q.after : es(x);
    view.querySelectorAll('.vz-opt').forEach((b, i) => { b.disabled = true; if (q.options[i] === q.right) b.classList.add('right'); else if (b === button) b.classList.add('wrong'); });
    const input = document.getElementById('typed'); if (input) input.readOnly = true;
    fb.className = 'vz-fb ' + (ok ? 'good' : 'bad');
    fb.innerHTML = `<p>${esc(t(ok ? (res === 'accent' ? 'r_accent' : res === 'region' ? 'r_region' : 'r_ok') : 'r_wrong'))}</p><p class="vz-line"><span><b lang="es">${esc(full)}</b> · ${esc(gloss(x))}</span>${ear(x)}</p>${(q.kind === 'art' || !ok) && note(x) ? `<p>${esc(note(x))}</p>` : ''}`;
    document.getElementById('acts').innerHTML = btn('next', U.t('p.next'), 'pri'); view.querySelector('[data-a=next]').focus({ preventScroll: true });
    if (ok) { if (!r.wrong.includes(x.id)) r.ok++; } else { if (!r.wrong.includes(x.id)) r.qs.push(K.question(pool(), x, r.at + 1, { locale: loc(), lang: lang(), sound: canSound() })); r.wrong.push(x.id); }
    s.busy = true; await send(x.id, ok ? 'good' : 'again', 'quiz'); s.busy = false;
  }

  function find(q) {
    paint('find', `${h1(t('find'))}<div class="vz-find"><input type="search" id="q" value="${esc(q || '')}" placeholder="${esc(t('find_ph'))}" aria-label="${esc(t('find'))}" autocapitalize="off" autocomplete="off" spellcheck="false"></div><div id="hits" aria-live="polite"></div>`);
    const input = document.getElementById('q'), box = document.getElementById('hits');
    let items = null, lost = false;
    const show = () => { s.query = input.value; const hits = items ? K.search(items, input.value, lang()) : []; box.innerHTML = !input.value.trim() ? `<p class="vz-muted">${esc(t('find_hint'))}</p>` : lost ? `<p class="vz-note">${esc(t('failed'))}</p><div class="vz-acts">${btn('again_open', t('retry'), 'pri')}</div>` : !items ? `<p class="vz-muted">${esc(U.t('p.loading'))}</p>` : hits.length ? list(hits.slice(0, 40)) : `<p class="vz-muted">${esc(t('find_none'))}</p>`; };
    const ready = () => { items = pool(); show(); };
    input.oninput = show; input.focus();
    if (order.every((i) => byId.has(i))) { ready(); return; }
    show();
    fetchWords(order).then(() => { if (box.isConnected) ready(); }, (e) => { console.warn('[words]', e); lost = true; if (box.isConnected) show(); });
  }
  function map() {
    const topic = D.topics.find((x) => x.id === s.topic) || now();
    need(topic.branches.flatMap((b) => b.items), () => drawMap(topic));
  }
  function drawMap(topic) {
    paint('map', `<div class="pw-row"><h1 tabindex="-1">${esc(t('map'))}</h1><div class="vz-acts" style="margin:0"><button type="button" class="vz-btn" data-a="zout" aria-label="${esc(t('zoom_out'))}">−</button><button type="button" class="vz-btn" data-a="zin" aria-label="${esc(t('zoom_in'))}">+</button></div></div><p class="vz-muted">${esc(t('map_hint'))}</p>${D.topics.length > 1 ? `<div class="pw-topics">${D.topics.map((x) => `<button type="button" class="vz-btn${x === topic ? ' pri' : ''}" data-topic="${x.id}" aria-pressed="${x === topic}">${esc(x.icon)} ${esc(name(x.title))}</button>`).join('')}</div>` : ''}<div class="pw-map" id="map"></div>`);
    const tree = { id: 'root', label: name(topic.title), sub: t('words_n', { n: topic.branches.reduce((n, b) => n + b.items.length, 0) }), children: topic.branches.map((b) => ({ id: 'b:' + b.id, label: b.icon + ' ' + name(b.name), sub: t('words_n', { n: b.items.length }), children: b.items.map((i) => { const x = byId.get(i); return { id: i, label: es(x), sub: gloss(x), state: status(i) }; }) })) };
    s.map = window.WordMap(document.getElementById('map'), tree, { open: s.branch, branch: (id) => { s.branch = id; }, word: (id) => go(() => detail(id)) });
  }
  function settings() {
    const cur = (s.data || {}).settings || { daily_goal: 20, remind: true, remind_at: '20:00' }, B = window.parent.AppTts;
    paint('settings', `${h1(t('settings'))}<label class="pw-field"><span>${esc(t('goal'))}</span><select id="goal">${[5, 10, 15, 20, 25, 30].map((n) => `<option${n === cur.daily_goal ? ' selected' : ''}>${n}</option>`).join('')}</select><small class="vz-muted">${esc(t('goal_sub', { n: D.perDay }))}</small></label>
      <label class="vz-check" style="margin-bottom:16px"><input type="checkbox" id="auto"${U.store.get('vz_words_auto', true) ? ' checked' : ''}><span><b>${esc(t('auto'))}</b></span></label>
      <label class="vz-check"><input type="checkbox" id="remind"${cur.remind ? ' checked' : ''}><span><b>${esc(t('remind'))}</b></span></label><label class="pw-field"><span>${esc(t('remind_at'))}</span><input type="time" id="at" value="${esc(cur.remind_at)}"></label>
      ${B && W ? `<label class="pw-field"><span>${esc(t('budget'))}</span><select id="budget">${B.CHOICES.map((n) => `<option${n === B.limit() ? ' selected' : ''}>${n}</option>`).join('')}</select><small class="vz-muted">${esc(t('budget_sub', { n: B.used() }))}</small></label>` : ''}`);
    const save = async (patch) => { try { const j = await api('settings', patch); if (s.data) { s.data.settings = j.settings; s.data.session = j.session; } U.toast(t('saved')); if (window.parent.AppHost && window.parent.AppHost.remindChanged) window.parent.AppHost.remindChanged(); } catch (e) { U.toast(e.message); } };
    const el = (id) => document.getElementById(id);
    el('goal').onchange = (e) => save({ daily_goal: Number(e.target.value) }); el('remind').onchange = (e) => save({ remind: e.target.checked }); el('at').onchange = (e) => { if (e.target.value) save({ remind_at: e.target.value }); };
    el('auto').onchange = (e) => U.store.set('vz_words_auto', e.target.checked); if (el('budget')) el('budget').onchange = (e) => B.setLimit(Number(e.target.value));
  }

  const act = {
    home: () => { s.stack = []; s.here = home; home(); }, reload: () => { s.failed = false; home(); load(); },
    review: () => go(() => cards(s.data.session.due, t('review'))), learn: () => go(() => cards(s.data.session.new, t('learn'))), cards: () => { const ids = D.days[s.day - 1]; go(() => cards(ids, t('cards'))); },
    test: () => go(() => quiz(pick(order), t('test'))), quizday: () => { const ids = D.days[s.day - 1]; go(() => quiz(K.shuffle(ids).slice(0, QUIZ), t('test'))); }, quizrun: () => { const ids = [...new Set(s.run.ids)]; go(() => quiz(K.shuffle(ids).slice(0, QUIZ), t('test'))); }, quizagain: () => s.here(), again_open: () => s.here(),
    find: () => go(() => find(s.query)), map: () => go(map), settings: () => go(settings), listen, make, keys: () => app.openKeys(t('title')), flip: () => { s.run.flip = true; card(); }, next: () => { s.run.at++; ask(); },
    check: () => answer(document.getElementById('typed').value), zin: () => s.map.zoom(1.25), zout: () => s.map.zoom(0.8),
    fav: async (b) => { const id = b.dataset.id, on = !(rec(id) || {}).favorite; try { const j = await api('favorite', { word_id: id, on }); if (s.data) s.data.map.set(id, j.record); b.textContent = t(on ? 'unfav' : 'fav'); } catch (e) { U.toast(e.message); } },
  };
  view.addEventListener('click', (e) => {
    const b = e.target.closest('button'); if (!b || b.disabled) return; const d = b.dataset;
    if (d.a) act[d.a](b); else if (d.hear) hear(byId.get(d.hear), b); else if (d.word) go(() => detail(d.word)); else if (d.topic) { s.topic = d.topic; s.branch = ''; map(); } else if (d.day) go(() => day(Number(d.day))); else if (d.grade) grade(d.grade); else if (d.opt) answer(s.run.qs[s.run.at].options[Number(d.opt)], b);
  });
  view.addEventListener('keydown', (e) => { if (e.key === 'Enter' && e.target.id === 'typed' && !e.isComposing) { e.preventDefault(); if (s.run.qs[s.run.at].done) act.next(); else act.check(); } });
  U.back(() => { if (s.at === 'home') { quiet(); return false; } return back(); });
  window.addEventListener('pagehide', quiet);
  window.addEventListener('app-lang', () => { if (['home', 'day', 'word', 'find', 'map', 'settings'].includes(s.at)) s.here(); });
  if (W) { W.onChange(() => { if (s.at === 'day' && !s.playing) { const b = document.getElementById('pack'); if (b) b.innerHTML = audioBox(s.day); } }); W.load().catch((e) => console.warn('[words]', e)); }

  s.here = home; home();
  load().then(() => { const go1 = Q.get('go'), w = Q.get('word'); if (topicAt.has(w)) go(() => detail(w)); else if (go1 === 'review' && s.data && s.data.session.due.length) act.review(); else if (go1 === 'learn' && s.data && s.data.session.new.length) act.learn(); else if (go1 === 'map' || go1 === 'settings') act[go1](); });
})();
