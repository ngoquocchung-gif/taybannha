import re
import sqlite3
import time
import uuid
from system import config

DB_PATH = config.DATA_DIR / 'vozneli.db'
MAX_SEGMENTS = 400
_TAG = re.compile(r'^[a-z]{2,3}(-[A-Z][a-z]{3})?(-[A-Z]{2})?$')


def _db():
    conn = sqlite3.connect(DB_PATH, timeout=30)
    conn.row_factory = sqlite3.Row
    conn.execute('PRAGMA busy_timeout=30000')
    conn.execute('PRAGMA journal_mode=WAL')
    return conn


def ensure_schema():
    with _db() as conn:
        conn.executescript('''
        CREATE TABLE IF NOT EXISTS translation_sessions (
            id TEXT PRIMARY KEY, chat_id INTEGER NOT NULL, started_at REAL NOT NULL, ended_at REAL NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_translation_sessions_user ON translation_sessions(chat_id, started_at DESC);
        CREATE TABLE IF NOT EXISTS translation_segments (
            session_id TEXT NOT NULL, chat_id INTEGER NOT NULL, seq INTEGER NOT NULL,
            source_text TEXT NOT NULL, translated_text TEXT NOT NULL,
            source_language TEXT NOT NULL, target_language TEXT NOT NULL,
            PRIMARY KEY(session_id, seq)
        );
        ''')


def _text(value, limit: int) -> str:
    return ' '.join(str(value or '').split())[:limit]


def _rows(segments: list) -> dict:
    rows = {}
    for item in segments[:MAX_SEGMENTS]:
        if not isinstance(item, dict) or type(item.get('seq')) is not int or item['seq'] < 0:
            continue
        source, translated = _text(item.get('source'), 2000), _text(item.get('translation'), 3000)
        a, b = str(item.get('source_language') or ''), str(item.get('target_language') or '')
        if source and translated and _TAG.match(a) and _TAG.match(b) and a != b:
            rows.setdefault(item['seq'], (source, translated, a, b))
    return rows


def save_session(chat_id: int, segments: list, session_id: str = '') -> dict:
    ensure_schema()
    rows, now = _rows(segments), time.time()
    session_id = session_id or uuid.uuid4().hex
    if not rows:
        return {'session_id': session_id, 'saved': 0}
    with _db() as conn:
        owner = conn.execute('SELECT chat_id FROM translation_sessions WHERE id=?', (session_id,)).fetchone()
        if owner and owner['chat_id'] != chat_id:
            session_id = uuid.uuid4().hex
        conn.execute('INSERT INTO translation_sessions(id,chat_id,started_at,ended_at) VALUES(?,?,?,?) ON CONFLICT(id) DO UPDATE SET ended_at=excluded.ended_at',
                     (session_id, chat_id, now, now))
        saved = conn.executemany('INSERT OR IGNORE INTO translation_segments VALUES(?,?,?,?,?,?,?)',
                                 [(session_id, chat_id, seq, *row) for seq, row in rows.items()]).rowcount
    return {'session_id': session_id, 'saved': saved}


def list_sessions(chat_id: int, limit: int = 30) -> list[dict]:
    ensure_schema()
    with _db() as conn:
        out = [dict(x) for x in conn.execute('SELECT id,started_at FROM translation_sessions WHERE chat_id=? ORDER BY started_at DESC LIMIT ?', (chat_id, limit))]
        for item in out:
            item['segments'] = [dict(x) for x in conn.execute(
                'SELECT seq,source_text,translated_text,source_language,target_language FROM translation_segments WHERE session_id=? AND chat_id=? ORDER BY seq',
                (item['id'], chat_id))]
    return out


def delete_sessions(chat_id: int, session_id: str = '') -> int:
    ensure_schema()
    where, args = ('chat_id=? AND {}=?', (chat_id, session_id)) if session_id else ('chat_id=?', (chat_id,))
    with _db() as conn:
        conn.execute('PRAGMA secure_delete=ON')
        conn.execute('DELETE FROM translation_segments WHERE ' + where.format('session_id'), args)
        return conn.execute('DELETE FROM translation_sessions WHERE ' + where.format('id'), args).rowcount
