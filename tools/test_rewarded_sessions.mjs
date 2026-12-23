#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ADS = fs.readFileSync(path.join(ROOT, 'src/ads.js'), 'utf8');
const PREMIUM = fs.readFileSync(path.join(ROOT, 'src/premium.js'), 'utf8');
const APPJS = fs.readFileSync(path.join(ROOT, 'src/app.js'), 'utf8');
const GATE = APPJS.slice(APPJS.indexOf('  const SessionGate = {'), APPJS.indexOf('  const WebApp = {'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
let pass = 0, fail = 0;
const check = (ok, msg, extra) => { ok ? pass++ : fail++; console.log((ok ? '✅ ' : '❌ ') + msg + (!ok && extra !== undefined ? '  → ' + String(extra).slice(0, 300) : '')); };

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

function boot(store, opts = {}) {
  const adm = Object.assign(fakeAdMob(), opts.adm || {});
  const { AppI18n } = makeI18n('vi');
  AppI18n.fmt = { number: (n) => String(n), date: (d) => new Date(d).toISOString(), time: (d) => new Date(d).toISOString() };
  const el = () => { const e = { hidden: true, innerHTML: '', scrollTop: 0, dataset: {}, classList: { add() {}, remove() {}, toggle() {} }, style: { setProperty() {} }, querySelectorAll: () => [], appendChild() {}, addEventListener() {}, setAttribute() {}, remove() {} }; e.querySelector = () => e; return e; };
  const sandbox = {
    console, setTimeout, clearTimeout, TextEncoder, TextDecoder, URL, Intl, Date, Math, JSON, Promise, Set, Map,
    crypto: globalThis.crypto,
    localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    fetch: async (u, init) => { if (opts.log) opts.log.push({ url: String(u), body: init && init.body ? String(init.body) : '' }); return { ok: true, json: async () => (String(u).startsWith('app.config.json')
      ? { pro: opts.pro || { rcKey: 'goog_test', entitlement: 'pro', freeLimit: 5, freeInterp: 2, cycleDays: 30, freeTeacherMin: 3, freeSessionMin: 3, freeInterpMin: 3, lockExam: true } }
      : String(u).includes('/v1/quota') ? { ok: true, now: Date.now(), cycleStart: 0, used: { teacher: 0, voice: 0, interp: 0 }, refundsLeft: 3 }
      : Object.assign({ enabled: true, testing: true, rewardLoadWaitSec: 3 }, opts.ads || {})) }; },
    document: {
      readyState: 'complete', hidden: false, visibilityState: 'visible', body: { appendChild() {} }, documentElement: { style: { setProperty() {} } },
      addEventListener() {}, querySelectorAll: () => [], querySelector: () => null, getElementById: () => null, createElement: el,
    },
    Capacitor: { isNativePlatform: () => true, isPluginAvailable: () => false, Plugins: { AdMob: adm, AdsSwitch: { addListener() {}, getState: async () => ({ enabled: true, debug: false }) } }, registerPlugin: () => adm },
    AppI18n, AppHost: { toast(t) { if (opts.toasts) opts.toasts.push(String(t)); }, openExternal() {}, openWebApp() {} },
  };
  sandbox.window = sandbox;
  vm.createContext(sandbox);
  vm.runInContext(ADS, sandbox, { filename: 'ads.js' });
  vm.runInContext(PREMIUM, sandbox, { filename: 'premium.js' });
  return { W: sandbox, Ads: sandbox.Ads, P: sandbox.AppPro, adm };
}

const setupReq = (channel) => ({ method: 'POST', url: '/api/vip/teacher/live/setup', bodyText: JSON.stringify({ channel }) });
const okRes = (sid) => ({ status: 200, body: new TextEncoder().encode(JSON.stringify({ ok: true, session_id: sid })) });
const decode = (r) => JSON.parse(new TextDecoder().decode(r.body));

console.log('Bỏ hẳn phần thưởng "tắt quảng cáo 2 giờ"');
check(!/watchForAdFree|adFreeLabel|armAdFreeEnd|rewardAdFreeHours|'adfree'/.test(ADS), 'ads.js không còn watchForAdFree / adFreeLabel / armAdFreeEnd / rewardAdFreeHours / phần thưởng adfree');
check(!/vz_ads_free_until'\s*,/.test(ADS) && /removeItem\('vz_ads_free_until'\)/.test(ADS), 'ads.js chỉ còn dọn khóa vz_ads_free_until cũ, không ghi thời hạn mới');
const store = new Map();
store.set('vz_ads_free_until', String(Date.now() + 3 * 3600e3));
let { W, Ads, P, adm } = boot(store);
await Ads.start({ toast() {} });
await sleep(80);
check(!store.has('vz_ads_free_until'), 'Bản cũ còn vz_ads_free_until → bị xóa khi khởi động, không còn được miễn quảng cáo');
check(Ads.adFree() === false && Ads.ready, 'Người dùng FREE: adFree() = false, AdMob đã sẵn sàng');
check(typeof Ads.watchForAdFree === 'undefined' && typeof Ads.adFreeLabel === 'undefined', 'Ads không còn hàm xem video để tắt quảng cáo');

console.log('Video thưởng: chỉ cấp khi AdMob xác nhận phần thưởng và quảng cáo đã đóng');
check(Ads.rewardSupported() === true, 'Android + có ad unit Rewarded → bắt buộc xem video để nhận buổi');
await sleep(30);
let r = await Ads.showRewarded('voice');
check(r.status === 'rewarded' && /^rw_/.test(r.token), 'Xem hết video → status rewarded + mã phần thưởng một lần', JSON.stringify(r));
check(Ads.fullscreen === false && !Ads.fsBusy(), 'Sau khi đóng: trả lại khóa toàn màn hình (không treo nút)');
check(adm.count('onRewardedVideoAdReward') === 0 && adm.count('onRewardedVideoAdDismissed') === 0, 'Dọn listener Reward/Dismissed đúng một lần sau mỗi quảng cáo', adm.count('onRewardedVideoAdDismissed'));
check(Ads.redeem(r.token) === true && Ads.redeem(r.token) === false, 'Một mã phần thưởng chỉ đổi được đúng 1 lần (Promise + sự kiện không cấp trùng)');
await sleep(30);
adm.mode = 'skip';
r = await Ads.showRewarded('voice');
check(r.status === 'dismissed' && !r.token, 'Đóng quảng cáo trước khi nhận thưởng → không có mã thưởng', JSON.stringify(r));
await sleep(30);
adm.mode = 'event-only';
r = await Ads.showRewarded('teacher');
check(r.status === 'rewarded' && r.token, 'Plugin chỉ phát sự kiện Reward (Promise chưa resolve) → vẫn nhận đúng 1 phần thưởng khi quảng cáo đóng', JSON.stringify(r));
await sleep(30);
adm.mode = 'late-reward';
r = await Ads.showRewarded('teacher');
check(r.status === 'rewarded', 'Sự kiện Reward đến ngay sau Dismissed (≤ 0,4 s) vẫn được ghi nhận', JSON.stringify(r));
await sleep(30);
adm.mode = 'showfail';
r = await Ads.showRewarded('voice');
check(r.status === 'failed' && !r.token, 'Lỗi khi hiển thị → failed, không cấp thưởng', JSON.stringify(r));
await sleep(30);
adm.mode = 'full';
const shows0 = adm.shows;
const [a1, a2] = await Promise.all([Ads.showRewarded('voice'), Ads.showRewarded('voice')]);
check(a1.status === 'rewarded' && a2.status === 'busy' && adm.shows === shows0 + 1, 'Bấm liên tục: chỉ 1 quảng cáo được mở, lần bấm thứ 2 trả busy', JSON.stringify([a1.status, a2.status, adm.shows - shows0]));
Ads.redeem(a1.token);
await sleep(40);
adm.mode = 'nofill'; Ads.rewardReady = false;
const t0 = Date.now();
r = await Ads.showRewarded('voice');
check((r.status === 'nofill' || r.status === 'timeout') && Date.now() - t0 < 4500, 'Không có quảng cáo để phân phối → báo nofill/timeout, không treo', JSON.stringify(r));
check(/^nv_/.test(r.token) && Ads.redeem(r.token) === true && Ads.redeem(r.token) === false, 'Không tải được video → cấp mã vào học một lần (nv_)', JSON.stringify(r));
adm.mode = 'full';
Ads.premium = true;
r = await Ads.showRewarded('voice');
check(r.status === 'premium' && !r.token, 'PRO: không phát video thưởng');
Ads.premium = false;

console.log('Ticket teacher_session / voice_session');
check(P.tickets.required('voice') && P.tickets.required('teacher') && P.tickets.required('interp'), 'Gặp giáo viên, Hội thoại Live và Phiên dịch Live đều cần ticket');
check(P.tickets.grant('voice', 'rw_fake') === false && P.tickets.available('voice') === 0, 'Không thể tự cấp ticket bằng mã giả (iframe/console)');
await sleep(30);
r = await Ads.showRewarded('voice');
check(P.tickets.grant('voice', r.token) === true && P.tickets.available('voice') === 1, 'Video hợp lệ → đúng 1 ticket voice_session');
check(P.tickets.grant('voice', r.token) === false && P.tickets.available('voice') === 1, 'Dùng lại cùng mã → không cấp thêm');
check(P.tickets.available('teacher') === 0, 'Ticket Hội thoại Live không mở khóa Gặp giáo viên');
let ctx = {};
let blocked = await P.beforeApi(setupReq('teacher_live'), ctx);
check(blocked && blocked.status === 403 && decode(blocked).reward_required === true && decode(blocked).feature === 'teacher' && !ctx.ticket, 'Bắt đầu buổi giáo viên khi chỉ có ticket Live → 403 reward_required, không lấy nhầm ticket', blocked && blocked.status);
const usedBefore = P.quota('voice').used;
const c1 = {}, c2 = {};
const b1 = await P.beforeApi(setupReq('voice_live'), c1);
const b2 = await P.beforeApi(setupReq('voice_live'), c2);
check(b1 === null && c1.ticket && b2 && b2.status === 403, 'Hai yêu cầu cùng lúc: chỉ 1 yêu cầu đặt chỗ được ticket, yêu cầu kia bị chặn', JSON.stringify([b1 && b1.status, b2 && b2.status]));
P.afterApi(setupReq('voice_live'), { status: 500, body: new TextEncoder().encode('{"ok":false}') }, c1);
check(P.tickets.available('voice') === 1 && P.quota('voice').used === usedBefore, 'Kết nối/khởi tạo thất bại trước khi có session_id → hoàn ticket, không trừ lượt');
ctx = {};
await P.beforeApi(setupReq('voice_live'), ctx);
P.afterApi(setupReq('voice_live'), null, ctx);
check(P.tickets.available('voice') === 1, 'Lỗi mạng (không có phản hồi) → ticket được trả lại');
ctx = {};
await P.beforeApi(setupReq('voice_live'), ctx);
P.afterApi(setupReq('voice_live'), okRes('sess-1'), ctx);
check(P.tickets.available('voice') === 0 && P.quota('voice').used === usedBefore + 1, 'Phiên bắt đầu thành công → tiêu thụ đúng 1 ticket + 1 lượt quota');
P.afterApi(setupReq('voice_live'), okRes('sess-1'), ctx);
check(P.quota('voice').used === usedBefore + 1, 'Gọi lại afterApi cùng ngữ cảnh không trừ lượt / ticket lần nữa', P.quota('voice').used);
blocked = await P.beforeApi(setupReq('voice_live'), {});
check(blocked && blocked.status === 403, 'Một ticket không thể dùng cho phiên thứ hai');
await P.beforeApi({ method: 'POST', url: '/api/vip/teacher/live/end', bodyText: JSON.stringify({ session_id: 'sess-1', learner_turns: 0, duration_sec: 5 }) }, {});
check(P.tickets.available('voice') === 1, 'Buổi hỏng ngay đầu (chưa nói câu nào, < 60 s) → ticket được hoàn cùng lượt quota');

console.log('Lưu bền ticket');
ctx = {};
await P.beforeApi(setupReq('voice_live'), ctx);
check(JSON.parse(store.get('vz_pro_tickets_v1')).some((t) => t.state === 'reserved'), 'Ticket đang đặt chỗ được ghi xuống bộ nhớ');
({ W, Ads, P, adm } = boot(store));
await sleep(60);
check(P.tickets.available('voice') === 1, 'Đóng app giữa chừng: mở lại → ticket đặt chỗ trở về trạng thái chưa dùng');
const saved = JSON.parse(store.get('vz_pro_tickets_v1'));
check(saved.every((t) => t.src === 'admob_rewarded' && t.id && t.at && t.f), 'Ticket có ID, loại, thời điểm cấp, nguồn AdMob Rewarded', JSON.stringify(saved[0]));

console.log('Quota và PRO');
const q = JSON.parse(store.get('vz_pro_quota_v1'));
q.start = Date.now(); q.used = { teacher: 0, voice: 5, interp: 0 };
store.set('vz_pro_quota_v1', JSON.stringify(q));
({ W, Ads, P, adm } = boot(store));
await sleep(60);
ctx = {};
blocked = await P.beforeApi(setupReq('voice_live'), ctx);
check(blocked && blocked.status === 402 && P.tickets.available('voice') === 1, 'Hết lượt tháng: vẫn trả 402 (trang PRO), ticket chưa dùng được giữ nguyên', blocked && blocked.status);
check(P.quota('voice').limit === 5 && P.quota('teacher').limit === 5 && P.quota('interp').limit === 2, 'Hạn mức không đổi: 5 / 5 / 2 lượt');
store.set('vz_pro_state_v1', JSON.stringify({ active: true, plan: 'annual', expires: Date.now() + 30 * DAY, source: 'refresh', checkedAt: Date.now() }));
({ W, Ads, P, adm } = boot(store));
await sleep(80);
ctx = {};
blocked = await P.beforeApi(setupReq('teacher_live'), ctx);
check(P.isPro() && blocked === null && !ctx.ticket && !ctx.proFeature, 'PRO: bắt đầu buổi ngay, không cần ticket, không trừ lượt', JSON.stringify(ctx));
check(P.tickets.required('teacher') === false && P.tickets.required('voice') === false, 'PRO: không yêu cầu video thưởng ở cả 2 tính năng');

console.log('Không phải Android (trình duyệt/thử nghiệm): giữ hành vi cũ');
store.delete('vz_pro_state_v1');
({ W, Ads, P, adm } = boot(store));
W.Capacitor.isNativePlatform = () => false;
check(P.tickets.required('voice') === false, 'Không có AdMob gốc → không chặn bằng video thưởng');
({ W, Ads, P, adm } = boot(store, { ads: { enabled: false } }));
await Ads.start({ toast() {} });
check(P.tickets.required('voice') === false, 'Tắt quảng cáo bằng ADS_ENABLED=false → không yêu cầu video thưởng');

console.log('Bản miễn phí không giới hạn số buổi (PRO_FREE_LIMIT = PRO_FREE_INTERP = 0), mỗi buổi 4 phút');
const ustore = new Map();
const log = [], toasts = [];
const UNL = { rcKey: 'goog_test', entitlement: 'pro', freeLimit: 0, freeInterp: 0, cycleDays: 30, freeTeacherMin: 4, freeSessionMin: 4, freeInterpMin: 4, lockExam: true, quotaUrl: 'https://quota.example', quotaKey: 'k' };
ustore.set('vz_pro_quota_v1', JSON.stringify({ start: Date.now(), used: { teacher: 99, voice: 99, interp: 99 }, refunds: 0, lastSeen: Date.now() }));
({ W, Ads, P, adm } = boot(ustore, { pro: UNL, log, toasts }));
await Ads.start({ toast() {} });
await sleep(80);
const uq = ['teacher', 'voice', 'interp'].map((f) => P.quota(f));
check(uq.every((x) => x.unlimited && x.left === Infinity && x.mins === 4), 'Giáo viên, Hội thoại Live, Phiên dịch Live: không giới hạn số buổi, mỗi buổi 4 phút (kể cả máy đã có số lượt cũ 99)', JSON.stringify(uq));
check(P.isLocked('exam') === true, 'Luyện thi IELTS/SAT vẫn khóa cho bản miễn phí');
ctx = {};
blocked = await P.beforeApi(setupReq('teacher_live'), ctx);
check(blocked && blocked.status === 403 && decode(blocked).reward_required, 'Không giới hạn buổi nhưng vẫn cần 1 video thưởng cho mỗi buổi giáo viên', blocked && blocked.status);
const uUsed0 = JSON.parse(ustore.get('vz_pro_quota_v1')).used.teacher;
let sessionsOk = 0;
for (let i = 0; i < 8; i++) {
  await sleep(30);
  const rr = await Ads.showRewarded('teacher');
  if (!(rr.status === 'rewarded' && P.tickets.grant('teacher', rr.token))) break;
  const c = {};
  if (await P.beforeApi(setupReq('teacher_live'), c)) break;
  P.afterApi(setupReq('teacher_live'), okRes('ut' + i), c);
  await P.beforeApi({ method: 'POST', url: '/api/vip/teacher/live/end', bodyText: JSON.stringify({ session_id: 'ut' + i, learner_turns: 3, duration_sec: 200 }) }, {});
  sessionsOk++;
}
check(sessionsOk === 8, '8 buổi giáo viên liên tiếp (vượt mức 5 cũ), mỗi buổi 1 video → đều bắt đầu được', sessionsOk);
check(P.tickets.available('teacher') === 0, 'Mỗi buổi dùng đúng 1 ticket, không còn ticket thừa');
check(JSON.parse(ustore.get('vz_pro_quota_v1')).used.teacher === uUsed0, 'Không đếm thêm lượt trên máy khi không giới hạn', uUsed0);
check(!log.some((x) => /\/v1\/quota/.test(x.url) && /"consume"/.test(x.body)), 'Không gửi lượt "consume" lên máy chủ đếm lượt', log.filter((x) => /quota/.test(x.url)).map((x) => x.body).join(' | '));
check(toasts.some((t) => /4 phút/.test(t)) && !toasts.some((t) => /lượt miễn phí/.test(t)), 'Thông báo khi bắt đầu: buổi miễn phí tối đa 4 phút, không nói tới số lượt tháng', toasts.slice(-3).join(' | '));
const trReq = { method: 'POST', url: '/api/vip/translator/start', bodyText: '{}' };
await sleep(30);
let rvV = await Ads.showRewarded('voice');
P.tickets.grant('voice', rvV.token);
ctx = {};
blocked = await P.beforeApi(trReq, ctx);
check(blocked && blocked.status === 403 && decode(blocked).reward_required === true && decode(blocked).feature === 'interp' && !ctx.ticket && P.tickets.available('voice') === 1, 'Phiên dịch Live chưa xem video → 403 reward_required, không lấy nhầm ticket Hội thoại Live', blocked && blocked.status);
await sleep(30);
rvV = await Ads.showRewarded('interp');
check(P.tickets.grant('interp', rvV.token) === true && P.tickets.available('interp') === 1, 'Video thưởng cho Phiên dịch Live → đúng 1 ticket interp');
ctx = {};
blocked = await P.beforeApi(trReq, ctx);
P.afterApi(trReq, okRes('tr-1'), ctx);
check(blocked === null && ctx.proFeature === 'interp' && ctx.ticket && P.tickets.available('interp') === 0, 'Phiên dịch Live: không giới hạn buổi, mỗi buổi dùng đúng 1 video thưởng');
check((await P.beforeApi(trReq, {})).status === 403, 'Buổi phiên dịch thứ hai cần video mới');
await P.beforeApi({ method: 'POST', url: '/api/vip/translator/end', bodyText: JSON.stringify({ session_id: 'tr-1', learner_turns: 0, duration_sec: 8 }) }, {});
check(P.tickets.available('interp') === 1, 'Phiên dịch hỏng ngay đầu (chưa dịch câu nào, < 60 s) → hoàn ticket');
await sleep(30);
let rv = await Ads.showRewarded('voice');
P.tickets.grant('voice', rv.token);
ctx = {};
await P.beforeApi(setupReq('voice_live'), ctx);
P.afterApi(setupReq('voice_live'), okRes('uv1'), ctx);
toasts.length = 0;
await P.beforeApi({ method: 'POST', url: '/api/vip/teacher/live/end', bodyText: JSON.stringify({ session_id: 'uv1', learner_turns: 0, duration_sec: 8 }) }, {});
check(P.tickets.available('voice') === 1 && !toasts.some((t) => /không tính lượt/.test(t)), 'Buổi Hội thoại Live lỗi ngay đầu: trả lại ticket, không báo hoàn lượt', toasts.join(' | '));

console.log('Quảng cáo thật');
const REAL = { testing: false, banner: 'ca-app-pub-1/1', interstitial: 'ca-app-pub-1/2', rewarded: 'ca-app-pub-1/3', appOpen: 'ca-app-pub-1/4', native: 'ca-app-pub-1/5' };
({ W, Ads, P, adm } = boot(new Map(), { pro: UNL, ads: REAL }));
await Ads.start({ toast() {} });
await sleep(60);
check(adm.init.initializeForTesting === false && adm.rewardOpts.adId === REAL.rewarded && adm.rewardOpts.isTesting === false, 'Gọi quảng cáo bằng mã thật, isTesting = false', JSON.stringify([adm.init, adm.rewardOpts]));
({ W, Ads, P, adm } = boot(new Map(), { pro: UNL, ads: { ...REAL, testDevices: ['ABC'] } }));
await Ads.start({ toast() {} });
check(adm.init.initializeForTesting === true && adm.init.testingDevices[0] === 'ABC', 'Khai báo máy thử → plugin nhận danh sách máy thử dù đang dùng mã thật', JSON.stringify(adm.init));
({ W, Ads, P, adm } = boot(new Map(), { pro: UNL, ads: { testing: undefined } }));
await Ads.start({ toast() {} });
check(!Object.values(Ads.cfg).some((v) => /3940256099942544/.test(String(v))) && Ads.rewardSupported() === false, 'Thiếu cấu hình quảng cáo → không tự lùi về mã thử của Google');
const NOFORM = "Publisher misconfiguration: Failed to read publisher's account configuration; no form(s) configured for the input app ID.";
for (const [name, a, want] of [
  ['Tài khoản chưa tạo thông báo đồng ý (UMP) → vẫn khởi tạo quảng cáo', { consentError: NOFORM, formError: NOFORM }, true],
  ['Lỗi mạng khi hỏi đồng ý, lần trước đã được phép → vẫn khởi tạo', { consentError: 'timeout' }, true],
  ['Lỗi mạng, chưa có đồng ý → không gọi quảng cáo', { consentError: 'timeout', cachedCanRequest: false }, false],
  ['Lỗi mạng, không đọc được trạng thái đồng ý → không gọi quảng cáo', { consentError: 'timeout', formError: 'timeout' }, false],
]) {
  ({ W, Ads, P, adm } = boot(new Map(), { pro: UNL, ads: REAL, adm: a }));
  await Ads.start({ toast() {} });
  check(Ads.ready === want && !!adm.init === want, name, Ads.ready);
}

console.log('Cổng vào buổi học (SessionGate)');
async function gate(mode, picks) {
  const st = new Map();
  const env = boot(st, { pro: UNL, ads: REAL });
  env.adm.mode = mode;
  await env.Ads.start({ toast() {} });
  await sleep(60);
  let asked = 0;
  env.W.__dialog = async () => { asked++; return picks.shift() || 'cancel'; };
  vm.runInContext(`(() => { const SESSION_FEATURES = ['teacher', 'voice', 'interp']; const Lx = (k) => k; const dialog = (o) => window.__dialog(o); const toast = () => {}; const $ = () => ({}); ${GATE}\n window.__gate = SessionGate; })()`, env.W);
  const ok = await env.W.__gate.ensure('teacher', {});
  const c = {};
  const b = await env.P.beforeApi(setupReq('teacher_live'), c);
  return { ok, asked, started: b === null, src: (JSON.parse(st.get('vz_pro_tickets_v1') || '[]')[0] || {}).src };
}
let g = await gate('nofill', ['watch']);
check(g.ok && g.asked === 1 && g.started && g.src === 'no_video', 'Không tải được video → vào học luôn, không báo lỗi', JSON.stringify(g));
g = await gate('full', ['watch']);
check(g.ok && g.started && g.src === 'admob_rewarded', 'Có video, xem hết → vào học', JSON.stringify(g));
g = await gate('skip', ['watch', 'cancel']);
check(!g.ok && g.asked === 2 && !g.started, 'Có video nhưng đóng sớm → chưa vào học', JSON.stringify(g));
g = await gate('nofill', ['cancel']);
check(!g.ok && !g.started, 'Chọn "Để sau" → không vào học', JSON.stringify(g));

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
