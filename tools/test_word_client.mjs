import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (p) => fs.readFileSync(path.join(ROOT, p), 'utf8');
const D = JSON.parse(read('bot/content/es/vocab.json'));
D.items = D.topics.flatMap((t) => JSON.parse(read(`bot/content/es/vocab/${t.id}.json`)));
let pass = 0, fails = 0;
const check = (ok, msg, extra = '') => { if (ok) pass++; else fails++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg, ok ? '' : extra); };
const store = () => { const m = new Map(); return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), removeItem: (k) => m.delete(k) }; };
const tick = () => new Promise((r) => setTimeout(r, 0));

function queue(product, storage) {
  const w = { AppProduct: product, localStorage: storage || store() };
  vm.runInNewContext(read('src/tts_queue.js'), { window: w, console, Date, Promise, Map, Set, Number, String, JSON, Object, Error });
  return w.AppTts;
}

console.log('Bản dịch từ vựng nạp theo ngôn ngữ');
{
  const w = {}; vm.runInNewContext(read('bot/webapp/palabras_core.js'), { window: w });
  const told = JSON.parse(read('bot/content/es/l10n/vocab/de/dia-a-dia.json')), copy = (id) => JSON.parse(JSON.stringify(D.items.find((x) => x.id === id)));
  const x = w.WordCore.explain(copy('w-buenas-noches'), 'de', told['w-buenas-noches']);
  check(x.gloss.de.startsWith('guten Abend') && x.ex.de && x.note.de && x.gloss.en, 'ghép đủ nghĩa, câu ví dụ và ghi chú, giữ bản tiếng Anh');
  const y = copy('w-hola'); w.WordCore.explain(y, 'de', undefined);
  check(!('de' in y.gloss) && y.gloss.en, 'mục chưa dịch thì lùi về tiếng Anh');
  const found = w.WordCore.search([x], 'abend', 'de');
  check(found.length === 1, 'tìm được từ bằng nghĩa của ngôn ngữ vừa nạp');
}
console.log('Hàng đợi giọng đọc dùng chung');
{
  const T = queue({ tts: { dailyRequests: 10 } });
  let now = 0, most = 0, runs = 0;
  const work = (ms) => async (b) => { b.spend(); runs++; now++; most = Math.max(most, now); await new Promise((r) => setTimeout(r, ms)); now--; return runs; };
  const a = T.run('words:x', work(15)), again = T.run('words:x', work(1)), other = T.run('lesson:y', work(1));
  check(a === again && T.busy('words:x') && T.size() === 2, 'bấm lại cùng một gói không tạo thêm lượt');
  await Promise.all([a, other]);
  await tick();
  check(most === 1 && runs === 2 && T.used() === 2 && T.size() === 0, 'bài học và từ vựng lần lượt dùng chung một quỹ');
  for (let i = 0; i < 8; i++) await T.run('k' + i, work(0));
  let called = 0;
  const full = await T.run('k9', async (b) => { called++; b.spend(); }).catch((e) => e);
  check(full.kind === 'tts_budget' && full.limit === 10 && called === 0 && T.used() === 10, 'hết quỹ trong ngày thì không gửi thêm');
  T.setLimit(7);
  check(T.limit() === 10, 'chỉ nhận mức có trong danh sách');
  T.setLimit(25);
  check(T.limit() === 25 && (await T.run('k10', work(0))) > 0, 'người học đổi mức thì dùng tiếp được');
  const lost = await T.run('k11', async (b) => { b.spend(); b.pause(); throw Object.assign(new Error('429'), { kind: 'quota' }); }).catch((e) => e);
  const next = await T.run('k12', async () => { called++; }).catch((e) => e);
  check(lost.kind === 'quota' && next.kind === 'tts_paused' && next.until > Date.now() + 59 * 60000 && called === 0, 'gặp 429 thì dừng, không thử liên tục');
  T.resume();
  check((await T.run('k12', work(0))) > 0, 'đổi API key thì chạy lại được');
  const stop = new AbortController(), gone = T.run('lesson:z', () => new Promise(() => {}), stop.signal).catch((e) => e);
  const after = T.run('words:z', work(0));
  await tick(); stop.abort();
  check((await gone).kind === 'cancelled' && (await after) > 0, 'đóng trang giữa chừng không làm kẹt hàng đợi');
  const s = store(); s.setItem('vz_tts_used', JSON.stringify({ day: '2020-01-01', n: 10 }));
  check(queue({}, s).used() === 0 && queue({}, s).limit() === 10, 'sang ngày mới bắt đầu quỹ mới');
}

console.log('Câu hỏi và tìm kiếm');
{
  const w = {};
  vm.runInNewContext(read('bot/webapp/palabras_core.js'), { window: w, Math, String, Object, Array });
  const K = w.WordCore, by = new Map(D.items.map((x) => [x.id, x])), first = (q, lang) => (K.search(D.items, q, lang)[0] || {}).id;
  check(first('autobus', 'vi') === 'w-autobus' && first('autobús', 'vi') === 'w-autobus' && first('zumo', 'vi') === 'w-jugo' && first('jugo', 'en') === 'w-jugo', 'tìm có dấu, không dấu và theo cả hai vùng');
  check(first('nước', 'vi') === 'w-agua' && first('water', 'en') === 'w-agua' && first('nuoc', 'vi') === 'w-agua', 'tìm theo nghĩa', [first('nước', 'vi'), first('water', 'en'), first('nuoc', 'vi')].join());
  check(K.search(D.items, '', 'vi').length === 0 && K.search(D.items, 'xyzq', 'vi').length === 0, 'ô trống và từ lạ không trả bừa');
  let bad = [], kinds = new Set();
  for (const locale of ['es-MX', 'es-ES']) for (const lang of ['vi', 'en', 'es', 'fr', 'pt-BR']) D.items.forEach((x, i) => {
    for (let n = 0; n < 5; n++) {
      const q = K.question(D.items, x, n, { locale, lang, sound: true });
      kinds.add(q.kind);
      if (q.options && (q.options.length !== (q.kind === 'art' ? 2 : 4) || new Set(q.options).size !== q.options.length || !q.options.includes(q.right))) bad.push([x.id, locale, lang, q.kind]);
      if (q.kind === 'gap' && K.typed(q, q.right) !== 'ok') bad.push([x.id, 'gap']);
    }
  });
  check(!bad.length && kinds.size === 5, '6.000 câu hỏi sinh thử đều có đúng một đáp án', JSON.stringify(bad.slice(0, 5)));
  const water = K.question(D.items, by.get('w-agua'), 4, { locale: 'es-MX', lang: 'vi', sound: true });
  check(water.kind !== 'art', 'không hỏi el/la với el agua vì giống cái đi với el');
  const gap = (id, locale) => K.question(D.items, by.get(id), 1, { locale, lang: 'vi', sound: false });
  const bus = gap('w-autobus', 'es-MX');
  check(K.typed(bus, bus.right.toUpperCase() + '.') === 'ok' && K.typed(bus, K.plain(bus.right)) === 'accent' && K.typed(bus, 'tren') === 'wrong' && K.typed(bus, '  ') === 'empty', 'chấm điền từ: hoa thường, thiếu dấu, sai, bỏ trống');
  const juice = gap('w-jugo', 'es-MX');
  check(K.typed(juice, 'zumo') === 'region', 'dùng từ của vùng khác được nhận và nói rõ');
}

console.log(`\n${pass} passed, ${fails} failed`);
process.exit(fails ? 1 : 0);
