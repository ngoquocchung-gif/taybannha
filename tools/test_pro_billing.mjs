#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { makeI18n } from './i18n_stub.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'src/premium.js'), 'utf8');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const DAY = 86400000;
let pass = 0, fail = 0;
const check = (ok, msg, extra) => { ok ? pass++ : fail++; console.log((ok ? '✅ ' : '❌ ') + msg + (!ok && extra !== undefined ? '  → ' + String(extra).slice(0, 300) : '')); };

const iso = (ms) => new Date(ms).toISOString();
const ent = (productIdentifier, expiresMs, extra = {}) => ({ identifier: 'pro', isActive: true, productIdentifier, expirationDate: expiresMs == null ? null : iso(expiresMs), willRenew: expiresMs != null, periodType: 'NORMAL', ...extra });
const ci = (e) => ({ entitlements: { active: e ? { pro: e } : {}, all: {} }, managementURL: 'https://play.google.com/store/account/subscriptions' });
const pkg = (identifier, packageType, price, extra = {}) => ({ identifier, packageType, product: { identifier: identifier.replace('$rc_', ''), price, priceString: new Intl.NumberFormat('vi-VN').format(price) + ' ₫', currencyCode: 'VND', ...extra } });

const RC = {
  info: ci(null), listener: null, purchases: [], failRefresh: false, configured: '',
  packages: [pkg('$rc_monthly', 'MONTHLY', 79000), pkg('$rc_six_month', 'SIX_MONTH', 349000), pkg('$rc_annual', 'ANNUAL', 599000), pkg('$rc_three_month', 'THREE_MONTH', 199000), pkg('$rc_lifetime', 'LIFETIME', 1490000)],
  grant: { $rc_annual: () => ent('annual:yearly', Date.now() + 365 * DAY), $rc_three_month: () => ent('three_month:base', Date.now() + 90 * DAY), $rc_lifetime: () => ent('pro_lifetime', null) },
  async configure(o) { this.configured = o.apiKey; },
  async addCustomerInfoUpdateListener(cb) { this.listener = cb; return 'L1'; },
  async getCustomerInfo() { if (this.failRefresh) throw new Error('network'); return { customerInfo: this.info }; },
  async getOfferings() { return { current: { identifier: 'default', availablePackages: this.packages } }; },
  async purchasePackage({ aPackage }) { this.purchases.push(aPackage.identifier); this.info = ci(this.grant[aPackage.identifier]()); return { customerInfo: this.info, productIdentifier: aPackage.product.identifier }; },
  async restorePurchases() { return { customerInfo: this.info }; },
  push(info) { this.info = info; if (this.listener) this.listener({ customerInfo: info }); },
};

function makeEl() {
  const el = { hidden: false, innerHTML: '', handlers: {}, attrs: {}, scrollTop: 0, setAttribute(k, v) { this.attrs[k] = v; }, addEventListener(n, f) { this.handlers[n] = f; }, querySelector() { return { scrollTop: 0 }; } };
  return el;
}
const ads = { premium: false, calls: [], setPremium(on) { this.premium = !!on; this.calls.push(!!on); }, block() {} };
const store = new Map();
const { Lx, AppI18n } = makeI18n('vi');
AppI18n.fmt = {
  number: (n, o) => new Intl.NumberFormat('vi-VN', o).format(n),
  date: (d) => new Date(d).toLocaleDateString('vi-VN'),
  time: (d) => new Date(d).toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' }),
};
const toasts = [];
const docListeners = {};
const sandbox = {
  console, setTimeout, clearTimeout, TextEncoder, TextDecoder, crypto: globalThis.crypto, URL, Intl, Date, Math, JSON, Promise,
  localStorage: { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
  fetch: async (u) => ({ ok: true, json: async () => (String(u).startsWith('app.config.json') ? { pro: { rcKey: 'goog_test_key', entitlement: 'pro', freeLimit: 5, freeInterp: 2, cycleDays: 30, freeTeacherMin: 3, freeSessionMin: 3, freeInterpMin: 3, lockExam: true } } : {}) }),
  document: {
    readyState: 'complete', hidden: false, body: { appendChild() {} },
    addEventListener: (n, f) => { docListeners[n] = f; }, querySelectorAll: () => [], getElementById: () => null, createElement: makeEl,
  },
  Capacitor: { isNativePlatform: () => true, isPluginAvailable: (n) => n === 'Purchases', Plugins: { Purchases: RC }, registerPlugin: () => RC },
  AppI18n, Ads: ads, AppHost: { toast: (t) => toasts.push(t), openExternal() {}, openWebApp() {} },
};
sandbox.window = sandbox;
vm.createContext(sandbox);
vm.runInContext(SRC, sandbox, { filename: 'premium.js' });
const P = sandbox.AppPro;
await sleep(150);

check(P.ready === true, 'AppPro.ready = true sau khi đọc app.config.json');
check(RC.configured === 'goog_test_key', 'RevenueCat được cấu hình bằng REVENUECAT_ANDROID_KEY');
check(!P.isPro() && ads.calls.length === 0, 'Mới cài: FREE, không đụng tới quảng cáo');
const q = P.status();
check(q.teacher.limit === 5 && q.voice.limit === 5 && q.interp.limit === 2 && q.cycleDays === 30, 'Hạn mức FREE 5/5/2 lượt, chu kỳ 30 ngày', JSON.stringify([q.teacher.limit, q.voice.limit, q.interp.limit]));
check(P.config.freeTeacherMin === 3 && P.config.freeSessionMin === 3 && P.config.freeInterpMin === 3, 'Mỗi buổi miễn phí tối đa 3 phút cho cả 3 tính năng', JSON.stringify(P.config));
check(P.PLANS.map((p) => p.id).join(',') === 'm12,m3', 'Paywall chỉ còn 2 gói: 12 tháng → 3 tháng', P.PLANS.map((p) => p.id));
check(P.PLANS.every((p) => !/\$rc_(monthly|six_month)/.test(p.rcPackage)), 'Không gói 1 tháng / 6 tháng nào bán qua Paywall mới');
check(P.PLANS.find((p) => p.id === 'm12').price === 599000 && P.PLANS.find((p) => p.id === 'm3').price === 199000, 'Giá chốt: 599.000đ / 199.000đ');

let el = null;
const realCreate = sandbox.document.createElement;
sandbox.document.createElement = () => (el = realCreate());
P.openPaywall({ feature: 'teacher', reason: 'limit' });
await sleep(100);
const html = () => el.innerHTML;
const click = async (sel) => { await el.handlers.click({ target: { closest: (s) => (s === '[data-plan]' ? (sel.plan ? { dataset: { plan: sel.plan } } : null) : s === '[data-pw]' ? (sel.pw ? { dataset: { pw: sel.pw } } : null) : null) } }); await sleep(60); };
const h = html();
const i12 = h.indexOf('data-plan="m12"'), i3 = h.indexOf('data-plan="m3"');
check(i12 > 0 && i12 < i3, 'Thứ tự hiển thị: 12 tháng, 3 tháng');
check(/data-plan="m12"[^>]*aria-checked="true"/.test(h.replace(/class="[^"]*"\s*/g, '')) || /pw-plan on[^"]*" role="radio" aria-checked="true" data-plan="m12"/.test(h), 'Gói 12 tháng được chọn mặc định');
check(!/1 tháng|6 tháng/.test(h), 'Paywall không còn chữ "1 tháng" / "6 tháng"');
check(h.includes('≈ 49.900đ/tháng') && h.includes('≈ 66.300đ/tháng'), '12 tháng ≈ 49.900đ/tháng, 3 tháng ≈ 66.300đ/tháng');
check(h.includes('−25%') && h.includes('Tiết kiệm 25% so với gia hạn gói 3 tháng'), '12 tháng: tiết kiệm 25% so với mua 3 tháng liên tiếp');
check(!h.includes('data-plan="life"') && !h.includes('Trọn đời') && !h.includes('1.490.000'), 'Offering còn gói $rc_lifetime trên RevenueCat thì app cũng không bán, không hiện chữ Trọn đời');
check(!h.includes('ngày dùng thử'), 'Không hiện ưu đãi dùng thử khi Google Play không cấu hình ưu đãi');
check(h.includes('5 lượt × 3 phút') && h.includes('2 lượt × 3 phút'), 'Bảng so sánh: 5 lượt × 3 phút (giáo viên, Live), 2 lượt × 3 phút (Phiên dịch)');
check(h.includes('Trình độ CEFR A1–C2') && (h.match(/Đầy đủ/g) || []).length >= 2, 'Bảng so sánh: CEFR A1–C2 đầy đủ cho cả Free và PRO');
check(h.includes('Không giới hạn thời gian cuộc gọi') && !h.includes('AI không giới hạn') && h.includes('PRO không bao gồm API key'), 'Cột PRO: "Không giới hạn thời gian cuộc gọi" (không quảng cáo "AI không giới hạn") + PRO không gồm API key');
check(h.includes('Bạn đã sử dụng hết 5 cuộc gọi miễn phí với giáo viên trong chu kỳ này') && h.includes('cô Lily/thầy Leo'), 'Hết lượt giáo viên: lời mời nâng cấp đúng ngữ cảnh');
await click({ plan: 'm3' });
check(html().includes('mỗi 3 tháng, tự động gia hạn') && html().includes('hủy bất cứ lúc nào trên Google Play'), 'Gói 3 tháng: thuê bao tự gia hạn, có thể hủy qua Google Play');
P.closePaywall();
P.openPaywall({ feature: 'interp', reason: 'limit' }); await sleep(30);
check(html().includes('hết 2 lượt phiên dịch Live miễn phí'), 'Hết lượt Phiên dịch: thông báo riêng');
P.closePaywall();
P.openPaywall({ feature: 'voice', reason: 'time' }); await sleep(30);
check(html().includes('Cuộc gọi miễn phí của bạn đã kết thúc'), 'Hết 3 phút: thông báo kết thúc cuộc gọi miễn phí');
P.closePaywall();

const onPlan = (src) => (/pw-plan on" role="radio" aria-checked="true" data-plan="(m\d+)"/.exec(src) || [])[1];
AppI18n.native = () => 'vi';
P.openPaywall({ feature: 'exam', reason: 'locked', source: 'thpt' }); await sleep(30);
const ht = html();
check(onPlan(ht) === 'm3', 'Bấm Luyện thi THPT (chưa PRO) → gói 3 tháng được chọn sẵn', onPlan(ht));
check(ht.includes('Luyện thi tốt nghiệp THPT dành riêng cho PRO') && ht.includes('Gợi ý cho một đợt ôn thi tốt nghiệp THPT') && /<li lang="vi">[\s\S]*Luyện thi tốt nghiệp THPT môn Tiếng Anh/.test(ht.split('pw-benefits')[1].split('</li>')[0] + '</li>'), 'Trang gói THPT: lời mời THPT, quyền lợi THPT đứng đầu, gợi ý gói 3 tháng');
check(/<td lang="vi">Luyện thi tốt nghiệp THPT<\/td><td>Khóa<\/td><td><b>Mở<\/b>/.test(ht), 'Bảng so sánh có dòng Luyện thi tốt nghiệp THPT: Free khóa, PRO mở');
P.closePaywall();
P.openPaywall({ feature: 'teacher', reason: 'limit' }); await sleep(30);
check(onPlan(html()) === 'm12' && html().includes('Luyện thi tốt nghiệp THPT môn Tiếng Anh'), 'Mở trang gói từ chỗ khác → vẫn chọn sẵn 12 tháng; người Việt vẫn thấy quyền lợi THPT', onPlan(html()));
P.closePaywall();
AppI18n.native = () => 'en';
P.openPaywall({ feature: 'exam', reason: 'locked', source: 'thpt' }); await sleep(30);
check(onPlan(html()) === 'm12' && !html().includes('THPT'), 'Ngôn ngữ sử dụng khác Tiếng Việt → không có THPT, gói 12 tháng như cũ');
P.closePaywall();
delete AppI18n.native;
P.openPaywall({}); await sleep(30);
await click({ plan: 'm12' }); await click({ pw: 'buy' }); await sleep(50);
check(RC.purchases.at(-1) === '$rc_annual' && P.isPro() && ads.calls.at(-1) === true, 'Mua PRO 12 tháng → PRO, quảng cáo tắt');
P.closePaywall();

RC.push(ci(ent('three_month:base', Date.now() + 2 * DAY, { willRenew: false })));
await sleep(30); P.recheck();
check(P.isPro() && P.status().willRenew === false, 'Hủy tự gia hạn nhưng còn hạn: vẫn PRO, quảng cáo không bật sớm');

P.openPaywall({}); await sleep(30);
check(!html().includes('Trọn đời') && html().includes('PRO 3 tháng'), 'Đang có thuê bao: màn PRO không mời mua thêm gói nào');
P.closePaywall();
RC.push(ci(ent('rc_promo_pro', null))); await sleep(30);
check(P.isPro() && P.status().expires === 0 && ads.calls.at(-1) === true, 'Quyền không có ngày hết hạn (cấp tay trên RevenueCat) vẫn là PRO, quảng cáo tắt');
RC.push(ci(null)); await sleep(30);
check(!P.isPro() && ads.calls.at(-1) === false, 'Hoàn tiền / thu hồi (RevenueCat báo) → FREE, quảng cáo bật lại');
RC.info = ci(ent('annual:yearly', Date.now() + 365 * DAY));
P.openPaywall({}); await sleep(30); await click({ pw: 'restore' }); await sleep(30);
check(P.isPro() && P.status().planName === 'PRO 12 tháng' && ads.calls.at(-1) === true, 'Khôi phục giao dịch trên máy mới → mở lại PRO');
P.closePaywall();

RC.push(ci(ent('six_month:base-6m', Date.now() + 40 * DAY))); await sleep(30);
check(P.isPro() && P.status().planName === 'PRO 6 tháng', 'Khách cũ gói 6 tháng còn hạn: vẫn PRO (entitlement pro giữ sản phẩm cũ)');
RC.push(ci(ent('monthly:base-1m', Date.now() + 10 * DAY))); await sleep(30);
check(P.isPro() && P.status().planName === 'PRO 1 tháng', 'Khách cũ gói 1 tháng: xử lý bình thường');

RC.push(ci(ent('annual:yearly', Date.now() + 500))); await sleep(30);
check(P.isPro(), 'Thuê bao sắp hết hạn: còn PRO trước giờ hết hạn');
RC.info = ci(null);
await sleep(2400);
check(!P.isPro() && ads.calls.at(-1) === false, 'Hết hạn khi app đang mở: bộ hẹn giờ theo state.expires kiểm tra lại → FREE, quảng cáo bật lại');

RC.push(ci(ent('annual:yearly', Date.now() + 365 * DAY))); await sleep(30);
check(P.isPro() && ads.calls.at(-1) === true, 'Mua lại PRO sau khi hết hạn → quảng cáo tắt lại');

RC.push(ci(ent('annual:yearly', Date.now() + 400))); await sleep(30);
RC.failRefresh = true;
await sleep(2300);
check(!P.isPro() && ads.calls.at(-1) === false, 'Hết hạn khi mất mạng (RevenueCat lỗi): không tự gia hạn PRO, quảng cáo bật lại');
RC.failRefresh = false; RC.info = ci(ent('annual:yearly', Date.now() + 365 * DAY));
P.recheck(); await sleep(5200); docListeners.visibilitychange(); await sleep(60);
check(P.isPro() && ads.calls.at(-1) === true, 'Có mạng lại, Google Play xác nhận đã gia hạn → PRO trở lại khi quay về app');

const calls = ads.calls.join(',');
check(!/true,true|false,false/.test(calls), 'Ads.setPremium chỉ được gọi khi trạng thái thực sự đổi (không gọi trùng)', calls);

console.log(`\n${pass}/${pass + fail} kiểm tra đạt`);
process.exit(fail ? 1 : 0);
