import fs from 'node:fs';
import vm from 'node:vm';
const ROOT = new URL('..', import.meta.url).pathname, read = (f) => fs.readFileSync(ROOT + f, 'utf8');
let passed = 0, failed = 0;
const check = (ok, msg, detail) => { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (ok || detail === undefined ? '' : '  → ' + JSON.stringify(detail))); };
const flush = async (n = 30) => { for (let i = 0; i < n; i++) await new Promise((r) => setImmediate(r)); };

function world(o = {}) {
  const w = { now: 1e12, timers: [], sockets: [], tracks: [], calls: [], gates: 0, used: [], back: [], locks: 0, id: 0 };
  const later = (fn, ms, every) => { const x = { id: ++w.id, at: w.now + (ms || 0), fn, every: every ? ms : 0 }; w.timers.push(x); return x.id; };
  const clear = (id) => { w.timers = w.timers.filter((x) => x.id !== id); };
  w.pass = async (ms) => {
    const end = w.now + ms;
    for (;;) {
      await flush(6);
      const next = w.timers.filter((x) => x.at <= end).sort((a, b) => a.at - b.at)[0];
      if (!next) break;
      w.now = Math.max(w.now, next.at);
      if (next.every) next.at = w.now + next.every; else clear(next.id);
      next.fn();
    }
    w.now = end; await flush(6);
  };
  const node = () => ({ connect() {}, disconnect() {}, gain: { value: 0 }, threshold: {}, knee: {}, ratio: {}, attack: {}, release: {} });
  class Ctx { constructor() { this.sampleRate = 16000; this.currentTime = 0; this.destination = {}; } resume() { return Promise.resolve(); } close() { return Promise.resolve(); } createGain() { return node(); } createDynamicsCompressor() { return node(); }
    createMediaStreamSource() { return node(); } createScriptProcessor() { return node(); } createBuffer(a, n, r) { return { duration: n / r, getChannelData: () => new Float32Array(n) }; } createBufferSource() { return Object.assign(node(), { start() {}, stop() {} }); } }
  class Sock { constructor(url) { this.url = url; this.readyState = 0; this.sent = []; w.sockets.push(this); setImmediate(() => { if (o.refuse && o.refuse(w.sockets.length)) { this.readyState = 3; this.onclose({ code: o.code || 1006, reason: o.reason }); return; } this.readyState = 1; this.onopen(); }); }
    send(x) { const m = JSON.parse(x); this.sent.push(m); if (m.setup) setImmediate(() => this.say({ setupComplete: {} })); }
    say(m) { if (this.readyState === 1) this.onmessage({ data: JSON.stringify(m) }); }
    close() { this.readyState = 3; } die(code = 1006) { this.readyState = 3; this.onclose({ code }); } }
  const box = { console: { info() {}, warn() {}, error: console.error, log: console.log }, setTimeout: (f, ms) => later(f, ms), clearTimeout: clear, setInterval: (f, ms) => later(f, ms, true), clearInterval: clear,
    Date: { now: () => w.now }, Math, JSON, Promise, Set, Map, Object, Array, Number, String, Error, Uint8Array, Int16Array, Float32Array, TextEncoder, TextDecoder, AbortController, ArrayBuffer, atob, btoa, encodeURIComponent,
    WebSocket: Sock, AudioContext: Ctx, addEventListener() {}, document: { addEventListener() {}, visibilityState: 'visible' },
    navigator: { wakeLock: { request: async () => { w.locks++; return { addEventListener() {}, release: async () => { w.locks--; } }; } }, mediaDevices: { getUserMedia: async () => { if (o.noMic) throw Object.assign(new Error('x'), { name: 'NotAllowedError' }); const t = { live: true, stop() { this.live = false; } }; w.tracks.push(t); return { getTracks: () => [t] }; } } },
    localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, AppI18n: { t: (k) => k, support: () => 'vi' }, AppProduct: { free: { freeTeacherMin: 4, freeSessionMin: 4, freeInterpMin: 4 } },
    fetch: async (url, init) => { const body = JSON.parse(init.body); w.calls.push([url, body]); if (o.setupFail && /setup/.test(url)) throw new Error('net');
      return { ok: true, json: async () => (/setup/.test(url) ? { ok: true, session_id: body.client_context && body.client_context.save === false ? null : 7, setup: { model: 'models/m' }, model_candidates: ['m'], opening_text: 'OPEN', ending_text: 'END', tool_policy: {} } : { ok: true, session: { summary: null }, analysis: 'none' }) }; } };
  box.window = box; box.parent = box; box.AppWebView = { session: { admit: async () => { w.gates++; return o.gate === false ? null : { ticket: 'tk' + w.gates }; }, commit: (id) => w.used.push(id), release: (id) => w.back.push(id) } };
  vm.createContext(box); vm.runInContext(read('bot/webapp/live_call.js'), box); vm.runInContext(read('bot/webapp/live_teacher.js'), box);
  w.box = box; w.log = []; w.clock = [];
  w.dial = async (extra) => {
    const call = box.LiveCall.begin('teacher'); w.call = call;
    if (!(await call.admit())) return null;
    const c = new box.LiveTeacherClient(Object.assign({ channel: 'teacher_live', call, getKeys: () => ['K'], save: () => true, on: { status: (s) => w.log.push(s), clock: (u, l) => w.clock.push(l), ended: (x) => { w.ended = x; }, error: (e) => { w.error = e.message; } } }, extra));
    w.client = c; const p = c.start().catch(() => {}); await flush(60); await p; return c;
  };
  w.sock = () => w.sockets.at(-1);
  w.talk = async () => { w.sock().say({ serverContent: { inputTranscription: { text: 'Hola' }, outputTranscription: { text: '¡Hola! ¿Qué tal?' }, turnComplete: true } }); await flush(); };
  w.micOff = () => w.tracks.every((t) => !t.live);
  return w;
}

let w = world();
await w.dial();
check(w.used.join() === 'tk1' && !w.back.length, 'vé chỉ bị trừ khi đã kết nối');
check(w.client.state === 'live' && w.call.used() === 0 && w.gates === 1, 'đồng hồ chỉ bắt đầu khi đã kết nối');
check(w.calls[0][1].client_context.call_minutes === 4, 'máy chủ biết cuộc gọi dài tối đa 4 phút');
await w.pass(60000);
check(Math.abs(w.call.left() - 180000) < 600 && w.box.LiveCall.format(w.call.left()) === '3:00', 'sau 1 phút còn 3:00', w.call.left());
await w.talk(); await w.talk();
w.sock().say({ sessionResumptionUpdate: { resumable: true, newHandle: 'H1' } }); await flush();
const before = w.call.left();
w.sock().die(); await w.pass(400);
check(w.client.state === 'live' && w.sockets.length === 2 && w.sock().sent[0].setup.sessionResumption.handle === 'H1', 'mất mạng ngắn: tự nối lại đúng phiên');
check(w.call.left() <= before && before - w.call.left() < 600 && w.gates === 1 && w.calls.filter((c) => /setup/.test(c[0])).length === 1, 'nối lại không đặt lại đồng hồ, không xem video lần hai, không tạo cuộc gọi mới');
await w.pass(156000);
check(w.client.state === 'ending' && w.sock().sent.some((m) => JSON.stringify(m).includes('END')), 'gần hết giờ: giáo viên tổng kết', w.client.state);
w.sock().say({ serverContent: { outputTranscription: { text: 'Hasta luego.' }, turnComplete: true } });
await w.pass(239000 - w.call.used());
check(w.client.active && w.call.used() >= 238500 && w.call.used() < 240000, 'giây 239: cuộc gọi còn hoạt động', [w.client.state, w.call.used()]);
await w.pass(1500);
check(w.client.state === 'ended' && w.micOff() && w.locks === 0 && w.call.closed && w.call.used() <= 240500, 'hết 4 phút: kết thúc, tắt micro, bỏ giữ sáng màn hình', [w.client.state, w.call.used()]);
check(w.calls.filter((c) => /live\/end/.test(c[0])).length === 1 && w.calls.at(-1)[1].duration_sec <= 240, 'chỉ báo kết thúc một lần, đúng thời lượng');
const oldId = w.call.id; await w.dial();
check(w.call.id !== oldId && w.gates === 2 && w.call.left() === 240000, 'gọi tiếp ngay: cuộc mới đủ 4 phút, không giới hạn số cuộc');
w.client.stop('user');

let fails = 0;
w = world({ refuse: (n) => n > 1 && fails++ < 6 });
await w.dial(); await w.talk(); await w.pass(30000);
w.sock().say({ sessionResumptionUpdate: { resumable: true, newHandle: 'H2' } }); await flush();
w.sock().die(); await w.pass(20000);
check(w.client.state === 'dropped' && w.micOff() && w.locks === 0 && !w.calls.some((c) => /live\/end/.test(c[0])), 'mất mạng lâu: micro tắt, cuộc gọi được giữ lại', w.client.state);
const left = w.call.left(); await w.pass(60000);
check(w.call.left() === left && left > 200000, 'lúc mất mạng đồng hồ đứng yên', left);
fails = 99; await w.client.redial(); await flush(60);
check(w.client.state === 'live' && w.gates === 1 && w.calls.filter((c) => /setup/.test(c[0])).length === 1 && Math.abs(w.call.left() - left) < 300, 'bấm nối lại: cùng phiên, cùng đồng hồ, không xem video lại');
check(w.tracks.filter((t) => t.live).length === 1 && w.sockets.filter((s) => s.readyState === 1).length === 1, 'chỉ một micro và một kết nối đang mở');
w.client.stop('user'); await flush();
check(w.micOff() && w.sockets.every((s) => s.readyState === 3) && w.calls.filter((c) => /live\/end/.test(c[0])).length === 1, 'ngắt cuộc gọi: micro và kết nối đều đóng');

fails = 0; w = world({ refuse: (n) => n > 1 && fails++ < 6 });
await w.dial(); await w.talk(); w.sock().die(); await w.pass(3000);
check(w.client.state === 'dropped', 'chưa có mã phiên vẫn giữ được cuộc gọi', w.client.state);
fails = 99; await w.client.redial(); await flush(60);
check(w.client.state === 'live' && w.sock().sent.some((m) => /CONNECTION RESTORED/.test(JSON.stringify(m)) && /Hola/.test(JSON.stringify(m))) && !w.sock().sent.some((m) => /OPEN/.test(JSON.stringify(m))), 'nối lại không có mã phiên: gửi lại vài câu cuối, không chào lại');
w.client.stop('user');

w = world({ setupFail: true }); await w.dial();
check(w.client.state === 'ended' && !w.call.closed && w.call.used() === 0 && w.micOff(), 'xem video xong mà gọi không được: không mất lượt, không tính giờ');
const same = w.call.id; await w.dial();
check(w.call.id === same && w.gates === 1 && w.used.length === 0, 'gọi lại sau lỗi: không phải xem video lần hai, vé chưa bị trừ');
w.call.close(); check(w.back.join() === 'tk1', 'rời đi khi chưa kết nối: vé được trả lại');

w = world({ gate: false }); check((await w.dial()) === null && w.sockets.length === 0 && w.tracks.length === 0 && w.calls.length === 0, 'không qua bước video: không gọi, không mở micro');
w = world({ noMic: true }); await w.dial(); check(w.client.state === 'ended' && w.error === 'wp.mic_denied' && w.sockets.length === 0, 'từ chối micro: dừng, không kết nối');
w = world(); const one = w.dial(); await flush(2); const again = w.client ? w.client.start() : null; await again; await one; await flush(60);
check(w.calls.filter((c) => /setup/.test(c[0])).length === 1 && w.sockets.length === 1, 'bấm gọi hai lần chỉ có một cuộc gọi');
w.sock().say({ serverContent: { interrupted: true } }); await flush(); check(w.client.state === 'live', 'người học ngắt lời: cuộc gọi vẫn chạy');
w.client.pause(); const sent = w.sock().sent.length; w.client.onMic({ inputBuffer: { getChannelData: () => new Float32Array(1024) } }); check(w.sock().sent.length === sent, 'tắt micro: không gửi tiếng'); w.client.stop('user');
w = world(); await w.dial({ save: () => false }); await w.talk(); await w.talk(); w.client.stop('user'); await flush();
check(w.calls.length === 1 && w.calls[0][1].client_context.save === false && w.ended && w.ended.session === null, 'không đồng ý lưu: không gửi bản ghi về đâu cả');

for (const kind of ['voice', 'interp']) {
  w = world(); const c = w.box.LiveCall.begin(kind); let ended = 0;
  c.onUp = (l) => { if (l <= 0 && !ended) { ended = c.used(); c.close(); } };
  await c.admit(); await w.pass(5000); c.run(true); await w.pass(239000);
  const alive = !c.closed; await w.pass(1000);
  check(alive && c.closed && ended >= 240000 && ended < 240300, `${kind}: giây 239 còn, giây 240 kết thúc, chỉ tính từ lúc kết nối`, ended);
  const n = w.box.LiveCall.begin(kind); check(await n.admit() && n.left() === 240000, `${kind}: gọi lại được ngay`);
}

for (const [code, reason, want] of [[1006, '', 'vc.kind.network'], [1007, 'Request contains an invalid argument. models/gemini-3.8-live', 'wp.error'], [1011, 'The model is overloaded. 503', 'vc.kind.overloaded'], [1008, 'API key not valid', 'lt.err_key'], [1011, 'RESOURCE_EXHAUSTED 429', 'lt.err_quota']]) {
  w = world({ refuse: () => true, code, reason });
  await w.dial(); await w.pass(5000);
  check(w.error === want, `gọi không được (${code}): người học không thấy mã lỗi hay tên model`, w.error);
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
