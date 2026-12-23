import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'bot', 'webapp', 'live_interpreter.js'), 'utf8');
let passed = 0, failed = 0;
function check(ok, msg) { if (ok) { passed++; console.log('  ✓ ' + msg); } else { failed++; console.log('  ✗ ' + msg); } }

function load(extra = {}) {
  const win = { AppI18n: makeI18n('vi').AppI18n, console, setTimeout, clearTimeout, TextDecoder, btoa: (s) => Buffer.from(s, 'binary').toString('base64'), atob: (s) => Buffer.from(s, 'base64').toString('binary'), ...extra };
  win.window = win;
  vm.createContext(win);
  vm.runInContext(SRC, win);
  return win;
}

{
  const w = load();
  const LVI = w.LiveVoiceInterpreter;
  check(LVI.MODEL === 'gemini-4-live-translate', `ngoài app: model mặc định = gemini-4-live-translate (${LVI.MODEL})`);
  check(LVI.DEFAULT_MODELS[1] === 'gemini-3.5-live-translate-preview', 'dự phòng cuối: gemini-3.5-live-translate-preview');
  const c = LVI._internals.modelCandidates('models/gemini-9-live-translate', ['gemini-3.8-live', 'gemini-4-live-translate']);
  check(c.join(',') === 'gemini-9-live-translate,gemini-4-live-translate,gemini-3.5-live-translate-preview', `ứng viên: bỏ tiền tố models/, bỏ model không phải live-translate, không trùng → ${c.join(',')}`);
  const w2 = load({ AppWebView: { models: { first: () => 'gemini-4.2-live-translate', pick: () => ['gemini-4.2-live-translate', 'gemini-4-live-translate'] } } });
  check(w2.LiveVoiceInterpreter.MODEL === 'gemini-4.2-live-translate', 'trong app: model lấy từ bộ chọn model của app');
}

{
  const d = load().LiveVoiceInterpreter._internals.detectHeadset;
  const A = (label, kind = 'audioinput', deviceId = 'x') => ({ label, kind, deviceId });
  check(d([A('Speakerphone'), A('Headset earpiece')]) === '', 'Android chỉ có loa ngoài + loa thoại (Headset earpiece) → không phải tai nghe');
  check(d([A('Speakerphone'), A('Headset earpiece'), A('Wired headset')]) === 'Wired headset', 'Android cắm tai nghe dây → nhận');
  check(d([A('Speakerphone'), A('Bluetooth headset')]) === 'Bluetooth headset', 'Android tai nghe Bluetooth → nhận');
  check(d([A('Default - Speakers (Realtek)', 'audiooutput', 'default'), A('Headphones (Realtek)', 'audiooutput', 'abc')]) === '', 'máy tính: đầu ra mặc định là loa (tai nghe không phải mặc định) → không nhận');
  check(d([A('Default - Headphones (AirPods Pro)', 'audiooutput', 'default')]) !== '', 'máy tính: đầu ra mặc định là tai nghe → nhận');
  check(d([A('', 'audioinput', 'default')]) === '', 'chưa có quyền micro (nhãn rỗng) → không đoán');
}

class FakeWS {
  static log = [];
  static deny = new Set();
  constructor(url) { this.url = url; this.readyState = 0; this.sent = []; setTimeout(() => { this.readyState = 1; this.onopen && this.onopen(); }, 1); }
  send(data) {
    this.sent.push(data);
    const msg = JSON.parse(data);
    if (msg.setup) {
      const model = msg.setup.model.replace('models/', '');
      FakeWS.log.push(model);
      setTimeout(() => {
        if (FakeWS.deny.has(model)) this.onmessage && this.onmessage({ data: JSON.stringify({ error: { code: 404, message: `models/${model} is not found for API version v1beta`, status: 'NOT_FOUND' } }) });
        else this.onmessage && this.onmessage({ data: JSON.stringify({ setupComplete: {} }) });
      }, 2);
    }
  }
  close(code, reason) { if (this.readyState === 3) return; this.readyState = 3; setTimeout(() => this.onclose && this.onclose({ code: code || 1000, reason: reason || '' }), 1); }
}
{
  const reports = [];
  const w = load({ AppWebView: { models: { first: () => null, pick: () => [], report: (m, ok, st) => reports.push([m, ok, st]) } } });
  const LVI = w.LiveVoiceInterpreter;
  FakeWS.log = []; FakeWS.deny = new Set(['gemini-4-live-translate']);
  const events = [];
  const it = new LVI({ WebSocket: FakeWS, getKeys: () => ['k1'], langA: 'vi', langB: 'en', mode: 'auto', storage: { getItem: () => null, setItem() {} },
    on: { model: (x) => events.push(x), error: (e) => events.push({ error: e.message }) } });
  await it.startWithoutMic();
  check(it.model === 'gemini-3.5-live-translate-preview' && it.state === 'live', `404 với gemini-4 → tự lùi sang 3.5 preview và vào trạng thái live (${it.model}, ${it.state})`);
  check(FakeWS.log.filter((m) => m === 'gemini-4-live-translate').length === 2 && FakeWS.log.filter((m) => m.startsWith('gemini-3.5')).length === 2, `chế độ hai chiều: thử 2 phiên với model mới rồi 2 phiên với model dự phòng (${FakeWS.log.join(',')})`);
  check(reports.some((r) => r[0] === 'gemini-4-live-translate' && r[1] === false && r[2] === 404) && reports.some((r) => r[0] === 'gemini-3.5-live-translate-preview' && r[1] === true), 'báo kết quả cho bộ chọn model của app (404 / ok)');
  check(events.some((e) => e.previous === 'gemini-4-live-translate') && it.publicStats().modelFallbacks === 1, 'phát sự kiện model + thống kê modelFallbacks');
  await it.stop();

  FakeWS.log = []; FakeWS.deny = new Set(['gemini-4-live-translate', 'gemini-3.5-live-translate-preview']);
  const it2 = new LVI({ WebSocket: FakeWS, getKeys: () => ['k1'], langA: 'vi', langB: 'en', mode: 'a2b', storage: { getItem: () => null, setItem() {} }, on: {} });
  let err = null;
  try { await it2.startWithoutMic(); } catch (e) { err = e; }
  check(err && err.kind === 'model' && err.message && !/404|gemini|model/i.test(err.message), 'hết model dự phòng → báo lỗi rõ ràng, không lộ tên model hay mã lỗi (không treo)');
}

class FakeClock {
  constructor(t = 1000) { this.t = t; this.q = []; this.id = 0; }
  now() { return this.t; }
  setTimeout(fn, ms) { const id = ++this.id; this.q.push({ id, at: this.t + Math.max(0, ms || 0), fn }); return id; }
  clearTimeout(id) { this.q = this.q.filter((x) => x.id !== id); }
  advance(ms) {
    const end = this.t + ms;
    for (;;) {
      this.q.sort((a, b) => a.at - b.at || a.id - b.id);
      const x = this.q[0];
      if (!x || x.at > end) break;
      this.q.shift(); this.t = Math.max(this.t, x.at); x.fn();
    }
    this.t = end;
  }
}
function makeIt(w, opts = {}) {
  const clock = new FakeClock();
  const t0 = { get v() { return clock.t; }, set v(x) { clock.t = x; } };
  const it = new w.LiveVoiceInterpreter({ WebSocket: FakeWS, getKeys: () => ['k'], clock, storage: { getItem: () => null, setItem() {} }, on: opts.on || {}, outputMode: opts.outputMode, tuning: opts.tuning });
  let playMs = 0, lat = 0;
  const busy = new Set(), enq = [];
  it.player.msUntilIdle = (owner) => (owner == null ? playMs : (busy.has(owner) ? 500 : 0));
  it.player.busyFor = (owner) => busy.has(owner);
  it.player.msSinceEnd = () => Infinity;
  it.player.outputLatencyMs = () => lat;
  it.player.enqueue = (owner) => { enq.push(owner); return 1; };
  it.player.flush = () => {};
  return { it, t0, clock, enq, busy, setPlay: (v) => { playMs = v; }, setLat: (v) => { lat = v; } };
}
function pcm(amp, ms = 20) {
  const n = 16 * ms, b = new Uint8Array(n * 2), dv = new DataView(b.buffer);
  for (let i = 0; i < n; i++) dv.setInt16(i * 2, Math.round((i % 2 ? 1 : -1) * amp * 32767), true);
  return b;
}
let segN = 0;
function mkSeg(it, role, extra = {}) {
  const now = it.now();
  const s = Object.assign({ id: 's' + (segN++), seq: segN, role, sourceLanguage: role === 'A' ? it.langB : it.langA, targetLanguage: role === 'A' ? it.langA : it.langB,
    source: '', translation: '', state: 'translating', startedAt: now, createdAt: now, firstAudioAt: now, latencyMs: 0, audioMs: 0, detected: '', outOfPair: false,
    held: false, heldSince: 0, holdQueue: [], holdMs: 0, dropped: false, overlap: false, closedAt: 0, lastOutAt: now, gen: 0, voicedMs: 500, echo: false, echoReason: '',
    graceMs: 0, graceQueue: null, graceTimer: null, graceDone: false, detectedAt: 0, langEcho: false }, extra);
  it.segs.push(s); it.byId[s.id] = s;
  return s;
}
const F = () => new Float32Array(240);
{
  const w = load();
  const outs = [];
  const { it, t0, setPlay, setLat } = makeIt(w, { on: { output: (o) => outs.push(o) } });
  check(it.outputState().mode === 'auto' && it.outputState().effective === 'speaker' && it.tuning.echoGuard === true, 'mặc định: Tự động → coi như loa ngoài, bật chống vọng (an toàn)');
  check(it.tuning.silenceGate === false, 'mặc định gửi âm thanh liên tục (không chặn im lặng) để Gemini chốt câu ngay');
  const thr = 0.005;
  it.vad.lastSpeechAt = t0.v - 100; it.vad.speechAvg = 0.08;
  setLat(150); setPlay(2000);
  let r = [];
  for (let i = 0; i < 25; i++) { r.push(it._echoGate(0.08, t0.v, 20, thr)); t0.v += 20; }
  check(r.every((x) => x === ''), 'đang nói dở mà máy bắt đầu đọc (dịch song song) → micro vẫn nghe tiếp, không cắt câu');
  r = [];
  for (let i = 0; i < 20; i++) { r.push(it._echoGate(0.004, t0.v, 20, thr)); t0.v += 20; }
  check(r[0] === '' && r.at(-1) === 'gate' && it.echoGated(), 'người nói ngừng (≥ vadHangMs) → lúc đó micro mới nghỉ để chặn tiếng loa');
  check(it.publicStats().echoPassSec > 0, 'thống kê thời gian nghe tiếp khi đang nói (echoPassSec)');
  setPlay(20); it._echoGate(0.004, t0.v, 20, thr);
  setPlay(0); t0.v += 100;
  check(it._echoGate(0.004, t0.v, 20, thr) === 'gate', 'vừa đọc xong: còn chặn trong độ trễ loa + echoTailMs');
  t0.v += 20 + 150 + 300 - 100 + 20;
  check(it._echoGate(0.004, t0.v, 20, thr) === '' && !it.echoGated(), 'hết đuôi ngắn (trễ loa + 300 ms) → mở micro, không giữ tới 1,6 s như trước');
}
{
  const w = load();
  const { it, t0, setPlay } = makeIt(w);
  const thr = 0.005;
  it.vad.lastSpeechAt = t0.v - 5000;
  setPlay(3000);
  let r = [];
  for (let i = 0; i < 30; i++) { r.push(it._echoGate(i % 2 ? 0.02 : 0.045, t0.v, 20, thr)); t0.v += 20; }
  check(r.every((x) => x === 'gate'), 'không ai nói, máy đang đọc → micro nghỉ; đỉnh âm của tiếng vọng không bị tưởng là người nói chen');
  r = [];
  for (let i = 0; i < 9; i++) { r.push(it._echoGate(0.3, t0.v, 20, thr)); t0.v += 20; }
  check(r.includes('barge') && r.indexOf('barge') <= 8 && r.at(-1) === '' && it.publicStats().bargeIns === 1, `người nói chen to hơn hẳn tiếng vọng ~150 ms → mở micro ngay (bargeIns=${it.publicStats().bargeIns})`);
  r = [];
  for (let i = 0; i < 600; i++) { r.push(it._echoGate(0.3, t0.v, 20, thr)); t0.v += 20; }
  check(r.at(-1) !== '' && r.indexOf('gate') > 400, 'nghe tiếp có giới hạn echoPassMaxMs (không mở mãi khi loa quá to)');
}
{
  const w = load();
  const { it, t0, setPlay } = makeIt(w);
  it.state = 'live';
  const fwd = [];
  it._forward = (b) => fwd.push(b);
  it.vad.noise = 0.002; it.vad.lastSpeechAt = t0.v - 5000;
  setPlay(3000);
  for (let i = 0; i < 20; i++) { it.onPcm(pcm(0.02)); t0.v += 20; }
  const zeros = fwd.length === 20 && fwd.every((b) => b.every((x) => x === 0));
  check(zeros && it.stats.echoGuardMs >= 400, 'loa ngoài, micro nghỉ: tiếng loa không lên Gemini, thay bằng im lặng cùng độ dài (dòng âm thanh liên tục)');
  fwd.length = 0;
  for (let i = 0; i < 10; i++) { it.onPcm(pcm(0.4)); t0.v += 20; }
  const real = fwd.filter((b) => b.some((x) => x !== 0));
  check(real.length >= 8, `nói chen: gửi luôn phần đầu câu đang giữ + phần tiếp theo (${real.length} khung thật)`);
  it.setOutputMode('headphones');
  fwd.length = 0;
  for (let i = 0; i < 3; i++) { it.onPcm(pcm(0.02)); t0.v += 20; }
  check(fwd.length === 3 && fwd.every((b) => b.some((x) => x !== 0)), 'tai nghe: micro luôn gửi âm thanh thật khi đang phát');
}
{
  const w = load();
  const { it, t0, setPlay } = makeIt(w, { tuning: { silenceGate: true } });
  it.state = 'live';
  const fwd = [];
  it._forward = (b) => fwd.push(b);
  it.vad.noise = 0.002; it.vad.lastSpeechAt = t0.v - 5000;
  for (let i = 0; i < 10; i++) { it.onPcm(pcm(0.0005)); t0.v += 20; }
  check(fwd.length === 0, 'tiết kiệm quota: im lặng không gửi');
  setPlay(3000);
  for (let i = 0; i < 10; i++) { it.onPcm(pcm(0.02)); t0.v += 20; }
  check(fwd.length === 0, 'tiết kiệm quota + loa ngoài: lúc micro nghỉ không gửi gì');
  it.tuning.silenceGate = false; setPlay(0); t0.v += 2000;
  for (let i = 0; i < 5; i++) { it.onPcm(pcm(0.0005)); t0.v += 20; }
  check(fwd.length === 5 && it.publicStats().silenceGate === false, 'tắt tiết kiệm quota giữa phiên → gửi liên tục ngay');
}
{
  const w = load();
  const { it, t0 } = makeIt(w);
  it.state = 'connecting';
  it.vad.noise = 0.002;
  for (let i = 0; i < 150; i++) { it.onPcm(pcm(0.0005)); t0.v += 20; }
  const silentMs = it.backlogBytes / 32;
  check(silentMs <= 520, `đang kết nối + im lặng 3 s → chỉ giữ ${Math.round(silentMs)} ms (không dồn mấy giây im lặng gửi lên)`);
  for (let i = 0; i < 50; i++) { it.onPcm(pcm(0.2)); t0.v += 20; }
  for (let i = 0; i < 50; i++) { it.onPcm(pcm(0.0005)); t0.v += 20; }
  const ms = it.backlogBytes / 32;
  check(ms >= 2400 && it.backlog.filter((x) => x.sp).length >= 50, `có tiếng nói khi đang kết nối → giữ trọn câu để gửi khi xong (${Math.round(ms)} ms)`);
}
{
  const w = load();
  const { it, enq, busy } = makeIt(w, { outputMode: 'headphones' });
  const rival = mkSeg(it, 'B', { source: 'xin chào bạn khỏe không', translation: 'hello how are you' });
  it.floor = null;
  const seg = mkSeg(it, 'A');
  busy.add(rival.id);
  it._route(seg, F(), 24000, 10);
  check(!seg.graceKind && seg.graceDone, 'tai nghe: không giữ chờ chống vọng (không có đường vọng từ loa)');
  busy.clear(); it.segs.length = 0; it.floor = null; enq.length = 0;

  const w2 = load();
  const m2 = makeIt(w2);
  const it2 = m2.it;
  const rv = mkSeg(it2, 'B', { source: 'xin chào bạn khỏe không', translation: 'hello how are you' });
  m2.busy.add(rv.id); it2.floor = rv.id;
  const s2 = mkSeg(it2, 'A', { detected: 'en', detectedAt: it2.now() });
  check(it2._classify(s2) === 'real' && it2._classify(s2, true) === 'unknown', 'nhận ngôn ngữ khác đích: bình thường coi là thật, nhưng khi có bản dịch đang phát thì chưa kết luận (tiếng vọng cũng là ngôn ngữ khác)');
  it2._route(s2, F(), 24000, 10);
  check(s2.graceKind === 'rival' && s2.graceQueue.length === 1 && !m2.enq.includes(s2.id), 'loa ngoài + câu kia đang phát → giữ chờ ngắn để nhận diện tiếng vọng');
  s2.translation = 'xin chào bạn khỏe không';
  m2.clock.advance(710);
  check(s2.echo && s2.state === 'removed', 'nội dung trùng câu gốc vừa đọc → xác định là tiếng vọng, bỏ');

  const s3 = mkSeg(it2, 'A', { detected: 'en', detectedAt: it2.now() });
  it2._route(s3, F(), 24000, 10);
  s3.translation = 'tôi muốn đặt bàn cho tối nay';
  it2._onOutputText({ role: 'A', seg: s3, target: 'vi' }, '');
  check(s3.graceDone && !s3.echo, 'người nói chen thật (nội dung khác hẳn) → hết chờ ngay khi đủ chữ, không đợi hết thời gian');

  const s4 = mkSeg(it2, 'A');
  it2._route(s4, F(), 24000, 10);
  s4.translation = 'vâng';
  m2.clock.advance(710);
  check(!s4.echo && s4.graceExt, 'chưa đủ chữ để phân biệt → chờ thêm một nhịp (một lần)');
  m2.clock.advance(710);
  check(s4.echo, 'vẫn không rõ khi câu kia đang đọc → bỏ cho an toàn (như cũ)');
}
{
  const w = load();
  const { it, clock, enq } = makeIt(w, { outputMode: 'headphones' });
  const owner = mkSeg(it, 'B', { translation: 'hello there my friend', source: 'chào bạn của tôi' });
  it.floor = owner.id;
  const next = mkSeg(it, 'A', { translation: 'tôi khỏe cảm ơn bạn', source: 'i am fine thank you' });
  it._route(next, F(), 24000, 10);
  check(next.held && enq.length === 0, 'câu kia vừa đọc xong (chưa đóng) → câu mới chờ lượt');
  clock.advance(470);
  check(enq.includes(next.id) && !next.held && it.floor === next.id, 'sau ~450 ms không còn âm thanh mới → câu mới được đọc ngay (trước đây chờ tới 1,6 s)');
  next.lastOutAt = it.now();
  const late = mkSeg(it, 'B', { translation: '', voicedMs: 60 });
  it._route(late, F(), 24000, 10);
  check(!late.echo && late.held, 'câu thật mới đến chưa có chữ → chờ lượt, không bị xóa nhầm là tiếng vọng');
  const dup = mkSeg(it, 'B', { translation: '', voicedMs: 60, langEcho: true, graceDone: true });
  it._route(dup, F(), 24000, 10);
  check(dup.echo, 'câu lặp đúng ngôn ngữ đích (Gemini nhại lại) khi đang có câu thật → vẫn bỏ');
}
{
  class Src { connect() {} start() {} stop() {} disconnect() {} }
  class Ctx { constructor() { this.currentTime = 0; this.state = 'running'; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {} }; } createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } createBufferSource() { return new Src(); } }
  const P = load().LiveVoiceInterpreter._internals.Player;
  const p = new P({ AudioContext: Ctx, leadMs: 200, leadMaxMs: 700 });
  const f = new Float32Array(2400);
  const s1 = p.enqueue('x', f, 24000);
  check(Math.abs(s1 - 0.2) < 1e-6, 'câu mới bắt đầu sau bộ đệm 200 ms');
  p.ctx.currentTime = 0.5;
  p.enqueue('x', f, 24000);
  check(p.stats.underruns === 1 && p.leadMs() >= 390 && p.leadMs() <= 430, `mạng giật giữa câu → nới bộ đệm theo độ trễ thực tế (${p.leadMs()} ms)`);
  p.ctx.currentTime = 5;
  p.enqueue('y', f, 24000);
  check(p.leadMs() < 400 && p.leadMs() >= 200, `câu mới → thu dần bộ đệm về mức gốc (${p.leadMs()} ms)`);
}
{
  const w = load();
  const outs = [];
  const { it } = makeIt(w, { on: { output: (o) => outs.push(o) } });
  it.setOutputMode('headphones');
  check(it.tuning.echoGuard === false && outs.at(-1).effective === 'headphones', 'chọn Tai nghe → micro luôn nghe');
  it.setOutputMode('speaker');
  check(it.outputState().mode === 'speaker' && it.tuning.echoGuard === true, 'chọn Loa ngoài → bật chống vọng');
  it.setOutputMode('auto');
  it.output.detected = 'Bluetooth headset'; it._applyOutput();
  check(it.outputState().effective === 'headphones' && it.tuning.echoGuard === false, 'Tự động + đã nhận tai nghe Bluetooth → không chặn micro');
}
{
  const w = load();
  const { it } = makeIt(w);
  let flushed = 0; it.player.flush = () => { flushed++; };
  const seg = { id: 'g0', seq: 0, state: 'translating', holdQueue: [], graceQueue: [{}], graceMs: 10 };
  const held = { id: 'g1', seq: 1, state: 'final', held: true, holdQueue: [{}], holdMs: 300 };
  it.segs.push(seg, held); it.byId.g0 = seg; it.byId.g1 = held; it.held.push(held); it.floor = 'g0';
  it.skipPlayback();
  check(flushed === 1 && it.held.length === 0 && it.floor === null && seg.skipAudio && held.holdQueue.length === 0, 'Bỏ qua: dừng âm thanh đang phát + xóa phần đang chờ');
  let enq = 0; it.player.enqueue = () => { enq++; };
  it._route(seg, new Float32Array(10), 24000, 100);
  check(enq === 0, 'Bỏ qua: phần âm thanh còn lại của câu đang dịch không phát nữa (phụ đề vẫn giữ)');
  check(it.publicStats().skips === 1, 'thống kê số lần bỏ qua');
}
{
  const w = load();
  const T0 = Date.now();
  class Src { connect() {} start() {} stop() {} disconnect() {} }
  class Ctx { constructor() { this.state = 'running'; this.destination = {}; this.sampleRate = 48000; }
    get currentTime() { return (Date.now() - T0) / 1000; }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; }
    createBuffer(c, n) { return { getChannelData: () => new Float32Array(n) }; } createBufferSource() { return new Src(); }
    resume() { return Promise.resolve(); } close() { return Promise.resolve(); } }
  FakeWS.log = []; FakeWS.deny = new Set();
  const segs = [];
  const it = new w.LiveVoiceInterpreter({ WebSocket: FakeWS, AudioContext: Ctx, getKeys: () => ['k'], langA: 'vi', langB: 'en', mode: 'auto', storage: { getItem: () => null, setItem() {} },
    on: { segment: (s) => segs.push(s) } });
  await it.startWithoutMic();
  const sockB = it.socks.B, sockA = it.socks.A;
  const audioMsgs = (ws) => ws.sent.map((x) => JSON.parse(x)).filter((m) => m.realtimeInput && m.realtimeInput.audio);
  const before = audioMsgs(sockB.ws).length;
  for (let i = 0; i < 10; i++) it.onPcm(pcm(0.2, 20));
  const out = new Uint8Array(24 * 200 * 2), dv = new DataView(out.buffer); for (let i = 0; i < out.length / 2; i++) dv.setInt16(i * 2, (i % 2 ? 1 : -1) * 8000, true);
  const t1 = Date.now();
  sockB.ws.onmessage({ data: JSON.stringify({ serverContent: { inputTranscription: { text: 'xin chào các bạn' }, outputTranscription: { text: 'hello everyone' }, modelTurn: { parts: [{ inlineData: { mimeType: 'audio/pcm;rate=24000', data: Buffer.from(out).toString('base64') } }] } } }) });
  await new Promise((r) => setTimeout(r, 20));
  check(it.player.items.length === 1 && it.player.msUntilIdle() > 0 && Date.now() - t1 < 200, 'bản dịch đầu tiên được phát ngay khi tới (không giữ chờ khi không có câu nào khác đang đọc)');
  for (let i = 0; i < 10; i++) it.onPcm(pcm(0.2, 20));
  it._flushSend();
  const sent = audioMsgs(sockB.ws).slice(before);
  const nonZero = sent.filter((m) => Buffer.from(m.realtimeInput.audio.data, 'base64').some((x) => x !== 0)).length;
  check(sent.length >= 3 && nonZero === sent.length && audioMsgs(sockA.ws).length === audioMsgs(sockB.ws).length, `người dùng vẫn đang nói khi máy bắt đầu đọc → toàn bộ âm thanh thật vẫn gửi cho cả 2 phiên (${nonZero}/${sent.length})`);
  check(segs.some((s) => s.translation === 'hello everyone'), 'phụ đề bản dịch hiện ngay');
  await it.stop();
}
{
  const calls = [];
  const track = { getSettings: () => ({ echoCancellation: true }), stop() {} };
  const stream = { getAudioTracks: () => [track], getTracks: () => [track] };
  const nav = { mediaDevices: { getUserMedia: async (c) => { calls.push(c.audio.echoCancellation); if (c.audio.echoCancellation === 'all') { const e = new Error('bad'); e.name = 'TypeError'; throw e; } return stream; }, enumerateDevices: async () => [{ kind: 'audioinput', label: 'Wired headset', deviceId: 'w' }] } };
  class Ctx { constructor() { this.state = 'running'; this.sampleRate = 48000; this.currentTime = 0; this.destination = {}; }
    createGain() { return { gain: { value: 1 }, connect() {}, disconnect() {} }; } createMediaStreamSource() { return { connect() {}, disconnect() {} }; }
    createScriptProcessor() { return { connect() {}, disconnect() {} }; } createBuffer() { return {}; } createBufferSource() { return { connect() {}, start() {} }; } resume() { return Promise.resolve(); } close() { return Promise.resolve(); } }
  const w = load();
  const outs = [];
  const it = new w.LiveVoiceInterpreter({ navigator: nav, AudioContext: Ctx, getKeys: () => ['k'], storage: { getItem: () => null, setItem() {} }, on: { output: (o) => outs.push(o) } });
  await it.openMic();
  await new Promise((r) => setTimeout(r, 5));
  check(calls.join(',') === 'all,true', `micro: xin khử vọng 'all' trước, không được thì true (${calls.join(',')})`);
  check(it.outputState().effective === 'headphones' && it.outputState().device === 'Wired headset', 'sau khi có quyền micro: tự nhận tai nghe dây → chế độ tai nghe');
  await it._closeMic(); it._stopDeviceWatch();
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
