(function (root) {
  'use strict';
  const VERSION = 1, MAX_CHARS = 9000, MAX_TOKENS = 8192, CHANNELS = { female: 'F', male: 'M' }, TAGS = { M: 'S1', F: 'S2' };
  const GUIDE_STYLE = 'calm, warm, unhurried teacher', LINE_STYLE = 'natural conversation';

  function cleanLine(text) {
    const t = String(text || '').replace(/\[[^\]]*\]|\*[^*]*\*|<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
    return !t || /[.!?…][”"»)]?$/.test(t) ? t : t + '.';
  }
  const regional = (v, locale) => (typeof v === 'string' ? v : (v && (v[locale] || v['es-ES'])) || '');
  const utf8 = (s) => new TextEncoder().encode(s);
  async function sha(text) {
    const d = await root.crypto.subtle.digest('SHA-256', utf8(text));
    return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('').slice(0, 16);
  }

  async function buildScript(lesson, support, locale) {
    const people = new Map((lesson.characters || []).map((c) => [c.characterId, c])), source = new Map((lesson.segments || []).map((s) => [s.id, s]));
    const accent = (root.AppI18n.targetLocales().find((l) => l.code === locale) || {}).accent || '';
    const segments = [], errors = [];
    for (const scene of lesson.scenes || []) {
      for (const id of scene.segmentIds) {
        const raw = source.get(id), person = raw && people.get(raw.characterId);
        if (!person) { errors.push('speaker:' + id); continue; }
        const guide = raw.kind === 'guide', channel = CHANNELS[person.gender];
        if (!channel) { errors.push('gender:' + id); continue; }
        const spoken = guide ? [support, 'en', 'vi', ...Object.keys(raw.text)].find((x) => raw.text[x]) || support : 'es';
        const text = cleanLine(guide ? raw.text[spoken] : regional(raw.text, locale));
        if (!text) { errors.push('text:' + id); continue; }
        const info = root.AppI18n.info(spoken);
        segments.push({ id, kind: raw.kind, scene: scene.id, characterId: person.characterId, channel, lang: spoken === 'es' ? locale : (info && info.voice) || spoken, text, style: guide ? GUIDE_STYLE : accent + '; ' + (person.style || LINE_STYLE) });
      }
    }
    return { version: VERSION, locale, support, segments, errors, hash: await sha(segments.map((s) => [s.id, s.channel, s.lang, s.text].join('|')).join('\n')) };
  }
  const estimateTokens = (script) => script.segments.reduce((n, s) => n + Math.ceil(utf8(s.text).length / 3) + Math.ceil(s.style.length / 4) + 6, 0);
  function preflight(script) {
    if (script.errors.length) return 'bad_script:' + script.errors[0];
    if (!script.segments.length) return 'empty_script';
    return script.segments.reduce((n, s) => n + s.text.length + 2, 0) > MAX_CHARS || estimateTokens(script) > MAX_TOKENS ? 'too_long' : '';
  }
  function plan(script, pair) {
    const voices = { M: pair.male, F: pair.female };
    const speakers = ['M', 'F'].filter((c) => script.segments.some((s) => s.channel === c)).map((c) => ({ speaker: TAGS[c], voice: voices[c] }));
    const voiceOf = {}; script.segments.forEach((s) => { voiceOf[s.kind === 'guide' ? 'guide' : s.characterId] = voices[s.channel]; });
    return { speakers, voiceOf, turns: script.segments.map((s) => ({ text: s.text, speaker: TAGS[s.channel], style: s.style })) };
  }

  const NUMBERS = 'cero uno dos tres cuatro cinco seis siete ocho nueve diez once doce trece catorce quince dieciseis diecisiete dieciocho diecinueve veinte'.split(' ');
  const TENS = { treinta: 30, cuarenta: 40, cincuenta: 50, sesenta: 60, setenta: 70, ochenta: 80, noventa: 90, cien: 100, ciento: 100, mil: 1000 };
  const fold = (w) => w.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  function tokens(text) {
    return String(text || '').normalize('NFC').toLowerCase().replace(/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}]\p{M}*/gu, ' $& ')
      .split(/[^\p{L}\p{M}\p{N}']+/u).map((w) => w.replace(/^'+|'+$/g, '')).filter(Boolean).map((w) => { const f = fold(w), n = NUMBERS.indexOf(f); return n >= 0 ? String(n) : f in TENS ? String(TENS[f]) : f; });
  }
  function near(a, b) {
    const n = Math.max(a.length, b.length); if (n < 4 || Math.abs(a.length - b.length) > n * 0.34) return false;
    let row = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
    return row[b.length] / n <= 0.34;
  }
  const DIGITS = /^\d+$/;
  const score = (a, b) => (a === b ? 2 : near(a, b) ? 1 : DIGITS.test(a) && DIGITS.test(b) ? 0.2 : -1.2);

  function match(script, words) {
    const want = [], heard = [];
    script.segments.forEach((s, seg) => tokens(s.text).forEach((w) => want.push({ w, seg })));
    words.forEach((x, at) => tokens(x.word).forEach((w) => heard.push({ w, at })));
    const n = want.length, m = heard.length, W = m + 1, best = new Float32Array((n + 1) * W), step = new Uint8Array((n + 1) * W), GAP = -0.6;
    for (let i = 1; i <= n; i++) { best[i * W] = i * GAP; step[i * W] = 1; }
    for (let j = 1; j <= m; j++) { best[j] = j * GAP; step[j] = 2; }
    for (let i = 1; i <= n; i++) for (let j = 1; j <= m; j++) {
      const d = best[(i - 1) * W + j - 1] + score(want[i - 1].w, heard[j - 1].w), u = best[(i - 1) * W + j] + GAP, l = best[i * W + j - 1] + GAP, k = i * W + j;
      if (d >= u && d >= l) { best[k] = d; step[k] = 0; } else if (u >= l) { best[k] = u; step[k] = 1; } else { best[k] = l; step[k] = 2; }
    }
    const pairs = [];
    for (let i = n, j = m; i > 0 && j > 0;) { const s = step[i * W + j]; if (s === 0) { if (score(want[i - 1].w, heard[j - 1].w) > 0) pairs.push([i - 1, heard[j - 1].at]); i--; j--; } else if (s === 1) i--; else j--; }
    return { want, pairs: pairs.reverse() };
  }

  function align(script, words, durationMs) {
    words = (words || []).filter((w) => w && w.end_ms > w.start_ms && w.start_ms >= 0 && w.start_ms < durationMs).sort((a, b) => a.start_ms - b.start_ms);
    const { want, pairs } = match(script, words), rows = script.segments.map((s) => ({ id: s.id, channel: s.channel, total: 0, hits: 0, first: null, last: null, head: 0, tail: 0 }));
    want.forEach((x, i) => { const r = rows[x.seg]; x.pos = r.total++; x.i = i; });
    pairs.forEach(([i, at]) => { const x = want[i], r = rows[x.seg]; r.hits++; if (r.first == null) { r.first = at; r.head = x.pos; } r.last = at; r.tail = r.total - 1 - x.pos; });
    const known = rows.filter((r) => r.first != null);
    for (let k = 0; k <= known.length; k++) {
      const a = known[k - 1], b = known[k], from = a ? a.last + 1 : 0, to = b ? b.first - 1 : words.length - 1;
      if (from > to || (a && b && rows.indexOf(b) !== rows.indexOf(a) + 1)) continue;
      if (a && a.tail && (!b || !b.head)) { a.last = to; a.tail = 0; }
      else if (b && b.head && (!a || !a.tail)) { b.first = from; b.head = 0; }
      else if (a && b && a.tail && b.head) {
        let cut = -1, gap = 199;
        for (let q = from; q <= b.first; q++) { const g = words[q].start_ms - words[q - 1].end_ms; if (g > gap) { gap = g; cut = q; } }
        if (cut >= 0) { a.last = cut - 1; b.first = cut; a.tail = b.head = 0; }
      }
    }
    const votes = {};
    known.forEach((r) => { for (let q = r.first; q <= r.last; q++) { const s = words[q].speaker; if (s) { votes[s] = votes[s] || { M: 0, F: 0 }; votes[s][r.channel]++; } } });
    const labels = Object.keys(votes), channelOf = {}; labels.forEach((s) => { channelOf[s] = votes[s].M >= votes[s].F ? 'M' : 'F'; });
    const trustVoices = labels.length === 2 && channelOf[labels[0]] !== channelOf[labels[1]];
    let floor = 0;
    const segments = rows.map((r) => {
      const out = { id: r.id, startMs: null, endMs: null, verified: false, confidence: r.total ? Math.round(r.hits / r.total * 100) / 100 : 0 };
      if (r.first == null) return Object.assign(out, { why: 'missing' });
      const before = r.first ? words[r.first - 1].end_ms : 0, after = r.last + 1 < words.length ? words[r.last + 1].start_ms : durationMs;
      const s0 = words[r.first].start_ms, e0 = Math.min(durationMs, words[r.last].end_ms);
      const start = Math.max(floor, Math.round(s0 - Math.min(90, Math.max(0, s0 - before) / 2))), end = Math.min(durationMs, Math.round(e0 + Math.min(150, Math.max(0, after - e0) / 2)));
      const len = end - start;
      let why = '';
      if (out.confidence < 0.6) why = 'unclear';
      else if (r.head > 1 || r.tail > 1 || (r.head && s0 - before < 120) || (r.tail && after - e0 < 120)) why = 'cut';
      else if (!(len > 0) || s0 < floor - 1) why = 'order';
      else if (len < r.total * 55 || len > r.total * 1600 + 2500) why = 'length';
      else if (trustVoices) { let bad = 0; for (let q = r.first; q <= r.last; q++) if (words[q].speaker && channelOf[words[q].speaker] !== r.channel) bad++; if (bad * 2 >= r.last - r.first + 1) why = 'voice'; }
      if (len > 0) floor = Math.max(floor, end);
      if (why) return Object.assign(out, { why });
      return Object.assign(out, { startMs: start, endMs: end, verified: true });
    });
    const good = segments.filter((s) => s.verified).length;
    return { version: VERSION, hash: script.hash, durationMs, state: good === segments.length ? 'ok' : good >= segments.length * 0.3 ? 'partial' : 'failed', segments };
  }
  function validTimeline(t, script, durationMs) {
    if (!t || t.version !== VERSION || t.hash !== script.hash || !Array.isArray(t.segments) || t.segments.map((s) => s.id).join() !== script.segments.map((s) => s.id).join()) return false;
    let last = 0;
    return t.segments.filter((s) => s.verified).every((s) => { const ok = s.startMs >= last && s.startMs < s.endMs && s.endMs <= durationMs + 1; last = s.endMs; return ok; });
  }

  const DB = 'vozneli_lessons', DB_VERSION = 3;
  function open() {
    return new Promise((resolve, reject) => {
      const r = indexedDB.open(DB, DB_VERSION);
      r.onupgradeneeded = () => ['audio', 'lessons'].forEach((n) => { if (!r.result.objectStoreNames.contains(n)) r.result.createObjectStore(n, { keyPath: 'jobId' }); });
      r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); r.onblocked = () => reject(new Error('blocked'));
    });
  }
  async function tx(mode, work) {
    const db = await open();
    try { return await new Promise((resolve, reject) => { const t = db.transaction('audio', mode), out = {}; work(t.objectStore('audio'), out); t.oncomplete = () => resolve(out.value); t.onerror = t.onabort = () => reject(t.error || new Error('aborted')); }); }
    finally { db.close(); }
  }
  const store = {
    get: (id) => tx('readonly', (s, out) => { const q = s.get(id); q.onsuccess = () => { out.value = q.result || null; }; }),
    patch: (id, change) => tx('readwrite', (s, out) => { const q = s.get(id); q.onsuccess = () => { out.value = Object.assign(q.result || { jobId: id, createdAt: Date.now() }, change); s.put(out.value); }; }),
    removeLesson: (lessonId) => tx('readwrite', (s) => { const q = s.getAllKeys(); q.onsuccess = () => q.result.filter((k) => String(k).startsWith(lessonId + '@')).forEach((k) => s.delete(k)); }),
  };
  const recordId = (lesson, script) => [lesson.lessonId, script.locale, script.support].join('@');

  async function find(lesson, script) {
    const rec = await store.get(recordId(lesson, script)).catch(() => null);
    if (!rec || !rec.audioBlob || !(rec.durationMs > 0) || rec.scriptHash !== script.hash) return { state: rec && rec.audioBlob ? 'stale' : 'none', sent: !!(rec && rec.sentAt && !rec.audioBlob) };
    const timeline = validTimeline(rec.timeline, script, rec.durationMs) ? rec.timeline : null;
    return { state: 'ready', blob: rec.audioBlob, durationMs: rec.durationMs, timeline };
  }

  async function speak(deps, lesson, script) {
    const why = preflight(script);
    if (why) throw Object.assign(new Error(why), { name: 'ScriptError', kind: why.split(':')[0] });
    const id = recordId(lesson, script), Core = root.VipLessonCore, old = await deps.store.get(id);
    const pair = old && Core.validVoicePair(old.voices, deps.gemini.voiceCatalog) ? old.voices : Core.selectVoicePair(deps.gemini.voiceCatalog);
    await deps.store.patch(id, { voices: pair, sentAt: Date.now() });
    const p = plan(script, pair);
    let audio;
    try { audio = await deps.gemini.speak(p, {}); }
    catch (e) { if (e.ttsStatus !== 'unknown') await deps.store.patch(id, { sentAt: 0 }); throw e; }
    const blob = new Blob([audio.bytes], { type: audio.mime }), durationMs = (audio.mime === 'audio/wav' && Core.wavDurationMs(audio.bytes)) || await Core.measureBlobDuration(blob);
    return deps.store.patch(id, { audioBlob: blob, durationMs, scriptHash: script.hash, script: script.segments, voiceOf: p.voiceOf, timeline: null, shared: false, model: audio.model, sentAt: 0, createdAt: Date.now() });
  }
  async function time(deps, lesson, script) {
    const id = recordId(lesson, script), rec = await deps.store.get(id), g = deps.gemini;
    if (!rec || !rec.audioBlob || rec.scriptHash !== script.hash) throw Object.assign(new Error('no_file'), { kind: 'no_file' });
    const languageCodes = [...new Set(script.segments.map((s) => s.lang))];
    const heard = await root.VipLessonCore.transcribe(rec.audioBlob, { fetch: g.fetch, keys: g.usableKeys(), durationMs: rec.durationMs, languageCodes, sleep: deps.sleep });
    const timeline = align(script, heard.words, rec.durationMs);
    if (timeline.state !== 'failed' || !validTimeline(rec.timeline, script, rec.durationMs)) await deps.store.patch(id, { timeline });
    return timeline;
  }

  root.LessonVoice = { VERSION, buildScript, preflight, estimateTokens, plan, align, validTimeline, find, speak, time, store, recordId };
})(typeof window !== 'undefined' ? window : globalThis);
