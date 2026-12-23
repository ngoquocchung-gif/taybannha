(function () {
  'use strict';
  const U = window.EsUI, { t, esc, say } = U, C = window.ES_CONTENT, S = C.sounds, G = U.grader, app = window.AppWebView;
  const view = document.getElementById('view'), MAX_RECORD = 20;
  const byId = (list, id) => list.find((x) => x.id === id);
  const now = { key: '', card: null, tape: null, url: '', alive: 0 };
  const h1 = (title, sub) => `<h1 tabindex="-1">${esc(title)}</h1>${sub ? `<p class="vz-muted">${esc(sub)}</p>` : ''}`;
  const say2 = (text) => `${U.sayBtn(text)}${U.voice.supported() ? `<button type="button" class="vz-say slow" data-slow="${esc(text)}" aria-label="${esc(t('s.slow'))}: ${esc(text)}"><span aria-hidden="true">🐢</span></button>` : ''}`;

  function shuffle(list) {
    const a = list.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  }
  function release() {
    now.alive++;
    if (now.tape) now.tape.cancel();
    if (now.card) now.card.stop();
    if (now.url) URL.revokeObjectURL(now.url);
    now.card = now.tape = null; now.url = '';
    U.voice.stop();
  }
  function paint(html, title) {
    release(); view.innerHTML = html; app.setTitle(title || t('s.title')); window.scrollTo(0, 0);
    const h = view.querySelector('h1'); if (h) h.focus({ preventScroll: true });
  }
  function done(skill, mode, ok, total) {
    window.LearningEvents.record({ event_id: `practice:${U.sid}:${mode}:${now.key}:${Date.now()}`, source_module: 'practice', activity_type: 'drill_complete', skill, outcome: 'completed',
      score: ok, max_score: total, occurred_at: Date.now(), metadata: { mode, unit: now.key, locale: U.locale(), correct_count: ok, question_count: total } });
    const seen = U.store.get('vz_sounds_done', {}); seen[now.key] = Date.now(); U.store.set('vz_sounds_done', seen);
  }

  async function openTape(onStop) {
    if (!navigator.mediaDevices || !window.MediaRecorder) throw new Error('unsupported');
    const mine = now.alive, stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
    const close = () => stream.getTracks().forEach((x) => x.stop());
    if (mine !== now.alive) { close(); throw new Error('left'); }
    const rec = new MediaRecorder(stream), chunks = [], started = Date.now();
    let peak = 0, ctx = null, over = false;
    try {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      const an = ctx.createAnalyser(), buf = new Uint8Array(an.fftSize);
      ctx.createMediaStreamSource(stream).connect(an);
      const look = () => { if (over) return; an.getByteTimeDomainData(buf); for (const v of buf) peak = Math.max(peak, Math.abs(v - 128)); requestAnimationFrame(look); };
      look();
    } catch (_) { peak = 128; }
    const free = () => { over = true; clearTimeout(timer); close(); if (ctx) ctx.close().catch(() => {}); };
    const timer = setTimeout(() => stop(), MAX_RECORD * 1000);
    function stop() { if (!over && rec.state !== 'inactive') rec.stop(); }
    rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    rec.onstop = () => { if (over) return; const ms = Date.now() - started; free(); onStop({ blob: new Blob(chunks, { type: rec.mimeType || 'audio/webm' }), ms, silent: !chunks.length || ms < 300 || peak < 4 }); };
    rec.start();
    return { stop, cancel() { if (over) return; free(); rec.onstop = null; if (rec.state !== 'inactive') rec.stop(); } };
  }
  const micNote = (e) => t(/NotAllowed|Permission|Denied/i.test(`${e && e.name} ${e && e.message}`) ? 's.mic_denied' : 's.mic_none');

  function compare(text) {
    return `<div class="vz-cmp" data-cmp="${esc(text)}"><div class="vz-line"><span lang="es" class="es">${esc(text)}</span>${say2(text)}</div>
      <div class="vz-acts"><button type="button" class="vz-btn mic" data-rec><span aria-hidden="true">🎤</span> <span>${esc(t('s.record'))}</span></button><button type="button" class="vz-btn" data-mine hidden><span aria-hidden="true">▶</span> <span>${esc(t('s.mine'))}</span></button></div>
      <p class="vz-muted" role="status" hidden></p></div>`;
  }
  async function toggleTape(box) {
    const btn = box.querySelector('[data-rec]'), mine = box.querySelector('[data-mine]'), note = box.querySelector('[role=status]');
    const tell = (x) => { note.hidden = !x; note.textContent = x; };
    const idle = () => { btn.classList.remove('on'); btn.lastElementChild.textContent = t('s.record'); };
    if (now.tape && now.tape.box === box) { now.tape.stop(); return; }
    if (now.opening) return;
    if (now.tape) { now.tape.cancel(); const old = view.querySelector('[data-rec].on'); if (old) { old.classList.remove('on'); old.lastElementChild.textContent = t('s.record'); } now.tape = null; }
    U.voice.stop(); tell(''); now.opening = true;
    try {
      const tape = await openTape((r) => {
        now.tape = null; idle();
        if (r.silent) { mine.hidden = true; tell(t('s.empty')); return; }
        if (now.url) { URL.revokeObjectURL(now.url); view.querySelectorAll('[data-mine]').forEach((b) => { b.hidden = true; }); }
        now.url = URL.createObjectURL(r.blob); mine.hidden = false; tell(t('s.compare'));
      });
      tape.box = box; now.tape = tape;
      btn.classList.add('on'); btn.lastElementChild.textContent = t('s.stop');
    } catch (e) { if (e.message !== 'left') { idle(); tell(micNote(e)); } } finally { now.opening = false; }
  }
  function playMine() { if (!now.url) return; U.voice.stop(); new Audio(now.url).play().catch(() => U.toast(t('s.play_fail'))); }

  function home() {
    now.key = '';
    const seen = U.store.get('vz_sounds_done', {});
    const rows = (list, kind) => `<ul class="vz-rows">${list.map((x) => `<li><button type="button" class="vz-row" data-open="${kind}:${esc(x.id || x.lessonId)}"><span class="ic" aria-hidden="true">${x.icon}</span><span class="tx"><b>${esc(say(x.title))}</b>${seen[x.id || kind + x.lessonId] ? `<span class="vz-tag">${esc(t('s.done'))}</span>` : ''}</span></button></li>`).join('')}</ul>`;
    paint(`${h1(t('s.title'), t('s.sub'))}${U.voice.supported() ? '' : `<p class="vz-note">${esc(t('p.no_voice'))}</p>`}
      <h2>${esc(t('s.loops'))}</h2>${rows(C.lessons, 'loop')}<h2>${esc(t('s.sounds'))}</h2>${rows(S.sounds, 'sound')}<h2>${esc(t('s.readings'))}</h2>${rows(S.readings, 'read')}`);
  }

  function sound(x) {
    now.key = x.id;
    const cell = (p, i) => `<div class="vz-line"><span><b lang="es" class="es">${esc(i ? p.b : p.a)}</b><small>${esc(say(p.means[i]))}</small></span>${say2(i ? p.b : p.a)}</div>`;
    const canGuess = U.voice.supported() && x.pairs.some((p) => !p.same), canHear = !!U.Recognizer() && x.pairs.some((p) => !p.same && !/\s/.test(p.a));
    paint(`${h1(say(x.title))}<p>${esc(say(x.tip))}</p>
      <h2>${esc(t('s.pairs'))}</h2>${x.pairs.map((p, n) => `<div class="vz-card">${cell(p, 0)}${cell(p, 1)}${p.same ? `<p class="vz-muted">${esc(t('s.same'))}</p>` : canHear && !/\s/.test(p.a) ? `<div class="vz-acts"><button type="button" class="vz-btn ghost" data-hear="${n}">${esc(t('s.hear'))}</button></div><p class="vz-muted" role="status" hidden></p>` : ''}</div>`).join('')}
      ${canGuess ? `<div class="vz-acts"><button type="button" class="vz-btn pri" data-guess>${esc(t('s.guess'))}</button></div>` : ''}
      <h2>${esc(t('s.repeat'))}</h2><p class="vz-muted">${esc(t('s.repeat_sub'))}</p>${x.say.map(compare).join('')}
      <p class="vz-note">${esc(t('s.regions'))}</p>`, say(x.title));
    view.onclick = (e) => {
      const g = e.target.closest('[data-guess]'), hear = e.target.closest('[data-hear]');
      if (g) guess(x); else if (hear) machine(hear, x.pairs[Number(hear.dataset.hear)]);
    };
  }

  const plain = (v) => String(v || '').toLowerCase().normalize('NFC').replace(/[^\p{L}\s]/gu, '').trim();
  function machine(btn, pair) {
    const note = btn.closest('.vz-card').querySelector('[role=status]'), rec = new (U.Recognizer())(), mine = now.alive;
    const tell = (x) => { if (mine !== now.alive) return; note.hidden = false; note.textContent = x; };
    if (now.tape) { now.tape.cancel(); now.tape = null; }
    U.voice.stop(); btn.disabled = true; tell(t('p.listening')); let told = false;
    rec.lang = U.locale(); rec.maxAlternatives = 3; rec.interimResults = false;
    rec.onresult = (e) => {
      told = true;
      const heard = [...e.results[0]].map((r) => plain(r.transcript)).filter(Boolean), hit = [pair.a, pair.b].filter((w) => heard.includes(plain(w)));
      tell(hit.length === 1 ? t('s.heard', { text: hit[0] }) : hit.length ? t('s.unsure', { a: pair.a, b: pair.b }) : t('s.heard_other', { text: heard[0] || '…', a: pair.a, b: pair.b }));
    };
    rec.onerror = (e) => { told = true; tell(t(/not-allowed/.test(e.error) ? 's.mic_denied' : /language|service/.test(e.error) ? 'p.no_speech' : 's.empty')); };
    rec.onend = () => { btn.disabled = false; if (!told) tell(t('s.empty')); };
    try { rec.start(); } catch (_) { btn.disabled = false; tell(t('p.no_speech')); }
  }

  function guess(x) {
    const pool = x.pairs.filter((p) => !p.same), rounds = shuffle([...pool, ...pool, ...pool]).slice(0, 6);
    let at = 0, ok = 0;
    const step = () => {
      if (at === rounds.length) {
        done('listening', 'sounds', ok, rounds.length);
        end(t('p.done_score', { ok, n: rounds.length }), () => sound(x), () => guess(x)); return;
      }
      const p = rounds[at], right = Math.random() < 0.5 ? 0 : 1, word = right ? p.b : p.a;
      paint(`${bar(at, rounds.length)}<h1 tabindex="-1">${esc(t('s.which'))}</h1><div class="vz-big">${say2(word)}</div>
        <div class="vz-opts">${[p.a, p.b].map((w, i) => `<button type="button" class="vz-opt" data-i="${i}"><b lang="es">${esc(w)}</b> <small>${esc(say(p.means[i]))}</small></button>`).join('')}</div><div class="vz-acts"></div>`, say(x.title));
      U.voice.play(word);
      view.onclick = (e) => {
        const o = e.target.closest('.vz-opt'); if (o && !o.disabled) {
          const hit = Number(o.dataset.i) === right; ok += hit;
          view.querySelectorAll('.vz-opt').forEach((b, i) => { b.disabled = true; if (i === right) b.classList.add('right'); else if (b === o) b.classList.add('wrong'); });
          view.querySelector('.vz-acts').innerHTML = `<button type="button" class="vz-btn pri" data-next>${esc(t('p.next'))}</button>`;
          if (!hit) U.voice.play(word);
        } else if (e.target.closest('[data-next]')) { at++; step(); }
      };
    };
    step();
  }
  const bar = (at, n) => `<div class="vz-bar"><span>${esc(t('p.progress', { n: at + 1, total: n }))}</span><i aria-hidden="true"><b style="width:${Math.round(at * 100 / n)}%"></b></i></div>`;
  function end(sub, back, again) {
    paint(`<div class="vz-end" role="status"><div class="ico" aria-hidden="true">🎉</div>${h1(t('p.done_title'), sub)}<div class="vz-acts"><button type="button" class="vz-btn pri" data-back>${esc(t('s.back'))}</button><button type="button" class="vz-btn" data-again>${esc(t('p.again'))}</button></div></div>`);
    view.onclick = (e) => { if (e.target.closest('[data-back]')) back(); else if (e.target.closest('[data-again]')) again(); };
  }

  function loop(L) {
    now.key = 'loop' + L.lessonId;
    const lines = L.segments.filter((s) => s.kind === 'dialogue'), picked = shuffle(lines).slice(0, 4);
    const item = shuffle(L.activities.filter((a) => a.type === 'transfer').map((a) => a.item).filter(U.usable))[0], total = picked.length + (item ? 1 : 0);
    let at = 0, ok = 0;
    const speakNew = () => {
      paint(`${bar(at, total)}${h1(t('s.new'))}<div id="slot"></div>`, say(L.title)); view.onclick = null;
      now.card = U.card(view.querySelector('#slot'), item, { module: 'practice', mic: true, nextLabel: t('p.finish'), onNext: finish });
    };
    const finish = () => { done('listening', 'loop', ok, picked.length); end(t('s.loop_score', { ok, n: picked.length }), home, () => loop(L)); };
    const step = () => {
      if (at === picked.length) { if (item) speakNew(); else finish(); return; }
      const s = picked[at], text = U.regional(s.text), voiced = U.voice.supported();
      const opts = shuffle([s, ...shuffle(lines.filter((x) => U.gloss(x.gloss) !== U.gloss(s.gloss))).slice(0, 2)]), meaning = U.gloss(s.gloss);
      const reveal = (hit) => {
        view.querySelector('#text').innerHTML = `${compare(text)}${meaning ? `<p class="vz-muted">${esc(meaning)}</p>` : ''}`;
        view.querySelector('#hint').hidden = true;
        view.querySelector('#go').innerHTML = `<button type="button" class="vz-btn pri" data-next>${esc(t('p.next'))}</button>`;
        if (hit) ok++;
      };
      paint(`${bar(at, total)}${h1(t(voiced ? 's.listen_first' : 's.read_first'))}<div class="vz-big">${voiced ? say2(text) : ''}</div>
        <div id="text">${voiced ? '' : `<p lang="es" class="es">${esc(text)}</p>`}</div>
        ${meaning ? `<div class="vz-opts" role="group" aria-label="${esc(t('s.meaning'))}">${opts.map((x) => `<button type="button" class="vz-opt" data-id="${esc(x.id)}">${esc(U.gloss(x.gloss))}</button>`).join('')}</div>` : ''}
        <div class="vz-acts"><button type="button" class="vz-btn ghost" id="hint">${esc(t('s.show'))}</button><span id="go"></span></div>`, say(L.title));
      if (voiced) U.voice.play(text);
      let hinted = false, shown = false;
      view.onclick = (e) => {
        const o = e.target.closest('.vz-opt');
        if (o && !shown) {
          const hit = o.dataset.id === s.id; o.classList.add(hit ? 'right' : 'wrong'); o.disabled = true;
          if (hit) { shown = true; view.querySelectorAll('.vz-opt').forEach((b) => { b.disabled = true; }); reveal(!hinted); } else { hinted = true; if (voiced) U.voice.play(text); }
        } else if (e.target.closest('#hint')) {
          if (!meaning) { shown = true; reveal(false); return; }
          hinted = true; view.querySelector('#text').innerHTML = `<p lang="es" class="es">${esc(text)}</p>`; view.querySelector('#hint').hidden = true;
        } else if (e.target.closest('[data-next]')) { at++; step(); }
      };
    };
    step();
  }

  function reading(R) {
    now.key = R.id; let answered = 0, ok = 0;
    paint(`${h1(say(R.title), t('s.read_sub'))}<div class="vz-card">${R.lines.map((l, i) => `<div class="vz-word"><button type="button" class="flip" data-flip="${i}" aria-expanded="false"><b lang="es">${esc(l.es)}</b><small hidden>${esc(U.gloss(l))}</small></button>${U.sayBtn(l.es)}</div>`).join('')}</div>
      <h2>${esc(t('s.questions'))}</h2>${R.questions.map((q, n) => `<div class="vz-card" data-q="${n}"><p class="vz-prompt" lang="es">${esc(q.q)}</p><div class="vz-opts">${q.options.map((o, i) => `<button type="button" class="vz-opt" lang="es" data-i="${i}">${esc(o)}</button>`).join('')}</div></div>`).join('')}
      <h2>${esc(t('s.write'))}</h2><div class="vz-card"><p class="vz-prompt">${esc(say(R.write.task))}</p><textarea class="vz-input" lang="es" rows="2" autocapitalize="sentences" spellcheck="false" aria-label="${esc(t('p.answer'))}" placeholder="${esc(t('p.placeholder'))}"></textarea><div class="vz-acts"><button type="button" class="vz-btn" data-model>${esc(t('p.model'))}</button></div><div id="model"></div></div>
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-end>${esc(t('p.finish'))}</button></div>`, say(R.title));
    view.onclick = (e) => {
      const f = e.target.closest('[data-flip]'), o = e.target.closest('.vz-opt');
      if (f) { const m = f.querySelector('small'); if (m.textContent) { m.hidden = !m.hidden; f.setAttribute('aria-expanded', String(!m.hidden)); } }
      else if (o && !o.disabled) {
        const box = o.closest('[data-q]'), q = R.questions[Number(box.dataset.q)], hit = Number(o.dataset.i) === q.answer; answered++; ok += hit;
        box.querySelectorAll('.vz-opt').forEach((b, i) => { b.disabled = true; if (i === q.answer) b.classList.add('right'); else if (b === o) b.classList.add('wrong'); });
      } else if (e.target.closest('[data-model]')) {
        const input = view.querySelector('.vz-input'); if (!input.value.trim()) { input.focus(); return; }
        view.querySelector('#model').innerHTML = `<p class="vz-line"><span lang="es">${esc(R.write.model)}</span>${U.sayBtn(R.write.model)}</p><p class="vz-muted">${esc(t('s.model_note'))}</p>`;
      } else if (e.target.closest('[data-end]')) {
        if (answered) done('reading', 'reading', ok, R.questions.length);
        end(answered ? t('p.done_score', { ok, n: R.questions.length }) : '', home, () => reading(R));
      }
    };
  }

  const OPEN = { sound: (id) => byId(S.sounds, id) && sound(byId(S.sounds, id)), read: (id) => byId(S.readings, id) && reading(byId(S.readings, id)), loop: (id) => { const L = C.lessons.find((x) => x.lessonId === id); return L && loop(L); } };
  document.addEventListener('click', (e) => {
    const o = e.target.closest('[data-open]'), slow = e.target.closest('[data-slow]'), rec = e.target.closest('[data-rec]');
    if (o) { const [kind, id] = o.dataset.open.split(':'); OPEN[kind](id); }
    else if (slow) U.voice.play(slow.dataset.slow, '', slow, 0.6);
    else if (rec) toggleTape(rec.closest('[data-cmp]'));
    else if (e.target.closest('[data-mine]')) playMine();
  });
  const leave = () => { if (now.tape) now.tape.cancel(); now.tape = null; };
  document.addEventListener('visibilitychange', () => { if (document.hidden && now.tape) now.tape.stop(); });
  window.addEventListener('pagehide', leave);
  U.back(() => { if (!now.key) { release(); return false; } home(); return true; });
  home();
})();
