from __future__ import annotations

import json
import os
import re
import time
from datetime import datetime, timedelta, timezone

from system import error_taxonomy, i18n, language, learner, srs

try:
    LOCAL_TZ = timezone(timedelta(hours=float(os.getenv('REVIEW_TZ_OFFSET', '7') or 7)))
except (TypeError, ValueError):
    LOCAL_TZ = timezone(timedelta(hours=7))
DAY = 86400.0


SKILLS = (
    'listening', 'speaking_fluency', 'grammar_accuracy', 'vocabulary_knowledge', 'active_vocabulary',
    'pronunciation', 'reading', 'writing', 'naturalness', 'conversational_confidence',
)
SKILL_LABELS = {
    'listening': 'listening comprehension',
    'speaking_fluency': 'speaking fluency',
    'grammar_accuracy': 'grammar accuracy',
    'vocabulary_knowledge': 'vocabulary knowledge',
    'active_vocabulary': 'active vocabulary use',
    'pronunciation': 'pronunciation intelligibility',
    'reading': 'reading comprehension',
    'writing': 'writing accuracy',
    'naturalness': 'naturalness of expression',
    'conversational_confidence': 'conversational confidence',
}
APP_SKILL = {
    'listening': 'listening', 'speaking_fluency': 'speaking', 'grammar_accuracy': 'grammar',
    'vocabulary_knowledge': 'vocabulary', 'active_vocabulary': 'vocabulary', 'pronunciation': 'speaking',
    'reading': None, 'writing': 'writing', 'naturalness': 'speaking', 'conversational_confidence': 'speaking',
}
SKILL_ALIASES = {
    'speaking': 'speaking_fluency', 'fluency': 'speaking_fluency', 'grammar': 'grammar_accuracy',
    'vocab': 'vocabulary_knowledge', 'vocabulary': 'vocabulary_knowledge', 'active_vocab': 'active_vocabulary',
    'pronounce': 'pronunciation', 'natural': 'naturalness', 'confidence': 'conversational_confidence',
    'writing_accuracy': 'writing', 'listening_comprehension': 'listening', 'reading_comprehension': 'reading',
}
ERROR_TYPES = (
    'grammar', 'tense', 'article', 'preposition', 'word_choice', 'collocation', 'sentence_structure',
    'word_order', 'pronunciation', 'word_stress', 'sentence_stress', 'unnatural_expression',
    'vietnamese_interference', 'listening_comprehension', 'other',
)
ERROR_ALIASES = {'stress': 'word_stress', 'tenses': 'tense', 'articles': 'article', 'prepositions': 'preposition',
                 'interference': 'vietnamese_interference', 'l1_interference': 'vietnamese_interference',
                 'listening': 'listening_comprehension', 'order': 'word_order'}
ERROR_SKILL = {
    'grammar': 'grammar_accuracy', 'tense': 'grammar_accuracy', 'article': 'grammar_accuracy',
    'preposition': 'grammar_accuracy', 'sentence_structure': 'grammar_accuracy', 'word_order': 'grammar_accuracy',
    'vietnamese_interference': 'grammar_accuracy', 'word_choice': 'active_vocabulary', 'collocation': 'active_vocabulary',
    'pronunciation': 'pronunciation', 'word_stress': 'pronunciation', 'sentence_stress': 'pronunciation',
    'unnatural_expression': 'naturalness', 'listening_comprehension': 'listening', 'other': 'grammar_accuracy',
}
IMPACTS = ('blocks_meaning', 'noticeable', 'minor')
IMPACT_RANK = {'minor': 0, 'noticeable': 1, 'blocks_meaning': 2}
APPROACHES = ('recast', 'guided_hint', 'explain_rule', 'contrasting_examples', 'targeted_exercise', 'spontaneous_use_test')
ESCALATION = ('explain_rule', 'guided_hint', 'contrasting_examples', 'targeted_exercise', 'spontaneous_use_test')
OUTCOMES = ('independent', 'with_hint', 'struggled', 'observation')
CEFR = ('A1', 'A2', 'B1', 'B2', 'C1', 'C2')
EVENTS = ('introduced', 'understood', 'needed_help', 'self_corrected', 'used_with_hint',
          'used_independently', 'used_in_new_context', 'forgot')
CONCEPT_KINDS = ('grammar', 'expression', 'vocabulary', 'pronunciation', 'function', 'listening', 'other')
CONCEPT_STATES = ('introduced', 'understood', 'practicing', 'performing', 'mastered', 'forgotten')
VOCAB_USAGE = ('taught', 'recognized', 'recalled', 'recalled_with_hint', 'used_spontaneously', 'forgot')
VOCAB_RECALL_V9 = {'new': 'taught', 'recalled': 'recalled', 'recalled_with_hint': 'recalled_with_hint', 'forgot': 'forgot'}
NOTE_KINDS = ('interest', 'goal', 'preference', 'context', 'topic', 'need')
PROFILE_LIST_FIELDS = {'interests': 'interest', 'goals': 'goal', 'preferred_topics': 'topic',
                       'practical_needs': 'need', 'learning_preferences': 'preference', 'context': 'context'}
PROFILE_SCALAR_FIELDS = ('native_language', 'occupation', 'daily_study_minutes', 'speaking_confidence',
                         'explanation_language_preference', 'correction_preference', 'teaching_style_preference')
PROFILE_FIELDS = tuple(PROFILE_LIST_FIELDS) + PROFILE_SCALAR_FIELDS
SETTING_VALUES = {
    'explanation_language_preference': {'support': 'support', 'balanced': 'balanced', 'immersion': 'immersion'},
    'correction_preference': {'gentle': 'Nhẹ nhàng', 'teacher': 'Giáo viên', 'strict': 'Sửa kỹ', 'conversation': 'Không sửa khi nói'},
    'teaching_style_preference': {'friendly': 'Friendly Teacher', 'strict': 'Strict Teacher', 'partner': 'Conversation Partner',
                                  'business': 'Work Coach'},
}
CONFIDENCE = ('low', 'medium', 'high')

_SCHEMA_READY = False
_STOPWORDS = {
    'the', 'a', 'an', 'of', 'to', 'in', 'on', 'for', 'and', 'or', 'with', 'vs', 'versus',
    'not', 'is', 'are', 'be', 'use', 'using', 'instead', 'when', 'after', 'before',
}
_SENSITIVE = re.compile(
    r'(password|mật khẩu|\botp\b|cccd|cmnd|passport no|số hộ chiếu|số tài khoản|bank account|credit card|thẻ tín dụng|'
    r'\b\d{9,}\b|depress|trầm cảm|suicid|tự tử|tự hại|self-harm|sexual|tình dục)',
    re.IGNORECASE,
)


def _now() -> float:
    return time.time()


def _clip(value, limit: int) -> str:
    if isinstance(value, (dict, list, tuple)):
        value = json.dumps(value, ensure_ascii=False)
    return ' '.join(str(value if value is not None else '').split())[:limit]


def _norm(value, limit: int = 90) -> str:
    text = str(value or '').lower()
    text = re.sub(r"[^\w\s:+'→/-]", ' ', text)
    return ' '.join(text.split())[:limit]


def _tokens(text: str) -> set:
    return {t for t in re.findall(r"[\w']+", str(text or '').lower()) if t not in _STOPWORDS}


def _similarity(a: str, b: str) -> float:
    ta, tb = _tokens(a), _tokens(b)
    if not ta or not tb:
        return 0.0
    return len(ta & tb) / len(ta | tb)


def _bool(value):
    if value is None or value == '':
        return None
    if isinstance(value, bool):
        return value
    if isinstance(value, (int, float)):
        return bool(value)
    return str(value).strip().lower() in {'1', 'true', 'yes', 'y', 'có'}


def _json_list(value) -> list:
    try:
        data = json.loads(value or '[]')
        return data if isinstance(data, list) else []
    except Exception:
        return []


def _json_dict(value) -> dict:
    try:
        data = json.loads(value or '{}')
        return data if isinstance(data, dict) else {}
    except Exception:
        return {}


def _dumps(value) -> str:
    return json.dumps(value, ensure_ascii=False, separators=(',', ':'))


def _list(value, n=6, size=140) -> list:
    if isinstance(value, str):
        value = [x for x in re.split(r'[\n;]+', value) if x.strip()]
    if not isinstance(value, (list, tuple)):
        return []
    out = []
    for x in value:
        item = _clip(x, size)
        if item and item not in out:
            out.append(item)
    return out[:n]


def _enum(value, allowed, aliases=None, default=''):
    key = _norm(value, 40).replace(' ', '_')
    key = (aliases or {}).get(key, key)
    return key if key in allowed else default


def normalize_skill(skill) -> str:
    return _enum(skill, SKILLS, SKILL_ALIASES)


def normalize_level(level) -> str:
    lv = str(level or '').strip().upper()
    return lv if lv in CEFR else ''


_WORD = re.compile(r"[a-z0-9']+")


def _words(text) -> list:
    return _WORD.findall(str(text or '').lower())


def text_from_learner(fragment, source, threshold: float = 0.6) -> bool:
    frag, src = _words(fragment), _words(source)
    if not frag or not src:
        return False
    if ' '.join(frag) in ' '.join(src):
        return True
    src_set = set(src)
    hits = sum(1 for w in frag if w in src_set)
    return hits / len(frag) >= threshold and hits >= min(2, len(frag))


def fmt_date(ts) -> str:
    if not ts:
        return ''
    return datetime.fromtimestamp(float(ts), tz=LOCAL_TZ).strftime('%d/%m/%Y')


def is_sensitive(text) -> bool:
    return bool(_SENSITIVE.search(str(text or '')))


def _conn():
    ensure_schema()
    return learner.db()


def _add_columns(c, table: str, columns) -> None:
    cols = {r['name'] for r in c.execute(f'PRAGMA table_info({table})').fetchall()}
    if not cols:
        return
    for col, definition in columns:
        if col not in cols:
            c.execute(f'ALTER TABLE {table} ADD COLUMN {col} {definition}')


def _merge_status(statuses) -> str:
    statuses = set(statuses)
    if 'active' in statuses:
        return 'active'
    if 'improving' in statuses:
        return 'improving'
    return 'mastered'


def _migrate_taxonomy(c) -> int:
    c.execute('CREATE TABLE IF NOT EXISTS v11_snapshot_mistake_patterns AS SELECT * FROM mistake_patterns WHERE 0')
    cols = ','.join(r[1] for r in c.execute('PRAGMA table_info(v11_snapshot_mistake_patterns)').fetchall())
    c.execute(f'INSERT INTO v11_snapshot_mistake_patterns({cols}) SELECT {cols} FROM mistake_patterns '
              'WHERE id NOT IN (SELECT id FROM v11_snapshot_mistake_patterns)')
    c.execute('CREATE TABLE IF NOT EXISTS v11_snapshot_mistake_keys(mistake_id INTEGER PRIMARY KEY, pattern_key TEXT)')
    c.execute("INSERT OR IGNORE INTO v11_snapshot_mistake_keys(mistake_id, pattern_key) SELECT id, pattern_key FROM mistakes "
              "WHERE COALESCE(pattern_key,'')<>''")
    rows = c.execute("SELECT * FROM mistake_patterns WHERE COALESCE(merged_into,'')='' AND status<>'merged'").fetchall()
    groups: dict = {}
    for r in rows:
        tx = error_taxonomy.classify(r['label'], r['example_wrong'], r['example_correct'], r['error_type'])
        if tx:
            groups.setdefault((int(r['chat_id']), tx), []).append(r)
    merged = 0
    for (chat_id, tx), items in groups.items():
        entry = error_taxonomy.get(tx)
        items = sorted(items, key=lambda r: (-int(r['occurrences'] or 0), int(r['id'])))
        target, others = items[0], items[1:]
        if not others:
            c.execute('UPDATE mistake_patterns SET taxonomy_id=?, label=? WHERE id=?', (tx, entry.label, int(target['id'])))
            continue
        tried = []
        for r in items:
            for a in _json_list(r['approaches_json']):
                if a not in tried:
                    tried.append(a)
        status = _merge_status(r['status'] or 'active' for r in items)
        latest = max(items, key=lambda r: float(r['last_seen_at'] or 0))
        impact = max((r['impact'] or 'noticeable' for r in items), key=lambda v: IMPACT_RANK.get(v, 1))
        dues = [float(r['next_review_at']) for r in items if r['next_review_at']]
        chain = (int(target['independent_streak'] or 0), target['independent_sessions'] or '[]') if status == 'mastered' else (0, '[]')
        c.execute('UPDATE mistake_patterns SET taxonomy_id=?, label=?, error_type=?, occurrences=?, self_corrections=?, practice_successes=?, '
                  'independent_uses=?, independent_streak=?, independent_sessions=?, approaches_json=?, status=?, first_seen_at=?, '
                  'last_seen_at=?, last_success_at=?, next_review_at=?, srs_stage=?, impact=?, example_wrong=?, example_correct=? WHERE id=?',
                  (tx, entry.label, entry.error_type, sum(int(r['occurrences'] or 0) for r in items),
                   sum(int(r['self_corrections'] or 0) for r in items), sum(int(r['practice_successes'] or 0) for r in items),
                   sum(int(r['independent_uses'] or 0) for r in items), chain[0], chain[1], _dumps(tried), status,
                   min(float(r['first_seen_at'] or _now()) for r in items), max(float(r['last_seen_at'] or 0) for r in items),
                   max((float(r['last_success_at']) for r in items if r['last_success_at']), default=None),
                   min(dues) if dues else None, min(int(r['srs_stage'] or 0) for r in items), impact,
                   latest['example_wrong'], latest['example_correct'], int(target['id'])))
        for r in others:
            c.execute("UPDATE mistake_patterns SET status='merged', merged_into=?, taxonomy_id=? WHERE id=?",
                      (target['pattern_key'], tx, int(r['id'])))
            c.execute('UPDATE mistakes SET pattern_key=? WHERE chat_id=? AND pattern_key=?', (target['pattern_key'], chat_id, r['pattern_key']))
            merged += 1
    return merged


def ensure_schema(c=None) -> None:
    global _SCHEMA_READY
    if _SCHEMA_READY and c is None:
        return
    own = c is None
    with learner.LOCK:
        if own:
            c = learner.db()
        try:
            c.executescript('''
            CREATE TABLE IF NOT EXISTS teacher_sessions(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, channel TEXT NOT NULL DEFAULT 'teacher_live',
                status TEXT NOT NULL DEFAULT 'active', started_at REAL NOT NULL, ended_at REAL, last_event_at REAL,
                end_reason TEXT DEFAULT '', learner_turns INTEGER DEFAULT 0, teacher_turns INTEGER DEFAULT 0,
                duration_sec REAL, summary_json TEXT DEFAULT '', digest_json TEXT DEFAULT '{}',
                next_objective TEXT DEFAULT '', summary_source TEXT DEFAULT '', write_count INTEGER DEFAULT 0
            );
            CREATE INDEX IF NOT EXISTS idx_teacher_sessions_chat ON teacher_sessions(chat_id, started_at DESC);
            CREATE TABLE IF NOT EXISTS mistake_patterns(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, pattern_key TEXT NOT NULL, label TEXT NOT NULL,
                error_type TEXT NOT NULL DEFAULT 'other', skill TEXT DEFAULT 'grammar_accuracy',
                example_wrong TEXT DEFAULT '', example_correct TEXT DEFAULT '', explanation TEXT DEFAULT '', cause TEXT DEFAULT '',
                occurrences INTEGER DEFAULT 0, self_corrections INTEGER DEFAULT 0, practice_successes INTEGER DEFAULT 0,
                independent_uses INTEGER DEFAULT 0, independent_streak INTEGER DEFAULT 0, independent_sessions TEXT DEFAULT '[]',
                approaches_json TEXT DEFAULT '[]', status TEXT DEFAULT 'active', first_seen_at REAL, last_seen_at REAL,
                last_success_at REAL, next_review_at REAL, UNIQUE(chat_id, pattern_key)
            );
            CREATE INDEX IF NOT EXISTS idx_mistake_patterns_review ON mistake_patterns(chat_id, status, next_review_at);
            CREATE TABLE IF NOT EXISTS skill_profile(
                chat_id INTEGER NOT NULL, skill TEXT NOT NULL, level_estimate TEXT DEFAULT '', score REAL DEFAULT 0,
                evidence_count INTEGER DEFAULT 0, scored_count INTEGER DEFAULT 0, last_note TEXT DEFAULT '', updated_at REAL,
                PRIMARY KEY(chat_id, skill)
            );
            CREATE TABLE IF NOT EXISTS skill_evidence(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, session_id INTEGER, skill TEXT NOT NULL,
                outcome TEXT NOT NULL, estimated_level TEXT DEFAULT '', note TEXT DEFAULT '', created_at REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_skill_evidence_chat ON skill_evidence(chat_id, created_at DESC);
            CREATE TABLE IF NOT EXISTS learner_notes(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, kind TEXT NOT NULL, note TEXT NOT NULL,
                note_norm TEXT NOT NULL, created_at REAL NOT NULL, updated_at REAL NOT NULL, UNIQUE(chat_id, kind, note_norm)
            );
            CREATE TABLE IF NOT EXISTS concept_progress(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, concept_key TEXT NOT NULL, label TEXT NOT NULL,
                kind TEXT DEFAULT 'grammar', state TEXT DEFAULT 'introduced', understood INTEGER DEFAULT 0,
                help_needed INTEGER DEFAULT 0, guided_successes INTEGER DEFAULT 0, independent_uses INTEGER DEFAULT 0,
                new_context_uses INTEGER DEFAULT 0, context_sessions TEXT DEFAULT '[]', forgotten INTEGER DEFAULT 0,
                srs_stage INTEGER DEFAULT 0, next_review_at REAL, introduced_at REAL, last_event_at REAL,
                UNIQUE(chat_id, concept_key)
            );
            CREATE INDEX IF NOT EXISTS idx_concept_progress_review ON concept_progress(chat_id, state, next_review_at);
            CREATE TABLE IF NOT EXISTS learning_events(
                id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, session_id INTEGER, event TEXT NOT NULL,
                target_type TEXT NOT NULL, target_key TEXT DEFAULT '', detail TEXT DEFAULT '', source TEXT DEFAULT '',
                created_at REAL NOT NULL
            );
            CREATE INDEX IF NOT EXISTS idx_learning_events_chat ON learning_events(chat_id, created_at DESC);
            CREATE INDEX IF NOT EXISTS idx_learning_events_session ON learning_events(session_id, event);
            CREATE TABLE IF NOT EXISTS learner_facts(
                chat_id INTEGER NOT NULL, field TEXT NOT NULL, value TEXT NOT NULL, source TEXT DEFAULT 'learner',
                updated_at REAL NOT NULL, PRIMARY KEY(chat_id, field)
            );
            ''')
            _add_columns(c, 'mistakes', (
                ('pattern_key', "TEXT DEFAULT ''"), ('error_type', "TEXT DEFAULT ''"), ('cause', "TEXT DEFAULT ''"),
                ('skill', "TEXT DEFAULT ''"), ('source', "TEXT DEFAULT ''"), ('session_id', 'INTEGER'), ('self_corrected', 'INTEGER'),
            ))
            _add_columns(c, 'mistake_patterns', (
                ('srs_stage', 'INTEGER DEFAULT 0'), ('impact', "TEXT DEFAULT 'noticeable'"),
                ('last_said_norm', "TEXT DEFAULT ''"), ('last_logged_at', 'REAL'),
                ('taxonomy_id', "TEXT DEFAULT ''"), ('merged_into', "TEXT DEFAULT ''"),
            ))
            c.execute('CREATE TABLE IF NOT EXISTS teacher_migrations(name TEXT PRIMARY KEY, applied_at REAL NOT NULL)')
            _add_columns(c, 'skill_profile', (('scored_count', 'INTEGER DEFAULT 0'),))
            _add_columns(c, 'teacher_sessions', (('focus', "TEXT DEFAULT ''"),))
            _add_columns(c, 'grammar_topics', (('srs_stage', 'INTEGER DEFAULT 0'),))
            _add_columns(c, 'vocab', (
                ('srs_stage', 'INTEGER DEFAULT 0'), ('active_uses', 'INTEGER DEFAULT 0'), ('passive_hits', 'INTEGER DEFAULT 0'),
                ('recall_fails', 'INTEGER DEFAULT 0'), ('knowledge', "TEXT DEFAULT 'new'"), ('last_result', "TEXT DEFAULT ''"),
                ('collocations', "TEXT DEFAULT ''"), ('source', "TEXT DEFAULT ''"),
            ))
            if c.execute("SELECT 1 FROM skill_profile WHERE skill='vocabulary' LIMIT 1").fetchone():
                c.execute("UPDATE OR IGNORE skill_profile SET skill='vocabulary_knowledge' WHERE skill='vocabulary'")
                c.execute("DELETE FROM skill_profile WHERE skill='vocabulary'")
            c.execute("UPDATE skill_evidence SET skill='vocabulary_knowledge' WHERE skill='vocabulary'")
            c.execute("UPDATE mistake_patterns SET error_type='word_stress' WHERE error_type='stress'")
            if not c.execute("SELECT 1 FROM teacher_migrations WHERE name='v11_taxonomy_patterns'").fetchone():
                _migrate_taxonomy(c)
                c.execute("INSERT OR IGNORE INTO teacher_migrations(name, applied_at) VALUES('v11_taxonomy_patterns', ?)", (_now(),))
            from system import review_coach, transcript_analysis
            transcript_analysis.ensure_schema(c)
            review_coach.ensure_schema(c)
            if own:
                c.commit()
        finally:
            if own:
                c.close()
    _SCHEMA_READY = True


def _event(c, chat_id, session_id, event, target_type, target_key='', detail='', source='live') -> None:
    c.execute('INSERT INTO learning_events(chat_id,session_id,event,target_type,target_key,detail,source,created_at) VALUES(?,?,?,?,?,?,?,?)',
              (int(chat_id), int(session_id) if session_id else None, _clip(event, 40), target_type, _clip(target_key, 120),
               _clip(detail, 300), _clip(source, 30), _now()))


def _update_digest(c, chat_id: int, session_id, mutate) -> None:
    if not session_id:
        return
    row = c.execute('SELECT digest_json FROM teacher_sessions WHERE id=? AND chat_id=?', (int(session_id), int(chat_id))).fetchone()
    if not row:
        return
    digest = _json_dict(row['digest_json'])
    mutate(digest)
    c.execute('UPDATE teacher_sessions SET digest_json=?, last_event_at=?, write_count=COALESCE(write_count,0)+1 WHERE id=?',
              (_dumps(digest), _now(), int(session_id)))


def start_session(chat_id: int, channel: str, focus: str = '') -> int:
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            c.execute("UPDATE teacher_sessions SET status='ended', end_reason='stale', ended_at=COALESCE(last_event_at, started_at) "
                      "WHERE chat_id=? AND status='active'", (int(chat_id),))
            cur = c.execute('INSERT INTO teacher_sessions(chat_id,channel,status,started_at,last_event_at,focus) VALUES(?,?,?,?,?,?)',
                            (int(chat_id), _clip(channel, 40) or 'teacher_live', 'active', now, now, _clip(focus, 40)))
            c.commit()
            return int(cur.lastrowid)
        finally:
            c.close()


def get_session(chat_id: int, session_id) -> dict | None:
    try:
        sid = int(session_id or 0)
    except (TypeError, ValueError):
        return None
    if not sid:
        return None
    with learner.LOCK:
        c = _conn()
        try:
            row = c.execute('SELECT * FROM teacher_sessions WHERE id=? AND chat_id=?', (sid, int(chat_id))).fetchone()
        finally:
            c.close()
    return dict(row) if row else None


def end_session(chat_id: int, session_id, *, reason: str = '', learner_turns=None, teacher_turns=None, duration_sec=None) -> dict | None:
    sess = get_session(chat_id, session_id)
    if not sess:
        return None
    now = _now()
    lt = max(int(sess.get('learner_turns') or 0), int(learner_turns or 0))
    tt = max(int(sess.get('teacher_turns') or 0), int(teacher_turns or 0))
    dur = float(duration_sec) if duration_sec not in (None, '') else (now - float(sess['started_at']))
    first_end = sess.get('status') == 'active'
    with learner.LOCK:
        c = _conn()
        try:
            status = 'summarized' if sess.get('summary_json') else 'ended'
            c.execute('UPDATE teacher_sessions SET status=?, ended_at=COALESCE(ended_at, ?), end_reason=?, learner_turns=?, teacher_turns=?, '
                      'duration_sec=?, last_event_at=? WHERE id=?',
                      (status, now, _clip(reason, 40), lt, tt, round(max(0.0, min(dur, 6 * 3600.0)), 1), now, int(sess['id'])))
            if first_end:
                _event(c, chat_id, sess['id'], 'session_end', 'session', str(sess['id']), f'{lt} learner turns; {reason}')
            c.commit()
        finally:
            c.close()
    if first_end and lt >= 2:
        try:
            student = learner.get_student(chat_id) or {}
            learner.update_student(chat_id, sessions=int(student.get('sessions') or 0) + 1)
        except Exception:
            pass
    return session_view(get_session(chat_id, session_id))


def _session_computed(c, chat_id: int, sess: dict) -> dict:
    sid = int(sess['id'])
    rows = c.execute('SELECT event, target_type, target_key, detail FROM learning_events WHERE chat_id=? AND session_id=?',
                     (int(chat_id), sid)).fetchall()
    mistakes = [r for r in rows if r['event'] == 'mistake']
    recurring = sorted({r['target_key'] for r in mistakes if 'recurring' in (r['detail'] or '')})
    self_corrections = sum(1 for r in rows if r['event'] == 'self_corrected' and not (r['detail'] or '').startswith('[paired]')) + sum(
        1 for r in mistakes if 'self-corrected' in (r['detail'] or ''))
    mastery = sorted({r['target_key'] for r in rows if r['event'] in ('used_in_new_context', 'mastered')})
    vocab = sorted({r['target_key'] for r in rows if r['target_type'] == 'vocab'})
    started = float(sess.get('started_at') or _now())
    return {
        'duration_min': round(max(0.0, (float(sess.get('ended_at') or _now()) - started)) / 60.0, 1),
        'mistakes_logged': len(mistakes), 'recurring_errors': recurring[:8], 'self_corrections': self_corrections,
        'new_mastery_evidence': mastery[:8], 'vocabulary_saved': vocab[:12],
    }


def save_session_summary(chat_id: int, session_id, summary: dict, source: str = 'teacher') -> dict:
    sess = get_session(chat_id, session_id)
    if not sess:
        return {'saved': False, 'error': 'unknown_session'}
    summary = summary if isinstance(summary, dict) else {}
    topics = _list(summary.get('topics_discussed') or summary.get('practiced'), 6, 120)
    skills = [s for s in (normalize_skill(x) for x in _list(summary.get('skills_practiced'), 8, 40)) if s]
    new_vocab = _list(summary.get('new_vocabulary'), 10, 80)
    grammar = _list(summary.get('grammar_concepts'), 6, 120)
    if not new_vocab and not grammar:
        new_vocab = _list(summary.get('new_knowledge'), 10, 120)
    errors = _list(summary.get('important_errors') or summary.get('important_mistakes'), 6, 160)
    weaknesses = _clip(summary.get('remaining_weaknesses') or summary.get('needs_practice'), 400)
    next_obj = _clip(summary.get('recommended_next_objective') or summary.get('next_objective'), 300)
    did_well = _clip(summary.get('did_well'), 400)
    if not (topics or next_obj or weaknesses):
        return {'saved': False, 'error': 'empty_summary'}
    with learner.LOCK:
        c = _conn()
        try:
            computed = _session_computed(c, chat_id, sess)
            clean = {
                'topics_discussed': topics, 'skills_practiced': skills, 'new_vocabulary': new_vocab,
                'grammar_concepts': grammar, 'important_errors': errors, 'did_well': did_well,
                'remaining_weaknesses': weaknesses, 'recommended_next_objective': next_obj,
                'learner_message_vi': _clip(summary.get('learner_message_vi'), 500), 'computed': computed,
                'practiced': '; '.join(topics), 'needs_practice': weaknesses, 'next_objective': next_obj,
                'important_mistakes': errors, 'new_knowledge': (new_vocab + grammar)[:10],
            }
            c.execute("UPDATE teacher_sessions SET summary_json=?, next_objective=?, summary_source=?, "
                      "status=CASE WHEN status='active' THEN 'active' ELSE 'summarized' END, last_event_at=? WHERE id=?",
                      (_dumps(clean), next_obj, 'analysis' if source == 'analysis' else 'teacher', _now(), int(sess['id'])))
            _event(c, chat_id, sess['id'], 'session_summary', 'session', str(sess['id']), next_obj,
                   'transcript' if source == 'analysis' else 'live')
            c.commit()
        finally:
            c.close()
    try:
        learner.add_session(chat_id, 'teacher_live', None, (clean['practiced'] or next_obj)[:500])
    except Exception:
        pass
    return {'saved': True, 'session_id': int(sess['id']), 'summary': clean}


def session_view(sess: dict | None) -> dict | None:
    if not sess:
        return None
    summary = _json_dict(sess.get('summary_json')) if sess.get('summary_json') else {}
    digest = _json_dict(sess.get('digest_json'))
    return {
        'session_id': int(sess['id']), 'channel': sess.get('channel'), 'date': fmt_date(sess.get('started_at')),
        'started_at': sess.get('started_at'), 'ended_at': sess.get('ended_at'), 'status': sess.get('status'),
        'learner_turns': int(sess.get('learner_turns') or 0),
        'duration_min': round(float(sess.get('duration_sec') or 0) / 60.0, 1) if sess.get('duration_sec') else None,
        'summary': summary or None, 'digest': digest or None,
        'source': (sess.get('summary_source') or 'teacher') if summary else ('digest' if digest else ''),
    }


def _meaningful(view: dict) -> bool:
    if view.get('summary'):
        return True
    d = view.get('digest') or {}
    return bool(d.get('mistakes') or d.get('vocabulary') or d.get('skills') or d.get('concepts')
                or int(d.get('correct_uses') or 0) >= 2 or int(view.get('learner_turns') or 0) >= 4)


def last_session(chat_id: int, exclude_session_id=None) -> dict | None:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute('SELECT * FROM teacher_sessions WHERE chat_id=? AND id<>? ORDER BY started_at DESC LIMIT 6',
                             (int(chat_id), int(exclude_session_id or 0))).fetchall()
        finally:
            c.close()
    for row in rows:
        view = session_view(dict(row))
        if view and _meaningful(view):
            return view
    return None


def completed_sessions(chat_id: int, exclude_session_id=None) -> int:
    with learner.LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT COUNT(*) n FROM teacher_sessions WHERE chat_id=? AND id<>? AND (learner_turns>=2 OR summary_json<>'' OR write_count>0)",
                            (int(chat_id), int(exclude_session_id or 0))).fetchone()
        finally:
            c.close()
    return int(row['n'] or 0)


def _find_pattern(c, chat_id: int, key: str, tx_id: str | None = None):
    if tx_id:
        row = c.execute("SELECT * FROM mistake_patterns WHERE chat_id=? AND taxonomy_id=? AND status<>'merged' "
                        "ORDER BY occurrences DESC, id LIMIT 1", (int(chat_id), tx_id)).fetchone()
        if row:
            return row
    if not key:
        return None
    row = c.execute('SELECT * FROM mistake_patterns WHERE chat_id=? AND pattern_key=?', (int(chat_id), key)).fetchone()
    if row and row['status'] == 'merged' and row['merged_into']:
        row = c.execute('SELECT * FROM mistake_patterns WHERE chat_id=? AND pattern_key=?', (int(chat_id), row['merged_into'])).fetchone()
    if row:
        return row
    best, best_score = None, 0.0
    for cand in c.execute("SELECT * FROM mistake_patterns WHERE chat_id=? AND status<>'merged' ORDER BY last_seen_at DESC LIMIT 200",
                          (int(chat_id),)).fetchall():
        score = max(_similarity(key, cand['pattern_key']), _similarity(key, cand['label']))
        if score > best_score:
            best, best_score = cand, score
    return best if best is not None and best_score >= 0.6 else None


def _suggest(occurrences: int, tried: list, error_type: str = '') -> str | None:
    if error_type == 'vietnamese_interference' and 'contrasting_examples' not in tried:
        return 'contrasting_examples'
    if occurrences < 2:
        return None
    for step in ESCALATION:
        if step not in tried:
            return step
    return 'new_approach_with_personal_examples'


def review_action(row) -> str:
    status = row['status'] or 'active'
    occ = int(row['occurrences'] or 0)
    tried = _json_list(row['approaches_json'])
    etype = row['error_type'] or ''
    self_fixed = int(row['self_corrections'] or 0)
    if status == 'mastered':
        return 'maintenance: check it once in free conversation'
    if status == 'improving':
        return 'test spontaneous use in a NEW context without hints'
    if etype in ('pronunciation', 'word_stress', 'sentence_stress'):
        return 'model the target, ask for repetition, then use it in a full sentence; revisit later'
    if etype == 'vietnamese_interference' and 'contrasting_examples' not in tried:
        return f'contrast {language.l1_style()} with the natural Spanish one, then ask for an original sentence'
    nxt = _suggest(occ, tried, etype)
    if occ >= 3 and self_fixed == 0:
        return f'change method ({nxt or "explicit rule + contrast"}): the learner has not fixed it alone yet'
    if self_fixed > 0:
        return 'guided self-correction with a short hint, then reuse in another context'
    if occ >= 2:
        return 'guided self-correction: point to the problem, give a small hint, let them fix it' + (f'; next approach: {nxt}' if nxt else '')
    return 'notice it with a recast; give a hint if it appears again'


def log_mistake(chat_id: int, session_id=None, *, learner_said='', corrected='', error_type='other', pattern='',
                explanation='', cause='', skill='', correction_level=None, approach=None, self_corrected=None,
                impact='', source='live') -> dict:
    wrong = _clip(learner_said, 300)
    right = _clip(corrected, 300)
    if not wrong or not right:
        return {'saved': False, 'error': 'learner_said and corrected are required'}
    etype = _enum(error_type, ERROR_TYPES, ERROR_ALIASES, 'other')
    same = (wrong == right) if etype in ('pronunciation', 'word_stress', 'sentence_stress') else (_norm(wrong, 300) == _norm(right, 300))
    if same:
        return {'saved': False, 'error': 'not_a_mistake', 'note': 'learner_said and corrected are the same - nothing logged'}
    tx = error_taxonomy.classify(pattern, wrong, right, etype)
    entry = error_taxonomy.get(tx) if tx else None
    if entry:
        label, etype = entry.label, entry.error_type
    else:
        label = _clip(pattern, 90) or _clip(f'{etype}: {right}', 90)
    key = _norm(label) or _norm(right)
    skill_key = normalize_skill(skill) or ERROR_SKILL.get(etype, 'grammar_accuracy')
    appr = _enum(approach, APPROACHES)
    imp = _enum(impact, IMPACTS, default='noticeable')
    self_fix = _bool(self_corrected)
    expl, why = _clip(explanation, 400), _clip(cause, 200)
    said_norm = _norm(wrong, 200)
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            row = _find_pattern(c, chat_id, key, tx)
            regressed = False
            same_call = False
            if (session_id and row and (row['last_said_norm'] or '') == said_norm and row['last_logged_at']
                    and now - float(row['last_logged_at']) < 120):
                last = c.execute('SELECT session_id FROM mistakes WHERE chat_id=? AND pattern_key=? ORDER BY id DESC LIMIT 1',
                                 (int(chat_id), row['pattern_key'])).fetchone()
                same_call = bool(last and last['session_id'] == int(session_id))
            if same_call:
                tried = _json_list(row['approaches_json'])
                return {'saved': True, 'duplicate': True, 'pattern_key': row['pattern_key'], 'label': row['label'],
                        'occurrences': int(row['occurrences'] or 0), 'is_recurring': int(row['occurrences'] or 0) > 1,
                        'status': row['status'], 'approaches_tried': tried,
                        'suggested_next_approach': _suggest(int(row['occurrences'] or 0), tried, row['error_type']),
                        'review_action': review_action(row)}
            if row:
                key = row['pattern_key']
                tried = _json_list(row['approaches_json'])
                if appr and appr not in tried:
                    tried.append(appr)
                occurrences = int(row['occurrences'] or 0) + 1
                regressed = row['status'] == 'mastered'
                stage, due = srs.next_review(row['srs_stage'], 'failed', now)
                due = max(due, now + 0.8 * DAY)
                imp = imp if IMPACT_RANK[imp] >= IMPACT_RANK.get(row['impact'] or 'noticeable', 1) else row['impact']
                c.execute("UPDATE mistake_patterns SET error_type=?, skill=?, example_wrong=?, example_correct=?, "
                          "explanation=CASE WHEN ?<>'' THEN ? ELSE explanation END, cause=CASE WHEN ?<>'' THEN ? ELSE cause END, "
                          "occurrences=?, self_corrections=self_corrections+?, independent_streak=0, independent_sessions='[]', approaches_json=?, status='active', "
                          "last_seen_at=?, next_review_at=?, srs_stage=?, impact=?, last_said_norm=?, last_logged_at=?, "
                          "taxonomy_id=CASE WHEN ?<>'' THEN ? ELSE taxonomy_id END WHERE id=?",
                          (etype, skill_key, wrong, right, expl, expl, why, why, occurrences, 1 if self_fix else 0,
                           _dumps(tried), now, due, stage, imp, said_norm, now, tx or '', tx or '', int(row['id'])))
            else:
                tried = [appr] if appr else []
                occurrences = 1
                c.execute('INSERT INTO mistake_patterns(chat_id,pattern_key,label,error_type,skill,example_wrong,example_correct,explanation,cause,'
                          'occurrences,self_corrections,approaches_json,status,first_seen_at,last_seen_at,next_review_at,srs_stage,impact,'
                          'last_said_norm,last_logged_at,taxonomy_id) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                          (int(chat_id), key, label, etype, skill_key, wrong, right, expl, why, 1, 1 if self_fix else 0,
                           _dumps(tried), 'active', now, now, now + DAY, 0, imp, said_norm, now, tx or ''))
            c.execute('INSERT INTO mistakes(chat_id,category,wrong,correct,explanation,created_at,pattern_key,error_type,cause,skill,source,session_id,self_corrected) '
                      'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?)',
                      (int(chat_id), etype, wrong, right, expl, now, key, etype, why, skill_key, _clip(source, 30),
                       int(session_id) if session_id else None, None if self_fix is None else int(self_fix)))
            detail = f'{wrong} -> {right}' + ('; recurring' if occurrences > 1 else '') + ('; self-corrected' if self_fix else '')
            _event(c, chat_id, session_id, 'mistake', 'pattern', key, detail, source)

            def mutate(d):
                items = d.setdefault('mistakes', [])
                if not any(x.get('pattern') == key for x in items):
                    items.append({'pattern': key, 'wrong': wrong[:120], 'correct': right[:120]})
                del items[12:]
            _update_digest(c, chat_id, session_id, mutate)
            c.commit()
            row = c.execute('SELECT * FROM mistake_patterns WHERE chat_id=? AND pattern_key=?', (int(chat_id), key)).fetchone()
        finally:
            c.close()
    suggestion = _suggest(occurrences, tried, etype)
    hint = f'{"Recurring" if occurrences > 1 else "First time"} ({occurrences}x).'
    if tried:
        hint += ' Already tried: ' + ', '.join(tried) + '.'
    if suggestion:
        hint += f' Next approach: {suggestion}.'
    if regressed:
        hint += ' It had been mastered before: revisit it later in a fresh context.'
    return {
        'saved': True, 'pattern_key': key, 'label': row['label'], 'occurrences': occurrences, 'is_recurring': occurrences > 1,
        'status': 'active', 'approaches_tried': tried, 'suggested_next_approach': suggestion, 'regressed': regressed,
        'review_action': review_action(row), 'teaching_hint': hint,
    }


_SELF_FIX_WINDOW = 180.0


def _self_fix_already_counted(c, chat_id, key, now) -> bool:
    row = c.execute('SELECT created_at FROM mistakes WHERE chat_id=? AND pattern_key=? AND self_corrected=1 ORDER BY id DESC LIMIT 1',
                    (int(chat_id), key)).fetchone()
    if not row or now - float(row['created_at'] or 0) > _SELF_FIX_WINDOW:
        return False
    later = c.execute("SELECT 1 FROM learning_events WHERE chat_id=? AND target_key=? AND event='self_corrected' AND created_at>=? LIMIT 1",
                      (int(chat_id), key, float(row['created_at']))).fetchone()
    return later is None


def _pattern_event(c, chat_id, session_id, row, event, now) -> dict:
    sessions = [int(x) for x in _json_list(row['independent_sessions']) if str(x).isdigit()]
    uses, streak = int(row['independent_uses'] or 0), int(row['independent_streak'] or 0)
    status = row['status'] or 'active'
    stage = int(row['srs_stage'] or 0)
    if event == 'used_in_new_context':
        uses += 1
        streak += 1
        if session_id and int(session_id) not in sessions:
            sessions.append(int(session_id))
        stage, due = srs.next_review(stage, 'independent', now)
        status = 'mastered' if (streak >= 2 and len(set(sessions)) >= 2) else 'improving'
        if status == 'mastered':
            due = max(due, now + srs.interval_seconds(srs.MAX_STAGE))
        c.execute('UPDATE mistake_patterns SET independent_uses=?, independent_streak=?, independent_sessions=?, status=?, '
                  'last_success_at=?, next_review_at=?, srs_stage=? WHERE id=?',
                  (uses, streak, _dumps(sessions[-10:]), status, now, due, stage, int(row['id'])))
        note = 'Counted as independent use in a new context (mastery evidence).'
    elif event == 'used_independently':
        stage, due = srs.next_review(stage, 'recognized', now)
        c.execute('UPDATE mistake_patterns SET practice_successes=practice_successes+1, last_success_at=?, next_review_at=?, srs_stage=? WHERE id=?',
                  (now, due, stage, int(row['id'])))
        note = 'Counted as performance in the same context - not mastery evidence yet.'
    elif event == 'forgot':
        stage, due = srs.next_review(stage, 'failed', now)
        status, streak, sessions = 'active', 0, []
        c.execute("UPDATE mistake_patterns SET status='active', independent_streak=0, independent_sessions='[]', next_review_at=?, srs_stage=? WHERE id=?",
                  (due, stage, int(row['id'])))
        note = 'Relapse: back to frequent review; mastery evidence starts again.'
    elif event in ('introduced', 'understood'):
        due = float(row['next_review_at'] or now)
        note = 'Knowledge noted (performance and mastery still need evidence).'
    else:
        stage, due = srs.next_review(stage, 'with_hint', now)
        if status == 'mastered':
            status = 'improving'
        streak, sessions = 0, []
        add_fix = 1 if (event == 'self_corrected' and not _self_fix_already_counted(c, chat_id, row['pattern_key'], now)) else 0
        c.execute("UPDATE mistake_patterns SET self_corrections=self_corrections+?, independent_streak=0, independent_sessions='[]', status=?, "
                  "last_success_at=?, next_review_at=?, srs_stage=? WHERE id=?",
                  (add_fix, status, now, due, stage, int(row['id'])))
        note = 'Guided success (a hint was needed) - keep guided practice; independent use in new contexts is still needed.'
    return {'target_type': 'pattern', 'key': row['pattern_key'], 'label': row['label'], 'status': status,
            'mastered': status == 'mastered', 'independent_uses': uses, 'srs_stage': stage,
            'next_review': fmt_date(due), 'note': note}


def record_pattern_review(chat_id: int, pattern_id, event: str, *, note: str = '', source: str = 'telegram_review',
                          only_if_due: bool = True) -> dict:
    ev = _enum(event, ('used_independently', 'used_with_hint', 'forgot', 'needed_help'))
    if not ev:
        return {'saved': False, 'error': 'invalid_event'}
    try:
        pid = int(pattern_id)
    except (TypeError, ValueError):
        return {'saved': False, 'error': 'invalid_id'}
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            row = c.execute("SELECT * FROM mistake_patterns WHERE id=? AND chat_id=? AND status<>'merged'", (pid, int(chat_id))).fetchone()
            if row is None:
                return {'saved': False, 'error': 'not_found'}
            if only_if_due and float(row['next_review_at'] or 0) > now:
                return {'saved': False, 'error': 'not_due', 'already_reviewed': True,
                        'next_review': fmt_date(row['next_review_at'])}
            result = _pattern_event(c, chat_id, None, row, ev, now)
            _event(c, chat_id, None, ev, 'pattern', row['pattern_key'], _clip(note, 300), source)
            c.commit()
        finally:
            c.close()
    return {'saved': True, 'event': ev, **result}


def record_correct_use(chat_id: int, session_id=None, *, pattern='', sentence='', independent=False, new_context=False) -> dict:
    indep, fresh = bool(_bool(independent)), bool(_bool(new_context))
    event = 'used_in_new_context' if (indep and fresh) else ('used_independently' if indep else 'used_with_hint')
    res = record_learning_event(chat_id, session_id, event=event, target=pattern, sentence=sentence, patterns_only=True)
    if res.get('saved') and res.get('target_type') == 'pattern':
        res.setdefault('pattern_key', res.get('key'))
    return res


def _pattern_view(row) -> dict:
    tried = _json_list(row['approaches_json'])
    occurrences = int(row['occurrences'] or 0)
    return {
        'pattern_key': row['pattern_key'], 'label': row['label'], 'type': row['error_type'],
        'wrong': row['example_wrong'], 'correct': row['example_correct'], 'occurrences': occurrences,
        'self_corrections': int(row['self_corrections'] or 0), 'independent_uses': int(row['independent_uses'] or 0),
        'status': row['status'], 'impact': row['impact'] or 'noticeable', 'tried': tried,
        'next_approach': _suggest(occurrences, tried, row['error_type']), 'review_action': review_action(row),
        'due': bool(row['next_review_at'] and float(row['next_review_at']) <= _now()),
        'first_seen': fmt_date(row['first_seen_at']), 'last_seen': fmt_date(row['last_seen_at']),
        'next_review': fmt_date(row['next_review_at']),
    }


def recurring_mistakes(chat_id: int, limit: int = 6) -> list:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute("SELECT * FROM mistake_patterns WHERE chat_id=? AND status NOT IN ('mastered','merged') "
                             "ORDER BY CASE WHEN next_review_at<=? THEN 0 ELSE 1 END, occurrences DESC, last_seen_at DESC LIMIT ?",
                             (int(chat_id), _now(), int(limit))).fetchall()
        finally:
            c.close()
    return [_pattern_view(r) for r in rows]


def recently_mastered(chat_id: int, limit: int = 5) -> list:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute("SELECT label FROM mistake_patterns WHERE chat_id=? AND status='mastered' ORDER BY last_success_at DESC LIMIT ?",
                             (int(chat_id), int(limit))).fetchall()
            concepts = c.execute("SELECT label FROM concept_progress WHERE chat_id=? AND state='mastered' ORDER BY last_event_at DESC LIMIT ?",
                                 (int(chat_id), int(limit))).fetchall()
        finally:
            c.close()
    out = [r['label'] for r in rows] + [r['label'] for r in concepts]
    return out[:limit]


def legacy_mistakes(chat_id: int, limit: int = 5) -> list:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute("SELECT category, wrong, correct FROM mistakes WHERE chat_id=? AND COALESCE(pattern_key,'')='' "
                             "AND COALESCE(correct,'')<>'' ORDER BY id DESC LIMIT ?", (int(chat_id), int(limit))).fetchall()
        finally:
            c.close()
    return [{'category': r['category'], 'wrong': _clip(r['wrong'], 140), 'correct': _clip(r['correct'], 140)} for r in rows]


_STATE_RANK = {s: i for i, s in enumerate(CONCEPT_STATES)}


def _concept_view(row) -> dict:
    return {
        'key': row['concept_key'], 'label': row['label'], 'kind': row['kind'], 'state': row['state'],
        'knowledge': int(row['understood'] or 0) > 0 or row['state'] in ('understood', 'practicing', 'performing', 'mastered'),
        'performance': int(row['guided_successes'] or 0) + int(row['independent_uses'] or 0),
        'mastery_evidence': int(row['new_context_uses'] or 0), 'help_needed': int(row['help_needed'] or 0),
        'forgotten': int(row['forgotten'] or 0), 'srs_stage': int(row['srs_stage'] or 0),
        'next_review': fmt_date(row['next_review_at']),
        'due': bool(row['next_review_at'] and float(row['next_review_at']) <= _now()),
    }


def record_learning_event(chat_id: int, session_id=None, *, event='', target='', kind='', sentence='', note='',
                          patterns_only: bool = False, source='live') -> dict:
    ev = _enum(event, EVENTS)
    if not ev:
        return {'saved': False, 'error': f'event must be one of: {", ".join(EVENTS)}'}
    label = _clip(target, 90)
    key = _norm(label)
    if not key:
        return {'saved': False, 'error': 'target is required'}
    now = _now()
    detail = _clip(' | '.join(x for x in (_clip(sentence, 160), _clip(note, 160)) if x), 300)
    with learner.LOCK:
        c = _conn()
        try:
            row = _find_pattern(c, chat_id, key, error_taxonomy.classify(label))
            if row is not None:
                paired = ev == 'self_corrected' and _self_fix_already_counted(c, chat_id, row['pattern_key'], now)
                result = _pattern_event(c, chat_id, session_id, row, ev, now)
                _event(c, chat_id, session_id, 'mastered' if result['mastered'] and ev == 'used_in_new_context' else ev,
                       'pattern', row['pattern_key'], ('[paired] ' if paired else '') + detail, source)
            elif patterns_only:
                return {'saved': False, 'error': 'not_tracked',
                        'note': 'This pattern is not in the tracked-mistakes list; nothing to update.'}
            else:
                result = _concept_event(c, chat_id, session_id, key, label, ev, _enum(kind, CONCEPT_KINDS, default='grammar'), now)
                _event(c, chat_id, session_id, 'mastered' if result['mastered'] and ev == 'used_in_new_context' else ev,
                       'concept', key, detail, source)

            def mutate(d):
                if ev in ('used_in_new_context', 'used_independently', 'used_with_hint', 'self_corrected'):
                    d['correct_uses'] = int(d.get('correct_uses') or 0) + 1
                if result['target_type'] == 'concept':
                    items = d.setdefault('concepts', [])
                    if label not in items:
                        items.append(label)
                    del items[10:]
            _update_digest(c, chat_id, session_id, mutate)
            c.commit()
        finally:
            c.close()
    return {'saved': True, 'event': ev, **result}


def _concept_event(c, chat_id, session_id, key, label, ev, kind, now) -> dict:
    row = c.execute('SELECT * FROM concept_progress WHERE chat_id=? AND concept_key=?', (int(chat_id), key)).fetchone()
    if row is None:
        c.execute('INSERT INTO concept_progress(chat_id,concept_key,label,kind,state,srs_stage,next_review_at,introduced_at,last_event_at) '
                  'VALUES(?,?,?,?,?,?,?,?,?)', (int(chat_id), key, label, kind, 'introduced', 0, now + DAY, now, now))
        row = c.execute('SELECT * FROM concept_progress WHERE chat_id=? AND concept_key=?', (int(chat_id), key)).fetchone()
    state, stage = row['state'] or 'introduced', int(row['srs_stage'] or 0)
    due = float(row['next_review_at'] or (now + DAY))
    sessions = [int(x) for x in _json_list(row['context_sessions']) if str(x).isdigit()]
    sets = {}
    if ev == 'understood':
        sets['understood'] = int(row['understood'] or 0) + 1
        if _STATE_RANK.get(state, 0) < _STATE_RANK['understood'] or state == 'forgotten':
            state = 'understood'
    elif ev in ('needed_help', 'used_with_hint', 'self_corrected'):
        sets['help_needed' if ev == 'needed_help' else 'guided_successes'] = int(
            row['help_needed' if ev == 'needed_help' else 'guided_successes'] or 0) + 1
        if state in ('introduced', 'understood', 'forgotten', 'mastered'):
            state = 'practicing'
        sets['new_context_uses'], sets['context_sessions'] = 0, '[]'
        stage, due = srs.next_review(stage, 'with_hint', now)
    elif ev == 'used_independently':
        sets['independent_uses'] = int(row['independent_uses'] or 0) + 1
        if state != 'mastered':
            state = 'performing'
        stage, due = srs.next_review(stage, 'recognized', now)
    elif ev == 'used_in_new_context':
        sets['new_context_uses'] = int(row['new_context_uses'] or 0) + 1
        if session_id and int(session_id) not in sessions:
            sessions.append(int(session_id))
        sets['context_sessions'] = _dumps(sessions[-10:])
        stage, due = srs.next_review(stage, 'independent', now)
        state = 'mastered' if (sets['new_context_uses'] >= 2 and len(set(sessions)) >= 2) else 'performing'
    elif ev == 'forgot':
        sets['forgotten'] = int(row['forgotten'] or 0) + 1
        sets['new_context_uses'], sets['context_sessions'] = 0, '[]'
        state = 'forgotten'
        stage, due = srs.next_review(stage, 'failed', now)
    elif ev == 'introduced':
        due = min(due, now + DAY)
    sets.update({'state': state, 'srs_stage': stage, 'next_review_at': due, 'last_event_at': now})
    c.execute('UPDATE concept_progress SET ' + ', '.join(f'{k}=?' for k in sets) + ' WHERE id=?', (*sets.values(), int(row['id'])))
    row = c.execute('SELECT * FROM concept_progress WHERE id=?', (int(row['id']),)).fetchone()
    view = _concept_view(row)
    return {'target_type': 'concept', 'key': key, 'label': row['label'], 'state': row['state'], 'status': row['state'],
            'mastered': row['state'] == 'mastered', 'knowledge': view['knowledge'], 'performance': view['performance'],
            'mastery_evidence': view['mastery_evidence'], 'srs_stage': view['srs_stage'], 'next_review': view['next_review']}


def concepts(chat_id: int, states=None, limit: int = 8) -> list:
    with learner.LOCK:
        c = _conn()
        try:
            if states:
                q = ','.join('?' for _ in states)
                rows = c.execute(f'SELECT * FROM concept_progress WHERE chat_id=? AND state IN ({q}) ORDER BY last_event_at DESC LIMIT ?',
                                 (int(chat_id), *states, int(limit))).fetchall()
            else:
                rows = c.execute('SELECT * FROM concept_progress WHERE chat_id=? ORDER BY last_event_at DESC LIMIT ?',
                                 (int(chat_id), int(limit))).fetchall()
        finally:
            c.close()
    return [_concept_view(r) for r in rows]


def learning_history(chat_id: int, days: int = 30) -> dict:
    since = _now() - days * DAY
    with learner.LOCK:
        c = _conn()
        try:
            counts = {r['event']: int(r['n']) for r in c.execute(
                'SELECT event, COUNT(*) n FROM learning_events WHERE chat_id=? AND created_at>=? GROUP BY event', (int(chat_id), since))}
            forgotten = [r['target_key'] for r in c.execute(
                "SELECT DISTINCT target_key FROM learning_events WHERE chat_id=? AND event='forgot' AND created_at>=? ORDER BY id DESC LIMIT 4",
                (int(chat_id), since))]
            introduced = [r['label'] for r in c.execute(
                "SELECT label FROM concept_progress WHERE chat_id=? AND introduced_at>=? ORDER BY introduced_at DESC LIMIT 5",
                (int(chat_id), since))]
            struggling = [r['label'] for r in c.execute(
                "SELECT label FROM concept_progress WHERE chat_id=? AND state IN ('practicing','forgotten') AND help_needed>0 "
                "ORDER BY last_event_at DESC LIMIT 4", (int(chat_id),))]
        finally:
            c.close()
    return {'days': days, 'counts': counts, 'recently_introduced': introduced, 'forgotten': forgotten, 'needing_help': struggling}


def _vocab_status(knowledge: str, stage: int, last: str) -> str:
    if last == 'forgot':
        return 'weak'
    if knowledge in ('recall', 'active') and stage >= 2:
        return 'familiar'
    return 'learning'


def record_vocab_usage(chat_id: int, session_id=None, items=None, topic: str = '', source='live') -> dict:
    if isinstance(items, dict):
        items = [items]
    if not isinstance(items, list) or not items:
        return {'saved': False, 'error': 'items is required'}
    ensure_schema()
    out = []
    now = _now()
    for item in items[:8]:
        if not isinstance(item, dict):
            continue
        chunk = _clip(item.get('word') or item.get('chunk'), 80)
        if not chunk:
            continue
        usage = item.get('usage') or VOCAB_RECALL_V9.get(_norm(item.get('recall'), 30).replace(' ', '_')) or 'taught'
        usage = _enum(usage, VOCAB_USAGE, default='taught')
        meaning = _clip(item.get('meaning_vi') or item.get('meaning'), 200)
        example = _clip(item.get('example'), 240)
        collocations = _list(item.get('collocations'), 5, 60)
        existing = learner.get_vocab(chat_id, chunk)
        if not existing:
            sup = i18n.support()
            quiz = i18n.tr('bot.memory.quiz', _lang=sup, chunk=chunk) + (i18n.tr('bot.memory.quiz_hint', _lang=sup, words=', '.join(collocations)) if collocations else '')
            learner.add_vocab(chat_id, chunk, meaning, None, pronunciation=_clip(item.get('pronunciation_tip'), 160),
                              example=example, quiz=quiz, topic=_clip(topic, 60) or i18n.tr('bot.memory.topic_live', _lang=sup))
            existing = learner.get_vocab(chat_id, chunk) or {}
        elif usage == 'taught' and (meaning or example):
            learner.add_vocab(chat_id, chunk, meaning, None, example=example)
        word = existing.get('word') or _norm(chunk, 80)
        stage = int(existing.get('srs_stage') or 0)
        knowledge = existing.get('knowledge') or 'new'
        sets = {}
        if usage == 'taught':
            due = now + srs.interval_seconds(0) if not existing.get('srs_stage') else float(existing.get('next_review') or now + DAY)
            sets.update(next_review=due)
        elif usage == 'recognized':
            stage, due = srs.next_review(stage, 'recognized', now)
            sets.update(passive_hits=int(existing.get('passive_hits') or 0) + 1, next_review=due)
            if knowledge == 'new':
                knowledge = 'passive'
        elif usage == 'recalled':
            stage, due = srs.next_review(stage, 'independent', now)
            sets.update(correct=int(existing.get('correct') or 0) + 1, next_review=due)
            if knowledge in ('new', 'passive'):
                knowledge = 'recall'
        elif usage == 'recalled_with_hint':
            stage, due = srs.next_review(stage, 'with_hint', now)
            sets.update(next_review=due)
            if knowledge == 'new':
                knowledge = 'passive'
        elif usage == 'used_spontaneously':
            stage, due = srs.next_review(stage, 'independent', now)
            sets.update(active_uses=int(existing.get('active_uses') or 0) + 1, correct=int(existing.get('correct') or 0) + 1,
                        next_review=due)
            knowledge = 'active'
        elif usage == 'forgot':
            stage, due = srs.next_review(stage, 'failed', now)
            sets.update(wrong=int(existing.get('wrong') or 0) + 1, recall_fails=int(existing.get('recall_fails') or 0) + 1,
                        next_review=due)
        sets.update(srs_stage=stage, knowledge=knowledge, last_result=usage, updated_at=now,
                    status=_vocab_status(knowledge, stage, usage))
        if collocations:
            sets['collocations'] = ', '.join(collocations)
        if not existing.get('source'):
            sets['source'] = _clip(source, 30)
        with learner.LOCK:
            c = _conn()
            try:
                c.execute('UPDATE vocab SET ' + ', '.join(f'{k}=?' for k in sets) + ' WHERE chat_id=? AND word=?',
                          (*sets.values(), int(chat_id), word))
                if usage != 'taught':
                    c.execute('INSERT INTO vocab_events(chat_id,word,result,created_at) VALUES(?,?,?,?)', (int(chat_id), word, usage, now))
                _event(c, chat_id, session_id, f'vocab_{usage}', 'vocab', word, meaning, source)
                c.commit()
            finally:
                c.close()
        out.append({'word': word, 'chunk': word, 'usage': usage, 'recall': usage, 'knowledge': knowledge,
                    'status': sets['status'], 'next_review': fmt_date(sets.get('next_review'))})
    if not out:
        return {'saved': False, 'error': 'no valid items'}
    with learner.LOCK:
        c = _conn()
        try:
            def mutate(d):
                vocab = d.setdefault('vocabulary', [])
                for x in out:
                    if x['usage'] == 'taught' and x['word'] not in vocab:
                        vocab.append(x['word'])
                del vocab[15:]
            _update_digest(c, chat_id, session_id, mutate)
            c.commit()
        finally:
            c.close()
    return {'saved': True, 'count': len(out), 'items': out}


def save_vocabulary(chat_id: int, session_id=None, items=None, topic: str = '') -> dict:
    return record_vocab_usage(chat_id, session_id, items, topic=topic)


_OUTCOME_VALUE = {'independent': 85.0, 'with_hint': 60.0, 'struggled': 30.0}


def record_skill_evidence(chat_id: int, session_id=None, *, skill='', outcome='observation', estimated_level='', note='',
                          source='live', sync_app: bool = True) -> dict:
    key = normalize_skill(skill)
    if not key:
        return {'saved': False, 'error': f'skill must be one of: {", ".join(SKILLS)}'}
    result = _enum(outcome, OUTCOMES, default='observation')
    level = normalize_level(estimated_level)
    note = _clip(note, 240)
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            c.execute('INSERT INTO skill_evidence(chat_id,session_id,skill,outcome,estimated_level,note,created_at) VALUES(?,?,?,?,?,?,?)',
                      (int(chat_id), int(session_id) if session_id else None, key, result, level, note, now))
            row = c.execute('SELECT * FROM skill_profile WHERE chat_id=? AND skill=?', (int(chat_id), key)).fetchone()
            count = int(row['evidence_count'] or 0) if row else 0
            scored = int(row['scored_count'] or 0) if row else 0
            score = float(row['score'] or 0) if row else 0.0
            if result in _OUTCOME_VALUE:
                value = _OUTCOME_VALUE[result]
                score = value if scored == 0 else round(score * 0.7 + value * 0.3, 1)
                scored += 1
            level_out = level or (row['level_estimate'] if row else '')
            c.execute('INSERT INTO skill_profile(chat_id,skill,level_estimate,score,evidence_count,scored_count,last_note,updated_at) VALUES(?,?,?,?,?,?,?,?) '
                      'ON CONFLICT(chat_id,skill) DO UPDATE SET level_estimate=excluded.level_estimate, score=excluded.score, '
                      'evidence_count=excluded.evidence_count, scored_count=excluded.scored_count, last_note=excluded.last_note, updated_at=excluded.updated_at',
                      (int(chat_id), key, level_out, score, count + 1, scored, note, now))
            _event(c, chat_id, session_id, f'skill_{result}', 'skill', key, note, source)

            def mutate(d):
                d.setdefault('skills', {})[key] = result
            _update_digest(c, chat_id, session_id, mutate)
            c.commit()
        finally:
            c.close()
    app_skill = APP_SKILL.get(key)
    if sync_app and app_skill and result in {'independent', 'struggled'}:
        try:
            learner.record_lesson_skill_result(chat_id, 0, app_skill, result == 'independent',
                                               score=_OUTCOME_VALUE[result], topic=f'Teacher Live · {SKILL_LABELS[key]}')
            if result == 'independent':
                _resolve_one_review(chat_id, app_skill)
        except Exception:
            pass
    return {'saved': True, 'skill': key, 'level_estimate': level_out, 'score': round(score), 'evidence_count': count + 1}


def _resolve_one_review(chat_id: int, app_skill: str) -> None:
    with learner.LOCK:
        c = learner.db()
        try:
            c.execute("UPDATE lesson_review_queue SET status='done' WHERE id=(SELECT id FROM lesson_review_queue WHERE chat_id=? AND skill=? "
                      "AND status='due' AND due_at<=? ORDER BY priority DESC, due_at ASC LIMIT 1)", (int(chat_id), app_skill, _now()))
            c.commit()
        finally:
            c.close()


def skill_profile(chat_id: int) -> dict:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute('SELECT * FROM skill_profile WHERE chat_id=?', (int(chat_id),)).fetchall()
        finally:
            c.close()
    return {r['skill']: {'level': r['level_estimate'] or '', 'score': round(float(r['score'] or 0)),
                         'evidence': int(r['evidence_count'] or 0), 'scored': int(r['scored_count'] or 0),
                         'note': r['last_note'] or ''} for r in rows if r['skill'] in SKILLS}


def recent_skill_outcomes(chat_id: int, per_skill: int = 4) -> dict:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute("SELECT skill, outcome FROM skill_evidence WHERE chat_id=? AND outcome<>'observation' ORDER BY id DESC LIMIT 200",
                             (int(chat_id),)).fetchall()
        finally:
            c.close()
    out: dict = {}
    for r in rows:
        bucket = out.setdefault(r['skill'], [])
        if len(bucket) < per_skill:
            bucket.append(r['outcome'])
    return out


def remember_note(chat_id: int, session_id=None, *, kind='interest', note='') -> dict:
    k = _enum(kind, NOTE_KINDS, default='context')
    text = _clip(note, 200)
    if len(text) < 3:
        return {'saved': False, 'error': 'note is required'}
    if is_sensitive(text):
        return {'saved': False, 'error': 'sensitive_information_not_stored'}
    norm = _norm(text, 200)
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            c.execute('INSERT INTO learner_notes(chat_id,kind,note,note_norm,created_at,updated_at) VALUES(?,?,?,?,?,?) '
                      'ON CONFLICT(chat_id,kind,note_norm) DO UPDATE SET note=excluded.note, updated_at=excluded.updated_at',
                      (int(chat_id), k, text, norm, now, now))
            c.execute('DELETE FROM learner_notes WHERE chat_id=? AND kind=? AND id NOT IN '
                      '(SELECT id FROM learner_notes WHERE chat_id=? AND kind=? ORDER BY updated_at DESC LIMIT 12)',
                      (int(chat_id), k, int(chat_id), k))
            _event(c, chat_id, session_id, 'profile_note', 'profile', k, text)

            def mutate(d):
                d['notes'] = int(d.get('notes') or 0) + 1
            _update_digest(c, chat_id, session_id, mutate)
            c.commit()
        finally:
            c.close()
    return {'saved': True, 'kind': k, 'note': text}


def update_learner_profile(chat_id: int, session_id=None, *, field='', value='', source='learner') -> dict:
    f = _enum(field, PROFILE_FIELDS)
    if not f:
        return {'saved': False, 'error': f'field must be one of: {", ".join(PROFILE_FIELDS)}'}
    if f in PROFILE_LIST_FIELDS:
        res = remember_note(chat_id, session_id, kind=PROFILE_LIST_FIELDS[f], note=value)
        if res.get('saved'):
            res['field'] = f
        return res
    text = _clip(value, 120)
    if not text:
        return {'saved': False, 'error': 'value is required'}
    if is_sensitive(text):
        return {'saved': False, 'error': 'sensitive_information_not_stored'}
    applied = None
    if f == 'daily_study_minutes' or f in SETTING_VALUES:
        learner.get_student(chat_id)
    if f == 'daily_study_minutes':
        m = re.search(r'\d+', text)
        minutes = int(m.group()) if m else 0
        if not 5 <= minutes <= 240:
            return {'saved': False, 'error': 'daily_study_minutes must be 5-240'}
        text = str(minutes)
        learner.update_student(chat_id, daily_minutes=minutes)
        applied = {'daily_minutes': minutes}
    elif f == 'speaking_confidence':
        level = _enum(text.split()[0] if text.split() else '', CONFIDENCE)
        if not level:
            return {'saved': False, 'error': 'speaking_confidence must start with low, medium or high'}
        rest = text.split(None, 1)[1].lstrip(' -–:,;.') if len(text.split(None, 1)) > 1 else ''
        text = level + (f' - {rest}' if rest else '')
    elif f in SETTING_VALUES:
        choice = _enum(text, tuple(SETTING_VALUES[f]))
        if not choice:
            return {'saved': False, 'error': f'value must be one of: {", ".join(SETTING_VALUES[f])}'}
        mapped = SETTING_VALUES[f][choice]
        column = {'explanation_language_preference': 'language_support', 'correction_preference': 'correction_mode',
                  'teaching_style_preference': 'teacher_style'}[f]
        updates = {column: mapped}
        learner.update_student(chat_id, **updates)
        applied, text = updates, choice
    now = _now()
    with learner.LOCK:
        c = _conn()
        try:
            c.execute('INSERT INTO learner_facts(chat_id,field,value,source,updated_at) VALUES(?,?,?,?,?) '
                      'ON CONFLICT(chat_id,field) DO UPDATE SET value=excluded.value, source=excluded.source, updated_at=excluded.updated_at',
                      (int(chat_id), f, text, _clip(source, 30), now))
            _event(c, chat_id, session_id, 'profile_fact', 'profile', f, text)
            c.commit()
        finally:
            c.close()
    out = {'saved': True, 'field': f, 'value': text}
    if applied:
        out['applied_setting'] = applied
    return out


def facts(chat_id: int) -> dict:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute('SELECT field, value FROM learner_facts WHERE chat_id=?', (int(chat_id),)).fetchall()
        finally:
            c.close()
    return {r['field']: r['value'] for r in rows}


def notes(chat_id: int) -> dict:
    with learner.LOCK:
        c = _conn()
        try:
            rows = c.execute('SELECT kind, note FROM learner_notes WHERE chat_id=? ORDER BY updated_at DESC', (int(chat_id),)).fetchall()
        finally:
            c.close()
    out: dict = {}
    for r in rows:
        bucket = out.setdefault(r['kind'], [])
        if len(bucket) < 6:
            bucket.append(r['note'])
    return out


def profile_gaps(chat_id: int, skills: dict | None = None, note_map: dict | None = None, fact_map: dict | None = None) -> list:
    note_map = notes(chat_id) if note_map is None else note_map
    fact_map = facts(chat_id) if fact_map is None else fact_map
    skills = skill_profile(chat_id) if skills is None else skills
    gaps = []
    if not skills:
        gaps.append('skill levels (estimate them from the conversation, skill by skill)')
    if not (note_map.get('interest') or note_map.get('topic')):
        gaps.append('interests / favourite conversation topics')
    if not (note_map.get('need') or fact_map.get('occupation')):
        gaps.append('practical Spanish needs (work, study, travel...)')
    if 'speaking_confidence' not in fact_map:
        gaps.append('how confident they feel when speaking')
    if not note_map.get('goal'):
        try:
            account = learner.get_user_account(chat_id) or {}
        except Exception:
            account = {}
        if not account.get('learning_goal'):
            gaps.append('their personal learning goal')
    if 'daily_study_minutes' not in fact_map:
        gaps.append('how much time they can study per day')
    if not note_map.get('preference'):
        gaps.append('how they like to learn (explanations, examples, drills...)')
    return gaps


def due_reviews(chat_id: int, kind: str = 'all', limit: int = 6) -> dict:
    kind = _norm(kind, 20) or 'all'
    try:
        limit = max(1, min(10, int(float(limit or 6))))
    except (TypeError, ValueError):
        limit = 6
    now = _now()
    out: dict = {}
    with learner.LOCK:
        c = _conn()
        try:
            if kind in ('all', 'mistakes', 'pronunciation'):
                q = "SELECT * FROM mistake_patterns WHERE chat_id=? AND next_review_at<=? AND status NOT IN ('mastered','merged')"
                if kind == 'pronunciation':
                    q += " AND error_type IN ('pronunciation','word_stress','sentence_stress')"
                rows = c.execute(q + ' ORDER BY occurrences DESC, next_review_at ASC LIMIT ?', (int(chat_id), now, limit)).fetchall()
                out['mistakes' if kind != 'pronunciation' else 'pronunciation'] = [_pattern_view(r) for r in rows]
                if kind == 'all':
                    maint = c.execute("SELECT * FROM mistake_patterns WHERE chat_id=? AND status='mastered' AND next_review_at<=? LIMIT 2",
                                      (int(chat_id), now)).fetchall()
                    if maint:
                        out['maintenance'] = [_pattern_view(r) for r in maint]
            if kind in ('all', 'concepts', 'grammar'):
                rows = c.execute("SELECT * FROM concept_progress WHERE chat_id=? AND next_review_at<=? ORDER BY "
                                 "CASE state WHEN 'forgotten' THEN 0 WHEN 'practicing' THEN 1 ELSE 2 END, next_review_at LIMIT ?",
                                 (int(chat_id), now, limit)).fetchall()
                out['concepts'] = [_concept_view(r) for r in rows]
        finally:
            c.close()
    if kind in ('all', 'vocabulary'):
        words = []
        for v in learner.vocab_due(chat_id, limit=limit):
            words.append({'word': v['word'], 'meaning_vi': _clip(v.get('meaning'), 80), 'example': _clip(v.get('example'), 140),
                          'knowledge': v.get('knowledge') or 'new', 'status': v.get('status')})
        out['vocabulary'] = words
    if kind in ('all', 'grammar'):
        rows = learner.grammar_due(chat_id, limit=limit)
        out['grammar_topics'] = [{'topic': r.get('title') or r.get('topic_key'), 'status': r.get('status'),
                                  'common_mistake': _clip(r.get('common_mistake'), 140)} for r in rows][:limit]
    out['total_due'] = sum(len(v) for v in out.values() if isinstance(v, list))
    out['how_to_review'] = ('Bring ONE item into the conversation at a time. Make the learner produce it first (active recall: '
                            'describe the situation, do not show the answer); only then help. Record the result with '
                            'record_learning_event / record_vocab_usage so the interval adapts. Recognition is not recall.')
    return out


def review_items(chat_id: int, kind: str = 'all', limit: int = 6) -> dict:
    data = due_reviews(chat_id, kind, limit)
    if 'mistakes' in data and not data['mistakes']:
        data['mistakes'] = recurring_mistakes(chat_id, limit=3)
    return data


def learner_snapshot(chat_id: int, first_name: str | None = None, exclude_session_id=None) -> dict:
    student = learner.get_student(chat_id) or {}
    try:
        mastery = learner.get_lesson_mastery(chat_id)
    except Exception:
        mastery = {}
    skills = skill_profile(chat_id)
    rated = {k: v for k, v in skills.items() if v['scored'] >= 2}
    note_map, fact_map = notes(chat_id), facts(chat_id)
    try:
        vstats = learner.vocab_stats(chat_id)
    except Exception:
        vstats = {}
    reviews = due_reviews(chat_id, 'all', 5)
    return {
        'first_name': _clip(first_name, 40),
        'profile': {
            'level': str(student.get('level') or 'A1').upper(), 'target_level': str(student.get('target_level') or 'B1').upper(),
            'goal': student.get('goal') or '', 'teacher_style': student.get('teacher_style') or '',
            'correction_mode': student.get('correction_mode') or '', 'language_support': student.get('language_support') or '',
            'explanation_language': student.get('explanation_language') or '', 'daily_minutes': student.get('daily_minutes'),
        },
        'facts': fact_map,
        'skills': skills,
        'strongest': max(rated, key=lambda k: rated[k]['score']) if len(rated) >= 2 else None,
        'weakest': min(rated, key=lambda k: rated[k]['score']) if len(rated) >= 2 else None,
        'app_mastery': {k: round(float((v or {}).get('mastery') or 0)) for k, v in (mastery or {}).items()
                        if int((v or {}).get('attempts') or 0) > 0},
        'recurring_mistakes': recurring_mistakes(chat_id, limit=6),
        'recently_mastered': recently_mastered(chat_id, limit=5),
        'concepts_in_progress': concepts(chat_id, states=('introduced', 'understood', 'practicing', 'performing', 'forgotten'), limit=5),
        'other_recent_corrections': legacy_mistakes(chat_id, limit=3),
        'vocab_review': reviews.get('vocabulary', []),
        'vocab_stats': vstats,
        'grammar_review': [g['topic'] for g in reviews.get('grammar_topics', []) if g.get('topic')],
        'due_counts': {k: len(v) for k, v in reviews.items() if isinstance(v, list)},
        'history': learning_history(chat_id),
        'last_session': last_session(chat_id, exclude_session_id=exclude_session_id),
        'notes': note_map,
        'gaps': profile_gaps(chat_id, skills, note_map, fact_map),
        'sessions_completed': completed_sessions(chat_id, exclude_session_id),
    }


def record_voice_feedback(chat_id: int, result: dict, *, private: bool = True, source: str = 'telegram_voice') -> dict:
    out = {'saved': False, 'mistakes': [], 'pronunciation': [], 'skill': None}
    if not private:
        out['reason'] = 'not_private_chat'
        return out
    if not isinstance(result, dict):
        out['reason'] = 'no_feedback'
        return out
    seen = set()
    for m in (result.get('mistakes') if isinstance(result.get('mistakes'), list) else [])[:3]:
        if not isinstance(m, dict):
            continue
        key = (_norm(m.get('learner_said') or m.get('wrong'), 200), _norm(m.get('corrected') or m.get('correct'), 200))
        if key in seen:
            continue
        seen.add(key)
        r = log_mistake(chat_id, None, learner_said=m.get('learner_said') or m.get('wrong'), corrected=m.get('corrected') or m.get('correct'),
                        error_type=m.get('error_type'), pattern=m.get('pattern'), explanation=m.get('explanation'),
                        impact=m.get('impact'), source=source)
        if r.get('saved'):
            out['mistakes'].append({'label': r['label'], 'occurrences': r['occurrences'], 'recurring': r['is_recurring']})
    for p in (result.get('pronunciation_issues') if isinstance(result.get('pronunciation_issues'), list) else [])[:2]:
        if not isinstance(p, dict) or _norm(p.get('confidence'), 10) not in ('medium', 'high'):
            continue
        word = _clip(p.get('word'), 40)
        issue = _clip(p.get('issue'), 120)
        if not word or not issue:
            continue
        entry = error_taxonomy.get(error_taxonomy.PRON_TYPE_IDS.get(_norm(p.get('type'), 30).replace(' ', '_'), 'pron_general'))
        etype, label = entry.error_type, entry.label
        r = log_mistake(chat_id, None, learner_said=f'{word} - {issue}', corrected=f'{word} - {_clip(p.get("tip"), 160) or "model pronunciation"}',
                        error_type=etype, pattern=label, explanation=_clip(p.get('tip'), 200), skill='pronunciation',
                        impact='noticeable', source=source)
        if r.get('saved'):
            out['pronunciation'].append({'label': r['label'], 'word': word, 'occurrences': r['occurrences']})
    level = normalize_level(result.get('cefr_estimate'))
    transcript = _clip(result.get('transcript'), 400)
    if level and len(transcript.split()) >= 8:
        r = record_skill_evidence(chat_id, None, skill='speaking_fluency', outcome='observation', estimated_level=level,
                                  note=f'voice message ({len(transcript.split())} words)', source=source)
        if r.get('saved'):
            out['skill'] = {'skill': 'speaking_fluency', 'level': level}
    out['saved'] = bool(out['mistakes'] or out['pronunciation'] or out['skill'])
    return out
