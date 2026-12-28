(function () {
  'use strict';
  const U = window.EsUI, I = window.AppI18n, app = window.AppWebView, Files = window.LessonFiles, V = window.LessonVoice, SENT = 'vz_cl_sent', WAIT = 'vz_cl_wait';
  const T = (k, v) => I.t('cl.' + k, v);
  const state = () => (app.community ? app.community.state() : { enabled: false, consent: false });
  const call = (name, ...args) => app.community.call(name, ...args).catch(() => ({ ok: false, error: 'network_error' }));
  const FULL = /quota_full$/, LATER = ['network_error', 'rate_limited', 'daily_limit', 'paused', 'slot_busy', 'server_error', 'upload_failed'];
  const running = new Map(), RETRY_MS = 90000, SLOW_MS = 30 * 60000;
  let timer = 0;

  async function py(path, body) {
    const r = await fetch('/api/community/' + path, { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-App-Session': app.initData || 'app-local' }, body: JSON.stringify(body) });
    return r.json().catch(() => ({ ok: false, error: 'invalid_content' }));
  }
  const strip = (lesson) => { const out = Object.assign({}, lesson); ['imageBlob', 'jobId', 'createdAt'].forEach((k) => delete out[k]); return out; };
  const sentOf = (id) => U.store.get(SENT, {})[id] || null, isShared = (id) => { const r = sentOf(id); return !!(r && !r.off && !r.from); };
  function mark(id, change) { const all = U.store.get(SENT, {}); all[id] = Object.assign({ texts: [], audio: [] }, all[id], change); U.store.set(SENT, all); return all[id]; }
  function forget(id) { const all = U.store.get(SENT, {}); delete all[id]; U.store.set(SENT, all); }

  function message(r) {
    const e = String((r && r.error) || '');
    if (r && r.waiting) return T('later');
    return T(FULL.test(e) ? 'full' : e === 'network_error' ? 'offline' : /^private_/.test((r && r.reason) || '') ? 'has_private' : e === 'invalid_content' ? 'not_ok' : 'failed');
  }

  async function send(lessonId, chosen) {
    if (!state().enabled || !(state().consent || chosen || sentOf(lessonId))) return { ok: false, error: 'private' };
    const lesson = await Files.get(lessonId);
    if (!Files.valid(lesson) || lesson.origin !== 'ai') return { ok: false, error: 'invalid_content' };
    const old = sentOf(lessonId);
    if (old && old.off && !chosen) return { ok: false, error: 'private' };
    let rec = (old && !old.off && old) || (lesson.community ? mark(lessonId, { id: lesson.community.id, version: lesson.community.version, texts: lesson.supports.slice(0, 1), from: true }) : null);
    for (const support of lesson.supports) {
      if (rec && rec.texts.includes(support)) continue;
      const p = await py('pack', { lesson: strip(lesson), support });
      if (!p.payload) return { ok: false, error: 'invalid_content', reason: p.reason };
      const r = rec ? await call('texts', rec.id, { support, texts: p.payload.texts, content_version: rec.version }) : await call('publish', p.payload);
      if (!r.ok && r.error !== 'duplicate') return r;
      if (r.semantic) return { ok: true, similar: true };
      rec = mark(lessonId, { off: false, id: r.id || rec.id, version: r.content_version || (rec && rec.version) || 1, texts: ((rec && rec.texts) || []).concat(support) });
    }
    if (lesson.imageBlob && !rec.image) {
      for (let n = 0; n < 2 && !rec.image; n++) {
        const m = await call('manifest', rec.id, lesson.supports[0]);
        if (!m.ok) return m;
        const r = m.assets.length ? { ok: true } : await call('contributeImage', rec.id, m.lesson.asset_manifest_version, lesson.imageBlob);
        if (r.ok || r.error === 'already_filled') rec = mark(lessonId, { image: true });
        else if (r.error !== 'version_conflict') { if (LATER.includes(r.error)) return r; rec = mark(lessonId, { image: true }); }
      }
    }
    for (const support of lesson.supports) {
      const script = await V.buildScript(lesson, support, lesson.targetLocale), at = support + ':' + script.hash;
      if (rec.audio.includes(at)) continue;
      const found = await V.find(lesson, script), kept = await V.store.get(V.recordId(lesson, script));
      if (found.state !== 'ready' || !found.timeline || kept.shared) continue;
      const r = await call('publishAudio', rec.id, support, { blob: found.blob, timeline: found.timeline, durationMs: Math.round(found.durationMs), locale: lesson.targetLocale, voices: kept.voices || {}, model: kept.model });
      if (!r.ok && r.error !== 'duplicate' && (LATER.includes(r.error) || FULL.test(r.error))) return r;
      rec = mark(lessonId, { audio: rec.audio.concat(at) });
    }
    return { ok: true, id: rec.id };
  }
  function share(lessonId, chosen) {
    if (!running.has(lessonId)) running.set(lessonId, send(lessonId, chosen || waiting()[lessonId] === true).then((r) => queue(lessonId, chosen, r)).finally(() => running.delete(lessonId)));
    return running.get(lessonId);
  }
  const waiting = () => U.store.get(WAIT, {});
  function unqueue(id) { const all = waiting(); if (!(id in all)) return false; delete all[id]; U.store.set(WAIT, all); return true; }
  function queue(id, chosen, r) {
    if (!r.ok && LATER.includes(r.error)) {
      const all = waiting(); all[id] = all[id] === true || !!chosen; U.store.set(WAIT, all);
      plan(['network_error', 'slot_busy', 'upload_failed', 'server_error'].includes(r.error) ? RETRY_MS : SLOW_MS);
      return Object.assign({}, r, { waiting: true });
    }
    if (unqueue(id) && r.ok) window.dispatchEvent(new CustomEvent('cl-sent', { detail: id }));
    return r;
  }
  function plan(ms) { clearTimeout(timer); timer = setTimeout(resume, ms); }
  async function resume() {
    for (const [id, chosen] of Object.entries(waiting())) {
      if (!(await Files.get(id))) { unqueue(id); continue; }
      const r = await share(id, chosen).catch((e) => { console.warn('[community] resume', e); return { ok: false }; });
      if (r.waiting) return;
    }
  }
  async function shareAll() { for (const x of await Files.all()) { const r = await share(x.lessonId); if (!r.ok && LATER.includes(r.error)) return; } }

  function ask(lessonId, done) {
    const go = () => { done(T('sending')); share(lessonId, true).then((r) => done(r.ok ? T(r.similar ? 'similar' : 'sent') : message(r), r)).catch(() => done(T('failed'), { ok: false })); };
    app.showPopup({ title: T('ask_title'), message: T('ask_text'), buttons: [{ id: 'yes', type: 'ok', text: T('ask_yes') }, { id: 'cancel', type: 'cancel' }] }, (id) => { if (id === 'yes') go(); });
  }
  async function withdraw(lessonId) {
    unqueue(lessonId);
    const rec = sentOf(lessonId), r = await call('withdraw', rec.id);
    if (r.ok || r.error === 'not_found' || r.error === 'forbidden') { forget(lessonId); mark(lessonId, { off: true }); return { ok: true }; }
    return r;
  }

  async function assets(lesson, m, support) {
    if (m.assets[0] && !((await Files.get(lesson.lessonId)) || {}).imageBlob) { const img = await call('blob', m.assets[0].url); if (img && img.size > 500) await Files.saveImage(lesson.lessonId, img); }
    if (!lesson.supports.includes(support)) return;
    const script = await V.buildScript(lesson, support, lesson.targetLocale), a = m.audio.find((x) => x.text_hash === script.hash && x.target_locale === script.locale);
    if (!a || (await V.find(lesson, script)).state === 'ready') return;
    const file = await call('blob', a.url), tl = await call('blob', a.timeline_url);
    if (!file || !(file.size > 1000) || !tl || !tl.text) return;
    const timeline = JSON.parse(await tl.text());
    if (!V.validTimeline(timeline, script, a.duration_ms)) return;
    await V.store.patch(V.recordId(lesson, script), { audioBlob: file, durationMs: a.duration_ms, scriptHash: script.hash, script: script.segments, voices: a.voice_profile, timeline, model: a.voice_version, shared: true, sentAt: 0 });
  }
  async function download(id) {
    const want = U.support(), r = await call('lesson', id, want);
    if (!r.ok) return r;
    const made = await py('unpack', { id, content: r.content, texts: r.texts, support: r.support, version: r.manifest.lesson.content_version });
    if (!made.ok || !Files.valid(made.lesson)) return { ok: false, error: 'invalid_content' };
    if (!(await Files.get(made.lesson.lessonId))) await Files.save(made.lesson);
    await assets(made.lesson, r.manifest, r.support).catch((e) => console.warn('[community] assets', e));
    return { ok: true, lessonId: made.lesson.lessonId };
  }
  async function refresh(lesson) {
    if (!lesson.community || !state().enabled) return false;
    const support = lesson.supports.includes(U.support()) ? U.support() : lesson.supports[0], had = !!((await Files.get(lesson.lessonId)) || {}).imageBlob, m = await call('manifest', lesson.community.id, support);
    if (!m.ok) return false;
    await assets(lesson, m, support);
    return !had && !!((await Files.get(lesson.lessonId)) || {}).imageBlob;
  }

  window.addEventListener('online', () => plan(2000));
  if (Object.keys(waiting()).length) plan(3000);

  window.CommunityLib = { state, call, share, shareAll, ask, withdraw, download, refresh, isShared, message };
})();
