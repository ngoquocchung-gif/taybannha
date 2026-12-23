'use strict';
(function () {
  const INSTALL_KEY = 'vz_cl_install_v1';
  const SHARE_KEY = 'vz_cl_share';
  const CFG = { url: '', syncMs: 10 * 60000, firstSyncMs: 25000 };
  const subs = new Set();
  let syncing = false;
  let timer = 0;

  const ready = (typeof fetch === 'function' ? fetch('app.config.json?v=__BUILD__').then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null))
    .then((c) => { const u = c && c.community && c.community.url; if (/^https:\/\/[^\s/]*vozneli[^\s/]*/i.test(String(u || ''))) CFG.url = String(u).replace(/\/+$/, ''); })
    .catch(() => {});

  const ls = {
    get(k) { try { return localStorage.getItem(k); } catch (_) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (_) {} },
  };
  function hex(bytes) { return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join(''); }
  function randomHex(n) { const a = new Uint8Array(n); crypto.getRandomValues(a); return hex(a); }
  function installId() {
    let v = ls.get(INSTALL_KEY);
    if (!/^[A-Za-z0-9_-]{16,128}$/.test(v || '')) { v = 'i' + randomHex(20); ls.set(INSTALL_KEY, v); }
    return v;
  }
  const consent = () => ls.get(SHARE_KEY) === '1';
  function setConsent(on) { ls.set(SHARE_KEY, on ? '1' : '0'); emit(); if (on) schedule(1000); }
  const enabled = () => !!CFG.url;
  function emit() { const s = state(); subs.forEach((f) => { try { f(s); } catch (_) {} }); }
  function state() { return { enabled: enabled(), consent: consent() }; }

  async function sha256(bytes) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))); }

  async function request(method, path, o = {}) {
    await ready;
    if (!enabled()) return { ok: false, error: 'disabled' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, error: 'network_error' };
    const headers = method === 'GET' ? {} : { 'x-install-id': installId() };
    let body;
    if (o.bytes) { body = o.bytes; headers['content-type'] = o.mime || 'application/octet-stream'; }
    else if (o.body !== undefined) { body = JSON.stringify(o.body); headers['content-type'] = 'application/json'; }
    if (o.idem) headers['idempotency-key'] = o.idem;
    if (o.etag) headers['if-none-match'] = o.etag;
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const t = ctl ? setTimeout(() => ctl.abort(), o.timeoutMs || 30000) : 0;
    try {
      const r = await fetch(/^https?:/.test(path) ? path : CFG.url + path, { method, headers, body, signal: ctl ? ctl.signal : undefined, cache: 'no-store' });
      if (o.raw) return r;
      if (r.status === 304) return { ok: true, http: 304, notModified: true };
      let j = {};
      try { j = await r.json(); } catch (_) { j = { ok: false, error: r.status >= 500 ? 'server_error' : 'invalid_response' }; }
      return Object.assign({ http: r.status, etag: r.headers.get('etag') || '' }, j);
    } catch (e) {
      return { ok: false, error: 'network_error' };
    } finally { if (t) clearTimeout(t); }
  }

  async function blob(url) {
    const r = await request('GET', url, { raw: true, timeoutMs: 120000 });
    if (!r || typeof r.blob !== 'function' || !r.ok) throw new Error((r && r.error) || 'download_failed');
    return r.blob();
  }

  function idem(prefix) { return prefix + '-' + randomHex(12); }

  async function sanitizeImage(input, maxSide = 1280) {
    const src = input instanceof Blob ? input : new Blob([input]);
    const bmp = await createImageBitmap(src);
    const scale = Math.min(1, maxSide / Math.max(bmp.width, bmp.height));
    const w = Math.max(1, Math.round(bmp.width * scale)), h = Math.max(1, Math.round(bmp.height * scale));
    let canvas;
    if (typeof OffscreenCanvas !== 'undefined') canvas = new OffscreenCanvas(w, h);
    else { canvas = document.createElement('canvas'); canvas.width = w; canvas.height = h; }
    canvas.getContext('2d').drawImage(bmp, 0, 0, w, h);
    if (bmp.close) bmp.close();
    const encode = (type, q) => (canvas.convertToBlob ? canvas.convertToBlob({ type, quality: q }) : new Promise((res) => canvas.toBlob(res, type, q)));
    let out = await encode('image/webp', 0.82);
    if (!out || out.type !== 'image/webp') out = await encode('image/jpeg', 0.84);
    return out;
  }

  async function uploadReserved(res, bytes, mime) {
    if (!res.ok) return res;
    const up = await request('PUT', res.upload_url, { bytes, mime, timeoutMs: 180000 });
    if (!up.ok && up.error !== 'network_error') await request('POST', '/v1/library/upload/' + encodeURIComponent(res.reservation_id) + '/cancel');
    return up;
  }

  const lessonPath = (id, rest = '') => '/v1/library/lessons/' + encodeURIComponent(id) + rest;

  async function contributeImage(id, version, input) {
    const img = await sanitizeImage(input), bytes = new Uint8Array(await img.arrayBuffer());
    const res = await request('POST', lessonPath(id, '/assets/reserve'), { body: { asset_slot: 'cover_image', asset_manifest_version: version, mime_type: img.type, size_bytes: bytes.length, sha256: await sha256(bytes) }, idem: idem('ar') });
    const up = await uploadReserved(res, bytes, img.type);
    return up.ok ? request('POST', lessonPath(id, '/assets/contribute'), { body: { reservation_id: res.reservation_id }, idem: idem('ac') }) : up;
  }

  async function publishAudio(id, support, o) {
    let bytes = new Uint8Array(await o.blob.arrayBuffer()), mime = String(o.blob.type || 'audio/wav').split(';')[0];
    if (/^audio\/(x-)?wave?$/.test(mime)) { mime = 'audio/wav'; bytes = window.AppWav.compactWav(bytes).bytes; }
    const path = lessonPath(id, '/audio/' + encodeURIComponent(support));
    const res = await request('POST', path + '/reserve', {
      body: { target_locale: o.locale, text_hash: o.timeline.hash, voice_profile: o.voices, voice_version: o.model || 'unknown', mime_type: mime, size_bytes: bytes.length, sha256: await sha256(bytes), duration_ms: o.durationMs, timeline_bytes: new TextEncoder().encode(JSON.stringify(o.timeline)).length },
      idem: idem('au'),
    });
    const up = await uploadReserved(res, bytes, mime);
    return up.ok ? request('POST', path + '/publish', { body: { reservation_id: res.reservation_id, timeline: o.timeline }, idem: idem('ap') }) : up;
  }

  async function shareWordAudio(rec, source) {
    if (!enabled() || !consent() || rec.origin !== 'created') return { ok: false, error: 'private' };
    const path = '/v1/library/wordaudio/' + encodeURIComponent(rec.key), bytes = new Uint8Array(await rec.blob.arrayBuffer()), mime = rec.blob.type.split(';')[0];
    const res = await request('POST', path + '/reserve', { body: { word_ids: rec.ids, segs: rec.segs, duration_ms: rec.duration_ms, source, mime_type: mime, size_bytes: bytes.length, sha256: await sha256(bytes) }, idem: idem('wr') });
    const up = await uploadReserved(res, bytes, mime);
    return up.ok ? request('POST', path + '/publish', { body: { reservation_id: res.reservation_id }, idem: idem('wp') }) : up;
  }

  async function pullWordAudio(key) {
    const meta = await request('GET', '/v1/library/wordaudio/' + encodeURIComponent(key), { timeoutMs: 20000 });
    if (!meta.ok) return meta;
    try {
      const bytes = new Uint8Array(await (await blob(meta.audio.url)).arrayBuffer());
      if ((await sha256(bytes)) !== meta.audio.content_hash) return { ok: false, error: 'bad_hash' };
      return { ok: true, audio: meta.audio, bytes };
    } catch (_) { return { ok: false, error: 'download_failed' }; }
  }

  const query = (o) => { const q = new URLSearchParams(); Object.entries(o).forEach(([k, v]) => { if (v) q.set(k, v === true ? '1' : String(v)); }); return '?' + q; };
  const api = {
    search: (o) => request('GET', '/v1/library/lessons' + query(o)),
    lesson: (id, support) => request('GET', lessonPath(id, query({ support })), { timeoutMs: 60000 }),
    manifest: (id, support) => request('GET', lessonPath(id, query({ support, content: '0' }))),
    publish: (payload) => request('POST', '/v1/library/lessons', { body: payload, idem: idem('mp'), timeoutMs: 60000 }),
    texts: (id, body) => request('POST', lessonPath(id, '/texts'), { body, idem: idem('tx') }),
    withdraw: (id) => request('POST', lessonPath(id, '/withdraw')),
    report: (target) => request('POST', '/v1/library/report', { body: target }),
    contributeImage, publishAudio, pullWordAudio, blob,
  };

  async function sync() {
    await ready;
    if (syncing || !enabled() || !consent() || !window.AppWordAudio) return;
    syncing = true;
    try { await window.AppWordAudio.upload(); } catch (e) { console.warn('[community] sync', e && e.message); } finally { syncing = false; }
  }
  function schedule(ms) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => { timer = 0; await sync(); schedule(CFG.syncMs); }, ms);
  }
  function attach() {
    schedule(CFG.firstSyncMs);
    window.addEventListener('online', () => schedule(3000));
  }

  window.AppCommunity = {
    ready, state, enabled, consent, setConsent, attach, sync, api, shareWordAudio,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
})();
