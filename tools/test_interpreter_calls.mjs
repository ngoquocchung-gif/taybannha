import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (n) => fs.readFileSync(path.join(ROOT, 'bot', 'webapp', n), 'utf8');
let passed = 0, failed = 0;
function check(ok, msg, got) { if (ok) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.log('  ✗ ' + msg, got === undefined ? '' : JSON.stringify(got)); } }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const T0 = Date.now();
class Src { connect() {} start() {} stop() {} disconnect() {} }
class Ctx {
  constructor() { this.state = 'running'; this.destination = {}; this.sampleRate = 16000; }
  get currentTime() { return (Date.now() - T0) / 1000; }
  createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
  createBuffer(c, n) { const d = new Float32Array(n); return { data: d, getChannelData: () => d }; }
  createBufferSource() { const s = new Src(); Ctx.sources.push(s); return s; }
  createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
  createScriptProcessor() { const n = { connect() {}, disconnect() {} }; Ctx.node = n; return n; }
  resume() { return Promise.resolve(); } close() { return Promise.resolve(); }
}
Ctx.sources = [];
class WS {
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; WS.all.push(this); setTimeout(() => { if (WS.off) { this.readyState = 3; this.onclose && this.onclose({ code: 1006, reason: '' }); return; } this.readyState = 1; this.onopen && this.onopen(); }, 1); }
  send(x) { const m = JSON.parse(x); this.sent.push(m); if (m.setup) setTimeout(() => this.say({ setupComplete: {} }), 1); }
  say(m) { if (this.readyState === 1 && this.onmessage) this.onmessage({ data: JSON.stringify(m) }); }
  drop() { this.readyState = 3; this.onclose && this.onclose({ code: 1006, reason: '' }); }
  close(code) { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose && this.onclose({ code, reason: '' }), 1); }
}
WS.all = [];
const tracks = [];
const navigator = { mediaDevices: { getUserMedia: async () => { const t = { live: true, getSettings: () => ({}), stop() { this.live = false; } }; tracks.push(t); return { getAudioTracks: () => [t], getTracks: () => [t] }; }, enumerateDevices: async () => [] } };
const micOn = () => tracks.some((t) => t.live);

function boot(support, opts = {}) {
  WS.all = []; WS.off = false; tracks.length = 0; Ctx.sources.length = 0;
  const win = { AppI18n: makeI18n(support).AppI18n, console, setTimeout, clearTimeout, TextDecoder, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary') };
  win.window = win; vm.createContext(win); vm.runInContext(read('live_interpreter.js'), win); vm.runInContext(read('interpreter_facts.js'), win);
  const segs = new Map(), states = [], posts = [];
  const it = new win.LiveVoiceInterpreter(Object.assign({ WebSocket: WS, AudioContext: Ctx, navigator, getKeys: () => ['k'], storage: { getItem: () => null, setItem() {} },
    tuning: { segmentIdleMs: 500, reconnectBaseMs: 100, finalGraceMs: 50, retireGraceMs: 40, keepaliveMs: 0 }, fetch: async (u, o) => { posts.push(JSON.parse(o.body)); return { ok: true, json: async () => ({ ok: true, saved: 1, session_id: posts.at(-1).session_id }) }; },
    on: { segment: (x) => segs.set(x.id, x), status: (x) => states.push(x) } }, opts));
  return { win, it, segs, states, posts, F: win.InterpreterFacts, last: () => [...segs.values()].filter((x) => x.state === 'final').at(-1) };
}
const setups = () => WS.all.map((w) => w.sent[0].setup);
const targets = (it) => Object.values(it.socks).map((k) => k.target).sort().join();
const sound = (amp, ms) => { const b = Buffer.alloc(24 * ms * 2); for (let i = 0; i < b.length / 2; i++) b.writeInt16LE((i % 2 ? 1 : -1) * amp - (i % 50), i * 2); return b.toString('base64'); };
const speak = (amp, ms) => { for (let i = 0; i < ms / 20; i++) Ctx.node.onaudioprocess({ inputBuffer: { getChannelData: () => new Float32Array(320).map((_, k) => (k % 2 ? amp : -amp)) } }); };
async function said(it, role, source, lang, translation) {
  it.socks[role].ws.say({ serverContent: { inputTranscription: { text: source, languageCode: lang }, outputTranscription: { text: translation }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: sound(8000, 60) } }] } } });
  await sleep(750);
}

console.log('Ba cặp ngôn ngữ');
const PAIRS = [
  ['vi', 'es-MX', 'La cita es a las tres y cuarto de la tarde.', 'Cuộc hẹn lúc 15 giờ 15.', '¿Cuánto cuesta esto?', 'Cái này giá bao nhiêu?'],
  ['en', 'es-ES', 'La cita es a las tres y cuarto de la tarde.', 'The appointment is at 3:15 p.m.', '¿Podría ayudarme, señora Ruiz?', 'Could you help me, Mrs. Ruiz?'],
  ['pt-BR', 'es-MX', 'La casa de María es grande y está en el centro.', 'A casa de Maria é grande e está no centro.', '¿Dónde está la casa de Ana?', 'Onde está a casa de Ana?'],
];
for (const [lang, region, es, own, es2, own2] of PAIRS) {
  const { it, segs, last, F } = boot(lang, { voices: { es: region } });
  await it.start();
  const S = setups();
  check(targets(it) === ['es', lang].sort().join(), `${lang} ↔ ${region}: mặc định ngôn ngữ người học và tiếng Tây Ban Nha, hai chiều`, targets(it));
  check(S.every((x) => !x.systemInstruction && !x.tools && JSON.stringify(x).includes('"echoTargetLanguage":false')), 'phiên dịch không mang lời dặn hay công cụ của giáo viên, tắt nhại lại ngôn ngữ đích');
  await said(it, 'A', es, 'es', own);
  let x = last();
  check(x && x.translation === own && x.source === es && x.sourceLanguage === 'es' && x.targetLanguage === lang && x.voice === lang && F.compare(x.source, 'es', x.translation, lang) === '', `“${es}” → “${own}”, đúng nhãn ngôn ngữ và giọng`, x);
  await said(it, 'B', own2, lang, es2);
  x = last();
  check(x.translation === es2 && x.targetLanguage === 'es' && x.voice === region, `chiều ngược lại phát giọng ${region}; câu hỏi được dịch nguyên là câu hỏi`, x);
  check([...segs.values()].filter((y) => y.state === 'final').length === 2, 'mỗi câu nói cho đúng một lượt dịch');
  await it.stop();
  check(!micOn(), 'kết thúc: micro đóng');
}

console.log('Ngôn ngữ trùng nhau và tiếng vọng');
{
  let err = null; try { boot('es'); } catch (e) { err = e; }
  check(!!err, 'người học chọn tiếng Tây Ban Nha: không mở phiên khi chưa chọn đầu còn lại');
  const { it } = boot('es', { langA: 'fr' });
  await it.start(); check(targets(it) === 'es,fr', 'chọn đầu còn lại rồi mới mở', targets(it)); await it.stop();
  const m = boot('vi'); await m.it.start();
  await said(m.it, 'A', 'xin chào các bạn của tôi', 'vi', 'xin chào các bạn của tôi');
  check(!m.last() && !m.it.canReplay('g0') && m.it.audioKept === 0, 'câu nhại lại đúng ngôn ngữ đích bị bỏ, không phát, không lưu âm thanh'); await m.it.stop();
  const p = boot('pt-BR'); await p.it.start();
  await said(p.it, 'A', 'La casa de María es grande', 'es', 'La casa de María es grande');
  check(!p.last(), 'cặp gần nhau (Bồ Đào Nha, Tây Ban Nha): câu nhại nguyên văn vẫn bị bỏ'); await p.it.stop();
}

console.log('Nghe lại');
{
  const { it, last } = boot('vi'); await it.start();
  await said(it, 'A', 'Hola, buenos días', 'es', 'Xin chào, chào buổi sáng');
  const id = last().id, want = Buffer.from(sound(8000, 60), 'base64'), setupsBefore = WS.all.length;
  let got = null; const put = it.player.enqueue; it.player.enqueue = function (o, f, r) { if (o === 'replay') got = [f, r]; return put.call(this, o, f, r); };
  check(it.replay(id) && got && got[1] === 24000 && got[0].length === want.length / 2 && got[0].every((v, i) => Math.abs(v * 32767 - want.readInt16LE(i * 2)) <= 1.5), 'nghe lại đúng âm thanh bản dịch đã đọc');
  check(it.echoGated() || it.player.msUntilIdle() > 0, 'khi nghe lại, bộ chống vọng biết máy đang đọc');
  const n = WS.all[0].sent.length + WS.all[1].sent.length; await sleep(20);
  check(WS.all.length === setupsBefore && WS.all[0].sent.length + WS.all[1].sent.length === n, 'nghe lại không gọi thêm dịch vụ nào');
  await it.stop();
  check(it.replay(id) && !micOn(), 'sau khi kết thúc vẫn nghe lại được, micro vẫn đóng');
  await it.silence();
}

console.log('Micro, đổi chiều, mất mạng');
{
  const { it, states } = boot('vi'); await it.start();
  check(micOn(), 'đang gọi: micro mở');
  it.pause();
  check(!micOn() && it.state === 'paused', 'tắt micro: đóng hẳn micro chứ không chỉ bỏ âm thanh');
  await it.resume();
  check(micOn() && it.state === 'live' && tracks.length === 2, 'bật lại: mở micro mới, phiên cũ còn dùng được');
  const back = it.resume.bind(it); it.pause(); const r = back(); it.pause(); await r; await sleep(5);
  check(!micOn(), 'bật rồi tắt thật nhanh: micro không bị bỏ quên');
  await it.resume();
  const old = Object.values(it.socks).map((k) => k.ws);
  const turning = it.setMode('b2a');
  speak(0.3, 400);
  await turning; await sleep(120); it._flushSend();
  const now = Object.values(it.socks)[0].ws, audio = now.sent.filter((m) => m.realtimeInput && m.realtimeInput.audio).length;
  check(targets(it) === 'vi' && it.state === 'live' && old.every((w) => w.readyState === 3), 'đổi sang một chiều giữa cuộc gọi: chỉ còn phiên dịch ra tiếng Việt, phiên cũ đóng', targets(it));
  check(audio > 0, 'lời nói trong lúc đổi chiều được giữ lại và gửi tiếp');
  await it.setMode('auto'); await sleep(20);
  check(targets(it) === 'es,vi' && micOn(), 'đổi lại hai chiều, micro không gián đoạn');
  it.vad.lastSpeechAt = it.now(); WS.off = true;
  Object.values(it.socks)[0].ws.drop(); await sleep(10);
  check(it.state === 'reconnecting', 'mất mạng: báo đang nối lại', it.state);
  WS.off = false; speak(0.3, 300); await sleep(600); it._flushSend();
  check(it.state === 'live' && targets(it) === 'es,vi', 'có mạng: tự nối lại', it.state);
  check(it.socks.A.ws.sent.some((m) => m.realtimeInput && m.realtimeInput.audio), 'lời nói khi mất mạng được gửi sau khi nối lại');
  it.pause(); await it.setMode('a2b');
  check(!micOn() && it.state === 'paused', 'đổi chiều khi micro tắt: không tự bật micro');
  await it.resume(); check(targets(it) === 'es' && micOn(), 'bật micro lại: dùng chiều mới', targets(it));
  const closing = it.stop();
  check(!micOn(), 'rời màn hình: micro đóng ngay'); await closing;
  check(states.at(-1) === 'ended' && WS.all.every((w) => w.readyState === 3), 'mọi kết nối đã đóng');
}

console.log('Lịch sử');
{
  const off = boot('vi'); await off.it.start(); await said(off.it, 'A', 'Me llamo Ana García', 'es', 'Tôi tên là Ana García'); await off.it.save(''); await off.it.stop();
  check(!off.posts.length, 'mặc định không lưu gì');
  const on = boot('vi', { saveHistory: true, sessionId: 's1', firstSeq: 7, voices: { es: 'es-ES' } }); await on.it.start(); await said(on.it, 'A', 'Me llamo Ana García', 'es', 'Tôi tên là Ana García'); await on.it.save(''); await on.it.save(''); await on.it.stop();
  check(on.posts.length === 1 && JSON.stringify(Object.keys(on.posts[0]).sort()) === '["segments","session_id"]' && JSON.stringify(on.posts[0].segments) === JSON.stringify([{ seq: 7, source: 'Me llamo Ana García', translation: 'Tôi tên là Ana García', source_language: 'es-ES', target_language: 'vi' }]), 'bật lưu: chỉ gửi chữ và ngôn ngữ, mỗi câu một lần', on.posts);
}

console.log('Đối chiếu giờ và con số');
{
  const { F } = boot('vi');
  const M = 'La cita es a las tres y cuarto de la tarde', P = 'Cuesta mil doscientos treinta y cinco pesos';
  const cases = [[M, 'es', 'Cuộc hẹn lúc 15 giờ 15', 'vi', ''], [M, 'es', 'Cuộc hẹn lúc ba giờ mười lăm chiều', 'vi', ''], [M, 'es', 'Cuộc hẹn lúc 3 giờ 15 sáng', 'vi', 'time'], [M, 'es', 'Cuộc hẹn lúc 3 giờ 45 chiều', 'vi', 'time'], [M, 'es', 'Cuộc hẹn vào buổi chiều', 'vi', 'time'],
    [M, 'es', 'The appointment is at a quarter past three in the afternoon', 'en', ''], [M, 'es', 'The appointment is at 3:15 a.m.', 'en', 'time'], [M, 'es', 'A consulta é às três e quinze da tarde', 'pt-BR', ''],
    [P, 'es', 'Giá là 1.235 peso', 'vi', ''], [P, 'es', 'Giá là một nghìn hai trăm ba mươi lăm peso', 'vi', ''], [P, 'es', 'It costs 1,253 pesos', 'en', 'number'], ['Two thousand five hundred dollars', 'en', 'Dos mil quinientos dólares', 'es', ''],
    ['Tôi trả hai trăm linh năm nghìn đồng', 'vi', 'Pago doscientos cinco mil dongs', 'es', ''], ['Nos vemos a las siete menos cuarto', 'es', 'Hẹn gặp lúc 7 giờ kém 15', 'vi', ''], ['Son las doce y media de la noche', 'es', 'Bây giờ là 0 giờ 30', 'vi', ''],
    ['El tren sale a las 18:40', 'es', 'Tàu chạy lúc 6 giờ 40 tối', 'vi', ''], ['Mi habitación es la doce', 'es', 'Phòng tôi là mười hai', 'vi', ''], ['Trong năm nay', 'vi', 'Este año', 'es', ''], ['Tengo un hermano y dos hijas', 'es', 'Tôi có một anh trai và hai con gái', 'vi', ''], ['Hola', 'es', 'Bonjour', 'fr', ''], [M, 'es', '約束は3時', 'ja', '']];
  const bad = cases.filter(([a, b, c, d, want]) => F.compare(a, b, c, d) !== want);
  check(!bad.length, `${cases.length} câu: khớp thì im lặng, lệch giờ hoặc lệch số thì nhắc hỏi lại`, bad);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
