#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const W = path.join(ROOT, 'tools', 'community-library-worker');
const { createD1, createR2, migrations } = await import(pathToFileURL(path.join(W, 'dev_shims.mjs')).href);
const { handle } = await import(pathToFileURL(path.join(W, 'src', 'worker.js')).href);
const { reconcile } = await import(pathToFileURL(path.join(W, 'src', 'reconcile.js')).href);
const { theoreticalMaxItems, CONTENT_TYPES, localeBudget, localeBudgets, sumLocaleBudgets, readConfig } = await import(pathToFileURL(path.join(W, 'src', 'config.js')).href);
const { render } = await import(pathToFileURL(path.join(W, 'gen_locales.mjs')).href);
const util = await import(pathToFileURL(path.join(W, 'src', 'util.js')).href);

let pass = 0, failN = 0;
const check = (ok, msg, extra) => { ok ? pass++ : failN++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 400) : '')); };
const section = (t) => console.log('\n' + t);

const ADMIN = 'admin-token-for-tests-0123456789abcdef';
let T = Date.UTC(2026, 11, 14, 8);
function makeEnv(extra = {}) {
  return { DB: createD1(), BUCKET: createR2({ clock: () => T }), INSTALL_SALT: 'test-salt', ADMIN_TOKEN: ADMIN, ...extra };
}
const INST = { a: 'install-aaaaaaaaaaaaaaaa', b: 'install-bbbbbbbbbbbbbbbb', c: 'install-cccccccccccccccc', d: 'install-dddddddddddddddd' };

async function call(env, method, p, o = {}) {
  const headers = { 'content-type': o.ctype || 'application/json', 'cf-connecting-ip': o.ip || '1.2.3.4' };
  if (o.install !== null) headers['x-install-id'] = o.install || INST.a;
  if (o.idem) headers['idempotency-key'] = o.idem;
  if (o.admin) headers.authorization = 'Bearer ' + o.admin;
  if (o.etag) headers['if-none-match'] = o.etag;
  let body;
  if (o.raw) { body = o.raw; headers['content-length'] = String(o.length ?? o.raw.length); }
  else if (o.body !== undefined) { body = JSON.stringify(o.body); headers['content-length'] = String(Buffer.byteLength(body)); }
  const req = new Request('https://lib.example.workers.dev' + p, { method, headers, body, duplex: 'half' });
  const res = await handle(req, env, o.now ?? T);
  const text = res.http === 304 ? '' : await res.text();
  let j = {};
  try { j = text ? JSON.parse(text) : {}; } catch (_) { j = { raw: text }; }
  return { http: res.status, headers: res.headers, ...j };
}

const POOL = ['menu', 'table', 'order', 'waiter', 'bill', 'soup', 'dessert', 'reservation', 'window', 'allergy', 'spicy', 'water', 'coffee', 'salad', 'chicken', 'rice', 'noodles', 'receipt', 'tip', 'card',
  'ticket', 'platform', 'delay', 'luggage', 'passport', 'gate', 'seat', 'boarding', 'customs', 'taxi', 'hotel', 'key', 'towel', 'breakfast', 'checkout', 'pharmacy', 'fever', 'headache', 'tablet', 'appointment'];
const TPL = [
  (a, b) => `Could I ask about the ${a} and the ${b} please?`,
  (a, b) => `I think the ${a} is near the ${b}, isn't it?`,
  (a, b) => `Sorry, we have no ${a} today, but the ${b} is fresh.`,
  (a, b) => `How much does the ${a} cost compared with the ${b}?`,
  (a, b) => `My friend recommended the ${a}; have you tried the ${b}?`,
  (a, b) => `Please bring the ${a} first and the ${b} later.`,
  (a, b) => `Is the ${a} included, or do I pay extra for the ${b}?`,
  (a, b) => `Great, I will take the ${a} and maybe a ${b} too.`,
];
const word = (n) => { let s = ''; n = Math.abs(n) + 1000; while (n > 0) { s += 'bcdfghjklmnprstvz'[n % 17] + 'aeiou'[n % 5]; n = Math.floor(n / 7); } return s; };
function lesson(seed, o = {}) {
  const r = (i) => (i % 3 === 0 ? POOL[(seed * 7 + i * 13) % POOL.length] : word(seed * 131 + i * 17));
  const lines = [];
  for (let i = 0; i < 8; i++) lines.push({ character_id: i % 2 ? 'c2' : 'c1', speaker: i % 2 ? 'Tom' : 'Anna', gender: i % 2 ? 'male' : 'female', emotion: 'calm', delivery: 'normal pace', text: TPL[(seed + i * 3) % TPL.length](r(i), r(i + 4)) });
  return {
    title: o.title || `At the restaurant ${seed}`,
    category: 'restaurant',
    level: o.cefr || 'A1',
    introduction_vi: o.intro || 'Trong bài này bạn sẽ học cách gọi món ở nhà hàng một cách lịch sự.',
    introduction_en: `In this lesson you will practise talking about the ${r(1)} and the ${r(2)} politely.`,
    vocabulary: [0, 1, 2, 3].map((i) => ({ word: r(i), meaning_vi: `nghĩa của từ số ${i} trong bài`, meaning_en: `meaning of ${r(i)}`, example: TPL[(seed + i) % TPL.length](r(i), r(i + 2)) })),
    grammar_point: { title: 'Would like', explanation_vi: 'Dùng "would like" để nói lịch sự hơn "want".', explanation_en: 'Use would like to be polite.', examples: [`I would like the ${r(7)}.`] },
    situations: [{ title: 'Ordering', context_vi: 'Bạn đang gọi món trong nhà hàng.', context_en: 'You are ordering food.', dialogue: lines }],
    quiz: { questions: [{ type: 'mcq', question: `What does ${r(2)} mean?`, options: ['a', 'b', 'c'], answer: 'a', explanation_vi: 'Đáp án đúng là a vì đây là nghĩa chính.' }] },
    study_guide_vi: { steps: ['Nghe hội thoại hai lần.', 'Lặp lại từng câu thật chậm.'] },
  };
}
function masterBody(seed, o = {}) {
  return { content_type: o.type || 'lesson', schema_version: 1, cefr: o.cefr || 'A1', category: 'restaurant', topic: 'ordering food', title: o.title || `At the restaurant ${seed}`, summary: 'Order food politely', learning_lang: 'es', source_support_lang: o.support || 'vi', source_content: o.content || lesson(seed, o), quality_score: o.quality ?? 82 };
}
function listeningBody(seed, o = {}) {
  const r = (i) => POOL[(seed * 11 + i * 7) % POOL.length];
  const transcript = Array.from({ length: 6 }, (_, i) => TPL[(seed + i * 5) % TPL.length](r(i) + word(seed * 31 + i), r(i + 3))).join(' ');
  return {
    content_type: 'listening', schema_version: 1, cefr: o.cefr || 'A2', category: 'listening', topic: `Daily talk ${seed}`, title: `Listening ${seed}`, summary: '', learning_lang: 'es',
    source_support_lang: o.support || 'vi', quality_score: 80,
    source_content: {
      kind: 'listening', title: `Listening ${seed}`, topic: `Daily talk ${seed}`, situation: 'At a cafe', transcript,
      questions: [0, 1, 2, 3].map((i) => ({ question: `Question ${i} about ${r(i)}?`, options: ['A', 'B', 'C', 'D'], answer: 'A', explanation: 'Because of the text.' })),
      vocabulary: [{ word: r(1), meaning: 'nghĩa' }],
    },
  };
}
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
function webp(n = 2048, exif = false) {
  const b = Buffer.alloc(n, 7);
  b.write('RIFF', 0); b.writeUInt32LE(n - 8, 4); b.write('WEBP', 8); b.write('VP8 ', 12);
  if (exif) b.write('EXIF', 40);
  return b;
}
function jpegExif(n = 2048) { const b = Buffer.alloc(n, 3); b[0] = 0xff; b[1] = 0xd8; b[2] = 0xff; b[3] = 0xe1; b.write('Exif\u0000\u0000', 6, 'binary'); return b; }
function wav(n = 4096) { const b = Buffer.alloc(n, 1); b.write('RIFF', 0); b.writeUInt32LE(n - 8, 4); b.write('WAVE', 8); return b; }
async function quota(env, key) { return env.DB.prepare('SELECT * FROM library_quota_usage WHERE quota_key = ?').bind(key).first(); }
async function uploadImage(env, id, slot, install, bytes, mime = 'image/webp') {
  const r = await call(env, 'POST', `/v1/library/master/${id}/assets/reserve`, { install, body: { asset_slot: slot, mime_type: mime, size_bytes: bytes.length, sha256: sha(bytes) } });
  if (!r.ok) return { reserve: r };
  const u = await call(env, 'PUT', r.upload_url, { install, raw: bytes, ctype: mime });
  if (!u.ok) return { reserve: r, upload: u };
  const c = await call(env, 'POST', `/v1/library/master/${id}/assets/contribute`, { install, body: { reservation_id: r.reservation_id } });
  return { reserve: r, upload: u, contribute: c };
}
async function uploadAudio(env, locale, id, install, o = {}) {
  const bytes = o.bytes || wav(o.size || 4096);
  const tl = { segments: [{ start_ms: 0, end_ms: 1200, lang: locale, role: 'teacher' }, { start_ms: 1200, end_ms: 2600, lang: 'en', role: 'dialogue', speaker: 'Tom' }] };
  const body = { audio_script_hash: o.script || sha('script-' + locale), voice_profile: o.voice || { teacher: 'Kore', S1: 'Puck', S2: 'Leda' }, tts_model_version: o.model || 'gemini-tts-2026', mime_type: 'audio/wav', size_bytes: bytes.length, sha256: sha(bytes), duration_ms: 2600, timeline_bytes: Buffer.byteLength(JSON.stringify(tl)) };
  const r = await call(env, 'POST', `/v1/library/${locale}/lessons/${id}/audio/reserve`, { install, body });
  if (!r.ok) return { reserve: r };
  const u = await call(env, 'PUT', r.upload_url, { install, raw: bytes, ctype: 'audio/wav' });
  if (!u.ok) return { reserve: r, upload: u };
  const p = await call(env, 'POST', `/v1/library/${locale}/lessons/${id}/audio/publish`, { install, body: { reservation_id: r.reservation_id, timeline: tl } });
  return { reserve: r, upload: u, publish: p };
}

section('Cấu hình và hạn mức');
check(theoreticalMaxItems() === 42750, `tổng master tối đa lý thuyết = 42.750 (${theoreticalMaxItems()})`);
check(CONTENT_TYPES.exam.A1 === 0 && CONTENT_TYPES.exam.C2 === 800 && CONTENT_TYPES.quiz.A1 === 2500, 'bảng CEFR đúng (IELTS/SAT chỉ B1–C2, Quiz A1 2.500)');
const reg = JSON.parse(fs.readFileSync(path.join(ROOT, 'bot', 'i18n', 'registry.json'), 'utf8'));
check(fs.readFileSync(path.join(W, 'src', 'locales.js'), 'utf8') === render(reg), 'src/locales.js khớp bot/i18n/registry.json (chạy gen_locales.mjs khi đổi registry)');
const toml = fs.readFileSync(path.join(W, 'wrangler.toml'), 'utf8');
check(/binding = "BUCKET"/.test(toml) && /binding = "DB"/.test(toml) && /crons/.test(toml) && !/ADMIN_TOKEN|INSTALL_SALT|API_TOKEN/.test(toml), 'wrangler.toml: binding R2 + D1 + cron, không chứa secret');
{
  const env = makeEnv();
  const h = await call(env, 'GET', '/health');
  check(h.ok && h.db && h.bucket, 'health endpoint');
  const q = await call(env, 'GET', '/v1/library/quota');
  check(q.budget.effective_budget_bytes === 8e9, 'ngân sách thư viện mặc định = MIN(8 GB, 10 GB − 0 − 2 GB) = 8 GB', q.budget);
  const env2 = makeEnv({ OTHER_R2_USAGE_BYTES: String(3.5e9) });
  const q2 = await call(env2, 'GET', '/v1/library/quota');
  check(q2.budget.effective_budget_bytes === 4.5e9, 'R2 ngoài thư viện 3,5 GB → ngân sách còn 4,5 GB (không coi mỗi bucket có 10 GB)', q2.budget);
  const q3 = await call(makeEnv({ R2_LIBRARY_BUDGET_BYTES: '6000000000' }), 'GET', '/v1/library/quota');
  check(q3.budget.effective_budget_bytes === 6e9 && /R2_LIBRARY_BUDGET_BYTES = "8000000000"/.test(toml), 'R2_LIBRARY_BUDGET_BYTES (wrangler.toml = 8000000000) đặt trần ngân sách thư viện', q3.budget);
  const cfg = readConfig({}, {});
  const b = localeBudgets(cfg);
  const full = reg.locales ? reg.locales.filter((l) => l.status === 'full' && l.code !== 'vi').length : Object.values(b).filter((v) => v === 350e6).length;
  check(Object.keys(b).length === 40 && localeBudget(cfg, 'vi') === 1e9 && localeBudget(cfg, 'fr') === 350e6 && localeBudget(cfg, 'ja') === 350e6 && localeBudget(cfg, 'nl') === 50e6 && localeBudget(cfg, 'sw') === 50e6,
    'mỗi ngôn ngữ một ngăn riêng: vi 1 GB, ngôn ngữ đầy đủ 350 MB, ngôn ngữ một phần 50 MB', { vi: b.vi, fr: b.fr, nl: b.nl });
  check(full === 16 && Object.values(b).filter((v) => v === 50e6).length === 23, '16 ngôn ngữ đầy đủ (ngoài vi) × 350 MB, 23 ngôn ngữ một phần × 50 MB', full);
  check(sumLocaleBudgets(cfg) === 7.75e9 && sumLocaleBudgets(cfg) <= q.budget.effective_budget_bytes && sumLocaleBudgets(cfg) + 2e9 <= 10e9, 'tổng các ngăn = 7,75 GB ≤ ngân sách 8 GB, còn ≥ 2 GB dự phòng trong 10 GB miễn phí', sumLocaleBudgets(cfg));
  check(localeBudget(readConfig({ LOCALE_CAPS: '{"fr":123000000}' }, {}), 'fr') === 123e6 && localeBudget(readConfig({}, { LOCALE_CAPS: { nl: 0 } }), 'nl') === 0, 'quản trị chỉnh riêng ngăn của từng ngôn ngữ (LOCALE_CAPS)');
  const qv = await call(env, 'GET', '/v1/library/quota?locale=vi');
  check(qv.locale && qv.locale.code === 'vi' && qv.locale.storage.limit_bytes === 1e9 && qv.cefr.listening.A1.limit === 1200, 'quota theo ngôn ngữ: ngăn vi 1 GB + hạn mức CEFR riêng của thư viện vi', qv.locale);
}

section('A. Global Master Repository');
const env = makeEnv();
const p1 = await call(env, 'POST', '/v1/library/master/publish', { install: INST.a, idem: 'idem-publish-0001', body: masterBody(1) });
check(p1.ok && p1.http === 200 && /^master_a1_restaurant_000001$/.test(p1.master_lesson_id), 'User A xuất bản bài A1 → master_a1_restaurant_000001', p1);
const id1 = p1.master_lesson_id;
check(p1.image_status === 'missing_image' && p1.resource_status === 'partial', 'bài thiếu ảnh (và chưa có audio) vẫn xuất bản: image_status missing_image, resource_status partial');
const replay = await call(env, 'POST', '/v1/library/master/publish', { install: INST.a, idem: 'idem-publish-0001', body: masterBody(1) });
check(replay.master_lesson_id === id1 && replay.headers.get('x-idempotent-replay') === '1', 'gửi lại cùng Idempotency-Key → trả lại kết quả cũ, không tạo bài mới');
const keys1 = [...env.BUCKET._store.keys()];
check(keys1.length === 1 && keys1[0] === `global/masters/${id1}/v1/content.json`, 'R2 chỉ có 1 object master (global/masters/<id>/v1/content.json)', keys1);
const sVi = await call(env, 'GET', '/v1/library/master/search?locale=vi&cefr=A1', { install: INST.b });
const sJa = await call(env, 'GET', '/v1/library/master/search?locale=ja&cefr=A1', { install: INST.b });
const sKo = await call(env, 'GET', '/v1/library/master/search?locale=ko&q=restaurant', { install: INST.c });
check(sVi.items.length === 1 && sVi.items[0].master_lesson_id === id1 && sVi.items[0].library_locale === 'vi', 'người dùng tiếng Việt thấy bài trong thư viện tiếng Việt', sVi);
check(sJa.items.length === 0 && sKo.items.length === 0, 'người dùng tiếng Nhật/Hàn KHÔNG thấy bài tiếng Việt (thư viện tách riêng theo ngôn ngữ)', [sJa.items.length, sKo.items.length]);
check(sVi.items[0].resource_status === 'partial' && !('localized' in sVi.items[0]), 'thiếu ảnh + audio = partial; không còn trường bản dịch', sVi.items[0]);
check((await call(env, 'GET', '/v1/library/master/search?cefr=A1')).error === 'invalid_locale', 'tìm kiếm bắt buộc có ngôn ngữ (không trả lẫn mọi ngôn ngữ)');
const dup = await call(env, 'POST', '/v1/library/master/publish', { install: INST.b, body: masterBody(1) });
check(dup.http === 409 && dup.error === 'duplicate' && dup.master_lesson_id === id1 && !dup.semantic, 'bài trùng hash → duplicate, không lưu thêm');
const near = masterBody(1);
near.source_content.vocabulary[0].example = near.source_content.vocabulary[0].example + ' Thanks.';
const dup2 = await call(env, 'POST', '/v1/library/master/publish', { install: INST.b, body: near });
check(dup2.error === 'duplicate' && dup2.semantic === true, 'gần như giống hệt (sửa vài chữ) → duplicate theo simhash', dup2);
const other = await call(env, 'POST', '/v1/library/master/publish', { install: INST.b, body: masterBody(2) });
check(other.ok && other.master_lesson_id.endsWith('000002'), 'bài khác mục tiêu/nội dung cùng chủ đề vẫn được xuất bản');
for (const inst of [INST.b, INST.c, INST.b]) await call(env, 'POST', `/v1/library/master/${id1}/download`, { install: inst });
const detail = await call(env, 'GET', `/v1/library/master/${id1}`, { install: INST.b });
check(detail.master.downloads === 2, 'lượt tải đếm 1 lần/máy (B, C, B lặp → 2)', detail.master);
check((await quota(env, 'count:vi:lesson:A1')).used_count === 2, 'lượt tải không làm tăng số bài trong hạn mức CEFR (đếm riêng thư viện vi)');
check(detail.content.vocabulary.length === 4 && detail.content.introduction_vi, 'tải được nội dung master (kể cả khi chưa có ảnh)');
const priv = masterBody(3);
priv.source_content.introduction_en += ' My key is AIzaSyA1234567890abcdefghijklmnop';
const pr = await call(env, 'POST', '/v1/library/master/publish', { install: INST.a, body: priv });
check(pr.error === 'invalid_content' && pr.reason === 'private_data', 'nội dung chứa API key → bị từ chối (private_data)', pr);
const ex = masterBody(4); ex.source_content.introduction_en += ' Email anna@example.com for details.';
check((await call(env, 'POST', '/v1/library/master/publish', { install: INST.a, body: ex })).ok, 'email mẫu @example.com trong bài viết không bị coi là dữ liệu cá nhân');
const bad = await call(env, 'POST', '/v1/library/master/publish', { install: INST.a, body: { ...masterBody(5), source_support_lang: 'xx' } });
check(bad.error === 'invalid_locale', 'source_support_lang lạ → invalid_locale');
const noInst = await call(env, 'POST', '/v1/library/master/publish', { install: null, body: masterBody(6) });
check(noInst.http === 403, 'không có X-Install-Id → không cho ghi');

section('B. Thư viện riêng từng ngôn ngữ, không dịch chéo');
const pJa = await call(env, 'POST', '/v1/library/master/publish', { install: INST.b, body: masterBody(1, { support: 'ja', title: 'レストランで注文する' }) });
check(pJa.ok && pJa.library_locale === 'ja' && pJa.master_lesson_id !== id1, 'bài tạo bằng tiếng Nhật vào thư viện ja (không bị coi là trùng với bài vi)', pJa);
const idJa = pJa.master_lesson_id;
const lJa = await call(env, 'GET', '/v1/library/master/search?locale=ja');
const lVi = await call(env, 'GET', '/v1/library/master/search?locale=vi');
check(lJa.items.length === 1 && lJa.items[0].master_lesson_id === idJa && !lVi.items.some((x) => x.master_lesson_id === idJa), 'mỗi thư viện chỉ chứa bài của ngôn ngữ ấy', [lJa.items.map((x) => x.master_lesson_id), lVi.items.map((x) => x.master_lesson_id)]);
const vVi = await call(env, 'GET', `/v1/library/vi/lessons/${id1}`);
check(vVi.ok && vVi.source_locale === true && vVi.localization === null && vVi.content.vocabulary.length === 4, 'mở bài vi trong thư viện vi → nội dung gốc');
const xJa = await call(env, 'GET', `/v1/library/ja/lessons/${id1}`);
check(xJa.http === 404 && xJa.error === 'not_found', 'mở bài vi bằng thư viện ja → not_found (không trả bài ngôn ngữ khác)', xJa);
const tr = await call(env, 'POST', `/v1/library/ja/lessons/${id1}/localization`, { install: INST.b, body: { source_content_version: 1, translation_version: 1, quality_score: 85, content: { overlay: {} } } });
const trGet = await call(env, 'GET', `/v1/library/ja/lessons/${id1}/localization`);
check(tr.http === 404 && trGet.http === 404, 'không còn API bản dịch: bài học được tạo theo ngôn ngữ cài đặt, không dịch từ ngôn ngữ khác', [tr.http, trGet.http]);
check((await call(env, 'GET', `/v1/library/master/${id1}/manifest?locale=ja`)).error === 'not_found', 'manifest theo ngôn ngữ khác → not_found');
check((await call(env, 'GET', `/v1/library/xx/lessons/${id1}`)).error === 'invalid_locale', 'locale lạ → invalid_locale');
check((await quota(env, 'locale:ja')).used_bytes > 0 && (await quota(env, 'locale:vi')).used_bytes > 0 && (await quota(env, 'count:ja:lesson:A1')).used_count === 1, 'dung lượng + số bài tính vào ngăn của đúng ngôn ngữ');
const rev = lesson(1); rev.introduction_en = 'Updated: In this lesson you will learn to order food politely and ask about allergies.';
rev.vocabulary.push({ word: 'allergy', meaning_vi: 'dị ứng', meaning_en: 'a bad reaction', example: 'I have a nut allergy.' });
const rv = await call(env, 'POST', `/v1/library/master/${id1}/revise`, { install: INST.a, body: { source_content: rev, quality_score: 85, title: 'At the restaurant 1' } });
check(rv.ok && rv.content_version === 2 && !('stale_localizations' in rv), 'người tạo cập nhật bài gốc → content_version = 2', rv);
check((await call(env, 'POST', `/v1/library/master/${id1}/revise`, { install: INST.b, body: { source_content: rev, quality_score: 85 } })).http === 403, 'người khác không sửa được bài gốc');
const mf = await call(env, 'GET', `/v1/library/master/${id1}/manifest?locale=vi`);
check(mf.ok && !('localizations' in mf) && env.BUCKET._store.has(`global/masters/${id1}/v1/content.json`), 'manifest không còn danh sách bản dịch; giữ master v1 cho người đang dùng', mf);
const etag = mf.etag;
const nm = await call(env, 'GET', `/v1/library/master/${id1}/manifest?locale=vi`, { etag: (await call(env, 'GET', `/v1/library/master/${id1}/manifest?locale=vi`)).etag });
check(nm.http === 304 && etag, 'manifest có ETag → 304 khi không đổi');

section('C. Hình ảnh của bài');
const img = webp(3000);
const c1 = await uploadImage(env, id1, 'cover_image', INST.b, img);
check(c1.contribute && c1.contribute.ok && c1.contribute.manifest.assets.length === 1, 'User B bổ sung ảnh cover → manifest có 1 ảnh', c1);
const assetId = c1.contribute && c1.contribute.asset_id;
const mfVi = await call(env, 'GET', `/v1/library/vi/lessons/${id1}?content=0`);
check(mfVi.manifest.assets[0].asset_id === assetId && mfVi.manifest.master.asset_manifest_version === 1, 'bài vi có ảnh (asset_manifest_version 1)');
check([...env.BUCKET._store.keys()].filter((k) => k.startsWith('global/assets/')).length === 1, 'ảnh lưu 1 bản ở global/assets/');
const sCover = await call(env, 'GET', '/v1/library/master/search?locale=vi');
const withCover = sCover.items.find((x) => x.master_lesson_id === id1), noCover = sCover.items.find((x) => x.master_lesson_id !== id1);
check(withCover && withCover.cover_url === `/v1/library/blob/asset/${assetId}` && noCover && noCover.cover_url === '', 'danh sách tìm kiếm trả cover_url của ảnh bài (để hiện ảnh thu nhỏ), bài chưa có ảnh thì rỗng');
const c2 = await uploadImage(env, id1, 'cover_image', INST.c, webp(2500));
check(c2.reserve.error === 'already_filled' && c2.reserve.manifest, 'slot đã có ảnh → already_filled + manifest mới nhất, không ghi đè');
const id2 = other.master_lesson_id;
const [ra, rb] = await Promise.all([
  call(env, 'POST', `/v1/library/master/${id2}/assets/reserve`, { install: INST.b, body: { asset_slot: 'main_illustration', mime_type: 'image/webp', size_bytes: 3000, sha256: sha(webp(3000)) } }),
  call(env, 'POST', `/v1/library/master/${id2}/assets/reserve`, { install: INST.c, body: { asset_slot: 'main_illustration', mime_type: 'image/webp', size_bytes: 2600, sha256: sha(webp(2600)) } }),
]);
check([ra, rb].filter((x) => x.ok).length === 1 && [ra, rb].some((x) => x.error === 'slot_busy'), 'hai người cùng đóng góp một slot → chỉ một reservation', [ra.error, rb.error]);
const win = ra.ok ? ra : rb, winInst = ra.ok ? INST.b : INST.c, winBytes = ra.ok ? webp(3000) : webp(2600);
await call(env, 'PUT', win.upload_url, { install: winInst, raw: winBytes, ctype: 'image/webp' });
const cw = await call(env, 'POST', `/v1/library/master/${id2}/assets/contribute`, { install: winInst, body: { reservation_id: win.reservation_id } });
check(cw.ok, 'người giữ chỗ hoàn tất đóng góp');
const ex1 = await uploadImage(env, id2, 'cover_image', INST.b, jpegExif(3000), 'image/jpeg');
check(ex1.upload && ex1.upload.error === 'invalid_content' && ex1.upload.reason === 'metadata', 'ảnh còn EXIF → bị từ chối, không lưu', ex1.upload);
check((await quota(env, 'locale:vi')).reserved_bytes === 0, 'từ chối ảnh → giải phóng dung lượng giữ chỗ của ngăn vi');
const mism = await call(env, 'POST', `/v1/library/master/${id2}/assets/reserve`, { install: INST.b, body: { asset_slot: 'cover_image', mime_type: 'image/webp', size_bytes: 3000, sha256: sha(webp(3000)) } });
const up1 = await call(env, 'PUT', mism.upload_url, { install: INST.b, raw: webp(3000, false).fill(9, 100, 200), ctype: 'image/webp' });
check(up1.error === 'upload_failed', 'SHA-256 không khớp → upload_failed', up1);
const up2 = await call(env, 'PUT', mism.upload_url, { install: INST.b, raw: webp(3000), ctype: 'image/webp' });
check(up2.ok, 'thử lại cùng reservation → upload thành công');
const cancel = await call(env, 'POST', `/v1/library/upload/${mism.reservation_id}/cancel`, { install: INST.b });
check(cancel.ok && !env.BUCKET._store.has(mism.upload_url) , 'hủy đóng góp → xóa object, giải phóng chỗ');
const bl = await call(env, 'GET', `/v1/library/blob/asset/${assetId}`);
const bl304 = await call(env, 'GET', `/v1/library/blob/asset/${assetId}`, { etag: bl.headers.get('etag') });
check(bl.http === 200 && bl.headers.get('content-type') === 'image/webp' && bl304.http === 304, 'tải ảnh qua /blob có ETag, lần sau 304');
{
  const envI = makeEnv();
  const pm = await call(envI, 'POST', '/v1/library/master/publish', { body: masterBody(11) });
  await call(envI, 'POST', '/v1/admin/settings', { admin: ADMIN, body: { LOCALE_BUDGET_MAIN_BYTES: (await quota(envI, 'locale:vi')).used_bytes + 4000 } });
  const ok1 = await uploadImage(envI, pm.master_lesson_id, 'cover_image', INST.b, webp(3000));
  const full = await uploadImage(envI, pm.master_lesson_id, 'main_illustration', INST.b, webp(3000));
  check(pm.ok && ok1.contribute.ok && full.reserve.error === 'locale_quota_full', 'ngăn vi đầy → ảnh mới bị từ chối (locale_quota_full)', full.reserve);
  const still = await call(envI, 'GET', `/v1/library/vi/lessons/${pm.master_lesson_id}`);
  check(still.ok && still.manifest.assets.length === 1, 'ngăn đầy: bài vẫn tải được, ảnh cũ giữ nguyên');
  const pf = await call(envI, 'POST', '/v1/library/master/publish', { body: masterBody(12, { support: 'fr' }) });
  check(pf.ok && (await uploadImage(envI, pf.master_lesson_id, 'cover_image', INST.b, webp(3000))).contribute.ok, 'ngăn vi đầy không ảnh hưởng thư viện tiếng Pháp');
}

section('D. Audio thuộc thư viện của bài');
const av = await uploadAudio(env, 'vi', id1, INST.a);
check(av.publish && av.publish.ok, 'tạo audio tiếng Việt cho bài vi', av);
const ajNo = await uploadAudio(env, 'ja', id1, INST.b);
check(ajNo.reserve.error === 'invalid_locale' && ajNo.reserve.reason === 'other_locale', 'không thêm audio ngôn ngữ khác vào bài vi', ajNo.reserve);
const aj = await uploadAudio(env, 'ja', idJa, INST.b, { script: sha('ja-script'), voice: { teacher: 'Kore', S1: 'Charon', S2: 'Aoede' } });
check(aj.publish && aj.publish.ok, 'bài ja có audio riêng của thư viện ja');
const listVi = await call(env, 'GET', `/v1/library/vi/lessons/${id1}/audio`);
const listX = await call(env, 'GET', `/v1/library/ja/lessons/${id1}/audio`);
check(listVi.audio.length === 1 && listVi.audio[0].support_lang === 'vi' && listX.error === 'not_found', 'không dùng nhầm audio giữa thư viện', [listVi.audio, listX.error]);
const reuse = await uploadAudio(env, 'ja', idJa, INST.d, { script: sha('ja-script'), voice: { teacher: 'Kore', S1: 'Charon', S2: 'Aoede' } });
check(reuse.reserve.error === 'duplicate' && reuse.reserve.audio.audio_id === aj.publish.audio_id, 'cùng kịch bản + cùng giọng → tái sử dụng audio đã có');
check(JSON.stringify(reuse.reserve.audio.voice_profile) === JSON.stringify({ S1: 'Charon', S2: 'Aoede', teacher: 'Kore' }), 'cấu hình giọng được lưu (không random lại khi tái sử dụng)');
const changed = await uploadAudio(env, 'ja', idJa, INST.d, { script: sha('ja-script-v2') });
check(changed.publish && changed.publish.ok && changed.publish.cache_key !== aj.publish.cache_key, 'kịch bản thay đổi → audio phiên bản mới (cache key khác)');
const tl = await call(env, 'GET', `/v1/library/blob/timeline/${aj.publish.audio_id}`);
check(tl.segments && tl.segments[1].lang === 'en' && tl.segments[0].lang === 'ja', 'timeline: lời giáo viên ja, hội thoại en');
check(av.publish.url && (await call(env, 'GET', av.publish.url)).http === 200, 'tải audio qua /blob');
{
  const envA = makeEnv();
  const pm = await call(envA, 'POST', '/v1/library/master/publish', { body: masterBody(12) });
  const cap = (await quota(envA, 'locale:vi')).used_bytes + 7000;
  await call(envA, 'POST', '/v1/admin/settings', { admin: ADMIN, body: { LOCALE_CAPS: { vi: cap } } });
  const a1 = await uploadAudio(envA, 'vi', pm.master_lesson_id, INST.a, { size: 5000 });
  const a2 = await uploadAudio(envA, 'vi', pm.master_lesson_id, INST.a, { size: 5000, script: sha('x2') });
  check(a1.publish.ok && a2.reserve.error === 'locale_quota_full', 'ngăn vi hết chỗ → audio mới bị từ chối (locale_quota_full)', a2.reserve);
  const cont = await call(envA, 'GET', `/v1/library/vi/lessons/${pm.master_lesson_id}`);
  check(cont.ok && cont.manifest.audio.length === 1, 'hết chỗ: bài vẫn mở được, audio cũ giữ nguyên');
  const u = (await quota(envA, 'locale:vi'));
  check(u.used_bytes <= cap && u.reserved_bytes === 0 && u.limit_bytes === cap, 'không vượt ngăn của ngôn ngữ, không còn chỗ giữ treo', u);
}

section('E. Từ vựng Vocab 6000 theo support_lang');
{
  const envV = makeEnv({ VOCAB_PER_LOCALE: '2' });
  const items = [{ word_id: 'w0001', version: 1, content: { meaning: 'りんご', example_translation: 'りんごを食べます。' } }, { word_id: 'w0002', version: 1, content: { meaning: 'みず', example_translation: '水を飲みます。' } }];
  const v1 = await call(envV, 'POST', '/v1/library/ja/vocab', { body: { learning_lang: 'es', items } });
  check(v1.ok && v1.published.length === 2, 'lưu 2 nghĩa tiếng Nhật', v1);
  const v2 = await call(envV, 'POST', '/v1/library/ja/vocab', { body: { learning_lang: 'es', items } });
  check(v2.duplicate.length === 2 && !v2.published.length, 'gửi lại → duplicate, không nhân bản');
  const v3 = await call(envV, 'POST', '/v1/library/ja/vocab', { body: { learning_lang: 'es', items: [{ word_id: 'w0003', version: 1, content: { meaning: 'いぬ' } }] } });
  check(v3.error === 'locale_quota_full', 'đủ hạn mức từ vựng của locale → locale_quota_full', v3);
  const g = await call(envV, 'GET', '/v1/library/ja/vocab?ids=w0001,w0002,w0009');
  check(g.items.w0001.content.meaning === 'りんご' && g.missing.includes('w0009'), 'đọc nghĩa đã có; từ chưa có trả về missing');
  const ko = await call(envV, 'GET', '/v1/library/ko/vocab?ids=w0001');
  check(!ko.items.w0001, 'không trả nghĩa tiếng Nhật cho người học tiếng Hàn');
}

section('F. Quota, đồng thời, reconciliation');
{
  const envQ = makeEnv({ CEFR_QUOTAS_JSON: JSON.stringify({ lesson: { A1: 1 } }) });
  const a = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(21) });
  const b = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(22) });
  const c = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(23, { cefr: 'A2' }) });
  const q = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(24, { type: 'quiz' }) });
  check(a.ok && b.error === 'level_quota_full', 'A1 đạt giới hạn → không xuất bản thêm A1', b);
  check(c.ok && q.ok, 'A2 và category khác vẫn hoạt động');
  const e = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(25, { type: 'exam', cefr: 'A1' }) });
  check(e.error === 'category_quota_full', 'IELTS/SAT A1 không có hạn mức → category_quota_full');
  check((await call(envQ, 'GET', '/v1/library/master/search?locale=vi')).items.length === 3, 'bài đã có vẫn tải lại được khi một nhóm hết hạn mức');
  const f = await call(envQ, 'POST', '/v1/library/master/publish', { body: masterBody(26, { support: 'fr' }) });
  check(f.ok, 'hạn mức CEFR tính riêng từng thư viện: vi hết A1 nhưng fr vẫn xuất bản A1', f);
}
{
  const envT = makeEnv({ OTHER_R2_USAGE_BYTES: String(10e9 - 2e9 - 4500) });
  const ok1 = await call(envT, 'POST', '/v1/library/master/publish', { body: masterBody(31) });
  const no = await call(envT, 'POST', '/v1/library/master/publish', { body: masterBody(32) });
  check(ok1.ok && no.error === 'quota_full', 'tổng R2 (tính cả dữ liệu ngoài thư viện) chạm ngân sách → dừng xuất bản mới', no);
}
{
  const envC = makeEnv({ LOCALE_BUDGET_MAIN_BYTES: '20000' });
  const res = await Promise.all(Array.from({ length: 10 }, (_, i) => call(envC, 'POST', '/v1/library/master/publish', { install: 'install-par-' + String(i).padStart(8, '0'), ip: '9.9.9.' + i, body: masterBody(40 + i) })));
  const okN = res.filter((r) => r.ok).length;
  const g = await quota(envC, 'locale:vi');
  check(okN >= 1 && okN < 10 && res.filter((r) => !r.ok).every((r) => r.error === 'locale_quota_full'), `10 request đồng thời: ${okN} thành công, còn lại locale_quota_full`, res.filter((r) => !r.ok).map((r) => r.error + ':' + (r.reason || '')));
  check(g.used_bytes <= 20000 && g.reserved_bytes === 0 && (await quota(envC, 'total')).reserved_bytes === 0, 'không vượt hạn mức, không còn dung lượng giữ chỗ treo', g);
  const act = await envC.DB.prepare("SELECT COUNT(*) AS n FROM library_reservations WHERE state IN ('reserved','uploading','uploaded')").first();
  check(act.n === 0, 'không còn reservation mồ côi sau loạt đồng thời');
}
{
  const envR = makeEnv();
  envR.BUCKET._fail.put = 1;
  const r = await call(envR, 'POST', '/v1/library/master/publish', { body: masterBody(51) });
  check(r.error === 'upload_failed' && (await quota(envR, 'total')).reserved_bytes === 0 && (await quota(envR, 'count:vi:lesson:A1')).reserved_count === 0, 'R2 lỗi khi ghi → upload_failed, trả lại quota, không đánh dấu published');
  const realBatch = envR.DB.batch.bind(envR.DB);
  let tripped = false;
  envR.DB.batch = async (list) => { if (!tripped && list.some((st) => /INSERT INTO master_lessons/.test(st._q || ''))) { tripped = true; throw new Error('D1_ERROR: network'); } return realBatch(list); };
  const r2 = await call(envR, 'POST', '/v1/library/master/publish', { body: masterBody(52) });
  envR.DB.batch = realBatch;
  check(r2.error === 'server_error' && r2.reason === 'finalize_pending', 'R2 thành công nhưng D1 lỗi → không báo published', r2);
  const pend = await envR.DB.prepare("SELECT COUNT(*) AS n FROM library_reservations WHERE kind = 'master' AND state = 'uploaded'").first();
  check(pend.n === 1 && !(await envR.DB.prepare('SELECT 1 AS x FROM master_lessons').first()), 'reservation giữ trạng thái uploaded chờ đối soát, chưa có bài published');
  T += 20 * 60000;
  const rc = await reconcile(envR, T, {});
  check(rc.finalized === 1 && (await call(envR, 'GET', '/v1/library/master/search?locale=vi')).items.length === 1, 'reconciliation hoàn tất metadata cho object đã lên R2', rc);
  const pm = await call(envR, 'POST', '/v1/library/master/publish', { body: masterBody(53) });
  const rs = await call(envR, 'POST', `/v1/library/master/${pm.master_lesson_id}/assets/reserve`, { install: INST.b, body: { asset_slot: 'cover_image', mime_type: 'image/webp', size_bytes: 3000, sha256: sha(webp(3000)) } });
  await call(envR, 'PUT', rs.upload_url, { install: INST.b, raw: webp(3000), ctype: 'image/webp' });
  T += 20 * 60000;
  const rc2 = await reconcile(envR, T, {});
  const left = await envR.DB.prepare("SELECT COUNT(*) AS n FROM library_reservations WHERE state IN ('reserved','uploading','uploaded')").first();
  check(rc2.expired === 1 && left.n === 0 && (await quota(envR, 'locale:vi')).reserved_bytes === 0 && ![...envR.BUCKET._store.keys()].some((k) => k.startsWith('global/assets/')), 'ảnh tải lên nhưng không xác nhận → hết hạn: xóa object, trả quota', rc2);
  await envR.BUCKET.put('global/assets/ghost/cover_image/a_dead.webp', webp(1000));
  T += 2 * 86400000;
  const rc3 = await reconcile(envR, T, { force: true });
  check(rc3.orphans_deleted === 1 && !envR.BUCKET._store.has('global/assets/ghost/cover_image/a_dead.webp'), 'object mồ côi không được ghi nhận → bị dọn', rc3);
  check(rc3.measured_bytes > 0 && rc3.drift_bytes === 0, 'đối soát dung lượng R2 thực tế với bộ đếm (drift = 0)', rc3);
}
{
  const envP = makeEnv();
  await call(envP, 'POST', '/v1/admin/settings', { admin: ADMIN, body: { PAUSED: true } });
  const r = await call(envP, 'POST', '/v1/library/master/publish', { body: masterBody(61) });
  check(r.http === 503 && r.error === 'paused', 'quản trị tạm dừng thư viện → không ghi mới');
  const envD = makeEnv({ D1_DAILY_WRITE_BUDGET: '20' });
  await call(envD, 'POST', '/v1/library/master/publish', { body: masterBody(62) });
  const d = await call(envD, 'POST', '/v1/library/master/publish', { body: masterBody(63) });
  check(d.error === 'daily_limit', 'chạm ngân sách ghi D1 trong ngày → daily_limit (chờ ngày mới)', d);
  const envL = makeEnv({ INSTALL_WRITES_PER_HOUR: '2' });
  for (let i = 0; i < 2; i++) await call(envL, 'POST', '/v1/library/master/publish', { body: masterBody(70 + i) });
  check((await call(envL, 'POST', '/v1/library/master/publish', { body: masterBody(72) })).error === 'rate_limited', 'giới hạn tần suất theo installation');
  const envS = makeEnv();
  await envS.DB.prepare("INSERT INTO library_settings (key, value, updated_at) VALUES ('d1_size_bytes', '400000000', 0)").run();
  check((await call(envS, 'POST', '/v1/library/master/publish', { body: masterBody(73) })).reason === 'd1', 'D1 vượt ngưỡng nội bộ 350 MB → dừng ghi, dữ liệu cũ giữ nguyên');
}

section('G. Kiểm duyệt và quản trị');
{
  const envM = makeEnv({ REPORT_AUTOHIDE: '3' });
  const pm = await call(envM, 'POST', '/v1/library/master/publish', { body: masterBody(81) });
  const id = pm.master_lesson_id;
  await uploadImage(envM, id, 'cover_image', INST.b, webp(3000));
  await uploadAudio(envM, 'vi', id, INST.b);
  check((await call(envM, 'POST', '/v1/admin/moderate', { body: { target_type: 'master', target_id: id, action: 'remove' } })).http === 403, 'API quản trị bắt buộc ADMIN_TOKEN phía máy chủ');
  for (const inst of [INST.b, INST.c, INST.d]) await call(envM, 'POST', '/v1/library/report', { install: inst, body: { target_type: 'master', target_id: id, reason: 'wrong' } });
  const hidden = await call(envM, 'GET', '/v1/library/master/search?locale=vi');
  check(!hidden.items.some((x) => x.master_lesson_id === id) && (await call(envM, 'GET', `/v1/library/master/${id}`)).error === 'pending_review', 'đủ báo cáo → tạm ẩn chờ duyệt');
  await call(envM, 'POST', '/v1/admin/moderate', { admin: ADMIN, body: { target_type: 'master', target_id: id, action: 'restore' } });
  check((await call(envM, 'GET', '/v1/library/master/search?locale=vi')).items.some((x) => x.master_lesson_id === id), 'quản trị khôi phục bài');
  const rm = await call(envM, 'POST', '/v1/admin/moderate', { admin: ADMIN, body: { target_type: 'master', target_id: id, action: 'remove', note: 'test' } });
  check(rm.ok && rm.bytes_freed > 0 && envM.BUCKET._store.size === 0, 'gỡ master → xóa master, ảnh, audio trên R2 (không để orphan)', { rm, left: [...envM.BUCKET._store.keys()] });
  const t = await quota(envM, 'total');
  check(t.used_bytes === 0 && (await quota(envM, 'locale:vi')).used_bytes === 0 && (await quota(envM, 'count:vi:lesson:A1')).used_count === 0, 'quota (tổng + ngăn vi + số bài) cập nhật đúng sau khi gỡ', t);
  const u = await call(envM, 'GET', '/v1/admin/usage', { admin: ADMIN });
  check(u.ok && u.free_plan.d1_rows_written_day === 100000 && Array.isArray(u.warnings) && u.stats && u.locales.vi.limit_bytes === 1e9 && u.locales.nl.limit_bytes === 50e6 && !u.warnings.includes('locale_budgets_exceed_total'), 'công cụ theo dõi: R2/D1/Workers, dung lượng từng ngôn ngữ, cảnh báo', u.locales && u.locales.vi);
}

section('H. Luyện nghe: lấy ngẫu nhiên bài chưa luyện trong thư viện của ngôn ngữ');
{
  const envL = makeEnv();
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const p = await call(envL, 'POST', '/v1/library/master/publish', { install: INST.a, ip: '7.7.7.' + i, body: listeningBody(200 + i) });
    check(p.ok, `xuất bản bài nghe vi #${i + 1}`, p);
    ids.push(p.master_lesson_id);
  }
  const pjL = await call(envL, 'POST', '/v1/library/master/publish', { install: INST.b, body: listeningBody(300, { support: 'ja' }) });
  await uploadAudio(envL, 'vi', ids[1], INST.a);
  const seen = new Set();
  let audioFirst = 0;
  for (let k = 0; k < 3; k++) {
    const r = await call(envL, 'POST', '/v1/library/vi/random', { install: INST.c, body: { type: 'listening', cefr: 'A2', exclude: [...seen] } });
    check(r.ok && r.item && !seen.has(r.item.master.master_lesson_id) && ids.includes(r.item.master.master_lesson_id) && r.item.content.transcript, `lần ${k + 1}: nhận bài chưa luyện của thư viện vi (còn ${r.remaining})`, r);
    if (k === 0 && r.item && r.item.master.master_lesson_id === ids[1]) audioFirst = 1;
    if (r.item) seen.add(r.item.master.master_lesson_id);
  }
  check(audioFirst === 1, 'ưu tiên bài đã có audio để không phải tạo giọng đọc lại');
  const none = await call(envL, 'POST', '/v1/library/vi/random', { install: INST.c, body: { type: 'listening', cefr: 'A2', exclude: [...seen] } });
  check(none.ok && none.item === null && none.remaining === 0 && none.total === 3, 'đã luyện hết bài trong thư viện → item null (app tự tạo bài mới bằng AI)', none);
  const ja = await call(envL, 'POST', '/v1/library/ja/random', { install: INST.c, body: { type: 'listening', cefr: 'A2', exclude: [] } });
  check(ja.item && ja.item.master.master_lesson_id === pjL.master_lesson_id && ja.item.master.library_locale === 'ja', 'thư viện ja chỉ trả bài nghe tiếng Nhật');
  const b1 = await call(envL, 'POST', '/v1/library/vi/random', { install: INST.c, body: { type: 'listening', cefr: 'B1', exclude: [] } });
  check(b1.item === null, 'khác trình độ → không lấy nhầm');
  check((await call(envL, 'POST', '/v1/library/vi/random', { body: { type: 'nope', cefr: 'A2' } })).error === 'invalid_request' && (await call(envL, 'POST', '/v1/library/xx/random', { body: { type: 'listening', cefr: 'A2' } })).error === 'invalid_locale', 'kiểm tra tham số loại bài / ngôn ngữ');
  const big = Array.from({ length: 400 }, (_, i) => 'master_a2_x_' + String(i).padStart(6, '0')).concat([ids[0], ids[2]]);
  const rb = await call(envL, 'POST', '/v1/library/vi/random', { install: INST.c, body: { type: 'listening', cefr: 'A2', exclude: big } });
  check(rb.item && rb.item.master.master_lesson_id === ids[1] && rb.item.manifest.audio.length === 1, 'danh sách đã luyện dài (402 id) vẫn lọc đúng, kèm manifest audio', rb.item && rb.item.manifest);
}

section('I. Chuyển dữ liệu cũ sang thư viện theo ngôn ngữ (migration 0002)');
{
  const db = createD1(':memory:', { upto: 1 });
  const sq = db._sql;
  const now = 1765000000000;
  const ins = (q, ...a) => sq.prepare(q).run(...a);
  ins(`INSERT INTO master_lessons (master_lesson_id, seq, content_type, cefr, source_support_lang, content_hash, object_key, size_bytes, quota_keys, count_key, status, created_at, published_at, updated_at)
    VALUES ('master_a1_x_000001', 1, 'lesson', 'A1', 'vi', 'h1', 'global/masters/master_a1_x_000001/v1/content.json', 1000, '["total","group:master_json"]', 'count:lesson:A1', 'published', ?, ?, ?)`, now, now, now);
  ins(`INSERT INTO master_lessons (master_lesson_id, seq, content_type, cefr, source_support_lang, content_hash, object_key, size_bytes, quota_keys, count_key, status, created_at, published_at, updated_at)
    VALUES ('master_a2_x_000002', 2, 'listening', 'A2', 'fr', 'h2', 'global/masters/master_a2_x_000002/v1/content.json', 700, '["total","group:master_json"]', 'count:listening:A2', 'published', ?, ?, ?)`, now, now, now);
  ins(`INSERT INTO master_assets (asset_id, master_lesson_id, asset_slot, object_key, mime_type, size_bytes, content_hash, quota_keys, created_at)
    VALUES ('a1', 'master_a1_x_000001', 'cover_image', 'global/assets/master_a1_x_000001/cover_image/a1.webp', 'image/webp', 3000, 'c1', '["total","group:images"]', ?)`, now);
  ins(`INSERT INTO localized_lessons (localization_id, master_lesson_id, support_lang, localized_content_key, source_content_version, translation_version, content_hash, size_bytes, quota_keys, created_at, updated_at)
    VALUES ('l_ja', 'master_a1_x_000001', 'ja', 'locales/ja/lessons/master_a1_x_000001/v1-t1.json', 1, 1, 'lh', 400, '["total","group:l10n","l10n:ja"]', ?, ?)`, now, now);
  for (const [id, loc, sz] of [['au_vi', 'vi', 5000], ['au_ja', 'ja', 6000], ['au_fr', 'fr', 2000]]) {
    const mid = loc === 'fr' ? 'master_a2_x_000002' : 'master_a1_x_000001';
    ins(`INSERT INTO localized_audio (audio_id, master_lesson_id, support_lang, localization_id, audio_script_hash, cache_key, object_key, timeline_key, mime_type, size_bytes, timeline_bytes, content_hash, quota_keys, created_at)
      VALUES (?, ?, ?, 'x', 's', ?, ?, '', 'audio/wav', ?, 100, 'ch', '["total","group:audio"]', ?)`, id, mid, loc, 'ck_' + id, `locales/${loc}/audio/${mid}/${id}.wav`, sz, now);
  }
  ins(`INSERT INTO localized_vocab (vocab_id, word_id, support_lang, object_key, content_hash, size_bytes, quota_keys, count_key, created_at) VALUES ('v1', 'w0001', 'ja', 'locales/ja/vocab/en/w0001/v1.json', 'vh', 120, '["total","group:l10n"]', 'vocab:ja:en', ?)`, now);
  ins(`INSERT INTO master_search (master_lesson_id, support_lang, body) VALUES ('master_a1_x_000001', 'vi', 'nha hang'), ('master_a1_x_000001', 'ja', 'resutoran'), ('master_a2_x_000002', 'fr', 'ecoute')`);
  ins(`INSERT INTO library_quota_usage (quota_key, used_bytes, limit_bytes, updated_at) VALUES ('group:l10n', 400, 800000000, 0), ('total', 99999, 8000000000, 0)`);
  ins(`INSERT INTO library_reservations (reservation_id, kind, master_lesson_id, support_lang, state, bytes, quota_keys, created_at, updated_at, expires_at) VALUES ('r_old', 'localization', 'master_a1_x_000001', 'ko', 'uploading', 300, '["total","group:l10n"]', ?, ?, ?)`, now, now, now + 1);
  ins("UPDATE library_seq SET n = 2 WHERE name = 'master'");
  ins(`INSERT INTO library_settings (key, value, updated_at) VALUES ('GROUP_AUDIO_BYTES', '4100000000', 0), ('LOCALE_CAPS', '{"audio":{"vi":1}}', 0)`);
  sq.exec(migrations()[1]);
  const one = (q) => ({ ...sq.prepare(q).get() });
  const q = (k) => { const r = sq.prepare('SELECT * FROM library_quota_usage WHERE quota_key = ?').get(k); return r ? { ...r } : null; };
  check(one("SELECT COUNT(*) AS n FROM master_lessons WHERE status = 'published'").n === 2, 'giữ nguyên toàn bộ bài gốc đã có');
  check(one("SELECT COUNT(*) AS n FROM localized_lessons WHERE status <> 'removed'").n === 0, 'bản dịch sang ngôn ngữ khác bị bỏ (object sẽ được dọn khi đối soát)');
  const aud = sq.prepare('SELECT audio_id, status, quota_keys FROM localized_audio ORDER BY audio_id').all().map((r) => ({ ...r }));
  check(aud.find((a) => a.audio_id === 'au_vi').status === 'published' && aud.find((a) => a.audio_id === 'au_fr').status === 'published' && aud.find((a) => a.audio_id === 'au_ja').status === 'removed', 'audio cùng ngôn ngữ với bài được giữ; audio của bản dịch bị bỏ', aud);
  const m1 = one("SELECT quota_keys, count_key FROM master_lessons WHERE master_lesson_id = 'master_a1_x_000001'");
  check(m1.quota_keys === '["total","locale:vi"]' && m1.count_key === 'count:vi:lesson:A1', 'bài cũ chuyển sang ngăn + hạn mức của ngôn ngữ người tạo', m1);
  check(one("SELECT quota_keys FROM master_assets WHERE asset_id = 'a1'").quota_keys === '["total","locale:vi"]', 'ảnh tính vào ngăn của bài');
  check(sq.prepare('SELECT support_lang FROM master_search').all().map((r) => r.support_lang).sort().join(',') === 'fr,vi', 'chỉ mục tìm kiếm chỉ giữ ngôn ngữ của bài');
  check(q('locale:vi').used_bytes === 1000 + 3000 + 5100 && q('locale:fr').used_bytes === 700 + 2100 && q('locale:ja').used_bytes === 120, 'tính lại dung lượng từng ngôn ngữ từ dữ liệu thật', [q('locale:vi'), q('locale:fr'), q('locale:ja')]);
  check(q('total').used_bytes === 1000 + 3000 + 5100 + 700 + 2100 + 120 && q('total').reserved_bytes === 0, 'tính lại tổng dung lượng (bỏ phần bản dịch đã gỡ)', q('total'));
  check(q('count:vi:lesson:A1').used_count === 1 && q('count:fr:listening:A2').used_count === 1 && q('vocab:ja:en').used_count === 1 && !q('group:l10n'), 'đếm lại số bài theo ngôn ngữ; xóa khóa quota nhóm cũ');
  check(one("SELECT state FROM library_reservations WHERE reservation_id = 'r_old'").state === 'expired' && one("SELECT COUNT(*) AS n FROM library_settings WHERE key IN ('GROUP_AUDIO_BYTES','LOCALE_CAPS')").n === 0, 'hủy giữ chỗ dở dang và cấu hình nhóm cũ');
  const env = { DB: db, BUCKET: createR2({ clock: () => T }), INSTALL_SALT: 'test-salt', ADMIN_TOKEN: ADMIN };
  await env.BUCKET.put('global/masters/master_a1_x_000001/v1/content.json', JSON.stringify(lesson(900)));
  const sv = await call(env, 'GET', '/v1/library/master/search?locale=vi');
  const sf = await call(env, 'GET', '/v1/library/master/search?locale=fr');
  const sj = await call(env, 'GET', '/v1/library/master/search?locale=ja');
  check(sv.items.length === 1 && sv.items[0].master_lesson_id === 'master_a1_x_000001' && sf.items.length === 1 && sj.items.length === 0, 'sau khi chuyển: bài vi chỉ hiện ở vi, bài fr chỉ hiện ở fr, ja trống', [sv.items.length, sf.items.length, sj.items.length]);
  const pn = await call(env, 'POST', '/v1/library/master/publish', { body: masterBody(901) });
  check(pn.ok && pn.master_lesson_id.endsWith('000003') && q('locale:vi').used_bytes > 9100, 'xuất bản mới tiếp tục số thứ tự và cộng vào ngăn vi', pn);

}
section('K. Audio 20 từ của lộ trình 6000 từ – kho chung, không thuộc ngôn ngữ nào');
{
  const env = makeEnv();
  const ids = Array.from({ length: 20 }, (_, i) => `T01-B01-W${String(i + 1).padStart(3, '0')}`);
  const hash = crypto.createHash('sha256').update(ids.join(',')).digest('hex').slice(0, 12);
  const key = `d001us${hash}`;
  const segs = ids.map((_, i) => [200 + i * 1000, 200 + i * 1000 + 600]);
  const bytes = wav(60000);
  const sha = crypto.createHash('sha256').update(bytes).digest('hex');
  const meta = { word_ids: ids, segs, duration_ms: 20500, mime_type: 'audio/wav', size_bytes: bytes.length, sha256: sha, voice: 'Achernar', tts_model: 'gemini-tts' };
  const miss = await call(env, 'GET', `/v1/library/wordaudio/${key}`);
  check(miss.http === 404 && miss.error === 'not_found', 'chưa có audio → 404 (app tự tạo bằng TTS)');
  const badKey = await call(env, 'POST', `/v1/library/wordaudio/d001us000000000000/reserve`, { body: meta });
  check(!badKey.ok && badKey.reason === 'key_mismatch', 'khóa không khớp băm danh sách từ → từ chối', badKey);
  const badSeg = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, segs: segs.slice(1) } });
  const overlap = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, segs: segs.map(() => [0, 700]) } });
  const mp3 = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, mime_type: 'audio/mpeg' } });
  check(badSeg.reason === 'segs' && overlap.reason === 'segs' && mp3.reason === 'mime_type', 'thiếu đoạn / đoạn chồng nhau / không phải WAV → từ chối', [badSeg, overlap, mp3]);
  const big = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, size_bytes: 3000001 } });
  check(big.http === 413, 'file quá 3 MB → 413', big);
  const r = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta, idem: 'wa-reserve-1' });
  check(r.ok && r.upload_url, 'đặt chỗ audio 20 từ', r);
  const up = await call(env, 'PUT', r.upload_url, { raw: bytes, ctype: 'audio/wav' });
  check(up.ok, 'tải file WAV lên', up);
  const pb = await call(env, 'POST', `/v1/library/wordaudio/${key}/publish`, { body: { reservation_id: r.reservation_id }, idem: 'wa-pub-1' });
  check(pb.ok && pb.audio.key === key && pb.audio.day === 1 && pb.audio.accent === 'us' && pb.audio.segs.length === 20, 'xuất bản: kèm mốc thời gian 20 từ', pb);
  const get = await call(env, 'GET', `/v1/library/wordaudio/${key}`, { install: INST.b });
  check(get.ok && get.audio.word_ids.join() === ids.join() && get.audio.url === `/v1/library/blob/wordaudio/${key}` && !('support_lang' in get.audio), 'người dùng khác (mọi ngôn ngữ) lấy được cùng audio, không có trường ngôn ngữ giải thích', get);
  const blobRes = await handle(new Request('https://lib.example.workers.dev' + get.audio.url), env, T);
  const got = Buffer.from(await blobRes.arrayBuffer());
  check(blobRes.status === 200 && got.equals(bytes) && blobRes.headers.get('content-type') === 'audio/wav', 'tải file audio về đúng nội dung');
  const dup = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta, install: INST.c });
  check(!dup.ok && dup.error === 'duplicate' && dup.audio.key === key, 'người thứ hai tạo cùng 20 từ → báo đã có, không lưu trùng', dup);
  const qv = await call(env, 'GET', '/v1/library/quota');
  check(qv.word_audio.used_bytes === bytes.length && qv.word_audio.limit_bytes === 250000000 && qv.total.used_bytes === bytes.length && Object.values(qv.locales).every((l) => !l.used_bytes), 'tính vào ngăn chung (250 MB), không trừ ngăn ngôn ngữ nào', qv.word_audio);
  const env2 = makeEnv({ WORD_AUDIO_BUDGET_BYTES: String(bytes.length + 10) });
  const ids2 = ids.map((x) => x.replace('B01', 'B02'));
  const key2 = `d002uk${crypto.createHash('sha256').update(ids2.join(',')).digest('hex').slice(0, 12)}`;
  await call(env2, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta }).then(async (x) => { await call(env2, 'PUT', x.upload_url, { raw: bytes, ctype: 'audio/wav' }); await call(env2, 'POST', `/v1/library/wordaudio/${key}/publish`, { body: { reservation_id: x.reservation_id } }); });
  const full = await call(env2, 'POST', `/v1/library/wordaudio/${key2}/reserve`, { body: { ...meta, word_ids: ids2 } });
  check(!full.ok && full.error === 'audio_quota_full', 'ngăn audio chung đầy → audio_quota_full (app ngừng gửi, vẫn dùng audio trên máy)', full);
  const mod = await call(env, 'POST', '/v1/admin/moderate', { admin: ADMIN, body: { action: 'remove', target_type: 'word_audio', target_id: key } });
  const after = await call(env, 'GET', `/v1/library/wordaudio/${key}`);
  const qv2 = await call(env, 'GET', '/v1/library/quota');
  check(mod.ok && mod.bytes_freed === bytes.length && after.http === 404 && qv2.word_audio.used_bytes === 0, 'quản trị gỡ được audio, trả lại dung lượng', [mod, qv2.word_audio]);
}
section('L. Audio 200 từ của một chủ đề – một file, kho chung cho mọi ngôn ngữ');
{
  const env = makeEnv();
  const ids = Array.from({ length: 200 }, (_, i) => `V07${String(i + 1).padStart(3, '0')}`);
  const hash = crypto.createHash('sha256').update(ids.join(',')).digest('hex').slice(0, 12);
  const key = `t07uk${hash}`;
  const segs = ids.map((_, i) => [200 + i * 1100, 200 + i * 1100 + 800]);
  const bytes = Buffer.concat([Buffer.from('OggS'), crypto.randomBytes(700000)]);
  const meta = { word_ids: ids, segs, duration_ms: 220500, mime_type: 'audio/ogg', size_bytes: bytes.length, sha256: crypto.createHash('sha256').update(bytes).digest('hex'), voice: 'Kore', tts_model: 'gemini-tts' };
  const empty = await call(env, 'GET', '/v1/library/wordaudio');
  check(empty.ok && empty.items.length === 0, 'chưa có file nào → danh sách rỗng (app dùng giọng máy)', empty);
  const badTopic = await call(env, 'POST', `/v1/library/wordaudio/t31uk${hash}/reserve`, { body: meta });
  const tooMany = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, word_ids: [...ids, 'V08001'] } });
  const mp3 = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, mime_type: 'audio/mpeg' } });
  const big = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: { ...meta, size_bytes: 8000001 } });
  check(badTopic.reason === 'key' && tooMany.reason === 'word_ids' && mp3.reason === 'mime_type' && big.http === 413, 'chủ đề lạ / quá 200 từ / sai định dạng / quá 8 MB → từ chối', [badTopic, tooMany, mp3, big.http]);
  const r = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta });
  const fake = await call(env, 'PUT', r.upload_url, { raw: Buffer.from(bytes).fill(1, 0, 4), ctype: 'audio/ogg' });
  check(r.ok && !fake.ok, 'nội dung không phải Ogg thật → không nhận', fake);
  const r2 = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta });
  const rid = r2.ok ? r2 : r;
  const up = await call(env, 'PUT', rid.upload_url, { raw: bytes, ctype: 'audio/ogg' });
  const pb = await call(env, 'POST', `/v1/library/wordaudio/${key}/publish`, { body: { reservation_id: rid.reservation_id } });
  check(up.ok && pb.ok && pb.audio.topic === 7 && pb.audio.day === 0 && pb.audio.segs.length === 200 && pb.audio.content_hash === meta.sha256, 'một file Ogg Opus 200 từ + 200 mốc thời gian được xuất bản', [up, pb.error]);
  const list = await call(env, 'GET', '/v1/library/wordaudio', { install: INST.b });
  check(list.items.length === 1 && list.items[0].key === key && list.items[0].topic === 7 && list.items[0].accent === 'uk' && !('segs' in list.items[0]), 'một lượt hỏi trả danh sách mọi file đã có', list);
  const got = await handle(new Request('https://lib.example.workers.dev' + pb.audio.url), env, T);
  check(got.status === 200 && Buffer.from(await got.arrayBuffer()).equals(bytes) && got.headers.get('content-type') === 'audio/ogg', 'tải về đúng nguyên file');
  const dup = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { body: meta, install: INST.c });
  check(dup.error === 'duplicate', 'người thứ hai tạo cùng chủ đề + giọng → đã có, không lưu trùng', dup);
  const rc = await reconcile(env, T + 3 * 86400000, {});
  const alive = await handle(new Request('https://lib.example.workers.dev' + pb.audio.url), env, T);
  check(rc.orphans_deleted === 0 && alive.status === 200, 'tác vụ dọn file mồ côi sau 24 giờ KHÔNG xóa audio từ vựng đang dùng', [rc, alive.status]);
  await call(env, 'POST', '/v1/admin/moderate', { admin: ADMIN, body: { action: 'remove', target_type: 'word_audio', target_id: key } });
  check((await call(env, 'GET', '/v1/library/wordaudio')).items.length === 0, 'file bị quản trị gỡ không còn trong danh sách');
}
section('Hàm dùng chung');
check(util.slug('Nhà hàng Đà Nẵng') === 'nha_hang_da_nang', 'slug bỏ dấu tiếng Việt');
check(util.privateHits('call me at sk-abcdefghijklmnopqrstuvwxyz123').includes('api_key') && !util.privateHits('The menu costs 12 dollars.').length, 'quét dữ liệu bí mật');
const sa = util.simhash('I would like to order the soup and the salad please waiter');
check(util.hamming(sa, util.simhash('I would like to order the soup and the salad please, waiter!')) <= 3 && util.hamming(sa, util.simhash('Where is the boarding gate for my flight to Tokyo today')) > 10, 'simhash: câu gần giống → gần nhau; khác nội dung → xa');

console.log(`\n${pass} passed, ${failN} failed`);
process.exit(failN ? 1 : 0);
