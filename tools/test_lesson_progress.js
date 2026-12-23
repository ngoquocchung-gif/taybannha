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

const TECH = /HTTP|gemini|\bmodel\b|#\d|lần trước|\b[45]\d\d\b|TTS|JSON|Transcribe|WebView|CORS/i;
const LESSON = JSON.stringify({ title: 'T', level: 'A1', dialogue: [{ speaker: 'A', text: 'Hi' }] });
const NO_FREE = 'You exceeded your current quota, please check your plan and billing details. limit: 0';
const MODELS = ['gemini-4-hydrogen', 'gemini-3.8-flash', 'gemini-3.5-flash-lite'];
function resp(status, body) { return { ok: status >= 200 && status < 300, status, json: async () => body, headers: { get: () => null } }; }

function fetchBy(rules, okDelayMs) {
  return async (url) => {
    const model = decodeURIComponent(/models\/([^:]+):generateContent/.exec(url)[1]);
    const rule = rules[model];
    if (rule) return resp(rule.status, { error: { message: rule.message, status: '' } });
    if (okDelayMs) await new Promise((r) => setTimeout(r, okDelayMs));
    return resp(200, { candidates: [{ finishReason: 'STOP', content: { parts: [{ text: LESSON }] } }] });
  };
}

function harness(rules, okDelayMs) {
  const steps = [];
  const stop = new Error('stop-after-generation');
  const ui = { step: (id, st, text) => steps.push({ id, st, text: text || '' }), lesson() { throw stop; }, image() {}, audio() {}, lessonAudio() {} };
  const api = {
    post: async (url) => {
      if (url === '/api/vip/lesson/context') return { job_id: 'j1', models: MODELS, prompt: 'p', context: { place: 'seminar room' }, topic: '' };
      if (url === '/api/vip/lesson/submit') return { lesson: JSON.parse(LESSON), repaired: [] };
      return {};
    },
  };
  const deps = {
    ui, api,
    makeGemini: () => Core.createGemini({ fetch: fetchBy(rules, okDelayMs), getKeys: () => ['AIzaKEY_ONE_00000000000'], models: MODELS, ttsModels: [], ttsVoices: ['Kore'], sleep: async () => {}, reportModel() {}, reportNoFree() {} }),
  };
  return { steps, deps, stop };
}

const generateTexts = (steps) => steps.filter((s) => s.id === 'generate').map((s) => s.text);

test('bước "AI đang tạo bài học" chỉ hiện số giây, dù các model đầu bị 503 hoặc không có gói miễn phí', async () => {
  const h = harness({ 'gemini-4-hydrogen': { status: 503, message: 'overloaded' }, 'gemini-3.8-flash': { status: 429, message: NO_FREE } }, 1300);
  await assert.rejects(Core.createLesson(h.deps, { topic: '' }), (e) => e === h.stop);
  const texts = generateTexts(h.steps);
  const running = h.steps.filter((s) => s.id === 'generate' && s.st === 'run').map((s) => s.text).filter(Boolean);
  assert.ok(running.length >= 1, 'đồng hồ giây phải chạy: ' + JSON.stringify(texts));
  running.forEach((t) => assert.match(t, /^\d+ giây\.$/, 'chỉ số giây: ' + t));
  texts.forEach((t) => assert.ok(!TECH.test(t), 'không lộ thông tin kỹ thuật: ' + t));
});

test('bước tạo bài xong không in tên model', async () => {
  const h = harness({}, 0);
  await assert.rejects(Core.createLesson(h.deps, { topic: '' }), (e) => e === h.stop);
  const done = h.steps.filter((s) => s.id === 'generate' && s.st === 'ok');
  assert.strictEqual(done.length, 1);
  assert.strictEqual(done[0].text, '');
});

test('mọi model đều 503: thông báo lỗi thân thiện, không có HTTP hay tên model', async () => {
  const rules = {}; MODELS.forEach((m) => { rules[m] = { status: 503, message: 'The model is overloaded' }; });
  const h = harness(rules, 0);
  const r = await Core.createLesson(h.deps, { topic: '' });
  assert.strictEqual(r.ok, false);
  assert.ok(r.error && !TECH.test(r.error), r.error);
  const fail = h.steps.find((s) => s.id === 'generate' && s.st === 'fail');
  assert.ok(fail && !TECH.test(fail.text), fail && fail.text);
});

test('explain(): lỗi đã phân loại không kèm mã HTTP/tên model', () => {
  const e = Object.assign(new Error('Gemini HTTP 503: busy'), { name: 'LessonError', kind: 'overloaded', httpStatus: 503, model: 'gemini-3.8-flash' });
  const t = Core.explain(e);
  assert.strictEqual(t, VI['vc.kind.overloaded']);
  assert.ok(!TECH.test(t));
});

test('explain(): lỗi thô không phân loại → câu chung, không lộ nội dung lỗi', () => {
  const t = Core.explain(new Error('Gemini HTTP 500: Internal error encountered (gemini-3.8-flash)'));
  assert.strictEqual(t, VI['vc.unknown']);
});

test('explain(): lỗi của app (LessonError) không phân loại thì giữ câu tiếng Việt đã soạn sẵn', () => {
  const e = Object.assign(new Error(VI['vc.bad_image']), { name: 'LessonError', kind: 'bad_image' });
  assert.strictEqual(Core.explain(e), VI['vc.bad_image']);
});

test('apiErrorVi(): lỗi thô không có thông điệp của máy chủ → "… thất bại", không in HTTP', () => {
  const t = Core.apiErrorVi(Object.assign(new Error('HTTP 502'), { httpStatus: 502 }), 'Lưu bài học');
  assert.strictEqual(t, 'Lưu bài học thất bại.');
  assert.strictEqual(Core.apiErrorVi(Object.assign(new Error('x'), { httpStatus: 422, data: { message: 'Bài chưa đạt.' } }), 'Lưu'), 'Bài chưa đạt.');
});

test('các câu báo lỗi trong danh mục tiếng Việt không còn thuật ngữ nội bộ', () => {
  const keys = Object.keys(VI).filter((k) => /^vc\.(kind|upload|transcribe|no_timestamps|too_long|job_invalid|audio_unknown|audio_made|no_speech_model|too_many_tokens)/.test(k));
  assert.ok(keys.length > 20);
  keys.forEach((k) => assert.ok(!/HTTP|\bmodel\b|Model|TTS|JSON|Transcribe|WebView|CORS|Files API|timestamps|Job /.test(VI[k]), k + ': ' + VI[k]));
});

(async () => {
  for (const t of tests) {
    try { await t.fn(); passed++; console.log('  ✓ ' + t.name); }
    catch (e) { failed++; console.log('  ✗ ' + t.name + '\n      ' + String(e && e.stack || e).split('\n').slice(0, 4).join('\n      ')); }
  }
  console.log(`\n${passed} passed, ${failed} failed`);
  process.exit(failed ? 1 : 0);
})();
