'use strict';
(function () {
  const DB_NAME = 'vozneli_word_audio';
  const KEY_RE = /^d(\d{2,3})-(es-MX|es-ES)-([A-Za-z]{2,20})-([0-9a-f]{12})$/;
  const RATE = 24000;
  const OPUS_BITRATE = 32000;
  const DECODED_MAX = 3;
  const CLIP_URL_MAX = 300;
  const PEAK = 0.85;
  const GAIN = [0.6, 2.5];

  const packs = new Map();
  const where = new Map();
  const subs = new Set();
  const decoded = new Map();
  const clipUrls = new Map();
  const failed = new Map();
  let http = null, makePart = null, hasKey = () => true, share = null;
  let catalog = null, catalogJob = null, loadJob = null;

  const community = () => { const C = window.AppCommunity; return C && C.enabled() ? C.api : null; };
  const at = (id, locale) => id + '|' + locale;

  function idb(mode, run) {
    return new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 2);
      req.onupgradeneeded = () => {
        const db = req.result;
        [...db.objectStoreNames].forEach((n) => { if (n !== 'packs') db.deleteObjectStore(n); });
        if (!db.objectStoreNames.contains('packs')) db.createObjectStore('packs', { keyPath: 'key' });
      };
      req.onerror = () => reject(req.error);
      req.onsuccess = () => {
        const db = req.result, tx = db.transaction('packs', mode);
        let out;
        tx.oncomplete = () => { db.close(); resolve(out && out.result); };
        tx.onerror = tx.onabort = () => { db.close(); reject(tx.error); };
        out = run(tx.objectStore('packs'));
      };
    });
  }
  function emit() { subs.forEach((f) => { try { f(); } catch (e) { console.warn('[word-audio]', e); } }); }

  function remember(rec) {
    packs.set(rec.key, rec);
    const locale = KEY_RE.exec(rec.key)[2];
    rec.ids.forEach((id, i) => where.set(at(id, locale), { key: rec.key, i }));
  }
  function load() {
    if (!loadJob) {
      loadJob = (async () => {
        const [saved, cat] = await Promise.all([idb('readonly', (s) => s.getAll()).catch((e) => { console.warn('[word-audio] idb', e && e.message); return []; }), days().catch(() => null)]);
        const live = cat && new Map(Object.values(cat.locales).flat().map((d) => [d.key, d]));
        (saved || []).forEach((r) => { if (KEY_RE.test(r.key) && (!live || live.has(r.key))) remember(r); });
        if (live) for (const r of saved || []) if (!live.has(r.key)) await idb('readwrite', (s) => s.delete(r.key));
        emit();
        return !!live;
      })().then((ok) => { if (!ok) loadJob = null; });
    }
    return loadJob;
  }
  function days() {
    if (catalog) return Promise.resolve(catalog);
    if (!http) return Promise.reject(new Error('not_ready'));
    if (!catalogJob) catalogJob = http('GET', '/api/words/audio/catalog').then((r) => { catalog = r; return r; }).finally(() => { catalogJob = null; });
    return catalogJob;
  }
  const dayOf = (cat, day, locale) => (cat.locales[locale] || []).find((d) => d.day === day);

  function validSegs(segs, count, durationMs) {
    if (!Array.isArray(segs) || segs.length !== count) return false;
    let last = -1;
    return segs.every((s) => {
      if (!Array.isArray(s) || s.length !== 2 || !s.every(Number.isInteger) || s[0] < last || s[1] - s[0] < 60 || s[1] - s[0] > 4000 || s[1] > durationMs + 50) return false;
      last = s[1];
      return true;
    });
  }
  async function keep(rec) {
    await idb('readwrite', (s) => s.put(rec));
    remember(rec);
    emit();
    return rec;
  }

  async function download(item) {
    const api = community();
    if (!api) return null;
    const got = await api.pullWordAudio(item.key).catch(() => null);
    if (!got || !got.ok) return null;
    const a = got.audio;
    if ((a.word_ids || []).join() !== item.ids.join() || !validSegs(a.segs, item.ids.length, a.duration_ms)) return null;
    return keep({ key: item.key, ids: item.ids, segs: a.segs, blob: new Blob([got.bytes], { type: a.mime_type }), voice: a.voice || '', duration_ms: a.duration_ms, origin: 'downloaded', at: Date.now() });
  }

  async function record(item, slices, budget) {
    const parts = [];
    for (const [start, count] of slices) {
      budget.spend();
      const r = await makePart({ key: item.key, start, count });
      if (r.state === 'exhausted') { budget.pause(); throw Object.assign(new Error('exhausted'), { kind: 'tts_paused', until: window.AppTts.pausedUntil() }); }
      if (r.state !== 'done') throw Object.assign(new Error('unsplit'), { kind: 'unsplit' });
      const wav = window.AppWav.readWav(r.wav);
      if (!wav || wav.fmt.channels !== 1 || r.ids.join() !== item.ids.slice(start, start + count).join()) throw new Error('bad_part');
      parts.push({ segs: r.segs, voice: r.voice || '', rate: wav.fmt.rate, pcm: wav.pcm });
    }
    return parts;
  }
  function assemble(parts, count) {
    const rate = parts[0].rate, n = (ms) => Math.round(ms * rate / 1000), words = [];
    if (parts.some((p) => p.rate !== rate)) return null;
    parts.forEach((p) => p.segs.forEach(([s, e]) => words.push(p.pcm.subarray(n(s), n(e)))));
    if (words.length !== count) return null;
    const total = n(catalog.lead_ms) + words.reduce((a, w) => a + w.length, 0) + n(catalog.gap_ms) * (words.length - 1) + n(catalog.tail_ms);
    const pcm = new Int16Array(total), segs = [];
    let pos = n(catalog.lead_ms);
    for (const w of words) {
      let peak = 1;
      for (let i = 0; i < w.length; i++) { const v = Math.abs(w[i]); if (v > peak) peak = v; }
      const gain = Math.min(GAIN[1], Math.max(GAIN[0], PEAK * 32767 / peak));
      for (let i = 0; i < w.length; i++) pcm[pos + i] = Math.max(-32768, Math.min(32767, Math.round(w[i] * gain)));
      segs.push([Math.round(pos * 1000 / rate), Math.round((pos + w.length) * 1000 / rate)]);
      pos += w.length + n(catalog.gap_ms);
    }
    return { pcm, rate, segs, duration_ms: Math.round(total * 1000 / rate), voice: parts[0].voice };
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
    const tags = new Uint8Array([...text('OpusTags'), 3, 0, 0, 0, ...text('voz'), 0, 0, 0, 0]);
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
    const util = window.AppWav;
    return new Blob([util.compactWav(util.writeWav(pcm, rate)).bytes], { type: 'audio/wav' });
  }

  async function make(day, locale) {
    await load();
    const cat = await days(), item = dayOf(cat, day, locale);
    if (!item) throw new Error('day');
    if (packs.has(item.key)) return packs.get(item.key);
    const shared = await download(item);
    if (shared) return shared;
    if (!hasKey()) throw Object.assign(new Error('no_key'), { kind: 'no_key' });
    return window.AppTts.run('words:' + item.key, async (budget) => {
      if (packs.has(item.key)) return packs.get(item.key);
      const half = Math.ceil(item.ids.length / 2), again = failed.get(item.key) === 'unsplit';
      let parts;
      try { parts = await record(item, again ? [[0, half], [half, item.ids.length - half]] : [[0, item.ids.length]], budget); }
      catch (e) { failed.set(item.key, e.kind || ''); throw e; }
      const made = assemble(parts, item.ids.length);
      if (!made || !validSegs(made.segs, item.ids.length, made.duration_ms)) throw new Error('assemble');
      const rec = await keep({ key: item.key, ids: item.ids, segs: made.segs, blob: await pack(made.pcm, made.rate, made.segs), voice: made.voice, duration_ms: made.duration_ms, origin: 'created', at: Date.now() });
      failed.delete(item.key);
      upload().catch((e) => console.warn('[word-audio] share', e && e.message));
      return rec;
    });
  }

  const DONE = ['duplicate', 'invalid_content', 'invalid_request', 'too_large'];
  async function upload() {
    if (!share) return;
    const cat = await days();
    for (const rec of [...packs.values()].filter((r) => r.origin === 'created' && !r.sent)) {
      const item = Object.values(cat.locales).flat().find((d) => d.key === rec.key), r = item ? await share(rec, item.source) : { error: 'private' };
      if (r.ok || DONE.includes(r.error)) { rec.sent = true; await idb('readwrite', (s) => s.put(rec)); } else return;
    }
  }

  const has = (id, locale) => where.has(at(id, locale));
  function samples(key) {
    if (decoded.has(key)) { const v = decoded.get(key); decoded.delete(key); decoded.set(key, v); return v; }
    const p = decode(packs.get(key).blob);
    decoded.set(key, p);
    p.catch(() => decoded.delete(key));
    while (decoded.size > DECODED_MAX) decoded.delete(decoded.keys().next().value);
    return p;
  }
  async function clip(id, locale) {
    const spot = where.get(at(id, locale));
    if (!spot) return null;
    const name = spot.key + '#' + spot.i;
    if (clipUrls.has(name)) return clipUrls.get(name);
    const [s, e] = packs.get(spot.key).segs[spot.i], pcm = await samples(spot.key);
    const cut = pcm.slice(Math.round(s * RATE / 1000), Math.round(e * RATE / 1000));
    if (!cut.length) return null;
    const url = URL.createObjectURL(new Blob([window.AppWav.writeWav(cut, RATE)], { type: 'audio/wav' }));
    clipUrls.set(name, url);
    if (clipUrls.size > CLIP_URL_MAX) { const old = clipUrls.keys().next().value; URL.revokeObjectURL(clipUrls.get(old)); clipUrls.delete(old); }
    return url;
  }
  function packOf(day, locale) { const item = catalog && dayOf(catalog, day, locale); return item && packs.has(item.key) ? packs.get(item.key) : null; }
  function state(day, locale) {
    const item = catalog && dayOf(catalog, day, locale);
    if (!item) return 'none';
    return packs.has(item.key) ? 'ready' : window.AppTts.busy('words:' + item.key) ? 'making' : 'none';
  }

  window.AppWordAudio = {
    attach(o) { http = o.http; makePart = o.makePart; if (o.hasKey) hasKey = o.hasKey; if (o.share) share = o.share; load(); },
    load, make, upload, has, clip, state, pack: packOf,
    onChange(fn) { subs.add(fn); return () => subs.delete(fn); },
  };
})();
