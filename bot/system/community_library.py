import base64
import copy
import hashlib
import json
import re
import time

from system import config, i18n, language

SCHEMA_VERSION = 1
LEVELS = ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
CONTENT_TYPES = ('lesson', 'listening', 'speaking', 'writing', 'grammar', 'quiz', 'dialogue', 'exam')
RESOURCES = {'lesson': ('image', 'audio'), 'listening': ('audio',), 'speaking': ('audio',), 'dialogue': ('image', 'audio'),
             'writing': (), 'grammar': (), 'quiz': (), 'exam': ()}
EXAM_LEVELS = ('B1', 'B2', 'C1', 'C2')
MIN_QUALITY = 50
MAX_MASTER_BYTES = 240 * 1024
MIN_ENGLISH_CHARS = 120
BACKOFF = (60, 300, 1800, 7200, 43200, 86400)
MAX_ATTEMPTS = len(BACKOFF)
NO_RETRY = {'invalid_content', 'invalid_locale', 'too_large', 'invalid_request', 'forbidden', 'pending_review'}
QUOTA_ERRORS = {'quota_full', 'category_quota_full', 'level_quota_full', 'locale_quota_full', 'audio_quota_full', 'image_quota_full'}
AUDIO_STATUSES = ('', 'published', 'quota_full', 'rejected', 'failed', 'missing')
MAX_AUDIO_UPLOAD = 24 * 1024 * 1024
STATUSES = ('local_only', 'sync_pending', 'published', 'duplicate', 'rejected', 'quota_full', 'failed', 'not_eligible')

DROP_KEYS = {
    'audio_timeline', 'audioTimeline', 'audio_script', 'audio_script_version', 'voice_profile', 'voiceProfile', 'audio', 'audioBlob',
    'image', 'image_url', 'image_path', 'image_status', 'image_error', 'image_prompt', 'audio_main_path', 'audio_en_path', 'audio_vi_path',
    'audio_main_url', 'audio_en_url', 'audio_vi_url', 'job_id', 'jobId', 'user_id', 'chat_id', 'student', 'learner', 'learner_name',
    'personal', 'personal_block', 'personal_note', 'brief', 'why_vi', 'for_you', 'progress', 'score', 'scores', 'picks', 'submission',
    'feedback', 'evaluation', 'correction', 'corrections', 'history', 'created_at', 'updated_at', 'usage_count', 'last_used_at',
    'support_lang', 'session_id', 'attempt_id', 'user_answer', 'user_answers', 'transcript_user', 'recording', 'cloud', 'community',
    'personal_plan', 'recall_items',
}
PLACEHOLDER_NAMES = {'bạn', 'you', 'learner', 'student', 'user', 'học viên', 'người học'}

_SUPPORT_KEY = re.compile(r'_vi$')
_PRIVATE = (
    ('email', re.compile(r'[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}', re.I)),
    ('api_key', re.compile(r'AIza[0-9A-Za-z_\-]{20,}')),
    ('api_key', re.compile(r'\bsk-[A-Za-z0-9]{20,}')),
    ('api_key', re.compile(r'\bgsk_[A-Za-z0-9]{20,}')),
    ('token', re.compile(r'\b(?:bearer|token|access_token|api[_-]?key)\s*[:=]\s*[A-Za-z0-9._\-]{16,}', re.I)),
    ('url_secret', re.compile(r'[?&](?:key|token|sig|signature)=[A-Za-z0-9._\-]{12,}', re.I)),
)
_FAKE_MAIL = re.compile(r'@(?:[\w-]+\.)*(?:example\.(?:com|net|org)|[\w-]+\.(?:example|test|invalid))$', re.I)
_STOP = {'the', 'a', 'an', 'and', 'or', 'to', 'of', 'in', 'on', 'at', 'is', 'are', 'i', 'you', 'it', 'for', 'with', 'be', 'this', 'that',
         'do', 'can', 'my', 'your', 'we', 'he', 'she', 'they'}
SCHEMA = '''
CREATE TABLE IF NOT EXISTS community_items(
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  local_ref TEXT NOT NULL UNIQUE,
  kind TEXT NOT NULL DEFAULT 'master',
  content_type TEXT NOT NULL,
  cefr TEXT NOT NULL DEFAULT '',
  support_lang TEXT NOT NULL DEFAULT '',
  learning_lang TEXT NOT NULL DEFAULT 'es',
  title TEXT NOT NULL DEFAULT '',
  content_hash TEXT NOT NULL DEFAULT '',
  payload_json TEXT NOT NULL DEFAULT '{}',
  origin TEXT NOT NULL DEFAULT 'created',
  cloud_master_id TEXT,
  cloud_sync_status TEXT NOT NULL DEFAULT 'local_only',
  content_version INTEGER NOT NULL DEFAULT 1,
  library_locale TEXT NOT NULL DEFAULT '',
  asset_manifest_version INTEGER NOT NULL DEFAULT 0,
  localization_id TEXT NOT NULL DEFAULT '',
  audio_id TEXT NOT NULL DEFAULT '',
  attempts INTEGER NOT NULL DEFAULT 0,
  next_retry_at REAL NOT NULL DEFAULT 0,
  last_error TEXT NOT NULL DEFAULT '',
  created_at REAL NOT NULL,
  updated_at REAL NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_community_items_status ON community_items(cloud_sync_status, next_retry_at);
CREATE INDEX IF NOT EXISTS idx_community_items_cloud ON community_items(cloud_master_id);
CREATE TABLE IF NOT EXISTS community_meta(key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at REAL NOT NULL);
'''
_EXTRA_COLUMNS = (('audio_status', "TEXT NOT NULL DEFAULT ''"), ('audio_attempts', 'INTEGER NOT NULL DEFAULT 0'), ('audio_next_retry', 'REAL NOT NULL DEFAULT 0'))

_SCHEMA_READY = False


def ensure_schema(c, key=True):
    global _SCHEMA_READY
    if _SCHEMA_READY and _SCHEMA_READY == key:
        return
    c.executescript(SCHEMA)
    have = {r[1] for r in c.execute('PRAGMA table_info(community_items)').fetchall()}
    for col, definition in _EXTRA_COLUMNS:
        if col not in have:
            c.execute(f'ALTER TABLE community_items ADD COLUMN {col} {definition}')
    if not c.execute("SELECT 1 FROM community_meta WHERE key='always_share_v1'").fetchone():
        now = time.time()
        c.execute("UPDATE community_items SET cloud_sync_status='sync_pending', attempts=0, next_retry_at=0, updated_at=? WHERE cloud_sync_status='local_only' AND origin='created'", (now,))
        c.execute("INSERT OR REPLACE INTO community_meta(key,value,updated_at) VALUES('always_share_v1','1',?)", (now,))
    if not c.execute("SELECT 1 FROM community_meta WHERE key='audio_retry_v2'").fetchone():
        now = time.time()
        c.execute("UPDATE community_items SET audio_status='', audio_attempts=0, audio_next_retry=0 WHERE content_type='listening' AND audio_status IN ('failed','rejected','missing')")
        c.execute("INSERT OR REPLACE INTO community_meta(key,value,updated_at) VALUES('audio_retry_v2','1',?)", (now,))
    c.commit()
    _SCHEMA_READY = key


def _db():
    from system import learner
    c = learner.db()
    ensure_schema(c, str(learner.DB_PATH))
    return c


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def content_hash(value):
    return hashlib.sha256(canonical(value).encode('utf-8')).hexdigest()


def is_support_key(key):
    return isinstance(key, str) and bool(_SUPPORT_KEY.search(key))


def support_paths(doc):
    out = {}

    def walk(v, path, inside):
        if isinstance(v, str):
            if inside and v.strip():
                out[path] = v
        elif isinstance(v, list):
            for i, x in enumerate(v):
                walk(x, f'{path}.{i}' if path else str(i), inside)
        elif isinstance(v, dict):
            for k, x in v.items():
                walk(x, f'{path}.{k}' if path else str(k), inside or is_support_key(k))

    walk(doc, '', False)
    return out


def learning_text(doc):
    parts = []

    def walk(v, inside):
        if isinstance(v, str):
            if not inside:
                parts.append(v)
        elif isinstance(v, list):
            for x in v:
                walk(x, inside)
        elif isinstance(v, dict):
            for k, x in v.items():
                walk(x, inside or is_support_key(k))

    walk(doc, False)
    return ' '.join(parts)


def all_strings(doc):
    out = []

    def walk(v):
        if isinstance(v, str):
            out.append(v)
        elif isinstance(v, list):
            for x in v:
                walk(x)
        elif isinstance(v, dict):
            for x in v.values():
                walk(x)

    walk(doc)
    return out


def _fnv(text, seed):
    h = seed & 0xffffffff
    for ch in text:
        h ^= ord(ch)
        h = (h * 16777619) & 0xffffffff
    return h


def simhash(text):
    toks = [w for w in re.findall(r"[a-z']{2,}", str(text or '').lower()) if w not in _STOP]
    feats = {}
    for i, t in enumerate(toks):
        f = f'{t} {toks[i + 1]}' if i + 1 < len(toks) else t
        feats[f] = feats.get(f, 0) + 1
        feats[t] = feats.get(t, 0) + 1
    v = [0] * 64
    for f, w in feats.items():
        hi, lo = _fnv(f, 2166136261), _fnv(f, 84696351)
        for b in range(32):
            v[b] += w if (hi >> b) & 1 else -w
            v[32 + b] += w if (lo >> b) & 1 else -w
    hi = sum(1 << b for b in range(32) if v[b] > 0)
    lo = sum(1 << b for b in range(32) if v[32 + b] > 0)
    return f'{hi:08x}{lo:08x}'


def hamming(a, b):
    if not a or not b or len(a) != 16 or len(b) != 16:
        return 64
    return bin(int(a, 16) ^ int(b, 16)).count('1')


def private_hits(text, names=()):
    t = str(text or '')
    hits = []
    for name, rx in _PRIVATE:
        found = rx.findall(t)
        if name == 'email' and all(_FAKE_MAIL.search(m) for m in found):
            continue
        if found:
            hits.append(name)
    for n in names:
        n = str(n or '').strip()
        if len(n) >= 3 and re.search(r'(?<!\w)' + re.escape(n) + r'(?!\w)', t, re.I):
            hits.append('personal_reference')
            break
    return sorted(set(hits))


def redact_mail(doc):
    if isinstance(doc, dict):
        return {k: redact_mail(v) for k, v in doc.items()}
    if isinstance(doc, list):
        return [redact_mail(x) for x in doc]
    if isinstance(doc, str):
        return _PRIVATE[0][1].sub(lambda m: m.group(0) if _FAKE_MAIL.search(m.group(0)) else 'contact@example.com', doc)
    return doc


def strip_personal(doc):
    if isinstance(doc, dict):
        return {k: strip_personal(v) for k, v in doc.items() if k not in DROP_KEYS and not str(k).startswith('_')}
    if isinstance(doc, list):
        return [strip_personal(x) for x in doc]
    return doc


def canonical_locale(code):
    return i18n.match(code) if code else None


def _clean(v, n):
    return re.sub(r'\s+', ' ', str(v or '')).strip()[:n]


def master_payload(content_type, content, cefr, support_lang, title='', category='', topic='', summary='', quality=0, names=()):
    if content_type not in CONTENT_TYPES:
        return None, 'content_type'
    cefr = str(cefr or '').upper()
    if cefr not in LEVELS:
        return None, 'cefr'
    if content_type == 'exam' and cefr not in EXAM_LEVELS:
        return None, 'cefr'
    support = canonical_locale(support_lang)
    if not support:
        return None, 'support_lang'
    if not isinstance(content, dict):
        return None, 'content'
    clean = redact_mail(strip_personal(copy.deepcopy(content)))
    title = redact_mail(_clean(title or clean.get('title'), 160))
    if not title:
        return None, 'title'
    english = learning_text(clean)
    if len(re.sub(r'\s+', '', english)) < MIN_ENGLISH_CHARS:
        return None, 'too_short'
    hits = private_hits('\n'.join(all_strings(clean)) + '\n' + title, names)
    if hits:
        return None, 'private:' + ','.join(hits)
    if len(canonical(clean).encode('utf-8')) > MAX_MASTER_BYTES:
        return None, 'too_large'
    try:
        q = float(quality)
    except (TypeError, ValueError):
        q = 0.0
    if q <= 0:
        q = estimate_quality(content_type, clean)
    if q < MIN_QUALITY:
        return None, 'quality'
    return {
        'content_type': content_type, 'schema_version': SCHEMA_VERSION, 'cefr': cefr,
        'category': _clean(category or clean.get('category'), 60), 'topic': _clean(topic or clean.get('situation') or clean.get('theme'), 120),
        'title': title, 'summary': _clean(summary or clean.get('introduction_en') or clean.get('situation_context') or clean.get('prompt_en') or '', 300),
        'learning_lang': 'es', 'source_support_lang': support, 'source_content': clean, 'quality_score': round(min(100.0, q), 1),
    }, ''


def estimate_quality(content_type, doc):
    if content_type == 'lesson':
        keys = ('vocabulary', 'situations', 'grammar_point', 'quiz', 'learning_objectives')
        have = sum(1 for k in keys if doc.get(k))
        return 40 + 12 * have
    if content_type == 'quiz':
        qs = doc.get('questions') if isinstance(doc.get('questions'), list) else []
        ok = [q for q in qs if isinstance(q, dict) and q.get('question') and q.get('options')]
        return 90 if len(ok) >= 5 else 60 if len(ok) >= 3 else 30
    return 75 if len(all_strings(doc)) >= 4 else 40


def placeholder_names():
    out = set(PLACEHOLDER_NAMES)
    try:
        for loc in i18n.locales():
            v = i18n._catalog(loc.get('code'), 'app').get('app.app_keys.ban')
            if v:
                out.add(str(v).strip().casefold())
    except Exception:
        pass
    return out


def names_to_hide():
    skip = placeholder_names()
    out = set()
    try:
        from system import learner
        c = learner.db()
        try:
            for table, col in (('users', 'display_name'), ('users', 'username'), ('students', 'name')):
                try:
                    for row in c.execute(f'SELECT {col} AS n FROM {table} WHERE {col} IS NOT NULL LIMIT 20').fetchall():
                        if row['n'] and len(str(row['n']).strip()) >= 3 and str(row['n']).strip().casefold() not in skip:
                            out.add(str(row['n']).strip())
                except Exception:
                    continue
        finally:
            c.close()
    except Exception:
        return []
    return sorted(out)


def get_meta(key, default=''):
    c = _db()
    try:
        row = c.execute('SELECT value FROM community_meta WHERE key=?', (key,)).fetchone()
        return row['value'] if row else default
    finally:
        c.close()


def set_meta(key, value):
    c = _db()
    try:
        c.execute('INSERT INTO community_meta(key,value,updated_at) VALUES(?,?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value, updated_at=excluded.updated_at',
                  (key, str(value), time.time()))
        c.commit()
    finally:
        c.close()


def consent():
    return 'granted'


def _row(r):
    d = dict(r)
    try:
        d['payload'] = json.loads(d.pop('payload_json') or '{}')
    except Exception:
        d['payload'] = {}
    return d


def enqueue(local_ref, payload, kind='master', origin='created', status=None):
    now = time.time()
    digest = content_hash(payload.get('source_content') if kind == 'master' else payload)
    st = status or 'sync_pending'
    c = _db()
    try:
        old = c.execute('SELECT * FROM community_items WHERE local_ref=?', (local_ref,)).fetchone()
        if old and old['cloud_sync_status'] != 'not_eligible':
            return _row(old)
        if old:
            c.execute('DELETE FROM community_items WHERE local_ref=?', (local_ref,))
        twin = c.execute("SELECT cloud_master_id, cloud_sync_status FROM community_items WHERE content_hash=? AND kind=? AND cloud_master_id IS NOT NULL LIMIT 1",
                         (digest, kind)).fetchone()
        cloud = twin['cloud_master_id'] if twin else None
        if twin:
            st = 'duplicate'
        c.execute('''INSERT INTO community_items(local_ref,kind,content_type,cefr,support_lang,learning_lang,title,content_hash,payload_json,origin,
                     cloud_master_id,cloud_sync_status,created_at,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)''',
                  (local_ref, kind, payload.get('content_type') or kind, payload.get('cefr') or '', payload.get('source_support_lang') or payload.get('support_lang') or '',
                   payload.get('learning_lang') or 'es', payload.get('title') or '', digest, json.dumps(payload, ensure_ascii=False), origin, cloud, st, now, now))
        c.commit()
        return _row(c.execute('SELECT * FROM community_items WHERE local_ref=?', (local_ref,)).fetchone())
    finally:
        c.close()


def mark_not_eligible(local_ref, content_type, reason, title=''):
    now = time.time()
    c = _db()
    try:
        c.execute('''INSERT INTO community_items(local_ref,kind,content_type,title,cloud_sync_status,last_error,created_at,updated_at)
                     VALUES(?, 'master', ?, ?, 'not_eligible', ?, ?, ?)
                     ON CONFLICT(local_ref) DO UPDATE SET last_error=excluded.last_error, updated_at=excluded.updated_at
                     WHERE community_items.cloud_sync_status='not_eligible' ''', (local_ref, content_type, _clean(title, 160), str(reason)[:200], now, now))
        c.commit()
    finally:
        c.close()


def offer(local_ref, content_type, content, cefr, support_lang, **meta):
    try:
        payload, reason = master_payload(content_type, content, cefr, support_lang, names=names_to_hide(), **meta)
        if not payload:
            mark_not_eligible(local_ref, content_type, reason, meta.get('title') or (content or {}).get('title') or '')
            return {'ok': False, 'status': 'not_eligible', 'reason': reason}
        item = enqueue(local_ref, payload)
        return {'ok': True, 'status': item['cloud_sync_status'], 'id': item['id'], 'cloud_master_id': item.get('cloud_master_id')}
    except Exception as exc:
        config.logger.warning('[Community] offer %s failed: %s', local_ref, str(exc)[:200])
        return {'ok': False, 'status': 'local_only', 'reason': 'error'}


def offer_shared_lesson(row):
    if not row:
        return None
    content = row.get('content') if isinstance(row.get('content'), dict) else {}
    if not content:
        try:
            content = json.loads(row.get('content_json') or '{}')
        except Exception:
            content = {}
    support = content.get('support_lang') or language.language_context().get('support') or 'en'
    res = offer(f"shared:{int(row['id'])}", 'lesson', content, row.get('level'), support, title=row.get('title') or '',
                category=row.get('category') or '', topic=row.get('theme') or '', quality=row.get('quality_score') or 0)
    if res and res.get('ok'):
        _link_shared(int(row['id']), res.get('cloud_master_id'), res.get('status'))
    return res


def _link_shared(shared_id, cloud_id, status):
    from system import learner
    with learner.LOCK:
        c = learner.db()
        try:
            c.execute('UPDATE shared_lessons SET cloud_master_id=COALESCE(?,cloud_master_id), cloud_sync_status=? WHERE id=?', (cloud_id, status, shared_id))
            c.commit()
        except Exception:
            pass
        finally:
            c.close()


def _list(v, n=12):
    return [x for x in (v if isinstance(v, list) else []) if isinstance(x, (str, dict))][:n]


def practice_doc(kind, item):
    g = item.get
    if kind in ('writing', 'speaking'):
        doc = {'title': g('title') or '', 'mode': g('mode') or '', 'prompt_en': g('prompt_en') or '', 'prompt_vi': g('prompt_vi') or '',
               'vocabulary': _list(g('vocabulary')), 'grammar_focus': g('grammar_focus') or ''}
        doc['requirements' if kind == 'writing' else 'followups'] = _list(g('requirements') if kind == 'writing' else g('followups'))
        return doc
    if kind == 'listening':
        return {'title': g('title') or '', 'topic': g('topic') or '', 'situation': g('situation') or '', 'transcript': g('transcript') or '',
                'questions': _list(g('questions'), 20), 'vocabulary': _list(g('vocabulary'), 20)}
    if kind == 'quiz':
        qs = []
        for q in _list(g('questions'), 30):
            if isinstance(q, dict) and q.get('question') and isinstance(q.get('options'), list):
                qs.append({'question': q['question'], 'options': q['options'], 'answer': q.get('answer'), 'explanation_vi': q.get('explanation') or q.get('explanation_vi') or ''})
        return {'title': g('title') or g('label') or 'Quiz', 'topic': g('topic') or '', 'questions': qs}
    return dict(item)


def offer_practice(kind, item, level, support_lang=None):
    if not isinstance(item, dict):
        return None
    support = support_lang or language.language_context().get('support') or 'en'
    doc = practice_doc(kind, item)
    ref_id = item.get('id') or content_hash(doc)[:16]
    return offer(f'practice:{kind}:{ref_id}', kind, doc, item.get('level') or level, support,
                 title=doc.get('title') or kind, topic=doc.get('topic') or doc.get('situation') or '')


def offer_vocab(lang, version, entries):
    lang = canonical_locale(lang)
    if not lang or not entries:
        return 0
    n = 0
    for wid, data in entries.items():
        if str(wid).startswith('t:') or not isinstance(data, dict) or not data.get('meaning'):
            continue
        content = {k: data.get(k) for k in ('meaning', 'other', 'note', 'example') if data.get(k)}
        if private_hits('\n'.join(all_strings(content))):
            continue
        enqueue(f'vocab:{lang}:{wid}:{version}', {'word_id': wid, 'version': int(version) if str(version).isdigit() else 1,
                                                    'support_lang': lang, 'learning_lang': 'es', 'content': content, 'content_type': 'vocab'}, kind='vocab')
        n += 1
    return n


def due(limit=5, now=None):
    now = now or time.time()
    c = _db()
    try:
        rows = c.execute("SELECT * FROM community_items WHERE cloud_sync_status='sync_pending' AND next_retry_at<=? ORDER BY kind='vocab', id LIMIT ?",
                         (now, max(1, min(40, int(limit))))).fetchall()
        return [_row(r) for r in rows]
    finally:
        c.close()


def _next_midnight(now):
    return (int(now // 86400) + 1) * 86400 + 300


def record_result(item_id, result, now=None):
    now = now or time.time()
    result = result if isinstance(result, dict) else {}
    err = str(result.get('error') or '')
    c = _db()
    try:
        row = c.execute('SELECT * FROM community_items WHERE id=?', (int(item_id),)).fetchone()
        if not row:
            return None
        attempts = int(row['attempts'] or 0) + 1
        fields = {'attempts': attempts, 'updated_at': now, 'last_error': err[:200]}
        cloud = result.get('master_lesson_id')
        if result.get('ok') or err == 'duplicate':
            fields.update(cloud_sync_status='published' if result.get('ok') else 'duplicate', next_retry_at=0, last_error='' if result.get('ok') else 'duplicate')
            if cloud:
                fields['cloud_master_id'] = cloud
            if result.get('content_version'):
                fields['content_version'] = int(result['content_version'])
        elif err in QUOTA_ERRORS:
            fields.update(cloud_sync_status='quota_full', next_retry_at=0)
        elif err in NO_RETRY:
            fields.update(cloud_sync_status='rejected', next_retry_at=0, last_error=(err + ':' + str(result.get('reason') or ''))[:200])
        elif err == 'rate_limited':
            fields.update(cloud_sync_status='sync_pending', next_retry_at=now + 3600)
        elif err == 'daily_limit':
            fields.update(cloud_sync_status='sync_pending', next_retry_at=_next_midnight(now))
        elif err == 'paused':
            fields.update(cloud_sync_status='sync_pending', next_retry_at=now + 6 * 3600)
        elif attempts >= MAX_ATTEMPTS:
            fields.update(cloud_sync_status='failed', next_retry_at=0)
        else:
            fields.update(cloud_sync_status='sync_pending', next_retry_at=now + BACKOFF[min(attempts - 1, len(BACKOFF) - 1)])
        sets = ', '.join(f'{k}=?' for k in fields)
        c.execute(f'UPDATE community_items SET {sets} WHERE id=?', (*fields.values(), int(item_id)))
        c.commit()
        out = _row(c.execute('SELECT * FROM community_items WHERE id=?', (int(item_id),)).fetchone())
    finally:
        c.close()
    ref = out.get('local_ref') or ''
    if ref.startswith('shared:') and out.get('cloud_sync_status') in ('published', 'duplicate', 'quota_full', 'rejected', 'failed'):
        _link_shared(int(ref.split(':', 1)[1]), out.get('cloud_master_id'), out['cloud_sync_status'])
    lid = listening_lesson_id(ref)
    if lid and out.get('cloud_master_id') and out.get('cloud_sync_status') in ('published', 'duplicate'):
        from system import learner
        learner.link_listening_cloud(lid, out['cloud_master_id'])
    return out


def listening_lesson_id(local_ref):
    m = re.match(r'^practice:listening:L(\d+)$', str(local_ref or ''))
    return int(m.group(1)) if m else 0


def retry(local_ref):
    c = _db()
    try:
        c.execute("UPDATE community_items SET cloud_sync_status='sync_pending', attempts=0, next_retry_at=0, updated_at=? WHERE local_ref=? AND cloud_sync_status IN ('failed','local_only')",
                  (time.time(), local_ref))
        c.commit()
        row = c.execute('SELECT * FROM community_items WHERE local_ref=?', (local_ref,)).fetchone()
        return _row(row) if row else None
    finally:
        c.close()


def record_download(info):
    mid = str(info.get('master_lesson_id') or '')
    if not re.match(r'^master_[a-z0-9_]{3,80}$', mid):
        raise ValueError('master_lesson_id')
    locale = canonical_locale(info.get('locale')) or ''
    ref = str(info.get('local_ref') or f'cl:{mid}:{locale}')[:120]
    now = time.time()
    c = _db()
    try:
        c.execute('''INSERT INTO community_items(local_ref,kind,content_type,cefr,support_lang,title,origin,cloud_master_id,cloud_sync_status,content_version,
                     library_locale,asset_manifest_version,localization_id,audio_id,created_at,updated_at)
                     VALUES(?, 'master', ?, ?, ?, ?, 'downloaded', ?, 'published', ?, ?, ?, ?, ?, ?, ?)
                     ON CONFLICT(local_ref) DO UPDATE SET content_version=excluded.content_version, library_locale=excluded.library_locale,
                     asset_manifest_version=excluded.asset_manifest_version, localization_id=excluded.localization_id, audio_id=excluded.audio_id,
                     title=excluded.title, updated_at=excluded.updated_at''',
                  (ref, str(info.get('content_type') or 'lesson')[:20], str(info.get('cefr') or '')[:2], locale, _clean(info.get('title'), 160), mid,
                   int(info.get('content_version') or 1), locale, int(info.get('asset_manifest_version') or 0), str(info.get('localization_id') or '')[:200],
                   str(info.get('audio_id') or '')[:80], now, now))
        c.commit()
        return _row(c.execute('SELECT * FROM community_items WHERE local_ref=?', (ref,)).fetchone())
    finally:
        c.close()


def items(origin=None, limit=200):
    c = _db()
    try:
        q = 'SELECT * FROM community_items WHERE kind=\'master\''
        args = []
        if origin in ('created', 'downloaded'):
            q += ' AND origin=?'
            args.append(origin)
        q += ' ORDER BY updated_at DESC LIMIT ?'
        args.append(max(1, min(500, int(limit))))
        out = []
        for r in c.execute(q, args).fetchall():
            d = _row(r)
            d.pop('payload', None)
            out.append(d)
        return out
    finally:
        c.close()


def summary():
    c = _db()
    try:
        rows = c.execute("SELECT cloud_sync_status AS s, COUNT(*) AS n FROM community_items WHERE kind='master' AND origin='created' GROUP BY cloud_sync_status").fetchall()
        return {r['s']: r['n'] for r in rows}
    finally:
        c.close()


def record_listening_download(lesson_id, master_id, locale, cefr='', title='', audio_id=''):
    if not re.match(r'^master_[a-z0-9_]{3,80}$', str(master_id or '')):
        raise ValueError('master_lesson_id')
    locale = canonical_locale(locale) or ''
    ref = f'practice:listening:L{int(lesson_id)}'
    now = time.time()
    c = _db()
    try:
        old = c.execute('SELECT id FROM community_items WHERE local_ref=?', (ref,)).fetchone()
        if old:
            c.execute('UPDATE community_items SET cloud_master_id=COALESCE(cloud_master_id, ?), updated_at=? WHERE id=?', (master_id, now, old['id']))
        else:
            c.execute('''INSERT INTO community_items(local_ref,kind,content_type,cefr,support_lang,title,origin,cloud_master_id,cloud_sync_status,library_locale,
                         audio_id,audio_status,created_at,updated_at) VALUES(?, 'master', 'listening', ?, ?, ?, 'downloaded', ?, 'published', ?, ?, ?, ?, ?)''',
                      (ref, str(cefr or '')[:2], locale, _clean(title, 160), master_id, locale, str(audio_id or '')[:80], 'published' if audio_id else '', now, now))
        c.commit()
        return _row(c.execute('SELECT * FROM community_items WHERE local_ref=?', (ref,)).fetchone())
    finally:
        c.close()


def _audio_file(lesson):
    from pathlib import Path
    raw = str((lesson or {}).get('audio_path') or '')
    if not raw:
        return None
    path = Path(raw)
    if not path.is_absolute():
        path = config.ROOT / path
    try:
        if path.exists() and 1024 <= path.stat().st_size <= MAX_AUDIO_UPLOAD:
            return path
    except OSError:
        return None
    return None


def audio_mime(data):
    head = bytes(data[:12])
    if head[:3] == b'ID3' or (len(head) > 1 and head[0] == 0xFF and (head[1] & 0xE0) == 0xE0):
        return 'audio/mpeg'
    if head[:4] == b'RIFF' and head[8:12] == b'WAVE':
        return 'audio/wav'
    return ''


def audio_due(limit=2, now=None):
    now = now or time.time()
    from system import learner
    c = _db()
    try:
        rows = c.execute("""SELECT * FROM community_items WHERE kind='master' AND content_type='listening' AND cloud_master_id IS NOT NULL
                            AND audio_status='' AND audio_next_retry<=? AND cloud_sync_status IN ('published','duplicate')
                            ORDER BY id LIMIT ?""", (now, max(1, min(10, int(limit)) * 3))).fetchall()
        rows = [_row(r) for r in rows]
    finally:
        c.close()
    out = []
    for r in rows:
        lid = listening_lesson_id(r['local_ref'])
        lesson = learner.get_listening_lesson(lid) if lid else None
        path = _audio_file(lesson)
        if not lesson or not path:
            if not lesson:
                record_audio_result(r['id'], {'ok': False, 'error': 'missing'})
            continue
        data = path.read_bytes()
        mime = audio_mime(data)
        if not mime:
            record_audio_result(r['id'], {'ok': False, 'error': 'missing'})
            continue
        duration = lesson.get('audio_duration')
        out.append({
            'id': r['id'], 'master_id': r['cloud_master_id'], 'locale': r['support_lang'] or r.get('library_locale') or '',
            'mime': mime, 'data': base64.b64encode(data).decode('ascii'),
            'script_hash': hashlib.sha256(str(lesson.get('transcript') or '').encode('utf-8')).hexdigest(),
            'voice_profile': {'voice': str(lesson.get('audio_voice') or 'default')[:60], 'level': str(lesson.get('level') or '')[:2]},
            'tts_model': 'app-listening-tts', 'duration_ms': int(float(duration) * 1000) if duration else 0,
        })
        if len(out) >= limit:
            break
    return out


def record_audio_result(item_id, result, now=None):
    now = now or time.time()
    result = result if isinstance(result, dict) else {}
    err = str(result.get('error') or '')
    c = _db()
    try:
        row = c.execute('SELECT * FROM community_items WHERE id=?', (int(item_id),)).fetchone()
        if not row:
            return None
        attempts = int(row['audio_attempts'] or 0) + 1
        fields = {'audio_attempts': attempts, 'updated_at': now}
        dup = result.get('audio') if isinstance(result.get('audio'), dict) else {}
        if result.get('ok') or err == 'duplicate':
            fields.update(audio_status='published', audio_next_retry=0, audio_id=str(result.get('audio_id') or dup.get('audio_id') or row['audio_id'] or '')[:80])
        elif err == 'missing':
            fields.update(audio_status='missing', audio_next_retry=0)
        elif err in QUOTA_ERRORS:
            fields.update(audio_status='quota_full', audio_next_retry=0)
        elif err in NO_RETRY and err != 'pending_review':
            fields.update(audio_status='rejected', audio_next_retry=0)
        elif err == 'daily_limit':
            fields.update(audio_attempts=attempts - 1, audio_next_retry=_next_midnight(now))
        elif err == 'rate_limited':
            fields.update(audio_attempts=attempts - 1, audio_next_retry=now + 3600)
        elif err == 'paused':
            fields.update(audio_attempts=attempts - 1, audio_next_retry=now + 6 * 3600)
        elif attempts >= MAX_ATTEMPTS:
            fields.update(audio_status='failed', audio_next_retry=0)
        else:
            fields.update(audio_next_retry=now + BACKOFF[min(attempts - 1, len(BACKOFF) - 1)])
        sets = ', '.join(f'{k}=?' for k in fields)
        c.execute(f'UPDATE community_items SET {sets} WHERE id=?', (*fields.values(), int(item_id)))
        c.commit()
        out = _row(c.execute('SELECT * FROM community_items WHERE id=?', (int(item_id),)).fetchone())
        out.pop('payload', None)
        return out
    finally:
        c.close()


def offer_existing_listening(limit=200):
    if get_meta('listening_backfill_v1') == '1':
        return 0
    from system import learner
    n = 0
    for row in learner.listening_lessons_without_cloud(limit):
        doc = dict(row, questions=row.get('questions') or [], vocabulary=row.get('vocabulary') or [], id=f"L{row['id']}")
        res = offer_practice('listening', doc, row.get('level'), support_lang=row.get('support_lang') or None)
        if res and res.get('ok'):
            n += 1
    set_meta('listening_backfill_v1', '1')
    return n
