(function () {
  'use strict';
  const I = window.AppI18n, C = window.ES_CONTENT, app = window.AppWebView;
  const G = window.EsGrader.create(C);
  const t = (k, v) => I.t('vz.' + k, v);
  const esc = (v) => String(v == null ? '' : v).replace(/[&<>"']/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[m]));
  const support = () => I.support(), locale = () => I.targetLocale();
  const say = (o, lang) => (o && (o[lang || support()] || o.en || o.vi || Object.values(o)[0])) || '';
  const regional = (v) => (typeof v === 'string' ? v : (v && (v[locale()] || v['es-ES'])) || '');
  const gloss = (o) => (o && (o[support()] || (support() === 'es' ? '' : o.en))) || '';
  const regionName = () => t('region.' + locale());
  const sid = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  let serial = 0;

  const store = {
    get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (_) { return false; } return true; },
  };

  let toastTimer = 0;
  function toast(text) {
    let el = document.querySelector('.vz-toast');
    if (!el) { el = document.createElement('div'); el.className = 'vz-toast'; el.setAttribute('role', 'status'); document.body.append(el); }
    el.textContent = text; el.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(() => { el.hidden = true; }, 6000);
  }

  const voice = {
    supported() {
      const s = window.speechSynthesis;
      return !!(s && window.SpeechSynthesisUtterance && s.getVoices().some((v) => /^es/i.test(v.lang)));
    },
    stop() { try { window.speechSynthesis && window.speechSynthesis.cancel(); } catch (_) { return; } document.querySelectorAll('.vz-say.on').forEach((b) => b.classList.remove('on')); },
    play(text, gender, btn, rate) {
      this.stop();
      const u = new window.SpeechSynthesisUtterance(text), list = window.speechSynthesis.getVoices();
      u.lang = locale(); u.rate = rate || 0.92; u.gender = gender || '';
      u.voice = list.find((v) => v.lang.replace('_', '-') === locale()) || list.find((v) => /^es/i.test(v.lang)) || null;
      const off = () => { if (btn) btn.classList.remove('on'); };
      if (btn) btn.classList.add('on');
      u.onstart = (e) => { const note = I.otherVoice(e.lang); if (note && !this.noted) { this.noted = true; toast(note); } };
      u.onend = off;
      u.onerror = (e) => { off(); if (/unavailable/.test(e.error || '')) toast(t('p.no_voice')); };
      window.speechSynthesis.speak(u);
    },
  };
  const sayBtn = (text, gender) => (voice.supported() ? `<button type="button" class="vz-say" data-say="${esc(text)}" data-gender="${esc(gender || '')}" aria-label="${esc(t('p.listen'))}: ${esc(text)}"><span aria-hidden="true">🔊</span></button>` : '');
  document.addEventListener('click', (e) => {
    const b = e.target.closest('.vz-say[data-say]'); if (!b) return;
    e.preventDefault(); e.stopPropagation();
    if (b.classList.contains('on')) voice.stop(); else voice.play(b.dataset.say, b.dataset.gender, b);
  }, true);
  window.addEventListener('pagehide', () => voice.stop());

  const Recognizer = () => window.SpeechRecognition || window.webkitSpeechRecognition;
  function record(module, item, res, opts) {
    const goal = G.goals[item.goal], ok = res.verdict === 'accept' || res.verdict === 'accept_with_region_note';
    if (!goal || (!ok && !res.record) || !window.LearningEvents) return;
    const code = ok || item.lessonOnly ? '' : res.errors[0].code;
    const skill = code && C.grading.errors[code].skill === 'spelling' ? 'spelling' : goal.skill;
    const metadata = { goal: item.goal, context: item.id, hinted: !!opts.hinted, mode: item.mode === 'choice' ? 'choice' : opts.channel, locale: locale(), support: support(), verdict: res.verdict };
    if (code) metadata.error_code = code;
    if (res.tag) metadata.branch = res.tag;
    window.LearningEvents.record({ event_id: [module, sid, item.id, ++serial].join(':'), source_module: module, activity_type: 'item_answer', skill,
      target_type: 'goal', target_key: item.goal, outcome: ok ? 'correct' : 'incorrect', occurred_at: Date.now(), metadata });
  }

  const CHARS = ['á', 'é', 'í', 'ó', 'ú', 'ñ', 'ü', '¿', '¡'];
  function insert(input, ch) {
    const a = input.selectionStart, b = input.selectionEnd;
    input.value = input.value.slice(0, a) + ch + input.value.slice(b);
    input.focus(); input.setSelectionRange(a + ch.length, a + ch.length);
  }

  function replyLines(marks, value) {
    const lines = Object.keys(marks).map((k) => `${marks[k] ? '✓' : '○'} ${esc(t('k.m_' + k))}`);
    if (value.trim().split(/\s+/).length < 8) lines.push(esc(t('k.longer')));
    return lines;
  }

  function card(host, itemId, opts) {
    const item = typeof itemId === 'string' ? G.items[itemId] : itemId, uid = 'c' + (++serial);
    const state = { hinted: false, failed: false, busy: false, done: false, tries: 0 };
    const choice = item.mode === 'choice', mic = !!opts.mic && !choice, log = (value, ok, res) => { const e = (res.errors || [])[0] || {}; if (opts.onAttempt) opts.onAttempt({ item, value, ok, code: e.code || '', fix: e.fix || '', marks: res.marks || null }); };
    host.innerHTML = `<div class="vz-card" data-item="${esc(item.id)}">
      ${opts.why ? `<p class="vz-why">${esc(opts.why)}</p>` : ''}
      <p class="vz-prompt" id="${uid}p" lang="${esc(support())}">${esc(say(item.prompt))}</p>
      ${choice ? `<div class="vz-opts" role="group" aria-labelledby="${uid}p">${item.choices.map((x, i) => `<button type="button" class="vz-opt" data-i="${i}" lang="es">${esc(x)}</button>`).join('')}</div>`
        : `<label class="vz-label" for="${uid}i">${esc(t('p.answer'))}</label>
        <textarea class="vz-input" id="${uid}i" rows="${item.mode === 'reply' || item.min > 6 ? 4 : 2}" lang="es" autocapitalize="off" autocomplete="off" autocorrect="off" spellcheck="false" placeholder="${esc(t('p.placeholder'))}"></textarea>
        <div class="vz-chars" role="group" aria-label="${esc(t('p.chars'))}">${CHARS.map((c) => `<button type="button" data-ch="${c}" lang="es">${c}</button>`).join('')}</div>`}
      <div class="vz-fb" role="status" aria-live="polite"></div>
      <div class="vz-acts">
        ${mic ? `<button type="button" class="vz-btn mic" data-a="mic"><span aria-hidden="true">🎤</span> <span>${esc(t('p.mic'))}</span></button>` : ''}
        ${choice ? '' : `<button type="button" class="vz-btn pri" data-a="check">${esc(t('p.check'))}</button>`}
        ${item.cue ? `<button type="button" class="vz-btn ghost" data-a="hint">${esc(t('p.hint'))}</button>` : ''}
      </div></div>`;
    const root = host.firstElementChild, input = root.querySelector('.vz-input'), fb = root.querySelector('.vz-fb'), acts = root.querySelector('.vz-acts');
    const show = (cls, lines) => { fb.className = 'vz-fb ' + cls; fb.innerHTML = lines.map((x) => `<p>${x}</p>`).join(''); };
    const btn = (a) => acts.querySelector(`[data-a="${a}"]`);
    const model = () => regional(item.model);

    function finish(res) {
      state.done = true; markSeen(item.id);
      root.classList.add('ok');
      if (input) input.readOnly = true;
      root.querySelectorAll('.vz-opt,.vz-chars button').forEach((b) => { b.disabled = true; });
      acts.innerHTML = opts.onNext ? `<button type="button" class="vz-btn pri" data-a="next">${esc(opts.nextLabel || t('p.next'))}</button>` : '';
      if (opts.onNext) { acts.firstElementChild.focus({ preventScroll: true }); }
      if (opts.onDone) opts.onDone({ item, value: input ? input.value : '', tag: res.tag || '', independent: !state.hinted && !state.failed, failed: state.failed });
    }
    function answer(value, channel, confidence) {
      if (state.done || state.busy) return;
      state.busy = true; setTimeout(() => { state.busy = false; }, 250);
      const res = G.grade(item, value, { locale: locale(), channel, confidence });
      const lines = G.feedback(res, support(), regionName()).map(esc);
      const ok = res.verdict === 'accept' || res.verdict === 'accept_with_region_note';
      if (res.need) lines.splice(0, lines.length, esc(res.need.short ? t('m.longer', { n: res.need.n }) : t('m.missing', { cue: say(item.cue) })));
      if (res.marks) lines.splice(ok || res.record ? lines.length : 0, ok || res.record ? 0 : lines.length, ...replyLines(res.marks, value));
      if (ok || res.record || res.marks) log(value, ok, res);
      record(opts.module, item, res, { hinted: state.hinted || state.failed, channel });
      if (ok) {
        if (state.hinted && !state.failed) lines[0] = esc(t('p.hinted'));
        if (choice && item.why) lines.push(esc(say(item.why)));
        const said = choice ? item.choices[item.correct] : value;
        show('good', lines); fb.insertAdjacentHTML('beforeend', `<p class="vz-line"><span lang="es">${esc(said)}</span>${sayBtn(said)}</p>`);
        finish(res);
        return;
      }
      state.tries++;
      if (res.record) {
        state.failed = true;
        if (opts.onError) opts.onError({ item, code: res.errors[0].code });
        if (choice && item.why) { lines.length = 0; lines.push(esc(say(item.why))); }
        show('bad', lines);
      } else show('info', lines);
      if (!choice && state.tries >= 2 && !btn('model')) acts.insertAdjacentHTML('beforeend', `<button type="button" class="vz-btn ghost" data-a="model">${esc(t('p.model'))}</button>`);
      if (input) input.focus({ preventScroll: true });
    }

    function listen() {
      const R = Recognizer();
      if (!R) { show('info', [esc(t('p.no_speech'))]); btn('mic').hidden = true; input.focus(); return; }
      voice.stop();
      const rec = new R(), label = btn('mic').lastElementChild; let got = false;
      rec.lang = locale(); rec.interimResults = false; rec.maxAlternatives = 1;
      state.rec = rec; btn('mic').classList.add('on'); label.textContent = t('p.listening');
      const end = () => { if (state.rec !== rec) return; state.rec = null; const b = btn('mic'); if (b) { b.classList.remove('on'); label.textContent = t('p.mic'); } };
      rec.onresult = (e) => {
        const best = e.results[0][0]; got = true; input.value = best.transcript;
        const c = Number(best.confidence);
        answer(best.transcript, 'speech', c > 0 ? c : null);
        fb.insertAdjacentHTML('afterbegin', `<p class="vz-heard" lang="${esc(I.ui())}">${esc(t('p.heard', { text: best.transcript }))}</p>`);
      };
      rec.onerror = (e) => {
        got = true;
        const denied = /not-allowed/.test(e.error), none = /service-not-allowed|language-not-supported|language-unavailable/.test(e.error);
        show('info', [esc(t(none ? 'p.no_speech' : denied ? 'p.mic_denied' : 'p.mic_failed'))]);
        if (none) btn('mic').hidden = true;
      };
      rec.onend = () => { end(); if (!got) show('info', [esc(t('p.mic_failed'))]); };
      try { rec.start(); } catch (_) { end(); show('info', [esc(t('p.no_speech'))]); }
    }

    root.addEventListener('click', (e) => {
      const ch = e.target.closest('[data-ch]'); if (ch) { insert(input, ch.dataset.ch); return; }
      const o = e.target.closest('.vz-opt');
      if (o && !o.disabled) {
        answer(o.dataset.i, 'choice');
        const right = Number(o.dataset.i) === item.correct;
        o.classList.add(right ? 'right' : 'wrong'); if (!right) o.disabled = true;
        return;
      }
      const a = e.target.closest('[data-a]'); if (!a) return;
      const k = a.dataset.a;
      if (k === 'next') { if (!state.left) { state.left = true; voice.stop(); opts.onNext(); } }
      else if (k === 'check') answer(input.value, 'text');
      else if (k === 'hint') { state.hinted = true; show('info', [esc(say(item.cue))]); if (input) input.focus({ preventScroll: true }); }
      else if (k === 'model') { state.hinted = true; show('info', [esc(t('p.model_is'))]); fb.insertAdjacentHTML('beforeend', `<p class="vz-line"><span lang="es">${esc(model())}</span>${sayBtn(model())}</p>`); if (item.selfCheck && !btn('same')) acts.insertAdjacentHTML('beforeend', `<button type="button" class="vz-btn" data-a="same">${esc(t('p.same'))}</button>`); }
      else if (k === 'same') { if (input.value.trim()) { log(input.value, true, {}); show('info', [esc(t('p.same_done'))]); finish({ tag: '' }); } else input.focus(); }
      else if (k === 'mic') { if (state.rec) state.rec.stop(); else listen(); }
    });
    if (input) input.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) { e.preventDefault(); answer(input.value, 'text'); } });
    return { stop() { if (state.rec) state.rec.abort(); } };
  }

  const usable = (id) => { const x = G.items[id]; return x && !x.lessonOnly && !['sense', 'phoneme'].includes(x.mode) && (!x.locales || x.locales.includes(locale())); };
  const SEEN = 'vz_practice_seen';
  function pick(ids, n) {
    const seen = store.get(SEEN, {});
    return ids.filter(usable).map((id, i) => ({ id, at: seen[id] || 0, i })).sort((a, b) => a.at - b.at || a.i - b.i).slice(0, n).map((x) => x.id);
  }
  function markSeen(id) { const s = store.get(SEEN, {}); s[id] = Date.now(); store.set(SEEN, s); }
  const back = (fn) => app && app.onBack && app.onBack(fn);

  const ttsNote = (e) => (e.kind === 'tts_budget' ? t('w.pack_budget', { n: e.limit }) : t('w.pack_paused', { time: new Date(e.until || Date.now()).toLocaleTimeString(window.AppI18n.ui(), { hour: '2-digit', minute: '2-digit' }) }));

  window.EsUI = { ttsNote, t, esc, say, regional, gloss, support, locale, regionName, store, toast, voice, Recognizer, sayBtn, card, grader: G, usable, pick, back, sid };
})();
