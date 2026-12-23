#!/usr/bin/env node
'use strict';
const path = require('path');
const assert = require('assert');
const VI = require('../bot/i18n/vi/app.json');
globalThis.AppI18n = { t: (k, v) => String(VI[k] || k).replace(/\{(\w+)\}/g, (m, n) => v && n in v ? v[n] : m) };
const Core = require(path.join(__dirname, '..', 'bot', 'webapp', 'vip_lesson_core.js'));

let passed = 0, failed = 0;
const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function lessonFull() {
  const W = { speaker: 'Waiter', gender: 'male', character_id: 'w1' }, Y = { speaker: 'You', gender: 'female', character_id: 'y1' };
  return {
    title: 'Ordering food', level: 'A2', place: 'Restaurant',
    characters: [{ character_id: 'w1', name: 'Waiter', gender: 'male', personality: 'polite, busy', speaking_style: 'quick, polite' }, { character_id: 'y1', name: 'You', gender: 'female', personality: 'hungry, friendly', speaking_style: 'warm, relaxed' }],
    introduction_vi: 'Hôm nay chúng ta luyện gọi món tại nhà hàng.',
    study_guide_vi: { approach: 'Nhập vai', hook: 'Bạn là khách hàng đang đói bụng.', steps: [{ title: 'Nghe', action: 'Nghe hội thoại một lượt' }, { title: 'Nói', action: 'Đọc to phần của bạn' }], speaking_coach: 'Hãy nói chậm và rõ.', challenge: 'Gọi món mà không nhìn lời thoại' },
    situations: [
      { title: 'Arriving', context_vi: 'Bạn vừa bước vào nhà hàng.', context_en: 'You enter.', dialogue: [Object.assign({ text: 'Good evening. Are you ready to order?' }, W), Object.assign({ text: "Yes, I'm ready. I'd like the soup, please." }, Y)] },
      { title: 'Paying', context_en: 'You ask for the bill.', dialogue: [Object.assign({ text: 'Can I have the bill?' }, Y), Object.assign({ text: '' }, W), Object.assign({ text: "Sure, it's 12 dollars." }, W)] },
    ],
    dialogue: [Object.assign({ text: 'Good evening. Are you ready to order?' }, W), Object.assign({ text: "Yes, I'm ready. I'd like the soup, please." }, Y), Object.assign({ text: 'Can I have the bill?' }, Y), Object.assign({ text: "Sure, it's 12 dollars." }, W)],
    vocabulary: [{ word: 'menu' }, { word: 'bill' }, { word: 'order' }],
  };
}
function lessonRootOnly() { return { title: 'Root', level: 'A1', dialogue: [{ speaker: 'Ben', gender: 'male', text: 'Hello there.' }, { speaker: 'Mia', gender: 'female', text: 'Hi! How are you?' }] }; }

function pcmB64(seconds) {
  const rate = 24000, n = Math.round(rate * seconds), buf = Buffer.alloc(n * 2);
  for (let i = 0; i < n; i++) buf.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), i * 2);
  return buf.toString('base64');
}
const AMP = { male: 4000, female: 9000 };
const isPaused = body => !!body.generationConfig.speechConfig.voiceConfig && body.contents[0].parts.some(p => p.text.endsWith(' <long pause>'));
function speechB64(body, inner) {
  const rate = 24000, voice = body.generationConfig.speechConfig.voiceConfig.voice, amp = Core.MULTI_SPEAKER_VOICES.male.indexOf(voice) >= 0 ? AMP.male : AMP.female;
  const chunks = [], quiet = s => Buffer.alloc(Math.round(rate * s) * 2);
  const tone = s => { const n = Math.round(rate * s), b = Buffer.alloc(n * 2); for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * amp), i * 2); return b; };
  body.contents[0].parts.forEach(p => {
    const text = p.text.replace(' <long pause>', '');
    if (inner) chunks.push(tone(text.length / 28), quiet(0.6), tone(text.length / 28)); else chunks.push(tone(0.2 + text.length / 14));
    chunks.push(quiet(1.6));
  });
  return Buffer.concat(chunks).toString('base64');
}
function loudness(wav, a, b) {
  const view = new DataView(wav.buffer, wav.byteOffset + 44, wav.byteLength - 44);
  let top = 0;
  for (let i = Math.round(a * 24000); i < Math.round(b * 24000) && i * 2 + 1 < view.byteLength; i++) top = Math.max(top, Math.abs(view.getInt16(i * 2, true)));
  return top;
}
function clipsOf(wav) {
  const out = [];
  let start = -1, quiet = 0;
  const total = (wav.byteLength - 44) / 48000;
  for (let t = 0; t < total; t += 0.02) {
    if (loudness(wav, t, t + 0.02) > 500) { if (start < 0) start = t; quiet = 0; }
    else if (start >= 0 && ++quiet >= 22) { out.push([start, t - quiet * 0.02 + 0.02]); start = -1; quiet = 0; }
  }
  if (start >= 0) out.push([start, total]);
  return out;
}
function resp(status, body, headers) {
  return { ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: k => (headers || {})[String(k).toLowerCase()] || null } };
}
function fakeWords(script, opts) {
  opts = opts || {};
  const words = []; let t = 300;
  script.segments.forEach(seg => {
    let ws = seg.text.split(/\s+/).filter(Boolean);
    if (opts.mutate) ws = opts.mutate(seg, ws);
    ws.forEach(w => { words.push({ text: w, start_offset: (t / 1000).toFixed(3) + 's', end_offset: ((t + 280) / 1000).toFixed(3) + 's' }); t += 320; });
    t += 500;
  });
  return { words, end: t };
}
function makeFetch(cfg) {
  const calls = { text: 0, tts: 0, uploadStart: 0, upload: 0, interactions: 0, filesGet: 0, del: 0, other: 0, ttsBodies: [], interactionBodies: [] };
  const fn = async (url, init) => {
    init = init || {};
    if (/:generateContent$/.test(url)) {
      const body = JSON.parse(init.body);
      if (!(body.generationConfig && body.generationConfig.responseModalities)) { calls.text++; return resp(500, { error: { message: 'text model not mocked' } }); }
      calls.tts++; calls.ttsBodies.push(body);
      if (cfg.tts === 'timeout') { const e = new Error('aborted'); e.name = 'AbortError'; throw e; }
      if (cfg.tts === 'network') throw new Error('Failed to fetch');
      if (typeof cfg.tts === 'number') return resp(cfg.tts, { error: { message: 'err ' + cfg.tts } });
      return resp(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: isPaused(body) && !cfg.continuous ? speechB64(body, cfg.innerPause) : pcmB64(cfg.seconds || 30) } }] } }] });
    }
    if (/upload\/v1beta\/files$/.test(url)) { calls.uploadStart++; if (cfg.uploadFail) return resp(403, { error: { message: 'denied' } }); return resp(200, {}, { 'x-goog-upload-url': 'https://upload.example/u1' }); }
    if (url === 'https://upload.example/u1') { calls.upload++; return resp(200, { file: { name: 'files/abc', uri: 'https://generativelanguage.googleapis.com/v1beta/files/abc', state: 'ACTIVE' } }); }
    if (/v1beta\/interactions$/.test(url)) {
      calls.interactions++; const ib = JSON.parse(init.body); calls.interactionBodies.push(ib);
      const codes = ib.generation_config.transcription_config.language_codes || [];
      if (cfg.rejectCodes && codes.length) return resp(400, { error: { message: 'Invalid language code', status: 'INVALID_ARGUMENT' } });
      if (typeof cfg.transcribeFn === 'function') return cfg.transcribeFn(calls.interactions, ib, calls);
      if (cfg.transcribe === 'fail') return resp(500, { error: { message: 'boom' } });
      if (cfg.transcribe === 'empty') return resp(200, { id: 'i1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: '', annotations: [] }] }] });
      const ann = (cfg.words || []).map(w => Object.assign({ type: 'word_info' }, w));
      return resp(200, { id: 'i1', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'x', annotations: ann }] }] });
    }
    if (init.method === 'DELETE') { calls.del++; return resp(200, {}); }
    calls.other++; return resp(404, {});
  };
  fn.calls = calls;
  return fn;
}
function memStore() {
  const recs = {};
  return {
    recs,
    async saveLessonAudio(jobId, blob, meta) { recs[jobId] = Object.assign(recs[jobId] || { jobId }, meta, { audioBlob: blob }); },
    async saveLessonAudioMeta(jobId, meta) { recs[jobId] = Object.assign(recs[jobId] || { jobId }, meta); },
    async getAudio(jobId) { return recs[jobId] || null; },
  };
}
function gem(fetchFn, extra) {
  return Core.createGemini(Object.assign({ fetch: fetchFn, getKeys: () => ['AIzaTESTKEY000000000000'], models: ['m'], ttsModels: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'], ttsVoices: ['Kore'], sleep: async () => {} }, extra || {}));
}
function deps(fetchFn, store, logs) { return { ui: { step() {}, lessonAudio() {} }, store, fetch: fetchFn, sleep: async () => {}, log: m => logs && logs.push(m) }; }

test('script: nhiều scene, không đọc trùng dialogue[] gốc, đúng thứ tự, không còn lời đọc Lộ trình', () => {
  const sc = Core.buildLessonAudioScript(lessonFull());
  const ids = sc.segments.map(s => s.id);
  assert.deepStrictEqual(ids, ['ctx-s1', 'dlg-s1-l1', 'dlg-s1-l2', 'ctx-s2', 'dlg-s2-l1', 'dlg-s2-l3']);
  assert.strictEqual(sc.segments.filter(s => s.type === 'dialogue_line').length, 4);
  sc.segments.forEach((s, i) => assert.strictEqual(s.sequence, i + 1));
  assert.strictEqual(sc.version, 3);
  const l = sc.segments.find(s => s.id === 'dlg-s2-l3');
  assert.strictEqual(l.line_index, 2); assert.strictEqual(l.situation_index, 1); assert.strictEqual(l.speaker, 'Waiter');
  assert.strictEqual(l.source_path, 'situations[1].dialogue[2]');
  assert.strictEqual(sc.segments.find(s => s.id === 'ctx-s2').language, 'en-US');
  assert.ok(!/guide_|dialogue_line|dlg-|Waiter:/.test(sc.ttsText), 'không đọc nhãn kỹ thuật / tên người nói');
  assert.ok(!sc.ttsText.includes('Bước 1') && !sc.segments.some(s => s.section_id === 'guide'), 'không đọc giới thiệu / các bước / lời dặn / thử thách');
});
test('script: bài chỉ có dialogue[] gốc', () => {
  const sc = Core.buildLessonAudioScript(lessonRootOnly());
  const d = sc.segments.filter(s => s.type === 'dialogue_line');
  assert.deepStrictEqual(d.map(s => s.id), ['dlg-root-l1', 'dlg-root-l2']);
  assert.strictEqual(d[0].source_path, 'dialogue[0]');
  assert.ok(!sc.segments.some(s => /^guide/.test(s.type)), 'không có lời Lộ trình tự soạn');
});
test('script: situations rỗng thì dùng dialogue[] gốc', () => {
  const L = lessonRootOnly(); L.situations = [{ title: 'x', dialogue: [] }];
  assert.strictEqual(Core.buildLessonAudioScript(L).segments.filter(s => s.type === 'dialogue_line').length, 2);
});
test('script: Lộ trình dài hay ngắn không đổi audio', () => {
  const A = lessonFull(), B = lessonFull(); B.study_guide_vi = { hook: 'Chỉ có hook.' }; delete B.introduction_vi;
  assert.deepStrictEqual(Core.buildLessonAudioScript(A).segments.map(s => s.id), Core.buildLessonAudioScript(B).segments.map(s => s.id));
  assert.strictEqual(Core.buildLessonAudioScript(A).charCount, Core.buildLessonAudioScript(B).charCount);
});
test('script: chỉ có Lộ trình, không có hội thoại → không có gì để đọc, không gọi TTS', () => {
  const sc = Core.buildLessonAudioScript({ title: 'G', introduction_vi: 'Chào bạn.', study_guide_vi: { hook: 'Xin chào.', speaking_coach: 'Nói đi.' } });
  assert.strictEqual(sc.segments.length, 0); assert.strictEqual(Core.preflightSingleTts(sc).code, 'empty_script');
});
test('script: ID ổn định giữa hai lần build', () => {
  assert.deepStrictEqual(Core.buildLessonAudioScript(lessonFull()), Core.buildLessonAudioScript(lessonFull()));
});

const W = { character_id: 'w1', name: 'Waiter', gender: 'male', personality: 'polite, busy', speaking_style: 'quick, polite' };
const Y = { character_id: 'y1', name: 'You', gender: 'female', personality: 'hungry, friendly', speaking_style: 'warm, relaxed' };
function person(cid, name, gender, style) { return { character_id: cid, name: name, gender: gender, personality: style, speaking_style: style }; }
function lessonOf(pairs, extra) {
  const chars = [];
  pairs.forEach(p => p.forEach(c => { if (!chars.includes(c)) chars.push(c); }));
  const sits = pairs.map((p, i) => ({ title: 'S' + (i + 1), context_vi: 'Tình huống ' + (i + 1) + '.', dialogue: [
    { character_id: p[0].character_id, speaker: p[0].name, gender: p[0].gender, emotion: 'calm', delivery: 'clear', text: 'Hello, I am ' + p[0].name + '.' },
    { character_id: p[1].character_id, speaker: p[1].name, gender: p[1].gender, emotion: 'happy', text: 'Nice to meet you, ' + p[0].name + '.' }] }));
  return Object.assign({ title: 'L', support_lang: 'vi', introduction_vi: 'Chào bạn.', study_guide_vi: { hook: 'Mở đầu.', steps: [{ title: 'Nghe', action: 'Nghe một lượt' }], speaking_coach: 'Nói chậm.', challenge: 'Tự nói lại' },
    characters: chars, situations: sits, dialogue: sits.flatMap(s => s.dialogue) }, extra || {});
}
const TOM = person('c1', 'Tom', 'male', 'measured pace, polite'), ANNA = person('c2', 'Anna', 'female', 'gentle, warm'), DAVID = person('c3', 'David', 'male', 'energetic, expressive');
const LISA = person('c4', 'Lisa', 'female', 'confident, direct'), JAMES = person('c5', 'James', 'male', 'relaxed, informal'), EMMA = person('c6', 'Emma', 'female', 'hesitant, slower');
const PROFILE = { male_voice_id: 'Charon', female_voice_id: 'Kore', male_voice_gender: 'male', female_voice_gender: 'female', catalog_version: Core.VOICE_CATALOG_VERSION, catalog_source: 'registry', selected_at: 1 };
const chanOf = sc => { const o = {}; sc.segments.filter(s => s.type === 'dialogue_line').forEach(s => { (o[s.speaker] = o[s.speaker] || new Set()).add(s.channel); }); return Object.fromEntries(Object.entries(o).map(([k, v]) => [k, [...v].join()])); };

test('TTS 2 giọng: mỗi giọng đọc riêng 1 request một-người-nói, ghép lại đúng thứ tự hội thoại', async () => {
  const f = makeFetch({}), g = gem(f);
  const sc = Core.buildLessonAudioScript(lessonFull());
  const a = await Core.createSingleLessonAudio(g, sc, { jobId: 'j1', profile: PROFILE });
  assert.strictEqual(f.calls.tts, 2); assert.strictEqual(a.httpRequestCount, 2); assert.strictEqual(a.voiceSplit, 'ok');
  assert.strictEqual(a.mime, 'audio/wav');
  const bySpeaker = ['S1', 'S2'].map(ch => sc.segments.filter(s => s.channel === ch));
  f.calls.ttsBodies.forEach((body, n) => {
    const parts = body.contents[0].parts, lines = bySpeaker[n];
    assert.deepStrictEqual(body.generationConfig.speechConfig, { voiceConfig: { voice: n ? 'Kore' : 'Charon' } }, 'request một người nói, không multi-speaker');
    assert.strictEqual(parts.length, lines.length);
    parts.forEach((p, i) => {
      assert.strictEqual(p.text, lines[i].text + (i < lines.length - 1 ? ' <long pause>' : ''), 'đúng lời của đúng giới, ngăn nhau bằng <long pause>');
      assert.deepStrictEqual(p.speech_metadata, { style: lines[i].style });
    });
  });
  assert.ok(sc.segments.filter(s => s.speaker === 'Waiter').every(s => s.channel === 'S1') && sc.segments.filter(s => s.speaker === 'You').every(s => s.channel === 'S2'));
  assert.ok(sc.segments.filter(s => s.type !== 'dialogue_line').every(s => s.channel === 'S2'), 'cô Lily (mặc định) dẫn bài bằng kênh nữ');
  assert.ok(!JSON.stringify(f.calls.ttsBodies).includes('TTS the following'), 'không còn ghi chú đạo diễn trong lời đọc');
  const clips = clipsOf(a.bytes);
  assert.strictEqual(clips.length, sc.segments.length, 'đủ từng đoạn');
  clips.forEach(([x, y], i) => {
    const want = sc.segments[i].gender;
    assert.ok(Math.abs(loudness(a.bytes, x, y) - AMP[want]) < 100, 'đoạn ' + i + ' phải là giọng ' + want);
    assert.ok(Math.abs((y - x) - (0.2 + sc.segments[i].text.length / 14)) < 0.25, 'đoạn ' + i + ' đúng câu');
  });
  assert.strictEqual(a.speakers, 2); assert.strictEqual(a.mode, 'multi');
  assert.strictEqual(g.state.ttsHttpCount.j1, 2);
});
test('TTS 2 giọng: câu có quãng ngắt bên trong vẫn cắt đúng theo <long pause>', async () => {
  const f = makeFetch({ innerPause: true }), sc = Core.buildLessonAudioScript(lessonOf([[TOM, ANNA], [DAVID, LISA], [JAMES, EMMA]]), 'lily');
  const a = await Core.createSingleLessonAudio(gem(f), sc, { profile: PROFILE });
  assert.strictEqual(a.voiceSplit, 'ok'); assert.strictEqual(f.calls.tts, 2);
  let at = 0;
  sc.segments.forEach((x, n) => {
    while (loudness(a.bytes, at, at + 0.02) <= 500) at += 0.02;
    assert.ok(Math.abs(loudness(a.bytes, at + 0.02, at + 0.1) - AMP[x.gender]) < 100, 'đoạn ' + n + ' sai giọng');
    at += x.text.length / 14 + 0.6 + 0.3;
  });
});
test('TTS 2 giọng: không tách được câu (không có quãng lặng) → đọc chung một lượt, có đánh dấu', async () => {
  const f = makeFetch({ continuous: true, seconds: 20 }), sc = Core.buildLessonAudioScript(lessonFull());
  const a = await Core.createSingleLessonAudio(gem(f), sc, { profile: PROFILE });
  assert.strictEqual(a.voiceSplit, 'fallback'); assert.strictEqual(f.calls.tts, 2); assert.strictEqual(a.httpRequestCount, 2);
  assert.ok(Math.abs(a.seconds - 20) < 0.01);
  const body = f.calls.ttsBodies[1], parts = body.contents[0].parts, sp = body.generationConfig.speechConfig;
  assert.strictEqual(parts.length, sc.segments.length, 'toàn bộ script trong 1 payload, mỗi đoạn một part');
  parts.forEach((p, i) => {
    assert.strictEqual(p.text, sc.segments[i].text, 'lời đọc nguyên văn, không nhãn S1:/S2:');
    assert.deepStrictEqual(p.speech_metadata, { speaker: sc.segments[i].channel, style: sc.segments[i].style });
  });
  assert.ok(!('languageCode' in sp), 'không ép languageCode cho script Việt–Anh');
  assert.deepStrictEqual(sp.multiSpeakerVoiceConfig.speakerVoiceConfigs, [
    { speaker: 'S1', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Charon' } } }, { speaker: 'S2', voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Kore' } } }]);
});
test('Test 1: 6 nhân vật / 3 tình huống → đúng 2 giọng toàn bài', () => {
  const sc = Core.buildLessonAudioScript(lessonOf([[TOM, ANNA], [DAVID, LISA], [JAMES, EMMA]]), 'lily');
  assert.deepStrictEqual(sc.character_errors, []);
  assert.deepStrictEqual(chanOf(sc), { Tom: 'S1', Anna: 'S2', David: 'S1', Lisa: 'S2', James: 'S1', Emma: 'S2' });
  const p = Core.voicePlan(sc, PROFILE);
  assert.strictEqual(p.voice_identities, 2); assert.strictEqual(p.mode, 'multi');
  assert.deepStrictEqual(p.speakers.map(x => x.voice), ['Charon', 'Kore']);
});
test('Test 2: hai nam / hai nữ trong một tình huống → cùng kênh theo giới', () => {
  const sc = Core.buildLessonAudioScript(lessonOf([[TOM, DAVID], [ANNA, LISA]]));
  assert.deepStrictEqual(chanOf(sc), { Tom: 'S1', David: 'S1', Anna: 'S2', Lisa: 'S2' });
  assert.strictEqual(Core.voicePlan(sc, PROFILE).voice_identities, 2);
});
test('Test 3 / 4: chỉ nam + thầy Leo → 1 giọng nam; chỉ nữ + cô Lily → 1 giọng nữ', async () => {
  const pm = Core.voicePlan(Core.buildLessonAudioScript(lessonOf([[TOM, DAVID], [JAMES, TOM]]), 'leo'), PROFILE);
  assert.strictEqual(pm.mode, 'single'); assert.strictEqual(pm.voice, 'Charon'); assert.strictEqual(pm.voice_identities, 1);
  const f = makeFetch({}), g = gem(f);
  await g.synthesizeOnce(pm, {});
  const b = f.calls.ttsBodies[0];
  assert.deepStrictEqual(b.generationConfig.speechConfig, { voiceConfig: { voice: 'Charon' } });
  assert.ok(b.contents[0].parts.every(p => p.speech_metadata && !('speaker' in p.speech_metadata) && p.speech_metadata.style));
  const pf = Core.voicePlan(Core.buildLessonAudioScript(lessonOf([[ANNA, LISA], [EMMA, ANNA]]), 'lily'), PROFILE);
  assert.strictEqual(pf.mode, 'single'); assert.strictEqual(pf.voice, 'Kore');
  assert.strictEqual(Core.voicePlan(Core.buildLessonAudioScript(lessonOf([[ANNA, LISA]]), 'leo'), PROFILE).voice_identities, 2, 'toàn nữ nhưng thầy Leo dẫn → bật giọng nam');
});
test('Test 5 / 6: cô Lily / thầy Leo dẫn bài theo cấu hình giáo viên thật, không dùng giọng teacher.voice cũ', () => {
  const L = lessonOf([[TOM, ANNA]]);
  const nar = sc => [...new Set(sc.segments.filter(s => s.type !== 'dialogue_line').map(s => s.channel))].join();
  assert.strictEqual(nar(Core.buildLessonAudioScript(L, 'lily')), 'S2');
  globalThis.AppWebView = { teacher: { get: () => ({ id: 'leo', gender: 'female', voice: 'Puck' }) } };
  try {
    const sc = Core.buildLessonAudioScript(L);
    assert.strictEqual(nar(sc), 'S1'); assert.deepStrictEqual(sc.teacher, { id: 'leo', gender: 'male' });
    assert.ok(!JSON.stringify(Core.voicePlan(sc, PROFILE)).includes('Puck'), 'giọng teacher.voice không ghi đè cặp giọng đã chọn');
  } finally { delete globalThis.AppWebView; }
});
test('Test 7: danh mục giọng (server) + chọn ngẫu nhiên bằng crypto', () => {
  const cat = { version: 'v', source: 'network', male: ['Puck', 'Kore', 'Bogus', 'Orus'], female: ['Kore', 'Aoede', 'Puck'] };
  assert.deepStrictEqual(Core.catalogPools(cat), { male: ['Puck', 'Orus'], female: ['Kore', 'Aoede'] }, 'chỉ nhận giọng đúng giới, có trong danh sách multi-speaker');
  assert.strictEqual(Core.catalogPools(null).male.length, 16); assert.strictEqual(Core.catalogPools(null).female.length, 14);
  const picks = Array.from({ length: 30 }, () => Core.selectVoicePair(cat));
  assert.ok(new Set(picks.map(p => p.male_voice_id + '|' + p.female_voice_id)).size > 1, 'nhiều bài có thể nhận cặp khác nhau');
  assert.ok(picks.every(p => ['Puck', 'Orus'].includes(p.male_voice_id) && ['Kore', 'Aoede'].includes(p.female_voice_id) && p.catalog_version === 'v' && p.selected_at));
  assert.ok(!Core.validVoiceProfile(Object.assign({}, PROFILE, { male_voice_id: 'Kore' })) && !Core.validVoiceProfile(Object.assign({}, PROFILE, { female_voice_id: 'NovaX' })));
  assert.throws(() => Core.selectVoicePair({ male: ['Puck'], female: [] }), e => e.kind === 'no_voice');
  const sc = Core.buildLessonAudioScript(lessonOf([[TOM, ANNA], [DAVID, LISA]])), p = Core.voicePlan(sc, PROFILE);
  assert.deepStrictEqual([...new Set(p.turns.map(t => t.speaker))].sort(), ['S1', 'S2'], 'trong một bài: chỉ 2 kênh cố định');
});
test('Test 8: lưu cặp giọng, thử lại dùng lại cặp cũ, tạo lại có chủ đích chọn cặp mới, lỗi không ghi đè audio', async () => {
  const L = lessonOf([[TOM, ANNA], [DAVID, LISA]]), st = memStore(), cat = { version: 'v', source: 'network', male: ['Puck', 'Orus', 'Charon'], female: ['Kore', 'Aoede', 'Leda'] };
  const f1 = makeFetch({ tts: 500 });
  await Core.makeLessonAudio(deps(f1, st), 'vp', L, gem(f1, { ttsVoiceCatalog: cat }), {});
  const pend = st.recs.vp.pendingVoiceProfile;
  assert.ok(pend && !st.recs.vp.audioBlob && st.recs.vp.ttsStatus === 'failed', 'lỗi lần đầu: lưu cặp giọng chờ thử lại, không có audio');
  const f2 = makeFetch({ seconds: 5, transcribe: 'fail' });
  await Core.makeLessonAudio(deps(f2, st), 'vp', L, gem(f2, { ttsVoiceCatalog: cat }), {});
  const used = f2.calls.ttsBodies.slice(0, 2).map(b => b.generationConfig.speechConfig.voiceConfig.voice);
  const rec = st.recs.vp;
  assert.deepStrictEqual(used, [pend.male_voice_id, pend.female_voice_id], 'thử lại dùng lại đúng cặp');
  assert.ok(rec.ttsRetry === true && rec.pendingVoiceProfile === null && rec.voiceProfile.male_voice_id === pend.male_voice_id && rec.voiceProfile.tts_model === 'gemini-3.8-flash-tts');
  assert.deepStrictEqual(rec.channelMap, { c1: 'S1', c2: 'S2', c3: 'S1', c4: 'S2' }); assert.strictEqual(rec.characterRegistry.length, 4);
  const oldBlob = rec.audioBlob;
  const f3 = makeFetch({ seconds: 5, transcribe: 'fail' });
  await Core.makeLessonAudio(deps(f3, st), 'vp', L, gem(f3, { ttsVoiceCatalog: cat }), { manual: true });
  assert.ok(st.recs.vp.ttsRetry === false && st.recs.vp.voiceProfile.selected_at >= pend.selected_at, 'tạo lại có chủ đích: chọn cặp mới');
  const kept = st.recs.vp.audioBlob, keptProfile = st.recs.vp.voiceProfile;
  const f4 = makeFetch({ tts: 400 });
  const r4 = await Core.makeLessonAudio(deps(f4, st), 'vp', L, gem(f4, { ttsVoiceCatalog: cat }), { manual: true });
  assert.ok(r4.tts === 'fail' && f4.calls.tts === 1 && st.recs.vp.audioBlob === kept && st.recs.vp.ttsStatus === 'ok' && st.recs.vp.lastTtsStatus === 'failed'
    && st.recs.vp.voiceProfile === keptProfile && kept !== oldBlob, 'tạo lại lỗi: giữ audio + cặp giọng cũ, chỉ ghi lastTtsStatus');
  const s1 = Core.buildLessonAudioScript(L), s2 = Core.buildLessonAudioScript(L);
  assert.deepStrictEqual(s1, s2); assert.ok(!JSON.stringify(s1).includes('voice_id'), 'dựng script/phát lại không chọn giọng');
});
test('Test 9 / 10: xung đột giới tính, thiếu danh tính → dừng trước TTS, không đoán A/B', async () => {
  const L = lessonOf([[TOM, ANNA], [DAVID, LISA]]);
  Object.assign(L.situations[1].dialogue[0], { character_id: 'c1', speaker: 'Tom', gender: 'female' });
  assert.ok(Core.characterRegistry(L).errors.some(e => e.startsWith('gender_conflict:c1')));
  const f = makeFetch({});
  await assert.rejects(Core.createSingleLessonAudio(gem(f), Core.buildLessonAudioScript(L), { profile: PROFILE }), e => e.kind === 'bad_characters' && e.ttsInfo.httpRequestCount === 0);
  const R = { title: 'R', dialogue: [{ speaker: 'Sam', text: 'Hello there.' }, { speaker: 'Kim', text: 'Hi!' }] };
  assert.deepStrictEqual(Core.characterRegistry(R).errors, ['missing_gender:Sam', 'missing_gender:Kim']);
  assert.ok(Core.buildLessonAudioScript(R).segments.filter(s => s.type === 'dialogue_line').every(s => s.channel === '' && s.gender === ''), 'không gán kênh tùy tiện');
  await assert.rejects(Core.createSingleLessonAudio(gem(f), Core.buildLessonAudioScript({ situations: [{ dialogue: [{ text: 'x', gender: 'male' }, { speaker: 'Ann', gender: 'female', text: 'y' }] }] }), { profile: PROFILE }), e => e.kind === 'bad_characters');
  assert.strictEqual(f.calls.tts, 0);
  assert.deepStrictEqual(Core.characterRegistry({ situations: [{ dialogue: [{ speaker: 'Anna', gender: 'male', text: 'a' }, { speaker: 'Tom', gender: 'female', text: 'b' }] }] }).warnings, ['name_gender_mismatch:Anna', 'name_gender_mismatch:Tom'], 'tên khác giới: có cảnh báo');
  const swapped = { situations: [{ dialogue: [{ speaker: 'Tom', gender: 'female', text: 'a' }, { speaker: 'Minh Anh', gender: 'female', text: 'b' }, { speaker: 'Tom', gender: 'female', text: 'c' }] }] };
  assert.deepStrictEqual(Core.characterRegistry(swapped).characters.map(c => c.gender + c.voice_channel), ['maleS1', 'femaleS2'], 'tên rõ giới thắng gender ghi ngược, tên chung giới giữ nguyên');
  assert.deepStrictEqual(Core.characterRegistry(swapped).errors, []);
});
test('Test 11: cá tính khác nhau, cùng giọng nam; style không bị đọc', () => {
  const sc = Core.buildLessonAudioScript(lessonOf([[TOM, DAVID]]));
  const st = n => [...new Set(sc.segments.filter(s => s.speaker === n).map(s => s.style))];
  assert.ok(st('Tom').every(x => x.includes('measured pace')) && st('David').every(x => x.includes('energetic')));
  assert.deepStrictEqual(chanOf(sc), { Tom: 'S1', David: 'S1' });
  assert.ok(!sc.ttsText.includes('measured') && !sc.ttsText.includes('energetic'));
});
test('biểu cảm: emotion + delivery thành style theo lượt, không vào ttsText', () => {
  const L = lessonFull();
  L.situations[0].dialogue[0].emotion = 'Cheerful!'; L.situations[0].dialogue[0].delivery = 'warmly, with a smile [laughs] 123';
  L.situations[0].dialogue[1].emotion = 'hungry';
  const sc = Core.buildLessonAudioScript(L);
  const l1 = sc.segments.find(s => s.id === 'dlg-s1-l1'), l2 = sc.segments.find(s => s.id === 'dlg-s1-l2');
  assert.strictEqual(l1.cue, 'cheerful, warmly, with a smile laughs'); assert.strictEqual(l2.cue, 'hungry');
  assert.strictEqual(l1.style, 'cheerful, warmly, with a smile laughs, quick, polite'); assert.strictEqual(l2.style, 'hungry, warm, relaxed');
  assert.ok(!sc.ttsText.includes('cheerful') && !sc.ttsText.includes('['), 'ttsText chỉ có lời thoại');
});
test('biểu cảm: emotion trùng trong delivery không lặp, quá dài thì cắt theo từ', () => {
  assert.strictEqual(Core.lineCue({ emotion: 'nervous', delivery: 'nervous, speaking fast' }), 'nervous, speaking fast');
  assert.strictEqual(Core.lineCue({ emotion: 'happy', delivery: '' }), 'happy');
  const long = Core.cueText('very very very very very very very very very very long');
  assert.ok(long.length <= 48 && !/ $/.test(long));
});
test('chỉ có lời dẫn của giáo viên: một giọng theo giới giáo viên', () => {
  const sc = Core.buildLessonAudioScript(lessonFull(), 'lily');
  const only = Object.assign({}, sc, { segments: sc.segments.filter(s => s.type === 'dialogue_context') });
  assert.ok(only.segments.length >= 1);
  const p = Core.voicePlan(only, PROFILE);
  assert.strictEqual(p.mode, 'single'); assert.strictEqual(p.voice, 'Kore');
});
test('Test 14: HTTP 400 với nhiều giọng → không lùi về 1 giọng, không thử dạng khác, 1 request', async () => {
  const f = makeFetch({ tts: 400 });
  await assert.rejects(Core.createSingleLessonAudio(gem(f), Core.buildLessonAudioScript(lessonFull()), { profile: PROFILE }), e => e.ttsStatus === 'failed' && e.ttsInfo.httpRequestCount === 1);
  assert.strictEqual(f.calls.tts, 1);
});
test('model TTS cũ (không có speech_metadata theo lượt): báo lỗi, 0 request', async () => {
  const f = makeFetch({});
  await assert.rejects(Core.createSingleLessonAudio(gem(f, { ttsModels: ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'] }), Core.buildLessonAudioScript(lessonFull()), { profile: PROFILE }),
    e => e.kind === 'no_speech_model' && e.ttsInfo.httpRequestCount === 0);
  assert.strictEqual(f.calls.tts, 0);
  assert.ok(Core.isSpeechMetadataModel('gemini-3.8-flash-lite-tts') && Core.isSpeechMetadataModel('gemini-4-flash-tts') && !Core.isSpeechMetadataModel('gemini-3.1-flash-tts-preview'));
});
test('TTS script rất dài (> ngưỡng cũ 2800 ký tự) mỗi giọng 1 request, không chunk', async () => {
  const L = lessonFull(); for (let i = 0; i < 60; i++) L.situations[0].dialogue.push({ character_id: 'y1', speaker: 'You', gender: 'female', text: 'This is a fairly long practice sentence number ' + i + ' for the test.' });
  const sc = Core.buildLessonAudioScript(L); assert.ok(sc.charCount > 2800);
  const f = makeFetch({}); await Core.createSingleLessonAudio(gem(f), sc, { profile: PROFILE });
  assert.strictEqual(f.calls.tts, 2);
});
test('Test 17: vượt giới hạn → rút gọn lời dẫn bối cảnh trước; vẫn vượt thì dừng trước khi gửi (0 request)', async () => {
  const f = makeFetch({}), g = gem(f, { limits: { single_tts_max_chars: 100 } });
  const sc = Core.fitScript(Core.buildLessonAudioScript(lessonFull()), g.limits);
  assert.deepStrictEqual(sc.condensed, ['ctx-s2', 'ctx-s1']);
  assert.strictEqual(sc.segments.filter(s => s.type === 'dialogue_line').length, 4, 'giữ đủ hội thoại');
  await assert.rejects(Core.createSingleLessonAudio(g, sc, { profile: PROFILE }), e => e.kind === 'too_long' && e.ttsInfo.httpRequestCount === 0);
  const g2 = gem(f, { limits: { tts_input_token_limit: 40 } });
  await assert.rejects(Core.createSingleLessonAudio(g2, Core.buildLessonAudioScript(lessonFull()), { profile: PROFILE }), e => e.kind === 'too_long');
  assert.strictEqual(f.calls.tts, 0);
});
for (const [label, cfg, status] of [['HTTP 500', 500, 'failed'], ['HTTP 503', 503, 'failed'], ['HTTP 429', 429, 'failed'], ['timeout', 'timeout', 'unknown'], ['mất mạng', 'network', 'unknown']]) {
  test('TTS lỗi ' + label + ': không retry, đúng 1 request, status=' + status, async () => {
    const f = makeFetch({ tts: cfg }), g = gem(f);
    await assert.rejects(Core.createSingleLessonAudio(g, Core.buildLessonAudioScript(lessonFull()), { profile: PROFILE }), e => e.ttsStatus === status && e.ttsInfo.httpRequestCount === 1);
    assert.strictEqual(f.calls.tts, 1);
  });
}
test('legacy synthesize() vẫn còn cho tính năng cũ (chunking chỉ ở đường cũ)', () => {
  assert.strictEqual(typeof gem(makeFetch({})).synthesize, 'function');
  assert.ok(Core.splitForTts('a\n'.repeat(5000), 2800).length > 1);
});

test('Transcribe: body đúng model/VERBATIM/word timestamps, không ép language_codes', () => {
  const b = Core.transcribeBody('gemini-3.5-transcribe', 'u', 'audio/wav', {});
  assert.strictEqual(b.model, 'gemini-3.5-transcribe');
  assert.deepStrictEqual(b.generation_config.transcription_config, { mode: { type: 'verbatim', timestamp_granularities: ['word'] } });
  assert.deepStrictEqual(b.input[0], { type: 'audio', uri: 'u', mime_type: 'audio/wav' });
});
test('offsetMs: "0.100s", số giây, {seconds,nanos}', () => {
  assert.strictEqual(Core.offsetMs('0.100s'), 100); assert.strictEqual(Core.offsetMs('12.5s'), 12500); assert.strictEqual(Core.offsetMs(1.25), 1250);
  assert.strictEqual(Core.offsetMs({ seconds: '2', nanos: 500000000 }), 2500); assert.ok(isNaN(Core.offsetMs('abc')));
});
function alignWith(mutate, durExtra) {
  const sc = Core.buildLessonAudioScript(lessonFull()), fw = fakeWords(sc, { mutate });
  const words = Core.parseTranscribeWords({ steps: [{ content: [{ text: 'x', annotations: fw.words.map(w => Object.assign({ type: 'word_info' }, w)) }] }] }).words;
  return { sc, al: Core.alignLessonTimeline(sc.segments, words, fw.end + (durExtra || 0)), dur: fw.end + (durExtra || 0) };
}
function checkInvariants(al, dur) {
  let prev = -1;
  al.segments.forEach(s => {
    if (s.timing_status === 'unmatched') { assert.strictEqual(s.start_ms, null); assert.strictEqual(s.end_ms, null); return; }
    assert.ok(s.start_ms >= 0 && s.start_ms < s.end_ms && s.end_ms <= dur, 'trong duration: ' + JSON.stringify(s));
    if (s.timing_status === 'matched' || s.timing_status === 'estimated') { assert.ok(s.start_ms >= prev - 1, 'không đảo thứ tự ' + s.id); prev = s.end_ms; }
  });
}
test('align: khớp chính xác -> mọi đoạn matched, thời gian hợp lệ', () => {
  const { al, dur } = alignWith(); assert.strictEqual(al.status, 'ok'); assert.strictEqual(al.summary.matched, al.segments.length); checkInvariants(al, dur);
});
test('align: dấu câu khác + contractions (I\'m -> I am, it\'s -> it is, 12 -> twelve)', () => {
  const { al, dur } = alignWith((seg, ws) => ws.join(' ').replace(/I'm/g, 'I am').replace(/it's/g, 'it is').replace(/12/g, 'twelve').replace(/[.,?!]/g, '').split(' '));
  assert.strictEqual(al.status, 'ok'); checkInvariants(al, dur);
});
test('align: thiếu từ / nhận sai vài từ -> vẫn matched hoặc low_confidence, không bịa', () => {
  const { al, dur } = alignWith((seg, ws) => seg.id === 'dlg-s1-l2' ? ws.slice(0, 2) : seg.id === 'guide-coach' ? ws.map(w => w + 'x') : ws);
  const l2 = al.segments.find(s => s.id === 'dlg-s1-l2'); assert.ok(['matched', 'low_confidence', 'unmatched'].includes(l2.timing_status));
  assert.ok(al.segments.find(s => s.id === 'dlg-s2-l3').timing_status === 'matched'); checkInvariants(al, dur);
});
test('align: đoạn bị bỏ hẳn trong audio -> unmatched, start/end = null', () => {
  const { al, dur } = alignWith((seg, ws) => seg.id === 'dlg-s2-l1' ? [] : ws);
  const s = al.segments.find(x => x.id === 'dlg-s2-l1'); assert.notStrictEqual(s.timing_status, 'matched', 'không được phát');
  assert.ok(!Core.segmentPlayable(s, dur));
  assert.strictEqual(al.status, 'partial'); checkInvariants(al, dur);
});
test('align: từ lặp (filler / nói lắp) không làm lệch đoạn sau', () => {
  const { al, dur } = alignWith((seg, ws) => seg.id === 'dlg-s1-l1' ? ['um', 'Good', 'Good', 'evening.'].concat(ws.slice(2)) : ws);
  assert.strictEqual(al.segments.find(s => s.id === 'dlg-s1-l2').timing_status, 'matched'); checkInvariants(al, dur);
});
test('align: Việt–Anh, Transcribe trả thiếu dấu tiếng Việt vẫn khớp', () => {
  const fold = w => w.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd');
  const { al, dur } = alignWith((seg, ws) => seg.language === 'vi-VN' ? ws.map(fold) : ws);
  assert.strictEqual(al.status, 'ok'); checkInvariants(al, dur);
});
test('align: timestamp rỗng -> failed, không có thời gian bịa', () => {
  const sc = Core.buildLessonAudioScript(lessonFull()), al = Core.alignLessonTimeline(sc.segments, [], 60000);
  assert.strictEqual(al.status, 'failed'); al.segments.forEach(s => { assert.strictEqual(s.start_ms, null); assert.strictEqual(s.timing_status, 'unmatched'); });
});
test('align: duration audio ngắn hơn timestamp -> cắt/loại, không vượt duration', () => {
  const sc = Core.buildLessonAudioScript(lessonFull()), fw = fakeWords(sc);
  const words = Core.parseTranscribeWords({ steps: [{ content: [{ annotations: fw.words.map(w => Object.assign({ type: 'word_info' }, w)) }] }] }).words;
  const dur = Math.round(fw.end / 2), al = Core.alignLessonTimeline(sc.segments, words, dur); checkInvariants(al, dur);
});
test('align: duration lỗi (0) -> dùng mốc từ cuối, đánh dấu duration_source=words', () => {
  const sc = Core.buildLessonAudioScript(lessonFull()), fw = fakeWords(sc);
  const words = Core.parseTranscribeWords({ steps: [{ content: [{ annotations: fw.words.map(w => Object.assign({ type: 'word_info' }, w)) }] }] }).words;
  const al = Core.alignLessonTimeline(sc.segments, words, 0); assert.strictEqual(al.summary.duration_source, 'words'); checkInvariants(al, al.summary.duration_ms);
});
test('segmentPlayable chỉ nhận matched/estimated + thời gian hợp lệ', () => {
  assert.ok(Core.segmentPlayable({ timing_status: 'matched', start_ms: 1, end_ms: 5 }, 10));
  assert.ok(Core.segmentPlayable({ timing_status: 'estimated', start_ms: 1, end_ms: 5 }, 10));
  assert.ok(!Core.segmentPlayable({ timing_status: 'unmatched', start_ms: null, end_ms: null }, 10));
  assert.ok(!Core.segmentPlayable({ timing_status: 'low_confidence', start_ms: 1, end_ms: 5 }, 10));
  assert.ok(!Core.segmentPlayable({ timing_status: 'matched', start_ms: 5, end_ms: 5 }, 10));
  assert.ok(!Core.segmentPlayable({ timing_status: 'matched', start_ms: 1, end_ms: 50 }, 10));
});

test('makeLessonAudio: TTS ok + Transcribe ok -> TTS=2 (mỗi giọng 1), Transcribe tính riêng, timeline lưu theo jobId', async () => {
  const L = lessonFull(), sc = Core.buildLessonAudioScript(L), fw = fakeWords(sc);
  const f = makeFetch({ seconds: fw.end / 1000 + 1, words: fw.words }), st = memStore(), logs = [];
  const r = await Core.makeLessonAudio(deps(f, st, logs), 'job1', L, gem(f), {});
  assert.strictEqual(f.calls.tts, 2, 'tts_http_request_count === 2');
  assert.strictEqual(r.httpRequestCount, 2); assert.strictEqual(r.tts, 'ok'); assert.strictEqual(r.transcribe, 'ok'); assert.strictEqual(r.alignment, 'ok');
  assert.strictEqual(f.calls.interactions, 1); assert.strictEqual(f.calls.uploadStart, 1);
  assert.strictEqual(f.calls.interactionBodies[0].model, 'gemini-3.5-transcribe');
  const rec = st.recs.job1; assert.ok(rec.audioBlob instanceof Blob); assert.strictEqual(rec.audioMime, 'audio/wav');
  assert.strictEqual(rec.ttsStatus, 'ok'); assert.strictEqual(rec.transcribeStatus, 'completed'); assert.strictEqual(rec.audioTimeline.segments.length, sc.segments.length);
  assert.strictEqual(rec.ttsHttpRequestCount, 2); assert.strictEqual(rec.ttsVoiceSplit, 'ok');
  assert.ok(logs.some(m => /tts_synthesis_requests=2 tts_status=ok tts_retry=0 mode=multi voice_split=ok voice_identities=2/.test(m)));
  assert.ok(logs.some(m => /upload_http=\d+ transcribe_http=1 alignment_ops=1 tts_http_request_count_in_sync=0/.test(m)), 'Transcribe/upload đếm riêng, không lẫn với TTS');
  assert.ok(!logs.some(m => /AIza/.test(m)), 'không log API key');
  assert.ok(!JSON.stringify(rec.audioTimeline).includes('AIza'));
  checkInvariants(rec.audioTimeline, rec.audioDurationMs);
});
test('makeLessonAudio: TTS ok + Transcribe lỗi -> audio vẫn lưu, timeline failed, TTS=2', async () => {
  const f = makeFetch({ seconds: 30, transcribe: 'fail' }), st = memStore();
  const r = await Core.makeLessonAudio(deps(f, st), 'job2', lessonFull(), gem(f), {});
  assert.strictEqual(r.tts, 'ok'); assert.strictEqual(r.transcribe, 'fail'); assert.strictEqual(f.calls.tts, 2);
  assert.ok(st.recs.job2.audioBlob); assert.strictEqual(st.recs.job2.transcribeStatus, 'failed'); assert.ok(st.recs.job2.audioTimeline.error);
});
test('makeLessonAudio: Files API bị chặn -> transcribe fail, không gọi thêm TTS', async () => {
  const f = makeFetch({ seconds: 30, uploadFail: true }), st = memStore();
  const r = await Core.makeLessonAudio(deps(f, st), 'job2b', lessonFull(), gem(f), {});
  assert.strictEqual(r.transcribe, 'fail'); assert.strictEqual(f.calls.tts, 2); assert.strictEqual(f.calls.interactions, 0);
});
test('makeLessonAudio: Transcribe trả rỗng -> no_timestamps, không bịa timeline', async () => {
  const f = makeFetch({ seconds: 30, transcribe: 'empty' }), st = memStore();
  const r = await Core.makeLessonAudio(deps(f, st), 'job2c', lessonFull(), gem(f), {});
  assert.strictEqual(r.transcribe, 'fail'); assert.strictEqual(st.recs.job2c.audioTimeline.segments.length, 0);
});
test('makeLessonAudio: TTS timeout -> status unknown, không tự gửi lại, không ghi đè audio cũ', async () => {
  const f = makeFetch({ tts: 'timeout' }), st = memStore(); st.recs.job3 = { jobId: 'job3', viBlob: new Blob(['old']), enBlob: new Blob(['old2']) };
  const r = await Core.makeLessonAudio(deps(f, st), 'job3', lessonFull(), gem(f), {});
  assert.strictEqual(r.tts, 'unknown'); assert.strictEqual(f.calls.tts, 1); assert.strictEqual(f.calls.interactions, 0);
  assert.strictEqual(st.recs.job3.ttsStatus, 'unknown'); assert.ok(st.recs.job3.viBlob && st.recs.job3.enBlob, 'không xóa viBlob/enBlob cũ');
});
test('retimeLessonAudio (Căn lại thời gian): 0 request TTS', async () => {
  const L = lessonFull(), sc = Core.buildLessonAudioScript(L), fw = fakeWords(sc);
  const f1 = makeFetch({ seconds: fw.end / 1000 + 1, transcribe: 'fail' }), st = memStore();
  await Core.makeLessonAudio(deps(f1, st), 'job4', L, gem(f1), {});
  const f2 = makeFetch({ words: fw.words });
  const r = await Core.retimeLessonAudio(deps(f2, st), 'job4', L, gem(f2));
  assert.strictEqual(f2.calls.tts, 0, 'retry Transcribe không gọi TTS'); assert.strictEqual(f2.calls.interactions, 1);
  assert.strictEqual(r.alignment, 'ok'); assert.strictEqual(st.recs.job4.audioTimeline.alignment_status, 'ok');
});
test('retimeLessonAudio khi không có file audio: báo lỗi, 0 request', async () => {
  const f = makeFetch({}), r = await Core.retimeLessonAudio(deps(f, memStore()), 'nope', lessonFull(), gem(f));
  assert.strictEqual(r.transcribe, 'fail'); assert.strictEqual(f.calls.tts + f.calls.interactions + f.calls.uploadStart, 0);
});
test('finishLesson: cả quy trình tạo bài chỉ 2 TTS POST (mỗi giọng 1)', async () => {
  const L = lessonFull(), sc = Core.buildLessonAudioScript(L), fw = fakeWords(sc);
  const f = makeFetch({ seconds: fw.end / 1000 + 1, words: fw.words }), st = memStore(); st.saveLesson = async () => {};
  const d = deps(f, st); d.api = { post: async () => { throw new Error('no image'); }, blob: async () => null };
  const res = await Core.finishLesson(d, 'job5', L, gem(f), null, null);
  assert.strictEqual(f.calls.tts, 2); assert.strictEqual(res.audio.main, 'ok'); assert.strictEqual(res.audio.ttsHttpRequestCount, 2); assert.strictEqual(res.audio.alignment, 'ok');
});

function lessonCheckin() {
  return {
    title: 'Airport check-in', level: 'A2', place: 'Changi Airport',
    introduction_vi: 'Bài học này giúp bạn tự tin làm thủ tục tại quầy check-in sân bay bằng tiếng Anh cơ bản.',
    study_guide_vi: { hook: 'Hãy tưởng tượng bạn đang đứng trước quầy check-in tại sân bay Changi.', steps: [{ title: 'Chào hỏi', action: "Nói rõ ràng câu: 'Good morning. Here is my passport.'" }, { title: 'Chọn ghế', action: "Yêu cầu ghế cửa sổ: 'Can I have a window seat, please?'" }], speaking_coach: 'Hãy nói chậm và rõ ràng.', challenge: 'Tự đóng vai hành khách mà không nhìn lời thoại' },
    situations: [
      { title: 'Hộ chiếu', context_vi: 'Bạn bước đến quầy và đưa hộ chiếu cho nhân viên.', dialogue: [{ speaker: 'Agent', text: 'Good morning. May I see your passport and ticket, please?' }, { speaker: 'You', text: 'Good morning. Here is my passport and ticket.' }, { speaker: 'Agent', text: 'Thank you. Where are you flying today?' }, { speaker: 'You', text: 'I am flying to Tokyo.' }] },
      { title: 'Hành lý', context_vi: 'Nhân viên hỏi về hành lý ký gửi của bạn.', dialogue: [{ speaker: 'Agent', text: 'Do you have any bags to check in?' }, { speaker: 'You', text: 'Yes, I have one suitcase.' }, { speaker: 'Agent', text: 'Please put it on the scale.' }, { speaker: 'You', text: 'Okay. Is it too heavy?' }] },
      { title: 'Chọn ghế', context_vi: 'Bạn muốn chọn chỗ ngồi gần cửa sổ.', dialogue: [{ speaker: 'Agent', text: 'Would you like a window or an aisle seat?' }, { speaker: 'You', text: 'Can I have a window seat, please?' }, { speaker: 'Agent', text: 'Of course. Here is your boarding pass.' }, { speaker: 'You', text: 'Thank you very much.' }, { speaker: 'Agent', text: 'Goodbye.' }] },
    ],
    vocabulary: [{ word: 'passport' }, { word: 'boarding pass' }, { word: 'aisle' }],
  };
}
function lcg(seed) { let x = seed >>> 0; return () => ((x = (x * 1664525 + 1013904223) >>> 0) / 4294967296); }
function speechSim(sc, o) {
  o = o || {}; const R = lcg(o.seed || 3), words = [], truth = [], spans = [];
  let t = 300;
  sc.segments.forEach(seg => {
    const ws = seg.text.split(/\s+/).filter(Boolean), isEn = seg.language === 'en-US', st = t, skip = o.skip === seg.id; let last = t;
    if (!skip) ws.forEach(w => {
      const syl = Math.max(1, (w.toLowerCase().match(/[aeiouyàáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹ]+/g) || []).length);
      const d = Math.round((isEn ? 250 : 190) * syl * (0.85 + R() * 0.3));
      spans.push([t, t + d]); last = t + d;
      if (!isEn || o.en === 'correct') words.push({ word: w, start_ms: t, end_ms: t + d });
      t += d + 20 + Math.round(R() * 30);
      if (/[.?!]$/.test(w)) t += 250 + Math.round(R() * 200); else if (/[,:;]$/.test(w)) t += 120;
    });
    if (!skip && isEn && o.en === 'translate') { const n = ws.length + 2; for (let k = 0; k < n; k++) words.push({ word: ['chào', 'buổi', 'sáng', 'cho', 'tôi', 'xem', 'hộ', 'chiếu'][k % 8], start_ms: Math.round(st + (last - st) * k / n), end_ms: Math.round(st + (last - st) * (k + 0.9) / n) }); }
    truth.push({ id: seg.id, lang: seg.language, s: st, e: last, skipped: skip });
    if (!skip) t += 450 + Math.round(R() * 450);
  });
  let dur = t + 300, sp = spans, wd = words;
  if (o.cutAt) { dur = o.cutAt; sp = spans.filter(x => x[0] < dur).map(x => [x[0], Math.min(x[1], dur)]); wd = words.filter(w => w.end_ms <= dur); }
  words.sort((a, b) => a.start_ms - b.start_ms);
  const rate = 16000, n = Math.round(rate * dur / 1000), pcm = new Int16Array(n);
  for (let i = 0; i < n; i++) pcm[i] = Math.round((R() - 0.5) * 10);
  sp.forEach(([s0, e0]) => {
    const a = Math.round(s0 * rate / 1000), b = Math.min(n, Math.round(e0 * rate / 1000)), f0 = 110 + R() * 90;
    for (let i = a; i < b; i++) { const tt = (i - a) / rate, env = Math.sin(Math.PI * (i - a) / (b - a)) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 4.5 * tt)); pcm[i] += Math.round(env * (Math.sin(2 * Math.PI * f0 * tt) * 6000 + (R() - 0.5) * 1200)); }
  });
  return { words: wd, truth, dur, wav: Core.pcmToWav([new Uint8Array(pcm.buffer)], rate, 1), allWords: words };
}
function wrongPlays(al, sim) {
  const bad = [];
  al.segments.forEach((x, k) => {
    if (!Core.segmentPlayable(x, sim.dur)) return;
    const tr = sim.truth[k];
    if (tr.skipped) { bad.push(x.id + ' (câu bị bỏ mà vẫn phát)'); return; }
    if (x.start_ms > tr.s + 300 || x.end_ms < tr.e - 300) bad.push(x.id + ' cắt mất lời');
    const nx = sim.truth.slice(k + 1).find(z => !z.skipped), pv = sim.truth.slice(0, k).reverse().find(z => !z.skipped);
    if ((nx && x.end_ms > nx.s + 50) || (pv && x.start_ms < pv.e - 50)) bad.push(x.id + ' lấn câu kề');
  });
  return bad;
}
function langCount(al, sc, lang) { let ok = 0, n = 0; al.segments.forEach((x, k) => { if (sc.segments[k].language !== lang) return; n++; if (Core.segmentPlayable(x, al.summary.duration_ms)) ok++; }); return ok + '/' + n; }

test('tái hiện lỗi: Transcribe không trả chữ tiếng Anh, không có PCM -> tiếng Anh KHÔNG được bịa thời gian', () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), sim = speechSim(sc, { en: 'missing' });
  const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur);
  assert.strictEqual(langCount(al, sc, 'en-US'), '0/13'); assert.strictEqual(langCount(al, sc, 'vi-VN'), '3/3');
  assert.strictEqual(al.status, 'partial'); checkInvariants(al, sim.dur);
});
test('sửa lỗi: Transcribe không trả chữ tiếng Anh + có PCM -> câu tiếng Anh căn theo khoảng lặng thật, đúng câu', () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin());
  for (const seed of [3, 5, 9]) {
    const sim = speechSim(sc, { en: 'missing', seed }), act = Core.audioActivity(sim.wav);
    assert.ok(act && act.source === 'audio' && act.speech.length > 20);
    const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur, { activity: act });
    assert.strictEqual(langCount(al, sc, 'en-US'), '13/13', 'seed ' + seed); assert.strictEqual(al.status, 'ok');
    assert.deepStrictEqual(wrongPlays(al, sim), [], 'seed ' + seed);
    assert.ok(al.segments.filter(x => x.timing_status === 'estimated').every(x => x.timing_method === 'gap_fill_audio'));
    assert.strictEqual(al.summary.by_language['en-US'].playable, 13); checkInvariants(al, sim.dur);
  }
});
test('sửa lỗi: Transcribe trả câu tiếng Anh dưới dạng tiếng Việt (dịch) -> vẫn căn đúng từng câu', () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), sim = speechSim(sc, { en: 'translate', seed: 4 });
  const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur, { activity: Core.audioActivity(sim.wav) });
  assert.strictEqual(langCount(al, sc, 'en-US'), '13/13'); assert.deepStrictEqual(wrongPlays(al, sim), []); checkInvariants(al, sim.dur);
});
test('khoảng lặng: TTS bỏ sót 1 câu tiếng Anh -> không gán lệch câu nào', () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin());
  for (const skip of ['dlg-s1-l2', 'dlg-s2-l3', 'dlg-s3-l2']) {
    const sim = speechSim(sc, { en: 'missing', skip, seed: 7 });
    const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur, { activity: Core.audioActivity(sim.wav) });
    assert.deepStrictEqual(wrongPlays(al, sim), [], 'bỏ ' + skip); checkInvariants(al, sim.dur);
    assert.ok(!Core.segmentPlayable(al.segments[sc.segments.findIndex(x => x.id === skip)], sim.dur));
  }
});
test('khoảng lặng: audio bị cắt cụt cuối bài -> đoạn không có trong audio không được phát', () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), full = speechSim(sc, { en: 'missing', seed: 2 });
  const cut = full.truth.find(x => x.id === 'dlg-s3-l2').s + 100, sim = speechSim(sc, { en: 'missing', seed: 2, cutAt: cut });
  const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur, { activity: Core.audioActivity(sim.wav) });
  ['dlg-s3-l3', 'dlg-s3-l4', 'dlg-s3-l5'].forEach(id => assert.ok(!Core.segmentPlayable(al.segments[sc.segments.findIndex(x => x.id === id)], sim.dur), id));
  assert.deepStrictEqual(wrongPlays(al, sim).filter(x => !/dlg-s3-l2/.test(x)), []); checkInvariants(al, sim.dur);
});
test('khớp chữ: hai đoạn kề cùng kết thúc bằng "the bill" -> không cướp từ của đoạn trước', () => {
  const sc = Core.buildLessonAudioScript(lessonFull()), fw = fakeWords(sc, { mutate: (seg, ws) => seg.id === 'dlg-s2-l1' ? [] : ws });
  const words = Core.parseTranscribeWords({ steps: [{ content: [{ annotations: fw.words.map(w => Object.assign({ type: 'word_info' }, w)) }] }] }).words;
  const al = Core.alignLessonTimeline(sc.segments, words, fw.end), ctx = al.segments.find(x => x.id === 'ctx-s2');
  const bill = words.filter(w => /bill/.test(w.word))[0];
  assert.strictEqual(ctx.timing_status, 'matched'); assert.ok(ctx.end_ms >= bill.end_ms, 'ctx-s2 phải gồm cả "the bill."');
  assert.ok(!Core.segmentPlayable(al.segments.find(x => x.id === 'dlg-s2-l1'), fw.end));
});
test('audioActivity: đọc được lời/lặng từ WAV PCM16; tín hiệu phẳng hoặc không phải WAV -> null', () => {
  const rate = 16000, pcm = new Int16Array(rate * 3);
  for (let i = rate * 0.5; i < rate * 1.2; i++) pcm[i] = Math.round(Math.sin(i / 7) * 8000);
  for (let i = rate * 1.8; i < rate * 2.4; i++) pcm[i] = Math.round(Math.sin(i / 7) * 8000);
  const act = Core.audioActivity(Core.pcmToWav([new Uint8Array(pcm.buffer)], rate, 1));
  assert.strictEqual(act.speech.length, 2);
  assert.ok(Math.abs(act.speech[0].s - 500) <= 20 && Math.abs(act.speech[0].e - 1200) <= 20 && Math.abs(act.speech[1].s - 1800) <= 20 && Math.abs(act.speech[1].e - 2400) <= 20, JSON.stringify(act.speech));
  const flat = new Int16Array(rate); for (let i = 0; i < flat.length; i++) flat[i] = Math.round(Math.sin(i / 7) * 8000);
  assert.strictEqual(Core.audioActivity(Core.pcmToWav([new Uint8Array(flat.buffer)], rate, 1)), null);
  assert.strictEqual(Core.audioActivity(new Uint8Array([1, 2, 3, 4])), null);
});
test('file ghép nghe lại tiếng Anh: cắt đúng cửa sổ, quy đổi mốc thời gian về file gốc', () => {
  const rate = 8000, pcm = new Int16Array(rate * 10); for (let i = 0; i < pcm.length; i++) pcm[i] = i % 1000;
  const wav = Core.pcmToWav([new Uint8Array(pcm.buffer)], rate, 1);
  const sl = Core.buildSliceWav(wav, [{ a: 1000, b: 3000 }, { a: 6000, b: 7500 }]);
  assert.strictEqual(sl.map.length, 2); assert.strictEqual(sl.duration_ms, 2000 + Core.ENGLISH_PASS_GAP_MS + 1500);
  assert.strictEqual(Core.wavDurationMs(sl.bytes), sl.duration_ms);
  const back = Core.mapSliceWords([{ word: 'a', start_ms: 100, end_ms: 400 }, { word: 'gap', start_ms: 2200, end_ms: 2400 }, { word: 'b', start_ms: 2900, end_ms: 3200 }], sl.map);
  assert.deepStrictEqual(back.map(w => [w.word, w.start_ms, w.end_ms]), [['a', 1100, 1400], ['b', 6100, 6400]]);
});
test('Transcribe: mặc định gợi ý language_codes vi-VN + en-US', async () => {
  const f = makeFetch({ words: [{ text: 'xin', start_offset: '0.1s', end_offset: '0.3s' }] });
  const r = await Core.transcribeLessonAudio(new Blob([new Uint8Array(100)], { type: 'audio/wav' }), { fetch: f, keys: ['k'], sleep: async () => {} });
  assert.deepStrictEqual(f.calls.interactionBodies[0].generation_config.transcription_config.language_codes, ['vi-VN', 'en-US']);
  assert.deepStrictEqual(r.languageCodes, ['vi-VN', 'en-US']); assert.strictEqual(f.calls.interactions, 1);
});
test('Transcribe: API từ chối language_codes (400) -> gửi lại đúng 1 lần không kèm codes, không TTS', async () => {
  const f = makeFetch({ rejectCodes: true, words: [{ text: 'xin', start_offset: '0.1s', end_offset: '0.3s' }] }), counter = { upload: 0, transcribe: 0 };
  const r = await Core.transcribeLessonAudio(new Blob([new Uint8Array(100)], { type: 'audio/wav' }), { fetch: f, keys: ['k'], counter, sleep: async () => {} });
  assert.strictEqual(f.calls.interactions, 2); assert.strictEqual(f.calls.tts, 0); assert.strictEqual(f.calls.uploadStart, 1, 'không upload lại');
  assert.ok(!('language_codes' in f.calls.interactionBodies[1].generation_config.transcription_config));
  assert.deepStrictEqual(r.languageCodes, []); assert.strictEqual(counter.language_fallback, 1); assert.strictEqual(r.words.length, 1);
});
test('Transcribe: lỗi 500 -> không gửi lại', async () => {
  const f = makeFetch({ transcribe: 'fail' });
  await assert.rejects(Core.transcribeLessonAudio(new Blob([new Uint8Array(100)], { type: 'audio/wav' }), { fetch: f, keys: ['k'], sleep: async () => {} }));
  assert.strictEqual(f.calls.interactions, 1);
});
function twoPassFetch(sc, sim, pass2) {
  return makeFetch({ transcribeFn: (n, body) => {
    const ann = ws => ws.map(w => ({ type: 'word_info', text: w.word, start_offset: (w.start_ms / 1000) + 's', end_offset: (w.end_ms / 1000) + 's' }));
    if (n === 1) return resp(200, { id: 'i1', status: 'completed', steps: [{ content: [{ text: 'x', annotations: ann(sim.words) }] }] });
    if (pass2 === 'fail') return resp(500, { error: { message: 'boom' } });
    assert.deepStrictEqual(body.generation_config.transcription_config.language_codes, ['en-US']);
    const al = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur, { activity: Core.audioActivity(sim.wav) });
    const sl = Core.buildSliceWav(sim.wav, Core.englishRetryWindows(sc.segments, al.segments, sim.dur)), out = [];
    sim.allWords.forEach(w => { const mid = (w.start_ms + w.end_ms) / 2, m = sl.map.find(x => mid >= x.a && mid <= x.b); if (m) out.push({ word: w.word, start_ms: Math.round(m.off + w.start_ms - m.a), end_ms: Math.round(m.off + w.end_ms - m.a) }); });
    return resp(200, { id: 'i2', status: 'completed', steps: [{ content: [{ text: 'x', annotations: ann(out) }] }] });
  } });
}
test('đồng bộ đầy đủ: lượt 1 thiếu tiếng Anh -> nghe lại phần tiếng Anh (en-US) -> mọi câu khớp theo chữ; 2 Transcribe, 0 TTS', async () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), sim = speechSim(sc, { en: 'correct', seed: 6 });
  sim.words = sim.words.filter(w => { const k = sim.truth.findIndex(t => w.start_ms >= t.s && w.end_ms <= t.e); return k < 0 || sc.segments[k].language !== 'en-US'; });
  const f = twoPassFetch(sc, sim), st = memStore(), logs = [];
  const r = await Core.syncLessonAudio(deps(f, st, logs), 'jobE', gem(f), new Blob([sim.wav], { type: 'audio/wav' }), sim.dur, sc, { bytes: sim.wav });
  const tl = r.timeline;
  assert.strictEqual(f.calls.tts, 0); assert.strictEqual(f.calls.interactions, 2); assert.strictEqual(f.calls.uploadStart, 2);
  assert.strictEqual(tl.english_pass.status, 'completed'); assert.strictEqual(tl.english_pass.used, true);
  assert.strictEqual(tl.alignment_status, 'ok'); assert.strictEqual(tl.summary.matched, sc.segments.length, 'mọi đoạn khớp theo chữ');
  assert.deepStrictEqual(wrongPlays({ segments: tl.segments }, sim), []);
  assert.strictEqual(tl.audio_timeline_version, 2); assert.ok(Array.isArray(tl.transcript_words) && tl.transcript_words.length > 50);
  assert.deepStrictEqual(tl.transcribe_language_codes, ['vi-VN', 'en-US']);
  assert.strictEqual(st.recs.jobE.audioTimeline.alignment_status, 'ok');
  assert.ok(logs.some(m => /english_pass=completed\(used/.test(m) && /en=13\/13/.test(m) && /tts_http_request_count_in_sync=0/.test(m)), logs.join('\n'));
});
test('đồng bộ đầy đủ: lượt nghe lại tiếng Anh lỗi -> vẫn căn theo khoảng lặng, 0 TTS, không gán lệch', async () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), sim = speechSim(sc, { en: 'missing', seed: 8 });
  const f = twoPassFetch(sc, sim, 'fail'), st = memStore();
  const r = await Core.syncLessonAudio(deps(f, st), 'jobF', gem(f), new Blob([sim.wav], { type: 'audio/wav' }), sim.dur, sc, {});
  const tl = r.timeline;
  assert.strictEqual(f.calls.tts, 0); assert.strictEqual(f.calls.interactions, 2); assert.strictEqual(tl.english_pass.status, 'failed');
  assert.strictEqual(tl.transcribe_status, 'completed'); assert.strictEqual(tl.alignment_status, 'ok');
  assert.strictEqual(tl.summary.estimated, 13); assert.deepStrictEqual(wrongPlays({ segments: tl.segments }, sim), []);
});
test('đồng bộ đầy đủ: lượt 1 đã khớp hết -> không nghe lại (đúng 1 Transcribe)', async () => {
  const sc = Core.buildLessonAudioScript(lessonCheckin()), sim = speechSim(sc, { en: 'correct', seed: 1 });
  const f = twoPassFetch(sc, sim), r = await Core.syncLessonAudio(deps(f, memStore()), 'jobG', gem(f), new Blob([sim.wav], { type: 'audio/wav' }), sim.dur, sc, {});
  assert.strictEqual(f.calls.interactions, 1); assert.strictEqual(r.timeline.english_pass, undefined); assert.strictEqual(r.timeline.alignment_status, 'ok');
});
test('Căn lại thời gian trên bài cũ chỉ đồng bộ được tiếng Việt: sửa được tiếng Anh, 0 TTS', async () => {
  const L = lessonCheckin(), sc = Core.buildLessonAudioScript(L), sim = speechSim(sc, { en: 'missing', seed: 5 }), st = memStore();
  const old = Core.alignLessonTimeline(sc.segments, sim.words, sim.dur);
  st.recs.jobH = { jobId: 'jobH', audioBlob: new Blob([sim.wav], { type: 'audio/wav' }), audioDurationMs: sim.dur, audioTimeline: { alignment_status: old.status, segments: old.segments, summary: old.summary } };
  const f = twoPassFetch(sc, sim, 'fail'), r = await Core.retimeLessonAudio(deps(f, st), 'jobH', L, gem(f));
  assert.strictEqual(f.calls.tts, 0); assert.strictEqual(r.alignment, 'ok');
  assert.strictEqual(st.recs.jobH.audioTimeline.summary.by_language['en-US'].playable, 13);
});

function withAppModels(stub, fn) {
  return async () => {
    const had = Object.prototype.hasOwnProperty.call(global, 'window'), old = global.window;
    global.window = { AppWebView: { models: stub } };
    try { await fn(); } finally { if (had) global.window = old; else delete global.window; }
  };
}
function modelsStub(over) {
  const reports = [];
  const lists = Object.assign({ transcribe: ['gemini-9.9-transcribe'], tts: ['gemini-9.9-flash-tts'] }, over || {});
  return { reports, pick: (c) => lists[c] || null, first: (c, p, fb) => (lists[c] || [])[0] || fb || null,
    info: (m) => (m === 'm' ? { output_limit: 1000 } : null), report: (m, ok, st) => reports.push([m, ok, st]), ready: () => true };
}
{
  const stub = modelsStub();
  test('registry: Transcribe lấy model từ AppWebView.models (không còn TRANSCRIBE_MODEL cứng), timeline ghi đúng model', withAppModels(stub, async () => {
    const L = lessonFull(), sc = Core.buildLessonAudioScript(L), fw = fakeWords(sc);
    const f = makeFetch({ seconds: fw.end / 1000 + 1, words: fw.words }), st = memStore();
    await Core.makeLessonAudio(deps(f, st), 'jobR1', L, gem(f), {});
    assert.strictEqual(f.calls.tts, 2);
    assert.strictEqual(f.calls.interactionBodies[0].model, 'gemini-9.9-transcribe');
    assert.strictEqual(st.recs.jobR1.audioTimeline.transcribe_model, 'gemini-9.9-transcribe');
  }));
}
{
  const stub = modelsStub();
  test('registry: TTS bài học model 404 -> đúng 1 request, không tự lùi model, báo model lỗi về app', withAppModels(stub, async () => {
    const f = makeFetch({ tts: 404 }), g = gem(f);
    await assert.rejects(Core.createSingleLessonAudio(g, Core.buildLessonAudioScript(lessonFull()), {}), e => e.ttsInfo.httpRequestCount === 1);
    assert.strictEqual(f.calls.tts, 1, 'không thử model TTS thứ hai');
    assert.deepStrictEqual(stub.reports.filter(r => !r[1]), [['gemini-3.8-flash-tts', false, 404]]);
  }));
}
{
  const stub = modelsStub();
  test('registry: kẹp maxOutputTokens theo outputTokenLimit của model; báo thành công', withAppModels(stub, async () => {
    const bodies = [];
    const f = async (url, o) => { bodies.push(JSON.parse(o.body)); return resp(200, { candidates: [{ content: { parts: [{ text: '{"ok":1}' }] }, finishReason: 'STOP' }] }); };
    const g = gem(f, { limits: { max_output_tokens: 32768 } });
    await g.generateJson('xin chao', { maxCalls: 1 }).catch(() => g.text && g.text('xin chao'));
    assert.ok(bodies.length >= 1); assert.strictEqual(bodies[0].generationConfig.maxOutputTokens, 1000);
    assert.ok(stub.reports.some(r => r[0] === 'm' && r[1] === true));
  }));
}

function pyMainScript(lesson) {
  const { spawnSync } = require('child_process');
  const code = 'import json,sys; sys.path.insert(0, sys.argv[1]); from system import lesson_audio; '
    + 'd=json.loads(sys.stdin.read()); sc=lesson_audio.prepare_main_script(d, {"level": "A2"}); sc["lesson"]=d; print(json.dumps(sc, ensure_ascii=False))';
  const r = spawnSync('python3', ['-c', code, path.join(__dirname, '..', 'bot')], { input: JSON.stringify(lesson), encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error('python3 lỗi: ' + (r.error || r.stderr));
  return JSON.parse(r.stdout);
}
function lessonMessy() {
  return { title: 'Messy', introduction_vi: '  Xin   chào\nbạn  ', study_guide_vi: { hook: 'Bạn nói: “Hello”', steps: ['Nghe kỹ', { title: '', action: 'Nói lại?' }, { title: 'Chốt', action: '' }], speaking_coach: 'Nói to (rõ ràng)', challenge: 'Kể lại:' },
    situations: [{ context_en: 'At the door', dialogue: [{ speaker: 'A', text: 'Hi…' }, { speaker: 'B', text: '“Welcome!”' }, { speaker: 'A', text: '   ' }] }, 'bad', { dialogue: [] }] };
}
[['bài đầy đủ', lessonFull], ['chỉ dialogue[] gốc', lessonRootOnly], ['dấu câu/khoảng trắng lạ', lessonMessy]].forEach(([label, mk]) => {
  test('bài kho: script Python v3 trùng buildLessonAudioScript (' + label + ')', () => {
    const py = pyMainScript(mk()), js = Core.buildLessonAudioScript(py.lesson);
    assert.ok(py.lesson.study_guide_vi, 'bài kho luôn có study_guide_vi sau khi dựng script');
    assert.strictEqual(py.ttsText, js.ttsText);
    assert.strictEqual(py.audio_script_version, Core.AUDIO_SCRIPT_VERSION);
    assert.deepStrictEqual(py.segments.map(x => [x.id, x.type, x.language, x.text, x.sequence]), js.segments.map(x => [x.id, x.type, x.language, x.text, x.sequence]));
    assert.deepStrictEqual(py.segments, js.segments, 'mọi field đoạn (character_id, gender, channel, style...) trùng nhau');
    assert.deepStrictEqual([py.characters, py.character_errors, py.teacher], [js.characters, js.character_errors, js.teacher]);
  });
});
function pyPlan(lesson, teacher) {
  const { spawnSync } = require('child_process');
  const code = 'import json,sys; sys.path.insert(0, sys.argv[1]); from system import lesson_audio as la; '
    + 'a=json.loads(sys.stdin.read()); sc=la.build_main_script(a["lesson"], a["teacher"]); print(json.dumps({"script": sc, "plan": la.voice_plan(sc, a["profile"])}, ensure_ascii=False))';
  const r = spawnSync('python3', ['-c', code, path.join(__dirname, '..', 'bot')], { input: JSON.stringify({ lesson, teacher, profile: PROFILE }), encoding: 'utf8' });
  if (r.error || r.status !== 0) throw new Error('python3 lỗi: ' + (r.error || r.stderr));
  return JSON.parse(r.stdout);
}
[['6 nhân vật, Lily', () => lessonOf([[TOM, ANNA], [DAVID, LISA], [JAMES, EMMA]]), 'lily'], ['cùng giới, Leo', () => lessonOf([[TOM, DAVID], [ANNA, LISA]]), 'leo'],
 ['chỉ nam, Leo', () => lessonOf([[TOM, DAVID]]), 'leo'], ['xung đột giới tính', () => { const L = lessonOf([[TOM, ANNA], [DAVID, LISA]]); L.situations[1].dialogue[0].gender = 'female'; L.situations[1].dialogue[0].character_id = 'c1'; return L; }, 'lily']].forEach(([label, mk, teacher]) => {
  test('Test 16: Python = JS (' + label + '): registry, giới tính, S1/S2, số giọng, lời dẫn, đoạn', () => {
    const py = pyPlan(mk(), teacher), js = Core.buildLessonAudioScript(mk(), teacher), jp = Core.voicePlan(js, PROFILE);
    assert.deepStrictEqual(py.script.characters, js.characters);
    assert.deepStrictEqual(py.script.character_errors, js.character_errors);
    assert.deepStrictEqual(py.script.segments, js.segments);
    assert.deepStrictEqual(py.plan, jp);
  });
});
test('bài kho (audio_main_path): căn trên script_segments đã lưu -> timeline đủ đoạn, 0 request TTS', async () => {
  const L = lessonFull(), sc = { segments: pyMainScript(L).segments }, fw = fakeWords(sc);
  const f = makeFetch({ words: fw.words });
  const wav = Core.pcmToWav([new Uint8Array(Buffer.from(pcmB64(fw.end / 1000 + 1), 'base64'))], 24000, 1);
  const blob = new Blob([wav], { type: 'audio/wav' });
  const out = await Core.syncLessonAudio({ ui: { step() {}, lessonAudio() {} }, fetch: f, sleep: async () => {} }, 'lib:7', gem(f), blob, fw.end + 1000, sc, {});
  assert.strictEqual(f.calls.tts, 0, 'không gọi TTS khi căn bài kho');
  assert.strictEqual(out.transcribe, 'ok'); assert.strictEqual(out.alignment, 'ok');
  assert.deepStrictEqual(out.timeline.segments.map(x => x.id), sc.segments.map(x => x.id));
  checkInvariants(out.timeline, fw.end + 1000);
});

function voicedWav(pitches) {
  const rate = 24000, line = Math.round(rate * 1.5), step = rate * 2, pcm = Buffer.alloc(pitches.length * step * 2);
  pitches.forEach((f, k) => { for (let i = 0; i < line; i++) pcm.writeInt16LE(Math.round([1, 2, 3, 4].reduce((v, h) => v + Math.sin(2 * Math.PI * f * h * i / rate) / h, 0) * 4000), (k * step + i) * 2); });
  return new Blob([Core.pcmToWav([new Uint8Array(pcm)], rate, 1)], { type: 'audio/wav' });
}
test('kiểm tra lẫn giọng trên audio đã lưu: theo giới đã gán, theo âm sắc + cao độ từng câu', async () => {
  const lesson = lessonOf([[TOM, ANNA], [DAVID, LISA], [JAMES, EMMA]]), lines = Core.buildLessonAudioScript(lesson).segments.filter(x => x.type === 'dialogue_line');
  const right = lines.map(x => x.gender === 'male' ? 115 : 210), ids = lines.map(x => x.id);
  const rec = (pitches, extra) => Object.assign({ audioBlob: voicedWav(pitches), ttsMode: 'multi', audioTimeline: { segments: ids.map((id, k) => ({ id, timing_status: 'matched', start_ms: k * 2000, end_ms: k * 2000 + 1650 })) } }, extra);
  const swapped = right.map(f => f === 115 ? 210 : 115), one = right.map((f, k) => k === 1 ? 115 : f);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(right)), []);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(swapped)), ids);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(one)), [ids[1]]);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(right.map(() => 210))), lines.filter(x => x.gender === 'male').map(x => x.id));
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(swapped, { ttsVoiceSplit: 'ok' })), []);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(swapped, { ttsMode: 'single' })), []);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(swapped, { audioTimeline: null })), []);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(right, { audioScript: [{ id: ids[0], gender: 'female' }], ttsVoiceSplit: 'ok' })), [ids[0]]);
  assert.deepStrictEqual(await Core.checkLessonVoices(lesson, rec(right.map((f, k) => k === 0 ? 175 : f))), [], 'câu nam cao giọng hơn (biểu cảm) không bị coi là lẫn');
  const few = lessonFull(), fewIds = Core.buildLessonAudioScript(few).segments.filter(x => x.type === 'dialogue_line').map(x => x.id);
  const fewRec = { audioBlob: voicedWav(fewIds.map(() => 115)), ttsMode: 'multi', audioTimeline: { segments: fewIds.map((id, k) => ({ id, timing_status: 'matched', start_ms: k * 2000, end_ms: k * 2000 + 1650 })) } };
  assert.deepStrictEqual(await Core.checkLessonVoices(few, fewRec), [], 'ít hơn 3 câu mỗi giọng: không đủ căn cứ, không báo');
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); passed++; console.log('  ✓ ' + t.name); }
    catch (e) { failed++; console.log('  ✗ ' + t.name + '\n      ' + (e && e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
