(function () {
  'use strict';
  const U = window.EsUI, { esc, store } = U, I = window.AppI18n, app = window.AppWebView, Calls = window.LiveCall, Engine = window.LiveVoiceInterpreter, Facts = window.InterpreterFacts;
  const t = (k, v) => U.t('ip.' + k, v), view = document.getElementById('view'), API = '/api/vip/translator/';
  const LANG = 'vz_interp_lang', MODE = 'vz_interp_mode', SAVE = 'vz_interp_save', MODES = ['auto', 'a2b', 'b2a'], LAST_MS = 20000;
  const s = { at: 'home', it: null, call: null, state: 'idle', turns: [], live: '', error: '', note: '', sessionId: '', seq: 0, busy: false, unsaved: false };
  const keys = () => store.get('vz_gemini_keys', []).map((k) => String(k || '').trim()).filter(Boolean);
  const active = () => !!s.it && !['idle', 'ended', 'failed'].includes(s.state);
  const mode = () => (MODES.includes(store.get(MODE, 'auto')) ? store.get(MODE, 'auto') : 'auto');
  const partner = () => { const own = store.get(LANG, ''), pick = Engine.normLang(own || U.support()); return pick.split('-')[0] === 'es' ? '' : pick; };
  const spanish = () => t('spanish', { region: U.regionName() });
  let names = null;
  function name(code) {
    if (String(code).split('-')[0] === 'es') return spanish();
    if (!names || names.ui !== I.ui()) { try { names = new Intl.DisplayNames([I.ui()], { type: 'language' }); } catch (_) { names = {}; } names.ui = I.ui(); }
    const n = names.of ? names.of(code) : (Engine.LANGUAGES.find((l) => l.code === code) || { native: code }).native;
    return n.charAt(0).toLocaleUpperCase(I.ui()) + n.slice(1);
  }
  const h1 = (title) => `<h1 tabindex="-1">${esc(title)}</h1>`;
  function paint(at, html) { s.at = at; view.innerHTML = html; window.scrollTo(0, 0); const h = view.querySelector('h1'); if (h) h.focus({ preventScroll: true }); }

  const side = (m) => { const a = name(partner()), b = spanish(); return m === 'auto' ? t('both') : m === 'a2b' ? `${a} → ${b}` : `${b} → ${a}`; };
  const directions = () => `<div class="ip-dir" role="radiogroup" aria-label="${esc(t('direction'))}">${MODES.map((m) => `<button type="button" role="radio" aria-checked="${m === mode()}" data-mode="${m}">${esc(side(m))}</button>`).join('')}</div>`;

  function home() {
    if (active()) { call(); return; }
    const a = partner(), mins = Calls.minutes('interp');
    const list = Engine.LANGUAGES.filter((l) => l.code !== 'es').map((l) => ({ code: l.code, label: name(l.code), native: l.native })).sort((x, y) => x.label.localeCompare(y.label, I.ui()));
    app.setTitle(t('title'));
    paint('home', `<div class="ip-pair"><label class="ip-side"><span class="vz-label">${esc(t(U.support() === 'es' ? 'other' : 'yours'))}</span><select id="lang">${a ? '' : `<option value="">${esc(t('pick'))}</option>`}${list.map((l) => `<option value="${l.code}"${l.code === a ? ' selected' : ''}>${esc(l.label.toLowerCase() === l.native.toLowerCase() ? l.label : l.label + ' · ' + l.native)}</option>`).join('')}</select></label>
      <div class="ip-side"><span class="vz-label">${esc(t(U.support() === 'es' ? 'yours' : 'other'))}</span><b>${esc(spanish())}</b></div></div>
      ${a ? directions() : `<p class="vz-note">${esc(t('pick_first'))}</p>`}
      <div class="vz-start"><button type="button" class="vz-btn pri" data-a="start"${a ? '' : ' disabled'}>🎤 ${esc(t('start'))}</button><button type="button" class="vz-btn" data-a="history">${esc(t('history'))}</button></div>
      <p class="vz-muted">${esc(t('unlimited'))}${mins ? ' ' + esc(t('each', { n: mins })) : ''}</p>
      <p class="vz-muted">${esc(t('care'))}</p>
      <label class="vz-check"><input type="checkbox" data-a="save"${store.get(SAVE, false) ? ' checked' : ''}><span><b>${esc(t('save'))}</b><small>${esc(t('save_sub'))}</small></span></label>`);
  }

  function call() {
    const over = s.state === 'ended' || s.state === 'failed', again = s.state === 'failed' && s.call && s.call.canResume();
    app.setTitle(t('title'));
    paint('call', `<div class="vz-stage${over ? ' off' : ''}"><p id="status" role="status"></p>${over ? '' : `<span class="clock" id="clock">${s.call.minutes ? Calls.format(s.call.left()) : '0:00'}</span>`}<i class="meter" aria-hidden="true"><b id="level"></b></i></div>
      ${over ? '' : `<details class="vz-help"><summary id="dir">${esc(t('direction'))}: ${esc(side(mode()))}</summary>${directions()}</details>`}
      ${s.error ? `<p class="vz-note" role="alert">${esc(s.error)}</p>${keys().length ? '' : `<div class="vz-acts"><button type="button" class="vz-btn" data-a="keys">${esc(U.t('c.keys'))}</button></div>`}` : ''}
      ${s.note ? `<p class="vz-muted">${esc(s.note)}</p>` : ''}
      <div class="vz-chat ip-list" id="chat"></div><p class="ip-live" id="live"></p>
      ${over ? `${s.turns.length ? `<p class="vz-muted">${esc(t(s.unsaved ? 'save_failed' : s.saving ? 'saved' : 'not_saved'))}</p>` : ''}
        <div class="vz-acts">${again ? `<button type="button" class="vz-btn pri" data-a="redial">${esc(t('redial', { left: s.call.minutes ? Calls.format(s.call.left()) : '' }))}</button>` : `<button type="button" class="vz-btn pri" data-a="start">${esc(t('again'))}</button>`}<button type="button" class="vz-btn" data-a="home">${esc(t('back'))}</button></div>`
        : `<div class="vz-ctl"><button type="button" class="vz-btn" data-a="mic" id="mic"></button><button type="button" class="vz-btn" data-a="skip" id="skip">${esc(t('skip'))}</button><button type="button" class="vz-btn end" data-a="end">${esc(t('end'))}</button></div>`}`);
    status(); chat();
  }
  function status() {
    const el = document.getElementById('status'); if (!el) return;
    const map = { live: 'listening', standby: 'listening', paused: 'mic_is_off', reconnecting: 'reconnecting', ended: s.turns.length ? 'ended' : 'nothing', failed: s.turns.length ? 'dropped' : 'nothing', stopping: 'ending' };
    el.textContent = t(map[s.state] || 'connecting');
    const mic = document.getElementById('mic'), skip = document.getElementById('skip');
    if (mic) { const off = s.state === 'paused'; mic.disabled = !['live', 'standby', 'paused'].includes(s.state); mic.textContent = t(off ? 'mic_on' : 'mic_off'); mic.setAttribute('aria-pressed', String(off)); }
    if (skip) skip.disabled = !['live', 'paused', 'standby'].includes(s.state);
  }
  const turnHtml = (x) => `<div class="ip-turn${x.from === 'es' ? '' : ' r'}" data-from="${esc(x.sourceLanguage)}" data-to="${esc(x.voice)}"><small>${esc(name(x.sourceLanguage))} → ${esc(name(x.targetLanguage))}</small>
    <p class="src" lang="${esc(x.sourceLanguage)}" dir="auto">${esc(x.source || '…')}</p>
    <div class="vz-line"><p class="dst" lang="${esc(x.voice)}" dir="auto">${esc(x.translation || '…')}</p>${x.final ? `<button type="button" class="vz-say" data-replay="${esc(x.key)}" aria-label="${esc(t('replay'))}"><span aria-hidden="true">🔊</span></button>` : ''}</div>
    ${x.check ? `<p class="chk">${esc(t(x.check === 'time' ? 'check_time' : 'check_number'))}</p>` : ''}</div>`;
  function chat() {
    const box = document.getElementById('chat'); if (!box) return;
    const low = box.scrollHeight - box.scrollTop - box.clientHeight < 80;
    box.innerHTML = s.turns.slice(-80).map(turnHtml).join('');
    if (active() && low) box.scrollTop = box.scrollHeight;
    const live = document.getElementById('live'); if (live) live.textContent = active() ? s.live : '';
  }

  function segment(it, x) {
    const key = it.sessionId + ':' + x.seq, i = s.turns.findIndex((y) => y.key === key);
    if (x.state === 'removed') { if (i >= 0) { s.turns.splice(i, 1); chat(); } return; }
    if (!x.translation) return;
    const final = x.state === 'final', turn = { key, it, id: x.id, final, from: x.sourceLanguage.split('-')[0], source: x.source, translation: x.translation, sourceLanguage: x.sourceLanguage, targetLanguage: x.targetLanguage, voice: x.voice,
      check: final && x.source ? Facts.compare(x.source, x.sourceLanguage, x.translation, x.targetLanguage) : '' };
    if (i < 0) s.turns.push(turn); else s.turns[i] = turn;
    s.seq = Math.max(s.seq, x.seq + 1);
    chat();
    if (final && it.saveHistory) save(it);
  }
  const save = (it) => it.save(app.initData || 'app-local').then(() => { s.unsaved = false; }, () => { s.unsaved = true; });

  let lock = null;
  async function awake(on) {
    try {
      if (on && !lock && navigator.wakeLock) { lock = await navigator.wakeLock.request('screen'); if (!active()) awake(false); }
      else if (!on && lock) { const old = lock; lock = null; await old.release(); }
    } catch (_) { lock = null; }
  }

  function events(it) {
    const mine = (fn) => (...a) => { if (s.it === it()) fn(...a); };
    return {
      status: mine((state) => {
        if (state === 'idle') return;
        const was = s.state; s.state = state; s.call.run(state === 'live'); awake(active());
        if (['ended', 'failed'].includes(state) || was === 'failed') { if (s.at === 'call') call(); } else status();
      }),
      segment: (x) => segment(it(), x),
      interim: mine((x) => { s.live = x.text; const el = document.getElementById('live'); if (el) el.textContent = x.text; }),
      level: mine((v) => { const el = document.getElementById('level'); if (el) el.style.transform = `scaleX(${v.toFixed(2)})`; }),
      error: mine((e) => { s.error = e.message; if (s.at === 'call') call(); }),
      fatal: mine(() => { const x = it(); s.call.run(false); x.stop().then(() => { if (s.it === x) { s.state = 'failed'; if (s.at === 'call') call(); } }); }),
    };
  }

  async function start(redial) {
    const a = partner();
    if (s.busy || active() || !a) return;
    s.busy = true; s.error = ''; s.note = '';
    try {
      if (!keys().length) { Object.assign(s, { it: null, turns: [], state: 'ended', error: t('no_key') }); call(); return; }
      if (!redial && s.call) s.call.close();
      const pass = Calls.begin('interp');
      if (!(await pass.admit())) { home(); return; }
      if (!pass.setup) {
        const r = await fetch(API + 'start', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': app.initData || 'app-local' }, body: '{}' }), j = await r.json();
        if (!r.ok || !j.ok) throw new Error(j.message || t('failed'));
        pass.setup = j;
      }
      if (s.it) s.it.silence();
      if (!redial) Object.assign(s, { turns: [], seq: 0, unsaved: false, saving: store.get(SAVE, false) === true });
      Object.assign(s, { call: pass, live: '', state: 'connecting' });
      const it = new Engine({ config: { model: pass.setup.model, tuning: pass.setup.tuning }, getKeys: keys, langA: a, langB: 'es', mode: mode(), voices: { es: U.locale() }, saveHistory: s.saving,
        sessionId: pass.setup.session_id, firstSeq: s.seq, on: events(() => it) });
      s.it = it;
      let warned = false;
      pass.onTick = (used, left) => { const el = document.getElementById('clock'); if (el) el.textContent = Calls.format(left === Infinity ? used : left); };
      pass.onUp = (left) => {
        if (left <= 0) { s.note = t('time_up'); hangup(); } else if (left <= LAST_MS && !warned) { warned = true; U.toast(t('last_seconds')); }
      };
      U.voice.stop(); call();
      await it.start();
    } catch (e) { s.error = navigator.onLine === false && !(s.call && s.call.setup) ? I.t('rw.offline') : e.message; s.state = s.call && s.call.canResume() && s.turns.length ? 'failed' : 'ended'; awake(false); if (s.call) s.call.run(false); call(); } finally { s.busy = false; }
  }
  async function hangup() {
    const it = s.it, pass = s.call; if (!it) return;
    pass.close(); awake(false);
    await it.stop();
    if (it.saveHistory) await save(it);
    fetch(API + 'end', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': app.initData || 'app-local' }, body: JSON.stringify({ session_id: pass.setup.session_id, learner_turns: s.turns.length, duration_sec: Math.round(pass.used() / 1000) }) }).catch(() => {});
    if (s.it === it && s.at === 'call') call();
  }

  const recite = (text, lang) => {
    U.voice.stop();
    if (!window.speechSynthesis || !window.SpeechSynthesisUtterance) { U.toast(t('no_voice')); return; }
    const u = new window.SpeechSynthesisUtterance(text); u.lang = lang; u.rate = 0.95; u.onerror = (e) => { if (!/cancel|interrupt/.test(e.error || '')) U.toast(t('no_voice')); };
    window.speechSynthesis.speak(u);
  };
  function replay(key) { const x = s.turns.find((y) => y.key === key); if (!x) return; if (!x.it.replay(x.id)) { if (active()) U.toast(t('no_sound')); else recite(x.translation, x.voice); } }

  async function api(body) {
    const r = await fetch(API + 'history', body ? { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': app.initData || 'app-local' }, body: JSON.stringify(body) } : { headers: { 'X-App-Session': app.initData || 'app-local' } }), j = await r.json();
    if (!r.ok || !j.ok) throw new Error(j.message || t('failed'));
    return j;
  }
  async function history() {
    let list;
    try { list = (await api()).sessions; } catch (e) { U.toast(e.message); return; }
    const when = (x) => new Date(x * 1000).toLocaleString(I.ui(), { dateStyle: 'medium', timeStyle: 'short' });
    paint('history', `${h1(t('history'))}<p class="vz-muted">${esc(t('history_sub'))}</p>${list.length ? list.map((x) => `<details class="vz-card ip-old"><summary><b>${esc(when(x.started_at))}</b><br><small class="vz-muted">${esc((x.segments[0] || {}).source_text || '')}</small></summary>
      ${x.segments.map((g) => `<div class="vz-line"><p><small class="vz-muted" lang="${esc(g.source_language)}" dir="auto">${esc(g.source_text)}</small><br><b lang="${esc(g.target_language)}" dir="auto">${esc(g.translated_text)}</b></p><button type="button" class="vz-say" data-read="${esc(g.translated_text)}" data-lang="${esc(g.target_language)}" aria-label="${esc(t('replay'))}"><span aria-hidden="true">🔊</span></button></div>`).join('')}
      <div class="vz-acts"><button type="button" class="vz-btn" data-del="${esc(x.id)}">${esc(t('delete'))}</button></div></details>`).join('') + `<div class="vz-acts"><button type="button" class="vz-btn" data-del="">${esc(t('delete_all'))}</button></div>` : `<p>${esc(t('history_empty'))}</p>`}
      <div class="vz-acts"><button type="button" class="vz-btn pri" data-a="home">${esc(t('back'))}</button></div>`);
  }
  function remove(id) {
    app.showConfirm(t(id ? 'delete_ask' : 'delete_all_ask'), async (ok) => {
      if (!ok) return;
      try { await api(id ? { delete: true, session_id: id } : { delete: true, all: true }); } catch (e) { U.toast(e.message); return; }
      history();
    });
  }

  const act = {
    home: () => { if (s.it) s.it.silence(); home(); }, history, start: () => start(false), redial: () => start(true), end: hangup, save: (b) => store.set(SAVE, b.checked), keys: () => app.openKeys(t('title')),
    mic: () => { s.error = ''; if (s.state === 'paused') s.it.resume(); else s.it.pause(); }, skip: () => s.it.skipPlayback(),
  };
  view.addEventListener('click', (e) => {
    const b = e.target.closest('button,input'); if (!b || b.disabled) return;
    const d = b.dataset;
    if (d.a) act[d.a](b);
    else if (d.mode) {
      store.set(MODE, d.mode);
      view.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-checked', String(x === b)));
      const now = document.getElementById('dir'); if (now) now.textContent = t('direction') + ': ' + side(d.mode);
      if (active()) s.it.setMode(d.mode);
    } else if (d.replay) replay(d.replay);
    else if ('read' in d) recite(d.read, d.lang);
    else if ('del' in d) remove(d.del);
  });
  view.addEventListener('change', (e) => { if (e.target.id === 'lang') { store.set(LANG, e.target.value); home(); } });

  U.back(() => {
    if (active()) { app.showConfirm(t('leave_ask'), (ok) => { if (ok) { hangup(); home(); } }); return true; }
    if (s.at === 'home') { U.voice.stop(); return false; }
    U.voice.stop(); act.home(); return true;
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') { if (active()) s.it.pause(); U.voice.stop(); } else if (active()) awake(true);
  });
  window.addEventListener('pagehide', () => { if (s.it) { s.call.close(); s.it.stop(); s.it.silence(); } awake(false); });
  window.addEventListener('app-lang', () => { if (s.at === 'home') home(); });
  home();
})();
