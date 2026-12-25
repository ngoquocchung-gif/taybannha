#!/usr/bin/env node
import fs from 'node:fs';
import vm from 'node:vm';

const ROOT = new URL('..', import.meta.url).pathname;
const SRC = fs.readFileSync(ROOT + 'src/i18n.js', 'utf8');
const read = (f) => JSON.parse(fs.readFileSync(ROOT + f, 'utf8'));
const VI = read('bot/i18n/vi/app.json'), EN = read('bot/i18n/en/app.json');
let passed = 0, failed = 0;
function check(ok, msg, extra) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra !== undefined ? '  → ' + extra : '')); }

function makeStore(init) {
  const m = new Map(Object.entries(init || {}));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) };
}
async function boot({ languages = ['en-US'], store = makeStore(), offline = false } = {}) {
  const root = { lang: '', dir: '' }, events = [];
  const sb = {
    console: { log() {}, warn() {}, error() {} }, Intl, URL, Promise, JSON, Map, Set, WeakMap, Proxy, Reflect, Object, Array, String, Number,
    location: { href: 'http://app.test/index.html' }, navigator: { languages, language: languages[0] }, localStorage: store,
    document: { currentScript: { src: 'http://app.test/i18n.js' }, documentElement: root, querySelectorAll: () => [] },
    CustomEvent: class { constructor(type, o) { this.type = type; this.detail = o && o.detail; } },
    addEventListener() {}, dispatchEvent: (e) => events.push(e),
    fetch: async (url) => {
      if (offline) throw new TypeError('Failed to fetch');
      const p = ROOT + 'bot/i18n/' + new URL(url).pathname.replace(/^\/i18n\//, '');
      return fs.existsSync(p) ? { ok: true, status: 200, json: async () => JSON.parse(fs.readFileSync(p, 'utf8')) } : { ok: false, status: 404, json: async () => null };
    },
  };
  sb.window = sb; vm.createContext(sb); vm.runInContext(SRC, sb);
  await sb.AppI18n.ready;
  return { I: sb.AppI18n, root, events, store };
}
const state = (I) => [I.ui(), I.support(), I.native(), I.targetLocale()].join();

console.log('Hợp đồng ngôn ngữ dùng chung với Python (language_cases.json)');
{
  const { I } = await boot();
  for (const c of read('tools/fixtures/language_cases.json')) {
    const got = I.resolveContext(c.in, c.released), bad = Object.keys(c.out).filter((k) => got[k] !== c.out[k]);
    check(!bad.length, c.id, bad.map((k) => `${k}=${got[k]}`).join());
  }
}
console.log('Chọn tay, mở lại, đổi từng phần');
{
  const store = makeStore();
  const a = await boot({ languages: ['vi-VN'], store });
  check(state(a.I) === 'vi,vi,,es-MX' && a.I.isFresh(), 'máy tiếng Việt: giao diện và giải thích tiếng Việt, Mexico', state(a.I));
  await a.I.setSupport('es'); await a.I.setTargetLocale('es-ES'); await a.I.setNative('fr');
  check(state(a.I) === 'vi,es,fr,es-ES', 'đổi giải thích, vùng và tiếng mẹ đẻ độc lập', state(a.I));
  check(a.root.lang === 'vi', 'đổi ngôn ngữ giải thích không đổi giao diện');
  await a.I.setLang('en');
  check(a.I.ui() === 'en' && a.I.support() === 'es' && a.root.lang === 'en' && a.I.t('app.lang.title') === EN['app.lang.title'], 'đổi giao diện giữ ngôn ngữ giải thích đã chọn', state(a.I));
  const last = a.events.filter((e) => e.type === 'app-lang').pop().detail;
  check(last.changed.join() === 'ui' && last.ui === 'en' && last.support === 'es', 'sự kiện cho biết phần nào vừa đổi', JSON.stringify(last));
  const b = await boot({ languages: ['vi-VN'], store });
  check(state(b.I) === 'en,es,fr,es-ES', 'mở lại giữ đúng cả bốn lựa chọn', state(b.I));
  await b.I.setLang('pl'); await b.I.setSupport('pl'); await b.I.setTargetLocale('es-AR');
  check(state(b.I) === 'en,es,fr,es-ES', 'ngôn ngữ hoặc vùng chưa mở bị bỏ qua', state(b.I));
  const c = await boot({ languages: ['vi-VN'] });
  await c.I.setLang('en', { follow: true });
  check(state(c.I) === 'en,en,,es-MX', 'ở màn đầu, giải thích đi theo giao diện khi người học chưa chọn riêng', state(c.I));
}
{
  const bad = await boot({ languages: ['vi-VN'], store: makeStore({ vz_lang: '{hỏng' }) });
  check(bad.I.ui() === 'vi', 'giá trị lưu bị hỏng thì theo máy, không lỗi');
  const raw = JSON.stringify({ ui: 'vi', support: 'en', native: '', targetLocale: 'es-ES', v: 3, seen: 1 });
  const store = makeStore({ vz_lang: raw });
  await boot({ languages: ['en-US'], store, offline: true });
  check(store.getItem('vz_lang') === raw, 'không đọc được danh sách ngôn ngữ thì không ghi đè lựa chọn cũ');
}
console.log('Danh sách và bản dịch');
{
  const { I } = await boot({ languages: ['vi-VN'] });
  const full = read('bot/i18n/registry.json').locales.filter((l) => l.status === 'full').map((l) => l.code).sort().join();
  check([I.locales(), I.supportLocales()].every((x) => x.map((l) => l.code).sort().join() === full) && I.target() === 'es', 'giao diện và giải thích mở đúng 17 ngôn ngữ đã dịch đủ, đích luôn là tiếng Tây Ban Nha');
  check(I.targetLocales().map((l) => l.code).join() === 'es-MX,es-ES' && I.targetLocales().every((l) => l.native), 'hai vùng Mexico và Tây Ban Nha có tên bản địa');
  check(I.t('app.lang.search') === VI['app.lang.search'] && I.t('vz.home.t_quick') === 'Luyện nhanh', 'chuỗi tiếng Việt');
  const miss = I.t('app.khong_co.khoa_nay');
  check(typeof miss === 'string' && miss.length > 0 && !/undefined|null/.test(miss), 'khóa không tồn tại trả chuỗi an toàn', miss);
  const p = I.lazy(vm.runInNewContext("({ a: '@@vz.home.t_quick', list: [{ b: '@@vz.home.t_verbs' }] })"));
  check(p.a === 'Luyện nhanh' && p.list[0].b === 'Bảng động từ', 'lazy() dịch được object của khung trang con');
  check(JSON.stringify(Object.keys(I.snapshot()).sort()) === '["native","support","targetLocale","ui"]', 'ảnh chụp ngôn ngữ gửi kèm mỗi yêu cầu có đủ bốn phần');
}
{
  const { I } = await boot({ languages: ['vi-VN'], offline: true });
  const v = I.t('app.lang.search');
  check(typeof v === 'string' && v.length > 0 && !/undefined/.test(v), 'không tải được bản dịch vẫn chạy, trả chuỗi an toàn', v);
  check(I.plural(1, 'ru') === 'one' && I.plural(3, 'ru') === 'few' && I.plural(5, 'ru') === 'many', 'quy tắc số nhiều theo CLDR');
}
console.log(`\n${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
