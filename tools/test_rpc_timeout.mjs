#!/usr/bin/env node
import fs from 'node:fs';
import vm from 'node:vm';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = new URL('..', import.meta.url).pathname;
let passed = 0, failed = 0;
function check(ok, msg) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg); }
function slice(src, start, end) {
  const a = src.indexOf(start), b = src.indexOf(end, a + 1);
  if (a < 0 || b < 0) throw new Error('Không tìm thấy đoạn mã: ' + start);
  return src.slice(a, b);
}
function fakeClock() {
  const timers = new Map(); let n = 0;
  return {
    timers,
    setTimeout(fn, ms) { const id = ++n; timers.set(id, { fn, ms }); return id; },
    clearTimeout(id) { timers.delete(id); },
    fire(pred = () => true) { for (const [id, t] of [...timers]) if (pred(t)) { timers.delete(id); t.fn(); } },
  };
}
const tick = () => new Promise((r) => setImmediate(r));

const { Lx, Lang } = makeI18n('vi');
const appSrc = fs.readFileSync(ROOT + 'src/app.js', 'utf8');
const serverCode = slice(appSrc, 'const RPC_TIMEOUT', 'const Models = {');

function makeApp() {
  const clock = fakeClock();
  const workers = []; const sheets = []; const toasts = []; const statuses = [];
  class FakeWorker { constructor(url) { this.url = url; this.sent = []; this.terminated = false; workers.push(this); } postMessage(m) { this.sent.push(m); } terminate() { this.terminated = true; } }
  const ctx = {
    console: { log() {}, error() {}, warn() {} },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Date, Math, Number, String, Error, Map, Promise, JSON,
    Worker: FakeWorker, BUILD: 'test', appKeys: () => ({ gemini: [] }), LS: { get: (k, d) => d }, lastKeysJson: '',
    bootError: (e) => { ctx.bootErrors.push(String(e)); }, bootErrors: [],
    UI: { status: (t) => statuses.push(t), view: 'home' }, toast: (t) => toasts.push(t),
    sheet: (html, onMount) => { sheets.push(html); }, closeSheet() {}, esc: (v) => String(v),
    $: () => ({ style: {}, textContent: '' }), onReady() {}, Chat: {}, Models: { set() {} }, Bridge: { handle() {} }, Lx, Lang, uiError: (t) => Object.assign(new Error(t), { ui: true }),
  };
  vm.createContext(ctx);
  vm.runInContext(serverCode + '\nthis.Server = Server; this.RPC_TIMEOUT = RPC_TIMEOUT; this.CALL_TIMEOUT = CALL_TIMEOUT; this.httpTimeout = httpTimeout;', ctx);
  return { ctx, clock, workers, sheets, toasts, statuses, Server: ctx.Server };
}

{
  const { Server, clock, ctx } = makeApp();
  Server.start();
  check(Server.worker && Server.worker.sent[0] && Server.worker.sent[0].type === 'boot', 'Server.start() tạo Worker và gửi boot');

  let err = null;
  const p = Server.call('dashboard').catch((e) => { err = e; });
  const t = [...clock.timers.values()].pop();
  check(t && t.ms === 60000, `call mặc định hết giờ sau 60 s (đặt ${t && t.ms} ms)`);
  check(Server.waits.size === 1, 'lời gọi đang chờ nằm trong waits');
  clock.fire((x) => x.ms === 60000); await p;
  check(err && /chưa trả lời sau 60 giây/.test(err.message), `hết giờ → reject tiếng Việt: "${err && err.message}"`);
  check(Server.waits.size === 0, 'hết giờ → đã xóa khỏi waits');

  let lateOk = true;
  try { Server.onMessage({ type: 'call_res', id: Server.seq, result: 1 }); } catch (e) { lateOk = false; }
  check(lateOk, 'phản hồi tới muộn sau timeout bị bỏ qua êm');

  const before = clock.timers.size;
  const p2 = Server.call('dashboard');
  Server.onMessage({ type: 'call_res', id: Server.seq, result: { ok: 1 } });
  const r2 = await p2;
  check(r2 && r2.result && r2.result.ok === 1 && clock.timers.size === before, 'phản hồi kịp → resolve và hủy hẹn giờ');

  Server.http({ method: 'GET', url: '/api/words/state' }).catch(() => {});
  check([...clock.timers.values()].pop().ms === 180000, 'http mặc định 180 s');
  Server.http({ method: 'POST', url: '/api/vip/lesson/submit' }).catch(() => {});
  check([...clock.timers.values()].pop().ms === 300000, 'API tạo bài (/api/vip/lesson/submit) được 300 s');
  Server.http({ method: 'POST', url: '/api/words/audio/part' }).catch(() => {});
  check([...clock.timers.values()].pop().ms === 300000, 'API AI 6000 từ (/enrich) được 300 s');
  Server.update({ kind: 'message', text: 'hi' }).catch(() => {});
  check([...clock.timers.values()].pop().ms === 300000, 'update (tin chat/lệnh có AI) 300 s');
  Server.call('models_refresh').catch(() => {});
  check([...clock.timers.values()].pop().ms === 120000, 'call models_refresh 120 s');
  Server.call('dashboard', null, null, 5000).catch(() => {});
  check([...clock.timers.values()].pop().ms === 5000, 'timeoutMs truyền riêng được tôn trọng');

  Server.ready = true;
  const errs = [];
  for (let i = 0; i < 3; i++) Server.call('dashboard').catch((e) => errs.push(e.message));
  const pendingBefore = Server.waits.size;
  Server.worker.onerror({ message: 'boom' }); await tick();
  check(pendingBefore >= 3 && Server.waits.size === 0 && errs.length >= 3 && /khởi động lại/.test(errs[0]), `worker lỗi sau ready → reject ${errs.length} lời gọi đang chờ bằng lỗi tiếng Việt`);
  const w = makeApp();
  w.Server.start(); w.Server.ready = true;
  w.Server.worker.onerror({ message: 'boom1' });
  check(w.workers.length === 2 && w.workers[0].terminated && w.workers[1].sent[0].type === 'boot', 'lần lỗi 1 → tự tạo Worker mới và gửi lại boot');
  w.Server.ready = true; w.Server.onMessage({ type: 'fatal', error: 'Pyodide already fatally failed' });
  check(w.workers.length === 3, 'lần lỗi 2 (fatal sau ready) → tự khởi động lại lần nữa');
  w.Server.ready = true; w.Server.worker.onerror({ message: 'boom3' });
  check(w.workers.length === 3 && w.sheets.length === 1 && /Gia sư gặp lỗi — Khởi động lại/.test(w.sheets[0]), 'lần lỗi 3 trong 10 phút → không tự chạy nữa, hiện sheet "Gia sư gặp lỗi — Khởi động lại"');
  const b = makeApp(); b.Server.start(); b.Server.worker.onerror({ message: 'trước ready' });
  check(b.ctx.bootErrors.length === 1 && b.workers.length === 1, 'lỗi trước khi ready → vẫn hiện lỗi khởi động như cũ, không lặp');
  void ctx;
}

{
  const wSrc = fs.readFileSync(ROOT + 'src/worker.js', 'utf8');
  const code = slice(wSrc, 'function mainThreadRequest', 'const appbridge') + slice(wSrc, 'function pyErrorText', 'async function handle(msg)');
  const clock = fakeClock(); const posted = [];
  const ctx = { setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout, Math, Number, String, JSON, Promise, Map, pending: new Map(), seq: 0, post: (m) => posted.push(m) };
  vm.createContext(ctx);
  vm.runInContext(code.replace(/^let seq.*$/m, '') + '\nthis.mainThreadRequest = mainThreadRequest; this.pyErrorText = pyErrorText;', ctx);
  const p = ctx.mainThreadRequest('native_http', { url: 'x', timeout_ms: 150000 }, null);
  const t = [...clock.timers.values()].pop();
  check(t && t.ms === 165000, `bridge: hết giờ = timeout_ms + 15 s (${t && t.ms} ms)`);
  clock.fire(); const res = await p;
  check(JSON.parse(res.json).error === 'timeout' && ctx.pending.size === 0, 'bridge không trả lời → {error:"timeout"}, xóa khỏi pending');
  ctx.mainThreadRequest('mic', {}, null);
  check([...clock.timers.values()].pop().ms === 180000, 'bridge không có timeout_ms → mặc định 180 s');
  const id = [...ctx.pending.keys()].pop(); let got = null;
  const p2 = ctx.mainThreadRequest('mic', {}, null).then((v) => { got = v; });
  const id2 = [...ctx.pending.keys()].pop();
  ctx.pending.get(id2)({ json: '{"ok":1}', bytes: null }); await p2;
  check(got && got.json === '{"ok":1}' && clock.timers.size === 1 && id !== id2, 'bridge trả kịp → resolve và hủy hẹn giờ của chính nó');
  const tb = 'Traceback (most recent call last):\n  File "/app/shims/app_runtime.py", line 1222, in import_db\n    raise ValueError(problem)\nValueError: File sao lưu bị hỏng (kiểm tra toàn vẹn: x).';
  check(ctx.pyErrorText(tb) === 'File sao lưu bị hỏng (kiểm tra toàn vẹn: x).', 'lỗi Python → giao diện chỉ nhận câu tiếng Việt, không kèm traceback');
  check(ctx.pyErrorText('lỗi thường') === 'lỗi thường', 'lỗi không phải traceback giữ nguyên');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
