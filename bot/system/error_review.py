from __future__ import annotations

from system import clock, es_content

SCHEMA = '''
CREATE TABLE IF NOT EXISTS error_reviews (
    chat_id INTEGER NOT NULL,
    goal TEXT NOT NULL,
    error_code TEXT NOT NULL,
    stage INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'learning',
    due_date TEXT NOT NULL,
    occurrences INTEGER NOT NULL DEFAULT 1,
    last_context TEXT NOT NULL DEFAULT '',
    last_mode TEXT NOT NULL DEFAULT '',
    last_day TEXT NOT NULL DEFAULT '',
    last_offset INTEGER NOT NULL DEFAULT 0,
    created_at REAL NOT NULL,
    updated_at REAL NOT NULL,
    PRIMARY KEY(chat_id, goal, error_code)
);
CREATE INDEX IF NOT EXISTS idx_error_reviews_due ON error_reviews(chat_id, status, due_date);
'''
INTERVALS = (1, 3, 7)
MODULES = ('lesson', 'grammar', 'practice')
CHOICE = 'choice'


def _bank():
    return es_content.load('bank')


def _codes():
    return es_content.load('grading')['errors']


def _contexts(goal, locale):
    bank = _bank()
    entry = bank['goals'].get(goal) or {}
    items = (bank['items'][i] for i in entry.get('items', []))
    return [i['id'] for i in items if not i.get('lessonOnly') and i['mode'] not in ('phoneme', 'sense')
            and (not i.get('locales') or locale in i['locales'])]


def applies(ev) -> bool:
    return ev['source_module'] in MODULES and ev['activity_type'] == 'item_answer' and ev['metadata'].get('goal') in _bank()['goals']


def apply_event(c, chat_id, ev, now) -> list:
    if not applies(ev):
        return []
    meta = ev['metadata']
    goal, code = meta['goal'], str(meta.get('error_code') or '')
    context, mode = str(meta.get('context') or ''), str(meta.get('mode') or '')
    at = min(float(ev['occurred_at']), float(now))
    today, offset = clock.date_at(at), clock.offset_minutes()
    if ev['outcome'] == 'incorrect':
        if code not in _codes():
            return []
        c.execute('INSERT INTO error_reviews(chat_id,goal,error_code,stage,status,due_date,occurrences,last_context,last_mode,last_day,'
                  'last_offset,created_at,updated_at) VALUES(?,?,?,0,?,?,1,?,?,?,?,?,?) ON CONFLICT(chat_id,goal,error_code) DO UPDATE SET '
                  "stage=0, status='learning', due_date=MIN(error_reviews.due_date,excluded.due_date), occurrences=error_reviews.occurrences+1, "
                  "last_context=excluded.last_context, last_mode=excluded.last_mode, last_day='', updated_at=excluded.updated_at",
                  (chat_id, goal, code, 'learning', today, context, mode, '', offset, now, now))
        return [{'goal': goal, 'error_code': code, 'stage': 0, 'due_date': today}]
    if ev['outcome'] != 'correct' or meta.get('hinted') or not context:
        return []
    out = []
    codes = (_bank()['items'].get(context) or {}).get('codes')
    single = len(_contexts(goal, meta.get('locale') or 'es-MX')) < 2
    rows = c.execute("SELECT * FROM error_reviews WHERE chat_id=? AND goal=? AND status='learning'", (chat_id, goal)).fetchall()
    for r in rows:
        if (r['last_context'] == context and not single) or r['due_date'] > today:
            continue
        if codes and r['error_code'] in ('enye', 'accent_mark', 'diaeresis') and r['error_code'] not in codes:
            continue
        if mode == CHOICE and r['last_mode'] != CHOICE:
            continue
        if r['last_day'] and (today <= r['last_day'] or clock.date_at(at, r['last_offset']) <= r['last_day']):
            continue
        stage = int(r['stage']) + 1
        done = stage > len(INTERVALS)
        due = today if done else clock.add_days(today, INTERVALS[stage - 1])
        c.execute('UPDATE error_reviews SET stage=?, status=?, due_date=?, last_context=?, last_day=?, last_offset=?, updated_at=? '
                  'WHERE chat_id=? AND goal=? AND error_code=?',
                  (stage, 'mastered' if done else 'learning', due, context, today, offset, now, chat_id, goal, r['error_code']))
        out.append({'goal': goal, 'error_code': r['error_code'], 'stage': stage, 'due_date': due, 'mastered': done})
    return out


def rows(c, chat_id, due_on=None) -> list:
    sql = "SELECT * FROM error_reviews WHERE chat_id=? AND status='learning'"
    args = [int(chat_id)]
    if due_on:
        sql += ' AND due_date<=?'
        args.append(due_on)
    goals, codes = _bank()['goals'], _codes()
    found = [dict(r) for r in c.execute(sql + ' ORDER BY occurrences DESC, due_date, updated_at', args).fetchall()]
    return [r for r in found if r['goal'] in goals and r['error_code'] in codes]


def goal_title(goal, lang) -> str:
    return es_content.text((_bank()['goals'].get(goal) or {}).get('title'), lang)


def goal_skill(goal) -> str:
    return (_bank()['goals'].get(goal) or {}).get('skill') or 'general'


def code_text(code, lang) -> str:
    return es_content.text((_codes().get(code) or {}).get('message'), lang)
