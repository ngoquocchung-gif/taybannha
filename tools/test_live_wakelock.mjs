import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = fs.readFileSync(path.join(root, 'bot/webapp/live_teacher.js'), 'utf8');
let pass = 0, fail = 0;
const ok = (c, m) => { if (c) { pass++; console.log('  ✓ ' + m); } else { fail++; console.log('  ✗ ' + m); } };
const tick = () => new Promise((r) => setTimeout(r, 5));

function load(withWake) {
  const log = { requests: 0, released: 0 };
  const listeners = {};
  const w = {
    console, setTimeout, clearTimeout, Promise, JSON, Math, Date, Set, Map, Uint8Array, Int16Array, Float32Array, ArrayBuffer, DataView, Blob, TextDecoder,
    atob: (s) => Buffer.from(s, 'base64').toString('binary'), btoa: (s) => Buffer.from(s, 'binary').toString('base64'),
    addEventListener() {},
    document: { visibilityState: 'visible', addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); } },
    navigator: withWake ? { wakeLock: { request: async () => { log.requests++; const lk = { release: async () => { log.released++; lk.rel && lk.rel(); }, addEventListener(t, f) { if (t === 'release') lk.rel = f; } }; return lk; } } } : {},
  };
  w.window = w; w.global = w; vm.createContext(w);
  vm.runInContext(src, w);
  return { w, log, listeners };
}

console.log('=== test_live_wakelock');
{
  const { w, log, listeners } = load(true);
  const LT = w.LiveTeacherClient, I = LT._wakeLockInternals;
  const c = new LT({});
  I.clients.push(c);
  c.setState('connecting', ''); await tick();
  ok(log.requests === 1 && I.held(), 'bắt đầu buổi (connecting) → xin giữ màn hình sáng đúng 1 lần');
  c.setState('live', ''); c.setState('reconnecting', ''); c.setState('live', ''); await tick();
  ok(log.requests === 1, 'live / nối lại: không xin thêm khóa');
  c.setState('ended', ''); await tick();
  ok(log.released === 1 && !I.held(), 'buổi kết thúc → nhả khóa màn hình');
  c.setState('connecting', ''); await tick();
  ok(log.requests === 2 && I.held(), 'buổi mới → xin lại');
  w.document.visibilityState = 'visible';
  (listeners.visibilitychange || []).forEach((f) => f());
  await tick();
  ok(log.requests === 2, 'còn khóa → visibilitychange không xin trùng');
  c.setState('idle', ''); await tick();
  ok(!I.held(), 'dừng buổi → nhả');
}
{
  const { w } = load(false);
  const c = new w.LiveTeacherClient({});
  let threw = false;
  try { c.setState('connecting', ''); c.setState('ended', ''); } catch (e) { threw = true; }
  ok(!threw, 'máy không hỗ trợ wakeLock → bỏ qua, không lỗi');
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
