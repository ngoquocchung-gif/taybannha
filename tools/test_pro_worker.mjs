#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = fs.readFileSync(path.join(ROOT, 'tools/pro-quota-worker/worker.js'), 'utf8');
const SCHEMA = fs.readFileSync(path.join(ROOT, 'tools/pro-quota-worker/schema.sql'), 'utf8');
const TOML = fs.readFileSync(path.join(ROOT, 'tools/pro-quota-worker/wrangler.toml'), 'utf8');
const VARS = Object.fromEntries([...TOML.matchAll(/^(\w+)\s*=\s*"([^"]*)"/gm)].map((m) => [m[1], m[2]]));
const LIM = Number(VARS.FREE_LIMIT), LIM_I = Number(VARS.FREE_INTERP);
const { handle } = await import('data:text/javascript;base64,' + Buffer.from(SRC).toString('base64'));

function D1(db) {
  return {
    prepare(sql) {
      let args = [];
      const st = {
        bind(...a) { args = a; return st; },
        async first() { const r = db.prepare(sql).get(...args); return r ? { ...r } : null; },
        async run() { const r = db.prepare(sql).run(...args); return { meta: { changes: Number(r.changes) } }; },
        async all() { return { results: db.prepare(sql).all(...args) }; },
      };
      return st;
    },
  };
}
const sql = new DatabaseSync(':memory:');
sql.exec(SCHEMA);
const env = { DB: D1(sql), APP_KEY: 'k123', FREE_LIMIT: VARS.FREE_LIMIT, FREE_INTERP: VARS.FREE_INTERP, CYCLE_DAYS: VARS.CYCLE_DAYS, MAX_REFUNDS: VARS.MAX_REFUNDS, RATE_MAX: '1000' };
const DEV = 'a'.repeat(64), DEV2 = 'b'.repeat(64);
const DAY = 86400000;
let T = Date.UTC(2026, 11, 6, 10);
async function call(body, opt = {}) {
  const req = new Request('https://q.example.workers.dev/v1/quota', { method: 'POST', headers: { 'content-type': 'application/json', 'x-app-key': opt.key ?? 'k123' }, body: JSON.stringify(body) });
  const res = await handle(req, opt.env || env, opt.now ?? T);
  return { status: res.status, ...(await res.json()) };
}
let pass = 0, fail = 0;
const check = (ok, msg) => { ok ? pass++ : fail++; console.log((ok ? '✅ ' : '❌ ') + msg); };
check(LIM === 5 && LIM_I === 2 && VARS.CYCLE_DAYS === '30', `wrangler.toml: FREE_LIMIT=${VARS.FREE_LIMIT}, FREE_INTERP=${VARS.FREE_INTERP}, CYCLE_DAYS=${VARS.CYCLE_DAYS} (đã chốt 5/2/30)`);
const dflt = await handle(new Request('https://q.example.workers.dev/v1/quota', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action: 'status', device: '9'.repeat(64) }) }), { DB: D1(sql) }, T);
const dj = await dflt.json();
check(dj.limits && dj.limits.teacher === 5 && dj.limits.voice === 5 && dj.limits.interp === 2 && dj.cycleDays === 30, 'Worker thiếu biến môi trường vẫn dùng mặc định 5/5/2 lượt, chu kỳ 30 ngày');

for (let i = 1; i <= LIM; i++) await call({ action: 'consume', device: DEV, feature: 'voice', session: 's' + i });
let r = await call({ action: 'consume', device: DEV, feature: 'voice', session: 's11' });
check(r.allowed === false && r.used.voice === LIM, `Hết ${LIM} lượt Hội thoại Live → lượt ${LIM + 1} bị từ chối`);
check(r.used.teacher === 0, 'Lượt cô Lily tính riêng, chưa bị trừ');

r = await call({ action: 'status', device: DEV });
check(r.used.voice === LIM && r.cycleStart > 0, `Gỡ/cài lại app (cùng mã máy): vẫn ${LIM}/${LIM}, không reset`);

r = await call({ action: 'consume', device: DEV, feature: 'voice', session: 's12', now: T + 30 * DAY, cycleStart: 0 });
check(r.allowed === false, 'Gửi kèm giờ giả trong yêu cầu: bị bỏ qua, vẫn hết lượt');

r = await call({ action: 'consume', device: DEV2, feature: 'teacher', session: 'dup' });
const r2 = await call({ action: 'consume', device: DEV2, feature: 'teacher', session: 'dup' });
check(r.used.teacher === 1 && r2.used.teacher === 1 && r2.duplicate, 'Gửi lại cùng buổi (mạng chập chờn): chỉ trừ 1 lượt');

const par = await Promise.all(Array.from({ length: 15 }, (_, i) => call({ action: 'consume', device: DEV2, feature: 'voice', session: 'p' + i })));
const st = await call({ action: 'status', device: DEV2 });
check(st.used.voice === LIM && par.filter((x) => x.allowed).length === LIM, `Bấm 15 buổi cùng lúc: chỉ ${LIM} được phép, không vượt hạn mức`);

const D3 = 'c'.repeat(64);
for (let i = 0; i < 5; i++) await call({ action: 'consume', device: D3, feature: 'teacher', session: 'r' + i });
const okR = await call({ action: 'refund', device: D3, session: 'r0', learner_turns: 0, duration_sec: 10 });
const badTurns = await call({ action: 'refund', device: D3, session: 'r1', learner_turns: 2, duration_sec: 10 });
const badLong = await call({ action: 'refund', device: D3, session: 'r1', learner_turns: 0, duration_sec: 300 });
const again = await call({ action: 'refund', device: D3, session: 'r0', learner_turns: 0, duration_sec: 10 });
check(okR.refunded && !badTurns.refunded && !badLong.refunded && !again.refunded, 'Hoàn lượt chỉ cho buổi hỏng thật, mỗi buổi 1 lần');
await call({ action: 'refund', device: D3, session: 'r1', learner_turns: 0, duration_sec: 5 });
await call({ action: 'refund', device: D3, session: 'r2', learner_turns: 0, duration_sec: 5 });
const r4 = await call({ action: 'refund', device: D3, session: 'r3', learner_turns: 0, duration_sec: 5 });
check(!r4.refunded && r4.refundsLeft === 0 && r4.used.teacher === 2, 'Bấm bắt đầu/thoát liên tục để hoàn lượt: tối đa 3 lần/chu kỳ');
const other = await call({ action: 'refund', device: DEV, session: 'r4', learner_turns: 0, duration_sec: 5 });
check(!other.refunded, 'Không hoàn được lượt của máy khác');
const late = await call({ action: 'refund', device: D3, session: 'r4', learner_turns: 0, duration_sec: 5 }, { now: T + 11 * 60000 });
check(!late.refunded, 'Không hoàn lượt sau 10 phút');

const D5 = 'e'.repeat(64);
const i1 = await call({ action: 'consume', device: D5, feature: 'interp', session: 'i1' });
const i2 = await call({ action: 'consume', device: D5, feature: 'interp', session: 'i2' });
const i3 = await call({ action: 'consume', device: D5, feature: 'interp', session: 'i3' });
check(i1.allowed && i2.allowed && !i3.allowed && i3.used.interp === 2 && i3.limits.interp === 2, 'Phiên dịch Live: 2 lượt miễn phí, lượt 3 bị từ chối');
check(i3.used.teacher === 0 && i3.used.voice === 0 && i3.limits.teacher === LIM && i3.limits.voice === LIM, `Lượt phiên dịch tính riêng: giáo viên / Hội thoại Live vẫn ${LIM} lượt, chưa bị trừ`);
const par2 = await Promise.all(Array.from({ length: 6 }, (_, i) => call({ action: 'consume', device: 'f'.repeat(64), feature: 'interp', session: 'q' + i })));
check(par2.filter((x) => x.allowed).length === 2, 'Bấm 6 buổi phiên dịch cùng lúc: chỉ 2 được phép');
const ri = await call({ action: 'refund', device: D5, session: 'i2', learner_turns: 0, duration_sec: 8 });
check(ri.refunded && ri.used.interp === 1, 'Buổi phiên dịch hỏng (dưới 60 giây, chưa có câu nào) được hoàn lượt');

r = await call({ action: 'consume', device: DEV, feature: 'voice', session: 'not-yet' }, { now: T + 29 * DAY });
check(r.allowed === false && r.cycleDays === 30, 'Sau 29 ngày: vẫn trong chu kỳ tháng, vẫn hết lượt');
r = await call({ action: 'consume', device: DEV, feature: 'voice', session: 'new1' }, { now: T + 30 * DAY + 1000 });
check(r.allowed && r.used.voice === 1, 'Sau 30 ngày (giờ máy chủ): chu kỳ mới, đếm lại từ 1');
r = await call({ action: 'status', device: D5 }, { now: T + 30 * DAY + 1000 });
check(r.used.interp === 0, 'Sang tháng mới: lượt Phiên dịch Live cũng được làm mới (0/2)');

check((await call({ action: 'status', device: DEV }, { key: 'sai' })).status === 403, 'Sai khóa app → 403');
check((await call({ action: 'status', device: 'abc' })).status === 400, 'Mã máy không hợp lệ → 400');
check((await call({ action: 'consume', device: DEV, feature: 'chat', session: 'x' })).status === 400, 'Tính năng lạ → 400');
check((await call({ action: 'consume', device: DEV, feature: 'voice', session: "x'; DROP TABLE pro_quota;--" })).status === 400, 'Chèn SQL qua session → 400');
const envRate = { ...env, RATE_MAX: '5' };
const D4 = 'd'.repeat(64);
await call({ action: 'consume', device: D4, feature: 'voice', session: 'z0' }, { env: envRate });
let last;
for (let i = 0; i < 8; i++) last = await call({ action: 'status', device: D4 }, { env: envRate });
check(last.status === 429, 'Gửi dồn dập (>RATE_MAX/10 phút) → 429');

console.log(`\n${pass}/${pass + fail} kiểm tra đạt`);
process.exit(fail ? 1 : 0);
