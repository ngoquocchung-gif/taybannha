import { CONTENT_TYPES, LEVELS, ASSET_SLOTS, IMAGE_MIME, AUDIO_MIME, RESOURCES, MIN_QUALITY, theoreticalMaxItems, localeBudgets, localeTier, sumLocaleBudgets } from './config.js';
import { LOCALES, LEARNING_LANGS } from './locales.js';
import {
  CORS, json, fail, sha256Hex, canonical, byteLength, randomId, slug, learningText, simhash, hamming,
  privateHits, allStrings, scriptOk, cleanText, magicOk, hasImageMetadata, dayKey,
} from './util.js';
import {
  ACTIVE, configFor, reserve, commitStmts, freeStmts, release, getReservation, dailyStmt, dailyOk, rateOk,
  idemGet, idemStmt, settingStmt, d1Full, noteD1Size, readRows, limitFor, WORD_AUDIO_KEY,
} from './db.js';
import { reconcile } from './reconcile.js';

const ok = (obj = {}, status = 200, extra = {}) => json({ ok: true, ...obj }, status, extra);

async function identity(request, env) {
  const raw = String(request.headers.get('x-install-id') || '');
  const salt = String(env.INSTALL_SALT || 'eat-community-v1');
  const ip = String(request.headers.get('cf-connecting-ip') || '0');
  const install = /^[A-Za-z0-9_-]{16,128}$/.test(raw) ? (await sha256Hex(salt + ':install:' + raw)).slice(0, 32) : '';
  return { install, ip: (await sha256Hex(salt + ':ip:' + ip)).slice(0, 24) };
}

async function readJson(request, max) {
  const len = Number(request.headers.get('content-length') || 0);
  if (len && len > max) return { error: 'too_large' };
  let text;
  try { text = await request.text(); } catch (_) { return { error: 'invalid_request' }; }
  if (byteLength(text) > max) return { error: 'too_large' };
  try { return { body: JSON.parse(text || '{}') }; } catch (_) { return { error: 'invalid_request' }; }
}

async function gate(env, cfg, who, op, now) {
  if (cfg.PAUSED) return fail('paused');
  if (!who.install) return fail('forbidden', { reason: 'install_id' });
  if (await d1Full(env, cfg)) return fail('quota_full', { reason: 'd1' });
  if (!(await dailyOk(env, cfg, now, op))) return fail('daily_limit');
  if (!(await rateOk(env, cfg, who, now))) return fail('rate_limited');
  return null;
}

function idemKey(request, who) {
  const k = String(request.headers.get('idempotency-key') || '');
  return /^[A-Za-z0-9_.:-]{8,80}$/.test(k) && who.install ? who.install + ':' + k : '';
}

async function idempotent(env, request, who, op, now, fn) {
  const key = idemKey(request, who);
  if (key) {
    const hit = await idemGet(env, key);
    if (hit) return new Response(hit.body, { status: hit.status, headers: { 'content-type': 'application/json; charset=utf-8', 'x-idempotent-replay': '1', ...CORS } });
  }
  const res = await fn();
  if (key && [200, 400, 409, 413].includes(res.status)) {
    const body = await res.clone().text();
    try { await idemStmt(env.DB, key, op, res.status, body, now).run(); } catch (_) {}
  }
  return res;
}

const isLocale = (l) => Object.prototype.hasOwnProperty.call(LOCALES, l);
const isLearning = (l) => LEARNING_LANGS.includes(l);

function audioNeeded(type) { return (RESOURCES[type] || []).includes('audio'); }
function imageNeeded(type) { return (RESOURCES[type] || []).includes('image'); }

function resourceStatus(row, audioCount, pending) {
  const missImg = imageNeeded(row.content_type) && !(row.image_count > 0);
  const missAud = audioNeeded(row.content_type) && !(audioCount > 0);
  if (pending && (missImg || missAud)) return 'pending_contribution';
  if (missImg && missAud) return 'partial';
  if (missImg) return 'missing_image';
  if (missAud) return 'missing_audio';
  if (!(RESOURCES[row.content_type] || []).length && !(row.image_count > 0)) return 'missing_optional_assets';
  return 'complete';
}

function masterPublic(row, extra = {}) {
  return {
    master_lesson_id: row.master_lesson_id,
    content_type: row.content_type,
    schema_version: row.schema_version,
    cefr: row.cefr,
    category: row.category,
    topic: row.topic,
    title: row.title,
    summary: row.summary,
    learning_lang: row.learning_lang,
    source_support_lang: row.source_support_lang,
    library_locale: row.source_support_lang,
    content_version: row.content_version,
    content_hash: row.content_hash,
    quality_score: row.quality_score,
    asset_manifest_version: row.asset_manifest_version,
    image_count: row.image_count,
    image_status: row.image_count > 0 ? 'complete' : 'missing_image',
    downloads: row.downloads,
    status: row.status,
    published_at: row.published_at,
    updated_at: row.updated_at,
    ...extra,
  };
}

async function getMaster(env, id) {
  if (!/^master_[a-z0-9_]{3,80}$/.test(id)) return null;
  return env.DB.prepare('SELECT * FROM master_lessons WHERE master_lesson_id = ?').bind(id).first();
}

const visible = (row) => row && row.status === 'published';

async function r2Text(env, key) {
  const obj = await env.BUCKET.get(key);
  return obj ? obj.text() : null;
}

async function putJson(env, key, text, sha) {
  return env.BUCKET.put(key, text, { httpMetadata: { contentType: 'application/json; charset=utf-8', cacheControl: 'public, max-age=31536000, immutable' }, sha256: sha });
}

function validateMaster(cfg, b) {
  const type = String(b.content_type || '');
  if (!CONTENT_TYPES[type]) return { error: 'invalid_content', reason: 'content_type' };
  const cefr = String(b.cefr || '').toUpperCase();
  if (!LEVELS.includes(cefr)) return { error: 'invalid_content', reason: 'cefr' };
  if (!((cfg.QUOTAS[type] || {})[cefr] > 0)) return { error: 'category_quota_full', reason: 'not_offered' };
  const learning = String(b.learning_lang || 'es');
  if (!isLearning(learning)) return { error: 'invalid_locale', reason: 'learning_lang' };
  const support = String(b.source_support_lang || '');
  if (!isLocale(support)) return { error: 'invalid_locale', reason: 'source_support_lang' };
  const content = b.source_content;
  if (!content || typeof content !== 'object' || Array.isArray(content)) return { error: 'invalid_content', reason: 'source_content' };
  const text = canonical(content);
  if (byteLength(text) > cfg.MAX_MASTER_BYTES) return { error: 'too_large' };
  const title = cleanText(b.title, 160);
  if (!title) return { error: 'invalid_content', reason: 'title' };
  const english = learningText(content);
  if (english.replace(/\s+/g, '').length < 120) return { error: 'invalid_content', reason: 'too_short' };
  const priv = privateHits(allStrings(content).join('\n') + '\n' + title);
  if (priv.length) return { error: 'invalid_content', reason: 'private_data', fields: priv };
  const quality = Math.max(0, Math.min(100, Number(b.quality_score) || 0));
  if (quality < MIN_QUALITY) return { error: 'invalid_content', reason: 'quality' };
  const schema = Math.max(1, Math.floor(Number(b.schema_version) || 1));
  return {
    type, cefr, learning, support, content, text, title, quality, schema, english,
    category: cleanText(b.category, 60), topic: cleanText(b.topic, 120), summary: cleanText(b.summary, 300),
  };
}

const localeKey = (l) => `locale:${l}`;
const countKey = (l, type, cefr) => `count:${l}:${type}:${cefr}`;

async function similar(env, cfg, locale, type, cefr, sim) {
  const r = await env.DB.prepare("SELECT master_lesson_id, sim_hex FROM master_lessons WHERE source_support_lang = ? AND content_type = ? AND cefr = ? AND status IN ('published', 'pending_review', 'hidden')").bind(locale, type, cefr).all();
  for (const row of r.results || []) if (hamming(row.sim_hex, sim) <= cfg.SIMHASH_MAX_DISTANCE) return row.master_lesson_id;
  return null;
}

function searchText(row, extra = '') {
  return [row.title, row.category, row.topic, row.summary, extra].filter(Boolean).join(' ').slice(0, 2000);
}

async function publishMaster(env, request, cfg, who, now) {
  const blocked = await gate(env, cfg, who, 'master', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, cfg.MAX_MASTER_BYTES + 16384);
  if (error) return fail(error);
  const v = validateMaster(cfg, body);
  if (v.error) return fail(v.error, { reason: v.reason, fields: v.fields });
  const hash = await sha256Hex(v.text);
  const dup = await env.DB.prepare('SELECT master_lesson_id, status FROM master_lessons WHERE source_support_lang = ? AND content_type = ? AND content_hash = ?').bind(v.support, v.type, hash).first();
  if (dup) {
    if (dup.status === 'removed') return fail('invalid_content', { reason: 'removed' });
    return fail('duplicate', { master_lesson_id: dup.master_lesson_id, semantic: false });
  }
  const sim = simhash(v.english);
  const near = await similar(env, cfg, v.support, v.type, v.cefr, sim);
  if (near) return fail('duplicate', { master_lesson_id: near, semantic: true });
  const bytes = byteLength(v.text);
  const rid = randomId('r_');
  const meta = {
    type: v.type, cefr: v.cefr, learning: v.learning, support: v.support, title: v.title, category: v.category, topic: v.topic,
    summary: v.summary, quality: v.quality, schema: v.schema, hash, sim, localizable: 0, contributor: who.install, count: 1,
  };
  const r = await reserve(env, cfg, {
    sets: [['total'], [localeKey(v.support)]], bytes, countKey: countKey(v.support, v.type, v.cefr), count: 1, seq: true,
    reservation: { reservation_id: rid, kind: 'master', state: 'uploading', install_hash: who.install, meta, sha256: hash, mime_type: 'application/json' },
  }, now);
  if (!r.ok) return fail(r.error, { reason: r.key });
  const id = `master_${v.cefr.toLowerCase()}_${slug(v.category || v.topic || v.type)}_${String(r.seq).padStart(6, '0')}`;
  const key = `global/masters/${id}/v1/content.json`;
  meta.id = id;
  await env.DB.prepare("UPDATE library_reservations SET master_lesson_id = ?, object_key = ?, meta = ?, updated_at = ? WHERE reservation_id = ?").bind(id, key, JSON.stringify(meta), now, rid).run();
  try {
    await putJson(env, key, v.text, hash);
  } catch (e) {
    const res = await getReservation(env.DB, rid);
    if (res) await release(env, res, now);
    return fail('upload_failed');
  }
  await env.DB.prepare("UPDATE library_reservations SET state = 'uploaded', updated_at = ? WHERE reservation_id = ?").bind(now, rid).run();
  const res = await getReservation(env.DB, rid);
  return finalizeMaster(env, cfg, res, now);
}

export async function finalizeMaster(env, cfg, res, now) {
  const m = JSON.parse(res.meta || '{}');
  const db = env.DB;
  const stmts = [
    db.prepare(`INSERT INTO master_lessons (master_lesson_id, seq, content_type, schema_version, category, topic, title, summary, cefr, learning_lang, source_support_lang,
      content_version, content_hash, sim_hex, quality_score, object_key, size_bytes, localizable_count, quota_keys, count_key, status, contributor_hash, created_at, published_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?, ?, ?)`).bind(
      m.id, Number(String(m.id).slice(-6)) || 0, m.type, m.schema, m.category, m.topic, m.title, m.summary, m.cefr, m.learning, m.support,
      m.hash, m.sim, m.quality, res.object_key, res.bytes, m.localizable, res.quota_keys, res.count_key, m.contributor, now, now, now),
    db.prepare('INSERT INTO master_search (master_lesson_id, support_lang, body) VALUES (?, ?, ?)').bind(m.id, m.support, searchText(m)),
    ...commitStmts(db, res, Number(res.bytes) || 0, now),
    dailyStmt(db, now, 'master'),
  ];
  try {
    const out = await db.batch(stmts);
    await noteD1Size(env, cfg, out, now);
  } catch (e) {
    const msg = String((e && e.message) || e);
    if (/UNIQUE/i.test(msg)) {
      const mine = await db.prepare('SELECT master_lesson_id, object_key FROM master_lessons WHERE master_lesson_id = ?').bind(m.id).first();
      if (mine && mine.object_key === res.object_key) {
        await db.batch(commitStmts(db, res, Number(res.bytes) || 0, now));
        return ok({ status: 'published', master_lesson_id: m.id, content_version: 1, content_hash: m.hash, asset_manifest_version: 0 });
      }
      try { await env.BUCKET.delete(res.object_key); } catch (_) {}
      await release(env, res, now);
      const dup = await db.prepare('SELECT master_lesson_id FROM master_lessons WHERE source_support_lang = ? AND content_type = ? AND content_hash = ?').bind(m.support, m.type, m.hash).first();
      return fail('duplicate', { master_lesson_id: dup ? dup.master_lesson_id : null });
    }
    return fail('server_error', { reason: 'finalize_pending', master_lesson_id: m.id });
  }
  return ok({
    status: 'published', master_lesson_id: m.id, content_version: 1, content_hash: m.hash, asset_manifest_version: 0, image_status: 'missing_image',
    resource_status: resourceStatus({ content_type: m.type, image_count: 0 }, 0, false), library_locale: m.support,
  });
}

async function reviseMaster(env, request, cfg, who, now, id) {
  const blocked = await gate(env, cfg, who, 'revise', now);
  if (blocked) return blocked;
  const row = await getMaster(env, id);
  if (!visible(row)) return fail('not_found');
  if (row.contributor_hash !== who.install) return fail('forbidden', { reason: 'not_owner' });
  const { body, error } = await readJson(request, cfg.MAX_MASTER_BYTES + 16384);
  if (error) return fail(error);
  const v = validateMaster(cfg, { ...body, content_type: row.content_type, cefr: row.cefr, learning_lang: row.learning_lang, source_support_lang: row.source_support_lang, title: body.title || row.title });
  if (v.error) return fail(v.error, { reason: v.reason, fields: v.fields });
  const hash = await sha256Hex(v.text);
  if (hash === row.content_hash) return fail('duplicate', { master_lesson_id: id, content_version: row.content_version });
  const other = await env.DB.prepare('SELECT master_lesson_id FROM master_lessons WHERE content_type = ? AND content_hash = ?').bind(row.content_type, hash).first();
  if (other) return fail('duplicate', { master_lesson_id: other.master_lesson_id });
  const version = row.content_version + 1;
  const key = `global/masters/${id}/v${version}/content.json`;
  const bytes = byteLength(v.text);
  const rid = randomId('r_');
  const r = await reserve(env, cfg, {
    sets: [['total'], [localeKey(row.source_support_lang)]], bytes,
    reservation: { reservation_id: rid, kind: 'revise', master_lesson_id: id, state: 'uploading', install_hash: who.install, object_key: key, sha256: hash, meta: { version } },
  }, now);
  if (!r.ok) return fail(r.error, { reason: r.key });
  try { await putJson(env, key, v.text, hash); } catch (_) {
    await release(env, await getReservation(env.DB, rid), now);
    return fail('upload_failed');
  }
  const res = await getReservation(env.DB, rid);
  const keys = JSON.parse(row.quota_keys || '[]');
  const merged = JSON.stringify([...new Set([...keys, ...r.keys])]);
  await env.DB.batch([
    env.DB.prepare(`UPDATE master_lessons SET content_version = ?, content_hash = ?, sim_hex = ?, object_key = ?, size_bytes = size_bytes + ?, quota_keys = ?,
      title = ?, summary = ?, quality_score = ?, updated_at = ? WHERE master_lesson_id = ? AND content_version = ?`).bind(
      version, hash, simhash(v.english), key, bytes, merged, v.title, v.summary || row.summary, v.quality, now, id, row.content_version),
    ...commitStmts(env.DB, res, bytes, now),
    dailyStmt(env.DB, now, 'revise'),
  ]);
  return ok({ status: 'published', master_lesson_id: id, content_version: version, content_hash: hash });
}

function ftsQuery(q) {
  const toks = String(q || '').normalize('NFKC').toLowerCase().match(/[\p{L}\p{N}]{2,}/gu) || [];
  return toks.slice(0, 6).map((t) => '"' + t.replace(/"/g, '') + '"*').join(' ');
}

async function search(env, url, cfg) {
  const p = url.searchParams;
  const locale = p.get('locale') || '';
  if (!isLocale(locale)) return fail('invalid_locale', { reason: 'locale' });
  const limit = Math.max(1, Math.min(30, Number(p.get('limit')) || 20));
  const where = ["m.status = 'published'", 'm.source_support_lang = ?'];
  const args = [locale];
  const type = p.get('type') || '';
  if (type) { if (!CONTENT_TYPES[type]) return fail('invalid_request', { reason: 'type' }); where.push('m.content_type = ?'); args.push(type); }
  const cefr = (p.get('cefr') || '').toUpperCase();
  if (cefr) { if (!LEVELS.includes(cefr)) return fail('invalid_request', { reason: 'cefr' }); where.push('m.cefr = ?'); args.push(cefr); }
  const cat = cleanText(p.get('category'), 60);
  if (cat) { where.push('m.category = ?'); args.push(cat); }
  const learning = p.get('learning') || '';
  if (learning) { if (!isLearning(learning)) return fail('invalid_locale'); where.push('m.learning_lang = ?'); args.push(learning); }
  const fts = ftsQuery(p.get('q'));
  if (fts) { where.push('m.master_lesson_id IN (SELECT master_lesson_id FROM master_search WHERE master_search MATCH ?)'); args.push(fts); }
  if (p.get('has_image') === '1') where.push('m.image_count > 0');
  if (p.get('has_image') === '0') where.push('m.image_count = 0');
  const audioExists = "EXISTS (SELECT 1 FROM localized_audio a WHERE a.master_lesson_id = m.master_lesson_id AND a.support_lang = m.source_support_lang AND a.status = 'published')";
  if (p.get('has_audio') === '1') where.push(audioExists);
  if (p.get('missing') === '1') where.push(`(m.image_count = 0 OR NOT ${audioExists})`);
  const cursor = String(p.get('cursor') || '');
  if (cursor) {
    const [ts, cid] = cursor.split('~');
    if (Number(ts) && /^master_[a-z0-9_]+$/.test(cid || '')) { where.push('(m.published_at < ? OR (m.published_at = ? AND m.master_lesson_id < ?))'); args.push(Number(ts), Number(ts), cid); }
  }
  const sql = `SELECT m.*,
      (SELECT COUNT(*) FROM localized_audio a WHERE a.master_lesson_id = m.master_lesson_id AND a.support_lang = m.source_support_lang AND a.status = 'published') AS audio_n,
      (SELECT s.asset_id FROM master_assets s WHERE s.master_lesson_id = m.master_lesson_id AND s.status = 'published' ORDER BY CASE s.asset_slot WHEN 'cover_image' THEN 0 WHEN 'main_illustration' THEN 1 ELSE 2 END, s.created_at LIMIT 1) AS cover_id
    FROM master_lessons m
    WHERE ${where.join(' AND ')}
    ORDER BY m.published_at DESC, m.master_lesson_id DESC LIMIT ?`;
  const r = await env.DB.prepare(sql).bind(...args, limit + 1).all();
  const rows = r.results || [];
  const items = rows.slice(0, limit).map((row) => masterPublic(row, {
    audio_status: audioNeeded(row.content_type) ? (row.audio_n > 0 ? 'complete' : 'missing_audio') : 'not_needed',
    resource_status: resourceStatus(row, row.audio_n, false),
    cover_url: row.cover_id ? `/v1/library/blob/asset/${row.cover_id}` : '',
  }));
  const last = rows.length > limit ? items[items.length - 1] : null;
  return ok({ items, locale, next_cursor: last ? `${last.published_at}~${last.master_lesson_id}` : null });
}

const MAX_EXCLUDE = 5000;

async function randomPick(env, request, cfg, locale) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const { body, error } = await readJson(request, 200 * 1024);
  if (error) return fail(error);
  const type = String(body.type || '');
  if (!CONTENT_TYPES[type]) return fail('invalid_request', { reason: 'type' });
  const cefr = String(body.cefr || '').toUpperCase();
  if (!LEVELS.includes(cefr)) return fail('invalid_request', { reason: 'cefr' });
  const exclude = new Set((Array.isArray(body.exclude) ? body.exclude : []).slice(0, MAX_EXCLUDE).map(String));
  const r = await env.DB.prepare(`SELECT m.master_lesson_id AS id,
      (SELECT COUNT(*) FROM localized_audio a WHERE a.master_lesson_id = m.master_lesson_id AND a.support_lang = m.source_support_lang AND a.status = 'published') AS audio_n
    FROM master_lessons m WHERE m.status = 'published' AND m.source_support_lang = ? AND m.content_type = ? AND m.cefr = ?`).bind(locale, type, cefr).all();
  const fresh = (r.results || []).filter((x) => !exclude.has(x.id));
  const needAudio = audioNeeded(type);
  const ready = needAudio ? fresh.filter((x) => x.audio_n > 0) : fresh;
  const pool = ready.length ? ready : fresh;
  if (!pool.length) return ok({ item: null, remaining: 0, total: (r.results || []).length });
  const pick = pool[Math.floor(Math.random() * pool.length)];
  const row = await getMaster(env, pick.id);
  const text = await r2Text(env, row.object_key);
  if (text == null) return fail('not_found', { reason: 'object' });
  const m = await manifestFor(env, row, locale);
  return new Response(`{"ok":true,"remaining":${fresh.length - 1},"total":${(r.results || []).length},"item":{"master":${JSON.stringify(m.master)},"manifest":${JSON.stringify(m)},"content":${text}}}`,
    { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...CORS } });
}

async function manifestFor(env, row, locale) {
  const assets = await env.DB.prepare("SELECT asset_id, asset_type, asset_slot, mime_type, size_bytes, content_hash, version, created_at FROM master_assets WHERE master_lesson_id = ? AND status = 'published' ORDER BY asset_slot").bind(row.master_lesson_id).all();
  let audio = [];
  if (locale && locale === row.source_support_lang) {
    const a = await env.DB.prepare("SELECT audio_id, support_lang, learning_lang, localization_id, audio_script_hash, voice_profile, tts_model_version, cache_key, mime_type, size_bytes, timeline_bytes, duration_ms, content_hash, audio_version, created_at FROM localized_audio WHERE master_lesson_id = ? AND support_lang = ? AND status = 'published' ORDER BY created_at DESC").bind(row.master_lesson_id, locale).all();
    audio = (a.results || []).map((x) => ({ ...x, voice_profile: safeParse(x.voice_profile, {}), url: `/v1/library/blob/audio/${x.audio_id}`, timeline_url: x.timeline_bytes ? `/v1/library/blob/timeline/${x.audio_id}` : '' }));
  }
  const pending = await env.DB.prepare("SELECT COUNT(*) AS n FROM library_reservations WHERE master_lesson_id = ? AND kind IN ('asset', 'audio') AND state IN ('reserved', 'uploading', 'uploaded')").bind(row.master_lesson_id).first();
  const assetList = (assets.results || []).map((x) => ({ ...x, url: `/v1/library/blob/asset/${x.asset_id}` }));
  const etagSrc = [row.content_version, row.asset_manifest_version, audio.map((x) => x.audio_id).join(',')].join('|');
  return {
    master: masterPublic(row, { resource_status: resourceStatus(row, audio.length, (pending && pending.n) > 0) }),
    assets: assetList,
    audio,
    etag: '"' + (await sha256Hex(etagSrc)).slice(0, 24) + '"',
  };
}

const safeParse = (s, d) => { try { return JSON.parse(s); } catch (_) { return d; } };

async function manifest(env, request, url, id) {
  const row = await getMaster(env, id);
  if (!visible(row)) return fail(row && row.status === 'pending_review' ? 'pending_review' : 'not_found');
  const locale = isLocale(url.searchParams.get('locale') || '') ? url.searchParams.get('locale') : '';
  if (locale && locale !== row.source_support_lang) return fail('not_found', { reason: 'other_locale' });
  const m = await manifestFor(env, row, locale || row.source_support_lang);
  if (request.headers.get('if-none-match') === m.etag) return new Response(null, { status: 304, headers: { etag: m.etag, ...CORS } });
  return ok(m, 200, { etag: m.etag });
}

async function masterDetail(env, id) {
  const row = await getMaster(env, id);
  if (!visible(row)) return fail(row && row.status === 'pending_review' ? 'pending_review' : 'not_found');
  const text = await r2Text(env, row.object_key);
  if (text == null) return fail('not_found', { reason: 'object' });
  const body = `{"ok":true,"master":${JSON.stringify(masterPublic(row))},"content":${text}}`;
  return new Response(body, { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', etag: `"${row.content_hash.slice(0, 24)}"`, ...CORS } });
}

async function localeLesson(env, request, url, locale, id) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const row = await getMaster(env, id);
  if (!visible(row)) return fail(row && row.status === 'pending_review' ? 'pending_review' : 'not_found');
  if (row.source_support_lang !== locale) return fail('not_found', { reason: 'other_locale' });
  const m = await manifestFor(env, row, locale);
  const withContent = url.searchParams.get('content') !== '0';
  const parts = [`"ok":true`, `"manifest":${JSON.stringify(m)}`, `"source_locale":true`, `"localization":null`];
  if (withContent) {
    const mt = await r2Text(env, row.object_key);
    if (mt == null) return fail('not_found', { reason: 'object' });
    parts.push(`"content":${mt}`);
  }
  return new Response('{' + parts.join(',') + '}', { status: 200, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', etag: m.etag, ...CORS } });
}

function validSha(s) { return /^[a-f0-9]{64}$/.test(String(s || '')); }

async function reserveAsset(env, request, cfg, who, now, id) {
  const blocked = await gate(env, cfg, who, 'reserve', now);
  if (blocked) return blocked;
  const row = await getMaster(env, id);
  if (!visible(row)) return fail('not_found');
  const { body, error } = await readJson(request, 4096);
  if (error) return fail(error);
  const slot = String(body.asset_slot || '');
  if (!ASSET_SLOTS.test(slot)) return fail('invalid_request', { reason: 'asset_slot' });
  const mime = String(body.mime_type || '');
  if (!IMAGE_MIME.includes(mime)) return fail('invalid_content', { reason: 'mime_type' });
  const size = Math.floor(Number(body.size_bytes) || 0);
  if (size < 512) return fail('invalid_content', { reason: 'size' });
  if (size > cfg.MAX_IMAGE_BYTES) return fail('too_large');
  if (!validSha(body.sha256)) return fail('invalid_request', { reason: 'sha256' });
  const filled = await env.DB.prepare("SELECT asset_id FROM master_assets WHERE master_lesson_id = ? AND asset_slot = ? AND status = 'published'").bind(id, slot).first();
  if (filled) return fail('already_filled', { manifest: await manifestFor(env, row, '') });
  const assetId = randomId('a_');
  const ext = { 'image/webp': 'webp', 'image/jpeg': 'jpg', 'image/png': 'png' }[mime];
  const key = `global/assets/${id}/${slot}/${assetId}.${ext}`;
  const rid = randomId('r_');
  const r = await reserve(env, cfg, {
    sets: [['total'], [localeKey(row.source_support_lang)]], bytes: size,
    reservation: { reservation_id: rid, kind: 'asset', master_lesson_id: id, slot_key: `asset:${id}:${slot}`, install_hash: who.install, object_key: key, mime_type: mime, sha256: body.sha256,
      meta: { asset_id: assetId, slot, contributor: who.install } },
  }, now);
  if (!r.ok) {
    if (r.error === 'slot_busy') return fail('slot_busy', { reason: 'another_upload' });
    return fail(r.error, { reason: r.key });
  }
  return ok({ status: 'reserved', reservation_id: rid, upload_url: `/v1/library/upload/${rid}`, expires_at: now + cfg.RESERVATION_TTL_MS, asset_id: assetId });
}

async function upload(env, request, cfg, who, now, rid) {
  if (cfg.PAUSED) return fail('paused');
  if (!who.install) return fail('forbidden');
  const res = await getReservation(env.DB, rid);
  if (!res || res.install_hash !== who.install) return fail('not_found');
  if (res.state !== 'reserved') return fail(res.state === 'uploaded' ? 'duplicate' : 'invalid_request', { reason: 'state', state: res.state });
  if (res.expires_at < now) return fail('invalid_request', { reason: 'expired' });
  const len = Number(request.headers.get('content-length') || 0);
  const expect = res.kind === 'audio' ? Number(safeParse(res.meta, {}).size) : Number(res.bytes);
  if (len !== expect) return fail('invalid_request', { reason: 'size_mismatch' });
  const ctype = String(request.headers.get('content-type') || '').split(';')[0].trim();
  if (ctype !== res.mime_type) return fail('invalid_content', { reason: 'mime_type' });
  const claim = await env.DB.prepare("UPDATE library_reservations SET state = 'uploading', updated_at = ? WHERE reservation_id = ? AND state = 'reserved'").bind(now, rid).run();
  if (!((claim.meta && claim.meta.changes) > 0)) return fail('slot_busy', { reason: 'state' });
  try {
    await env.BUCKET.put(res.object_key, request.body, { httpMetadata: { contentType: res.mime_type, cacheControl: 'public, max-age=31536000, immutable' }, sha256: res.sha256 });
  } catch (e) {
    await env.DB.prepare("UPDATE library_reservations SET state = 'reserved', updated_at = ? WHERE reservation_id = ?").bind(now, rid).run();
    return fail('upload_failed', { reason: 'checksum_or_storage' });
  }
  const head = await env.BUCKET.get(res.object_key, { range: { offset: 0, length: res.kind === 'asset' ? 65536 : 16 } });
  const bytes = head ? new Uint8Array(await head.arrayBuffer()) : new Uint8Array();
  const bad = !magicOk(res.mime_type, bytes) ? 'format' : (res.kind === 'asset' && hasImageMetadata(res.mime_type, bytes) ? 'metadata' : '');
  if (bad) {
    try { await env.BUCKET.delete(res.object_key); } catch (_) {}
    await release(env, res, now);
    return fail('invalid_content', { reason: bad });
  }
  await env.DB.prepare("UPDATE library_reservations SET state = 'uploaded', updated_at = ? WHERE reservation_id = ?").bind(now, rid).run();
  return ok({ status: 'uploaded', reservation_id: rid });
}

async function cancelUpload(env, cfg, who, now, rid) {
  const res = await getReservation(env.DB, rid);
  if (!res || res.install_hash !== who.install) return fail('not_found');
  if (!ACTIVE.includes(res.state)) return ok({ status: res.state });
  try { await env.BUCKET.delete([res.object_key, res.extra_key].filter(Boolean)); } catch (_) {}
  await release(env, res, now);
  return ok({ status: 'released' });
}

async function contributeAsset(env, request, cfg, who, now, id) {
  const blocked = await gate(env, cfg, who, 'asset', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, 2048);
  if (error) return fail(error);
  const res = await getReservation(env.DB, String(body.reservation_id || ''));
  if (!res || res.kind !== 'asset' || res.master_lesson_id !== id || res.install_hash !== who.install) return fail('not_found');
  if (res.state !== 'uploaded') return fail('invalid_request', { reason: 'state', state: res.state });
  const row = await getMaster(env, id);
  if (!visible(row)) {
    try { await env.BUCKET.delete(res.object_key); } catch (_) {}
    await release(env, res, now);
    return fail('not_found');
  }
  const m = JSON.parse(res.meta || '{}');
  const db = env.DB;
  try {
    await db.batch([
      db.prepare(`INSERT INTO master_assets (asset_id, master_lesson_id, asset_type, asset_slot, object_key, mime_type, size_bytes, content_hash, version, quota_keys, status, contributor_hash, created_at)
        VALUES (?, ?, 'image', ?, ?, ?, ?, ?, 1, ?, 'published', ?, ?)`).bind(m.asset_id, id, m.slot, res.object_key, res.mime_type, res.bytes, res.sha256, res.quota_keys, m.contributor, now),
      db.prepare('UPDATE master_lessons SET image_count = image_count + 1, asset_manifest_version = asset_manifest_version + 1, updated_at = ? WHERE master_lesson_id = ?').bind(now, id),
      db.prepare('INSERT INTO library_contributions (kind, master_lesson_id, support_lang, ref_id, contributor_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('image', id, '', m.asset_id, m.contributor, res.bytes, now),
      ...commitStmts(db, res, Number(res.bytes) || 0, now),
      dailyStmt(db, now, 'asset', Number(res.bytes) || 0),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String((e && e.message) || e))) {
      try { await env.BUCKET.delete(res.object_key); } catch (_) {}
      await release(env, res, now);
      return fail('already_filled', { manifest: await manifestFor(env, await getMaster(env, id), '') });
    }
    return fail('server_error', { reason: 'finalize_pending' });
  }
  return ok({ status: 'published', asset_id: m.asset_id, manifest: await manifestFor(env, await getMaster(env, id), '') });
}

function sourceLocalizationId(row) { return `source~${row.source_support_lang}~v${row.content_version}`; }

async function reserveAudio(env, request, cfg, who, now, locale, id) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const blocked = await gate(env, cfg, who, 'reserve', now);
  if (blocked) return blocked;
  const row = await getMaster(env, id);
  if (!visible(row)) return fail('not_found');
  const { body, error } = await readJson(request, 8192);
  if (error) return fail(error);
  if (locale !== row.source_support_lang) return fail('invalid_locale', { reason: 'other_locale' });
  const learning = String(body.learning_lang || row.learning_lang);
  if (learning !== row.learning_lang) return fail('invalid_locale', { reason: 'learning_lang' });
  const lid = sourceLocalizationId(row);
  const script = String(body.audio_script_hash || '');
  if (!validSha(script)) return fail('invalid_request', { reason: 'audio_script_hash' });
  const voice = body.voice_profile && typeof body.voice_profile === 'object' ? body.voice_profile : null;
  if (!voice) return fail('invalid_request', { reason: 'voice_profile' });
  const voiceText = canonical(voice);
  if (byteLength(voiceText) > 2048) return fail('too_large');
  const model = cleanText(body.tts_model_version, 80);
  if (!model) return fail('invalid_request', { reason: 'tts_model_version' });
  const mime = String(body.mime_type || '');
  if (!AUDIO_MIME.includes(mime)) return fail('invalid_content', { reason: 'mime_type' });
  const size = Math.floor(Number(body.size_bytes) || 0);
  if (size < 1024) return fail('invalid_content', { reason: 'size' });
  if (size > cfg.MAX_AUDIO_BYTES) return fail('too_large');
  if (!validSha(body.sha256)) return fail('invalid_request', { reason: 'sha256' });
  const tl = Math.max(0, Math.floor(Number(body.timeline_bytes) || 0));
  if (tl > cfg.MAX_TIMELINE_BYTES) return fail('too_large', { reason: 'timeline' });
  const cacheKey = await sha256Hex(canonical({ id, locale, learning, lid, script, voice, model }));
  const have = await env.DB.prepare("SELECT * FROM localized_audio WHERE cache_key = ? AND status = 'published'").bind(cacheKey).first();
  if (have) return fail('duplicate', { audio: { ...have, voice_profile: safeParse(have.voice_profile, {}), url: `/v1/library/blob/audio/${have.audio_id}`, timeline_url: have.timeline_bytes ? `/v1/library/blob/timeline/${have.audio_id}` : '' } });
  const audioId = randomId('au_');
  const ext = { 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'audio/webm': 'webm', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a' }[mime];
  const dir = `locales/${locale}/audio/${id}/${cacheKey.slice(0, 24)}`;
  const rid = randomId('r_');
  const r = await reserve(env, cfg, {
    sets: [['total'], [localeKey(locale)]], bytes: size + tl,
    reservation: { reservation_id: rid, kind: 'audio', master_lesson_id: id, support_lang: locale, slot_key: 'audio:' + cacheKey, install_hash: who.install,
      object_key: `${dir}/lesson_audio.${ext}`, extra_key: tl ? `${dir}/timeline.json` : '', extra_bytes: tl, mime_type: mime, sha256: body.sha256,
      meta: { audio_id: audioId, lid, learning, script, voice: voiceText, model, cache_key: cacheKey, duration_ms: Math.max(0, Math.floor(Number(body.duration_ms) || 0)), size, contributor: who.install } },
  }, now);
  if (!r.ok) {
    if (r.error === 'slot_busy') return fail('slot_busy', { reason: 'another_upload' });
    return fail(r.error, { reason: r.key });
  }
  return ok({ status: 'reserved', reservation_id: rid, upload_url: `/v1/library/upload/${rid}`, expires_at: now + cfg.RESERVATION_TTL_MS, audio_id: audioId, cache_key: cacheKey });
}

async function publishAudio(env, request, cfg, who, now, locale, id) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const blocked = await gate(env, cfg, who, 'audio', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, cfg.MAX_TIMELINE_BYTES + 4096);
  if (error) return fail(error);
  const res0 = await getReservation(env.DB, String(body.reservation_id || ''));
  if (!res0 || res0.kind !== 'audio' || res0.master_lesson_id !== id || res0.support_lang !== locale || res0.install_hash !== who.install) return fail('not_found');
  if (res0.state !== 'uploaded') return fail('invalid_request', { reason: 'state', state: res0.state });
  const m = JSON.parse(res0.meta || '{}');
  let tlBytes = 0;
  if (res0.extra_key) {
    const tl = body.timeline;
    if (!tl || typeof tl !== 'object') return fail('invalid_content', { reason: 'timeline' });
    const tlText = JSON.stringify(tl);
    tlBytes = byteLength(tlText);
    if (tlBytes > Number(res0.extra_bytes)) return fail('too_large', { reason: 'timeline' });
    try { await putJson(env, res0.extra_key, tlText, await sha256Hex(tlText)); } catch (_) { return fail('upload_failed', { reason: 'timeline' }); }
  }
  const row = await getMaster(env, id);
  if (!visible(row)) {
    try { await env.BUCKET.delete([res0.object_key, res0.extra_key].filter(Boolean)); } catch (_) {}
    await release(env, res0, now);
    return fail('not_found');
  }
  const db = env.DB;
  const actual = (Number(m.size) || 0) + tlBytes;
  try {
    await db.batch([
      db.prepare(`INSERT INTO localized_audio (audio_id, master_lesson_id, support_lang, learning_lang, localization_id, audio_script_hash, voice_profile, tts_model_version, cache_key, object_key, timeline_key, mime_type, size_bytes, timeline_bytes, duration_ms, content_hash, audio_version, quota_keys, status, contributor_hash, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, 'published', ?, ?)`).bind(
        m.audio_id, id, locale, m.learning, m.lid, m.script, m.voice, m.model, m.cache_key, res0.object_key, tlBytes ? res0.extra_key : '', res0.mime_type, m.size, tlBytes, m.duration_ms, res0.sha256, res0.quota_keys, m.contributor, now),
      db.prepare('INSERT INTO library_contributions (kind, master_lesson_id, support_lang, ref_id, contributor_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('audio', id, locale, m.audio_id, m.contributor, actual, now),
      db.prepare('UPDATE master_lessons SET updated_at = ? WHERE master_lesson_id = ?').bind(now, id),
      ...commitStmts(db, res0, actual, now),
      dailyStmt(db, now, 'audio', actual),
    ]);
  } catch (e) {
    if (/UNIQUE/i.test(String((e && e.message) || e))) {
      try { await env.BUCKET.delete([res0.object_key, res0.extra_key].filter(Boolean)); } catch (_) {}
      await release(env, res0, now);
      return fail('duplicate', { reason: 'cache_key' });
    }
    return fail('server_error', { reason: 'finalize_pending' });
  }
  return ok({ status: 'published', audio_id: m.audio_id, cache_key: m.cache_key, url: `/v1/library/blob/audio/${m.audio_id}`, timeline_url: tlBytes ? `/v1/library/blob/timeline/${m.audio_id}` : '' });
}

async function listAudio(env, locale, id) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const row = await getMaster(env, id);
  if (!visible(row)) return fail('not_found');
  if (row.source_support_lang !== locale) return fail('not_found', { reason: 'other_locale' });
  const m = await manifestFor(env, row, locale);
  if (!m.audio.length) return fail('missing_audio', { manifest: m });
  return ok({ audio: m.audio, master: m.master });
}

async function blob(env, request, kind, id) {
  let row;
  if (kind === 'asset') row = await env.DB.prepare("SELECT a.object_key AS k, a.mime_type AS mime, a.content_hash AS h FROM master_assets a JOIN master_lessons m ON m.master_lesson_id = a.master_lesson_id WHERE a.asset_id = ? AND a.status = 'published' AND m.status = 'published'").bind(id).first();
  else if (kind === 'audio') row = await env.DB.prepare("SELECT a.object_key AS k, a.mime_type AS mime, a.content_hash AS h FROM localized_audio a JOIN master_lessons m ON m.master_lesson_id = a.master_lesson_id WHERE a.audio_id = ? AND a.status = 'published' AND m.status = 'published'").bind(id).first();
  else if (kind === 'wordaudio') row = WORD_KEY.test(id) ? await env.DB.prepare("SELECT object_key AS k, mime_type AS mime, content_hash AS h FROM word_audio WHERE audio_key = ? AND status = 'published'").bind(id).first() : null;
  else if (kind === 'timeline') row = await env.DB.prepare("SELECT a.timeline_key AS k, 'application/json' AS mime, a.content_hash AS h FROM localized_audio a JOIN master_lessons m ON m.master_lesson_id = a.master_lesson_id WHERE a.audio_id = ? AND a.status = 'published' AND m.status = 'published' AND a.timeline_key <> ''").bind(id).first();
  if (!row) return fail('not_found');
  const etag = `"${String(row.h).slice(0, 24)}${kind === 'timeline' ? 't' : ''}"`;
  const headers = { 'content-type': row.mime, 'cache-control': 'public, max-age=31536000, immutable', etag, ...CORS };
  if (request.headers.get('if-none-match') === etag) return new Response(null, { status: 304, headers });
  const obj = await env.BUCKET.get(row.k);
  if (!obj) return fail('not_found', { reason: 'object' });
  if (obj.size) headers['content-length'] = String(obj.size);
  return new Response(obj.body, { status: 200, headers });
}

async function download(env, cfg, who, now, id) {
  if (!who.install) return fail('forbidden');
  const row = await getMaster(env, id);
  if (!visible(row)) return fail('not_found');
  if (!(await dailyOk(env, cfg, now, 'download'))) return ok({ counted: false });
  const db = env.DB;
  const ins = await db.prepare('INSERT OR IGNORE INTO library_downloads (master_lesson_id, install_hash, created_at) VALUES (?, ?, ?)').bind(id, who.install, now).run();
  if ((ins.meta && ins.meta.changes) > 0) {
    await db.batch([db.prepare('UPDATE master_lessons SET downloads = downloads + 1 WHERE master_lesson_id = ?').bind(id), dailyStmt(db, now, 'download')]);
    return ok({ counted: true, downloads: row.downloads + 1 });
  }
  return ok({ counted: false, downloads: row.downloads });
}

const WORD_ID = /^[A-Za-z0-9_.-]{1,48}$/;

async function publishVocab(env, request, cfg, who, now, locale) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const blocked = await gate(env, cfg, who, 'vocab', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, 20 * (cfg.MAX_VOCAB_BYTES + 256) + 1024);
  if (error) return fail(error);
  const learning = String(body.learning_lang || 'es');
  if (!isLearning(learning)) return fail('invalid_locale', { reason: 'learning_lang' });
  const items = Array.isArray(body.items) ? body.items.slice(0, 20) : [];
  if (!items.length) return fail('invalid_request', { reason: 'items' });
  const rejected = [], fresh = [];
  for (const it of items) {
    const wid = String((it && it.word_id) || '');
    const version = Math.max(1, Math.floor(Number(it && it.version) || 1));
    const c = it && it.content;
    if (!WORD_ID.test(wid) || !c || typeof c !== 'object' || Array.isArray(c)) { rejected.push({ word_id: wid, reason: 'invalid' }); continue; }
    const text = canonical({ word_id: wid, support_lang: locale, learning_lang: learning, version, content: c });
    if (byteLength(text) > cfg.MAX_VOCAB_BYTES) { rejected.push({ word_id: wid, reason: 'too_large' }); continue; }
    const vals = allStrings(c);
    const sc = scriptOk(locale, (LOCALES[locale] || {}).script, vals, 1);
    if (!sc.ok) { rejected.push({ word_id: wid, reason: sc.reason }); continue; }
    if (privateHits(vals.join('\n')).length) { rejected.push({ word_id: wid, reason: 'private_data' }); continue; }
    fresh.push({ wid, version, text, id: `${wid}~${locale}~${learning}~${version}` });
  }
  if (!fresh.length) return ok({ published: [], duplicate: [], rejected });
  const ph = fresh.map(() => '?').join(',');
  const have = await env.DB.prepare(`SELECT vocab_id FROM localized_vocab WHERE vocab_id IN (${ph}) AND status = 'published'`).bind(...fresh.map((f) => f.id)).all();
  const exists = new Set((have.results || []).map((r) => r.vocab_id));
  const todo = fresh.filter((f) => !exists.has(f.id));
  const duplicate = fresh.filter((f) => exists.has(f.id)).map((f) => f.wid);
  if (!todo.length) return ok({ published: [], duplicate, rejected });
  for (const f of todo) f.hash = await sha256Hex(f.text);
  const bytes = todo.reduce((s, f) => s + byteLength(f.text), 0);
  const rid = randomId('r_');
  const r = await reserve(env, cfg, {
    sets: [['total'], [localeKey(locale)]], bytes, countKey: `vocab:${locale}:${learning}`, count: todo.length,
    reservation: { reservation_id: rid, kind: 'vocab', support_lang: locale, state: 'uploading', install_hash: who.install, meta: { count: todo.length } },
  }, now);
  if (!r.ok) return fail(r.error, { reason: r.key });
  const done = [];
  for (const f of todo) {
    const key = `locales/${locale}/vocab/${f.wid}/v${f.version}.json`;
    try { await putJson(env, key, f.text, f.hash); done.push({ ...f, key }); } catch (_) { rejected.push({ word_id: f.wid, reason: 'upload_failed' }); }
  }
  const res = await getReservation(env.DB, rid);
  const db = env.DB;
  const used = done.reduce((s, f) => s + byteLength(f.text), 0);
  const stmts = done.map((f) => db.prepare(`INSERT OR IGNORE INTO localized_vocab (vocab_id, word_id, support_lang, learning_lang, version, object_key, content_hash, size_bytes, quota_keys, count_key, status, contributor_hash, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`).bind(f.id, f.wid, locale, learning, f.version, f.key, f.hash, byteLength(f.text), res.quota_keys, res.count_key, who.install, now));
  const keys = JSON.parse(res.quota_keys || '[]');
  stmts.push(db.prepare(`UPDATE library_quota_usage SET reserved_bytes = MAX(0, reserved_bytes - ?), used_bytes = used_bytes + ?, updated_at = ? WHERE quota_key IN (${keys.map(() => '?').join(',')})`).bind(res.bytes, used, now, ...keys));
  stmts.push(db.prepare('UPDATE library_quota_usage SET reserved_count = MAX(0, reserved_count - ?), used_count = used_count + ?, updated_at = ? WHERE quota_key = ?').bind(todo.length, done.length, now, res.count_key));
  stmts.push(db.prepare("UPDATE library_reservations SET state = 'published', updated_at = ? WHERE reservation_id = ?").bind(now, rid));
  stmts.push(dailyStmt(db, now, 'vocab'));
  await db.batch(stmts);
  return ok({ published: done.map((f) => f.wid), duplicate, rejected });
}

async function getVocab(env, url, locale) {
  if (!isLocale(locale)) return fail('invalid_locale');
  const learning = url.searchParams.get('learning') || 'es';
  const ids = String(url.searchParams.get('ids') || '').split(',').filter((x) => WORD_ID.test(x)).slice(0, 20);
  if (!ids.length) return fail('invalid_request', { reason: 'ids' });
  const r = await env.DB.prepare(`SELECT word_id, object_key, version FROM localized_vocab WHERE support_lang = ? AND learning_lang = ? AND status = 'published' AND word_id IN (${ids.map(() => '?').join(',')}) ORDER BY version DESC`).bind(locale, learning, ...ids).all();
  const items = {};
  for (const row of r.results || []) {
    if (items[row.word_id]) continue;
    const t = await r2Text(env, row.object_key);
    const d = t ? safeParse(t, null) : null;
    if (d) items[row.word_id] = { version: d.version, content: d.content };
  }
  return ok({ items, missing: ids.filter((i) => !items[i]) });
}

const WORD_KEY = /^(d\d{3}|t\d{2})(us|uk)([0-9a-f]{12})$/;
const DAY_AUDIO = { maxWords: 30, maxMs: 180000, maxNumber: 999, bytes: 'MAX_WORD_AUDIO_BYTES', mime: ['audio/wav'] };
const TOPIC_AUDIO = { maxWords: 200, maxMs: 900000, maxNumber: 30, bytes: 'MAX_TOPIC_AUDIO_BYTES', mime: ['audio/ogg', 'audio/wav'] };
const WORD_AUDIO_EXT = { 'audio/ogg': 'ogg', 'audio/wav': 'wav' };
const isTopicKey = (key) => key[0] === 't';

function wordAudioPublic(row) {
  return {
    key: row.audio_key, day: isTopicKey(row.audio_key) ? 0 : row.plan_day, topic: isTopicKey(row.audio_key) ? row.plan_day : 0, accent: row.accent, learning_lang: row.learning_lang, word_ids: safeParse(row.word_ids, []), segs: safeParse(row.segs, []),
    voice: row.voice, tts_model: row.tts_model, mime_type: row.mime_type, size_bytes: row.size_bytes, duration_ms: row.duration_ms, content_hash: row.content_hash,
    url: `/v1/library/blob/wordaudio/${row.audio_key}`,
  };
}

async function getWordAudio(env, key) {
  return env.DB.prepare("SELECT * FROM word_audio WHERE audio_key = ? AND status = 'published'").bind(key).first();
}

async function topicAudioIndex(env) {
  const r = await env.DB.prepare("SELECT audio_key, plan_day, accent, mime_type, size_bytes, content_hash FROM word_audio WHERE status = 'published' AND audio_key >= 't' AND audio_key < 'u' ORDER BY audio_key LIMIT 500").all();
  return ok({ items: (r.results || []).map((x) => ({ key: x.audio_key, topic: x.plan_day, accent: x.accent, mime_type: x.mime_type, size_bytes: x.size_bytes, content_hash: x.content_hash })) });
}

async function wordAudioDetail(env, key) {
  if (!WORD_KEY.test(key)) return fail('invalid_request', { reason: 'key' });
  const row = await getWordAudio(env, key);
  return row ? ok({ audio: wordAudioPublic(row) }) : fail('not_found');
}

async function validWordAudio(cfg, key, b) {
  const mk = WORD_KEY.exec(key);
  if (!mk) return { error: 'invalid_request', reason: 'key' };
  const rule = isTopicKey(key) ? TOPIC_AUDIO : DAY_AUDIO;
  const number = Number(mk[1].slice(1));
  if (number < 1 || number > rule.maxNumber) return { error: 'invalid_request', reason: 'key' };
  const ids = Array.isArray(b.word_ids) ? b.word_ids.map(String) : [];
  if (!ids.length || ids.length > rule.maxWords || !ids.every((x) => WORD_ID.test(x)) || new Set(ids).size !== ids.length) return { error: 'invalid_content', reason: 'word_ids' };
  if ((await sha256Hex(ids.join(','))).slice(0, 12) !== mk[3]) return { error: 'invalid_content', reason: 'key_mismatch' };
  const dur = Math.floor(Number(b.duration_ms) || 0);
  if (dur < 1000 || dur > rule.maxMs) return { error: 'invalid_content', reason: 'duration_ms' };
  const segs = Array.isArray(b.segs) ? b.segs : [];
  if (segs.length !== ids.length) return { error: 'invalid_content', reason: 'segs' };
  let last = -1;
  for (const sg of segs) {
    if (!Array.isArray(sg) || sg.length !== 2 || !sg.every((x) => Number.isInteger(x))) return { error: 'invalid_content', reason: 'segs' };
    const [a, e] = sg;
    if (a < last || e - a < 60 || e - a > 4000 || e > dur + 50) return { error: 'invalid_content', reason: 'segs' };
    last = e;
  }
  const mime = String(b.mime_type || '');
  if (!rule.mime.includes(mime)) return { error: 'invalid_content', reason: 'mime_type' };
  const size = Math.floor(Number(b.size_bytes) || 0);
  if (size < 1024) return { error: 'invalid_content', reason: 'size' };
  if (size > cfg[rule.bytes]) return { error: 'too_large' };
  if (!validSha(b.sha256)) return { error: 'invalid_request', reason: 'sha256' };
  return { number, accent: mk[2], ids, segs, dur, mime, size, voice: cleanText(b.voice, 40), model: cleanText(b.tts_model, 80) || 'unknown' };
}

async function reserveWordAudio(env, request, cfg, who, now, key) {
  const blocked = await gate(env, cfg, who, 'reserve', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, 16384);
  if (error) return fail(error);
  const v = await validWordAudio(cfg, key, body);
  if (v.error) return fail(v.error, v.reason ? { reason: v.reason } : {});
  const have = await getWordAudio(env, key);
  if (have) return fail('duplicate', { audio: wordAudioPublic(have) });
  const rid = randomId('r_');
  const r = await reserve(env, cfg, {
    sets: [['total'], [WORD_AUDIO_KEY]], bytes: v.size,
    reservation: { reservation_id: rid, kind: 'wordaudio', master_lesson_id: '', slot_key: 'wordaudio:' + key, install_hash: who.install,
      object_key: `shared/word-audio/${key}.${WORD_AUDIO_EXT[v.mime]}`, mime_type: v.mime, sha256: body.sha256,
      meta: { key, number: v.number, accent: v.accent, ids: v.ids, segs: v.segs, duration_ms: v.dur, voice: v.voice, model: v.model, size: v.size, contributor: who.install } },
  }, now);
  if (!r.ok) {
    if (r.error === 'slot_busy') return fail('slot_busy', { reason: 'another_upload' });
    return fail(r.error, { reason: r.key });
  }
  return ok({ status: 'reserved', reservation_id: rid, upload_url: `/v1/library/upload/${rid}`, expires_at: now + cfg.RESERVATION_TTL_MS });
}

async function publishWordAudio(env, request, cfg, who, now, key) {
  const blocked = await gate(env, cfg, who, 'audio', now);
  if (blocked) return blocked;
  const { body, error } = await readJson(request, 2048);
  if (error) return fail(error);
  const res = await getReservation(env.DB, String(body.reservation_id || ''));
  if (!res || res.kind !== 'wordaudio' || res.slot_key !== 'wordaudio:' + key || res.install_hash !== who.install) return fail('not_found');
  if (res.state !== 'uploaded') return fail('invalid_request', { reason: 'state', state: res.state });
  const m = JSON.parse(res.meta || '{}');
  const db = env.DB;
  try {
    await db.batch([
      db.prepare(`INSERT INTO word_audio (audio_key, plan_day, accent, learning_lang, word_ids, segs, voice, tts_model, object_key, mime_type, size_bytes, duration_ms, content_hash, quota_keys, status, contributor_hash, created_at)
        VALUES (?, ?, ?, 'es', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'published', ?, ?)`).bind(
        key, m.number, m.accent, JSON.stringify(m.ids), JSON.stringify(m.segs), m.voice || '', m.model || '', res.object_key, res.mime_type, m.size, m.duration_ms, res.sha256, res.quota_keys, m.contributor, now),
      db.prepare('INSERT INTO library_contributions (kind, master_lesson_id, support_lang, ref_id, contributor_hash, bytes, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind('word_audio', '', '', key, m.contributor, m.size, now),
      ...commitStmts(db, res, Number(m.size) || 0, now),
      dailyStmt(db, now, 'audio', Number(m.size) || 0),
    ]);
  } catch (e) {
    if (/UNIQUE|PRIMARY KEY/i.test(String((e && e.message) || e))) {
      try { await env.BUCKET.delete(res.object_key); } catch (_) {}
      await release(env, res, now);
      const have = await getWordAudio(env, key);
      return fail('duplicate', have ? { audio: wordAudioPublic(have) } : { reason: 'key' });
    }
    return fail('server_error', { reason: 'finalize_pending' });
  }
  return ok({ status: 'published', audio: wordAudioPublic(await getWordAudio(env, key)) });
}

async function report(env, request, cfg, who, now) {
  if (!who.install) return fail('forbidden');
  if (!(await rateOk(env, cfg, who, now))) return fail('rate_limited');
  const { body, error } = await readJson(request, 4096);
  if (error) return fail(error);
  const tt = String(body.target_type || '');
  if (!['master', 'asset', 'audio', 'vocab'].includes(tt)) return fail('invalid_request', { reason: 'target_type' });
  const tid = cleanText(body.target_id, 160);
  const mid = cleanText(body.master_lesson_id || (tt === 'master' ? tid : ''), 100);
  const reason = String(body.reason || '');
  if (!['wrong', 'inappropriate', 'copyright', 'private', 'bad_translation', 'bad_audio', 'bad_image', 'other'].includes(reason)) return fail('invalid_request', { reason: 'reason' });
  const loc = isLocale(body.support_lang || '') ? body.support_lang : '';
  const ins = await env.DB.prepare('INSERT OR IGNORE INTO library_reports (target_type, target_id, master_lesson_id, support_lang, reason, note, reporter_hash, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
    .bind(tt, tid, mid, loc, reason, cleanText(body.note, 300), who.install, now).run();
  let status = 'received';
  if ((ins.meta && ins.meta.changes) > 0 && mid) {
    await env.DB.prepare('UPDATE master_lessons SET reports = reports + 1 WHERE master_lesson_id = ?').bind(mid).run();
    const n = await env.DB.prepare("SELECT COUNT(DISTINCT reporter_hash) AS n FROM library_reports WHERE master_lesson_id = ? AND status = 'open'").bind(mid).first();
    if ((n && n.n) >= cfg.REPORT_AUTOHIDE) {
      const ch = await env.DB.prepare("UPDATE master_lessons SET status = 'pending_review', updated_at = ? WHERE master_lesson_id = ? AND status = 'published'").bind(now, mid).run();
      if ((ch.meta && ch.meta.changes) > 0) {
        await env.DB.prepare("INSERT INTO library_moderation_log (action, target_type, target_id, note, actor, created_at) VALUES ('auto_hide', 'master', ?, ?, 'reports', ?)").bind(mid, `reports=${n.n}`, now).run();
        status = 'pending_review';
      }
    }
  }
  return ok({ status });
}

async function quotaView(env, cfg, locale) {
  const budgets = localeBudgets(cfg);
  const keys = ['total'];
  if (locale) keys.push(localeKey(locale), `vocab:${locale}:en`);
  else keys.push(...Object.keys(budgets).map(localeKey), WORD_AUDIO_KEY);
  const counts = [];
  if (locale) for (const t of Object.keys(CONTENT_TYPES)) for (const l of LEVELS) counts.push(countKey(locale, t, l));
  const rows = await readRows(env.DB, keys.concat(counts));
  const view = (k) => {
    const r = rows[k] || {};
    const lim = limitFor(cfg, k);
    const used = (r.used_bytes || 0), reserved = (r.reserved_bytes || 0);
    return { used_bytes: used, reserved_bytes: reserved, limit_bytes: lim.bytes, used_count: r.used_count || 0, limit_count: lim.count, warn: lim.bytes ? (used + reserved) / lim.bytes >= cfg.WARN_RATIO : (lim.count ? ((r.used_count || 0) / lim.count >= cfg.WARN_RATIO) : false), full: lim.bytes ? used + reserved >= lim.bytes : (lim.count ? (r.used_count || 0) >= lim.count : false) };
  };
  const out = {
    budget: { free_plan_bytes: cfg.FREE_PLAN_R2_BYTES, other_r2_usage_bytes: cfg.OTHER_R2_USAGE_BYTES, safety_reserve_bytes: cfg.SAFETY_RESERVE_BYTES, library_budget_bytes: cfg.LIBRARY_BUDGET_BYTES, effective_budget_bytes: cfg.EFFECTIVE_BUDGET_BYTES, locale_budgets_bytes: sumLocaleBudgets(cfg) },
    total: view('total'),
    paused: cfg.PAUSED,
  };
  if (locale) {
    out.locale = { code: locale, tier: localeTier(locale), storage: view(localeKey(locale)), vocab: view(`vocab:${locale}:en`) };
    out.cefr = {};
    for (const t of Object.keys(CONTENT_TYPES)) {
      out.cefr[t] = {};
      for (const l of LEVELS) { const v = view(countKey(locale, t, l)); out.cefr[t][l] = { used: v.used_count, limit: v.limit_count, full: v.limit_count === 0 || v.full }; }
    }
  } else {
    out.locales = {};
    for (const l of Object.keys(budgets)) out.locales[l] = { tier: localeTier(l), ...view(localeKey(l)) };
    out.theoretical_max_items_per_locale = theoreticalMaxItems(cfg.QUOTAS);
    out.word_audio = view(WORD_AUDIO_KEY);
  }
  return ok(out);
}

function configView(cfg) {
  return ok({
    content_types: Object.keys(CONTENT_TYPES),
    resources: RESOURCES,
    levels: LEVELS,
    locales: LOCALES,
    learning_langs: LEARNING_LANGS,
    limits: { max_master_bytes: cfg.MAX_MASTER_BYTES, max_image_bytes: cfg.MAX_IMAGE_BYTES, max_audio_bytes: cfg.MAX_AUDIO_BYTES, max_timeline_bytes: cfg.MAX_TIMELINE_BYTES, reservation_ttl_ms: cfg.RESERVATION_TTL_MS, min_quality: MIN_QUALITY },
    image_mime: IMAGE_MIME,
    audio_mime: AUDIO_MIME,
    locale_budgets: localeBudgets(cfg),
    libraries: 'per_locale',
    paused: cfg.PAUSED,
  }, 200, { 'cache-control': 'public, max-age=3600' });
}

async function isAdmin(request, env) {
  const token = String(env.ADMIN_TOKEN || '');
  if (token.length < 24) return false;
  const got = String(request.headers.get('authorization') || '').replace(/^Bearer\s+/i, '');
  if (got.length !== token.length) return false;
  let diff = 0;
  for (let i = 0; i < token.length; i++) diff |= token.charCodeAt(i) ^ got.charCodeAt(i);
  return diff === 0;
}

async function removeObjects(env, keys) {
  const list = keys.filter(Boolean);
  for (let i = 0; i < list.length; i += 900) {
    try { await env.BUCKET.delete(list.slice(i, i + 900)); } catch (_) {}
  }
}

export async function removeMaster(env, row, now) {
  const db = env.DB;
  let freed = 0;
  const keys = [];
  const versions = [];
  for (let v = 1; v <= row.content_version; v++) versions.push(`global/masters/${row.master_lesson_id}/v${v}/content.json`);
  keys.push(...versions);
  const stmts = [db.prepare("UPDATE master_lessons SET status = 'removed', updated_at = ? WHERE master_lesson_id = ?").bind(now, row.master_lesson_id), ...freeStmts(db, row.quota_keys, row.count_key, row.size_bytes, now)];
  freed += row.size_bytes;
  const assets = await db.prepare("SELECT * FROM master_assets WHERE master_lesson_id = ? AND status = 'published'").bind(row.master_lesson_id).all();
  for (const a of assets.results || []) { stmts.push(db.prepare("UPDATE master_assets SET status = 'removed' WHERE asset_id = ?").bind(a.asset_id), ...freeStmts(db, a.quota_keys, '', a.size_bytes, now)); keys.push(a.object_key); freed += a.size_bytes; }
  const audio = await db.prepare("SELECT * FROM localized_audio WHERE master_lesson_id = ? AND status = 'published'").bind(row.master_lesson_id).all();
  for (const x of audio.results || []) { stmts.push(db.prepare("UPDATE localized_audio SET status = 'removed' WHERE audio_id = ?").bind(x.audio_id), ...freeStmts(db, x.quota_keys, '', x.size_bytes + x.timeline_bytes, now)); keys.push(x.object_key, x.timeline_key); freed += x.size_bytes + x.timeline_bytes; }
  stmts.push(db.prepare('DELETE FROM master_search WHERE master_lesson_id = ?').bind(row.master_lesson_id));
  await db.batch(stmts);
  await removeObjects(env, keys);
  return freed;
}

async function moderate(env, request, now) {
  const { body, error } = await readJson(request, 4096);
  if (error) return fail(error);
  const action = String(body.action || '');
  const tt = String(body.target_type || '');
  const tid = String(body.target_id || '');
  const note = cleanText(body.note, 300);
  const db = env.DB;
  let freed = 0, result = '';
  if (tt === 'master') {
    const row = await getMaster(env, tid);
    if (!row) return fail('not_found');
    if (action === 'hide') { await db.prepare("UPDATE master_lessons SET status = 'hidden', updated_at = ? WHERE master_lesson_id = ? AND status <> 'removed'").bind(now, tid).run(); result = 'hidden'; }
    else if (action === 'restore') { await db.prepare("UPDATE master_lessons SET status = 'published', updated_at = ? WHERE master_lesson_id = ? AND status <> 'removed'").bind(now, tid).run(); await db.prepare("UPDATE library_reports SET status = 'dismissed' WHERE master_lesson_id = ? AND status = 'open'").bind(tid).run(); result = 'published'; }
    else if (action === 'remove') { if (row.status === 'removed') return ok({ status: 'removed', bytes_freed: 0 }); freed = await removeMaster(env, row, now); await db.prepare("UPDATE library_reports SET status = 'resolved' WHERE master_lesson_id = ?").bind(tid).run(); result = 'removed'; }
    else return fail('invalid_request', { reason: 'action' });
  } else if (tt === 'asset') {
    const a = await db.prepare("SELECT * FROM master_assets WHERE asset_id = ? AND status = 'published'").bind(tid).first();
    if (!a) return fail('not_found');
    if (action !== 'remove') return fail('invalid_request', { reason: 'action' });
    await db.batch([db.prepare("UPDATE master_assets SET status = 'removed' WHERE asset_id = ?").bind(tid), db.prepare('UPDATE master_lessons SET image_count = MAX(0, image_count - 1), asset_manifest_version = asset_manifest_version + 1, updated_at = ? WHERE master_lesson_id = ?').bind(now, a.master_lesson_id), ...freeStmts(db, a.quota_keys, '', a.size_bytes, now)]);
    await removeObjects(env, [a.object_key]);
    freed = a.size_bytes; result = 'removed';
  } else if (tt === 'audio') {
    const x = await db.prepare("SELECT * FROM localized_audio WHERE audio_id = ? AND status = 'published'").bind(tid).first();
    if (!x) return fail('not_found');
    if (action !== 'remove') return fail('invalid_request', { reason: 'action' });
    await db.batch([db.prepare("UPDATE localized_audio SET status = 'removed' WHERE audio_id = ?").bind(tid), ...freeStmts(db, x.quota_keys, '', x.size_bytes + x.timeline_bytes, now)]);
    await removeObjects(env, [x.object_key, x.timeline_key]);
    freed = x.size_bytes + x.timeline_bytes; result = 'removed';
  } else if (tt === 'word_audio') {
    const x = await getWordAudio(env, tid);
    if (!x) return fail('not_found');
    if (action !== 'remove') return fail('invalid_request', { reason: 'action' });
    await db.batch([db.prepare("UPDATE word_audio SET status = 'removed' WHERE audio_key = ?").bind(tid), ...freeStmts(db, x.quota_keys, '', x.size_bytes, now)]);
    await removeObjects(env, [x.object_key]);
    freed = x.size_bytes; result = 'removed';
  } else if (tt === 'vocab') {
    const x = await db.prepare("SELECT * FROM localized_vocab WHERE vocab_id = ? AND status = 'published'").bind(tid).first();
    if (!x) return fail('not_found');
    await db.batch([db.prepare("UPDATE localized_vocab SET status = 'removed' WHERE vocab_id = ?").bind(tid), ...freeStmts(db, x.quota_keys, x.count_key, x.size_bytes, now)]);
    await removeObjects(env, [x.object_key]);
    freed = x.size_bytes; result = 'removed';
  } else return fail('invalid_request', { reason: 'target_type' });
  await db.prepare('INSERT INTO library_moderation_log (action, target_type, target_id, note, actor, bytes_freed, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)').bind(action, tt, tid, note, 'admin', freed, now).run();
  return ok({ status: result, bytes_freed: freed });
}

const SETTABLE = ['OTHER_R2_USAGE_BYTES', 'LIBRARY_BUDGET_BYTES', 'WORD_AUDIO_BUDGET_BYTES', 'SAFETY_RESERVE_BYTES', 'LOCALE_BUDGET_MAIN_BYTES', 'LOCALE_BUDGET_FULL_BYTES', 'LOCALE_BUDGET_PARTIAL_BYTES', 'D1_DAILY_WRITE_BUDGET', 'LOCALE_CAPS', 'PAUSED', 'CEFR_QUOTAS_JSON'];

async function adminSettings(env, request, now) {
  const { body, error } = await readJson(request, 16384);
  if (error) return fail(error);
  const stmts = [];
  for (const [k, v] of Object.entries(body || {})) {
    if (!SETTABLE.includes(k)) return fail('invalid_request', { reason: 'key', key: k });
    if (['LOCALE_CAPS', 'CEFR_QUOTAS_JSON'].includes(k)) {
      const text = typeof v === 'string' ? v : JSON.stringify(v);
      try { JSON.parse(text); } catch (_) { return fail('invalid_request', { reason: 'json', key: k }); }
      stmts.push(settingStmt(env.DB, k, text, now));
    } else if (k === 'PAUSED') stmts.push(settingStmt(env.DB, k, v ? '1' : '0', now));
    else {
      const n = Number(v);
      if (!Number.isFinite(n) || n < 0) return fail('invalid_request', { reason: 'number', key: k });
      stmts.push(settingStmt(env.DB, k, Math.floor(n), now));
    }
  }
  if (stmts.length) await env.DB.batch(stmts);
  const cfg = await configFor(env);
  return ok({ effective_budget_bytes: cfg.EFFECTIVE_BUDGET_BYTES, locale_budgets_bytes: sumLocaleBudgets(cfg), settings: cfg.settings });
}

async function adminUsage(env, cfg, now) {
  const q = await quotaView(env, cfg, '');
  const data = await q.json();
  const daily = await env.DB.prepare('SELECT * FROM library_daily ORDER BY day DESC LIMIT 14').all();
  const perLocale = await env.DB.prepare("SELECT source_support_lang AS locale, COUNT(*) AS n FROM master_lessons WHERE status = 'published' GROUP BY source_support_lang").all();
  const stats = await env.DB.prepare("SELECT (SELECT COUNT(*) FROM master_lessons WHERE status = 'published') AS masters, (SELECT COUNT(*) FROM master_assets WHERE status = 'published') AS images, (SELECT COUNT(*) FROM localized_audio WHERE status = 'published') AS audio, (SELECT COUNT(*) FROM localized_vocab WHERE status = 'published') AS vocab, (SELECT COUNT(*) FROM library_reservations WHERE state IN ('reserved', 'uploading', 'uploaded')) AS active_reservations, (SELECT COUNT(*) FROM library_reports WHERE status = 'open') AS open_reports").first();
  const today = (daily.results || []).find((d) => d.day === dayKey(now)) || { writes: 0 };
  const warnings = [];
  if (data.total.warn) warnings.push('r2_total_near_limit');
  for (const [l, v] of Object.entries(data.locales)) if (v.warn) warnings.push('locale_near_limit:' + l);
  if (sumLocaleBudgets(cfg) > cfg.EFFECTIVE_BUDGET_BYTES) warnings.push('locale_budgets_exceed_total');
  if (today.writes >= cfg.D1_DAILY_WRITE_BUDGET * cfg.WARN_RATIO) warnings.push('d1_writes_near_daily_budget');
  const d1 = Number(cfg.settings.d1_size_bytes) || 0;
  if (d1 >= cfg.D1_BUDGET_BYTES * cfg.WARN_RATIO) warnings.push('d1_size_near_budget');
  return ok({
    ...data, stats, daily: daily.results || [], lessons_per_locale: perLocale.results || [], d1_size_bytes: d1, d1_budget_bytes: cfg.D1_BUDGET_BYTES,
    r2_measured_bytes: Number(cfg.settings.r2_measured_bytes) || null, r2_drift_bytes: Number(cfg.settings.r2_drift_bytes) || 0,
    free_plan: { r2_storage_bytes: cfg.FREE_PLAN_R2_BYTES, r2_class_a_month: 1000000, r2_class_b_month: 10000000, d1_rows_read_day: 5000000, d1_rows_written_day: 100000, d1_db_bytes: 500000000, workers_requests_day: 100000, workers_cpu_ms: 10 },
    warnings,
  });
}

async function adminReports(env, url) {
  const st = url.searchParams.get('status') || 'open';
  const r = await env.DB.prepare('SELECT * FROM library_reports WHERE status = ? ORDER BY created_at DESC LIMIT 100').bind(st).all();
  return ok({ reports: r.results || [] });
}

export async function handle(request, env, now = Date.now(), ctx = null) {
  if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, '') || '/';
  if (path === '/' || path === '/health') return ok({ service: 'eat-community-library', db: !!env.DB, bucket: !!env.BUCKET, salt: !!env.INSTALL_SALT, admin: String(env.ADMIN_TOKEN || '').length >= 24 });
  if (!env.DB || !env.BUCKET) return fail('server_error', { reason: 'bindings' });
  const cfg = await configFor(env);
  const who = await identity(request, env);
  const seg = path.split('/').filter(Boolean).map(decodeURIComponent);
  const m = request.method;
  if (seg[0] === 'v1' && seg[1] === 'admin') {
    if (!(await isAdmin(request, env))) return fail('forbidden');
    if (m === 'GET' && seg[2] === 'usage') return adminUsage(env, cfg, now);
    if (m === 'GET' && seg[2] === 'reports') return adminReports(env, url);
    if (m === 'POST' && seg[2] === 'settings') return adminSettings(env, request, now);
    if (m === 'POST' && seg[2] === 'moderate') return moderate(env, request, now);
    if (m === 'POST' && seg[2] === 'reconcile') return ok(await reconcile(env, now, { force: true }));
    return fail('not_found');
  }
  if (seg[0] !== 'v1' || seg[1] !== 'library') return fail('not_found');
  const s = seg.slice(2);
  if (m === 'GET' && s[0] === 'config' && s.length === 1) return configView(cfg);
  if (m === 'GET' && s[0] === 'quota' && s.length === 1) return quotaView(env, cfg, isLocale(url.searchParams.get('locale') || '') ? url.searchParams.get('locale') : '');
  if (m === 'POST' && s[0] === 'report' && s.length === 1) return report(env, request, cfg, who, now);
  if (s[0] === 'upload' && s[1]) {
    if (m === 'PUT' && s.length === 2) return upload(env, request, cfg, who, now, s[1]);
    if (m === 'POST' && s[2] === 'cancel') return cancelUpload(env, cfg, who, now, s[1]);
  }
  if (m === 'GET' && s[0] === 'blob' && s.length === 3) return blob(env, request, s[1], s[2]);
  if (s[0] === 'wordaudio' && s.length === 1 && m === 'GET') return topicAudioIndex(env);
  if (s[0] === 'wordaudio' && s[1]) {
    if (m === 'GET' && s.length === 2) return wordAudioDetail(env, s[1]);
    if (m === 'POST' && s[2] === 'reserve' && s.length === 3) return idempotent(env, request, who, 'word_audio_reserve', now, () => reserveWordAudio(env, request, cfg, who, now, s[1]));
    if (m === 'POST' && s[2] === 'publish' && s.length === 3) return idempotent(env, request, who, 'word_audio', now, () => publishWordAudio(env, request, cfg, who, now, s[1]));
    return fail('not_found');
  }
  if (s[0] === 'master') {
    if (m === 'POST' && s[1] === 'publish' && s.length === 2) return idempotent(env, request, who, 'master', now, () => publishMaster(env, request, cfg, who, now));
    if (m === 'GET' && s[1] === 'search' && s.length === 2) return search(env, url, cfg);
    const id = s[1] || '';
    if (m === 'GET' && s.length === 2) return masterDetail(env, id);
    if (m === 'GET' && s[2] === 'manifest') return manifest(env, request, url, id);
    if (m === 'GET' && s[2] === 'assets') { const row = await getMaster(env, id); if (!visible(row)) return fail('not_found'); const mf = await manifestFor(env, row, ''); return ok({ assets: mf.assets, asset_manifest_version: row.asset_manifest_version }); }
    if (m === 'POST' && s[2] === 'assets' && s[3] === 'reserve') return idempotent(env, request, who, 'asset_reserve', now, () => reserveAsset(env, request, cfg, who, now, id));
    if (m === 'POST' && s[2] === 'assets' && s[3] === 'contribute') return idempotent(env, request, who, 'asset', now, () => contributeAsset(env, request, cfg, who, now, id));
    if (m === 'POST' && s[2] === 'download') return download(env, cfg, who, now, id);
    if (m === 'POST' && s[2] === 'revise') return idempotent(env, request, who, 'revise', now, () => reviseMaster(env, request, cfg, who, now, id));
    return fail('not_found');
  }
  const locale = s[0];
  if (!isLocale(locale)) return fail('invalid_locale');
  if (m === 'GET' && s[1] === 'quota' && s.length === 2) return quotaView(env, cfg, locale);
  if (m === 'POST' && s[1] === 'random' && s.length === 2) return randomPick(env, request, cfg, locale);
  if (s[1] === 'vocab' && s.length === 2) {
    if (m === 'GET') return getVocab(env, url, locale);
    if (m === 'POST') return idempotent(env, request, who, 'vocab', now, () => publishVocab(env, request, cfg, who, now, locale));
  }
  if (s[1] === 'lessons' && s[2]) {
    const id = s[2];
    if (m === 'GET' && s.length === 3) return localeLesson(env, request, url, locale, id);
    if (s[3] === 'audio') {
      if (m === 'GET' && s.length === 4) return listAudio(env, locale, id);
      if (m === 'POST' && s[4] === 'reserve') return idempotent(env, request, who, 'audio_reserve', now, () => reserveAudio(env, request, cfg, who, now, locale, id));
      if (m === 'POST' && s[4] === 'publish') return idempotent(env, request, who, 'audio', now, () => publishAudio(env, request, cfg, who, now, locale, id));
    }
  }
  return fail('not_found');
}

export default {
  async fetch(request, env, ctx) {
    try {
      return await handle(request, env, Date.now(), ctx);
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (/D1_ERROR|daily|limit exceeded/i.test(msg)) return fail('daily_limit', { reason: 'd1' });
      return fail('server_error');
    }
  },
  async scheduled(event, env, ctx) {
    ctx.waitUntil(reconcile(env, Date.now(), {}).catch(() => null));
  },
};
