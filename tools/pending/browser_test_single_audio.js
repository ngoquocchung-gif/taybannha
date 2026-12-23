#!/usr/bin/env node
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), assert = require('assert');
let playwright;
try { playwright = require('playwright'); } catch (e) { try { playwright = require(path.join(require('child_process').execSync('npm root -g').toString().trim(), 'playwright')); } catch (x) { console.log('SKIP: chưa cài playwright'); process.exit(0); } }
const WEB = path.join(__dirname, '..', 'bot', 'webapp');
const MAP = { '/webapp/hoc-homnay': 'hoc_homnay.html', '/webapp/taobai': 'taobai.html', '/webapp/vip-lesson-core.js': 'vip_lesson_core.js', '/webapp/lesson-view.js': 'lesson_view.js', '/webapp/lesson-view.css': 'lesson_view.css', '/webapp/community_lib.js': 'community_lib.js' };
const srv = http.createServer((req, res) => {
  const u = req.url.split('?')[0], f = MAP[u];
  if (u === '/blank') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end('<!doctype html><title>b</title>'); }
  if (!f) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.css') ? 'text/css' : f.endsWith('.js') ? 'application/javascript' : 'text/html; charset=utf-8' });
  fs.createReadStream(path.join(WEB, f)).pipe(res);
});
const LESSON = {
  title: 'Ordering food', level: 'A2', introduction_vi: 'Hôm nay luyện gọi món.',
  study_guide_vi: { hook: 'Bạn là khách hàng.', steps: [{ title: 'Nghe', action: 'Nghe hội thoại' }], speaking_coach: 'Nói chậm.', challenge: 'Gọi món' },
  situations: [{ title: 'Arriving', context_vi: 'Bạn vào nhà hàng.', dialogue: [{ speaker: 'Waiter', text: 'Good evening.' }, { speaker: 'You', text: 'A table for two, please.' }, { speaker: 'Waiter', text: 'Follow me.' }] }],
  vocabulary: [{ word: 'menu', meaning_vi: 'thực đơn' }],
};
let ok = 0; const pass = m => { ok++; console.log('  ✓ ' + m); };

(async () => {
  await new Promise(r => srv.listen(0, r));
  const base = 'http://127.0.0.1:' + srv.address().port;
  const exe = process.argv[2] || ['/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'].find(p => fs.existsSync(p));
  const browser = await playwright.chromium.launch({ executablePath: exe, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.addInitScript(cat => {
    window.AppI18n = { t: (k, v) => String(cat[k] || k).replace(/\{(\w+)\}/g, (m, n) => v && n in v ? v[n] : m), apply() {}, fmt: { date: d => d.toLocaleDateString('vi-VN') } };
  }, JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'bot', 'i18n', 'vi', 'app.json'), 'utf8')));
  await page.addInitScript(() => {
    window.__speak = 0;
    try { const s = window.speechSynthesis; if (s) { s.speak = function () { window.__speak++; }; } } catch (e) {}
    window.__fetchTts = 0;
    const of = window.fetch; window.fetch = function (u, o) { if (/generativelanguage/.test(String(u))) window.__fetchTts++; return of.apply(this, arguments); };
  });
  await page.route('**/api/**', route => {
    const u = route.request().url();
    if (/\/api\/vip\/lesson\/library\?/.test(u)) return route.fulfill({ json: { ok: true, items: [{ id: 7, title: 'Kho cũ', level: 'A2' }, { id: 8, title: 'Kho mới', level: 'A2' }], pages: 1 } });
    if (/library\/7$/.test(u)) return route.fulfill({ json: { ok: true, lesson: LESSON, image_url: '/api/img', audio_vi_url: '/api/vi.wav', audio_en_url: '/api/en.wav' } });
    if (/library\/8$/.test(u)) return route.fulfill({ json: { ok: true, lesson: LESSON, image_url: '/api/img', audio_main_url: '/api/main.wav', audio_timeline: null, audio_duration_ms: 0 } });
    if (/\.wav$/.test(u)) return route.fulfill({ body: wavBuffer(4), contentType: 'audio/wav' });
    if (/\/api\/img/.test(u)) return route.fulfill({ body: Buffer.alloc(2000, 1), contentType: 'image/png' });
    return route.fulfill({ status: 403, json: { ok: false } });
  });

  await page.goto(base + '/blank');
  await page.evaluate(async (L) => {
    await new Promise((res, rej) => { const r = indexedDB.open('vozneli_lessons', 2); r.onupgradeneeded = () => { r.result.createObjectStore('audio', { keyPath: 'jobId' }); r.result.createObjectStore('lessons', { keyPath: 'jobId' }); };
      r.onsuccess = () => { const db = r.result, tx = db.transaction(['audio', 'lessons'], 'readwrite');
        tx.objectStore('audio').put({ jobId: 'old1', viBlob: new Blob(['vi-data'], { type: 'audio/wav' }), enBlob: new Blob(['en-data'], { type: 'audio/wav' }), createdAt: 1 });
        tx.objectStore('lessons').put({ jobId: 'old1', lesson: L, imageBlob: null, createdAt: 1, title: 'Old', level: 'A2' });
        tx.objectStore('lessons').put({ jobId: 'new1', lesson: L, imageBlob: null, createdAt: 2, title: 'New', level: 'A2' });
        tx.objectStore('lessons').put({ jobId: 'none1', lesson: L, imageBlob: null, createdAt: 3, title: 'NoAudio', level: 'A2' });
        tx.oncomplete = () => { db.close(); res(); }; tx.onerror = () => rej(tx.error); }; r.onerror = () => rej(r.error); });
    localStorage.setItem('vz_gemini_keys', '[]');
  }, LESSON);

  await page.goto(base + '/webapp/hoc-homnay?tab=mine');
  await page.waitForTimeout(400);

  await page.evaluate(() => openMine('old1'));
  await page.waitForTimeout(300);
  const old = await page.evaluate(async () => {
    const db = await openDb(); const v = db.version; db.close();
    const rec = await store.getAudio('old1');
    return { v, vi: rec && rec.viBlob && rec.viBlob.size, en: rec && rec.enBlob && rec.enBlob.size, legacyShown: !document.querySelector('#lvAudioBox-vi').closest('.lv-legacy').hidden, playerHidden: document.getElementById('lvPlayer').hidden, lessons: (await store.allLessons()).length };
  });
  assert.strictEqual(old.v, 3); assert.strictEqual(old.vi, 7); assert.strictEqual(old.en, 7); assert.strictEqual(old.lessons, 3);
  pass('IndexedDB nâng v2 -> v3, giữ nguyên viBlob/enBlob và 3 bài học');
  assert.ok(old.legacyShown && old.playerHidden); pass('bài cũ (viBlob/enBlob) hiển thị hai audio slot cũ');
  await page.click('.lv-nav [data-go="dialogue"]'); await page.waitForTimeout(500);
  await page.click('.lv-bubble >> nth=0');
  assert.strictEqual(await page.evaluate(() => window.__speak), 1); pass('bài cũ: bấm câu thoại vẫn dùng giọng thiết bị như trước (không phá trải nghiệm cũ)');

  await page.evaluate(() => openMine('none1'));
  await page.waitForTimeout(200);
  const none = await page.evaluate(() => ({ player: !document.getElementById('lvPlayer').hidden, retry: !document.getElementById('lvRetryLessonAudio').hidden }));
  assert.ok(none.player && none.retry); pass('bài không có audio: một player chung + nút “Tạo lại audio”');

  const info = await page.evaluate(async () => {
    const L = (await store.getLesson('new1')).lesson;
    const sc = VipLessonCore.buildLessonAudioScript(L);
    const sr = 24000, secs = 12, n = sr * secs, buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf);
    const w = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
    w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
    for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.round(Math.sin(i / 10) * 6000), true);
    const blob = new Blob([buf], { type: 'audio/wav' });
    const segs = sc.segments.map((s, i) => s.id === 'dlg-s1-l3' ? { id: s.id, start_ms: null, end_ms: null, timing_status: 'unmatched', alignment_confidence: 0 } : { id: s.id, start_ms: i * 1000 + 50, end_ms: i * 1000 + 950, timing_status: 'matched', alignment_confidence: 1 });
    const tl = { audio_timeline_version: 1, transcribe_model: 'gemini-3.5-transcribe', transcribe_status: 'completed', alignment_status: 'partial', audio_duration_ms: secs * 1000, segments: segs, summary: { matched: segs.length - 1, segments: segs.length } };
    await store.saveLessonAudio('new1', blob, { audioMime: 'audio/wav', audioDurationMs: secs * 1000, audioTimeline: tl, ttsStatus: 'ok', transcribeStatus: 'completed' });
    await openMine('new1');
    return { ids: sc.segments.map(s => s.id), segs };
  });
  await page.waitForTimeout(300);
  const st = await page.evaluate(() => ({ player: !document.getElementById('lvPlayer').hidden, legacy: [...document.querySelectorAll('.lv-legacy')].every(x => x.hidden), audios: document.querySelectorAll('#lessonContent audio:not([hidden])').length, guideBtns: document.querySelectorAll('[data-audio-segment-id^="guide-"]').length, lines: document.querySelectorAll('.lv-bubble[data-audio-segment-id]').length }));
  assert.ok(st.player && st.legacy); assert.strictEqual(st.audios, 1); pass('bài mới: đúng MỘT audio element hiển thị, hai slot cũ ẩn');
  assert.ok(st.guideBtns === 0 && st.lines >= 3, JSON.stringify(st)); pass('không còn nút 🔊 lời dẫn Lộ trình; ' + st.lines + ' câu thoại phát theo đoạn từ file chung');

  await page.click('.lv-nav [data-go="dialogue"]'); await page.waitForTimeout(500);
  const speakBefore = await page.evaluate(() => window.__speak);
  const idx = info.ids.indexOf('dlg-s1-l2'), seg = info.segs[idx];
  const src0 = await page.evaluate(() => document.getElementById('lvAudioLesson').src);
  await page.click('[data-audio-segment-id="dlg-s1-l2"].lv-bubble');
  await page.waitForTimeout(250);
  const mid = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); return { t: a.currentTime, paused: a.paused, playing: document.querySelector('[data-audio-segment-id="dlg-s1-l2"].lv-bubble').classList.contains('playing') }; });
  assert.ok(!mid.paused && mid.playing && mid.t >= seg.start_ms / 1000 - 0.05 && mid.t < seg.end_ms / 1000, 'đang phát trong đoạn: ' + JSON.stringify(mid));
  pass('bấm câu thoại: tua tới ' + (seg.start_ms / 1000) + 's và đang phát (t=' + mid.t.toFixed(2) + 's)');
  await page.waitForTimeout(1300);
  const end = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); const b = document.querySelector('[data-audio-segment-id="dlg-s1-l2"].lv-bubble'); return { t: a.currentTime, paused: a.paused, heard: b.classList.contains('heard'), playing: b.classList.contains('playing'), speak: window.__speak, tts: window.__fetchTts, src: a.src }; });
  assert.ok(end.paused && !end.playing && end.heard, JSON.stringify(end));
  assert.ok(end.t <= seg.end_ms / 1000 + 0.12 && end.t >= seg.end_ms / 1000 - 0.1, 'dừng gần end_ms: ' + end.t);
  pass('tự dừng tại end_ms (t=' + end.t.toFixed(3) + 's, end=' + (seg.end_ms / 1000) + 's) và đánh dấu đã nghe');
  assert.strictEqual(end.speak, speakBefore); assert.strictEqual(end.tts, 0); assert.strictEqual(end.src, src0);
  pass('không gọi speechSynthesis, không request Gemini, cùng một file (src không đổi)');

  await page.click('[data-audio-segment-id="dlg-s1-l1"].lv-bubble');
  await page.waitForTimeout(200);
  await page.click('[data-audio-segment-id="dlg-s1-l2"].lv-bubble');
  await page.waitForTimeout(200);
  const sw = await page.evaluate(() => ({ a: document.querySelector('[data-audio-segment-id="dlg-s1-l1"].lv-bubble').classList.contains('playing'), b: document.querySelector('[data-audio-segment-id="dlg-s1-l2"].lv-bubble').classList.contains('playing'), t: document.getElementById('lvAudioLesson').currentTime }));
  assert.ok(!sw.a && sw.b && sw.t >= seg.start_ms / 1000 - 0.05); pass('bấm câu khác khi đang phát: chuyển ngay sang câu mới');
  await page.waitForTimeout(1200);

  await page.click('[data-audio-segment-id="dlg-s1-l3"].lv-bubble');
  await page.waitForTimeout(200);
  const un = await page.evaluate(() => ({ paused: document.getElementById('lvAudioLesson').paused, toast: (document.querySelector('.lv-toast') || {}).textContent || '', off: document.querySelector('[data-audio-segment-id="dlg-s1-l3"].lv-bubble').classList.contains('lv-seg-off') }));
  assert.ok(un.paused && /chưa đồng bộ/.test(un.toast) && un.off); pass('câu chưa đồng bộ: không phát sai, báo rõ “chưa đồng bộ”');
  await page.waitForTimeout(4700);

  const est = await page.evaluate(async () => {
    const rec = await store.getAudio('new1'), tl = JSON.parse(JSON.stringify(rec.audioTimeline));
    const ids = VipLessonCore.buildLessonAudioScript((await store.getLesson('new1')).lesson).segments.map(s => s.id), i = ids.indexOf('dlg-s1-l3'), j = ids.indexOf('guide-coach');
    tl.segments[i] = { id: 'dlg-s1-l3', start_ms: i * 1000 + 50, end_ms: i * 1000 + 950, timing_status: 'estimated', timing_method: 'gap_fill_audio', alignment_confidence: 0.7 };
    tl.segments[j] = { id: 'guide-coach', start_ms: null, end_ms: null, timing_status: 'unmatched', alignment_confidence: 0 };
    tl.audio_timeline_version = 2; tl.summary = { matched: tl.segments.length - 2, estimated: 1, playable: tl.segments.length - 1, segments: tl.segments.length };
    await store.saveLessonAudioMeta('new1', { audioTimeline: tl });
    await openMine('new1');
    return { seg: tl.segments[i], n: tl.segments.length };
  });
  await page.waitForTimeout(300);
  await page.click('.lv-nav [data-go="dialogue"]').catch(() => {}); await page.waitForTimeout(500);
  const es0 = await page.evaluate(() => ({ off: document.querySelector('[data-audio-segment-id="dlg-s1-l3"].lv-bubble').classList.contains('lv-seg-off'), status: document.getElementById('lvAudioLessonStatus').textContent }));
  assert.ok(!es0.off, 'câu estimated không bị làm mờ');
  assert.ok(es0.status.indexOf('Đã đồng bộ ' + (est.n - 1) + '/' + est.n) >= 0, 'dòng trạng thái đếm cả câu estimated: ' + es0.status);
  await page.click('[data-audio-segment-id="dlg-s1-l3"].lv-bubble'); await page.waitForTimeout(250);
  const es1 = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); return { t: a.currentTime, paused: a.paused }; });
  assert.ok(!es1.paused && es1.t >= est.seg.start_ms / 1000 - 0.05 && es1.t < est.seg.end_ms / 1000, JSON.stringify(es1));
  await page.waitForTimeout(1200);
  const es2 = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'), b = document.querySelector('[data-audio-segment-id="dlg-s1-l3"].lv-bubble'); return { t: a.currentTime, paused: a.paused, heard: b.classList.contains('heard') }; });
  assert.ok(es2.paused && es2.heard && es2.t <= est.seg.end_ms / 1000 + 0.12, JSON.stringify(es2));
  pass('câu căn theo khoảng lặng (estimated): không mờ, phát đúng ' + (est.seg.start_ms / 1000) + '–' + (est.seg.end_ms / 1000) + 's rồi tự dừng; trạng thái “' + es0.status.slice(0, 22) + '…”');
  const now = await page.evaluate(async (s) => { const a = document.getElementById('lvAudioLesson'); a.currentTime = (s.start_ms + 300) / 1000; await a.play(); await new Promise(r => setTimeout(r, 350)); const on = document.querySelector('[data-audio-segment-id="dlg-s1-l3"].lv-bubble').classList.contains('lv-now'); a.pause(); return on; }, est.seg);
  assert.ok(now); pass('phát toàn bài: câu estimated cũng được tô sáng khi đang đọc');
  await page.evaluate(() => View.stopAudio());

  const noGuide = await page.evaluate(() => ({ tab: !!document.querySelector('[data-go="guide"]'), first: document.querySelector('.lv-nav [data-go]').dataset.go, player: !!document.querySelector('#lv-s-dialogue #lvPlayer') }));
  assert.ok(!noGuide.tab && noGuide.first === 'dialogue' && noGuide.player, JSON.stringify(noGuide)); pass('không còn trang Lộ trình: bài mở ở Hội thoại, player audio chung nằm ở đầu Hội thoại');
  await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); a.currentTime = 0; });
  await page.click('#lvPlayAll'); await page.waitForTimeout(400);
  const skip = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); const r = { t: a.currentTime, paused: a.paused }; a.pause(); return r; });
  const firstDlg = info.segs.filter((x, k) => info.ids[k].indexOf('guide-') !== 0 && x && x.end_ms > x.start_ms).map((x) => x.start_ms).sort((x, y) => x - y)[0];
  assert.ok(!skip.paused && skip.t >= firstDlg / 1000 - 0.05, JSON.stringify([skip, firstDlg])); pass('“Phát toàn bài” bỏ qua lời dẫn Lộ trình cũ trong file, bắt đầu ngay ở hội thoại');
  await page.evaluate(() => View.stopAudio());

  await page.click('#lvPlayAll'); await page.waitForTimeout(400);
  const pa = await page.evaluate(() => { const a = document.getElementById('lvAudioLesson'); const r = { paused: a.paused, t: a.currentTime }; a.pause(); return r; });
  assert.ok(!pa.paused); pass('nút “Phát toàn bài” phát file chung');
  await page.click('#lvPlayAll'); await page.waitForTimeout(300);
  assert.ok(!(await page.evaluate(() => document.getElementById('lvAudioLesson').paused))); pass('pause rồi phát tiếp hoạt động');
  await page.evaluate(() => View.stopAudio());

  await page.evaluate(() => openMine('none1')); await page.waitForTimeout(200);
  await page.evaluate(() => { window.__retry = 0; window.__origRetry = window.retryLessonAudio; window.retryLessonAudio = () => { window.__retry++; }; });
  await page.click('#lvRetryLessonAudio');
  const armed = await page.evaluate(() => document.getElementById('lvRetryLessonAudio').textContent);
  assert.ok(/lượt audio/.test(armed)); pass('“Tạo lại audio” lần 1 chỉ hiện cảnh báo dùng thêm 1 lượt TTS');
  assert.strictEqual(await page.evaluate(() => window.__fetchTts), 0); pass('chưa có request TTS nào trước khi xác nhận');

  const tg = await page.evaluate(async () => { const pos = () => document.getElementById('lvPos').textContent; const before = pos(); document.getElementById('lvNext').click(); await new Promise((r) => setTimeout(r, 700)); return { before, after: pos(), on: (document.querySelector('.lv-slide.on') || {}).id }; });
  assert.ok(/^1\/\d+$/.test(tg.before) && tg.after === '2/' + tg.before.split('/')[1] && tg.on && tg.on !== 'lv-s-dialogue', JSON.stringify(tg)); pass('mở nhiều bài liên tiếp: listener chỉ gắn một lần (nút Tiếp theo chuyển đúng 1 trang)');

  globalThis.AppI18n = { t: k => k };
  const Core = require(path.join(WEB, 'vip_lesson_core.js'));
  const script = Core.buildLessonAudioScript(LESSON);
  let t = 300; const words = [];
  script.segments.forEach(sg => { sg.text.split(/\s+/).filter(Boolean).forEach(w => { words.push({ type: 'word_info', text: w, start_offset: (t / 1000) + 's', end_offset: ((t + 250) / 1000) + 's' }); t += 300; }); t += 400; });
  const gcount = { tts: 0, upload: 0, interactions: 0 };
  const cors = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': 'GET,POST,DELETE,OPTIONS', 'Access-Control-Expose-Headers': 'x-goog-upload-url' };
  await page.route('https://generativelanguage.googleapis.com/**', route => {
    const r = route.request(), u = r.url();
    if (r.method() === 'OPTIONS') return route.fulfill({ status: 204, headers: cors });
    if (/:generateContent$/.test(u)) { gcount.tts++; const pcm = wavBuffer(Math.ceil(t / 1000) + 1).subarray(44); return route.fulfill({ headers: cors, json: { candidates: [{ content: { parts: [{ inlineData: { mimeType: 'audio/L16;rate=8000', data: Buffer.from(pcm).toString('base64') } }] } }] } }); }
    if (/upload\/v1beta\/files$/.test(u)) { gcount.upload++; return route.fulfill({ headers: Object.assign({ 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload-session/1' }, cors), json: {} }); }
    if (/upload-session/.test(u)) return route.fulfill({ headers: cors, json: { file: { name: 'files/x1', uri: 'https://generativelanguage.googleapis.com/v1beta/files/x1', state: 'ACTIVE' } } });
    if (/v1beta\/interactions$/.test(u)) { gcount.interactions++; return route.fulfill({ headers: cors, json: { id: 'i', status: 'completed', steps: [{ type: 'model_output', content: [{ type: 'text', text: 't', annotations: words }] }] } }); }
    return route.fulfill({ headers: cors, json: {} });
  });
  await page.unroute('**/api/**');
  await page.route('**/api/**', route => {
    const u = route.request().url();
    if (/lesson\/config/.test(u)) return route.fulfill({ json: { ok: true, models: ['gemini-x'], tts_models: ['gemini-3.8-flash-tts'], tts_voices: ['Kore'], limits: {} } });
    if (/\/api\/vip\/lesson\/library\?/.test(u)) return route.fulfill({ json: { ok: true, items: [], pages: 1 } });
    if (/library\/7$/.test(u)) return route.fulfill({ json: { ok: true, lesson: LESSON, image_url: '/api/img', audio_vi_url: '/api/vi.wav', audio_en_url: '/api/en.wav' } });
    if (/library\/8$/.test(u)) return route.fulfill({ json: { ok: true, lesson: LESSON, image_url: '/api/img', audio_main_url: '/api/main.wav', audio_timeline: null, audio_duration_ms: 0 } });
    if (/\.wav$/.test(u)) return route.fulfill({ body: wavBuffer(4), contentType: 'audio/wav' });
    if (/\/api\/img/.test(u)) return route.fulfill({ body: Buffer.alloc(2000, 1), contentType: 'image/png' });
    return route.fulfill({ status: 403, json: { ok: false } });
  });
  await page.evaluate(() => { window.retryLessonAudio = window.__origRetry; localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaFAKEKEY_for_test_000000'])); });
  await page.evaluate(() => openMine('none1')); await page.waitForTimeout(200);
  await page.click('#lvRetryLessonAudio'); await page.click('#lvRetryLessonAudio');
  await page.waitForFunction(() => { const r = document.getElementById('lvAudioLessonStatus'); return document.getElementById('lvAudioLesson').src && r && !/⏳/.test(r.textContent); }, null, { timeout: 20000 });
  const e2e = await page.evaluate(async () => { const rec = await store.getAudio('none1'); return { status: document.getElementById('lvAudioLessonStatus').textContent, tl: rec.audioTimeline && rec.audioTimeline.alignment_status, tts: rec.ttsHttpRequestCount, mime: rec.audioMime, playable: document.querySelectorAll('.lv-bubble:not(.lv-seg-off)').length };});
  assert.strictEqual(gcount.tts, 1); assert.strictEqual(gcount.interactions, 1);
  pass('“Tạo lại audio” sau xác nhận: đúng 1 POST TTS, 1 Transcribe (tính riêng), upload Files ' + gcount.upload + ' lần');
  assert.ok(!/8\/9|⚠️/.test(e2e.status), 'trạng thái đúng sau đồng bộ: ' + e2e.status);
  assert.strictEqual(e2e.tl, 'ok'); assert.strictEqual(e2e.tts, 1); assert.strictEqual(e2e.mime, 'audio/wav'); assert.strictEqual(e2e.playable, 3);
  pass('IndexedDB lưu audioBlob + timeline (alignment=ok), 3/3 câu thoại phát được');
  await page.click('.lv-nav [data-go="dialogue"]').catch(() => {}); await page.waitForTimeout(500);
  await page.click('[data-audio-segment-id="dlg-s1-l3"].lv-bubble'); await page.waitForTimeout(250);
  const p3 = await page.evaluate(() => !document.getElementById('lvAudioLesson').paused);
  assert.ok(p3 && gcount.tts === 1); pass('bấm câu thoại sau khi đồng bộ: phát từ file chung, vẫn chỉ 1 TTS');
  await page.evaluate(() => View.stopAudio());

  await page.evaluate(() => openWarehouseLesson('7')); await page.waitForTimeout(500);
  const w7 = await page.evaluate(() => ({ legacy: !document.querySelector('#lvAudioBox-en').closest('.lv-legacy').hidden, srcVi: !!document.getElementById('lvAudio-vi').src }));
  assert.ok(w7.legacy && w7.srcVi); pass('bài kho cũ (audio_vi_url/audio_en_url) vẫn phát hai file như cũ');
  await page.evaluate(() => openWarehouseLesson('8')); await page.waitForTimeout(500);
  const w8 = await page.evaluate(() => ({ player: !document.getElementById('lvPlayer').hidden, src: document.getElementById('lvAudioLesson').src, status: document.getElementById('lvAudioLessonStatus').textContent }));
  assert.ok(w8.player && /^blob:/.test(w8.src)); pass('bài kho mới (audio_main_url) dùng một player chung; thiếu timeline thì chỉ phát cả bài: “' + w8.status.slice(0, 60) + '…”');

  await page.goto(base + '/webapp/taobai'); await page.waitForTimeout(500);
  assert.deepStrictEqual(errors, []); pass('không có lỗi JS trên hoc_homnay.html và taobai.html');
  const v3 = await page.evaluate(async () => { const rec = await store.getAudio('old1'); return !!(rec.viBlob && rec.enBlob); });
  assert.ok(v3); pass('mở lại trang (reload) vẫn còn viBlob/enBlob');

  await browser.close(); srv.close();
  console.log(`\n${ok} passed, 0 failed`);
})().catch(e => { console.error('  ✗ ' + (e && e.stack || e)); process.exit(1); });

function wavBuffer(secs) {
  const sr = 8000, n = sr * secs, b = Buffer.alloc(44 + n * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 2, 4); b.write('WAVE', 8); b.write('fmt ', 12); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(sr, 24); b.writeUInt32LE(sr * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 2, 40);
  for (let i = 0; i < n; i++) b.writeInt16LE(Math.round(Math.sin(i / 5) * 5000), 44 + i * 2);
  return b;
}
