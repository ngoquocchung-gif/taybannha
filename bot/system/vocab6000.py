import datetime
import json
import math
import os
import re
import threading
import time
from functools import lru_cache

from system import config, learner
from system.i18n import tr

DATA_DIR = config.ROOT / 'webapp' / 'vocab6000' / 'data'
DAY = 86400.0
MIN = 60.0
GRADES = {'again': 0, 'hard': 3, 'good': 4, 'easy': 5}
GOALS = (10, 15, 20, 25, 30)
LEVELS = ('A1', 'A2', 'B1', 'B2', 'C1')
TZ_OFFSET_HOURS = float(os.getenv('VOCAB6000_TZ_OFFSET', os.getenv('REVIEW_TZ_OFFSET', '7')) or 7)
ACCESS = (os.getenv('VOCAB6000_ACCESS', 'all') or 'all').strip().lower()
ENRICH_ENABLED = (os.getenv('VOCAB6000_AI_ENRICH', 'true') or 'true').strip().lower() not in ('0', 'false', 'off', 'no')
PUSH_ENABLED = (os.getenv('VOCAB6000_DAILY_PUSH', 'on') or 'on').strip().lower() not in ('0', 'false', 'off', 'no')
ENRICH_PER_USER_HOUR = int(os.getenv('VOCAB6000_ENRICH_PER_HOUR', '60') or 60)
_ENRICH_LOCK = threading.Semaphore(int(os.getenv('VOCAB6000_ENRICH_CONCURRENCY', '2') or 2))
_RATE = {}
_RATE_LOCK = threading.Lock()


def _json(name):
    with open(DATA_DIR / name, encoding='utf-8') as f:
        return json.load(f)


@lru_cache(maxsize=1)
def topics():
    return _json('topics.json')


@lru_cache(maxsize=1)
def index():
    data = _json('index.json')
    rows = data['rows']
    return {r[0]: {'id': r[0], 'word': r[1], 'meaning_vi': r[2], 'topic_id': r[3], 'branch_id': r[4], 'cefr': r[5], 'ipa': r[6]} for r in rows}


@lru_cache(maxsize=1)
def plan():
    return _json('plan.json')


@lru_cache(maxsize=40)
def topic_words(topic_id):
    num = int(str(topic_id).lstrip('T'))
    data = _json(f'vocabulary/topic-{num:02d}.json')
    return {w['id']: w for w in data['words']}


def word(word_id):
    meta = index().get(word_id)
    if not meta:
        return None
    return topic_words(meta['topic_id']).get(word_id)


@lru_cache(maxsize=1)
def _word_days():
    return {wid: d['day'] for d in plan()['days'] for wid in d['new']}


def word_day(word_id):
    return _word_days().get(word_id)


def day_words(day):
    days = plan()['days']
    if not 1 <= int(day) <= len(days):
        raise ValueError(tr('bot.vocab6000.ngay_phai_tu_1_den', days=len(days)))
    return [w for w in (word(x) for x in days[int(day) - 1]['new']) if w]


def topic_name(topic_id):
    for t in topics()['topics']:
        if t['id'] == topic_id:
            return t
    return None


SCHEMA = '''
CREATE TABLE IF NOT EXISTS v6_progress(
  chat_id INTEGER NOT NULL, word_id TEXT NOT NULL, ease REAL NOT NULL DEFAULT 2.5, interval_days REAL NOT NULL DEFAULT 0,
  reps INTEGER NOT NULL DEFAULT 0, lapses INTEGER NOT NULL DEFAULT 0, correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0,
  reviews INTEGER NOT NULL DEFAULT 0, last_review REAL, next_review REAL, favorite INTEGER NOT NULL DEFAULT 0, updated_at REAL,
  PRIMARY KEY(chat_id, word_id));
CREATE INDEX IF NOT EXISTS idx_v6_progress_due ON v6_progress(chat_id, next_review);
CREATE TABLE IF NOT EXISTS v6_settings(
  chat_id INTEGER PRIMARY KEY, daily_goal INTEGER NOT NULL DEFAULT 20, accent TEXT NOT NULL DEFAULT 'us', sync_consent INTEGER NOT NULL DEFAULT 1,
  started_at REAL, updated_at REAL);
CREATE TABLE IF NOT EXISTS v6_daily(
  chat_id INTEGER NOT NULL, day TEXT NOT NULL, new_count INTEGER NOT NULL DEFAULT 0, review_count INTEGER NOT NULL DEFAULT 0,
  correct INTEGER NOT NULL DEFAULT 0, wrong INTEGER NOT NULL DEFAULT 0, seconds INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(chat_id, day));
CREATE TABLE IF NOT EXISTS v6_quiz_results(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, kind TEXT NOT NULL, topic_id TEXT, total INTEGER NOT NULL,
  correct INTEGER NOT NULL, wrong_ids TEXT, created_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS idx_v6_quiz_chat ON v6_quiz_results(chat_id, created_at);
CREATE TABLE IF NOT EXISTS v6_skill_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, skill TEXT NOT NULL, correct INTEGER NOT NULL, created_at REAL NOT NULL);
CREATE INDEX IF NOT EXISTS idx_v6_skill_chat ON v6_skill_events(chat_id, skill, created_at);
CREATE TABLE IF NOT EXISTS v6_push(
  chat_id INTEGER PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, hhmm TEXT NOT NULL DEFAULT '20:00',
  last_sent_day TEXT, last_status TEXT, last_ids TEXT, updated_at REAL);
CREATE TABLE IF NOT EXISTS v6_enrich(
  word_id TEXT PRIMARY KEY, data TEXT NOT NULL, model TEXT, created_at REAL NOT NULL);
'''
_INIT = False
_INIT_LOCK = threading.Lock()


def init_db():
    global _INIT
    key = str(getattr(learner, 'DB_PATH', ''))
    if _INIT == key:
        return
    with _INIT_LOCK:
        if _INIT == key:
            return
        c = learner.db()
        try:
            c.executescript(SCHEMA)
            c.commit()
        finally:
            c.close()
        _INIT = key


def _conn():
    init_db()
    return learner.db()


def today(now=None):
    now = time.time() if now is None else now
    return datetime.datetime.fromtimestamp(now + TZ_OFFSET_HOURS * 3600, datetime.timezone.utc).strftime('%Y-%m-%d')


def _r(x, nd):
    m = 10 ** nd
    return math.floor(x * m + 0.5) / m


def sm2(state, grade, now):
    q = GRADES[grade] if isinstance(grade, str) else int(grade)
    ease = float(state.get('ease') or 2.5)
    interval = float(state.get('interval_days') or 0)
    reps = int(state.get('reps') or 0)
    lapses = int(state.get('lapses') or 0)
    if q < 3:
        if reps > 0 or interval >= 1:
            lapses += 1
        reps = 0
        interval = 0.0
        ease = max(1.3, _r(ease - 0.2, 4))
        nxt = now + 10 * MIN
    else:
        if reps == 0:
            interval = {3: 1.0, 4: 1.0, 5: 4.0}[q]
        elif reps == 1:
            interval = {3: 3.0, 4: 6.0, 5: 8.0}[q]
        else:
            factor = {3: 1.2, 4: ease, 5: ease * 1.3}[q]
            interval = max(interval + 1, _r(interval * factor, 2))
        ease = max(1.3, _r(ease + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)), 4))
        reps += 1
        interval = min(interval, 3650.0)
        nxt = now + interval * DAY
    return {'ease': ease, 'interval_days': interval, 'reps': reps, 'lapses': lapses, 'next_review': nxt, 'last_review': now}


def status_of(row, now=None):
    if not row or not row.get('reviews'):
        return 'new'
    interval = float(row.get('interval_days') or 0)
    if interval >= 21:
        return 'mastered'
    if interval >= 6:
        return 'review'
    return 'learning'


def mastery_level(row):
    if not row or not row.get('reviews'):
        return 0
    interval = float(row.get('interval_days') or 0)
    if interval >= 60:
        return 5
    if interval >= 21:
        return 4
    if interval >= 6:
        return 3
    if interval >= 1:
        return 2
    return 1


def _row(c, chat_id, word_id):
    r = c.execute('SELECT * FROM v6_progress WHERE chat_id=? AND word_id=?', (chat_id, word_id)).fetchone()
    return dict(r) if r else None


def _bump_daily(c, chat_id, now, new=0, review=0, correct=0, wrong=0, seconds=0):
    d = today(now)
    c.execute('INSERT INTO v6_daily(chat_id,day) VALUES(?,?) ON CONFLICT(chat_id,day) DO NOTHING', (chat_id, d))
    c.execute('UPDATE v6_daily SET new_count=new_count+?, review_count=review_count+?, correct=correct+?, wrong=wrong+?, seconds=seconds+? WHERE chat_id=? AND day=?',
              (new, review, correct, wrong, int(seconds), chat_id, d))


def progress_row(chat_id, word_id):
    c = _conn()
    try:
        r = _row(c, chat_id, word_id)
    finally:
        c.close()
    return dict(r) if r else None


def review(chat_id, word_id, grade, now=None, source='flashcard', count_daily=True):
    if word_id not in index():
        raise ValueError('unknown word')
    if grade not in GRADES:
        raise ValueError('bad grade')
    now = time.time() if now is None else float(now)
    c = _conn()
    try:
        old = _row(c, chat_id, word_id) or {'ease': 2.5, 'interval_days': 0, 'reps': 0, 'lapses': 0, 'correct': 0, 'wrong': 0, 'reviews': 0, 'favorite': 0}
        is_new = not old.get('reviews')
        upd = sm2(old, grade, now)
        ok = GRADES[grade] >= 3
        c.execute('''INSERT INTO v6_progress(chat_id,word_id,ease,interval_days,reps,lapses,correct,wrong,reviews,last_review,next_review,favorite,updated_at)
                     VALUES(?,?,?,?,?,?,?,?,1,?,?,?,?)
                     ON CONFLICT(chat_id,word_id) DO UPDATE SET ease=excluded.ease, interval_days=excluded.interval_days, reps=excluded.reps,
                     lapses=excluded.lapses, correct=v6_progress.correct+?, wrong=v6_progress.wrong+?, reviews=v6_progress.reviews+1,
                     last_review=excluded.last_review, next_review=excluded.next_review, updated_at=excluded.updated_at''',
                  (chat_id, word_id, upd['ease'], upd['interval_days'], upd['reps'], upd['lapses'], int(ok), int(not ok), now, upd['next_review'],
                   int(old.get('favorite') or 0), now, int(ok), int(not ok)))
        if count_daily:
            _bump_daily(c, chat_id, now, new=int(is_new), review=int(not is_new), correct=int(ok), wrong=int(not ok))
        c.execute('INSERT INTO v6_skill_events(chat_id,skill,correct,created_at) VALUES(?,?,?,?)', (chat_id, 'vocabulary', int(ok), now))
        c.commit()
        r = _row(c, chat_id, word_id)
    finally:
        c.close()
    return _public(r, now)


def _public(r, now=None):
    if not r:
        return None
    return {'word_id': r['word_id'], 'ease': r['ease'], 'interval_days': r['interval_days'], 'reps': r['reps'], 'lapses': r['lapses'],
            'correct': r['correct'], 'wrong': r['wrong'], 'reviews': r['reviews'], 'last_review': r['last_review'], 'next_review': r['next_review'],
            'favorite': bool(r['favorite']), 'status': status_of(r, now), 'mastery': mastery_level(r)}


def set_favorite(chat_id, word_id, fav):
    if word_id not in index():
        raise ValueError('unknown word')
    now = time.time()
    c = _conn()
    try:
        c.execute('''INSERT INTO v6_progress(chat_id,word_id,favorite,updated_at) VALUES(?,?,?,?)
                     ON CONFLICT(chat_id,word_id) DO UPDATE SET favorite=excluded.favorite, updated_at=excluded.updated_at''',
                  (chat_id, word_id, int(bool(fav)), now))
        c.commit()
        return _public(_row(c, chat_id, word_id), now)
    finally:
        c.close()


def get_settings(chat_id):
    c = _conn()
    try:
        r = c.execute('SELECT * FROM v6_settings WHERE chat_id=?', (chat_id,)).fetchone()
        if not r:
            now = time.time()
            c.execute('INSERT OR IGNORE INTO v6_settings(chat_id,started_at,updated_at) VALUES(?,?,?)', (chat_id, now, now))
            c.commit()
            r = c.execute('SELECT * FROM v6_settings WHERE chat_id=?', (chat_id,)).fetchone()
        return {'daily_goal': r['daily_goal'], 'accent': r['accent'], 'sync_consent': bool(r['sync_consent']), 'started_at': r['started_at']}
    finally:
        c.close()


def update_settings(chat_id, daily_goal=None, accent=None, sync_consent=None):
    get_settings(chat_id)
    fields, vals = [], []
    if daily_goal is not None:
        g = int(daily_goal)
        if g not in GOALS:
            raise ValueError('daily_goal must be one of 10,15,20,25,30')
        fields.append('daily_goal=?'); vals.append(g)
    if accent is not None:
        if accent not in ('uk', 'us'):
            raise ValueError('accent must be uk or us')
        fields.append('accent=?'); vals.append(accent)
    if sync_consent is not None:
        fields.append('sync_consent=?'); vals.append(int(bool(sync_consent)))
    if fields:
        c = _conn()
        try:
            c.execute(f"UPDATE v6_settings SET {', '.join(fields)}, updated_at=? WHERE chat_id=?", (*vals, time.time(), chat_id))
            c.commit()
        finally:
            c.close()
    return get_settings(chat_id)


def progress_rows(chat_id):
    c = _conn()
    try:
        return [dict(r) for r in c.execute('SELECT * FROM v6_progress WHERE chat_id=?', (chat_id,)).fetchall()]
    finally:
        c.close()


def daily_rows(chat_id, days=120):
    c = _conn()
    try:
        return [dict(r) for r in c.execute('SELECT * FROM v6_daily WHERE chat_id=? ORDER BY day DESC LIMIT ?', (chat_id, days)).fetchall()]
    finally:
        c.close()


def streak(daily, now=None):
    days = {d['day'] for d in daily if (d['new_count'] or d['review_count'])}
    if not days:
        return 0
    cur = datetime.date.fromisoformat(today(now))
    if cur.isoformat() not in days:
        cur -= datetime.timedelta(days=1)
    n = 0
    while cur.isoformat() in days:
        n += 1
        cur -= datetime.timedelta(days=1)
    return n


def adaptive_new_quota(goal, due_count, struggling):
    quota = goal
    reason = ''
    if due_count > goal * 3 or struggling > 40:
        quota = 0
        reason = tr('bot.vocab6000.ban_co_qua_nhieu_tu_can')
    elif due_count > goal * 2 or struggling > 25:
        quota = max(5, goal // 2)
        reason = tr('bot.vocab6000.so_tu_can_on_kha_nhieu')
    return quota, reason


CHECK_PER_DAY = 10


def retention_quota(quota, reason, goal, ret):
    if ret is not None and ret < 0.75 and quota > max(5, goal // 2):
        return max(5, goal // 2), tr('bot.vocab6000.ty_le_nho_7_ngay_qua', ret=round(ret * 100))
    return quota, reason


def today_session(chat_id, now=None):
    now = time.time() if now is None else now
    s = get_settings(chat_id)
    rows = {r['word_id']: r for r in progress_rows(chat_id)}
    due = sorted((r for r in rows.values() if r['reviews'] and r['next_review'] and r['next_review'] <= now), key=lambda r: r['next_review'])
    struggling = sum(1 for r in rows.values() if r['reviews'] and r['lapses'] >= 2 and float(r['interval_days'] or 0) < 6)
    quota, reason = adaptive_new_quota(s['daily_goal'], len(due), struggling)
    from system import vocab6000_smart as smart
    ret, ret_n = smart.retention(smart.events(chat_id, now - 7 * 86400), now)
    quota, reason = retention_quota(quota, reason, s['daily_goal'], ret)
    skip = set(smart.skip_levels(chat_id))
    d = today(now)
    learned_today = next((x['new_count'] for x in daily_rows(chat_id, 1) if x['day'] == d), 0)
    remaining = max(0, quota - learned_today)
    new_ids, check_ids = [], []
    idx = index()
    for wid in plan()['order']:
        if len(new_ids) >= remaining and (not skip or len(check_ids) >= CHECK_PER_DAY):
            break
        r = rows.get(wid)
        if r and r['reviews']:
            continue
        if idx[wid]['cefr'] in skip:
            if len(check_ids) < CHECK_PER_DAY:
                check_ids.append(wid)
            continue
        if len(new_ids) < remaining:
            new_ids.append(wid)
    started = sum(1 for r in rows.values() if r['reviews'])
    plan_day = min(300, started // 20 + 1)
    return {'due': [r['word_id'] for r in due], 'new': new_ids, 'new_quota': quota, 'learned_today': learned_today,
            'reduced': quota < s['daily_goal'], 'reason': reason, 'goal': s['daily_goal'], 'plan_day': plan_day,
            'phase': (plan_day - 1) // 75 + 1, 'check': check_ids, 'retention': ret, 'retention_n': ret_n, 'skip_levels': sorted(skip)}


def next_card(chat_id, now=None):
    sess = today_session(chat_id, now)
    if sess['due']:
        return sess['due'][0], 'review', sess
    if sess['new']:
        return sess['new'][0], 'new', sess
    return None, None, sess


def skill_scores(chat_id, window=200):
    c = _conn()
    try:
        out = {}
        for skill in ('vocabulary', 'listening', 'speaking'):
            rows = c.execute('SELECT correct FROM v6_skill_events WHERE chat_id=? AND skill=? ORDER BY id DESC LIMIT ?', (chat_id, skill, window)).fetchall()
            out[skill] = {'attempts': len(rows), 'score': round(100 * sum(r['correct'] for r in rows) / len(rows)) if rows else None}
        return out
    finally:
        c.close()


def record_skill(chat_id, skill, correct, now=None):
    if skill not in ('listening', 'speaking', 'vocabulary'):
        raise ValueError('bad skill')
    c = _conn()
    try:
        c.execute('INSERT INTO v6_skill_events(chat_id,skill,correct,created_at) VALUES(?,?,?,?)', (chat_id, skill, int(bool(correct)), now or time.time()))
        c.commit()
    finally:
        c.close()


def add_seconds(chat_id, seconds, now=None):
    seconds = max(0, min(int(seconds or 0), 600))
    if not seconds:
        return
    c = _conn()
    try:
        _bump_daily(c, chat_id, now or time.time(), seconds=seconds)
        c.commit()
    finally:
        c.close()


def save_quiz(chat_id, kind, topic_id, answers, now=None, schedule=True):
    now = now or time.time()
    valid = [a for a in answers if isinstance(a, dict) and a.get('word_id') in index()]
    total = len(answers)
    correct = sum(1 for a in answers if a.get('correct'))
    wrong_ids = sorted({a['word_id'] for a in valid if not a.get('correct')})
    for a in valid:
        if schedule:
            review(chat_id, a['word_id'], 'good' if a.get('correct') else 'again', now, source='quiz')
        if a.get('skill') in ('listening', 'speaking'):
            record_skill(chat_id, a['skill'], a.get('correct'), now)
    c = _conn()
    try:
        cur = c.execute('INSERT INTO v6_quiz_results(chat_id,kind,topic_id,total,correct,wrong_ids,created_at) VALUES(?,?,?,?,?,?,?)',
                        (chat_id, str(kind)[:40], (topic_id or None), total, correct, json.dumps(wrong_ids), now))
        c.commit()
        qid = cur.lastrowid
    finally:
        c.close()
    return {'id': qid, 'total': total, 'correct': correct, 'wrong_ids': wrong_ids,
            'suggest': [{'word_id': w, 'word': index()[w]['word'], 'meaning_vi': index()[w]['meaning_vi']} for w in wrong_ids[:20]]}


def quiz_history(chat_id, limit=30):
    c = _conn()
    try:
        return [dict(r) for r in c.execute('SELECT id,kind,topic_id,total,correct,wrong_ids,created_at FROM v6_quiz_results WHERE chat_id=? ORDER BY id DESC LIMIT ?', (chat_id, limit)).fetchall()]
    finally:
        c.close()


def dashboard(chat_id, now=None):
    now = time.time() if now is None else now
    rows = progress_rows(chat_id)
    idx = index()
    counts = {'new': 0, 'learning': 0, 'review': 0, 'mastered': 0}
    by_topic = {t['id']: {'learned': 0, 'mastered': 0, 'total': t['count']} for t in topics()['topics']}
    by_level = {lv: {'learned': 0, 'mastered': 0, 'total': 0} for lv in LEVELS}
    for meta in idx.values():
        by_level[meta['cefr']]['total'] += 1
    due = 0
    favs = 0
    for r in rows:
        favs += int(bool(r['favorite']))
        if not r['reviews']:
            continue
        st = status_of(r, now)
        counts[st] += 1
        meta = idx.get(r['word_id'])
        if not meta:
            continue
        by_topic[meta['topic_id']]['learned'] += 1
        by_level[meta['cefr']]['learned'] += 1
        if st == 'mastered':
            by_topic[meta['topic_id']]['mastered'] += 1
            by_level[meta['cefr']]['mastered'] += 1
        if r['next_review'] and r['next_review'] <= now:
            due += 1
    learned = counts['learning'] + counts['review'] + counts['mastered']
    daily = daily_rows(chat_id, 120)
    quizzes = quiz_history(chat_id, 50)
    return {'total': len(idx), 'learned': learned, 'mastered': counts['mastered'], 'learning': counts['learning'], 'review': counts['review'],
            'due': due, 'not_started': len(idx) - learned, 'favorites': favs, 'streak': streak(daily, now),
            'study_seconds': sum(d['seconds'] for d in daily), 'daily': daily, 'by_topic': by_topic, 'by_level': by_level,
            'quiz_avg': round(100 * sum(q['correct'] for q in quizzes) / max(1, sum(q['total'] for q in quizzes))) if quizzes else None,
            'skills': skill_scores(chat_id), 'quizzes': quizzes[:10]}


def export_backup(chat_id):
    from system import vocab6000_smart as smart
    return {'format': 'vocab6000-backup', 'version': 2, 'exported_at': time.time(), 'settings': get_settings(chat_id), 'smart': smart.export_smart(chat_id),
            'progress': [{k: r[k] for k in ('word_id', 'ease', 'interval_days', 'reps', 'lapses', 'correct', 'wrong', 'reviews', 'last_review', 'next_review', 'favorite')}
                         for r in progress_rows(chat_id)],
            'daily': daily_rows(chat_id, 400), 'quizzes': quiz_history(chat_id, 500)}


def import_backup(chat_id, data, mode='merge'):
    if not isinstance(data, dict) or data.get('format') != 'vocab6000-backup':
        raise ValueError(tr('bot.vocab6000.file_sao_luu_khong_dung_dinh'))
    items = data.get('progress') or []
    if not isinstance(items, list) or len(items) > 20000:
        raise ValueError(tr('bot.vocab6000.du_lieu_tien_do_khong_hop'))
    idx = index()
    clean = []
    for it in items:
        if not isinstance(it, dict) or it.get('word_id') not in idx:
            continue
        try:
            clean.append((float(it.get('ease') or 2.5), float(it.get('interval_days') or 0), int(it.get('reps') or 0), int(it.get('lapses') or 0),
                          int(it.get('correct') or 0), int(it.get('wrong') or 0), int(it.get('reviews') or 0),
                          float(it['last_review']) if it.get('last_review') else None, float(it['next_review']) if it.get('next_review') else None,
                          int(bool(it.get('favorite'))), it['word_id']))
        except (TypeError, ValueError):
            continue
    now = time.time()
    c = _conn()
    try:
        if mode == 'replace':
            c.execute('DELETE FROM v6_progress WHERE chat_id=?', (chat_id,))
        for ease, iv, reps, lapses, cor, wr, rv, lr, nr, fav, wid in clean:
            old = _row(c, chat_id, wid)
            if old and mode == 'merge' and (old.get('last_review') or 0) >= (lr or 0):
                continue
            c.execute('''INSERT INTO v6_progress(chat_id,word_id,ease,interval_days,reps,lapses,correct,wrong,reviews,last_review,next_review,favorite,updated_at)
                         VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(chat_id,word_id) DO UPDATE SET ease=excluded.ease, interval_days=excluded.interval_days,
                         reps=excluded.reps, lapses=excluded.lapses, correct=excluded.correct, wrong=excluded.wrong, reviews=excluded.reviews,
                         last_review=excluded.last_review, next_review=excluded.next_review, favorite=excluded.favorite, updated_at=excluded.updated_at''',
                      (chat_id, wid, max(1.3, ease), max(0.0, iv), reps, lapses, cor, wr, rv, lr, nr, fav, now))
        for d in (data.get('daily') or [])[:400]:
            if isinstance(d, dict) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', str(d.get('day', ''))):
                c.execute('''INSERT INTO v6_daily(chat_id,day,new_count,review_count,correct,wrong,seconds) VALUES(?,?,?,?,?,?,?)
                             ON CONFLICT(chat_id,day) DO UPDATE SET new_count=MAX(new_count,excluded.new_count), review_count=MAX(review_count,excluded.review_count),
                             correct=MAX(correct,excluded.correct), wrong=MAX(wrong,excluded.wrong), seconds=MAX(seconds,excluded.seconds)''',
                          (chat_id, d['day'], int(d.get('new_count') or 0), int(d.get('review_count') or 0), int(d.get('correct') or 0),
                           int(d.get('wrong') or 0), int(d.get('seconds') or 0)))
        c.commit()
    finally:
        c.close()
    st = data.get('settings') or {}
    try:
        update_settings(chat_id, daily_goal=st.get('daily_goal') if st.get('daily_goal') in GOALS else None,
                        accent=st.get('accent') if st.get('accent') in ('uk', 'us') else None)
    except ValueError:
        pass
    from system import vocab6000_smart as smart
    sm = smart.import_smart(chat_id, data.get('smart') or {}, mode)
    return {'imported': len(clean), 'events': sm['events']}


def _enrich_key(word_id):
    from system import i18n
    lang = i18n.support()
    return word_id if lang == 'vi' else f'{word_id}@{lang}'


def get_enrichment(word_id):
    c = _conn()
    try:
        r = c.execute('SELECT data, model, created_at FROM v6_enrich WHERE word_id=?', (_enrich_key(word_id),)).fetchone()
        if not r:
            return None
        d = json.loads(r['data'])
        d['_model'] = r['model']
        d['_created_at'] = r['created_at']
        return d
    finally:
        c.close()


def _rate_ok(chat_id):
    now = time.time()
    with _RATE_LOCK:
        q = [t for t in _RATE.get(chat_id, []) if now - t < 3600]
        if len(q) >= ENRICH_PER_USER_HOUR:
            _RATE[chat_id] = q
            return False
        q.append(now)
        _RATE[chat_id] = q
        return True


def _forms(w):
    w = w.lower()
    base = [w, w + 's', w + 'es', w + 'ed', w + 'd', w + 'ing', w + 'er', w + 'est', w + 'ly']
    if w.endswith('e'):
        base += [w[:-1] + 'ing', w[:-1] + 'ed']
    if w.endswith('y'):
        base += [w[:-1] + 'ies', w[:-1] + 'ied', w[:-1] + 'ier', w[:-1] + 'iest', w[:-1] + 'ily']
    if len(w) > 2 and w[-1] not in 'aeiouwxy' and w[-2] in 'aeiou' and w[-3] not in 'aeiou':
        base += [w + w[-1] + 'ing', w + w[-1] + 'ed', w + w[-1] + 'er']
    irregular = {'be': ['am', 'is', 'are', 'was', 'were', 'been', 'being'], 'go': ['went', 'gone'], 'have': ['has', 'had'], 'do': ['did', 'done', 'does'],
                 'make': ['made'], 'take': ['took', 'taken'], 'get': ['got', 'gotten'], 'come': ['came'], 'see': ['saw', 'seen'], 'know': ['knew', 'known'],
                 'give': ['gave', 'given'], 'find': ['found'], 'think': ['thought'], 'tell': ['told'], 'become': ['became'], 'leave': ['left'], 'feel': ['felt'],
                 'bring': ['brought'], 'begin': ['began', 'begun'], 'keep': ['kept'], 'hold': ['held'], 'write': ['wrote', 'written'], 'stand': ['stood'],
                 'hear': ['heard'], 'let': ['let'], 'mean': ['meant'], 'set': ['set'], 'meet': ['met'], 'run': ['ran'], 'pay': ['paid'], 'sit': ['sat'],
                 'speak': ['spoke', 'spoken'], 'lie': ['lay', 'lain', 'lied', 'lying'], 'lead': ['led'], 'read': ['read'], 'grow': ['grew', 'grown'],
                 'lose': ['lost'], 'fall': ['fell', 'fallen'], 'send': ['sent'], 'build': ['built'], 'understand': ['understood'], 'draw': ['drew', 'drawn'],
                 'break': ['broke', 'broken'], 'spend': ['spent'], 'cut': ['cut'], 'rise': ['rose', 'risen'], 'drive': ['drove', 'driven'], 'buy': ['bought'],
                 'wear': ['wore', 'worn'], 'choose': ['chose', 'chosen'], 'eat': ['ate', 'eaten'], 'teach': ['taught'], 'catch': ['caught'], 'fly': ['flew', 'flown'],
                 'sell': ['sold'], 'win': ['won'], 'sing': ['sang', 'sung'], 'swim': ['swam', 'swum'], 'drink': ['drank', 'drunk'], 'sleep': ['slept'],
                 'forget': ['forgot', 'forgotten'], 'steal': ['stole', 'stolen'], 'throw': ['threw', 'thrown'], 'feed': ['fed'], 'fight': ['fought'],
                 'child': ['children'], 'man': ['men'], 'woman': ['women'], 'person': ['people'], 'tooth': ['teeth'], 'foot': ['feet'], 'mouse': ['mice']}
    base += irregular.get(w, [])
    return base


def example_contains(example, w):
    text = (example or '').lower()
    if ' ' in w.strip():
        parts = w.lower().split()
        return all(re.search(r'\b' + re.escape(p), text) for p in parts if p not in ('a', 'the', 'your', "someone's", 'someone'))
    return any(re.search(r"(?<![a-z])" + re.escape(f) + r"(?![a-z])", text) for f in _forms(w))


def _clean_list(v, n, maxlen=80):
    out = []
    if isinstance(v, list):
        for x in v:
            if isinstance(x, str) and x.strip() and len(x) <= maxlen and x.strip() not in out:
                out.append(x.strip())
            if len(out) >= n:
                break
    return out


def _clean_pairs(v, n):
    out = []
    if isinstance(v, list):
        for x in v:
            if isinstance(x, dict) and isinstance(x.get('en'), str) and isinstance(x.get('vi'), str) and 3 < len(x['en']) <= 200 and x['vi'].strip():
                out.append({'en': x['en'].strip(), 'vi': x['vi'].strip()[:240]})
            if len(out) >= n:
                break
    return out


def validate_enrichment(w, data):
    if not isinstance(data, dict):
        raise ValueError('not an object')
    ex = str(data.get('example_en') or '').strip()
    exvi = str(data.get('example_vi') or '').strip()
    if not ex or not exvi or len(ex) > 220 or not example_contains(ex, w['word']):
        raise ValueError('example does not contain the headword')
    if not re.match(r'^[A-Z0-9"\'“]', ex) or not re.search(r'[.!?]["”\']?$', ex):
        raise ValueError('example is not a full sentence')
    speaking = [p for p in _clean_pairs(data.get('speaking_examples'), 3) if example_contains(p['en'], w['word'])]
    return {
        'example_en': ex, 'example_vi': exvi[:240], 'example_context': str(data.get('example_context') or '').strip()[:120],
        'collocations': _clean_list(data.get('collocations'), 6), 'synonyms': _clean_list(data.get('synonyms'), 5, 40),
        'antonyms': _clean_list(data.get('antonyms'), 4, 40), 'usage_note': str(data.get('usage_note') or '').strip()[:300],
        'common_mistakes': _clean_list(data.get('common_mistakes'), 3, 240), 'speaking_examples': speaking,
        'question_examples': _clean_pairs(data.get('question_examples'), 2), 'answer_examples': _clean_pairs(data.get('answer_examples'), 2),
    }


def _prompt(w):
    t = topic_name(w['topic_id']) or {}
    from system import language
    ctx = language.language_context()
    name = ctx['support_name_en']
    return f'''{language.prompt_block(ctx=ctx, areas=('vocabulary', 'grammar'), limit=2)}

You are an ESL lexicographer writing learner content for {language.learner_phrase(ctx)}.
Headword: "{w['word']}"
Part of speech (from CEFR-J/Octanove): {', '.join(w.get('part_of_speech') or []) or 'unknown'}
CEFR level: {w['cefr']}
Reference meaning in Vietnamese (only shows which sense is meant): {w['meaning_vi']}{(' ; ' + ' ; '.join(w.get('additional_meanings') or [])) if w.get('additional_meanings') else ''}
Topic: {t.get('name_en', '')}

Return ONE JSON object with exactly these keys:
example_en: one natural, grammatically correct everyday sentence (8-18 words) that contains the headword "{w['word']}" in the sense above, suitable for CEFR {w['cefr']}.
example_vi: accurate natural {name} translation of example_en.
example_context: short {name} description of the situation (max 8 words).
collocations: 3-5 common, natural English collocations with the headword (no invented ones).
synonyms: 0-4 common synonyms in this sense (empty list if none).
antonyms: 0-3 common antonyms in this sense (empty list if none).
usage_note: one short {name} note about how to use the word (register, grammar pattern).
common_mistakes: 1-2 short {name} notes about typical mistakes {name} speakers make with this word.
speaking_examples: 2 objects {{"en","vi"}} ("vi" holds the {name} translation, or a simple paraphrase when {name} is English) of short sentences people really say, each containing the headword.
question_examples: 1 object {{"en","vi"}}: a natural question using the headword.
answer_examples: 1 object {{"en","vi"}}: a natural answer to that question.
Do not include IPA or audio. Do not use Markdown.'''


def enrich(word_id, chat_id=None, generate=None):
    w = word(word_id)
    if not w:
        raise ValueError('unknown word')
    cached = get_enrichment(word_id)
    if cached:
        return cached, False
    if not ENRICH_ENABLED:
        raise PermissionError('AI enrichment disabled')
    if chat_id is not None and not _rate_ok(chat_id):
        raise PermissionError('rate limited')
    if generate is None:
        from system import ai
        generate = ai.generate_json
    with _ENRICH_LOCK:
        cached = get_enrichment(word_id)
        if cached:
            return cached, False
        key = _enrich_key(word_id)
        last = None
        for _ in range(2):
            try:
                data = validate_enrichment(w, generate(_prompt(w)))
                break
            except Exception as exc:
                last = exc
        else:
            raise RuntimeError(f'enrichment failed: {last}')
        model = 'gemini'
        c = _conn()
        try:
            c.execute('INSERT OR REPLACE INTO v6_enrich(word_id,data,model,created_at) VALUES(?,?,?,?)', (key, json.dumps(data, ensure_ascii=False), model, time.time()))
            c.commit()
        finally:
            c.close()
    data['_model'] = model
    return data, True




def allowed(user_id):
    if ACCESS == 'vip':
        from system import billing
        return billing.is_vip(user_id)
    return True


_TIME_RE = re.compile(r'^\s*(\d{1,2})\s*(?:[:hH.giờ]+\s*(\d{1,2})?\s*(?:p|phút)?)?\s*$')


def parse_time(text):
    m = _TIME_RE.match(str(text or ''))
    if not m:
        raise ValueError(tr('bot.vocab6000.gio_khong_hop_le_vi_du'))
    hh, mm = int(m.group(1)), int(m.group(2) or 0)
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        raise ValueError(tr('bot.vocab6000.gio_phai_trong_khoang_00_00'))
    return f'{hh:02d}:{mm:02d}'


def local_hhmm(now=None):
    now = time.time() if now is None else now
    return datetime.datetime.fromtimestamp(now + TZ_OFFSET_HOURS * 3600, datetime.timezone.utc).strftime('%H:%M')


def get_push(chat_id):
    c = _conn()
    try:
        r = c.execute('SELECT * FROM v6_push WHERE chat_id=?', (chat_id,)).fetchone()
    finally:
        c.close()
    if not r:
        return {'enabled': False, 'time': '20:00', 'last_sent_day': None, 'last_status': None}
    return {'enabled': bool(r['enabled']), 'time': r['hhmm'], 'last_sent_day': r['last_sent_day'], 'last_status': r['last_status']}


def ensure_push_default(chat_id, at='20:00', now=None):
    c = _conn()
    try:
        exists = c.execute('SELECT 1 FROM v6_push WHERE chat_id=?', (chat_id,)).fetchone()
    finally:
        c.close()
    if exists:
        return False
    set_push(chat_id, True, at, now)
    return True


def set_push(chat_id, enabled=None, at=None, now=None):
    now = time.time() if now is None else now
    cur = get_push(chat_id)
    hhmm = parse_time(at) if at is not None else cur['time']
    on = cur['enabled'] if enabled is None else bool(enabled)
    last = cur['last_sent_day']
    first = None
    if on:
        d = today(now)
        if last == d:
            first = 'tomorrow'
        elif local_hhmm(now) >= hhmm:
            last, first = d, 'tomorrow'
        else:
            first = 'today'
    c = _conn()
    try:
        c.execute('INSERT INTO v6_push(chat_id,enabled,hhmm,last_sent_day,updated_at) VALUES(?,?,?,?,?) '
                  'ON CONFLICT(chat_id) DO UPDATE SET enabled=excluded.enabled, hhmm=excluded.hhmm, '
                  'last_sent_day=excluded.last_sent_day, updated_at=excluded.updated_at',
                  (chat_id, int(on), hhmm, last, now))
        c.commit()
    finally:
        c.close()
    out = get_push(chat_id)
    out['first_send'] = first
    return out


def push_candidates(now=None, limit=200):
    if not PUSH_ENABLED:
        return []
    now = time.time() if now is None else now
    d, hm = today(now), local_hhmm(now)
    c = _conn()
    try:
        rows = c.execute('SELECT chat_id FROM v6_push WHERE enabled=1 AND hhmm<=? AND (last_sent_day IS NULL OR last_sent_day<>?) '
                         'ORDER BY hhmm LIMIT ?', (hm, d, limit)).fetchall()
    finally:
        c.close()
    return [r['chat_id'] for r in rows if allowed(r['chat_id'])]


def mark_pushed(chat_id, status, ids=(), now=None):
    c = _conn()
    try:
        c.execute('UPDATE v6_push SET last_sent_day=?, last_status=?, last_ids=?, updated_at=? WHERE chat_id=?',
                  (today(now), status, json.dumps(list(ids)), time.time(), chat_id))
        c.commit()
    finally:
        c.close()


def last_pushed_ids(chat_id):
    c = _conn()
    try:
        r = c.execute('SELECT last_ids FROM v6_push WHERE chat_id=?', (chat_id,)).fetchone()
    finally:
        c.close()
    try:
        return [x for x in json.loads(r['last_ids']) if word(x)] if r and r['last_ids'] else []
    except (TypeError, ValueError):
        return []


def daily_words(chat_id, now=None):
    sess = today_session(chat_id, now)
    sess['words'] = [w for w in (word(x) for x in sess['new']) if w]
    return sess
