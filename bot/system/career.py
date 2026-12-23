import json
import threading
import time
from functools import lru_cache

from system import es_content, learner

MAX_ANSWER = 600
KEEP = 600
MARKS = ('sorry', 'address', 'confirm', 'offer')
SCHEMA = '''
CREATE TABLE IF NOT EXISTS career_attempts(
  chat_id INTEGER NOT NULL, attempt_id TEXT NOT NULL, lesson_id TEXT NOT NULL, item_id TEXT NOT NULL, source TEXT NOT NULL,
  answer TEXT NOT NULL, ok INTEGER NOT NULL, code TEXT NOT NULL DEFAULT '', fix TEXT NOT NULL DEFAULT '', marks TEXT NOT NULL DEFAULT '',
  created_at REAL NOT NULL, PRIMARY KEY(chat_id, attempt_id));
CREATE INDEX IF NOT EXISTS idx_career_attempts ON career_attempts(chat_id, created_at);
CREATE TABLE IF NOT EXISTS career_progress(
  chat_id INTEGER NOT NULL, lesson_id TEXT NOT NULL, revision INTEGER NOT NULL, done_at REAL NOT NULL, PRIMARY KEY(chat_id, lesson_id));
'''
_READY = {'path': ''}
_LOCK = threading.Lock()


def _conn():
    path = str(getattr(learner, 'DB_PATH', ''))
    with _LOCK:
        c = learner.db()
        if _READY['path'] != path:
            c.executescript(SCHEMA)
            c.commit()
            _READY['path'] = path
        return c


@lru_cache(maxsize=1)
def bank():
    return es_content.load('career')


def lesson(lesson_id):
    found = bank()['lessons'].get(str(lesson_id or ''))
    if not found:
        raise ValueError('lesson')
    return found


def _item(lesson_id, item_id):
    found = lesson(lesson_id)['items'].get(str(item_id or ''))
    if not found:
        raise ValueError('item')
    return found


def _open_errors(rows):
    last = {}
    for r in rows:
        key = (r['lesson_id'], r['item_id'])
        if not r['ok']:
            last[key] = dict(r)
        elif r['source'] == 'review':
            last.pop(key, None)
    return [r for k, r in last.items() if k[0] in bank()['lessons'] and k[1] in bank()['lessons'][k[0]]['items']]


def _rows(uid):
    c = _conn()
    try:
        return c.execute('SELECT * FROM career_attempts WHERE chat_id=? ORDER BY created_at, rowid', (int(uid),)).fetchall()
    finally:
        c.close()


def state(uid):
    c = _conn()
    try:
        done = {r['lesson_id']: r['done_at'] for r in c.execute('SELECT lesson_id, done_at FROM career_progress WHERE chat_id=?', (int(uid),))}
    finally:
        c.close()
    errors = _open_errors(_rows(uid))
    lessons = bank()['lessons']
    cards = [{**f, 'lessons': [{**{k: lessons[i][k] for k in ('lessonId', 'icon', 'level', 'title', 'goal')}, 'done': i in done, 'errors': sum(e['lesson_id'] == i for e in errors)} for i in f['lessons']]} for f in bank()['fields']]
    return {'fields': cards, 'done': len(done.keys() & lessons.keys()), 'total': len(lessons), 'review': len(errors)}


def review(uid, limit=10):
    rows = sorted(_open_errors(_rows(uid)), key=lambda r: r['created_at'])[:limit]
    return {'items': [{'lesson_id': r['lesson_id'], 'title': lesson(r['lesson_id'])['title'], 'item': _item(r['lesson_id'], r['item_id'])} for r in rows]}


def attempt(uid, data):
    lesson_id, item_id, ident = str(data.get('lesson_id') or ''), str(data.get('item_id') or ''), str(data.get('attempt_id') or '')
    item, source, answer = _item(lesson_id, item_id), str(data.get('source') or 'lesson'), str(data.get('answer') or '').strip()
    if not 6 <= len(ident) <= 80 or source not in ('lesson', 'review') or not answer or len(answer) > MAX_ANSWER or type(data.get('ok')) is not bool:
        raise ValueError('attempt')
    code = str(data.get('code') or '')
    if code and code not in es_content.load('grading')['errors']:
        raise ValueError('code')
    marks = data.get('marks') if item['mode'] == 'reply' and isinstance(data.get('marks'), dict) else None
    kept = json.dumps({k: marks.get(k) is True for k in MARKS}) if marks is not None else ''
    c = _conn()
    try:
        with learner.LOCK:
            cur = c.execute('INSERT OR IGNORE INTO career_attempts VALUES(?,?,?,?,?,?,?,?,?,?,?)',
                            (int(uid), ident, lesson_id, item_id, source, answer, int(data['ok']), code, str(data.get('fix') or '')[:MAX_ANSWER], kept, time.time()))
            c.execute('DELETE FROM career_attempts WHERE chat_id=? AND ok=1 AND rowid NOT IN (SELECT rowid FROM career_attempts WHERE chat_id=? ORDER BY created_at DESC LIMIT ?)', (int(uid), int(uid), KEEP))
            c.commit()
        return {'saved': cur.rowcount == 1}
    finally:
        c.close()


def complete(uid, lesson_id):
    found = lesson(lesson_id)
    c = _conn()
    try:
        with learner.LOCK:
            c.execute('INSERT OR IGNORE INTO career_progress VALUES(?,?,?,?)', (int(uid), found['lessonId'], found['revision'], time.time()))
            c.commit()
        return {'done': True}
    finally:
        c.close()


def history(uid, limit=60):
    out = []
    for r in reversed(_rows(uid)):
        found = bank()['lessons'].get(r['lesson_id'])
        item = found and found['items'].get(r['item_id'])
        if item:
            answer = item['choices'][int(r['answer'])] if item['mode'] == 'choice' and r['answer'].isdigit() and int(r['answer']) < len(item['choices']) else r['answer']
            out.append({'title': found['title'], 'icon': found['icon'], 'prompt': item['prompt'], 'answer': answer, 'ok': bool(r['ok']), 'code': r['code'], 'fix': r['fix'],
                        'marks': json.loads(r['marks']) if r['marks'] else None, 'at': r['created_at']})
        if len(out) >= limit:
            break
    c = _conn()
    try:
        done = [{'title': bank()['lessons'][r['lesson_id']]['title'], 'icon': bank()['lessons'][r['lesson_id']]['icon'], 'at': r['done_at']}
                for r in c.execute('SELECT lesson_id, done_at FROM career_progress WHERE chat_id=? ORDER BY done_at DESC', (int(uid),)) if r['lesson_id'] in bank()['lessons']]
    finally:
        c.close()
    return {'items': out, 'done': done}
