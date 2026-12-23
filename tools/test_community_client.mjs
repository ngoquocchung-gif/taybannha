#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = path.join(ROOT, 'tools', 'community-library-worker');
const { createD1, createR2 } = await import(pathToFileURL(path.join(W, 'dev_shims.mjs')).href);
const { handle } = await import(pathToFileURL(path.join(W, 'src', 'worker.js')).href);
const SRC = fs.readFileSync(path.join(ROOT, 'src', 'community.js'), 'utf8');
const BASE = 'https://lib.example.workers.dev';

let pass = 0, failN = 0;
const check = (ok, msg, extra) => { ok ? pass++ : failN++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 300) : '')); };

function memStorage() {
  const m = new Map();
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k), _m: m };
}

function load(url, env) {
  const seen = [];
  const fetchStub = async (u, init = {}) => {
    if (String(u).startsWith('app.config.json')) return new Response(JSON.stringify(url === null ? {} : { community: { url } }), { status: 200 });
    seen.push({ url: String(u), method: init.method, headers: { ...(init.headers || {}) } });
    const headers = new Headers(init.headers || {});
    if (init.body !== undefined && init.body !== null) headers.set('content-length', String(typeof init.body === 'string' ? Buffer.byteLength(init.body) : init.body.byteLength));
    headers.set('cf-connecting-ip', '9.9.9.9');
    const req = new Request(String(u), { method: init.method, headers, body: init.body, duplex: 'half' });
    return handle(req, env, Date.now());
  };
  const listeners = {};
  const win = { addEventListener: (t, f) => { listeners[t] = f; } };
  const ctx = vm.createContext({
    window: win, localStorage: memStorage(), fetch: fetchStub, crypto: globalThis.crypto, TextEncoder, TextDecoder, URL, URLSearchParams,
    Blob, Response, Headers, AbortController, atob: globalThis.atob, btoa: globalThis.btoa, setTimeout: () => 0, clearTimeout: () => {}, console, DataView, Uint8Array, Int16Array, Float32Array, Promise, JSON, Math, Date, Object, Array, Map, Set, String, Number,
  });
  vm.runInContext(SRC, ctx, { filename: 'community.js' });
  return { C: win.AppCommunity, ls: ctx.localStorage, seen };
}

function pyPayloads() {
  const code = String.raw`
import json, sys, types
sys.path[:0] = [sys.argv[1] + '/bot', sys.argv[1] + '/pyshims']
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
import logging
logging.disable(logging.CRITICAL)
from system import community_library as cl
def lesson(title, place, words):
    return {'title': title, 'category': 'travel', 'situation': place,
            'introduction_en': f'In this lesson you practise useful English for {place}, with polite questions and short natural answers.',
            'introduction_vi': f'Bài này luyện tiếng Anh dùng ở {place}.',
            'vocabulary': [{'word': w, 'meaning_vi': f'nghĩa {w}', 'example': f'Excuse me, where can I find the {w} near {place}?'} for w in words],
            'situations': [{'title': 'Scene 1', 'context_vi': 'Bạn hỏi nhân viên.', 'dialogue': [{'speaker': 'Staff', 'text': f'Welcome to {place}, how can I help you today?'},
                                                                                                {'speaker': 'Guest', 'text': f'Hello, I need the {words[0]} and the {words[1]}, please.'}]}],
            'grammar_point': {'title': 'Can I', 'explanation_vi': 'Dùng "Can I" để xin phép.', 'examples': ['Can I see the timetable?']},
            'score': 70, 'user_answers': ['B'], 'image_path': '/x/lesson.jpg'}
a = cl.master_payload('lesson', lesson('At the railway station', 'the railway station', ['platform', 'timetable', 'ticket office', 'waiting room']), 'A2', 'vi')[0]
b = cl.master_payload('lesson', lesson('Checking in at a hotel', 'the hotel reception', ['passport', 'room key', 'breakfast', 'lift']), 'A2', 'vi')[0]
print(json.dumps([a, b], ensure_ascii=False))
`;
  return JSON.parse(execFileSync('python3', ['-I', '-c', code, ROOT]).toString());
}

function wav(rate, channels, seconds) {
  const frames = Math.round(rate * seconds), n = frames * channels;
  const out = new Uint8Array(44 + n * 2), dv = new DataView(out.buffer);
  const put = (o, s) => { for (let i = 0; i < 4; i++) out[o + i] = s.charCodeAt(i); };
  put(0, 'RIFF'); dv.setUint32(4, 36 + n * 2, true); put(8, 'WAVE'); put(12, 'fmt ');
  dv.setUint32(16, 16, true); dv.setUint16(20, 1, true); dv.setUint16(22, channels, true); dv.setUint32(24, rate, true);
  dv.setUint32(28, rate * channels * 2, true); dv.setUint16(32, channels * 2, true); dv.setUint16(34, 16, true); put(36, 'data'); dv.setUint32(40, n * 2, true);
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) dv.setInt16(44 + (i * channels + c) * 2, Math.round(8000 * Math.sin(i / 20)), true);
  return out;
}

console.log('\nCấu hình (luôn chia sẻ)');
{
  const { C } = load(null, null);
  await C.ready;
  const r = await C.api.search({});
  check(!C.enabled() && C.state().enabled === false && r.error === 'disabled', 'không có COMMUNITY_LIBRARY_URL → tắt, không gọi mạng');
  const bad = load('http://insecure.example.com', null).C;
  await bad.ready;
  check(!bad.enabled(), 'URL không phải https → không bật');
}
const env = { DB: createD1(), BUCKET: createR2(), INSTALL_SALT: 'salt-for-client-test', ADMIN_TOKEN: 'x'.repeat(32) };
const { C, ls, seen } = load(BASE, env);
await C.ready;
check(C.enabled() && C.consent() === 'granted' && C.state().consent === 'granted' && !('setConsent' in C) && C.state().url === 'lib.example.workers.dev', 'URL https hợp lệ → bật, luôn chia sẻ (không có bước hỏi/tắt)');
const id1 = C.installId();
check(/^[A-Za-z0-9_-]{16,128}$/.test(id1) && C.installId() === id1 && ls.getItem('vz_cl_install_v1') === id1, 'mã cài đặt ngẫu nhiên, ổn định, lưu cục bộ');
const hostCalls = [];
const outbox = [];
const results = new Map();
const audioBox = [];
const audioResults = new Map();
const host = async (method, url, body) => {
  hostCalls.push([method, url, body]);
  if (url.startsWith('/api/community/outbox?')) return { ok: true, items: outbox.filter((x) => !results.has(x.id)) };
  if (url === '/api/community/outbox/result') { results.set(body.id, body.result); return { ok: true }; }
  if (url.startsWith('/api/community/audio_outbox?')) return { ok: true, items: audioBox.filter((x) => !audioResults.has(x.id)) };
  if (url === '/api/community/audio_outbox/result') { audioResults.set(body.id, body.result); return { ok: true }; }
  return { ok: true };
};
let changes = 0;
C.onChange(() => changes++);
C.attach(host);
await new Promise((r) => setImmediate(r));
check(!hostCalls.some(([m, u]) => u === '/api/community/consent'), 'attach không còn gửi trạng thái đồng ý');
const r0 = await C.syncOnce();
check(r0.ran === true && r0.done === 0 && changes === 0, 'đồng bộ chạy ngay, không cần đồng ý (hàng chờ trống → không báo thay đổi)');

console.log('\nĐồng bộ hàng chờ → Worker');
const [p1, p2] = pyPayloads();
check(p1 && p2 && !('score' in p1.source_content) && !('image_path' in p1.source_content), 'payload do Python tạo đã lọc dữ liệu cá nhân');
outbox.push({ id: 1, kind: 'master', local_ref: 'vip:a', payload: p1 }, { id: 2, kind: 'master', local_ref: 'vip:b', payload: p2 }, { id: 3, kind: 'master', local_ref: 'vip:c', payload: p1 });
const s1 = await C.syncOnce();
const res1 = results.get(1), res2 = results.get(2), res3 = results.get(3);
check(s1.ran && s1.done === 3 && res1.ok && /^master_a2_travel_\d{6}$/.test(res1.master_lesson_id) && res2.ok, 'syncOnce gửi bài lên Worker và ghi kết quả về Python', [res1, res2]);
check(res3 && res3.ok === false && res3.error === 'duplicate' && res3.master_lesson_id === res1.master_lesson_id, 'bài trùng → Worker trả duplicate kèm master_lesson_id cũ', res3);
const pub = seen.find((x) => x.url.endsWith('/v1/library/master/publish'));
check(pub && pub.headers['x-install-id'] === id1 && /^ob-1$/.test(pub.headers['idempotency-key']), 'request gửi mã cài đặt + idempotency key theo mục hàng chờ');
check(!seen.some((x) => /authorization/i.test(Object.keys(x.headers).join(','))), 'client không gửi token quản trị hay credentials Cloudflare');
const mid = res1.master_lesson_id;

console.log('\nTìm kiếm, tải, báo cáo');
const sr = await C.api.search({ locale: 'vi', cefr: 'A2', q: 'railway' });
check(sr.ok && sr.items.some((x) => x.master_lesson_id === mid), 'search thư viện tiếng Việt tìm thấy bài vừa đóng góp', sr);
const srJa = await C.api.search({ locale: 'ja', cefr: 'A2' });
check(srJa.ok && srJa.items.length === 0, 'thư viện tiếng Nhật không thấy bài tiếng Việt', srJa);
const les = await C.api.lesson('vi', mid);
check(les.ok && les.source_locale === true && les.content.vocabulary.length === 4, 'lấy bài trong thư viện của ngôn ngữ bài', les.error);
const ja = await C.api.lesson('ja', mid);
check(!ja.ok && ja.error === 'not_found' && !('publishLocalization' in C.api), 'ngôn ngữ khác → not_found, không có luồng dịch bài', ja);
const d1 = await C.api.countDownload(mid);
const d2 = await C.api.countDownload(mid);
check(d1.ok && d2.counted === false, 'đếm lượt tải một lần mỗi máy');
const man = await C.api.manifest(mid, 'vi');
const man304 = await C.api.manifest(mid, 'vi', man.etag);
check(man.ok && man.etag && man304.notModified === true, 'manifest có ETag, lần sau trả 304');

console.log('\nAudio theo ngôn ngữ');
const big = wav(24000, 2, 1.2);
const small = C.util.compactWav(big);
const info = C.util.readWav(small.bytes);
check(small.changed && info.fmt.rate === 16000 && info.fmt.channels === 1 && Math.abs(info.pcm.length - 19200) <= 1, `WAV 24 kHz stereo → 16 kHz mono (${big.length} → ${small.bytes.length} byte)`);
const mono = wav(16000, 1, 0.5);
check(C.util.compactWav(mono).changed === false && C.util.compactWav(new Uint8Array(10)).changed === false, 'WAV đã gọn hoặc không phải WAV → giữ nguyên');
const voice = { male_voice_id: 'Puck', female_voice_id: 'Kore' };
const tl = { segments: [{ id: 's1', start_ms: 0, end_ms: 900 }] };
const a1 = await C.api.publishAudio('vi', mid, { bytes: big, mime: 'audio/wav', timeline: tl, script: ['Hello'], voice_profile: voice, tts_model: 'gemini-tts', duration_ms: 1200 });
check(a1.ok && a1.status === 'published' && /^au_/.test(a1.audio_id), 'publishAudio: đặt chỗ → upload → publish thành công', a1);
const a2 = await C.api.publishAudio('vi', mid, { bytes: big, mime: 'audio/wav', timeline: tl, script: ['Hello'], voice_profile: voice, tts_model: 'gemini-tts', duration_ms: 1200 });
check(a2.ok === false && a2.error === 'duplicate' && a2.audio && a2.audio.audio_id === a1.audio_id, 'cùng script + giọng + model → dùng lại audio đã có', a2);
const a3 = await C.api.publishAudio('ja', mid, { bytes: big, mime: 'audio/wav', script: ['Hello'], voice_profile: voice, tts_model: 'gemini-tts' });
check(a3.ok === false && a3.reason === 'other_locale', 'không thêm audio ngôn ngữ khác vào bài tiếng Việt', a3);
const blobOk = await C.api.blob(a1.url);
check(blobOk && blobOk.size === small.bytes.length, 'tải lại audio từ thư viện đúng kích thước');

console.log('\nLuyện nghe: bài nghe + audio mp3 lên thư viện, lấy ngẫu nhiên bài chưa luyện');
const lp = JSON.parse(JSON.stringify(p1));
lp.content_type = 'listening';
lp.title = 'A short tour announcement';
lp.source_content = { title: 'A short tour announcement', topic: 'travel', situation: 'On a tour bus', transcript: 'Good morning everyone, welcome aboard the city tour bus. We leave at nine from the main square, and our first stop is the old market by the river. Please keep your tickets with you.', questions: [{ question: 'When does the bus leave?', options: ['At nine', 'At ten', 'At noon', 'At one'], answer: 'A', explanation: 'Người nói nói chín giờ.' }], vocabulary: [{ word: 'aboard', meaning: 'trên xe' }] };
outbox.push({ id: 5, kind: 'master', local_ref: 'practice:listening:L1', payload: lp });
const mp3 = new Uint8Array(3000); mp3.set([0x49, 0x44, 0x33]);
const s3 = await C.syncOnce();
const lres = results.get(5);
check(s3.ran && lres && lres.ok, 'bài nghe AI được đưa lên thư viện', lres);
audioBox.push({ id: 5, master_id: lres.master_lesson_id, locale: 'vi', mime: 'audio/mpeg', data: Buffer.from(mp3).toString('base64'), script_hash: 'a'.repeat(64), voice_profile: { voice: 'Kore' }, tts_model: 'app-listening-tts', duration_ms: 42000 });
const s4 = await C.syncOnce();
const ares = audioResults.get(5);
check(s4.ran && ares && ares.ok && /^au_/.test(ares.audio_id), 'syncOnce gửi audio mp3 của bài nghe từ hàng chờ audio và báo kết quả về Python', ares);
const pick = await C.api.random('vi', 'listening', 'A2', []);
check(pick.ok && pick.item && pick.item.master.master_lesson_id === lres.master_lesson_id && pick.item.content.transcript && pick.item.manifest.audio.length === 1 && pick.item.manifest.audio[0].mime_type === 'audio/mpeg', 'random: lấy bài nghe trong thư viện vi kèm audio', pick);
const none = await C.api.random('vi', 'listening', 'A2', [lres.master_lesson_id]);
check(none.ok && none.item === null, 'đã luyện hết → item null (app sẽ nhờ AI tạo bài mới)', none);
const nja = await C.api.random('ja', 'listening', 'A2', []);
check(nja.ok && nja.item === null, 'thư viện ja không có bài nghe tiếng Việt');
const blobA = await C.api.blob(pick.item.manifest.audio[0].url);
check(blobA && blobA.size === 3000, 'tải audio bài nghe về máy');

console.log('\nAudio 200 từ theo chủ đề: gửi lên kho chung, máy khác tải về');
{
  const ids = Array.from({ length: 200 }, (_, i) => 'V01' + String(i + 1).padStart(3, '0'));
  const digest = Buffer.from(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ids.join(',')))).toString('hex').slice(0, 12);
  const key = `t01us${digest}`;
  const bytes = new Uint8Array(500000).fill(7);
  bytes.set([0x4f, 0x67, 0x67, 0x53]);
  const segs = ids.map((_, i) => [200 + i * 1000, 800 + i * 1000]);
  const item = { key, word_ids: ids, segs, duration_ms: 200500, voice: 'Kore', mime: 'audio/ogg', bytes };
  const none = await C.api.wordAudioIndex();
  check(none.ok && none.items.length === 0, 'kho chung chưa có file nào');
  const up = await C.api.publishWordAudio(item);
  check(up.ok && up.audio.key === key && up.audio.segs.length === 200 && up.audio.size_bytes === bytes.length, 'gửi một file 200 từ kèm mốc thời gian', up);
  const other = load(BASE, env);
  await other.C.ready;
  const list = await other.C.api.wordAudioIndex();
  check(list.ok && list.items.map((x) => x.key).join() === key, 'máy khác (ngôn ngữ khác) thấy file trong danh sách', list);
  const got = await other.C.api.pullWordAudio(key);
  check(got.ok && Buffer.from(got.bytes).equals(Buffer.from(bytes)) && got.audio.word_ids.join() === ids.join(), 'tải về đúng nguyên file + mốc thời gian', got.error);
  const miss = await other.C.api.pullWordAudio(`t02uk${'0'.repeat(12)}`);
  check(miss.ok === false && miss.error === 'not_found', 'chủ đề chưa có → not_found', miss);
  const dup = await other.C.api.publishWordAudio(item);
  check(dup.error === 'duplicate', 'người thứ hai gửi cùng chủ đề + giọng → báo đã có', dup);
}

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
