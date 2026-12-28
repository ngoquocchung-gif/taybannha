#!/usr/bin/env node
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), W = path.join(ROOT, 'tools', 'community-library-worker');
const mod = (p) => import(pathToFileURL(path.join(W, p)).href);
const { createD1, createR2 } = await mod('dev_shims.mjs'), { handle } = await mod('src/worker.js'), { reconcile } = await mod('src/reconcile.js');
const { readConfig, sumLocaleBudgets } = await mod('src/config.js'), { render } = await mod('gen_locales.mjs'), util = await mod('src/util.js');
const P = JSON.parse(execFileSync('python3', [path.join(ROOT, 'tools', 'test_community_library.py'), '--payloads'], { encoding: 'utf8' }));

let pass = 0, bad = 0;
const check = (ok, msg, extra) => { ok ? pass++ : bad++; console.log((ok ? '  ✓ ' : '  ✗ ') + msg + (!ok && extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 400) : '')); };
const ADMIN = 'admin-token-for-tests-0123456789abcdef';
let T = Date.UTC(2026, 11, 23, 8);
const makeEnv = (extra = {}) => ({ DB: createD1(), BUCKET: createR2({ clock: () => T }), INSTALL_SALT: 'test-salt', ADMIN_TOKEN: ADMIN, ...extra });
const who = (c) => 'install-' + c.repeat(20);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');

async function call(env, method, p, o = {}) {
  const headers = { 'content-type': o.ctype || 'application/json', 'cf-connecting-ip': o.ip || '1.2.3.4' };
  if (o.as !== null) headers['x-install-id'] = who(o.as || 'a');
  if (o.idem) headers['idempotency-key'] = o.idem;
  if (o.admin) headers.authorization = 'Bearer ' + ADMIN;
  if (o.etag) headers['if-none-match'] = o.etag;
  const body = o.raw || (o.body === undefined ? undefined : JSON.stringify(o.body));
  if (body !== undefined) headers['content-length'] = String(Buffer.byteLength(body));
  const res = await handle(new Request('https://vozneli-library.example.workers.dev' + p, { method, headers, body, duplex: 'half' }), env, T);
  const text = res.status === 304 ? '' : await res.text();
  let j; try { j = text ? JSON.parse(text) : {}; } catch (_) { j = { raw: text }; }
  return { http: res.status, headers: res.headers, ...j };
}
const L = '/v1/library/lessons';
const publish = (env, body, as) => call(env, 'POST', L, { body, as });
const usage = async (env) => (await call(env, 'GET', '/v1/library/quota'));
const png = (seed) => { const b = Buffer.alloc(900, seed); b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]); return b; };
const wav = (seed, n = 4000) => { const b = Buffer.alloc(n, seed); b.write('RIFF', 0); b.write('WAVE', 8); return b; };
const imgBody = (b, v = 0) => ({ asset_slot: 'cover_image', asset_manifest_version: v, mime_type: 'image/png', size_bytes: b.length, sha256: sha(b) });
async function image(env, id, as, seed, v = 0) {
  const b = png(seed), r = await call(env, 'POST', `${L}/${id}/assets/reserve`, { as, body: imgBody(b, v) });
  if (!r.ok) return r;
  const up = await call(env, 'PUT', r.upload_url, { as, raw: b, ctype: 'image/png' });
  return up.ok ? call(env, 'POST', `${L}/${id}/assets/contribute`, { as, body: { reservation_id: r.reservation_id } }) : up;
}

console.log('Một bản gốc, nhiều ngôn ngữ giải thích');
const env = makeEnv();
check(util.canonical(P.vi.content) === util.canonical(P.en.content) && JSON.stringify(Object.keys(P.vi.content)) !== '[]', 'hai máy tạo ra cùng một phần gốc');
const a = await publish(env, P.vi, 'a');
check(a.ok && a.status === 'published' && a.id === 'es_mx_' + sha(util.canonical(P.vi.content)).slice(0, 24), 'mã bài gốc sinh từ nội dung và vùng', a);
const used = (await usage(env)).total.used_bytes;
const again = await publish(env, P.vi, 'b');
check(again.error === 'duplicate' && again.id === a.id && (await usage(env)).total.used_bytes === used, 'gửi lại cùng bài: không tạo bản mới, không tăng dung lượng', again);
const b = await publish(env, P.en, 'b');
const q = await usage(env);
check(b.ok && b.status === 'localized' && b.id === a.id && q.levels.lesson.A1.used === 1 && q.total.used_bytes > used, 'máy thứ hai dùng tiếng Anh: chỉ thêm phần giải thích vào cùng bài', b);
const vi = await call(env, 'GET', `${L}/${a.id}?support=vi`, { as: null }), en = await call(env, 'GET', `${L}/${a.id}?support=en`, { as: null });
check(vi.ok && en.ok && vi.texts.title === P.vi.texts.title && en.texts.title === P.en.texts.title && util.canonical(vi.content) === util.canonical(en.content) && vi.manifest.supports.join() === 'vi,en', 'mỗi người nhận đúng ngôn ngữ của mình, cùng một phần gốc');
const fr = await call(env, 'GET', `${L}/${a.id}?support=fr`);
check(fr.ok && fr.support === 'en' && !fr.manifest.supports.includes('fr'), 'chưa có tiếng Pháp thì nói rõ đang trả tiếng nào');
const es = await publish(env, P.es, 'a');
check(es.ok && es.id.startsWith('es_es_') && es.id !== a.id, 'bài của Tây Ban Nha là bản gốc riêng', es);
const find = (qs, o) => call(env, 'GET', `${L}?region=es-MX&support=vi${qs}`, o);
const list = await find('');
check(list.items.length === 1 && list.items[0].local_title === P.vi.texts.title && list.items[0].has_texts, 'tìm theo vùng không lẫn bài của vùng khác', list);
check((await find('&q=mercado')).items.length === 1 && (await find('&q=cho')).items.length === 1 && (await find('&q=zzz')).items.length === 0 && (await find('&cefr=B1')).items.length === 0, 'tìm theo chữ và lọc trình độ');
check((await find('&has_audio=1')).items.length === 0 && (await find('&has_image=1')).items.length === 0 && (await call(env, 'GET', `${L}?region=es-MX&support=fr&ready=1`)).items.length === 0, 'lọc giọng đọc, ảnh, ngôn ngữ giải thích');
check((await call(env, 'POST', `${L}/${a.id}/texts`, { body: { support: 'fr', content_version: 9, texts: {} } })).error === 'version_conflict', 'thêm giải thích cho phiên bản cũ bị từ chối');
const { goal, ...short } = P.en.texts;
check((await call(env, 'POST', `${L}/${a.id}/texts`, { body: { support: 'de', content_version: 1, texts: short } })).reason === 'slots', 'phần giải thích thiếu câu bị từ chối', goal);

console.log('\nẢnh: hai người bổ sung cùng lúc');
const pa = png(1), pb = png(2);
const ra = await call(env, 'POST', `${L}/${a.id}/assets/reserve`, { as: 'a', body: imgBody(pa) }), rb = await call(env, 'POST', `${L}/${a.id}/assets/reserve`, { as: 'b', body: imgBody(pb) });
check(ra.ok && rb.error === 'slot_busy', 'người thứ hai chờ khi người thứ nhất đang gửi', rb);
await call(env, 'PUT', ra.upload_url, { as: 'a', raw: pa, ctype: 'image/png' });
const ca = await call(env, 'POST', `${L}/${a.id}/assets/contribute`, { as: 'a', body: { reservation_id: ra.reservation_id } });
check(ca.ok && ca.asset_manifest_version === 1, 'ảnh thứ nhất được nhận, phiên bản tăng', ca);
const before = (await usage(env)).total;
const late = await image(env, a.id, 'b', 2, 0);
const m1 = await call(env, 'GET', `${L}/${a.id}?support=en&content=0`);
check(late.error === 'already_filled' && m1.assets.length === 1 && m1.assets[0].content_hash === sha(pa) && (await usage(env)).total.used_bytes === before.used_bytes, 'ảnh đã có được giữ nguyên, dung lượng không đổi', late);
const old = await call(env, 'POST', `${L}/${es.id}/assets/reserve`, { body: imgBody(pa, 4) });
check(old.error === 'version_conflict' && old.asset_manifest_version === 0, 'sai phiên bản thì phải đọc lại trước khi gửi');
const [x1, x2] = await Promise.all([image(env, es.id, 'c', 3), image(env, es.id, 'd', 4)]);
check([x1, x2].filter((x) => x.ok).length === 1 && (await usage(env)).total.reserved_bytes === 0, 'gửi song song: đúng một ảnh thắng, không treo dung lượng', [x1, x2]);
check((await call(env, 'PUT', '/v1/library/upload/r_none', { raw: pa })).error === 'not_found', 'không có chỗ giữ thì không tải lên được');

console.log('\nGiọng đọc theo văn bản, vùng, giọng và phiên bản');
async function audio(as, support, o = {}) {
  const f = wav(o.seed || 7), hash = o.hash || sha('script-' + support), tl = { version: 1, hash, segments: [{ id: 's1', startMs: 0, endMs: 900, verified: true }] }, base = `${L}/${a.id}/audio/${support}`;
  const r = await call(env, 'POST', base + '/reserve', { as, body: { target_locale: o.region || 'es-MX', text_hash: hash, voice_profile: o.voice || { male: 'Puck', female: 'Kore' }, voice_version: o.model || 'tts-1', mime_type: 'audio/wav', size_bytes: f.length, sha256: sha(f), duration_ms: 1000, timeline_bytes: JSON.stringify(tl).length } });
  if (!r.ok) return r;
  await call(env, 'PUT', r.upload_url, { as, raw: f, ctype: 'audio/wav' });
  return call(env, 'POST', base + '/publish', { as, body: { reservation_id: r.reservation_id, timeline: o.timeline || tl } });
}
check((await audio('a', 'vi')).ok && (await audio('b', 'vi')).error === 'duplicate', 'cùng văn bản, giọng và phiên bản: dùng lại');
check((await audio('b', 'en')).ok && (await audio('a', 'vi', { model: 'tts-2' })).ok && (await audio('a', 'vi', { voice: { male: 'Orus', female: 'Leda' } })).ok, 'đổi ngôn ngữ giải thích, phiên bản hoặc giọng là file khác');
check((await audio('a', 'vi', { region: 'es-ES' })).error === 'invalid_locale' && (await audio('a', 'fr')).error === 'invalid_locale', 'sai vùng hoặc chưa có giải thích thì không nhận');
check((await audio('a', 'vi', { model: 'tts-3', timeline: { hash: 'x', segments: [] } })).reason === 'timeline', 'mốc thời gian của văn bản khác bị từ chối');
const mv = await call(env, 'GET', `${L}/${a.id}?support=vi&content=0`), me = await call(env, 'GET', `${L}/${a.id}?support=en&content=0`);
check(mv.audio.length === 3 && me.audio.length === 1 && mv.audio.every((x) => x.target_locale === 'es-MX'), 'mỗi ngôn ngữ chỉ thấy giọng đọc của mình');
check((await call(env, 'GET', mv.audio[0].url)).http === 200 && (await call(env, 'GET', mv.audio[0].timeline_url)).segments.length === 1, 'tải lại file và mốc thời gian');

console.log('\nGói giọng từ vựng');
const cat = JSON.parse(execFileSync('python3', ['-I', '-c', `import sys,types,json;sys.path[:0]=['${ROOT}/bot','${ROOT}/pyshims'];sys.modules['appbridge']=types.ModuleType('appbridge');import os;os.chdir('${ROOT}/bot');import logging;logging.disable(50);from system import words_audio as w;print(json.dumps(w.catalog()))`], { encoding: 'utf8' }).trim().split('\n').pop());
const day = cat['es-MX'][0], clip = wav(9, 6000);
const wbody = (d, o = {}) => ({ word_ids: d.ids, source: d.source, segs: d.ids.map((_, i) => [i * 500, i * 500 + 400]), duration_ms: 11000, mime_type: 'audio/wav', size_bytes: clip.length, sha256: sha(clip), ...o });
async function pack(key, body, as) {
  const r = await call(env, 'POST', `/v1/library/wordaudio/${key}/reserve`, { as, body });
  if (!r.ok) return r;
  await call(env, 'PUT', r.upload_url, { as, raw: clip, ctype: 'audio/wav' });
  return call(env, 'POST', `/v1/library/wordaudio/${key}/publish`, { as, body: { reservation_id: r.reservation_id } });
}
check((await pack(day.key, wbody(day), 'a')).ok && (await pack(day.key, wbody(day), 'b')).error === 'duplicate', 'gói theo ngày, vùng, giọng, phiên bản; gửi trùng không ghi đè');
const got = await call(env, 'GET', `/v1/library/wordaudio/${day.key}`, { as: null });
check(got.ok && got.audio.target_locale === 'es-MX' && got.audio.word_ids.length === 20, 'máy khác đọc được gói');
for (const key of ['t01us' + '0'.repeat(12), 'd001uk' + '0'.repeat(12), 'd01-en-US-Kore-' + '0'.repeat(12)]) check((await call(env, 'GET', `/v1/library/wordaudio/${key}`)).error === 'invalid_request' && (await pack(key, wbody(day), 'a')).reason === 'key', 'khóa US/UK cũ bị từ chối: ' + key.slice(0, 9));
check((await pack(cat['es-MX'][1].key, wbody(day), 'a')).reason === 'key_mismatch' && (await pack(cat['es-ES'][0].key, wbody(day), 'a')).reason === 'key_mismatch', 'khóa không khớp từ hoặc vùng bị từ chối');
check((await pack(cat['es-MX'][1].key, wbody(cat['es-MX'][1], { segs: [[0, 400]] }), 'a')).reason === 'segs', 'thiếu mốc từng từ bị từ chối');

console.log('\nChặn nội dung sai');
const mut = (fn) => { const x = structuredClone(P.vi); fn(x); return x; };
const english = mut((x) => { x.content.segments.forEach((s) => { if (s.kind === 'dialogue') s.text = 'Hello there, how much is this one please and thank you?'; }); x.content.glossary.forEach((w) => { w.text = 'the price of this'; }); Object.values(x.content.items).forEach((i) => { if (i.choices) i.choices = ['this one', 'that one', 'the other']; if (i.model) { i.model = 'I would like this please'; i.accept = [i.model]; } }); Object.values(x.content.roleplay.nodes).forEach((n) => { n.say = 'What would you like to have?'; }); });
check((await publish(env, english)).reason === 'not_spanish', 'nội dung tiếng Anh bị từ chối');
check((await publish(env, mut((x) => { x.learning_lang = 'en'; }))).error === 'invalid_locale' && (await publish(env, mut((x) => { x.target_locale = 'en-US'; }))).error === 'invalid_locale', 'ngôn ngữ học khác tiếng Tây Ban Nha bị từ chối');
check((await publish(env, mut((x) => { x.texts = P.en.texts; }))).reason === 'mixed_language', 'giải thích sai ngôn ngữ bị từ chối');
for (const [name, value] of [['email', 'Viết cho toi@gmail.com để hỏi nhé bạn'], ['API key', 'Khóa của tôi là AIza' + 'k'.repeat(32)]]) check((await publish(env, mut((x) => { x.texts.goal = value; }))).reason === 'private_data', 'có ' + name + ' bị từ chối');
check((await call(env, 'GET', '/v1/library/master/search?locale=vi')).error === 'not_found' && (await call(env, 'GET', `${L}/master_a1_restaurant_000001?support=vi`)).error === 'not_found' && (await call(env, 'GET', '/v1/library/vi/vocab?ids=V01001')).error === 'not_found', 'đường dẫn và mã bài của kho cũ không dùng được');
check((await call(env, 'POST', L, { as: null, body: P.vi })).error === 'forbidden', 'ghi mà không có mã cài đặt bị từ chối, đọc thì không cần');

console.log('\nĐầy kho và giới hạn');
{
  const full = makeEnv({ LESSON_BUDGET_BYTES: '9000' });
  const first = await publish(full, P.vi, 'a'), b0 = (await usage(full)).lessons;
  if (!first.ok) check(first.error === 'quota_full', 'đầy ngay từ bài đầu', first);
  const tiny = makeEnv();
  await publish(tiny, P.vi, 'a');
  tiny.LESSON_BUDGET_BYTES = String((await usage(tiny)).lessons.used_bytes + 10);
  const r = await publish(tiny, P.en, 'b'), i = await image(tiny, a.id, 'b', 5);
  check(r.error === 'quota_full' && i.error === 'quota_full' && (await call(tiny, 'GET', `${L}/${a.id}?support=vi`)).ok && (await call(tiny, 'GET', `${L}?region=es-MX&support=vi`)).items.length === 1, 'đầy dung lượng: dừng ghi, vẫn tìm và tải được', [r, i, b0]);
  const lv = makeEnv({ CEFR_QUOTAS_JSON: '{"lesson":{"A1":1}}' });
  await publish(lv, P.vi, 'a');
  check((await publish(lv, P.es, 'a')).error === 'level_quota_full', 'đủ số bài của một trình độ thì dừng nhận');
  const paused = makeEnv({ LIBRARY_PAUSED: '1' });
  check((await publish(paused, P.vi)).error === 'paused', 'tạm dừng nhận bài');
  const rl = makeEnv({ INSTALL_WRITES_PER_HOUR: '2' });
  for (let n = 0; n < 2; n++) await publish(rl, P.vi, 'a');
  check((await publish(rl, P.vi, 'a')).error === 'rate_limited', 'giới hạn lượt ghi mỗi giờ');
  check(sumLocaleBudgets(readConfig({})) <= readConfig({}).EFFECTIVE_BUDGET_BYTES, 'tổng các ngăn không vượt ngân sách');
  const down = makeEnv(); down.BUCKET._fail.put = 1;
  check((await publish(down, P.vi)).error === 'upload_failed' && (await usage(down)).total.reserved_bytes === 0 && (await publish(down, P.vi)).ok, 'lỗi lưu file thì trả lại dung lượng, gửi lại được');
  const idem = makeEnv(), one = await call(idem, 'POST', L, { body: P.vi, idem: 'mp-12345678' }), two = await call(idem, 'POST', L, { body: P.vi, idem: 'mp-12345678' });
  check(one.ok && two.ok && two.id === one.id && two.headers.get('x-idempotent-replay') === '1', 'mất phản hồi rồi gửi lại: nhận đúng kết quả cũ');
}

console.log('\nBáo cáo, ẩn, gỡ bài');
check((await call(env, 'POST', `${L}/${a.id}/withdraw`, { as: 'b' })).error === 'forbidden', 'người khác không gỡ được bài');
for (const c of 'cdefg') await call(env, 'POST', '/v1/library/report', { as: c, body: { target_type: 'master', target_id: a.id, reason: 'inappropriate' } });
check((await call(env, 'GET', `${L}/${a.id}?support=vi`)).error === 'pending_review' && (await find('')).items.length === 0 && (await call(env, 'GET', mv.audio[0].url)).http === 404, 'đủ báo cáo thì tự ẩn cả bài lẫn file');
check((await call(env, 'POST', '/v1/admin/moderate', { body: { target_type: 'master', target_id: a.id, action: 'restore' } })).error === 'forbidden', 'người dùng không có quyền quản trị');
check((await call(env, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'master', target_id: a.id, action: 'restore' } })).status === 'published' && (await find('')).items.length === 1, 'quản trị khôi phục được bài');
const asset = (await call(env, 'GET', `${L}/${a.id}?support=vi&content=0`)).assets[0].asset_id;
check((await call(env, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'asset', target_id: asset, action: 'remove' } })).ok && (await image(env, a.id, 'b', 6, 2)).ok, 'gỡ ảnh vi phạm rồi nhận ảnh mới đúng phiên bản');
check((await call(env, 'POST', `${L}/${es.id}/withdraw`, { as: 'a' })).ok && (await call(env, 'GET', `${L}/${es.id}?support=vi`)).error === 'not_found', 'người gửi ngừng chia sẻ bài của mình');
const rm = await call(env, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'master', target_id: a.id, action: 'remove' } });
check(rm.ok && rm.bytes_freed > 0 && ![...env.BUCKET._store.keys()].some((k) => k.includes(a.id)), 'xóa bài xóa hết file liên quan');
check((await publish(env, P.vi, 'a')).reason === 'removed', 'bài đã bị xóa không gửi lại được');
await call(env, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'master', target_id: es.id, action: 'remove' } });
await call(env, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'word_audio', target_id: day.key, action: 'remove' } });
const end = await usage(env);
check(end.total.used_bytes === 0 && end.total.reserved_bytes === 0 && end.lessons.used_bytes === 0 && end.locales.vi.used_bytes === 0 && end.word_audio.used_bytes === 0 && end.levels.lesson.A1.used === 0, 'xóa hết thì dung lượng về đúng 0', end.total);

console.log('\nMất mạng giữa chừng, chia sẻ lại');
{
  const e = makeEnv(), t0 = T, x = await publish(e, P.vi, 'a'), p1 = png(9), ask = (as) => call(e, 'POST', `${L}/${x.id}/assets/reserve`, { as, body: imgBody(p1) });
  const first = await ask('a'); T += 30000;
  check((await ask('a')).error === 'slot_busy', 'lượt gửi vừa xong ít giây vẫn được giữ chỗ');
  T += 31000; const mine = await ask('a');
  check(mine.ok && (await call(e, 'PUT', first.upload_url, { as: 'a', raw: p1, ctype: 'image/png' })).ok !== true, 'chính máy đó gửi lại được sau 1 phút, lượt cũ bị bỏ', mine);
  check((await call(e, 'PUT', mine.upload_url, { as: 'a', raw: p1, ctype: 'image/png' })).ok, 'gửi được file nhưng mất mạng trước bước cuối');
  T += 16 * 60000; const other = await image(e, x.id, 'b', 9);
  check(other.ok && (await usage(e)).total.reserved_bytes === 0 && [...e.BUCKET._store.keys()].filter((k) => k.includes('/assets/')).length === 1, 'quá hạn thì máy khác gửi được, không giữ dung lượng, không thừa file', other);
  check((await call(e, 'POST', `${L}/${x.id}/withdraw`, { as: 'a' })).ok && (await publish(e, P.vi, 'b')).reason === 'hidden', 'bài đã ngừng chia sẻ: máy khác không mở lại được');
  const back = await publish(e, P.vi, 'a');
  check(back.error === 'duplicate' && back.id === x.id && back.content_version === 1 && (await call(e, 'GET', `${L}/${x.id}?support=vi`)).ok, 'chính người gửi chia sẻ lại được, còn đủ ảnh', back);
  await call(e, 'POST', `${L}/${x.id}/withdraw`, { as: 'a' });
  await call(e, 'POST', '/v1/admin/moderate', { admin: true, body: { target_type: 'master', target_id: x.id, action: 'hide' } });
  check((await publish(e, P.vi, 'a')).reason === 'hidden', 'bài bị quản trị ẩn thì người gửi không tự mở lại được');
  T = t0;
}

console.log('\nĐối soát và chuyển đổi dữ liệu');
{
  const e = makeEnv(); await publish(e, P.vi, 'a'); const p1 = png(8);
  const r = await call(e, 'POST', `${L}/${a.id}/assets/reserve`, { body: imgBody(p1) });
  await e.BUCKET.put('word-audio/es-MX/rac.wav', wav(1)); T += 2 * 86400000;
  const out = await reconcile(e, T, { force: true });
  check(r.ok && out.expired === 1 && out.orphans_deleted === 1 && (await usage(e)).total.reserved_bytes === 0 && (await call(e, 'GET', `${L}/${a.id}?support=vi`)).ok, 'dọn chỗ giữ hết hạn và file thừa, giữ nguyên bài đang dùng', out);
  const db = createD1(':memory:', { upto: 3 });
  db._sql.exec("INSERT INTO master_lessons (master_lesson_id, seq, content_type, cefr, source_support_lang, content_hash, object_key, created_at, updated_at) VALUES ('master_a1_x_000001', 1, 'lesson', 'A1', 'vi', 'h', 'k', 1, 1); INSERT INTO word_audio (audio_key, plan_day, accent, word_ids, segs, object_key, mime_type, size_bytes, content_hash, created_at) VALUES ('t01us000000000000', 1, 'us', '[]', '[]', 'k', 'audio/wav', 5, 'h', 1);");
  db._sql.exec(fs.readFileSync(path.join(W, 'migrations', '0004_spanish_library.sql'), 'utf8'));
  const o = { ...makeEnv(), DB: db };
  check(db._sql.prepare("SELECT status FROM master_lessons").get().status === 'removed' && db._sql.prepare("SELECT status FROM word_audio").get().status === 'removed' && (await publish(o, P.vi)).ok, 'migration 0004 chạy trên dữ liệu có sẵn: dữ liệu cũ bị ẩn, bản ghi còn nguyên, bài mới hoạt động');
}
check(fs.readFileSync(path.join(W, 'src', 'locales.js'), 'utf8') === render(JSON.parse(fs.readFileSync(path.join(ROOT, 'bot', 'i18n', 'registry.json'), 'utf8'))), 'locales.js khớp registry');
const all = ['src/worker.js', 'src/db.js', 'src/util.js', 'src/config.js', 'src/reconcile.js', 'wrangler.toml', 'package.json'].map((f) => fs.readFileSync(path.join(W, f), 'utf8')).join('\n');
check(!/'en-US'|'us'|'uk'|IELTS/i.test(all) && /database_id = "15c160bb-5d26-4a3c-b84b-b1167c50f645"/.test(all), 'tên dịch vụ, D1 và R2 tách khỏi app cũ, D1 đúng của Vozneli');

console.log('\nPhía app');
function client(url, e, prefs = {}) {
  const seen = [], m = new Map(Object.entries(prefs)), ls = { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)) };
  const fetch = async (u, init = {}) => {
    if (String(u).startsWith('app.config.json')) return new Response(JSON.stringify(url ? { community: { url } } : {}));
    seen.push({ method: init.method, url: String(u), headers: { ...init.headers } });
    const h = new Headers(init.headers); if (init.body != null) h.set('content-length', String(typeof init.body === 'string' ? Buffer.byteLength(init.body) : init.body.byteLength));
    return handle(new Request(String(u), { method: init.method, headers: h, body: init.body, duplex: 'half' }), e, T);
  };
  const w = { addEventListener() {} }, ctx = vm.createContext({ window: w, localStorage: ls, fetch, crypto: globalThis.crypto, TextEncoder, URL, URLSearchParams, Blob, Response, Headers, AbortController, setTimeout: () => 0, clearTimeout() {}, console, Uint8Array, Int16Array, Float32Array, DataView, Math });
  for (const f of ['wav.js', 'community.js']) vm.runInContext(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8'), ctx, { filename: f });
  return { C: w.AppCommunity, seen, ls };
}
const none = client('', null); await none.C.ready;
check(!none.C.enabled() && (await none.C.api.search({ region: 'es-MX', support: 'vi' })).error === 'disabled' && !none.seen.length, 'không có cấu hình: chỉ lưu trên máy, không gọi mạng');
const foreign = client('https://other-library.x.workers.dev', null); await foreign.C.ready;
check(!foreign.C.enabled(), 'địa chỉ kho của app cũ bị bỏ qua');
const e2 = makeEnv(), c1 = client('https://vozneli-library.example.workers.dev', e2); await c1.C.ready;
check(c1.C.consent() === false, 'mặc định riêng tư');
const rec = { key: day.key, ids: day.ids, segs: day.ids.map((_, i) => [i * 500, i * 500 + 400]), blob: new Blob([clip], { type: 'audio/wav' }), duration_ms: 11000, origin: 'created' };
check((await c1.C.shareWordAudio(rec, day.source)).error === 'private' && !c1.seen.length, 'chưa đồng ý thì không gửi gì');
c1.C.setConsent(true);
check((await c1.C.shareWordAudio(rec, day.source)).ok && (await c1.C.shareWordAudio({ ...rec, origin: 'downloaded' }, day.source)).error === 'private', 'đồng ý rồi mới gửi gói giọng tự tạo');
const c2 = client('https://vozneli-library.example.workers.dev', e2); await c2.C.ready;
const pulled = await c2.C.api.pullWordAudio(day.key);
check(pulled.ok && pulled.bytes.length === clip.length && c2.seen.every((x) => x.method === 'GET' && !('x-install-id' in x.headers)), 'máy khác tải về mà không gửi mã cài đặt');
const body = JSON.stringify(c1.seen);
check(!/authorization|cookie|vz_name/i.test(body), 'yêu cầu không kèm danh tính hay khóa');

console.log(`\n${pass} passed, ${bad} failed`);
process.exit(bad ? 1 : 0);
