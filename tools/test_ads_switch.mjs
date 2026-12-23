#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/ads.js'), 'utf8');
const REAL = 'ca-app-pub-0000000000000000', TEST = 'ca-app-pub-3940256099942544';
const CONFIG = { enabled: true, testing: false, banner: `${REAL}/1`, interstitial: `${REAL}/2`, rewarded: `${REAL}/3`, appOpen: `${REAL}/4`, native: `${REAL}/5`, bannerDelaySec: 0, testDevices: ['DEVICE'] };
let passed = 0, failed = 0;
const check = (ok, msg, extra) => { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra ? ' → ' + extra : '')); };
const tick = (ms = 20) => new Promise((r) => setTimeout(r, ms));

function makeApp(opts = {}) {
  const calls = [], feeds = [], store = new Map(), on = {};
  const AdMob = new Proxy({}, { get: (_, name) => (name === 'then' ? undefined : (arg, fn) => {
    if (name === 'addListener') return { remove() {} };
    calls.push({ name, arg });
    if (name === 'requestConsentInfo') return opts.consent ? opts.consent() : Promise.resolve({ canRequestAds: true });
    return Promise.resolve({});
  }) });
  const AdsSwitch = {
    addListener: (n, f) => { on[n] = f; return { remove() {} }; },
    getState: () => (opts.fail ? Promise.reject(new Error('no plugin')) : Promise.resolve(opts.state)),
  };
  const el = () => ({ hidden: true, classList: { add() {}, remove() {} }, querySelector: () => ({}), style: { setProperty() {} } });
  const slot = el();
  const window = {
    AppI18n: { t: (k) => k, lazy: (o) => o },
    Capacitor: { isNativePlatform: () => opts.native !== false, Plugins: { AdMob, AdsSwitch }, registerPlugin: () => { throw new Error('missing'); } },
    capacitorStripe: { NativeAdFeed: { create: async (o) => { feeds.push(o); return { addListener() {}, attach() {}, destroy: async () => {}, pause: async () => {}, resume() {} }; } } },
    AppPro: { ready: true, isPro: () => !!opts.pro },
  };
  const ctx = vm.createContext({
    window, console: { warn() {}, log() {} }, setTimeout: (f, ms) => { const t = setTimeout(f, ms >= 15000 ? 5 : ms); t.unref(); return t; }, clearTimeout,
    fetch: async () => ({ ok: true, json: async () => ({ ...CONFIG, ...(opts.config || {}) }) }),
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, v), removeItem: (k) => store.delete(k) },
    document: { documentElement: el(), getElementById: () => slot, querySelector: () => null, querySelectorAll: () => [], addEventListener() {}, visibilityState: 'visible' },
  });
  vm.runInContext(SRC, ctx);
  return { Ads: window.Ads, calls, feeds, change: (s) => on.change(s), names: () => calls.map((c) => c.name) };
}
const idsOf = (a) => a.calls.map((c) => c.arg && c.arg.adId).concat(a.feeds.map((f) => f.adId)).filter(Boolean);

for (const [label, opts] of [
  ['ads_enabled = false', { state: { enabled: false, debug: false } }],
  ['đọc công tắc bị lỗi', { fail: true }],
  ['công tắc trả dữ liệu lạ', { state: { enabled: 'true', debug: false } }],
  ['không phải app Android', { native: false, state: { enabled: true, debug: false } }],
  ['ADS_ENABLED tắt lúc build', { state: { enabled: true, debug: false }, config: { enabled: false } }],
  ['người dùng PRO', { state: { enabled: true, debug: false }, pro: true }],
]) {
  const a = makeApp(opts);
  await a.Ads.start({}); await tick();
  a.Ads.markBreak('quiz'); a.Ads.onView('home'); await a.Ads.beforeAction('nav'); await a.Ads.lessonBreak(1e9); await a.Ads.maybeAppOpen(1e9);
  a.Ads.prepareInterstitial(); await a.Ads.prepareReward(); a.Ads.prepareAppOpen(); await a.Ads.showRewarded('teacher'); await tick();
  check(a.calls.length === 0 && a.feeds.length === 0, `${label}: không gọi plugin AdMob lần nào`, a.names().join());
  if (!opts.pro) check(!a.Ads.rewardSupported(), `${label}: không bắt xem video thưởng để mở lượt miễn phí`);
}

{
  const a = makeApp({ state: { enabled: true, debug: false } });
  await a.Ads.start({}); await tick(60);
  check(a.names().includes('initialize') && a.names().includes('showBanner') && a.feeds.length === 1, 'ads_enabled = true: khởi tạo và tải quảng cáo');
  check(idsOf(a).length >= 5 && idsOf(a).every((x) => x.startsWith(REAL)), 'bản phát hành dùng mã quảng cáo thật', idsOf(a).join());
  a.change({ enabled: false }); await tick();
  const n = a.calls.length;
  check(a.names().includes('removeBanner') && !a.Ads.rewardSupported(), 'tắt từ xa khi đang chạy: gỡ banner, bỏ video thưởng');
  a.Ads.interReady = false; a.Ads.rewardReady = false; a.Ads.appOpenReady = false;
  a.Ads.prepareInterstitial(); await a.Ads.prepareReward(); a.Ads.prepareAppOpen(); a.Ads.onView('home'); await a.Ads.maybeAppOpen(1e9); await a.Ads.showRewarded('teacher'); await tick();
  check(a.calls.length === n, 'sau khi tắt: không còn lệnh AdMob mới', a.names().slice(n).join());
  a.change({ enabled: true }); await tick(60);
  check(a.names().filter((x) => x === 'initialize').length === 1 && a.names().filter((x) => x === 'showBanner').length === 2, 'bật lại từ xa: quảng cáo chạy lại, không khởi tạo lần hai');
}

{
  const a = makeApp({ state: { enabled: false, debug: false } });
  await a.Ads.start({}); a.change({ enabled: true }); await tick(60);
  check(a.names().includes('initialize'), 'bật từ xa khi app đang mở: khởi tạo ngay, không cần mở lại app');
}

{
  let release; const gate = new Promise((r) => { release = r; });
  const a = makeApp({ state: { enabled: true, debug: false }, consent: () => gate });
  const started = a.Ads.start({}); await tick();
  a.change({ enabled: false }); release({ canRequestAds: true }); await started; await tick();
  check(!a.names().includes('initialize'), 'tắt trong lúc đang hỏi đồng ý: không gọi MobileAds.initialize', a.names().join());
}

{
  const a = makeApp({ state: { enabled: true, debug: true } });
  await a.Ads.start({}); await tick(60);
  const ids = idsOf(a);
  const loads = a.calls.filter((c) => /^(showBanner|prepare)/.test(c.name));
  check(a.names().includes('loadAppOpen') && ids.length >= 4 && ids.every((x) => x.startsWith(TEST)), 'bản Debug: mọi mã gửi đi là mã test của Google, gồm cả quảng cáo mở app', ids.join());
  check(loads.length >= 3 && loads.every((c) => c.arg.isTesting === true) && a.feeds.every((f) => f.isTesting === true && !f.adId), 'bản Debug: mọi lệnh tải đều bật isTesting');
}

console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
