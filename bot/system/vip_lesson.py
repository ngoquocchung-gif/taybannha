from __future__ import annotations

import hashlib
import json
import re
import secrets
import time
from pathlib import Path
from typing import Any

from system import config, error_review, es_content, i18n, learner, lesson_factory

ACTIVE = ('PENDING', 'GENERATING', 'VALIDATING', 'GENERATING_IMAGE')
SUBMITTABLE = ('PENDING', 'GENERATING', 'VALIDATING', 'FAILED')
MAX_SUBMIT_ATTEMPTS = 5
DUPLICATE_CLICK_WINDOW = 15.0
DUPLICATE_SIMILARITY = 0.8
MIN_IMAGE_BYTES, MAX_IMAGE_BYTES = 1024, 15 * 1024 * 1024

_SCHEMA_READY_FOR = None
_LAST_CLEANUP = 0.0
_CLEANUP_EVERY = 300.0

_COLUMNS = {
    'topic': "TEXT DEFAULT ''", 'model': "TEXT DEFAULT ''", 'status': "TEXT NOT NULL DEFAULT 'PENDING'",
    'lesson_json': "TEXT DEFAULT ''", 'image_blob': 'BLOB', 'image_mime': "TEXT DEFAULT 'image/png'",
    'delivery_steps_json': "TEXT DEFAULT '[]'", 'delivery_index': 'INTEGER NOT NULL DEFAULT 0',
    'updated_at': 'REAL NOT NULL DEFAULT 0', 'telegram_sent_at': 'REAL', 'error': "TEXT DEFAULT ''",
    'context_json': "TEXT DEFAULT ''",
    'prompt_text': "TEXT DEFAULT ''", 'title': "TEXT DEFAULT ''", 'failed_step': "TEXT DEFAULT ''",
    'attempts': 'INTEGER NOT NULL DEFAULT 0', 'client_request_id': "TEXT DEFAULT ''",
    'image_status': "TEXT DEFAULT 'NONE'", 'image_path': "TEXT DEFAULT ''", 'image_prompt': "TEXT DEFAULT ''",
    'image_error': "TEXT DEFAULT ''", 'warnings_json': "TEXT DEFAULT '[]'",
}


def db():
    global _SCHEMA_READY_FOR
    c = learner.db()
    key = str(learner.DB_PATH)
    if _SCHEMA_READY_FOR != key:
        c.execute("""CREATE TABLE IF NOT EXISTS vip_lesson_jobs(
            job_id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            level TEXT NOT NULL,
            topic TEXT DEFAULT '',
            model TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'PENDING',
            lesson_json TEXT DEFAULT '',
            image_blob BLOB,
            image_mime TEXT DEFAULT 'image/png',
            delivery_steps_json TEXT DEFAULT '[]',
            delivery_index INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL,
            telegram_sent_at REAL,
            error TEXT DEFAULT '',
            context_json TEXT DEFAULT ''
        )""")
        existing = {r[1] for r in c.execute('PRAGMA table_info(vip_lesson_jobs)').fetchall()}
        for name, definition in _COLUMNS.items():
            if name not in existing:
                c.execute(f'ALTER TABLE vip_lesson_jobs ADD COLUMN {name} {definition}')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_user_status ON vip_lesson_jobs(user_id,status,created_at DESC)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_status ON vip_lesson_jobs(status,updated_at)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_request ON vip_lesson_jobs(user_id,client_request_id)')
        c.commit()
        _SCHEMA_READY_FOR = key
    return c


def clean_text(value: Any, limit: int = 300) -> str:
    s = re.sub(r'\s+', ' ', str(value or '')).strip()
    s = re.sub(r'AIza[0-9A-Za-z_\-]{8,}', '[API key]', s)
    s = re.sub(r'(?i)(bearer|key|token)([=:\s]+)[0-9A-Za-z_\-\.]{16,}', r'\1\2[hidden]', s)
    return s[:limit]


def _row(c, job_id, user_id):
    r = c.execute('SELECT * FROM vip_lesson_jobs WHERE job_id=? AND user_id=?', (str(job_id), int(user_id))).fetchone()
    return dict(r) if r else None


def get_job(user_id, job_id):
    c = db()
    try:
        return _row(c, job_id, user_id)
    finally:
        c.close()


def update_job(user_id, job_id, **fields):
    if not fields:
        return
    fields['updated_at'] = time.time()
    cols = ','.join(f'{k}=?' for k in fields)
    c = db()
    try:
        c.execute(f'UPDATE vip_lesson_jobs SET {cols} WHERE job_id=? AND user_id=?', (*fields.values(), str(job_id), int(user_id)))
        c.commit()
    finally:
        c.close()


def has_lesson(row) -> bool:
    return bool(row and str(row.get('lesson_json') or '').strip())


def public_job(row) -> dict:
    return {
        'job_id': row['job_id'], 'status': row['status'], 'level': row.get('level') or '', 'topic': row.get('topic') or '',
        'title': row.get('title') or '', 'model': row.get('model') or '', 'created_at': row.get('created_at'),
        'updated_at': row.get('updated_at'), 'error': row.get('error') or '', 'failed_step': row.get('failed_step') or '',
        'attempts': int(row.get('attempts') or 0), 'has_lesson': has_lesson(row),
        'image_status': row.get('image_status') or 'NONE', 'image_error': row.get('image_error') or '',
    }


def recent_lessons(user_id, limit=20):
    c = db()
    try:
        rows = c.execute("SELECT lesson_json FROM vip_lesson_jobs WHERE user_id=? AND lesson_json IS NOT NULL AND lesson_json<>'' ORDER BY created_at DESC LIMIT ?",
                         (int(user_id), int(limit))).fetchall()
    finally:
        c.close()
    out = []
    for r in rows:
        try:
            lesson = json.loads(r['lesson_json'])
        except ValueError:
            continue
        if isinstance(lesson, dict) and lesson.get('origin') == 'ai':
            out.append({'title': es_content.text(lesson.get('title'), 'es'), 'idea': lesson.get('idea') or '', 'lesson': lesson})
    return out


def difficulties(user_id, limit=3):
    c = learner.db()
    try:
        rows = error_review.rows(c, user_id)
    finally:
        c.close()
    return [f"{error_review.goal_title(r['goal'], 'en')}: {error_review.code_text(r['error_code'], 'en')}" for r in rows[:limit]]


def list_jobs(user_id, limit=1000):
    c = db()
    try:
        rows = c.execute('SELECT * FROM vip_lesson_jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?', (int(user_id), int(limit))).fetchall()
        return [public_job(dict(r)) for r in rows]
    finally:
        c.close()


def create_job(user_id, level, topic, d, prompt, client_request_id=''):
    now = time.time()
    job_id = f'vip-{int(user_id)}-{secrets.token_urlsafe(18)}'
    c = db()
    try:
        c.execute('INSERT INTO vip_lesson_jobs(job_id,user_id,level,topic,status,created_at,updated_at,context_json,prompt_text,client_request_id) '
                  'VALUES(?,?,?,?,?,?,?,?,?,?)',
                  (job_id, int(user_id), level, topic, 'PENDING', now, now,
                   json.dumps(d, ensure_ascii=False, separators=(',', ':')), prompt, str(client_request_id or '')[:80]))
        c.commit()
    finally:
        c.close()
    return job_id


def find_reusable(user_id, topic, client_request_id='', resume_job_id=''):
    now = time.time()
    c = db()
    try:
        if resume_job_id:
            r = _row(c, resume_job_id, user_id)
            if r and has_lesson(r):
                return r, 'resumed'
            if r and r['status'] in SUBMITTABLE and str(r.get('prompt_text') or '').strip() \
                    and int(r.get('attempts') or 0) < MAX_SUBMIT_ATTEMPTS:
                return r, 'resumed'
        if client_request_id:
            r = c.execute('SELECT * FROM vip_lesson_jobs WHERE user_id=? AND client_request_id=? ORDER BY created_at DESC LIMIT 1',
                          (int(user_id), str(client_request_id)[:80])).fetchone()
            if r:
                return dict(r), 'same_request'
        r = c.execute("SELECT * FROM vip_lesson_jobs WHERE user_id=? AND status IN ('PENDING','GENERATING') AND topic=? "
                      "AND (lesson_json IS NULL OR lesson_json='') AND prompt_text<>'' AND created_at>=? ORDER BY created_at DESC LIMIT 1",
                      (int(user_id), topic, now - DUPLICATE_CLICK_WINDOW)).fetchone()
        if r:
            return dict(r), 'double_click'
        return None, ''
    finally:
        c.close()


def lesson_id(job_id) -> str:
    return 'ai-' + hashlib.sha256(str(job_id).encode('utf-8')).hexdigest()[:16]


def duplicate_of_previous(lesson, prior) -> bool:
    return any(lesson_factory.similarity(lesson, x['lesson']) >= DUPLICATE_SIMILARITY for x in prior)


def sniff_image(raw: bytes):
    if not isinstance(raw, (bytes, bytearray)) or len(raw) < 16:
        return None, None
    if raw[:8] == b'\x89PNG\r\n\x1a\n':
        return 'image/png', 'png'
    if raw[:3] == b'\xff\xd8\xff':
        return 'image/jpeg', 'jpg'
    if raw[:4] == b'RIFF' and raw[8:12] == b'WEBP':
        return 'image/webp', 'webp'
    return None, None


def check_image(raw: bytes):
    if not isinstance(raw, (bytes, bytearray)) or not (MIN_IMAGE_BYTES <= len(raw) <= MAX_IMAGE_BYTES):
        raise ValueError(i18n.tr('bot.lesson_web.img_file_size'))
    mime, ext = sniff_image(raw)
    if not mime:
        raise ValueError(i18n.tr('bot.lesson_web.img_not_image'))
    try:
        import io
        from PIL import Image
    except Exception:
        return mime, ext
    try:
        with Image.open(io.BytesIO(bytes(raw))) as im:
            w, h = im.size
            im.verify()
    except Exception:
        raise ValueError(i18n.tr('bot.lesson_web.img_corrupt'))
    if w < 256 or h < 256 or w > 4096 or h > 4096:
        raise ValueError(i18n.tr('bot.lesson_web.img_dims', w=w, h=h))
    return mime, ext


def _root() -> Path:
    return Path(config.VIP_LESSON_DIR)


def save_image(user_id, job_id, raw: bytes, ext: str) -> str:
    folder = _root() / str(int(user_id))
    folder.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha256(str(job_id).encode('utf-8')).hexdigest()[:32]
    path = folder / f'{name}.{ext}'
    tmp = folder / f'{name}.{secrets.token_hex(4)}.tmp'
    tmp.write_bytes(bytes(raw))
    tmp.replace(path)
    for other in folder.glob(f'{name}.*'):
        if other != path and other.suffix != '.tmp':
            try: other.unlink()
            except OSError: pass
    return str(path)


def image_file(row):
    raw = str((row or {}).get('image_path') or '').strip()
    if not raw:
        return None
    try:
        path = Path(raw).resolve()
        base = (_root() / str(int(row['user_id']))).resolve()
    except Exception:
        return None
    if base not in path.parents or not path.is_file():
        return None
    return path


def _remove_image(row):
    path = image_file(row)
    if path:
        try: path.unlink()
        except OSError: pass


def image_prompt(lesson: dict) -> str:
    return (f"{lesson['imageScene']} Modern editorial educational illustration of an everyday scene, natural light, friendly people, clear composition. "
            'No text, no letters, no logos, no watermark, no user interface.')


def delete_job(user_id, job_id) -> bool:
    c = db()
    try:
        row = _row(c, job_id, user_id)
        if not row:
            return False
        c.execute('DELETE FROM vip_lesson_jobs WHERE job_id=? AND user_id=?', (str(job_id), int(user_id)))
        c.commit()
    finally:
        c.close()
    _remove_image(row)
    return True


def cleanup(force=False, now=None) -> dict:
    global _LAST_CLEANUP
    now = time.time() if now is None else now
    if not force and now - _LAST_CLEANUP < _CLEANUP_EVERY:
        return {}
    _LAST_CLEANUP = now
    stale = now - config.VIP_LESSON_STALE_MINUTES * 60
    out = {'unstuck': 0, 'deleted': 0}
    c = db()
    try:
        cur = c.execute("UPDATE vip_lesson_jobs SET status='FAILED', error=CASE WHEN error IS NULL OR error='' THEN 'abandoned' ELSE error END, "
                        "failed_step=CASE WHEN failed_step IS NULL OR failed_step='' THEN 'generate' ELSE failed_step END "
                        "WHERE status IN ('PENDING','GENERATING','VALIDATING','GENERATING_IMAGE') AND (lesson_json IS NULL OR lesson_json='') AND updated_at<?", (stale,))
        out['unstuck'] += cur.rowcount
        cur = c.execute("UPDATE vip_lesson_jobs SET status='DONE', image_status=CASE WHEN image_status='READY' THEN 'READY' ELSE 'FAILED' END, "
                        "image_error=CASE WHEN image_status='READY' THEN image_error ELSE 'interrupted' END "
                        "WHERE status IN ('VALIDATING','GENERATING_IMAGE') AND lesson_json<>'' AND updated_at<?", (stale,))
        out['unstuck'] += cur.rowcount
        doomed = c.execute("SELECT * FROM vip_lesson_jobs WHERE (lesson_json IS NULL OR lesson_json='') AND updated_at<?",
                           (now - config.VIP_LESSON_FAILED_KEEP_HOURS * 3600,)).fetchall()
        doomed = [dict(r) for r in doomed]
        if config.VIP_LESSON_KEEP_DAYS > 0:
            doomed += [dict(r) for r in c.execute("SELECT * FROM vip_lesson_jobs WHERE lesson_json<>'' AND created_at<?",
                                                  (now - config.VIP_LESSON_KEEP_DAYS * 86400,)).fetchall()]
        if config.VIP_LESSON_MAX_PER_USER > 0:
            for (uid,) in c.execute("SELECT user_id FROM vip_lesson_jobs WHERE lesson_json<>'' GROUP BY user_id HAVING COUNT(*)>?", (config.VIP_LESSON_MAX_PER_USER,)).fetchall():
                extra = c.execute("SELECT * FROM vip_lesson_jobs WHERE user_id=? AND lesson_json<>'' ORDER BY created_at DESC LIMIT -1 OFFSET ?",
                                  (uid, config.VIP_LESSON_MAX_PER_USER)).fetchall()
                doomed += [dict(r) for r in extra]
        seen = set()
        for row in doomed:
            if row['job_id'] in seen:
                continue
            seen.add(row['job_id'])
            c.execute('DELETE FROM vip_lesson_jobs WHERE job_id=?', (row['job_id'],))
        c.commit()
        out['deleted'] = len(seen)
    finally:
        c.close()
    for row in doomed:
        _remove_image(row)
    if out['unstuck'] or out['deleted']:
        config.logger.info('[VipLesson][Cleanup] unstuck=%d deleted=%d', out['unstuck'], out['deleted'])
    return out
