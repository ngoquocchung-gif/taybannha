#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const APP = fs.readFileSync(path.join(ROOT, 'src', 'app.js'), 'utf8');
const INPAGE = fs.readFileSync(path.join(ROOT, 'src', 'inpage.js'), 'utf8');
const { Lx, AppI18n } = makeI18n('vi');
let passed = 0, failed = 0;
function check(ok, msg, extra) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra ? '  → ' + extra : '')); }
function block(src, startMarker) {
  const s = src.indexOf(startMarker);
  if (s < 0) throw new Error('không thấy: ' + startMarker);
  let i = src.indexOf('{', s), depth = 0, q = null;
  for (; i < src.length; i++) {
    const c = src[i];
    if (q) { if (c === '\\') { i++; continue; } if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === '`') { q = c; continue; }
    if (c === '{') depth++;
    else if (c === '}') { depth--; if (!depth) return src.slice(s, i + 1); }
  }
  throw new Error('không khớp ngoặc: ' + startMarker);
}
const redactSrc = APP.slice(APP.indexOf('const redactSecrets'), APP.indexOf('const Cap = window.Capacitor'));
const KEY = 'AIzaSyA1b2C3d4E5f6G7h8I9j0KlMnOpQrStUv';

console.log('friendlyGeminiError(status, body)');
const nav = { onLine: true };
const alerts = [];
const fetchCalls = [];
let fetchImpl = null;
const ctx = vm.createContext({ Lx, navigator: nav, alertBox: (t) => alerts.push(t), fetch: (...a) => { fetchCalls.push(a); return fetchImpl(...a); }, AbortController, setTimeout, clearTimeout, console });
const between = (a, b) => { const i = APP.indexOf(a), j = APP.indexOf(b, i); if (i < 0 || j < 0) throw new Error('không thấy: ' + a); return APP.slice(i, j); };
vm.runInContext([redactSrc, between('function friendlyGeminiError', 'function blockOffline'), block(APP, 'function blockOffline'), block(APP, 'async function checkGeminiKey'),
  'this.F = friendlyGeminiError; this.blockOffline = blockOffline; this.checkGeminiKey = checkGeminiKey;'].join('\n'), ctx);
const F = ctx.F;
const gerr = (code, status, message, reason) => JSON.stringify({ error: { code, status, message, details: reason ? [{ '@type': 'type.googleapis.com/google.rpc.ErrorInfo', reason }] : [] } });
const cases = [
  ['400 API_KEY_INVALID → key không đúng', F(400, gerr(400, 'INVALID_ARGUMENT', 'API key not valid. Please pass a valid API key.', 'API_KEY_INVALID')), /khóa AI không đúng/],
  ['400 key hết hạn → báo hết hạn', F(400, gerr(400, 'INVALID_ARGUMENT', 'API key expired. Please renew the API key.', 'API_KEY_INVALID')), /hết hạn/],
  ['400 chặn vùng (User location is not supported)', F(400, gerr(400, 'FAILED_PRECONDITION', 'User location is not supported for the API use.')), /khu vực|vùng/],
  ['400 khác → câu chung, không in lại lý do thô của Google', F(400, gerr(400, 'INVALID_ARGUMENT', 'Invalid JSON payload received.')), /AI chưa trả lời được/],
  ['401 → không có quyền', F(401, gerr(401, 'UNAUTHENTICATED', 'Request had invalid authentication credentials.')), /không có quyền/],
  ['403 SERVICE_DISABLED → chưa bật API', F(403, gerr(403, 'PERMISSION_DENIED', 'Generative Language API has not been used in project 1 before or it is disabled.', 'SERVICE_DISABLED')), /chưa bật/],
  ['403 bị khóa (CONSUMER_SUSPENDED)', F(403, gerr(403, 'PERMISSION_DENIED', 'Permission denied: Consumer has been suspended.', 'CONSUMER_SUSPENDED')), /tạm khóa/],
  ['403 key bị giới hạn (API_KEY_SERVICE_BLOCKED)', F(403, gerr(403, 'PERMISSION_DENIED', 'Requests to this API method are blocked.', 'API_KEY_SERVICE_BLOCKED')), /giới hạn/],
  ['403 chung', F(403, '{}'), /từ chối quyền truy cập/],
  ['404 → câu chung, không nhắc model', F(404, gerr(404, 'NOT_FOUND', 'models/gemini-x is not found')), /AI chưa trả lời được/],
  ['429 → hết lượt tạm thời', F(429, gerr(429, 'RESOURCE_EXHAUSTED', 'Quota exceeded')), /giới hạn tốc độ/],
  ['500 → máy chủ lỗi tạm thời', F(500, 'Internal error'), /Máy chủ AI của Google/],
  ['503 → quá tải', F(503, gerr(503, 'UNAVAILABLE', 'The model is overloaded.')), /quá tải/],
  ['status 0 + online → không kết nối được', F(0, 'Failed to fetch'), /Không kết nối/],
  ['body là object (đã parse) vẫn đọc được', F(400, { error: { message: 'API key not valid', status: 'INVALID_ARGUMENT' } }), /khóa AI không đúng/],
  ['body rỗng/null không ném lỗi', F(418, null), /Có lỗi xảy ra/],
];
for (const [name, out, re] of cases) check(re.test(out), name, out);
nav.onLine = false;
check(/offline/.test(F(0, '')), 'status 0 + navigator.onLine=false → báo offline');
nav.onLine = true;
check(!/bad request|AIza/.test(F(400, gerr(400, 'INVALID_ARGUMENT', 'bad request for key=' + KEY))), 'không in lại lý do thô của Google (cũng không lộ key)');
check(cases.every(([, out]) => !/HTTP|\b[45]\d\d\b|[Mm]odel/.test(out)), 'không câu nào có mã HTTP hay chữ model');
check(cases.every(([, out]) => typeof out === 'string' && out.length < 260), 'mọi câu ngắn gọn (< 260 ký tự)');

console.log('blockOffline(what)');
check(ctx.blockOffline('Thử') === false && alerts.length === 0, 'online → không chặn, không hiện hộp thoại');
nav.onLine = false;
check(ctx.blockOffline('Bài nói') === true && /offline/.test(alerts[0]) && /Bài nói/.test(alerts[0]), 'offline → chặn + báo ngay bằng hộp thoại', alerts[0]);
nav.onLine = true;

console.log('checkGeminiKey(key)');
fetchImpl = async () => ({ ok: true, status: 200, text: async () => '{"models":[{}]}' });
let r = await ctx.checkGeminiKey(KEY);
const [url, init] = fetchCalls[0];
check(r.ok === true, 'HTTP 200 → ✅ dùng được');
check(url === 'https://generativelanguage.googleapis.com/v1beta/models?pageSize=1', 'gọi đúng GET models?pageSize=1 (không phải generateContent → không tốn token)', url);
check(!url.includes(KEY) && init.headers['x-goog-api-key'] === KEY && !init.method, 'key đi trong header x-goog-api-key, không nằm trên URL; phương thức GET');
fetchImpl = async () => ({ ok: false, status: 400, text: async () => gerr(400, 'INVALID_ARGUMENT', 'API key not valid.', 'API_KEY_INVALID') });
r = await ctx.checkGeminiKey(KEY);
check(!r.ok && r.status === 400 && /khóa AI không đúng/.test(r.message), '400 API_KEY_INVALID → ❌ + lý do tiếng Việt', r.message);
fetchImpl = async () => { throw new TypeError('Failed to fetch'); };
r = await ctx.checkGeminiKey(KEY);
check(!r.ok && r.status === 0 && /Không kết nối/.test(r.message), 'lỗi mạng → ❌ không kết nối được', r.message);
fetchImpl = (u, o) => new Promise((_, rej) => o.signal.addEventListener('abort', () => rej(new Error('aborted'))));
r = await ctx.checkGeminiKey(KEY, 50);
check(!r.ok && r.status === 0, 'quá thời gian chờ → hủy request, báo lỗi (không treo)');
nav.onLine = false; const n0 = fetchCalls.length;
r = await ctx.checkGeminiKey(KEY);
check(!r.ok && fetchCalls.length === n0 && /offline/.test(r.message), 'offline → không gọi mạng');
nav.onLine = true;

console.log('vỏ app');
check(/dialog: \{\s*alert:[^\n]*\n\s*confirm:[^\n]*\n\s*popup:/.test(APP) && /\n\s*friendlyGeminiError,\n\s*\};/.test(APP), 'AppHost có dialog.{alert,confirm,popup} + friendlyGeminiError');
const settings = block(APP, 'function renderSettings');
check(/id="fKeyCheck"/.test(APP) && /on\('fKeyCheck'/.test(settings) && /checkGeminiKey\(k\)/.test(settings), 'Cài đặt có nút "Kiểm tra key" gọi checkGeminiKey cho từng key');
check(/pickProfile\('level'/.test(settings) && /Prof\.set\(/.test(APP) && !/Chat\.tile\('menu:settings'\)/.test(settings), 'Cá nhân: đổi hồ sơ ngay trong tab (set_profile), không mở màn chat "Hồ sơ & cài đặt"');
check(!/fModelsBox|Model AI đang dùng/.test(APP), 'Cá nhân không còn hiện tên model Gemini cho người dùng');
check(/target_level', tgRaw, \{ level: lvRaw \}/.test(settings), 'Trình độ mục tiêu: bảng chọn biết trình độ hiện tại (chỉ hiện bậc cao hơn)');
{
  const ak = fs.readFileSync(path.join(ROOT, 'bot', 'webapp', 'api-key.html'), 'utf8');
  check(/id="openStudio"/.test(ak) && /id="paste"/.test(ak) && /clipboard\.readText/.test(ak) && /addEventListener\('paste'/.test(ak) && /visibilitychange/.test(ak), 'Trang API key: 3 bước, nút Dán (đọc bộ nhớ tạm, dán tay tự lưu), quay lại từ trình duyệt → tới bước dán');
  const ext = ak.match(/const KEY_RE=[^;]+;/)[0] + ak.match(/function extract\(text\)\{.*\}\n/)[0];
  const cx = vm.createContext({}); vm.runInContext(ext + 'this.extract = extract;', cx);
  check(cx.extract('key: AIzaSyA1234567890abcdefghijklmnopqrstu  ').join() === 'AIzaSyA1234567890abcdefghijklmnopqrstu' && cx.extract('AQ.Ab8RN6abcdefghijklmnopqrstuvwxyz012').length === 1 && cx.extract('xin chào').length === 0, 'Trang API key: nhận đúng key AIza…/AQ. trong đoạn dán, bỏ chữ thừa');
}
check(/msg\.fn === 'set_profile'/.test(fs.readFileSync(path.join(ROOT, 'src', 'worker.js'), 'utf8')), 'worker.js có RPC set_profile');
check(/id="fStorageBox"/.test(APP) && /renderStorageBox\(\)/.test(settings), 'Cài đặt có mục "Dung lượng & dữ liệu"');
const storage = block(APP, 'async function renderStorageBox');
check(/navigator\.storage\.estimate/.test(storage) && /storage_info/.test(storage) && /idbUsage\(VIP_IDB\)/.test(storage), 'đo estimate() + CSDL/vip_lessons/backups (worker) + audio IndexedDB');
check(/previewPruneAudio/.test(storage) && /type: 'destructive'/.test(storage) && storage.indexOf('previewPruneAudio') < storage.indexOf('pruneAudio(VIP_IDB'), 'dọn audio: xem trước → xác nhận (nút Xóa) → mới xóa (2 bước)');
check(/exportFull\(true\)/.test(storage), 'nút xuất sao lưu đầy đủ (kèm audio)');
for (const [id, label, marker] of [['fCfTest', 'app.render_settings.thu_tao_anh', "c.querySelector('#fCfTest').onclick"], ['fKeyCheck', 'app.render_settings.kiem_tra_key', "on('fKeyCheck'"]]) {
  const h = block(settings, marker);
  check(h.includes(`blockOffline(Lx('${label}'))`), `${id}: offline → báo ngay, không gọi`);
}
check(block(APP, 'async start()').includes("blockOffline(Lx('app.recorder.bai_noi'))"), 'Ghi âm bài nói (Recorder.start): offline → báo ngay');

console.log('inpage.js (WebApp)');
function loadInpage(host) {
  const calls = { alert: [], confirm: [] };
  const el = () => ({ style: {}, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, setAttribute() {}, appendChild() {}, addEventListener() {} });
  const doc = { addEventListener() {}, documentElement: el(), head: el(), body: null, readyState: 'loading', createElement: el, querySelectorAll: () => [], getElementById: () => null,
    createTreeWalker: () => ({ nextNode: () => null }) };
  const sb = { document: doc, location: { origin: 'http://app.test', href: 'http://app.test/webapp/x.html', pathname: '/webapp/x.html', search: '' },
    navigator: { onLine: true, userAgent: 'node' }, localStorage: { getItem: () => null, setItem() {}, removeItem() {} },
    alert: (m) => calls.alert.push(m), confirm: (m) => { calls.confirm.push(m); return true; }, open() {}, matchMedia: () => ({ matches: false, addEventListener() {} }),
    innerHeight: 800, addEventListener() {}, removeEventListener() {}, fetch: async () => ({}), setTimeout, clearTimeout, console, URL, TextEncoder, TextDecoder, Promise,
    MutationObserver: class { observe() {} }, Request: class {}, Response: class {}, Headers: class {}, Event, EventTarget };
  const srcProp = () => { const P = function () {}; Object.defineProperty(P.prototype, 'src', { configurable: true, get() { return this._s; }, set(v) { this._s = v; } }); return P; };
  sb.HTMLMediaElement = srcProp(); sb.HTMLImageElement = srcProp();
  sb.window = sb; sb.self = sb; sb.parent = host ? { AppHost: host, AppI18n } : sb;
  vm.createContext(sb);
  try { vm.runInContext(INPAGE, sb); } catch (e) { return { err: e }; }
  return { W: sb.AppWebView, calls, sb };
}
const hostCalls = [];
const host = { userName: () => 'Tester', userId: 7, closeWebApp() {}, openExternal() {}, isNative: false, plugin: () => null,
  dialog: { alert: (m) => { hostCalls.push(['alert', m]); return Promise.resolve(); }, confirm: (m) => { hostCalls.push(['confirm', m]); return Promise.resolve(false); }, popup: (p) => { hostCalls.push(['popup', p]); return Promise.resolve('del'); } },
  friendlyGeminiError: (s, b) => 'VI:' + s + ':' + b, apiFetch: async () => ({ status: 200, headers: {}, body: new Uint8Array() }) };
const A = loadInpage(host);
if (A.err) check(false, 'nạp inpage.js trong vm', String(A.err && A.err.stack || A.err).slice(0, 300));
else {
  const W = A.W;
  check(!!W && typeof W.showAlert === 'function' && typeof W.friendlyError === 'function', 'AppWebView có showAlert/showConfirm/showPopup + friendlyError');
  const got = {};
  W.showAlert('Xin chào', () => { got.alert = true; });
  W.showConfirm('Chắc chưa?', (v) => { got.confirm = v; });
  W.showPopup({ title: 'T', message: 'M', buttons: [{ id: 'del', type: 'destructive' }, { type: 'cancel' }] }, (id) => { got.popup = id; });
  await new Promise((res) => setTimeout(res, 5));
  check(hostCalls.length === 3 && hostCalls[0][0] === 'alert' && hostCalls[1][0] === 'confirm' && hostCalls[2][0] === 'popup', 'có AppHost.dialog → dùng sheet của app (không gọi alert/confirm của WebView)');
  check(A.calls.alert.length === 0 && A.calls.confirm.length === 0, 'không có hộp thoại chặn luồng của WebView');
  check(got.alert === true && got.confirm === false && got.popup === 'del', 'callback nhận đúng kết quả (alert xong / confirm=false / id nút popup)', JSON.stringify(got));
  check(W.friendlyError(429, 'x') === 'VI:429:x', 'friendlyError → AppHost.friendlyGeminiError (bảng lỗi chung)');
}
const B = loadInpage({ ...host, dialog: undefined, friendlyGeminiError: undefined });
if (!B.err) {
  const got = {};
  B.W.showAlert('a', () => { got.a = 1; }); B.W.showConfirm('b', (v) => { got.b = v; }); B.W.showPopup({ message: 'c', buttons: [{ id: 'yes' }] }, (id) => { got.c = id; });
  check(B.calls.alert.length === 1 && B.calls.confirm.length === 2 && got.a === 1 && got.b === true && got.c === 'yes', 'AppHost cũ (không có dialog) → fallback alert/confirm như trước', JSON.stringify(got));
  check(/Có lỗi xảy ra/.test(B.W.friendlyError(500, '')) && !/HTTP|500/.test(B.W.friendlyError(500, '')), 'không có bảng lỗi → câu dự phòng không mã HTTP, không ném lỗi');
} else check(false, 'nạp inpage.js (host cũ)', String(B.err).slice(0, 200));

console.log('inpage.js – giọng đọc Android');
const voice = (name, lang, local = true, extra = {}) => ({ name, lang, network: !local, installed: true, quality: 400, ...extra });
async function device(voices, fail, preferred) {
  const sent = [];
  const tts = { getVoices: async () => { if (!voices) throw new Error('x'); return { engine: 'com.google.android.tts', preferred: preferred || {}, voices }; }, isLanguageSupported: async () => ({ supported: true }), stop: async () => {},
    speak: async (o) => { sent.push(o); if (o.voice !== undefined && (fail === true || (Array.isArray(fail) && fail.includes(o.voice)))) throw new Error('voice_unavailable'); } };
  const D = loadInpage({ ...host, isNative: true, plugin: (n) => (n === 'DeviceTts' ? tts : null) });
  const say = (lang, gender) => new Promise((res) => {
    const u = new D.sb.SpeechSynthesisUtterance('Hello');
    u.lang = lang; u.gender = gender;
    u.onend = () => res('end'); u.onerror = () => res('error');
    D.sb.speechSynthesis.speak(u);
  });
  const used = () => sent.map((o) => (o.voice === undefined ? '-' : o.voice));
  const sayVocab = () => new Promise((res) => {
    const u = new D.sb.SpeechSynthesisUtterance('word');
    u.voice = D.sb.speechSynthesis.getVoices()[0]; u.lang = u.voice.lang;
    u.onend = () => res('end'); u.onerror = () => res('error');
    D.sb.speechSynthesis.cancel(); D.sb.speechSynthesis.speak(u);
  });
  return { say, sayVocab, used, sent };
}
const GOOGLE = [voice('es-ES-language', 'es-ES'), voice('es-es-x-eee-local', 'es-ES'), voice('es-us-x-esc-local', 'es-US'), voice('es-us-x-sfb-network', 'es-US', false), voice('en-us-x-sfg-local', 'en-US'), voice('vi-vn-x-vic-local', 'vi-VN')];
let d = await device(GOOGLE);
await d.say('es-MX', 'female');
check(d.sent[0].lang === 'es-US' && d.used()[0] === 'es-us-x-esc-local', 'học vùng Mexico, máy không có giọng Mexico: dùng giọng Mỹ Latinh có sẵn trên máy', JSON.stringify(d.sent));
d = await device(GOOGLE);
await d.say('es-ES', 'male');
check(d.sent[0].lang === 'es-ES', 'học vùng Tây Ban Nha: dùng giọng es-ES', JSON.stringify(d.sent));
d = await device(GOOGLE);
await d.sayVocab();
check(/^es-/.test(d.sent[0].lang) && !d.used().some((x) => /^en/.test(x)), 'giọng đầu danh sách là tiếng Tây Ban Nha, không đọc bằng giọng tiếng Anh', JSON.stringify(d.sent));
d = await device(GOOGLE);
await d.say('vi-VN');
check(d.used().join() === '-', 'tiếng khác: giữ giọng mặc định của máy');
d = await device([voice('es-MX-SMTf00', 'es-MX'), voice('es-MX-SMTm00', 'es-MX'), voice('es-ES-SMTf00', 'es-ES')]);
await d.say('es-MX', 'male'); await d.say('es-MX', 'female'); await d.say('es-MX'); await d.say('es-MX');
check(d.used().slice(0, 2).join() === 'es-MX-SMTm00,es-MX-SMTf00' && new Set(d.used().slice(2)).size === 2, 'nhân vật có giới: đúng giọng; không chỉ định thì luân phiên', d.used().join());
d = await device([voice('spa-mex-x-lvariant-f00', 'spa-MEX')]);
await d.say('es-MX', 'female'); await d.say('es-MX', 'male');
check(d.used().every((x) => x === 'spa-mex-x-lvariant-f00') && d.sent[1].pitch < d.sent[0].pitch, 'mã giọng ba chữ của máy Samsung vẫn nhận; một giọng thì đổi cao độ', JSON.stringify(d.sent));
d = await device(null);
await d.say('es-MX', 'female'); await d.say('es-MX', 'male');
check(d.used().join() === '-,-' && d.sent[0].pitch > 1 && d.sent[1].pitch < 1, 'không đọc được danh sách giọng: dùng giọng mặc định, đổi cao độ', JSON.stringify(d.sent));
d = await device([voice('es-MX-SMTm00', 'es-MX'), voice('es-MX-SMTf00', 'es-MX')], ['es-MX-SMTm00']);
await d.say('es-MX', 'male'); await d.say('es-MX', 'male');
check(d.used().join() === 'es-MX-SMTm00,-,es-MX-SMTf00' && d.sent[1].pitch < 0.9, 'giọng đã chọn bị lỗi: đọc lại bằng giọng mặc định, lần sau không chọn lại', JSON.stringify(d.sent));
d = await device([voice('es-mx-net', 'es-MX', false, { quality: 500 }), voice('es-mx-low', 'es-MX', true, { quality: 300 }), voice('es-mx-high', 'es-MX', true, { quality: 400 })]);
await d.say('es-MX', 'female');
check(d.used()[0] === 'es-mx-high', 'ưu tiên giọng chạy được khi không có mạng, rồi tới chất lượng', d.used().join());

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
