import json
import math
import threading
import time
from datetime import datetime, timedelta
from functools import lru_cache

from system import clock, es_content, learner
from system.i18n import tr

DAY, MIN = 86400.0, 60.0
GRADES = {'again': 0, 'hard': 3, 'good': 4, 'easy': 5}
GOALS = (5, 10, 15, 20, 25, 30)
REMIND_AT = '20:00'
RETENTION_DAYS, RETENTION_MIN = 7, 20
SCHEMA = '''
CREATE TABLE IF NOT EXISTS words_progress(
  chat_id INTEGER NOT NULL, word_id TEXT NOT NULL, ease REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0, last_review REAL, next_review REAL, favorite INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(chat_id, word_id));
CREATE INDEX IF NOT EXISTS idx_words_due ON words_progress(chat_id, next_review);
CREATE TABLE IF NOT EXISTS words_settings(
  chat_id INTEGER PRIMARY KEY, daily_goal INTEGER NOT NULL DEFAULT 20, remind INTEGER NOT NULL DEFAULT 1, remind_at TEXT NOT NULL DEFAULT '20:00');
CREATE TABLE IF NOT EXISTS words_daily(
  chat_id INTEGER NOT NULL, day TEXT NOT NULL, new_count INTEGER NOT NULL DEFAULT 0, review_count INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(chat_id, day));
CREATE TABLE IF NOT EXISTS words_log(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, word_id TEXT NOT NULL, mode TEXT NOT NULL, ok INTEGER NOT NULL,
  interval_before REAL NOT NULL, ts REAL NOT NULL);
CREATE INDEX IF NOT EXISTS idx_words_log ON words_log(chat_id, ts);
'''
_READY = {'path': ''}
_LOCK = threading.Lock()


def init_db():
    path = str(getattr(learner, 'DB_PATH', ''))
    with _LOCK:
        if _READY['path'] == path:
            return
        c = learner.db()
        try:
            c.executescript(SCHEMA)
            c.commit()
        finally:
            c.close()
        _READY['path'] = path


def _conn():
    init_db()
    return learner.db()


def plan():
    return es_content.load('vocab')


def topic_items(topic_id):
    return es_content.load(f'vocab/{topic_id}')


@lru_cache(maxsize=1)
def order():
    return [i for day in plan()['days'] for i in day]


@lru_cache(maxsize=1)
def topic_of():
    return {i: t['id'] for t in plan()['topics'] for b in t['branches'] for i in b['items']}


def day_items(day):
    days = plan()['days']
    if not 1 <= int(day) <= len(days):
        raise ValueError('day')
    ids = days[int(day) - 1]
    rows = {x['id']: x for t in sorted({topic_of()[i] for i in ids}) for x in topic_items(t)}
    return [rows[i] for i in ids]


def today(now=None):
    return clock.date_at(time.time() if now is None else now)


def _round(x, nd):
    m = 10 ** nd
    return math.floor(x * m + 0.5) / m


def sm2(state, grade, now):
    q = GRADES[grade]
    ease = float(state.get('ease') or 2.5)
    interval = float(state.get('interval_days') or 0)
    reps, lapses = int(state.get('reps') or 0), int(state.get('lapses') or 0)
    if q < 3:
        if reps > 0 or interval >= 1:
            lapses += 1
        return {'ease': max(1.3, _round(ease - 0.2, 4)), 'interval_days': 0.0, 'reps': 0, 'lapses': lapses, 'next_review': now + 10 * MIN, 'last_review': now}
    if reps == 0:
        interval = {3: 1.0, 4: 1.0, 5: 4.0}[q]
    elif reps == 1:
        interval = {3: 3.0, 4: 6.0, 5: 8.0}[q]
    else:
        interval = max(interval + 1, _round(interval * {3: 1.2, 4: ease, 5: ease * 1.3}[q], 2))
    ease = max(1.3, _round(ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), 4))
    interval = min(interval, 3650.0)
    return {'ease': ease, 'interval_days': interval, 'reps': reps + 1, 'lapses': lapses, 'next_review': now + interval * DAY, 'last_review': now}


def status_of(row):
    if not row or not row['reviews']:
        return 'new'
    interval = float(row['interval_days'] or 0)
    return 'mastered' if interval >= 21 else 'review' if interval >= 6 else 'learning'


def _row(c, chat_id, word_id):
    r = c.execute('SELECT * FROM words_progress WHERE chat_id=? AND word_id=?', (chat_id, word_id)).fetchone()
    return dict(r) if r else {'chat_id': chat_id, 'word_id': word_id, 'ease': 2.5, 'interval_days': 0, 'reps': 0, 'lapses': 0, 'correct': 0, 'wrong': 0,
                              'reviews': 0, 'last_review': None, 'next_review': None, 'favorite': 0}


def _save(c, row):
    keys = list(row)
    c.execute(f"INSERT OR REPLACE INTO words_progress({','.join(keys)}) VALUES({','.join('?' * len(keys))})", list(row.values()))


def _public(row):
    return {k: row[k] for k in ('word_id', 'interval_days', 'reps', 'lapses', 'correct', 'wrong', 'reviews', 'next_review')} | {
        'favorite': bool(row['favorite']), 'status': status_of(row)}


def answer(chat_id, word_id, grade, mode='card', now=None):
    if word_id not in topic_of() or grade not in GRADES:
        raise ValueError('answer')
    now = time.time() if now is None else float(now)
    ok = GRADES[grade] >= 3
    c = _conn()
    try:
        row = _row(c, chat_id, word_id)
        fresh, before = not row['reviews'], float(row['interval_days'] or 0)
        early = ok and not fresh and (row['next_review'] or 0) > now and (mode != 'card' or before >= 1)
        if not early:
            row.update(sm2(row, grade, now))
        row['reviews'] += 1
        row['correct' if ok else 'wrong'] += 1
        _save(c, row)
        c.execute('INSERT INTO words_log(chat_id,word_id,mode,ok,interval_before,ts) VALUES(?,?,?,?,?,?)', (chat_id, word_id, str(mode)[:12], int(ok), before, now))
        c.execute('INSERT INTO words_daily(chat_id,day) VALUES(?,?) ON CONFLICT(chat_id,day) DO NOTHING', (chat_id, today(now)))
        c.execute('UPDATE words_daily SET new_count=new_count+?, review_count=review_count+?, correct=correct+?, wrong=wrong+? WHERE chat_id=? AND day=?',
                  (int(fresh), int(not fresh), int(ok), int(not ok), chat_id, today(now)))
        c.commit()
    finally:
        c.close()
    return _public(row)


def favorite(chat_id, word_id, on):
    if word_id not in topic_of():
        raise ValueError('word')
    c = _conn()
    try:
        row = _row(c, chat_id, word_id)
        row['favorite'] = int(bool(on))
        _save(c, row)
        c.commit()
    finally:
        c.close()
    return _public(row)


def settings(chat_id):
    c = _conn()
    try:
        c.execute('INSERT INTO words_settings(chat_id,remind_at) VALUES(?,?) ON CONFLICT(chat_id) DO NOTHING', (chat_id, REMIND_AT))
        c.commit()
        r = c.execute('SELECT * FROM words_settings WHERE chat_id=?', (chat_id,)).fetchone()
    finally:
        c.close()
    return {'daily_goal': r['daily_goal'], 'remind': bool(r['remind']), 'remind_at': r['remind_at']}


def update_settings(chat_id, daily_goal=None, remind=None, remind_at=None):
    cur = settings(chat_id)
    if daily_goal is not None:
        if type(daily_goal) is not int or daily_goal not in GOALS:
            raise ValueError('daily_goal')
        cur['daily_goal'] = daily_goal
    if remind is not None:
        cur['remind'] = bool(remind)
    if remind_at is not None:
        try:
            cur['remind_at'] = datetime.strptime(str(remind_at), '%H:%M').strftime('%H:%M')
        except ValueError:
            raise ValueError('remind_at')
    c = _conn()
    try:
        c.execute('UPDATE words_settings SET daily_goal=?, remind=?, remind_at=? WHERE chat_id=?', (cur['daily_goal'], int(cur['remind']), cur['remind_at'], chat_id))
        c.commit()
    finally:
        c.close()
    return cur


def rows(chat_id):
    c = _conn()
    try:
        return [dict(r) for r in c.execute('SELECT * FROM words_progress WHERE chat_id=?', (chat_id,)) if r['word_id'] in topic_of()]
    finally:
        c.close()


def retention(chat_id, now):
    c = _conn()
    try:
        r = c.execute("SELECT COUNT(*) n, SUM(ok) ok FROM words_log WHERE chat_id=? AND ts>=? AND interval_before>=1 AND mode<>'card'",
                      (chat_id, now - RETENTION_DAYS * DAY)).fetchone()
    finally:
        c.close()
    return _round(r['ok'] / r['n'], 3) if r['n'] >= RETENTION_MIN else None


def quota(goal, due, struggling, kept):
    if due > goal * 3 or struggling > 40:
        return 0, tr('bot.words.many_due')
    if due > goal * 2 or struggling > 25:
        return max(5, goal // 2), tr('bot.words.some_due')
    if kept is not None and kept < 0.75:
        return max(5, goal // 2), tr('bot.words.low_retention', pct=round(kept * 100))
    return goal, ''


def session(chat_id, now=None):
    now = time.time() if now is None else now
    goal = settings(chat_id)['daily_goal']
    seen = {r['word_id']: r for r in rows(chat_id) if r['reviews']}
    due = sorted((r for r in seen.values() if (r['next_review'] or 0) <= now), key=lambda r: r['next_review'] or 0)
    struggling = sum(1 for r in seen.values() if r['lapses'] >= 2 and float(r['interval_days'] or 0) < 6)
    limit, reason = quota(goal, len(due), struggling, retention(chat_id, now))
    learned = counts(chat_id, now)['new_count']
    left = [i for i in order() if i not in seen]
    days = plan()['days']
    plan_day = next((n for n, day in enumerate(days, 1) if left and left[0] in day), len(days))
    return {'due': [r['word_id'] for r in due], 'new': left[:max(0, limit - learned)], 'goal': goal, 'quota': min(limit, learned + len(left)), 'reason': reason,
            'learned_today': learned, 'started': len(seen), 'total': len(order()), 'plan_day': plan_day, 'days': len(days), 'finished': not left}


def counts(chat_id, now=None):
    c = _conn()
    try:
        r = c.execute('SELECT new_count, review_count FROM words_daily WHERE chat_id=? AND day=?', (chat_id, today(now))).fetchone()
    finally:
        c.close()
    return dict(r) if r else {'new_count': 0, 'review_count': 0}


def daily(chat_id, since, until):
    c = _conn()
    try:
        return [dict(r) for r in c.execute('SELECT day, new_count, review_count FROM words_daily WHERE chat_id=? AND day>=? AND day<=?', (chat_id, since, until))]
    finally:
        c.close()


def streak(chat_id, now=None):
    end = today(now)
    days = {d['day'] for d in daily(chat_id, '0000', end) if d['new_count'] or d['review_count']}
    at = datetime.strptime(end, '%Y-%m-%d')
    if end not in days:
        at -= timedelta(days=1)
    n = 0
    while at.strftime('%Y-%m-%d') in days:
        n, at = n + 1, at - timedelta(days=1)
    return n


def state(chat_id, now=None):
    return {'settings': settings(chat_id), 'progress': [_public(r) for r in rows(chat_id)], 'session': session(chat_id, now), 'streak': streak(chat_id, now)}


def hub(chat_id, now):
    s = session(chat_id, now)
    done = counts(chat_id, now)
    return {'due': len(s['due']), 'oldest_due': min((r['next_review'] for r in rows(chat_id) if r['word_id'] in s['due'][:1]), default=None),
            'learned_today': done['new_count'], 'reviewed_today': done['review_count'], 'quota': s['quota'], 'started': s['started']}


def reminder(chat_id):
    s = settings(chat_id)
    return {'time': s['remind_at']} if s['remind'] else None


def snapshot(chat_id):
    s = session(chat_id)
    return {k: s[k] for k in ('learned_today', 'quota', 'goal', 'plan_day', 'days', 'started', 'total', 'finished')} | {'due': len(s['due'])}


def digest_source(day, locale):
    texts = []
    for x in day_items(day):
        es = x['es'] if isinstance(x['es'], str) else x['es'][locale]
        texts.append((x['id'], es))
    return json.dumps([plan()['version'], locale, texts], ensure_ascii=False)
