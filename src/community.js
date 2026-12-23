'use strict';
(function () {
  const INSTALL_KEY = 'vz_cl_install_v1';
  const DOWNLOADED_KEY = 'vz_cl_counted_v1';
  const CFG = { url: '', syncMs: 10 * 60000, firstSyncMs: 25000 };
  const subs = new Set();
  let host = null;
  let syncing = false;
  let timer = 0;
  let lastSync = 0;

  const ready = (typeof fetch === 'function' ? fetch('app.config.json?v=__BUILD__').then((r) => (r.ok ? r.json() : null)) : Promise.resolve(null))
    .then((c) => { const u = c && c.community && c.community.url; if (u && /^https:\/\/[^\s/]+/.test(String(u))) CFG.url = String(u).replace(/\/+$/, ''); })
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
  const consent = () => 'granted';
  const enabled = () => !!CFG.url;
  function emit() { const s = state(); subs.forEach((f) => { try { f(s); } catch (_) {} }); }
  function state() { return { enabled: enabled(), consent: consent(), url: CFG.url ? new URL(CFG.url).host : '', lastSync }; }

  async function sha256(bytes) { return hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes))); }

  async function request(method, path, o = {}) {
    await ready;
    if (!enabled()) return { ok: false, error: 'disabled' };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ok: false, error: 'network_error' };
    const headers = { 'x-install-id': installId() };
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
  function fromB64(b64) { const bin = atob(String(b64 || '')); const out = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i); return out; }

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

  function readWav(bytes) {
    const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const tag = (o) => String.fromCharCode(bytes[o], bytes[o + 1], bytes[o + 2], bytes[o + 3]);
    if (bytes.length < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') return null;
    let off = 12, fmt = null, data = null;
    while (off + 8 <= bytes.length) {
      const id = tag(off), size = dv.getUint32(off + 4, true);
      if (id === 'fmt ') fmt = { format: dv.getUint16(off + 8, true), channels: dv.getUint16(off + 10, true), rate: dv.getUint32(off + 12, true), bits: dv.getUint16(off + 22, true) };
      if (id === 'data') { data = { off: off + 8, size: Math.min(size, bytes.length - off - 8) }; break; }
      off += 8 + size + (size & 1);
    }
    if (!fmt || !data || fmt.format !== 1 || fmt.bits !== 16) return null;
    return { fmt, pcm: new Int16Array(bytes.buffer.slice(bytes.byteOffset + data.off, bytes.byteOffset + data.off + data.size - (data.size % 2))) };
  }

  function writeWav(pcm, rate) {
    const out = new Uint8Array(44 + pcm.length * 2);
    const dv = new DataView(out.buffer);
    const put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
    put(0, 'RIFF'); dv.setUint32(4, 36 + pcm.length * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
    dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, 1, true); dv.setUint32(24, rate, true);
    dv.setUint32(28, rate * 2, true); dv.setUint16(32, 2, true); dv.setUint16(34, 16, true); put(36, 'data'); dv.setUint32(40, pcm.length * 2, true);
    new Int16Array(out.buffer, 44, pcm.length).set(pcm);
    return out;
  }

  function compactWav(bytes, target = 16000) {
    const w = readWav(bytes);
    if (!w || (w.fmt.rate <= target && w.fmt.channels === 1)) return { bytes, rate: w ? w.fmt.rate : 0, changed: false };
    const ch = w.fmt.channels, frames = Math.floor(w.pcm.length / ch);
    const mono = new Float32Array(frames);
    for (let i = 0; i < frames; i++) { let s = 0; for (let c = 0; c < ch; c++) s += w.pcm[i * ch + c]; mono[i] = s / ch; }
    const ratio = w.fmt.rate / target;
    const n = w.fmt.rate > target ? Math.floor(frames / ratio) : frames;
    const out = new Int16Array(n);
    for (let i = 0; i < n; i++) {
      const a = Math.floor(i * ratio), b = Math.min(frames, Math.max(a + 1, Math.floor((i + 1) * ratio)));
      let s = 0; for (let j = a; j < b; j++) s += mono[j];
      out[i] = Math.max(-32768, Math.min(32767, Math.round(s / (b - a))));
    }
    return { bytes: writeWav(out, w.fmt.rate > target ? target : w.fmt.rate), rate: target, changed: true };
  }

  async function uploadReserved(res, bytes, mime) {
    if (!res || !res.ok) return res;
    const up = await request('PUT', res.upload_url, { bytes, mime, timeoutMs: 180000 });
    if (!up.ok && up.error !== 'network_error') await request('POST', '/v1/library/upload/' + encodeURIComponent(res.reservation_id) + '/cancel');
    return up;
  }

  async function contributeImage(masterId, slot, input) {
    const img = await sanitizeImage(input);
    const bytes = new Uint8Array(await img.arrayBuffer());
    const res = await request('POST', `/v1/library/master/${encodeURIComponent(masterId)}/assets/reserve`, { body: { asset_slot: slot, mime_type: img.type, size_bytes: bytes.length, sha256: await sha256(bytes) }, idem: idem('ar') });
    if (!res.ok) return res;
    const up = await uploadReserved(res, bytes, img.type);
    if (!up.ok) return up;
    return request('POST', `/v1/library/master/${encodeURIComponent(masterId)}/assets/contribute`, { body: { reservation_id: res.reservation_id }, idem: idem('ac') });
  }

  async function publishAudio(locale, masterId, o) {
    let bytes = o.bytes instanceof Uint8Array ? o.bytes : new Uint8Array(await o.blob.arrayBuffer());
    let mime = String(o.mime || (o.blob && o.blob.type) || 'audio/wav').split(';')[0];
    if (mime === 'audio/wav' || mime === 'audio/x-wav' || mime === 'audio/wave') { mime = 'audio/wav'; bytes = compactWav(bytes).bytes; }
    const timeline = o.timeline && typeof o.timeline === 'object' ? o.timeline : null;
    const tlBytes = timeline ? new TextEncoder().encode(JSON.stringify(timeline)).length : 0;
    const scriptHash = /^[a-f0-9]{64}$/.test(String(o.script_hash || '')) ? o.script_hash : await sha256(new TextEncoder().encode(JSON.stringify(o.script || '')));
    const res = await request('POST', `/v1/library/${encodeURIComponent(locale)}/lessons/${encodeURIComponent(masterId)}/audio/reserve`, {
      body: { audio_script_hash: scriptHash, voice_profile: o.voice_profile || {}, tts_model_version: o.tts_model || 'unknown',
        mime_type: mime, size_bytes: bytes.length, sha256: await sha256(bytes), duration_ms: o.duration_ms || 0, timeline_bytes: tlBytes, learning_lang: 'es' },
      idem: idem('au'),
    });
    if (!res.ok) return res;
    const up = await uploadReserved(res, bytes, mime);
    if (!up.ok) return up;
    return request('POST', `/v1/library/${encodeURIComponent(locale)}/lessons/${encodeURIComponent(masterId)}/audio/publish`, { body: { reservation_id: res.reservation_id, timeline }, idem: idem('ap') });
  }

  async function publishWordAudio(it) {
    const key = encodeURIComponent(it.key);
    const res = await request('POST', `/v1/library/wordaudio/${key}/reserve`, {
      body: { word_ids: it.word_ids, segs: it.segs, duration_ms: it.duration_ms || 0, mime_type: it.mime, size_bytes: it.bytes.length, sha256: await sha256(it.bytes), voice: it.voice || '', tts_model: 'gemini-tts' },
      idem: idem('wr'),
    });
    if (!res.ok) return res;
    const up = await uploadReserved(res, it.bytes, it.mime);
    if (!up.ok) return up;
    return request('POST', `/v1/library/wordaudio/${key}/publish`, { body: { reservation_id: res.reservation_id }, idem: idem('wp') });
  }

  async function pullWordAudio(key) {
    const meta = await request('GET', `/v1/library/wordaudio/${encodeURIComponent(key)}`, { timeoutMs: 20000 });
    if (!meta.ok) return meta;
    try {
      const bytes = new Uint8Array(await (await blob(meta.audio.url)).arrayBuffer());
      if ((await sha256(bytes)) !== meta.audio.content_hash) return { ok: false, error: 'bad_hash' };
      return { ok: true, audio: meta.audio, bytes };
    } catch (_) { return { ok: false, error: 'download_failed' }; }
  }

  function counted() { try { return new Set(JSON.parse(ls.get(DOWNLOADED_KEY) || '[]')); } catch (_) { return new Set(); } }
  async function countDownload(masterId) {
    const seen = counted();
    if (seen.has(masterId)) return { ok: true, counted: false };
    const r = await request('POST', `/v1/library/master/${encodeURIComponent(masterId)}/download`);
    if (r.ok) { seen.add(masterId); ls.set(DOWNLOADED_KEY, JSON.stringify([...seen].slice(-2000))); }
    return r;
  }

  const api = {
    search(params) {
      const q = new URLSearchParams();
      Object.entries(params || {}).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== '') q.set(k, String(v)); });
      return request('GET', '/v1/library/master/search?' + q.toString());
    },
    lesson(locale, id, withContent = true) { return request('GET', `/v1/library/${encodeURIComponent(locale)}/lessons/${encodeURIComponent(id)}${withContent ? '' : '?content=0'}`, { timeoutMs: 60000 }); },
    manifest(id, locale, etag) { return request('GET', `/v1/library/master/${encodeURIComponent(id)}/manifest?locale=${encodeURIComponent(locale || '')}`, { etag }); },
    master(id) { return request('GET', `/v1/library/master/${encodeURIComponent(id)}`, { timeoutMs: 60000 }); },
    publishMaster(payload, key) { return request('POST', '/v1/library/master/publish', { body: payload, idem: key || idem('mp'), timeoutMs: 60000 }); },
    random(locale, type, cefr, exclude) { return request('POST', `/v1/library/${encodeURIComponent(locale)}/random`, { body: { type, cefr, exclude: Array.isArray(exclude) ? exclude.slice(0, 5000) : [] }, timeoutMs: 20000 }); },
    vocabGet(locale, ids) { return request('GET', `/v1/library/${encodeURIComponent(locale)}/vocab?ids=${encodeURIComponent(ids.slice(0, 20).join(','))}`); },
    vocabPublish(locale, items) { return request('POST', `/v1/library/${encodeURIComponent(locale)}/vocab`, { body: { learning_lang: 'es', items: items.slice(0, 20) }, idem: idem('vo') }); },
    report(target) { return request('POST', '/v1/library/report', { body: target }); },
    quota(locale) { return request('GET', locale ? `/v1/library/${encodeURIComponent(locale)}/quota` : '/v1/library/quota'); },
    wordAudioIndex() { return request('GET', '/v1/library/wordaudio', { timeoutMs: 20000 }); },
    contributeImage, publishAudio, publishWordAudio, pullWordAudio, countDownload, blob,
  };

  async function pyHttp(method, url, body) {
    if (!host) throw new Error('not_ready');
    return host(method, url, body);
  }

  async function syncOnce() {
    await ready;
    if (syncing || !enabled() || !host) return { ran: false };
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return { ran: false };
    syncing = true;
    let done = 0;
    try {
      const out = await pyHttp('GET', '/api/community/outbox?limit=6');
      const items = (out && out.items) || [];
      const vocab = {};
      for (const it of items) {
        if (it.kind === 'vocab') { const l = it.payload.support_lang; (vocab[l] = vocab[l] || []).push(it); continue; }
        const r = await api.publishMaster(it.payload, 'ob-' + it.id);
        await pyHttp('POST', '/api/community/outbox/result', { id: it.id, result: r });
        done++;
        if (r.error === 'network_error' || r.error === 'daily_limit' || r.error === 'paused' || r.error === 'rate_limited') break;
      }
      for (const [locale, list] of Object.entries(vocab)) {
        const r = await api.vocabPublish(locale, list.map((x) => ({ word_id: x.payload.word_id, version: x.payload.version, content: x.payload.content })));
        const bad = new Map(((r && r.rejected) || []).map((x) => [x.word_id, x.reason]));
        for (const x of list) {
          const res = r.ok ? (bad.has(x.payload.word_id) ? { ok: false, error: 'invalid_content', reason: bad.get(x.payload.word_id) } : { ok: true }) : r;
          await pyHttp('POST', '/api/community/outbox/result', { id: x.id, result: res });
          done++;
        }
      }
      const au = await pyHttp('GET', '/api/community/audio_outbox?limit=2');
      for (const it of (au && au.items) || []) {
        const r = await publishAudio(it.locale, it.master_id, { bytes: fromB64(it.data), mime: it.mime, timeline: null, voice_profile: it.voice_profile || {}, tts_model: it.tts_model, script_hash: it.script_hash, duration_ms: it.duration_ms || 0 });
        await pyHttp('POST', '/api/community/audio_outbox/result', { id: it.id, result: r });
        done++;
        if (r.error === 'network_error' || r.error === 'daily_limit' || r.error === 'paused' || r.error === 'rate_limited') break;
      }
      if (window.AppWordAudio) done += await window.AppWordAudio.upload();
    } catch (e) {
      console.warn('[community] sync', e && e.message);
    } finally {
      syncing = false;
      lastSync = Date.now();
    }
    if (done) emit();
    return { ran: true, done };
  }

  function schedule(ms) {
    if (timer) clearTimeout(timer);
    timer = setTimeout(async () => { timer = 0; await syncOnce(); schedule(CFG.syncMs); }, ms);
  }

  function attach(httpJson) {
    host = httpJson;
    schedule(CFG.firstSyncMs);
    if (typeof window !== 'undefined' && window.addEventListener) window.addEventListener('online', () => schedule(3000));
  }

  window.AppCommunity = {
    ready, state, enabled, consent, installId, attach, syncOnce,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
    api,
    util: { compactWav, readWav, writeWav, sha256, sanitizeImage },
  };
})();
