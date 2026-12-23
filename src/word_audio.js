'use strict';
(function () {
  const DB_NAME = 'vozneli_word_audio';
  const KEY_RE = /^t(\d{2})(us|uk)([0-9a-f]{12})$/;
  const RATE = 24000;
  const OPUS_BITRATE = 32000;
  const MIN_PART = 12;
  const MAX_REQUESTS = 5;
  const INDEX_TTL_MS = 30000;
  const DECODED_MAX = 3;
  const CLIP_URL_MAX = 300;
  const PEAK = 0.85;
  const GAIN = [0.6, 2.5];
  const UPLOAD_BACKOFF = [60000, 600000, 3600000, 6 * 3600000, 86400000];
  const FINAL_ERRORS = ['invalid_content', 'too_large'];
  const TOPIC_WORDS = 200;
  const PAUSE_ERRORS = { daily_limit: 6 * 3600000, rate_limited: 3600000, paused: 6 * 3600000, network_error: 600000, disabled: 600000 };

  const files = new Map();
  const parts = new Map();
  const where = new Map();
  const subs = new Set();
  const decoded = new Map();
  const clipUrls = new Map();
  const jobs = [];
  let http = null, makePart = null, hasKey = () => true;
  let catalog = null, catalogJob = null, loadJob = null, openJob = null, indexAt = 0, remote = [], offline = false;
  let running = null, uploading = false, downloading = 0;

  const community = () => { const C = window.AppCommunity; return C && C.enabled() ? C.api : null; };
  const topicOf = (key) => 'T' + key.slice(1, 3);
  const accentOf = (key) => key.slice(3, 5);

  function idb(store, mode, run) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => { req.result.createObjectStore('files', { keyPath: 'key' }); req.result.createObjectStore('parts', { keyPath: 'id' }); };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result;
        const tx = db.transaction(store, mode);
        let out;
        tx.oncomplete = () => { db.close(); resolve(out && out.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        out = run(tx.objectStore(store));
      };
    });
  }

  function emit() { const s = state(); subs.forEach((f) => { try { f(s); } catch (_) {} }); }

  function indexRecord(rec, partId) {
    rec.ids.forEach((id, i) => {
      const at = id + '|' + accentOf(rec.key);
      const cur = where.get(at);
      if (!cur || cur.partId || !partId) where.set(at, { key: rec.key, partId: partId || '', i });
    });
  }
  function reindex() {
    where.clear();
    files.forEach((rec) => indexRecord(rec, ''));
    parts.forEach((rec) => indexRecord(rec, rec.id));
  }

  function load() {
    if (!loadJob) {
      loadJob = (async () => {
        try {
          (await idb('files', 'readonly', (s) => s.getAll()) || []).forEach((r) => files.set(r.key, r));
          (await idb('parts', 'readonly', (s) => s.getAll()) || []).forEach((r) => parts.set(r.id, r));
        } catch (e) { console.warn('[word-audio] idb', e && e.message); }
        reindex();
        emit();
      })();
    }
    return loadJob;
  }

  function topics() {
    if (catalog) return Promise.resolve(catalog);
    if (!http) return Promise.reject(new Error('not_ready'));
    if (!catalogJob) {
      catalogJob = http('GET', '/api/v6/topic_audio/catalog').then((r) => {
        catalog = { part: r.part, gap: r.gap_ms, lead: r.lead_ms, tail: r.tail_ms, topics: new Map(r.topics.map((t) => [t.topic, t])), accent: r.accent };
        return catalog;
      }).finally(() => { catalogJob = null; });
    }
    return catalogJob;
  }
  const keyOf = (topic, accent) => `t${String(topic.num).padStart(2, '0')}${accent}${topic.digest}`;

  function validSegs(segs, count, durationMs) {
    if (!Array.isArray(segs) || segs.length !== count) return false;
    let last = -1;
    return segs.every((s) => {
      if (!Array.isArray(s) || s.length !== 2 || !s.every(Number.isInteger) || s[0] < last || s[1] - s[0] < 60 || s[1] - s[0] > 4000 || s[1] > durationMs + 50) return false;
      last = s[1];
      return true;
    });
  }

  async function saveFile(rec) {
    await idb('files', 'readwrite', (s) => s.put(rec));
    files.set(rec.key, rec);
    const old = [...parts.values()].filter((p) => p.key === rec.key);
    if (old.length) {
      await idb('parts', 'readwrite', (s) => { old.forEach((p) => s.delete(p.id)); });
      old.forEach((p) => { parts.delete(p.id); decoded.delete(p.id); });
    }
    reindex();
    emit();
  }

  async function download(item) {
    const api = community();
    const m = KEY_RE.exec(item.key);
    const cat = await topics();
    const topic = m && cat.topics.get('T' + m[1]);
    if (!api || !topic || keyOf(topic, m[2]) !== item.key || files.has(item.key)) return false;
    const got = await api.pullWordAudio(item.key);
    if (!got || !got.ok) return false;
    const a = got.audio;
    if ((a.word_ids || []).join() !== topic.ids.join() || !validSegs(a.segs, topic.ids.length, a.duration_ms)) return false;
    await saveFile({ key: item.key, ids: topic.ids, segs: a.segs, blob: new Blob([got.bytes], { type: a.mime_type }), voice: a.voice || '', duration_ms: a.duration_ms, origin: 'downloaded', cloud: 'published', attempts: 0, next: 0, at: Date.now() });
    return true;
  }

  async function refreshIndex(force) {
    if (window.AppCommunity) await window.AppCommunity.ready;
    const api = community();
    offline = false;
    if (!api) { remote = []; return false; }
    if (!force && Date.now() - indexAt < INDEX_TTL_MS) return true;
    const r = await api.wordAudioIndex();
    offline = !!r && r.error === 'network_error';
    if (!r || !r.ok) return false;
    remote = (r.items || []).filter((x) => KEY_RE.test(String(x.key)));
    indexAt = Date.now();
    return true;
  }

  function open(accent) {
    if (openJob) return openJob;
    openJob = (async () => {
      await load();
      const cat = await topics();
      if (!(await refreshIndex(false))) return;
      const first = accent || cat.accent;
      const todo = remote.filter((x) => !files.has(x.key)).sort((a, b) => (accentOf(b.key) === first) - (accentOf(a.key) === first) || (a.key < b.key ? -1 : 1));
      downloading = todo.length;
      if (downloading) emit();
      const next = async () => {
        while (todo.length) {
          const item = todo.shift();
          try { await download(item); } catch (e) { console.warn('[word-audio] download', item.key, e && e.message); }
          downloading = Math.max(0, downloading - 1);
        }
      };
      await Promise.all([next(), next()]);
    })().catch((e) => console.warn('[word-audio] open', e && e.message)).finally(() => { openJob = null; downloading = 0; emit(); });
    return openJob;
  }

  const partsOf = (key) => [...parts.values()].filter((p) => p.key === key);
  function missing(topic, key) {
    const have = new Set(partsOf(key).flatMap((p) => p.ids));
    const out = [];
    topic.ids.forEach((id, i) => {
      if (have.has(id)) return;
      const cur = out[out.length - 1];
      if (cur && cur.start + cur.count === i && cur.count < catalog.part && Math.floor(cur.start / catalog.part) === Math.floor(i / catalog.part)) cur.count++;
      else out.push({ start: i, count: 1 });
    });
    return out;
  }

  async function buildParts(job, topic) {
    let todo = missing(topic, job.key);
    const wanted = topic.ids.findIndex((id) => job.first.has(id));
    if (wanted >= 0) todo.sort((a, b) => (b.start <= wanted && wanted < b.start + b.count) - (a.start <= wanted && wanted < a.start + a.count) || a.start - b.start);
    for (let sent = 0; todo.length && sent < MAX_REQUESTS; sent++) {
      const cut = todo.shift();
      const r = await makePart({ key: job.key, start: cut.start, count: cut.count });
      if (r.state === 'exhausted') return false;
      if (r.state !== 'done') {
        const half = Math.ceil(cut.count / 2);
        if (cut.count >= MIN_PART * 2) todo = [{ start: cut.start, count: half }, { start: cut.start + half, count: cut.count - half }, ...todo];
        else todo.push(cut);
        continue;
      }
      const wav = window.AppCommunity.util.readWav(r.wav);
      if (!wav || wav.fmt.channels !== 1 || r.ids.join() !== topic.ids.slice(cut.start, cut.start + cut.count).join()) throw new Error('bad_part');
      const rec = { id: job.key + ':' + cut.start, key: job.key, start: cut.start, ids: r.ids, segs: r.segs, voice: r.voice || '', rate: wav.fmt.rate, pcm: wav.pcm };
      await idb('parts', 'readwrite', (s) => s.put(rec));
      parts.set(rec.id, rec);
      indexRecord(rec, rec.id);
      emit();
    }
    return !missing(topic, job.key).length;
  }

  function assemble(topic, key) {
    const list = partsOf(key).sort((a, b) => a.start - b.start);
    const rate = list[0].rate;
    if (list.some((p) => p.rate !== rate)) return null;
    const n = (ms) => Math.round(ms * rate / 1000);
    const words = [];
    list.forEach((p) => p.segs.forEach(([s, e]) => words.push(p.pcm.subarray(n(s), n(e)))));
    if (words.length !== topic.ids.length) return null;
    const total = n(catalog.lead) + words.reduce((a, w) => a + w.length, 0) + n(catalog.gap) * (words.length - 1) + n(catalog.tail);
    const pcm = new Int16Array(total);
    const segs = [];
    let at = n(catalog.lead);
    for (const w of words) {
      let peak = 1;
      for (let i = 0; i < w.length; i++) { const v = Math.abs(w[i]); if (v > peak) peak = v; }
      const gain = Math.min(GAIN[1], Math.max(GAIN[0], PEAK * 32767 / peak));
      for (let i = 0; i < w.length; i++) pcm[at + i] = Math.max(-32768, Math.min(32767, Math.round(w[i] * gain)));
      segs.push([Math.round(at * 1000 / rate), Math.round((at + w.length) * 1000 / rate)]);
      at += w.length + n(catalog.gap);
    }
    return { pcm, rate, segs, duration_ms: Math.round(total * 1000 / rate), voice: list[0].voice };
  }

  const CRC = (() => { const t = new Uint32Array(256); for (let i = 0; i < 256; i++) { let r = i << 24; for (let k = 0; k < 8; k++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1; t[i] = r >>> 0; } return t; })();
  function oggPage(packets, { serial, seq, granule, flags }) {
    const lacing = [];
    packets.forEach((p) => { let n = p.length; while (n >= 255) { lacing.push(255); n -= 255; } lacing.push(n); });
    const head = 27 + lacing.length;
    const out = new Uint8Array(head + packets.reduce((a, p) => a + p.length, 0));
    const dv = new DataView(out.buffer);
    out.set([0x4f, 0x67, 0x67, 0x53, 0, flags]);
    dv.setBigUint64(6, BigInt(granule), true);
    dv.setUint32(14, serial, true); dv.setUint32(18, seq, true);
    out[26] = lacing.length;
    out.set(lacing, 27);
    let at = head;
    packets.forEach((p) => { out.set(p, at); at += p.length; });
    let crc = 0;
    for (let i = 0; i < out.length; i++) crc = ((crc << 8) ^ CRC[((crc >>> 24) ^ out[i]) & 255]) >>> 0;
    dv.setUint32(22, crc, true);
    return out;
  }
  function opusHead(preSkip, rate) {
    const out = new Uint8Array(19), dv = new DataView(out.buffer);
    out.set([...'OpusHead'].map((c) => c.charCodeAt(0)));
    out[8] = 1; out[9] = 1;
    dv.setUint16(10, preSkip, true); dv.setUint32(12, rate, true);
    return out;
  }
  function muxOpus(packets, head, samples48) {
    const serial = (Math.random() * 0xffffffff) >>> 0;
    const preSkip = new DataView(head.buffer, head.byteOffset, head.byteLength).getUint16(10, true);
    const text = (s) => [...s].map((c) => c.charCodeAt(0));
    const tags = new Uint8Array([...text('OpusTags'), 3, 0, 0, 0, ...text('eat'), 0, 0, 0, 0]);
    const pages = [oggPage([head], { serial, seq: 0, granule: 0, flags: 2 }), oggPage([tags], { serial, seq: 1, granule: 0, flags: 0 })];
    let granule = 0;
    for (let i = 0; i < packets.length; i += 50) {
      const chunk = packets.slice(i, i + 50);
      granule += chunk.reduce((a, p) => a + p.samples, 0);
      const last = i + 50 >= packets.length;
      pages.push(oggPage(chunk.map((p) => p.data), { serial, seq: pages.length, granule: last ? Math.min(granule, preSkip + samples48) : granule, flags: last ? 4 : 0 }));
    }
    return new Blob(pages, { type: 'audio/ogg' });
  }
  async function encodeOpus(pcm, rate) {
    if (typeof AudioEncoder !== 'function' || typeof AudioData !== 'function') return null;
    const config = { codec: 'opus', sampleRate: rate, numberOfChannels: 1, bitrate: OPUS_BITRATE };
    const ok = await AudioEncoder.isConfigSupported(config).catch(() => null);
    if (!ok || !ok.supported) return null;
    const packets = [];
    let head = null, failed = null;
    const enc = new AudioEncoder({
      output(chunk, meta) {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        packets.push({ data, samples: Math.round((chunk.duration || 20000) * 48 / 1000) });
        const d = meta && meta.decoderConfig && meta.decoderConfig.description;
        if (d && !head) head = new Uint8Array(d instanceof ArrayBuffer ? d.slice(0) : d.buffer.slice(d.byteOffset, d.byteOffset + d.byteLength));
      },
      error(e) { failed = e; },
    });
    enc.configure(config);
    for (let i = 0; i < pcm.length && !failed; i += rate) {
      const block = pcm.slice(i, i + rate);
      const data = new AudioData({ format: 's16', sampleRate: rate, numberOfFrames: block.length, numberOfChannels: 1, timestamp: Math.round(i * 1e6 / rate), data: block });
      enc.encode(data);
      data.close();
    }
    await enc.flush();
    enc.close();
    if (failed || !packets.length) return null;
    return muxOpus(packets, head && head.length >= 19 ? head : opusHead(312, rate), Math.round(pcm.length * 48000 / rate));
  }

  async function decode(blob) {
    const Ctx = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const buf = await new Ctx(1, 1, RATE).decodeAudioData(await blob.arrayBuffer());
    const src = buf.getChannelData(0), out = new Int16Array(src.length);
    for (let i = 0; i < src.length; i++) out[i] = Math.max(-32768, Math.min(32767, Math.round(src[i] * 32767)));
    return out;
  }

  function sameSound(a, rateA, b, rateB, segs) {
    const level = (x, r, s, e) => { let t = 0; const from = Math.round(s * r / 1000), to = Math.min(x.length, Math.round(e * r / 1000)); for (let i = from; i < to; i++) t += Math.abs(x[i]); return t / Math.max(1, to - from); };
    if (Math.abs(a.length / rateA - b.length / rateB) > 0.1) return false;
    return segs.every(([s, e], i) => {
      const va = level(a, rateA, s, e), vb = level(b, rateB, s, e);
      const quiet = i ? level(b, rateB, segs[i - 1][1] + 60, s - 60) : 0;
      return vb > va * 0.5 && vb < va * 2 && quiet < vb * 0.5;
    });
  }

  async function pack(pcm, rate, segs) {
    try {
      const blob = await encodeOpus(pcm, rate);
      if (blob && sameSound(pcm, rate, await decode(blob), RATE, segs)) return blob;
    } catch (e) { console.warn('[word-audio] opus', e && e.message); }
    const util = window.AppCommunity.util;
    return new Blob([util.compactWav(util.writeWav(pcm, rate)).bytes], { type: 'audio/wav' });
  }

  async function create(job) {
    await load();
    const cat = await topics();
    const topic = cat.topics.get(job.topic);
    if (!topic) return;
    job.key = keyOf(topic, job.accent);
    if (files.has(job.key)) return;
    await refreshIndex(true).catch(() => false);
    const shared = remote.find((x) => x.key === job.key);
    if (shared) {
      for (let i = 0; i < 2; i++) if (await download(shared).catch(() => false)) return;
    }
    if (shared || offline) { job.state = 'waiting'; return; }
    if (!hasKey()) { job.state = 'nokey'; return; }
    job.state = 'creating';
    emit();
    if (!(await buildParts(job, topic))) { job.state = 'waiting'; return; }
    const made = assemble(topic, job.key);
    if (!made || !validSegs(made.segs, topic.ids.length, made.duration_ms)) throw new Error('assemble');
    await saveFile({ key: job.key, ids: topic.ids, segs: made.segs, blob: await pack(made.pcm, made.rate, made.segs), voice: made.voice, duration_ms: made.duration_ms, origin: 'created', cloud: '', attempts: 0, next: 0, at: Date.now() });
    upload().catch(() => {});
  }

  const lastState = new Map();
  async function pump() {
    if (running) return;
    while (jobs.length) {
      running = jobs.shift();
      running.state = 'checking';
      emit();
      try { await create(running); } catch (e) { running.state = 'waiting'; console.warn('[word-audio] create', e && e.message); }
      const done = running;
      running = null;
      if (done.key && !files.has(done.key)) lastState.set(done.topic + '|' + done.accent, done.state);
      else lastState.delete(done.topic + '|' + done.accent);
      emit();
    }
  }
  function learn(topic, accent, ids) {
    if (!/^T\d{2}$/.test(String(topic)) || !['us', 'uk'].includes(accent)) return;
    const same = (j) => j && j.topic === topic && j.accent === accent;
    if (same(running)) return;
    const at = jobs.findIndex(same);
    if (at >= 0) jobs.splice(at, 1);
    jobs.unshift({ topic, accent, first: new Set(ids || []), state: 'checking', key: '' });
    pump();
  }

  async function upload() {
    if (window.AppCommunity) await window.AppCommunity.ready;
    const api = community();
    if (!api || uploading) return 0;
    uploading = true;
    let done = 0;
    try {
      await load();
      for (const rec of [...files.values()].filter((r) => r.origin === 'created' && !r.cloud && r.next <= Date.now())) {
        const r = await api.publishWordAudio({ key: rec.key, word_ids: rec.ids, segs: rec.segs, duration_ms: rec.duration_ms, voice: rec.voice, mime: rec.blob.type, bytes: new Uint8Array(await rec.blob.arrayBuffer()) });
        const err = String((r && r.error) || '');
        if ((r && r.ok) || err === 'duplicate') rec.cloud = 'published';
        else if (FINAL_ERRORS.includes(err)) rec.cloud = err;
        else if (PAUSE_ERRORS[err]) rec.next = Date.now() + PAUSE_ERRORS[err];
        else { rec.next = Date.now() + UPLOAD_BACKOFF[Math.min(rec.attempts, UPLOAD_BACKOFF.length - 1)]; rec.attempts++; }
        await idb('files', 'readwrite', (s) => s.put(rec));
        done++;
        if (PAUSE_ERRORS[err]) break;
      }
    } finally { uploading = false; }
    if (done) emit();
    return done;
  }

  const has = (id, accent) => where.has(id + '|' + accent);
  function samples(at) {
    const id = at.partId || at.key;
    if (decoded.has(id)) { const v = decoded.get(id); decoded.delete(id); decoded.set(id, v); return v; }
    const p = at.partId ? Promise.resolve({ pcm: parts.get(at.partId).pcm, rate: parts.get(at.partId).rate }) : decode(files.get(at.key).blob).then((pcm) => ({ pcm, rate: RATE }));
    decoded.set(id, p);
    p.catch(() => decoded.delete(id));
    while (decoded.size > DECODED_MAX) decoded.delete(decoded.keys().next().value);
    return p;
  }
  async function clip(id, accent) {
    const at = where.get(id + '|' + accent);
    if (!at) return null;
    const name = (at.partId || at.key) + '#' + at.i;
    if (clipUrls.has(name)) return clipUrls.get(name);
    const [s, e] = (at.partId ? parts.get(at.partId) : files.get(at.key)).segs[at.i];
    const { pcm, rate } = await samples(at);
    const cut = pcm.slice(Math.round(s * rate / 1000), Math.round(e * rate / 1000));
    if (!cut.length) return null;
    const url = URL.createObjectURL(new Blob([window.AppCommunity.util.writeWav(cut, rate)], { type: 'audio/wav' }));
    clipUrls.set(name, url);
    if (clipUrls.size > CLIP_URL_MAX) { const old = clipUrls.keys().next().value; URL.revokeObjectURL(clipUrls.get(old)); clipUrls.delete(old); }
    return url;
  }
  function warm(ids, accent) { const at = (ids || []).map((id) => where.get(id + '|' + accent)).find(Boolean); if (at) samples(at).catch(() => {}); }

  function state() {
    return { files: files.size, downloading };
  }
  function topicState(topic, accent) {
    const rec = [...files.values()].find((r) => topicOf(r.key) === topic && accentOf(r.key) === accent);
    if (rec) return { state: 'ready', done: rec.ids.length, total: rec.ids.length };
    const mine = [...parts.values()].filter((p) => topicOf(p.key) === topic && accentOf(p.key) === accent);
    const job = [running, ...jobs].find((j) => j && j.topic === topic && j.accent === accent);
    return { state: job ? job.state : lastState.get(topic + '|' + accent) || (mine.length ? 'waiting' : 'none'), done: mine.reduce((a, p) => a + p.ids.length, 0), total: TOPIC_WORDS };
  }

  window.AppWordAudio = {
    attach(o) { http = o.http; makePart = o.makePart; if (o.hasKey) hasKey = o.hasKey; load(); },
    open, learn, upload, has, clip, warm, state, topicState,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
})();
