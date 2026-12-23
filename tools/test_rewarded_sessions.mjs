#!/usr/bin/env node
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url).pathname, read = (f) => fs.readFileSync(ROOT + f, 'utf8');
const APP = read('src/app.js'), GATE = APP.slice(APP.indexOf('  const SessionGate = {'), APP.indexOf('  const WebApp = {'));
const PRODUCT = JSON.parse(read('bot/product.json')), VI = JSON.parse(read('bot/i18n/vi/app.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
let pass = 0, bad = 0;
const check = (ok, msg, extra) => { ok ? pass++ : bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); };

function fakeAdMob() {
  const L = {};
  const emit = (n, d) => (L[n] || []).slice().forEach((f) => f(d));
  const M = {
    mode: 'full', loads: 0, shows: 0, rewardResolves: true, listeners: L,
    count: (n) => (L[n] || []).length,
    addListener(n, f) { (L[n] = L[n] || []).push(f); return Promise.resolve({ remove() { L[n] = (L[n] || []).filter((x) => x !== f); } }); },
    async requestConsentInfo() { if (M.consentError) throw new Error(M.consentError); return { status: 'NOT_REQUIRED', isConsentFormAvailable: false, canRequestAds: true, privacyOptionsRequirementStatus: 'NOT_REQUIRED' }; },
    async showConsentForm() { if (M.formError) throw new Error(M.formError); return { status: 'OBTAINED', canRequestAds: M.cachedCanRequest !== false }; },
    async initialize(o) { M.init = o; },
    async showBanner() {}, async hideBanner() {}, async resumeBanner() {}, async removeBanner() {},
    async prepareInterstitial() { return {}; },
    async loadAppOpen() { return {}; },
    async prepareRewardVideoAd(o) {
      M.loads++; M.rewardOpts = o;
      if (M.mode === 'nofill') { setTimeout(() => emit('onRewardedVideoAdFailedToLoad', { code: 3 }), 5); throw new Error('No fill'); }
      setTimeout(() => emit('onRewardedVideoAdLoaded', {}), 5);
      return {};
    },
    showRewardVideoAd() {
      M.shows++;
      if (M.mode === 'showfail') { setTimeout(() => emit('onRewardedVideoAdFailedToShow', {}), 5); return Promise.reject(new Error('Failed to show')); }
      emit('onRewardedVideoAdShowed', {});
      if (M.mode === 'skip') return new Promise(() => { setTimeout(() => emit('onRewardedVideoAdDismissed', {}), 20); });
      if (M.mode === 'event-only') return new Promise(() => { setTimeout(() => { emit('onRewardedVideoAdReward', { type: 'session', amount: 1 }); emit('onRewardedVideoAdDismissed', {}); }, 20); });
      if (M.mode === 'late-reward') return new Promise(() => { setTimeout(() => { emit('onRewardedVideoAdDismissed', {}); setTimeout(() => emit('onRewardedVideoAdReward', { type: 'session', amount: 1 }), 100); }, 20); });
      return new Promise((res) => { setTimeout(() => { const r = { type: 'session', amount: 1 }; emit('onRewardedVideoAdReward', r); res(r); emit('onRewardedVideoAdDismissed', {}); }, 20); });
    },
  };
  return M;
}

function boot(o = {}) {
  const store = o.store || new Map(), adm = Object.assign(fakeAdMob(), o.adm || {}), log = { asked: [], toasts: [], net: [], wall: 0 }, el = () => ({ hidden: true, dataset: {}, style: { setProperty() {} }, classList: { add() {}, remove() {} }, setAttribute() {}, addEventListener() {}, append() {}, remove() {}, focus() {}, querySelector: () => ({ scrollTop: 0 }), querySelectorAll: () => [] });
  const t = (k, v) => String(VI[k.replace('@@', '')] ?? k).replace(/\{(\w+)\}/g, (_, n) => (v && v[n] != null ? v[n] : ''));
  const w = {
    console: { log() {}, info() {}, warn() {}, error: console.error }, setTimeout, clearTimeout, TextEncoder, TextDecoder, Date, Math, JSON, Promise, Set, Map, Array, Object, Number, String, navigator: { onLine: o.online !== false },
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetch: async (u, init) => { log.net.push([String(u), init && init.body]); return { ok: true, json: async () => (/app\.config/.test(u) ? { pro: { rcKey: o.rcKey || '', entitlement: 'pro' } } : Object.assign({ enabled: true, testing: true, rewarded: 'unit', rewardLoadWaitSec: 3 }, o.ads || {})) }; },
    document: { readyState: 'complete', hidden: false, body: { appendChild() {}, append() {} }, documentElement: el(), addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: el },
    Capacitor: { isNativePlatform: () => o.native !== false, isPluginAvailable: (n) => n === 'Purchases' && !!o.shop, Plugins: { AdMob: adm, Purchases: o.shop, AdsSwitch: { addListener() {}, getState: async () => ({ enabled: o.adsOn !== false, debug: false }) } }, registerPlugin: () => adm },
    AppI18n: { t, lazy: (x) => x, fmt: { number: String, date: String, time: String } }, AppProduct: Object.assign({}, PRODUCT, o.product || {}), AppHost: { toast: (x) => log.toasts.push(x) }, atob: globalThis.atob,
  };
  w.window = w; w.parent = w; vm.createContext(w);
  w.dialog = async (x) => { log.asked.push(x); return (o.answers || []).length ? o.answers.shift() : o.answer || 'watch'; };
  w.toast = (x) => log.toasts.push(x); w.Lx = t; w.$ = () => ({ hidden: true });
  for (const f of ['src/ads.js', 'src/premium.js']) vm.runInContext(read(f), w, { filename: f });
  vm.runInContext(GATE + '\nwindow.SessionGate = SessionGate;', w);
  w.AppPro.openPaywall = () => { log.wall++; };
  w.AppWebView = { session: { admit: (k) => w.SessionGate.admit(k), commit: (id) => w.AppPro.tickets.commit(id), release: (id) => w.AppPro.tickets.release(id) } };
  w.setInterval = () => 1; w.clearInterval = () => {};
  vm.runInContext(read('bot/webapp/live_call.js'), w);
  return { w, adm, log, store, P: w.AppPro, Ads: w.Ads, Calls: w.LiveCall };
}
const start = async (o) => { const x = boot(o); await x.Ads.start({ toast() {} }); await sleep(40); return x; };
const api = (url, body) => ({ method: 'POST', url, bodyText: JSON.stringify(body || {}) });
const SETUP = { teacher: api('/api/vip/teacher/live/setup', { channel: 'teacher_live' }), voice: api('/api/vip/teacher/live/setup', { channel: 'voice_live' }), interp: api('/api/vip/translator/start') };

console.log('Cấu hình Free');
check(JSON.stringify(PRODUCT.free) === '{"freeLimit":0,"freeInterp":0,"freeTeacherMin":4,"freeSessionMin":4,"freeInterpMin":4}', 'một nguồn cấu hình: không giới hạn số cuộc, 4 phút mỗi cuộc');
check(!/consume|quotaUrl|vz_pro_quota|cycleDays/.test(read('src/premium.js') + read('src/app.js') + read('src/persist.js')) && !fs.existsSync(ROOT + 'tools/pro-quota-worker'), 'không còn bộ đếm số cuộc trên máy hay máy chủ');

console.log('Mỗi cuộc gọi một video, mỗi video một vé');
{
  const x = await start();
  check(x.log.asked.length === 0 && x.adm.shows === 0, 'mở app, mở phòng giáo viên: không mời xem video');
  for (const kind of ['teacher', 'voice', 'interp']) {
    const ok = [];
    for (let n = 1; n <= 101; n++) {
      if (n > 7 && n < 99) { x.P.tickets.grant(kind, x.Ads.issueToken('rw_')); }
      const c = x.Calls.begin(kind);
      ok.push(await c.admit() && x.P.beforeApi(SETUP[kind]) === null);
      c.run(true); c.close(); await sleep(n < 8 ? 25 : 0);
    }
    check(ok.every(Boolean) && ok.length === 101, `${VI['rw.title_' + kind]}: cuộc thứ 1, 6, 100, 101 đều gọi được`, ok.indexOf(false));
  }
  check(x.log.net.every(([u]) => /config\.json/.test(u)), 'không gửi yêu cầu trừ lượt nào', x.log.net.at(-1));
  const texts = ['Xem video để bắt đầu một cuộc gọi nói chuyện với giáo viên, tối đa 4 phút.', 'Xem video để bắt đầu một cuộc gọi Hội thoại Live, tối đa 4 phút.', 'Xem video để bắt đầu một cuộc gọi Phiên dịch Live, tối đa 4 phút.'];
  check(texts.every((m) => x.log.asked.some((d) => d.message === m)) && !x.log.asked.some((d) => /còn|lượt|tháng|\/\d/.test(d.message)), 'lời mời đúng câu đã chốt, không nhắc số lượt còn lại');
}
{
  const x = await start(), c = x.Calls.begin('teacher');
  await c.admit(); c.run(true);
  check(x.P.beforeApi(SETUP.voice).status === 403 && x.P.beforeApi(SETUP.interp).status === 403, 'vé giáo viên không dùng cho hai tính năng kia');
  c.close();
  check(x.P.beforeApi(SETUP.teacher).status === 403 && !x.P.tickets.available('teacher'), 'xong cuộc gọi thì vé hết, gọi thẳng máy chủ bị chặn');
  await sleep(30);
  const [a, b] = await Promise.all([x.w.SessionGate.admit('voice'), x.w.SessionGate.admit('voice')]);
  check([a, b].filter(Boolean).length === 1 && x.log.asked.length === 2, 'bấm hai lần chỉ có một lời mời, một phiên');
}
{
  const x = await start(), c = x.Calls.begin('interp');
  await c.admit(); const shows = x.adm.shows; c.close();
  check(x.P.tickets.available('interp'), 'chưa kết nối mà rời đi: vé còn nguyên');
  const d = x.Calls.begin('interp'); await d.admit();
  check(x.adm.shows === shows && d.admitted, 'gọi lại dùng vé cũ, không xem video lần hai');
  const y = boot({ store: x.store });
  check(y.P.tickets.available('interp'), 'app bị đóng trước khi kết nối: mở lại vẫn còn vé');
  d.run(true); d.close();
  check(!boot({ store: x.store }).P.tickets.available('interp'), 'đã kết nối thì vé không quay lại');
}

console.log('Video không xem hết, trùng tín hiệu, không có video');
{
  const x = await start({ answers: ['watch', 'cancel'], adm: { mode: 'skip' } });
  check((await x.w.SessionGate.admit('teacher')) === null && !x.P.tickets.available('teacher') && x.log.asked[1].message === VI['rw.no_reward'], 'đóng video giữa chừng: không kết nối, được mời xem lại');
  x.adm.mode = 'full'; await sleep(30);
  const r = await x.Ads.showRewarded('teacher');
  check(x.P.tickets.grant('teacher', r.token) && !x.P.tickets.grant('teacher', r.token) && x.P.tickets.reserve('teacher'), 'tín hiệu thưởng đến hai lần chỉ có một vé');
  check(!x.P.tickets.grant('teacher', 'rw_gia'), 'mã giả không đổi được vé');
}
{
  const x = await start({ answer: 'cancel' });
  check((await x.w.SessionGate.admit('voice')) === null && x.adm.shows === 0, 'từ chối xem: không có quảng cáo, không gọi');
}
{
  const x = await start({ adm: { mode: 'nofill' } });
  check(!!(await x.w.SessionGate.admit('teacher')), 'không tải được video: được vào một cuộc');
  const y = await start({ adm: { mode: 'showfail' }, answers: ['watch', 'cancel'] });
  check((await y.w.SessionGate.admit('teacher')) === null, 'video lỗi khi phát: chưa có vé, được thử lại');
}
{
  const x = await start({ online: false });
  check((await x.w.SessionGate.admit('teacher')) === null && x.log.asked.length === 0 && x.log.toasts.includes(VI['rw.offline']), 'mất mạng: báo rõ, không mời xem video');
}

console.log('PRO, bản nội bộ và bộ đếm cũ');
{
  const store = new Map([['vz_pro_quota_v1', JSON.stringify({ start: Date.now(), used: { teacher: 99, voice: 99, interp: 99 } })]]);
  const x = await start({ store }); const c = x.Calls.begin('teacher');
  check(await c.admit() && c.minutes === 4, 'bộ đếm của bản cũ không chặn cuộc gọi mới');
}
{
  const shop = { configure: async () => {}, addCustomerInfoUpdateListener: async () => {}, getOfferings: async () => ({}), getCustomerInfo: async () => ({ customerInfo: { entitlements: { active: { pro: { isActive: true, productIdentifier: 'yearly', willRenew: true } } } } }) };
  const x = await start({ shop, rcKey: 'goog_x', product: { stage: 'public' } }); await sleep(30);
  const c = x.Calls.begin('voice');
  check(x.P.isPro() && await c.admit() && x.log.asked.length === 0 && x.adm.shows === 0 && c.minutes === 0 && c.left() === Infinity, 'PRO: không video, không giới hạn thời gian');
  check(x.Ads.adFree(), 'PRO: không quảng cáo');
}
{
  const x = await start({ adsOn: false, ads: { enabled: false, rewarded: '', simulateReward: true } });
  check(x.Ads.simulated() && x.P.tickets.required('teacher') && x.adm.loads === 0 && !x.adm.init, 'bản nội bộ dùng video giả lập, không gọi AdMob');
  const early = boot({ adsOn: false, ads: { enabled: false, rewarded: '', simulateReward: true }, answer: 'cancel' });
  check(!early.Ads.started && await early.w.SessionGate.admit('teacher') === null && early.log.asked.length === 1, 'gọi ngay khi app vừa mở: vẫn hỏi xem video');
  x.P.tryPro(true); check(x.P.isPro() && !x.P.tickets.required('teacher'), 'bản nội bộ: bật thử PRO được mà không thanh toán'); x.P.tryPro(false); check(!x.P.isPro(), 'tắt thử PRO');
  const y = boot({ store: new Map([['vz_pro_state_v1', JSON.stringify({ active: true, source: 'dev', checkedAt: Date.now() })]]), product: { stage: 'public' } }); await sleep(20);
  check(!y.P.isPro() && !y.P.canTry(), 'bản công khai: trạng thái thử không có tác dụng');
}

console.log('Quảng cáo toàn màn hình không chen ngang');
{
  const x = await start(); const A = x.Ads; A.interReady = true; A.sessionStart = 0; A.markBreak('webapp');
  check(A.capsOk(), 'nghỉ giữa hai phần học: được phép');
  A.block('webapp', true); check(!A.capsOk(), 'đang mở bài học: không chen'); A.block('webapp', false);
  A.block('recording', true); check(!A.capsOk(), 'đang thu âm: không chen'); A.block('recording', false);
  x.w.document.querySelectorAll = (s) => (s === 'audio' ? [{ paused: false }] : []); check(!A.capsOk(), 'đang phát audio: không chen'); x.w.document.querySelectorAll = () => [];
  A.noteFsEnd(); check(!A.capsOk(), 'vừa xem video thưởng: không chen');
  check(!/watchForAdFree|lessonBreak/.test(read('src/ads.js')) && /isCallSrc\(src\)\) await ads\(\)\.beforeAction/.test(APP), 'không thưởng tắt quảng cáo, không quảng cáo khi mở trang gọi');
}

console.log(`\n${pass} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
