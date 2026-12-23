import json
import re
import sqlite3
import time
import uuid
from system import config

DB_PATH = config.DATA_DIR / 'vozneli.db'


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
            id TEXT PRIMARY KEY, chat_id INTEGER NOT NULL, mode TEXT NOT NULL DEFAULT 'standalone',
            started_at REAL NOT NULL, ended_at REAL, segment_count INTEGER NOT NULL DEFAULT 0
        );
        CREATE INDEX IF NOT EXISTS idx_translation_sessions_user ON translation_sessions(chat_id, started_at DESC);
        CREATE TABLE IF NOT EXISTS translation_segments (
            id INTEGER PRIMARY KEY AUTOINCREMENT, session_id TEXT NOT NULL,
            chat_id INTEGER NOT NULL, seq INTEGER NOT NULL, source_text TEXT NOT NULL,
            translated_text TEXT NOT NULL, source_language TEXT DEFAULT 'auto',
            target_language TEXT DEFAULT 'vi', created_at REAL NOT NULL,
            UNIQUE(session_id, seq),
            FOREIGN KEY(session_id) REFERENCES translation_sessions(id) ON DELETE CASCADE
        );
        CREATE INDEX IF NOT EXISTS idx_translation_segments_session ON translation_segments(session_id, seq);
        ''')
        columns = {row[1] for row in conn.execute('PRAGMA table_info(translation_sessions)').fetchall()}
        if 'stats_json' not in columns:
            conn.execute('ALTER TABLE translation_sessions ADD COLUMN stats_json TEXT')
        if 'language_pair' not in columns:
            conn.execute('ALTER TABLE translation_sessions ADD COLUMN language_pair TEXT')
        if 'engine' not in columns:
            conn.execute('ALTER TABLE translation_sessions ADD COLUMN engine TEXT')


_BCP47_RE = re.compile(r'^[A-Za-z]{2,3}(?:-[A-Za-z]{4})?(?:-(?:[A-Za-z]{2}|\d{3}))?$')
_LANG_ALIASES = {'zh': 'zh-Hans', 'zh-cn': 'zh-Hans', 'zh-sg': 'zh-Hans', 'zh-tw': 'zh-Hant', 'zh-hk': 'zh-Hant',
                 'nb': 'no', 'iw': 'he', 'tl': 'fil', 'in': 'id'}


def normalize_language(value, default: str) -> str:
    raw = str(value or '').strip().replace('_', '-')[:16]
    if not raw:
        return default
    low = raw.lower()
    if low == 'auto':
        return 'auto'
    if low in _LANG_ALIASES:
        return _LANG_ALIASES[low]
    if not _BCP47_RE.match(raw):
        return default
    parts = raw.split('-')
    out = [parts[0].lower()]
    for part in parts[1:]:
        if len(part) == 4:
            out.append(part.title())
        else:
            out.append(part.upper())
    return '-'.join(out)


def _target_language(value) -> str:
    code = normalize_language(value, 'vi')
    return 'vi' if code == 'auto' else code


def _clean_pair(value: str) -> str | None:
    items = [x.strip() for x in str(value or '').split('|')][:3]
    if len(items) < 2:
        return None
    a = normalize_language(items[0], '')
    b = normalize_language(items[1], '')
    if not a or not b or a == 'auto' or b == 'auto':
        return None
    mode = items[2] if len(items) > 2 and items[2] in {'auto', 'a2b', 'b2a'} else 'auto'
    return f'{a}|{b}|{mode}'


_STAT_KEYS = ('requests', 'draftRequests', 'finalRequests', 'ok', 'errors', 'errorRate', 'retries', 'promotedDrafts',
              'cacheHits', 'skipped', 'passthrough', 'duplicates', 'staleDiscarded', 'lateDrafts', 'softCommits',
              'tokensIn', 'tokensOut', 'tokensThought', 'finals', 'failed', 'avgFinalLatencyMs', 'p90FinalLatencyMs',
              'avgDraftLatencyMs', 'avgApiMs', 'rotations', 'reconnects', 'audioSentSec', 'audioGatedSec', 'streamEnds',
              'sessionsPlanned', 'socketsOpened', 'setupFailures', 'quotaEvents', 'conflicts', 'outOfPair', 'segments',
              'inputAudioSec', 'gatedSec', 'audioSentSecA', 'audioSentSecB', 'outputAudioSec', 'avgLatencyMs',
              'p90LatencyMs', 'totalTokens', 'droppedAudioSec', 'playbackUnderruns', 'durationSec')


def _clean_stats(stats):
    if not isinstance(stats, dict):
        return None
    out = {}
    for key in _STAT_KEYS:
        value = stats.get(key)
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            continue
        out[key] = max(-1e12, min(1e12, value))
    kinds = stats.get('errorKinds')
    if isinstance(kinds, dict):
        out['errorKinds'] = {str(k)[:24]: int(v) for k, v in list(kinds.items())[:12]
                             if isinstance(v, (int, float)) and not isinstance(v, bool)}
    return json.dumps(out, ensure_ascii=False)[:4000] if out else None


def save_session(chat_id: int, mode: str, segments: list, session_id: str | None = None, stats: dict | None = None,
                 language_pair: str | None = None, engine: str | None = None):
    ensure_schema()
    session_id = str(session_id or uuid.uuid4().hex)[:64]
    mode = 'teacher' if mode == 'teacher' else 'standalone'
    clean = []
    seen_seq = set()
    for index, item in enumerate(segments[:400]):
        if not isinstance(item, dict):
            continue
        source = ' '.join(str(item.get('source') or '').split())[:2000]
        translated = ' '.join(str(item.get('translation') or '').split())[:3000]
        if not source or not translated:
            continue
        try:
            seq = max(0, int(item.get('seq', index)))
        except (TypeError, ValueError):
            seq = index
        if seq in seen_seq:
            continue
        seen_seq.add(seq)
        clean.append((session_id, int(chat_id), seq, source, translated,
                      normalize_language(item.get('source_language'), 'auto'),
                      _target_language(item.get('target_language')), time.time()))
    if not clean:
        return {'session_id': session_id, 'saved': 0}
    now = time.time()
    with _db() as conn:
        existing = conn.execute('SELECT chat_id FROM translation_sessions WHERE id=?', (session_id,)).fetchone()
        if existing and int(existing['chat_id']) != int(chat_id):
            session_id = uuid.uuid4().hex
            clean = [(session_id, *row[1:]) for row in clean]
        conn.execute('''INSERT INTO translation_sessions(id,chat_id,mode,started_at,ended_at,segment_count)
            VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET ended_at=excluded.ended_at,
            segment_count=(SELECT COUNT(*) FROM translation_segments WHERE session_id=excluded.id)''',
            (session_id, int(chat_id), mode, now, now, len(clean)))
        before = conn.execute('SELECT COUNT(*) FROM translation_segments WHERE session_id=? AND chat_id=?',
                              (session_id, int(chat_id))).fetchone()[0]
        conn.executemany('''INSERT OR IGNORE INTO translation_segments
            (session_id,chat_id,seq,source_text,translated_text,source_language,target_language,created_at)
            VALUES(?,?,?,?,?,?,?,?)''', clean)
        count = conn.execute('SELECT COUNT(*) FROM translation_segments WHERE session_id=? AND chat_id=?',
                             (session_id, int(chat_id))).fetchone()[0]
        pair = _clean_pair(language_pair) if language_pair else None
        engine_name = str(engine or '').strip()[:24] or None
        if pair or engine_name:
            conn.execute('UPDATE translation_sessions SET language_pair=COALESCE(?,language_pair),engine=COALESCE(?,engine) '
                         'WHERE id=? AND chat_id=?', (pair, engine_name, session_id, int(chat_id)))
        stats_json = _clean_stats(stats)
        if stats_json:
            conn.execute('UPDATE translation_sessions SET segment_count=?,ended_at=?,stats_json=? WHERE id=? AND chat_id=?',
                         (count, now, stats_json, session_id, int(chat_id)))
        else:
            conn.execute('UPDATE translation_sessions SET segment_count=?,ended_at=? WHERE id=? AND chat_id=?',
                         (count, now, session_id, int(chat_id)))
    return {'session_id': session_id, 'saved': count - before, 'total': count}


def list_sessions(chat_id: int, limit: int = 20):
    ensure_schema()
    limit = max(1, min(50, int(limit)))
    with _db() as conn:
        rows = conn.execute('''SELECT id,mode,started_at,ended_at,segment_count,stats_json,language_pair,engine
            FROM translation_sessions WHERE chat_id=? ORDER BY started_at DESC LIMIT ?''',
            (int(chat_id), limit)).fetchall()
        result = []
        for row in rows:
            item = dict(row)
            raw_stats = item.pop('stats_json', None)
            try:
                item['stats'] = json.loads(raw_stats) if raw_stats else None
            except (TypeError, ValueError):
                item['stats'] = None
            item['segments'] = [dict(x) for x in conn.execute('''SELECT seq,source_text,translated_text,
                source_language,target_language,created_at FROM translation_segments
                WHERE session_id=? AND chat_id=? ORDER BY seq LIMIT 100''', (item['id'], int(chat_id))).fetchall()]
            result.append(item)
    return result
