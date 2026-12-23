#!/usr/bin/env node
'use strict';
const http = require('http'), fs = require('fs'), path = require('path');
let playwright;
try { playwright = require('playwright'); } catch (e) { try { playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright')); } catch (x) { console.log('SKIP: chưa cài playwright'); process.exit(0); } }
const WEB = path.join(__dirname, '..', 'bot', 'webapp');
const VI = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'bot', 'i18n', 'vi', 'app.json'), 'utf8'));
const FILES = ['listening.html', 'exam_core.js', 'practice_core.js', 'listening.js', 'exam.css', 'practice.css'];
const srv = http.createServer((req, res) => {
  const f = req.url.split('?')[0].replace(/^\/webapp\//, '');
  if (!FILES.includes(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(WEB, f)).pipe(res);
});
const CONTENT = {
  title: 'Tour bus', topic: 'travel', situation: 'On a city tour', transcript: 'Good morning everyone and welcome aboard. '.repeat(6),
  questions: [0, 1, 2, 3].map((i) => ({ question: 'Q' + i + '?', options: ['alpha', 'beta', 'gamma', 'delta'], answer: 'A', explanation: 'x' })),
  vocabulary: [{ word: 'aboard', meaning: 'trên xe' }],
};
const MP3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(3000)]);
const payload = (title, source) => ({ ok: true, attempt_id: 7, title, topic: 'travel', situation: 'On a city tour', level: 'A2', audio_data: MP3.toString('base64'), mime: 'audio/mpeg',
  questions: CONTENT.questions.map((q) => ({ question: q.question, options: q.options })), vocabulary: CONTENT.vocabulary, words: 30, index: 0, results: [], source });
let ok = 0, bad = 0;
const check = (c, m, x) => { c ? ok++ : bad++; console.log((c ? '  ✓ ' : '  ✗ ') + m + (!c && x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 300) : '')); };

async function scenario(browser, port, o) {
  const ctx = await browser.newContext({ viewport: { width: 400, height: 800 } });
  const calls = [];
  await ctx.exposeFunction('__note', (x) => { calls.push(JSON.parse(x)); });
  await ctx.addInitScript(({ vi, o, mp3 }) => {
    window.AppI18n = { t: (k, v) => String(vi[k] || k).replace(/\{(\w+)\}/g, (m, n) => (v && n in v ? v[n] : m)), apply() {}, fmt: { date: (d) => String(d), num: (n) => String(n) } };
    window.AppWebView = {
      community: {
        state: () => ({ enabled: o.enabled, consent: 'granted' }),
        call: async (name, ...args) => {
          window.__note(JSON.stringify({ bridge: name, args: name === 'blob' ? args : args.map((a) => (Array.isArray(a) ? a.length : a)) }));
          if (name === 'random') return o.random;
          if (name === 'blob') return new Blob([Uint8Array.from(atob(mp3), (c) => c.charCodeAt(0))], { type: 'audio/mpeg' });
          return { ok: true };
        },
        sync: async () => { window.__note(JSON.stringify({ bridge: 'sync' })); return { ran: true }; },
      },
    };
  }, { vi: VI, o, mp3: MP3.toString('base64') });
  await ctx.route(/\/api\//, async (route) => {
    const r = route.request(), u = new URL(r.url()), p = u.pathname;
    const body = r.postData() ? JSON.parse(r.postData()) : null;
    calls.push({ api: p, query: u.search, body });
    const j = (d, s = 200) => route.fulfill({ status: s, contentType: 'application/json', body: JSON.stringify(d) });
    if (p === '/api/practice/overview') return j({ ok: true, profile: { level: 'A2' }, listening: { completed: 0, avg: 0, best: 0, recent: [] } });
    if (p === '/api/practice/library') return j({ ok: true, items: [] });
    if (p === '/api/practice/listening/cloud') return j({ ok: true, locale: 'fr', level: 'A2', exclude: ['master_a2_x_000001', 'master_a2_x_000002'] });
    if (p === '/api/practice/listening/import') return o.importFail ? j({ ok: false, error: 'invalid', message: 'x' }, 422) : j(payload(body.content.title, 'community'));
    if (p === '/api/practice/listening/new') return j(payload('AI lesson', 'ai'));
    return j({ ok: true });
  });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', (e) => errs.push(String(e).slice(0, 200)));
  await page.goto(`http://127.0.0.1:${port}/webapp/listening.html`);
  await page.waitForSelector('#go', { timeout: 15000 });
  await page.click('#go');
  await page.waitForSelector('#ans', { timeout: 15000 });
  const title = await page.textContent('.px-task h2');
  await page.waitForTimeout(150);
  await ctx.close();
  return { calls, title, errs };
}

(async () => {
  await new Promise((r) => srv.listen(0, '127.0.0.1', r));
  const port = srv.address().port;
  const browser = await playwright.chromium.launch();
  try {
    const item = { master: { master_lesson_id: 'master_a2_x_000009', cefr: 'A2', title: 'Tour bus', library_locale: 'fr' }, content: CONTENT,
      manifest: { audio: [{ audio_id: 'au_1', url: '/v1/library/blob/audio/au_1', mime_type: 'audio/mpeg', duration_ms: 30000, voice_profile: { voice: 'Kore' } }] } };
    console.log('\nCộng đồng có bài chưa luyện');
    let r = await scenario(browser, port, { enabled: true, random: { ok: true, item } });
    const rnd = r.calls.find((c) => c.bridge === 'random');
    const imp = r.calls.find((c) => c.api === '/api/practice/listening/import');
    check(rnd && rnd.args[0] === 'fr' && rnd.args[1] === 'listening' && rnd.args[2] === 'A2' && rnd.args[3] === 2, 'lấy ngẫu nhiên trong thư viện của ngôn ngữ (fr), trình độ A2, loại trừ bài đã có trên máy', rnd);
    check(r.calls.some((c) => c.bridge === 'blob' && c.args[0] === '/v1/library/blob/audio/au_1'), 'tải audio mp3 của bài từ thư viện');
    check(imp && imp.body.master.master_lesson_id === 'master_a2_x_000009' && imp.body.content.transcript && imp.body.audio && imp.body.audio.audio_id === 'au_1' && imp.body.audio.data.length > 1000,
      'gửi bài + audio xuống máy để lưu (listening/import)', imp && imp.body.master);
    check(!r.calls.some((c) => c.api === '/api/practice/listening/new') && r.title === 'Tour bus', 'không gọi AI tạo bài; mở ngay bài cộng đồng để luyện', r.title);
    check(r.calls.some((c) => c.bridge === 'countDownload'), 'đếm lượt tải bài cộng đồng');
    check(!r.errs.length, 'không lỗi JS', r.errs);

    console.log('\nĐã luyện hết bài trong thư viện');
    r = await scenario(browser, port, { enabled: true, random: { ok: true, item: null, remaining: 0 } });
    check(r.calls.some((c) => c.bridge === 'random') && r.calls.some((c) => c.api === '/api/practice/listening/new') && !r.calls.some((c) => c.api === '/api/practice/listening/import'),
      'không còn bài mới → AI tạo bài', r.calls.map((c) => c.api || c.bridge));
    check(r.title === 'AI lesson' && r.calls.some((c) => c.bridge === 'sync'), 'bài AI mới được đồng bộ ngay lên cộng đồng (sync)');

    console.log('\nLỗi mạng / bài hỏng / thư viện tắt');
    r = await scenario(browser, port, { enabled: true, random: { ok: false, error: 'network_error' } });
    check(r.calls.some((c) => c.api === '/api/practice/listening/new') && r.title === 'AI lesson', 'không kết nối được thư viện → vẫn học được bằng bài AI');
    r = await scenario(browser, port, { enabled: true, random: { ok: true, item }, importFail: true });
    check(r.calls.some((c) => c.api === '/api/practice/listening/import') && r.calls.some((c) => c.api === '/api/practice/listening/new') && r.title === 'AI lesson', 'bài cộng đồng hỏng → chuyển sang AI tạo bài');
    r = await scenario(browser, port, { enabled: false, random: { ok: true, item } });
    check(!r.calls.some((c) => c.bridge === 'random' || c.api === '/api/practice/listening/cloud') && r.title === 'AI lesson', 'bản cài không bật thư viện → dùng AI như trước');
  } finally {
    await browser.close();
    srv.close();
  }
  console.log(`\n${ok} passed, ${bad} failed`);
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
