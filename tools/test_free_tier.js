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

const NO_FREE = 'You exceeded your current quota, please check your plan and billing details. For more information on this error, head to: https://ai.google.dev/gemini-api/docs/rate-limits. To monitor your current usage, head to: https://ai.dev/rate-limit. * Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 0, model: ';
const RATE = 'Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: ';
function resp(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: () => null } }; }
function pcm() { const b = Buffer.alloc(48000); for (let i = 0; i < 24000; i++) b.writeInt16LE(Math.round(Math.sin(i / 8) * 8000), i * 2); return b.toString('base64'); }
const LESSON = JSON.stringify({ title: 'T', level: 'A1', dialogue: [{ speaker: 'A', text: 'Hi' }] });

function makeFetch(rules) {
  const calls = [];
  const fn = async (url, init) => {
    const m = /models\/([^:]+):generateContent/.exec(url);
    if (!m) return resp(404, {});
    const model = decodeURIComponent(m[1]), key = init.headers['x-goog-api-key'], body = JSON.parse(init.body), audio = !!(body.generationConfig && body.generationConfig.responseModalities);
    calls.push({ model, key, audio });
    const rule = rules[model + '|' + key] || rules[model];
    if (rule && rule.status) return resp(rule.status, { error: { message: rule.message, status: rule.apiStatus || '' } });
    if (audio) return resp(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ inlineData: { mimeType: 'audio/L16;codec=pcm;rate=24000', data: pcm() } }] } }] });
    return resp(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: LESSON }] } }] });
  };
  fn.calls = calls;
  return fn;
}
function gem(f, extra, keys) {
  const reports = [];
  const g = Core.createGemini(Object.assign({ fetch: f, getKeys: () => keys || ['AIzaKEY_ONE_00000000000'], models: ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'],
    ttsModels: ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts'], ttsVoices: ['Kore'], sleep: async () => {}, reportModel() {}, reportNoFree: m => reports.push(m) }, extra || {}));
  g.reports = reports;
  return g;
}
const PLAN = { mode: 'single', voice: 'Kore', voice_identities: 1, speakers: [{ speaker: 'S1', voice: 'Kore' }], turns: [{ speaker: 'S1', text: 'Hello there.', style: 'calm' }] };

test('tạo bài: model mới nhất không có gói miễn phí (429 limit: 0) → tự dùng model miễn phí kế tiếp, không tốn lượt, báo registry 1 lần', async () => {
  const f = makeFetch({ 'gemini-4-hydrogen': { status: 429, message: NO_FREE + 'gemini-4-hydrogen', apiStatus: 'RESOURCE_EXHAUSTED' } });
  const g = gem(f);
  const r = await g.generateJson('make a lesson', { maxCalls: 2 });
  assert.strictEqual(r.model, 'gemini-3.8-flash');
  assert.deepStrictEqual(f.calls.map(c => c.model), ['gemini-4-hydrogen', 'gemini-3.8-flash']);
  assert.deepStrictEqual(g.reports, ['gemini-4-hydrogen']);
  assert.strictEqual(g.state.denied['AIzaKEY_ONE_00000000000|gemini-4-hydrogen'], true);
  const r2 = await g.generateJson('again', { maxCalls: 2 });
  assert.strictEqual(r2.model, 'gemini-3.8-flash');
  assert.strictEqual(f.calls.length, 3, 'lần sau không gọi lại model không miễn phí');
});
test('429 vượt giới hạn thường (limit: 20) KHÔNG bị coi là không có gói miễn phí', async () => {
  const f = makeFetch({ 'gemini-4-hydrogen': { status: 429, message: RATE + 'gemini-4-hydrogen' } });
  const g = gem(f);
  const r = await g.generateJson('x', { maxCalls: 3 });
  assert.strictEqual(r.model, 'gemini-3.8-flash');
  assert.deepStrictEqual(g.reports, [], 'không báo registry');
  assert.ok(!g.state.denied['AIzaKEY_ONE_00000000000|gemini-4-hydrogen']);
  assert.ok(g.state.quota['AIzaKEY_ONE_00000000000|gemini-4-hydrogen'] > Date.now(), 'chỉ nghỉ tạm theo quota');
});
test('hai key, một key có billing: model không miễn phí vẫn được thử bằng key kia và không bị báo "không miễn phí"', async () => {
  const K1 = 'AIzaKEY_FREE_0000000000', K2 = 'AIzaKEY_PAID_0000000000';
  const f = makeFetch({ ['gemini-4-hydrogen|' + K1]: { status: 429, message: NO_FREE + 'gemini-4-hydrogen' } });
  const g = gem(f, {}, [K1, K2]);
  let used = '';
  for (let i = 0; i < 4 && used !== 'gemini-4-hydrogen'; i++) used = (await g.generateJson('x', { maxCalls: 3 })).model;
  assert.strictEqual(used, 'gemini-4-hydrogen');
  assert.deepStrictEqual(g.reports, []);
});
test('mọi model đều không có gói miễn phí → báo lỗi rõ ràng (no_free_tier), không phải "hết lượt"', async () => {
  const rules = {}; ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'].forEach(m => { rules[m] = { status: 429, message: NO_FREE + m }; });
  const g = gem(makeFetch(rules));
  await assert.rejects(g.generateJson('x', { maxCalls: 3 }), e => e.kind === 'no_free_tier' && Core.explain(e) === VI['vc.kind.budget']);
  assert.deepStrictEqual(g.reports.sort(), ['gemini-3.5-flash-lite', 'gemini-3.8-flash', 'gemini-4-hydrogen']);
});
test('billing: lỗi 400 "only accessible to billed users" cũng là không có gói miễn phí', async () => {
  const f = makeFetch({ 'gemini-4-hydrogen': { status: 400, message: 'This model is only accessible to billed users at this time.' } });
  const g = gem(f);
  const r = await g.generateJson('x', { maxCalls: 2 });
  assert.strictEqual(r.model, 'gemini-3.8-flash'); assert.deepStrictEqual(g.reports, ['gemini-4-hydrogen']);
});
test('audio bài học: TTS mới nhất không miễn phí → dùng TTS miễn phí kế tiếp; chỉ 1 request tạo audio, request bị từ chối không tính', async () => {
  const f = makeFetch({ 'gemini-3.8-flash-tts': { status: 429, message: NO_FREE + 'gemini-3.8-flash-tts' } });
  const g = gem(f);
  const a = await g.synthesizeOnce(PLAN, { jobId: 'j1' });
  assert.strictEqual(a.model, 'gemini-3.8-flash-lite-tts');
  assert.strictEqual(a.httpRequestCount, 1);
  assert.deepStrictEqual(a.info.freeTierSkipped, ['gemini-3.8-flash-tts']);
  assert.strictEqual(g.state.ttsHttpCount.j1, 1);
  assert.deepStrictEqual(g.reports, ['gemini-3.8-flash-tts']);
  const b = await g.synthesizeOnce(PLAN, { jobId: 'j2' });
  assert.strictEqual(b.model, 'gemini-3.8-flash-lite-tts');
  assert.strictEqual(f.calls.filter(c => c.audio).length, 3, 'lần sau không thử lại model không miễn phí');
});
test('audio bài học: lỗi khác (500) vẫn KHÔNG lùi model/không gửi lại (đúng 1 request)', async () => {
  const f = makeFetch({ 'gemini-3.8-flash-tts': { status: 500, message: 'boom' } });
  const g = gem(f);
  await assert.rejects(g.synthesizeOnce(PLAN, { jobId: 'j3' }), e => e.kind === 'server' && e.ttsInfo.httpRequestCount === 1);
  assert.strictEqual(f.calls.length, 1);
});
test('audio bài học: 429 quota thường vẫn KHÔNG lùi model (đúng 1 request)', async () => {
  const f = makeFetch({ 'gemini-3.8-flash-tts': { status: 429, message: RATE + 'gemini-3.8-flash-tts' } });
  const g = gem(f);
  await assert.rejects(g.synthesizeOnce(PLAN, { jobId: 'j4' }), e => e.kind === 'quota');
  assert.strictEqual(f.calls.length, 1);
  assert.deepStrictEqual(g.reports, []);
});
test('audio bài học: mọi TTS không miễn phí → no_free_tier, httpRequestCount = 0 (không có audio nào được tạo)', async () => {
  const f = makeFetch({ 'gemini-3.8-flash-tts': { status: 429, message: NO_FREE + 'a' }, 'gemini-3.8-flash-lite-tts': { status: 429, message: NO_FREE + 'b' } });
  const g = gem(f);
  await assert.rejects(g.synthesizeOnce(PLAN, { jobId: 'j5' }), e => e.kind === 'no_free_tier' && e.ttsInfo.httpRequestCount === 0);
});
test('căn thời gian audio: transcribe mới nhất không miễn phí → thử transcribe kế tiếp', async () => {
  const seen = [];
  const f = async (url, init) => {
    if (/upload\/v1beta\/files$/.test(url)) return { ok: true, status: 200, json: async () => ({}), headers: { get: k => String(k).toLowerCase() === 'x-goog-upload-url' ? 'https://upload.example/u' : null } };
    if (url === 'https://upload.example/u') return resp(200, { file: { name: 'files/a', uri: 'https://x/files/a', state: 'ACTIVE' } });
    if (/v1beta\/interactions$/.test(url)) {
      const b = JSON.parse(init.body); seen.push(b.model);
      if (b.model === 'gemini-4-transcribe') return resp(429, { error: { message: NO_FREE + b.model } });
      return resp(200, { id: 'i', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 'hello', annotations: [{ type: 'word_info', text: 'hello', start_offset: '0.1s', end_offset: '0.4s' }] }] }] });
    }
    return resp(200, {});
  };
  const reported = [];
  const r = await Core.transcribeLessonAudio(new Blob([new Uint8Array(100)], { type: 'audio/wav' }), { fetch: f, keys: ['k'], sleep: async () => {}, model: 'gemini-4-transcribe', fallbackModels: ['gemini-3.5-transcribe'], reportNoFree: m => reported.push(m), languageCodes: [] });
  assert.deepStrictEqual(seen, ['gemini-4-transcribe', 'gemini-3.5-transcribe']);
  assert.strictEqual(r.model, 'gemini-3.5-transcribe'); assert.deepStrictEqual(reported, ['gemini-4-transcribe']);
});

test('model mới nhất bị 503 → dùng model kế, nhớ "đang quá tải": lần sau (và lần viết lại) xếp model đó cuối, báo registry 1 lần', async () => {
  const f = makeFetch({ 'gemini-4-hydrogen': { status: 503, message: 'This model is currently experiencing high demand.', apiStatus: 'UNAVAILABLE' } });
  const busy = [];
  const g = gem(f, { reportBusy: m => busy.push(m) });
  const r = await g.generateJson('make a lesson', { maxCalls: 6 });
  assert.strictEqual(r.model, 'gemini-3.8-flash');
  assert.deepStrictEqual(f.calls.map(c => c.model), ['gemini-4-hydrogen', 'gemini-4-hydrogen', 'gemini-3.8-flash'], 'thử lại đúng 1 lần khi lỗi trả về nhanh');
  assert.deepStrictEqual(busy, ['gemini-4-hydrogen']);
  const n = f.calls.length;
  const r2 = await g.generateJson('rewrite', { maxCalls: 6 });
  assert.strictEqual(r2.model, 'gemini-3.8-flash');
  assert.strictEqual(f.calls.length, n + 1, 'lần viết lại không chờ lại model đang quá tải');
  assert.deepStrictEqual(busy, ['gemini-4-hydrogen']);
});
test('503 sau khi đã chờ lâu (≥ 20 giây) → không thử lại cùng model', async () => {
  const clock = { t: 1000000 };
  const f0 = makeFetch({});
  const f = async (url, init) => {
    if (/gemini-4-hydrogen/.test(url)) { clock.t += 90000; f0.calls.push({ model: 'gemini-4-hydrogen' }); return resp(503, { error: { message: 'high demand', status: 'UNAVAILABLE' } }); }
    return f0(url, init);
  };
  const g = gem(f, { now: () => clock.t, reportBusy() {} });
  const r = await g.generateJson('x', { maxCalls: 6 });
  assert.strictEqual(r.model, 'gemini-3.8-flash');
  assert.deepStrictEqual(f0.calls.map(c => c.model), ['gemini-4-hydrogen', 'gemini-3.8-flash']);
});
test('hết 10 phút: model từng quá tải được thử lại', async () => {
  const clock = { t: 5000000 };
  const f = makeFetch({ 'gemini-4-hydrogen': { status: 503, message: 'high demand', apiStatus: 'UNAVAILABLE' } });
  const g = gem(f, { now: () => clock.t, reportBusy() {} });
  await g.generateJson('x', { maxCalls: 6 });
  f.calls.length = 0;
  clock.t += 11 * 60 * 1000;
  await g.generateJson('y', { maxCalls: 6 });
  assert.strictEqual(f.calls[0].model, 'gemini-4-hydrogen');
});
test('mọi model đều 503 → vẫn thử hết trong ngân sách, báo lỗi quá tải rõ ràng (không treo)', async () => {
  const rules = {}; ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'].forEach(m => { rules[m] = { status: 503, message: 'high demand', apiStatus: 'UNAVAILABLE' }; });
  const f = makeFetch(rules);
  const g = gem(f, { reportBusy() {} });
  await assert.rejects(g.generateJson('x', { maxCalls: 6 }), e => e.kind === 'overloaded' || e.kind === 'server');
  assert.ok(f.calls.length <= 6);
});
test('timeout (AbortError) cũng đánh dấu model là đang quá tải', async () => {
  const busy = [];
  const f0 = makeFetch({});
  const f = async (url, init) => { if (/gemini-4-hydrogen/.test(url)) { const e = new Error('aborted'); e.name = 'AbortError'; throw e; } return f0(url, init); };
  const g = gem(f, { reportBusy: m => busy.push(m) });
  const r = await g.generateJson('x', { maxCalls: 6 });
  assert.strictEqual(r.model, 'gemini-3.8-flash'); assert.deepStrictEqual(busy, ['gemini-4-hydrogen']);
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); passed++; console.log('  ✓ ' + t.name); }
    catch (e) { failed++; console.log('  ✗ ' + t.name + '\n      ' + (e && e.stack || e).split('\n').slice(0, 5).join('\n      ')); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
