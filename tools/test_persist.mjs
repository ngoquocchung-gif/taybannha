#!/usr/bin/env node
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
let passed = 0, failed = 0;
function check(ok, msg) { if (ok) passed++; else failed++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg); }

const files = new Map();
const ops = [];
const FS = {
  async writeFile({ path, data, directory, recursive }) { ops.push(['write', path, directory, !!recursive]); files.set(path, data); return { uri: path }; },
  async appendFile({ path, data }) { ops.push(['append', path]); files.set(path, (files.get(path) || '') + data); },
  async readFile({ path }) { if (!files.has(path)) throw new Error('missing'); return { data: files.get(path) }; },
  async deleteFile({ path }) { if (!files.has(path)) throw new Error('missing'); files.delete(path); },
  async rename({ from, to }) { ops.push(['rename', from, to]); files.set(to, files.get(from)); files.delete(from); },
};
const store = new Map();
globalThis.localStorage = { getItem: (k) => (store.has(k) ? store.get(k) : null), setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) };
const bs = new Map();
let bsFail = false;
const PersistStore = {
  async save({ key, data }) { if (bsFail) throw new Error('store_failed'); if (Buffer.byteLength(data) > 4096) throw new Error('too_big'); bs.set(key, data); },
  async load({ key }) { if (bsFail) throw new Error('load_failed'); return bs.has(key) ? { data: bs.get(key) } : {}; },
};
let bsInstalled = true;
globalThis.Capacitor = { isNativePlatform: () => true, isPluginAvailable: (n) => n !== 'PersistStore' || bsInstalled, Plugins: { Filesystem: FS, get PersistStore() { return bsInstalled ? PersistStore : undefined; } } };

const P = require('../src/persist.js');
const dec = (b64) => JSON.parse(Buffer.from(b64, 'base64').toString('utf8'));

check(P.available() && !P.ready(), 'có Filesystem nhưng chưa "arm" → chưa được ghi');
check((await P.saveKeys({ gemini: ['AIzaOLD'] })) === false && files.size === 0, 'chưa arm: saveKeys không ghi (tránh đè bản cũ bằng dữ liệu rỗng lúc vừa cài lại)');
check((await P.loadKeys()) === null && (await P.loadContent()) === null && (await P.loadQuota()) === null, 'chưa có file: đọc trả null');

P.arm();
check(P.ready(), 'arm xong → sẵn sàng');
check(await P.saveKeys({ gemini: ['AIzaA', 'AIzaB', 'AIzaC', 'AIzaD'], groq: ['g1'], cloudflare: [{ token: 't', account: 'a' }], first_name: 'Chung' }), 'saveKeys ghi file');
const kf = files.get('vozneli_persist/keys.json');
const kj = kf ? dec(kf) : null;
check(kj && kj.gemini.length === 4 && kj.groq[0] === 'g1' && kj.cloudflare[0].account === 'a' && !('first_name' in kj), 'keys.json: giữ đủ mọi key Gemini, có groq/cloudflare, không có tên người học');
check(ops.some((o) => o[0] === 'write' && o[1] === 'vozneli_persist/keys.json.tmp' && o[2] === 'DATA' && o[3]) && ops.some((o) => o[0] === 'rename' && o[2] === 'vozneli_persist/keys.json') && !files.has('vozneli_persist/keys.json.tmp'),
  'ghi qua file tạm trong thư mục DATA/vozneli_persist rồi đổi tên (không để file dở dang cho bản sao lưu)');
const n0 = ops.length;
check((await P.saveKeys({ gemini: ['AIzaA', 'AIzaB', 'AIzaC', 'AIzaD'], groq: ['g1'], cloudflare: [{ token: 't', account: 'a' }] })) === false && ops.length === n0, 'key không đổi → không ghi lại (pushKeys chạy mỗi 30 giây)');
check(await P.saveKeys({ gemini: [] }), 'người dùng xóa hết key → ghi danh sách rỗng');
const empty = await P.loadKeys();
check(empty && empty.gemini.length === 0, 'cài lại sẽ thấy danh sách rỗng, không "hồi sinh" key đã xóa');

check((await P.saveQuota()) === false, 'chưa có vz_pro_quota_v1 → không ghi');
const q = { start: 1700000000000, used: { teacher: 3, voice: 10, interp: 1 }, refunds: 1, lastSeen: 1700000500000 };
store.set('vz_pro_quota_v1', JSON.stringify(q));
await P.saveQuota();
const ql = await P.loadQuota();
check(ql && ql.used.voice === 10 && ql.used.teacher === 3 && ql.start === q.start, 'bộ đếm lượt miễn phí lưu và đọc lại đúng');

check(P.due(), 'chưa từng sao lưu nội dung → đến hạn');
const pack = new Uint8Array(4 * 1048576 + 17); for (let i = 0; i < pack.length; i++) pack[i] = (i * 31) & 255;
const r = await P.saveContent(pack);
check(r.ok && r.size === pack.length && ops.filter((o) => o[0] === 'append').length >= 1, 'gói nội dung > 3 MB ghi theo từng khúc (appendFile)');
const back = await P.loadContent();
check(back && back.length === pack.length && back[12345] === pack[12345] && back[pack.length - 1] === pack[pack.length - 1], 'đọc lại gói nội dung đúng từng byte');
check(!P.due(), 'vừa sao lưu → chưa đến hạn (tối thiểu 20 phút/lần)');
store.set('vz_persist_at_v1', String(Date.now() - 21 * 60000));
check(P.due(), 'sau 21 phút → đến hạn');
const before = files.get('vozneli_persist/content.vozbackup');
const huge = await P.saveContent({ length: P.MAX_PACK + 1 });
check(!huge.ok && huge.reason === 'too_big' && files.get('vozneli_persist/content.vozbackup') === before, 'gói quá lớn (> 18 MB, sát giới hạn 25 MB của Google) → bỏ qua, giữ bản cũ');
check(!(await P.saveContent(new Uint8Array(0))).ok, 'gói rỗng → bỏ qua');

check(bs.has('keys') && JSON.parse(bs.get('keys')).gemini.length === 0 && bs.has('quota'), 'key và bộ đếm cũng được ghi vào Block Store (sống sót khi gỡ app)');
files.clear();
const afterWipe = await P.loadKeys();
check(afterWipe && afterWipe.gemini.length === 0 && (await P.loadQuota()).used.voice === 10, 'mất hết file (gỡ app) nhưng Block Store còn → vẫn đọc lại được key và bộ đếm');
await P.saveKeys({ gemini: ['AIzaNEW1', 'AIzaNEW2'] });
files.clear();
check((await P.loadKeys()).gemini.join() === 'AIzaNEW1,AIzaNEW2', 'cài lại: lấy lại đúng danh sách key mới nhất từ Block Store');
await P.saveKeys({ gemini: ['AIzaNEW1', 'AIzaNEW2', 'AIzaNEW3'] });
const oldFile = files.get('vozneli_persist/keys.json');
bs.set('keys', JSON.stringify({ at: 1, gemini: ['AIzaSTALE'] }));
check((await P.loadKeys()).gemini.length === 3 && files.get('vozneli_persist/keys.json') === oldFile, 'file và Block Store lệch nhau → lấy bản mới hơn theo thời điểm ghi');
bsFail = true;
await P.saveKeys({ gemini: ['AIzaONLYFILE'] });
check(JSON.parse(Buffer.from(files.get('vozneli_persist/keys.json'), 'base64').toString()).gemini[0] === 'AIzaONLYFILE' && (await P.loadKeys()).gemini[0] === 'AIzaONLYFILE', 'Block Store lỗi → vẫn ghi/đọc bằng file (không làm hỏng luồng cũ)');
bsFail = false;
bsInstalled = false;
await P.saveKeys({ gemini: ['AIzaNOBS'] });
check((await P.loadKeys()).gemini[0] === 'AIzaNOBS', 'bản app chưa có plugin PersistStore → chỉ dùng file');
bsInstalled = true;
globalThis.Capacitor = { isNativePlatform: () => false };
check(!P.available() && !P.ready() && (await P.loadKeys()) === null, 'chạy trên trình duyệt (không phải app Android) → không làm gì');

console.log(`\n${passed} đạt, ${failed} lỗi`);
process.exit(failed ? 1 : 0);
