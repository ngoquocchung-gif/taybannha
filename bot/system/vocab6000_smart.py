import datetime
import hashlib
import json
import math
import random
import re
import time

from system import i18n, vocab6000 as v6
from system.i18n import tr, ltr

SCHEMA = '''
CREATE TABLE IF NOT EXISTS v6_events(
  id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, word_id TEXT, activity TEXT NOT NULL, skill TEXT NOT NULL,
  correct INTEGER NOT NULL, rt_ms INTEGER, confidence INTEGER, hint INTEGER NOT NULL DEFAULT 0, self INTEGER NOT NULL DEFAULT 0,
  interval_before REAL, answer TEXT, expected TEXT, day TEXT NOT NULL, ts REAL NOT NULL);
CREATE INDEX IF NOT EXISTS ix_v6_events_chat ON v6_events(chat_id, ts);
CREATE INDEX IF NOT EXISTS ix_v6_events_word ON v6_events(chat_id, word_id);
CREATE TABLE IF NOT EXISTS v6_fsrs(chat_id INTEGER NOT NULL, word_id TEXT NOT NULL, stability REAL, difficulty REAL, updated_at REAL,
  PRIMARY KEY(chat_id, word_id));
CREATE TABLE IF NOT EXISTS v6_smart(chat_id INTEGER PRIMARY KEY, algorithm TEXT NOT NULL DEFAULT 'sm2', session_minutes INTEGER NOT NULL DEFAULT 50,
  difficulty TEXT NOT NULL DEFAULT 'auto', placement TEXT, updated_at REAL);
CREATE TABLE IF NOT EXISTS v6_errors(
  id TEXT NOT NULL, chat_id INTEGER NOT NULL, category TEXT NOT NULL, word_id TEXT, wrong TEXT, correct TEXT, explanation_vi TEXT,
  pattern TEXT, count INTEGER NOT NULL DEFAULT 1, first_seen REAL, last_seen REAL, next_review REAL, fix_days TEXT NOT NULL DEFAULT '[]',
  status TEXT NOT NULL DEFAULT 'new', PRIMARY KEY(chat_id, id));
CREATE TABLE IF NOT EXISTS v6_sentences(id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, word_id TEXT NOT NULL, text TEXT NOT NULL,
  corrected TEXT, verdict TEXT, good INTEGER NOT NULL DEFAULT 0, source TEXT, ts REAL NOT NULL);
CREATE TABLE IF NOT EXISTS v6_palace(chat_id INTEGER NOT NULL, palace_id TEXT NOT NULL, data TEXT NOT NULL, updated_at REAL, PRIMARY KEY(chat_id, palace_id));
CREATE TABLE IF NOT EXISTS v6_weekly(chat_id INTEGER NOT NULL, week TEXT NOT NULL, data TEXT NOT NULL, created_at REAL, PRIMARY KEY(chat_id, week));
CREATE TABLE IF NOT EXISTS v6_chat(id TEXT PRIMARY KEY, chat_id INTEGER NOT NULL, mode TEXT, guided INTEGER, level TEXT, targets TEXT, turns TEXT,
  report TEXT, status TEXT, started REAL, ended REAL);
'''

ACTIVITIES = {
    'flashcard': ('recall', True), 'mc_meaning': ('recognition', True), 'image_pick': ('recognition', True), 'quick_check': ('recognition', True),
    'semantic_pick': ('recognition', True), 'listen_pick': ('listening', True), 'minimal_pair': ('listening', False), 'dictation': ('listening', True),
    'contrast_choice': ('contrast', True), 'type_word': ('recall', True), 'cloze_type': ('recall', True), 'image_type': ('recall', True),
    'reverse_map': ('recall', True), 'topic_recall': ('recall', True), 'palace_recall': ('recall', True), 'pron_say': ('pronunciation', False),
    'stress_pick': ('pronunciation', False), 'sentence': ('production', True), 'speak_answer': ('production', True), 'chat_use': ('communication', True),
    'placement': ('recognition', False), 'error_fix': ('recall', False),
}
RECOGNITION_SKILLS = {'recognition', 'listening', 'contrast'}
OBJECTIVE_RECALL_SKILLS = {'recall', 'production', 'communication'}
FAST_SLOW_MS = {'recognition': (3000, 8000), 'listening': (4000, 10000), 'contrast': (4000, 10000), 'recall': (5000, 12000),
                'production': (20000, 90000), 'communication': (20000, 90000), 'pronunciation': (5000, 15000)}
STATES = ['NEW', 'ENCOUNTERED', 'RECOGNIZED', 'RECALLED', 'PRODUCTIVE', 'COMMUNICATIVE']
STATE_VI = {'NEW': ltr('bot.vocab6000_smart.chua_gap'), 'ENCOUNTERED': ltr('bot.vocab6000_smart.da_gap'), 'RECOGNIZED': ltr('bot.vocab6000_smart.nhan_biet'), 'RECALLED': ltr('bot.vocab6000_smart.tu_nho_lai'), 'PRODUCTIVE': ltr('bot.vocab6000_smart.dung_trong_cau'),
            'COMMUNICATIVE': ltr('bot.vocab6000_smart.dung_khi_giao_tiep')}
ALGORITHMS = ('sm2', 'fsrs')
SESSION_MINUTES = (30, 45, 60)
FSRS_W = [0.4872, 1.4003, 3.7145, 13.8206, 5.1618, 1.2298, 0.8975, 0.031, 1.6474, 0.1367, 1.0461, 2.1072, 0.0793, 0.3246, 1.587, 0.2272, 2.8755]
FSRS_DECAY = -0.5
FSRS_FACTOR = 19 / 81
RATING = {'again': 1, 'hard': 2, 'good': 3, 'easy': 4}
ERROR_CATEGORIES = {'vocabulary': ltr('bot.cmd_vocab6000.tu_vung'), 'grammar': ltr('bot.vocab6000_smart.ngu_phap'), 'pronunciation': ltr('bot.vocab6000_smart.phat_am'), 'listening': ltr('bot.vocab6000_smart.nghe'), 'structure': ltr('bot.vocab6000_smart.cau_truc_cau'),
                    'confusion': ltr('bot.vocab6000_smart.nham_lan_tu'), 'communication': ltr('bot.vocab6000_smart.giao_tiep')}
ERROR_INTERVALS = [1, 3, 7, 14, 30]
CAUSE_MIN_COUNT = 3
_INIT = None


def _r(x, nd=4):
    m = 10 ** nd
    return math.floor(x * m + 0.5) / m


def init_db():
    global _INIT
    key = str(getattr(v6.learner, 'DB_PATH', ''))
    if _INIT == key:
        return
    v6.init_db()
    c = v6.learner.db()
    try:
        c.executescript(SCHEMA)
        c.commit()
    finally:
        c.close()
    _INIT = key


def _conn():
    init_db()
    return v6.learner.db()


_SMART = {}


def _smart(name):
    if name not in _SMART:
        _SMART[name] = v6._json('smart/' + name)
    return _SMART[name]


_WORD_BY_TEXT = {}


def _text_index():
    if not _WORD_BY_TEXT:
        for wid, meta in v6.index().items():
            _WORD_BY_TEXT.setdefault(meta['word'].lower(), wid)
    return _WORD_BY_TEXT


def grade_for(correct, rt_ms=None, confidence=None, hint=0, skill='recall'):
    if not correct:
        return 'again'
    hint = int(hint or 0)
    fast, slow = FAST_SLOW_MS.get(skill, (5000, 12000))
    if hint >= 2 or confidence == 1:
        return 'hard'
    if hint == 1 or confidence == 2 or (rt_ms is not None and rt_ms > slow):
        return 'good'
    if confidence == 3 and rt_ms is not None and rt_ms <= fast:
        return 'easy'
    return 'good'


def fsrs_d0(g):
    return min(10.0, max(1.0, FSRS_W[4] - (g - 3) * FSRS_W[5]))


def fsrs_next(state, grade, now):
    g = RATING[grade]
    s, d, last = state.get('stability'), state.get('difficulty'), state.get('last_review')
    if not s or not d or not last:
        s, d = FSRS_W[g - 1], fsrs_d0(g)
    else:
        t = max(0.0, (now - last) / 86400)
        r = (1 + FSRS_FACTOR * t / s) ** FSRS_DECAY
        if g == 1:
            s = min(s, FSRS_W[11] * d ** -FSRS_W[12] * ((s + 1) ** FSRS_W[13] - 1) * math.exp(FSRS_W[14] * (1 - r)))
        else:
            bonus = (FSRS_W[15] if g == 2 else 1) * (FSRS_W[16] if g == 4 else 1)
            s = s * (math.exp(FSRS_W[8]) * (11 - d) * s ** -FSRS_W[9] * (math.exp(FSRS_W[10] * (1 - r)) - 1) * bonus + 1)
        d = d - FSRS_W[6] * (g - 3)
        d = min(10.0, max(1.0, FSRS_W[7] * fsrs_d0(4) + (1 - FSRS_W[7]) * d))
    s, d = _r(max(0.1, s)), _r(d)
    if g == 1:
        return {'stability': s, 'difficulty': d, 'interval_days': 0, 'next_review': now + 600}
    iv = min(3650, max(1, int(math.floor(s + 0.5))))
    return {'stability': s, 'difficulty': d, 'interval_days': iv, 'next_review': now + iv * 86400}


def get_settings(chat_id):
    c = _conn()
    try:
        r = c.execute('SELECT * FROM v6_smart WHERE chat_id=?', (chat_id,)).fetchone()
    finally:
        c.close()
    if not r:
        return {'algorithm': 'sm2', 'session_minutes': 50, 'difficulty': 'auto', 'placement': None}
    return {'algorithm': r['algorithm'], 'session_minutes': r['session_minutes'], 'difficulty': r['difficulty'],
            'placement': json.loads(r['placement']) if r['placement'] else None}


def update_settings(chat_id, algorithm=None, session_minutes=None, difficulty=None, reset_placement=False):
    cur = get_settings(chat_id)
    if reset_placement:
        cur['placement'] = None
    if algorithm is not None:
        if algorithm not in ALGORITHMS:
            raise ValueError('algorithm must be sm2 or fsrs')
        cur['algorithm'] = algorithm
    if session_minutes is not None:
        session_minutes = int(session_minutes)
        if session_minutes not in SESSION_MINUTES:
            raise ValueError('session_minutes must be 30, 45 or 60')
        cur['session_minutes'] = session_minutes
    if difficulty is not None:
        if difficulty not in ('auto', '1', '2', '3'):
            raise ValueError('difficulty must be auto, 1, 2 or 3')
        cur['difficulty'] = difficulty
    _save_settings(chat_id, cur)
    return cur


def _save_settings(chat_id, s):
    c = _conn()
    try:
        c.execute('INSERT INTO v6_smart(chat_id,algorithm,session_minutes,difficulty,placement,updated_at) VALUES(?,?,?,?,?,?) '
                  'ON CONFLICT(chat_id) DO UPDATE SET algorithm=excluded.algorithm, session_minutes=excluded.session_minutes, '
                  'difficulty=excluded.difficulty, placement=excluded.placement, updated_at=excluded.updated_at',
                  (chat_id, s['algorithm'], s['session_minutes'], s['difficulty'], json.dumps(s['placement']) if s.get('placement') else None, time.time()))
        c.commit()
    finally:
        c.close()


def schedule(chat_id, word_id, grade, now=None, source='smart'):
    now = time.time() if now is None else float(now)
    algo = get_settings(chat_id)['algorithm']
    prev = v6.progress_row(chat_id, word_id)
    rec = v6.review(chat_id, word_id, grade, now, source=source)
    c = _conn()
    try:
        f = c.execute('SELECT stability,difficulty FROM v6_fsrs WHERE chat_id=? AND word_id=?', (chat_id, word_id)).fetchone()
        state = {'stability': f['stability'] if f else None, 'difficulty': f['difficulty'] if f else None,
                 'last_review': prev['last_review'] if prev and f else None}
        nxt = fsrs_next(state, grade, now)
        c.execute('INSERT INTO v6_fsrs(chat_id,word_id,stability,difficulty,updated_at) VALUES(?,?,?,?,?) ON CONFLICT(chat_id,word_id) DO UPDATE SET '
                  'stability=excluded.stability, difficulty=excluded.difficulty, updated_at=excluded.updated_at',
                  (chat_id, word_id, nxt['stability'], nxt['difficulty'], now))
        if algo == 'fsrs':
            c.execute('UPDATE v6_progress SET interval_days=?, next_review=? WHERE chat_id=? AND word_id=?',
                      (nxt['interval_days'], nxt['next_review'], chat_id, word_id))
            rec = dict(rec, interval_days=nxt['interval_days'], next_review=nxt['next_review'], status=v6.status_of({'reviews': 1, 'interval_days': nxt['interval_days']}))
        c.commit()
    finally:
        c.close()
    rec['algorithm'] = algo
    return rec


def _norm(text):
    return re.sub(r'\s+', ' ', re.sub(r"[^\w\s'-]", ' ', str(text or '').lower())).strip()


def record(chat_id, items, now=None):
    now = time.time() if now is None else float(now)
    out = []
    for it in items:
        activity = it.get('activity')
        if activity not in ACTIVITIES:
            raise ValueError(f'unknown activity {activity!r}')
        skill, sched = ACTIVITIES[activity]
        wid = it.get('word_id')
        if wid is not None and wid not in v6.index():
            raise ValueError('unknown word')
        correct = bool(it.get('correct'))
        rt = it.get('rt_ms')
        rt = int(rt) if isinstance(rt, (int, float)) and 0 <= rt <= 3600000 else None
        conf = it.get('confidence')
        conf = int(conf) if conf in (1, 2, 3) else None
        hint = max(0, min(3, int(it.get('hint') or 0)))
        self_flag = 1 if activity == 'flashcard' else 0
        grade = it.get('grade') if activity == 'flashcard' and it.get('grade') in RATING else grade_for(correct, rt, conf, hint, skill)
        if activity == 'flashcard':
            correct = grade != 'again'
        prev = v6.progress_row(chat_id, wid) if wid else None
        c = _conn()
        try:
            c.execute('INSERT INTO v6_events(chat_id,word_id,activity,skill,correct,rt_ms,confidence,hint,self,interval_before,answer,expected,day,ts) '
                      'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                      (chat_id, wid, activity, skill, int(correct), rt, conf, hint, self_flag, prev['interval_days'] if prev else None,
                       str(it.get('answer') or '')[:200] or None, str(it.get('expected') or '')[:200] or None, v6.today(now), now))
            c.commit()
        finally:
            c.close()
        res = {'word_id': wid, 'activity': activity, 'correct': correct, 'grade': grade}
        if wid and sched and it.get('schedule', True):
            res['record'] = schedule(chat_id, wid, grade, now, source=activity)
        if wid:
            res['error'] = track_attempt(chat_id, wid, activity, skill, correct, it.get('answer'), it.get('expected'), now)
        out.append(res)
    return out


def events(chat_id, since=None):
    c = _conn()
    try:
        q = 'SELECT ts,word_id,activity,skill,correct,rt_ms,confidence,hint,self,interval_before FROM v6_events WHERE chat_id=?'
        args = [chat_id]
        if since:
            q += ' AND ts>=?'
            args.append(since)
        return [dict(r) for r in c.execute(q + ' ORDER BY ts', args).fetchall()]
    finally:
        c.close()


def compact_events(chat_id, since=None):
    return [[_r(e['ts'], 3), e['word_id'], e['activity'], e['correct'], e['rt_ms'], e['confidence'], e['hint'], e['self'], e['interval_before']]
            for e in events(chat_id, since)]


def _day_of(ts):
    return v6.today(ts)


def mastery_from(evts, progress):
    out = {}

    def slot(wid):
        return out.setdefault(wid, {'recog_ok': 0, 'recog_n': 0, 'recall_ok': 0, 'recall_n': 0, 'obj_days': set(), 'self_days': set(),
                                    'prod_ok': 0, 'prod_n': 0, 'comm_ok': 0, 'comm_n': 0, 'listen_ok': 0, 'listen_n': 0, 'pron_ok': 0, 'pron_n': 0,
                                    'last_listen_wrong': 0, 'last_listen_ok': 0, 'last_pron_wrong': 0, 'last_pron_ok': 0, 'events': 0})

    for p in progress:
        if p.get('reviews'):
            s = slot(p['word_id'])
            s['legacy'] = 1
            if p.get('correct'):
                s['recog_ok'] += 1
                s['recog_n'] += 1
    for e in evts:
        wid = e['word_id']
        if not wid:
            continue
        s = slot(wid)
        s['events'] += 1
        skill = ACTIVITIES.get(e['activity'], ('recall', False))[0]
        ok = bool(e['correct'])
        day = _day_of(e['ts'])
        if e['self']:
            if ok:
                s['self_days'].add(day)
                s['recog_ok'] += 1
            s['recog_n'] += 1
            continue
        if skill in RECOGNITION_SKILLS:
            s['recog_n'] += 1
            s['recog_ok'] += ok
        if skill == 'listening':
            s['listen_n'] += 1
            s['listen_ok'] += ok
            s['last_listen_ok' if ok else 'last_listen_wrong'] = e['ts']
        if skill == 'pronunciation':
            s['pron_n'] += 1
            s['pron_ok'] += ok
            s['last_pron_ok' if ok else 'last_pron_wrong'] = e['ts']
        if skill in OBJECTIVE_RECALL_SKILLS:
            s['recall_n'] += 1
            s['recall_ok'] += ok
            if ok:
                s['obj_days'].add(day)
        if skill == 'production':
            s['prod_n'] += 1
            s['prod_ok'] += ok
        if skill == 'communication':
            s['comm_n'] += 1
            s['comm_ok'] += ok
    for wid, s in out.items():
        days = s['obj_days'] | s['self_days']
        recalled = len(s['obj_days']) >= 1 and len(days) >= 2
        recognized = s['recog_ok'] >= 1 or bool(s['obj_days'])
        level = 1
        if recognized:
            level = 2
        if recognized and recalled:
            level = 3
        if level >= 3 and s['prod_ok'] >= 1:
            level = 4
        if level >= 4 and s['comm_ok'] >= 1:
            level = 5
        s['state'] = STATES[level]
        s['recall_days'] = len(days)
        s['obj_days'] = len(s['obj_days'])
        s['self_days'] = len(s['self_days'])
    return out


def mastery(chat_id):
    return mastery_from(events(chat_id), v6.progress_rows(chat_id))




def _error_id(category, key):
    return 'E' + hashlib.sha1(f'{category}|{key}'.encode()).hexdigest()[:10]


def error_transition(state, correct, day, now):
    fix_days = list(state.get('fix_days') or [])
    count = int(state.get('count') or 0)
    if not correct:
        return {'count': count + 1, 'fix_days': [], 'status': 'practicing' if count else 'new', 'next_review': now + 600, 'last_seen': now}
    if day not in fix_days:
        fix_days.append(day)
    n = len(fix_days)
    status = 'resolved' if n >= 3 else ('improving' if n >= 2 else 'practicing')
    return {'count': count, 'fix_days': fix_days, 'status': status, 'next_review': now + ERROR_INTERVALS[min(n, len(ERROR_INTERVALS) - 1)] * 86400}


def _confusable_ids(word_id):
    rel = _smart('relations.json')['rel'].get(word_id, [])
    return {t for k, t, *_ in rel if k in ('confusable', 'synonym', 'antonym')}


def _word_by_text(text):
    return _text_index().get(_norm(text)) if text else None


def _category_for(skill, word_id, answer):
    if skill == 'listening':
        return 'listening'
    if skill == 'pronunciation':
        return 'pronunciation'
    if skill == 'contrast':
        return 'confusion'
    other = _word_by_text(answer) if answer else None
    if other and other in _confusable_ids(word_id):
        return 'confusion'
    return 'vocabulary'


def track_attempt(chat_id, word_id, activity, skill, correct, answer, expected, now):
    if activity in ('placement',):
        return None
    c = _conn()
    try:
        open_rows = c.execute("SELECT * FROM v6_errors WHERE chat_id=? AND word_id=? AND status<>'resolved' AND category IN "
                              "('vocabulary','listening','pronunciation','confusion')", (chat_id, word_id)).fetchall()
        day = v6.today(now)
        if correct:
            changed = None
            for r in open_rows:
                if skill == 'pronunciation' and r['category'] != 'pronunciation':
                    continue
                if skill != 'pronunciation' and r['category'] == 'pronunciation':
                    continue
                t = error_transition({'count': r['count'], 'fix_days': json.loads(r['fix_days'])}, True, day, now)
                c.execute('UPDATE v6_errors SET fix_days=?, status=?, next_review=? WHERE chat_id=? AND id=?',
                          (json.dumps(t['fix_days']), t['status'], t['next_review'], chat_id, r['id']))
                changed = r['id']
            c.commit()
            return changed
        category = _category_for(skill, word_id, answer)
        key = f"{word_id}|{_norm(answer)[:60]}" if category in ('vocabulary', 'confusion') else word_id
        eid = _error_id(category, key)
        r = c.execute('SELECT * FROM v6_errors WHERE chat_id=? AND id=?', (chat_id, eid)).fetchone()
        w = v6.word(word_id)
        if r:
            t = error_transition({'count': r['count'], 'fix_days': json.loads(r['fix_days'])}, False, day, now)
            c.execute('UPDATE v6_errors SET count=?, fix_days=?, status=?, next_review=?, last_seen=? WHERE chat_id=? AND id=?',
                      (t['count'], '[]', t['status'], t['next_review'], now, chat_id, eid))
        else:
            c.execute('INSERT INTO v6_errors(id,chat_id,category,word_id,wrong,correct,explanation_vi,pattern,count,first_seen,last_seen,next_review,status) '
                      'VALUES(?,?,?,?,?,?,?,?,1,?,?,?,?)',
                      (eid, chat_id, category, word_id, str(answer or '')[:200], str(expected or w['word'])[:200],
                       _explain(category, w, answer), None, now, now, now + 600, 'new'))
        c.commit()
        return eid
    finally:
        c.close()


def _explain(category, w, answer):
    from system import vocab6000_l10n as l10n
    lang = i18n.support()
    meaning = l10n.meaning(w, lang)
    base = tr('bot.vocab6000_smart.nghia_la', _lang=lang, word=w['word'], meaning_vi=meaning) if meaning else ''
    if category == 'confusion' and base:
        other = _word_by_text(answer)
        o = v6.word(other) if other else None
        other_meaning = l10n.meaning(o, lang) if o else ''
        if other_meaning:
            return tr('bot.vocab6000_smart.ban_da_chon_hai_tu_nay', _lang=lang, base=base, word=o['word'], meaning_vi=other_meaning)
    if category == 'listening':
        return tr('bot.vocab6000_smart.ban_nghe_viet_thanh_nhung_tu', _lang=lang, answer=answer or '…', word=w['word'], ipa_uk=w.get('ipa_uk') or w.get('ipa_us') or '')
    if category == 'pronunciation':
        return tr('bot.vocab6000_smart.he_thong_nhan_ra_thay_vi', _lang=lang, answer=answer or '…', word=w['word'])
    return base


def add_language_error(chat_id, category, wrong, correct, explanation_vi, pattern=None, word_id=None, now=None):
    if category not in ERROR_CATEGORIES:
        raise ValueError('bad category')
    now = time.time() if now is None else now
    key = pattern or _norm(wrong)[:80]
    eid = _error_id(category, key)
    c = _conn()
    try:
        r = c.execute('SELECT count FROM v6_errors WHERE chat_id=? AND id=?', (chat_id, eid)).fetchone()
        if r:
            c.execute("UPDATE v6_errors SET count=count+1, wrong=?, correct=?, explanation_vi=?, last_seen=?, next_review=?, fix_days='[]', "
                      "status='practicing' WHERE chat_id=? AND id=?", (str(wrong)[:300], str(correct)[:300], str(explanation_vi)[:500], now, now + 600, chat_id, eid))
        else:
            c.execute('INSERT INTO v6_errors(id,chat_id,category,word_id,wrong,correct,explanation_vi,pattern,count,first_seen,last_seen,next_review,status) '
                      "VALUES(?,?,?,?,?,?,?,?,1,?,?,?,'new')", (eid, chat_id, category, word_id, str(wrong)[:300], str(correct)[:300],
                                                               str(explanation_vi)[:500], pattern, now, now, now + 600))
        c.commit()
    finally:
        c.close()
    return eid


def _cause(r):
    if r['count'] < CAUSE_MIN_COUNT:
        return None
    lang = i18n.support()
    if r['category'] == 'grammar' and r['pattern']:
        from system import error_taxonomy
        p = error_taxonomy.get(r['pattern'])
        if p:
            note = tr('bot.vocab6000_smart.thuong_gap_o_nguoi_viet_do', _lang=lang) if p.error_type == 'vietnamese_interference' and lang == 'vi' else ''
            return tr('bot.vocab6000_smart.loi_lap_lai_lan_cung_mot', _lang=lang, count_v=r["count"], label=p.label, note=note, example_right=p.example_right)
    if r['category'] == 'confusion':
        return tr('bot.vocab6000_smart.lap_lai_lan_hai_tu_co', _lang=lang, count_v=r["count"])
    if r['category'] in ('listening', 'pronunciation') and r['word_id']:
        diff = phoneme_difference(r['word_id'], r['wrong'])
        if diff:
            return tr('bot.vocab6000_smart.lap_lai_lan_khac_biet_o', _lang=lang, count_v=r["count"], diff=diff)
        return tr('bot.vocab6000_smart.lap_lai_lan_voi_cung_mot', _lang=lang, count_v=r["count"])
    return tr('bot.vocab6000_smart.lap_lai_lan_nen_on_lai', _lang=lang, count_v=r["count"])


def phoneme_difference(word_id, heard):
    from system.vocab6000_pron import phonemes
    other = _word_by_text(heard)
    w, o = v6.word(word_id), v6.word(other) if other else None
    if not w or not o:
        return None
    a, b = phonemes(w.get('ipa_uk') or w.get('ipa_us')), phonemes(o.get('ipa_uk') or o.get('ipa_us'))
    if len(a) != len(b):
        return None
    diff = [(x, y) for x, y in zip(a, b) if x != y]
    return f'/{diff[0][0]}/ ↔ /{diff[0][1]}/' if len(diff) == 1 else None


def error_exercise(r):
    w = v6.word(r['word_id']) if r['word_id'] else None
    cat = r['category']
    if cat == 'confusion' and w:
        lesson = next((l for l in _smart('contrast.json')['lessons'] if w['id'] in l['word_ids']), None)
        if lesson:
            return {'type': 'contrast', 'lesson_id': lesson['id']}
        return {'type': 'type_word', 'word_id': w['id']}
    if cat == 'listening' and w:
        return {'type': 'dictation', 'word_id': w['id']}
    if cat == 'pronunciation' and w:
        return {'type': 'pron_say', 'word_id': w['id']}
    if cat == 'vocabulary' and w:
        return {'type': 'type_word', 'word_id': w['id']}
    return {'type': 'rewrite', 'wrong': r['wrong'], 'correct': r['correct']}


def errors(chat_id, include_resolved=False):
    c = _conn()
    try:
        q = 'SELECT * FROM v6_errors WHERE chat_id=?' + ('' if include_resolved else " AND status<>'resolved'") + ' ORDER BY next_review'
        rows = [dict(r) for r in c.execute(q, (chat_id,)).fetchall()]
    finally:
        c.close()
    for r in rows:
        r['fix_days'] = json.loads(r['fix_days'])
        r['cause_vi'] = _cause(r)
        r['exercise'] = error_exercise(r)
        r['category_vi'] = str(ERROR_CATEGORIES.get(r['category'], r['category']))
    return rows


def fix_error(chat_id, error_id, correct, now=None):
    now = time.time() if now is None else now
    c = _conn()
    try:
        r = c.execute('SELECT * FROM v6_errors WHERE chat_id=? AND id=?', (chat_id, error_id)).fetchone()
        if not r:
            raise ValueError('unknown error')
        t = error_transition({'count': r['count'], 'fix_days': json.loads(r['fix_days'])}, bool(correct), v6.today(now), now)
        c.execute('UPDATE v6_errors SET count=?, fix_days=?, status=?, next_review=? WHERE chat_id=? AND id=?',
                  (t['count'], json.dumps(t['fix_days']), t['status'], t['next_review'], chat_id, error_id))
        c.commit()
    finally:
        c.close()
    return next(e for e in errors(chat_id, True) if e['id'] == error_id)


def retention(evts, now, days=7, min_n=20):
    since = now - days * 86400
    rel = [e for e in evts if e['ts'] >= since and e['interval_before'] and e['interval_before'] >= 1 and not e['self']
           and ACTIVITIES.get(e['activity'], ('', False))[1]]
    if len(rel) < min_n:
        return None, len(rel)
    return _r(sum(e['correct'] for e in rel) / len(rel), 3), len(rel)


def level_for(evts, now, setting='auto'):
    if setting in ('1', '2', '3'):
        return int(setting)
    ret, n = retention(evts, now, 14, 30)
    rec = [e for e in evts if e['ts'] >= now - 14 * 86400 and ACTIVITIES.get(e['activity'], ('', ''))[0] in ('recall', 'production') and not e['self']]
    acc = sum(e['correct'] for e in rec) / len(rec) if len(rec) >= 30 else None
    if ret is not None and ret >= 0.9 and acc is not None and acc >= 0.85:
        return 3
    if ret is not None and ret >= 0.8 and acc is not None and acc >= 0.7:
        return 2
    return 1


PLACEMENT_PER_LEVEL = 8
PLACEMENT_SKIP = 7
GUESS = 0.25


def placement_test(seed=None):
    rng = random.Random(seed)
    order = v6.plan()['order']
    idx = v6.index()
    items = []
    for lv in ('A1', 'A2', 'B1', 'B2', 'C1'):
        pool = [w for w in order if idx[w]['cefr'] == lv and ' ' not in idx[w]['word']]
        for wid in rng.sample(pool, PLACEMENT_PER_LEVEL):
            same = [x for x in pool if x != wid and idx[x]['meaning_vi'] != idx[wid]['meaning_vi']]
            opts = [wid] + rng.sample(same, 3)
            rng.shuffle(opts)
            items.append({'word_id': wid, 'level': lv, 'word': idx[wid]['word'], 'options': [{'word_id': o, 'meaning_vi': idx[o]['meaning_vi']} for o in opts]})
    return {'items': items, 'per_level': PLACEMENT_PER_LEVEL, 'skip_threshold': PLACEMENT_SKIP}


def placement_score(answers):
    idx = v6.index()
    by = {}
    for a in answers:
        wid = a.get('word_id')
        if wid not in idx:
            continue
        lv = idx[wid]['cefr']
        b = by.setdefault(lv, {'n': 0, 'ok': 0})
        b['n'] += 1
        b['ok'] += 1 if a.get('chosen') == wid else 0
    skip, levels = [], {}
    order = ['A1', 'A2', 'B1', 'B2', 'C1']
    for lv in order:
        levels[lv] = by.get(lv, {'n': 0, 'ok': 0})
    for lv in order:
        b = levels[lv]
        if b['n'] >= PLACEMENT_PER_LEVEL and b['ok'] >= PLACEMENT_SKIP:
            skip.append(lv)
        else:
            break
    sizes = {'A1': 900, 'A2': 1200, 'B1': 1500, 'B2': 1500, 'C1': 900}
    est = 0
    for lv, b in levels.items():
        if b['n']:
            known = max(0.0, (b['ok'] / b['n'] - GUESS) / (1 - GUESS))
            b['known_estimate'] = _r(known, 2)
            est += round(known * sizes[lv])
    return {'levels': levels, 'skip_levels': skip, 'estimated_known': est}


def placement_submit(chat_id, answers, now=None):
    now = time.time() if now is None else now
    if not isinstance(answers, list) or not answers:
        raise ValueError('answers required')
    res = placement_score(answers)
    items = []
    for a in answers:
        wid = a.get('word_id')
        if wid in v6.index():
            ok = a.get('chosen') == wid
            items.append({'word_id': wid, 'activity': 'placement', 'correct': ok, 'answer': (v6.index().get(a.get('chosen')) or {}).get('word')})
    record(chat_id, items, now)
    for it in items:
        if it['correct']:
            v6.review(chat_id, it['word_id'], 'easy', now, source='placement', count_daily=False)
    s = get_settings(chat_id)
    s['placement'] = dict(res, ts=now)
    _save_settings(chat_id, s)
    return res


def skip_levels(chat_id):
    p = get_settings(chat_id).get('placement')
    return list(p.get('skip_levels') or []) if p else []


def week_start(day):
    d = datetime.date.fromisoformat(day)
    return (d - datetime.timedelta(days=d.weekday())).isoformat()


def weekly_from(evts, progress, week, now):
    start = datetime.date.fromisoformat(week)
    days = {(start + datetime.timedelta(days=i)).isoformat() for i in range(7)}
    wk = [e for e in evts if _day_of(e['ts']) in days]
    before = [e for e in evts if _day_of(e['ts']) < week]
    m_all = mastery_from([e for e in evts if _day_of(e['ts']) <= max(days)], progress)
    seen_before = {e['word_id'] for e in before if e['word_id']}
    new_words = {e['word_id'] for e in wk if e['word_id'] and e['word_id'] not in seen_before}
    skill_rate = {}
    for sk in ('recognition', 'recall', 'listening', 'pronunciation', 'production', 'communication'):
        xs = [e for e in wk if ACTIVITIES.get(e['activity'], ('', ''))[0] == sk and not e['self']]
        skill_rate[sk] = {'n': len(xs), 'ok': sum(e['correct'] for e in xs)}
    strong = sum(1 for s in m_all.values() if STATES.index(s['state']) >= 3)
    weak = sum(1 for s in m_all.values() if s['recall_n'] + s['recog_n'] >= 3 and (s['recall_ok'] + s['recog_ok']) / (s['recall_n'] + s['recog_n']) < 0.6)
    due = sum(1 for p in progress if p.get('reviews') and p.get('next_review') and p['next_review'] <= now)
    topics = {}
    for wid in new_words:
        meta = v6.index().get(wid)
        if meta:
            topics[meta['topic_id']] = topics.get(meta['topic_id'], 0) + 1
    end_ts = min(now, datetime.datetime.combine(start + datetime.timedelta(days=7), datetime.time(), datetime.timezone.utc).timestamp()
                 - v6.TZ_OFFSET_HOURS * 3600)
    ret, ret_n = retention([e for e in evts if e['ts'] <= end_ts], end_ts, 7, 1)
    return {'week': week, 'total_learned': sum(1 for s in m_all.values() if STATES.index(s['state']) >= 1), 'new_words': len(new_words),
            'strong': strong, 'weak': weak, 'due': due, 'skills': skill_rate, 'active_days': len({_day_of(e['ts']) for e in wk}),
            'topics': dict(sorted(topics.items(), key=lambda kv: (-kv[1], kv[0]))[:5]), 'attempts': len(wk), 'retention': ret, 'retention_n': ret_n}


def weekly_report(chat_id, week=None, now=None, save=True):
    now = time.time() if now is None else now
    week = week or week_start(v6.today(now))
    evts, progress = events(chat_id), v6.progress_rows(chat_id)
    rep = weekly_from(evts, progress, week, now)
    prev_week = (datetime.date.fromisoformat(week) - datetime.timedelta(days=7)).isoformat()
    rep['previous'] = weekly_from(evts, progress, prev_week, now)
    errs = errors(chat_id)
    rep['top_errors'] = [{'category_vi': e['category_vi'], 'wrong': e['wrong'], 'correct': e['correct'], 'count': e['count']}
                         for e in sorted(errs, key=lambda e: -e['count'])[:3]]
    rep['next_goal'] = next_week_goal(rep, v6.get_settings(chat_id)['daily_goal'])
    if save:
        c = _conn()
        try:
            c.execute('INSERT INTO v6_weekly(chat_id,week,data,created_at) VALUES(?,?,?,?) ON CONFLICT(chat_id,week) DO UPDATE SET data=excluded.data, '
                      'created_at=excluded.created_at', (chat_id, week, json.dumps(rep, ensure_ascii=False), now))
            c.commit()
        finally:
            c.close()
    return rep


def next_week_goal(rep, daily_goal):
    if rep['retention'] is not None and rep['retention'] < 0.75:
        return {'new_per_day': max(5, daily_goal // 2), 'focus_vi': tr('bot.vocab6000_smart.ty_le_nho_thap_giam_tu')}
    if rep['due'] > daily_goal * 3:
        return {'new_per_day': max(5, daily_goal // 2), 'focus_vi': tr('bot.vocab6000_smart.con_nhieu_tu_den_han_danh')}
    sk = rep['skills']
    weakest = min((k for k in ('listening', 'production', 'pronunciation') if sk[k]['n'] >= 5), key=lambda k: sk[k]['ok'] / sk[k]['n'], default=None)
    focus = {'listening': tr('bot.vocab6000_smart.luyen_nghe_nhieu_hon_listening_cap'), 'production': tr('bot.vocab6000_smart.tu_dat_cau_voi_cac_tu'),
             'pronunciation': tr('bot.vocab6000_smart.luyen_phat_am_va_cap_am')}.get(weakest, tr('bot.vocab6000_smart.giu_nhip_hoc_deu_moi_ngay'))
    return {'new_per_day': daily_goal, 'focus_vi': focus}


METRICS = {
    'recognition_rate': (ltr('bot.vocab6000_smart.ty_le_nhan_biet'), ltr('bot.vocab6000_smart.so_cau_nhan_biet_dung_tong'), 20),
    'recall_accuracy': (ltr('bot.vocab6000_smart.do_chinh_xac_tu_nho_lai'), ltr('bot.vocab6000_smart.so_lan_tu_nho_go_dung'), 20),
    'delayed_recall': (ltr('bot.vocab6000_smart.nho_lai_sau_thoi_gian_dai'), ltr('bot.vocab6000_smart.ty_le_dung_o_cac_lan'), 15),
    'productive_vocabulary': (ltr('bot.vocab6000_smart.von_tu_su_dung_duoc'), ltr('bot.vocab6000_smart.so_tu_dat_muc_dung_trong'), 0),
    'listening_comprehension': (ltr('bot.vocab6000_smart.hieu_khi_nghe'), ltr('bot.vocab6000_smart.so_cau_nghe_dung_tong_cau'), 15),
    'pronunciation_progress': (ltr('bot.vocab6000_smart.tien_bo_phat_am'), ltr('bot.vocab6000_smart.ty_le_khop_phat_am_14'), 10),
    'speaking_performance': (ltr('bot.cmd_vocab6000.noi'), ltr('bot.vocab6000_smart.ty_le_cau_noi_cau_tu'), 10),
    'conversation_completion': (ltr('bot.vocab6000_smart.hoan_thanh_hoi_thoai'), ltr('bot.vocab6000_smart.so_cuoc_hoi_thoai_ai_da'), 1),
    'retention_rate': (ltr('bot.vocab6000_smart.ty_le_ghi_nho'), ltr('bot.vocab6000_smart.ty_le_dung_khi_on_cac'), 20),
    'novel_use': (ltr('bot.vocab6000_smart.dung_tu_trong_tinh_huong_moi'), ltr('bot.vocab6000_smart.so_tu_nguoi_hoc_tu_dung'), 0),
}


def _rate(xs):
    return (_r(sum(e['correct'] for e in xs) / len(xs), 3) if xs else None), len(xs)


def analytics_from(evts, progress, now, chats=(0, 0), novel=0):
    m = mastery_from(evts, progress)
    d30, d14 = now - 30 * 86400, now - 14 * 86400

    def sk(e):
        return ACTIVITIES.get(e['activity'], ('', False))[0]

    recent = [e for e in evts if e['ts'] >= d30 and not e['self']]
    vals = {
        'recognition_rate': _rate([e for e in recent if sk(e) in RECOGNITION_SKILLS]),
        'recall_accuracy': _rate([e for e in recent if sk(e) == 'recall']),
        'delayed_recall': _rate([e for e in evts if (e['interval_before'] or 0) >= 7 and not e['self'] and ACTIVITIES.get(e['activity'], ('', False))[1]]),
        'productive_vocabulary': (sum(1 for s in m.values() if STATES.index(s['state']) >= 4), None),
        'listening_comprehension': _rate([e for e in recent if sk(e) == 'listening']),
        'speaking_performance': _rate([e for e in recent if sk(e) == 'production']),
        'retention_rate': _rate([e for e in recent if (e['interval_before'] or 0) >= 1 and ACTIVITIES.get(e['activity'], ('', False))[1]]),
        'conversation_completion': ((_r(chats[1] / chats[0], 3) if chats[0] else None), chats[0]),
        'novel_use': (novel, None),
    }
    p_new = [e for e in evts if sk(e) == 'pronunciation' and e['ts'] >= d14]
    p_old = [e for e in evts if sk(e) == 'pronunciation' and d14 - 14 * 86400 <= e['ts'] < d14]
    a, na = _rate(p_new)
    b, nb = _rate(p_old)
    vals['pronunciation_progress'] = ((_r((a - b) * 100, 1) if a is not None and b is not None and na >= 10 and nb >= 10 else None), min(na, nb))
    out = {}
    for k, (label, formula, min_n) in METRICS.items():
        v, n = vals[k]
        enough = n is None or n >= max(1, min_n)
        out[k] = {'label_vi': str(label), 'formula_vi': str(formula), 'value': v if enough else None, 'n': n, 'min_n': min_n,
                  'note_vi': None if enough else tr('bot.vocab6000_smart.chua_du_du_lieu_can_it', min_n=min_n, num=n)}
    counts = {s: 0 for s in STATES[1:]}
    for s in m.values():
        counts[s['state']] += 1
    out['states'] = counts
    return out


def chat_counts(chat_id):
    c = _conn()
    try:
        r = c.execute("SELECT COUNT(*) n, SUM(CASE WHEN status='done' THEN 1 ELSE 0 END) d FROM v6_chat WHERE chat_id=?", (chat_id,)).fetchone()
        nov = c.execute("SELECT report FROM v6_chat WHERE chat_id=? AND status='done'", (chat_id,)).fetchall()
    finally:
        c.close()
    novel = set()
    for row in nov:
        try:
            novel |= set(json.loads(row['report']).get('novel_words') or [])
        except (TypeError, ValueError):
            pass
    return (r['n'] or 0, r['d'] or 0), len(novel)


def analytics(chat_id, now=None):
    now = time.time() if now is None else now
    chats, novel = chat_counts(chat_id)
    return analytics_from(events(chat_id), v6.progress_rows(chat_id), now, chats, novel)


BADGES = [
    ('recall_50', ltr('bot.vocab6000_smart.nho_lai_50_tu'), 'states', 'RECALLED', 50), ('recall_300', ltr('bot.vocab6000_smart.nho_lai_300_tu'), 'states', 'RECALLED', 300),
    ('productive_10', ltr('bot.vocab6000_smart.dung_duoc_10_tu_trong_cau'), 'states', 'PRODUCTIVE', 10), ('productive_100', ltr('bot.vocab6000_smart.dung_duoc_100_tu'), 'states', 'PRODUCTIVE', 100),
    ('communicative_10', ltr('bot.vocab6000_smart.giao_tiep_voi_10_tu'), 'states', 'COMMUNICATIVE', 10),
    ('delayed_80', ltr('bot.vocab6000_smart.tri_nho_ben_nho_80_sau'), 'metric', 'delayed_recall', 0.8),
    ('listening_85', ltr('bot.vocab6000_smart.tai_thinh_nghe_dung_85'), 'metric', 'listening_comprehension', 0.85),
    ('conversation_5', ltr('bot.vocab6000_smart.hoan_thanh_5_hoi_thoai_ai'), 'count', 'conversations', 5),
]


def badges_from(an, conversations_done):
    out = []
    order = STATES[1:]
    for bid, label, kind, key, need in BADGES:
        if kind == 'states':
            have = sum(v for k, v in an['states'].items() if order.index(k) >= order.index(key))
            ok = have >= need
            prog = min(1.0, have / need)
        elif kind == 'metric':
            v = an[key]['value']
            ok = v is not None and v >= need
            prog = 0 if v is None else min(1.0, v / need)
        else:
            ok = conversations_done >= need
            prog = min(1.0, conversations_done / need)
        out.append({'id': bid, 'label_vi': str(label), 'earned': ok, 'progress': _r(prog, 2)})
    return out


def palace_list(chat_id):
    c = _conn()
    try:
        return [dict(json.loads(r['data']), id=r['palace_id']) for r in c.execute('SELECT * FROM v6_palace WHERE chat_id=? ORDER BY updated_at', (chat_id,))]
    finally:
        c.close()


def validate_palace(p):
    if not isinstance(p, dict):
        raise ValueError('palace must be an object')
    pid = str(p.get('id') or '')
    if not re.fullmatch(r'[A-Za-z0-9_-]{1,40}', pid):
        raise ValueError('bad palace id')
    name = str(p.get('name') or '').strip()[:60]
    rooms = p.get('rooms')
    if not name or not isinstance(rooms, list) or not 1 <= len(rooms) <= 12:
        raise ValueError('palace needs a name and 1-12 rooms')
    out_rooms = []
    for room in rooms:
        loci = room.get('loci') if isinstance(room, dict) else None
        if not isinstance(loci, list) or len(loci) > 20:
            raise ValueError('each room needs up to 20 loci')
        out_loci = []
        for l in loci:
            wid = l.get('word_id') if isinstance(l, dict) else None
            if wid is not None and wid not in v6.index():
                raise ValueError('unknown word in palace')
            out_loci.append({'object': str(l.get('object') or '')[:60], 'action': str(l.get('action') or '')[:120], 'word_id': wid})
        out_rooms.append({'name': str(room.get('name') or '')[:40] or tr('bot.vocab6000_smart.phong'), 'loci': out_loci})
    return {'id': pid, 'name': name, 'rooms': out_rooms}


def palace_save(chat_id, p):
    p = validate_palace(p)
    if len(palace_list(chat_id)) >= 10 and not any(x['id'] == p['id'] for x in palace_list(chat_id)):
        raise ValueError(tr('bot.vocab6000_smart.toi_da_10_cung_dien_tri'))
    c = _conn()
    try:
        c.execute('INSERT INTO v6_palace(chat_id,palace_id,data,updated_at) VALUES(?,?,?,?) ON CONFLICT(chat_id,palace_id) DO UPDATE SET data=excluded.data, '
                  'updated_at=excluded.updated_at', (chat_id, p['id'], json.dumps(p, ensure_ascii=False), time.time()))
        c.commit()
    finally:
        c.close()
    return p


def palace_delete(chat_id, pid):
    c = _conn()
    try:
        c.execute('DELETE FROM v6_palace WHERE chat_id=? AND palace_id=?', (chat_id, pid))
        c.commit()
    finally:
        c.close()


def sentences(chat_id, word_id=None):
    c = _conn()
    try:
        q, a = 'SELECT * FROM v6_sentences WHERE chat_id=?', [chat_id]
        if word_id:
            q += ' AND word_id=?'
            a.append(word_id)
        rows = [dict(r) for r in c.execute(q + ' ORDER BY id DESC LIMIT 300', a)]
    finally:
        c.close()
    for r in rows:
        r['verdict'] = json.loads(r['verdict']) if r['verdict'] else None
    return rows


def save_sentence(chat_id, word_id, text, verdict, good, source, now=None):
    now = time.time() if now is None else now
    c = _conn()
    try:
        cur = c.execute('INSERT INTO v6_sentences(chat_id,word_id,text,corrected,verdict,good,source,ts) VALUES(?,?,?,?,?,?,?,?)',
                        (chat_id, word_id, text[:400], (verdict or {}).get('corrected'), json.dumps(verdict, ensure_ascii=False) if verdict else None,
                         int(bool(good)), source, now))
        c.commit()
        return cur.lastrowid
    finally:
        c.close()


def state(chat_id, now=None):
    now = time.time() if now is None else now
    chats, novel = chat_counts(chat_id)
    return {'settings': get_settings(chat_id), 'events': compact_events(chat_id), 'errors': errors(chat_id, True), 'sentences': sentences(chat_id),
            'palaces': palace_list(chat_id), 'chats': {'started': chats[0], 'done': chats[1], 'novel_words': novel}, 'server_time': now}


EVENT_COLS = ('word_id', 'activity', 'skill', 'correct', 'rt_ms', 'confidence', 'hint', 'self', 'interval_before', 'answer', 'expected', 'day', 'ts')
ERROR_COLS = ('id', 'category', 'word_id', 'wrong', 'correct', 'explanation_vi', 'pattern', 'count', 'first_seen', 'last_seen', 'next_review', 'fix_days', 'status')


def export_smart(chat_id):
    c = _conn()
    try:
        evts = [[r[k] for k in EVENT_COLS] for r in c.execute(f'SELECT {",".join(EVENT_COLS)} FROM v6_events WHERE chat_id=? ORDER BY ts', (chat_id,))]
        errs = [{k: r[k] for k in ERROR_COLS} for r in c.execute(f'SELECT {",".join(ERROR_COLS)} FROM v6_errors WHERE chat_id=?', (chat_id,))]
        fsrs = [[r['word_id'], r['stability'], r['difficulty']] for r in c.execute('SELECT * FROM v6_fsrs WHERE chat_id=?', (chat_id,))]
    finally:
        c.close()
    return {'event_cols': list(EVENT_COLS), 'events': evts, 'errors': errs, 'fsrs': fsrs, 'settings': get_settings(chat_id),
            'sentences': [{k: s[k] for k in ('word_id', 'text', 'corrected', 'verdict', 'good', 'source', 'ts')} for s in sentences(chat_id)],
            'palaces': palace_list(chat_id)}


def import_smart(chat_id, data, mode='merge'):
    if not isinstance(data, dict):
        data = {}
    idx = v6.index()
    cols = data.get('event_cols') or list(EVENT_COLS)
    c = _conn()
    n_ev = 0
    try:
        if mode == 'replace':
            for t in ('v6_events', 'v6_errors', 'v6_fsrs', 'v6_sentences', 'v6_palace'):
                c.execute(f'DELETE FROM {t} WHERE chat_id=?', (chat_id,))
        have = {(round(r['ts'], 3), r['word_id'], r['activity']) for r in c.execute('SELECT ts,word_id,activity FROM v6_events WHERE chat_id=?', (chat_id,))}
        for row in (data.get('events') or [])[:200000]:
            if not isinstance(row, list) or len(row) != len(cols):
                continue
            e = dict(zip(cols, row))
            if e.get('activity') not in ACTIVITIES or (e.get('word_id') is not None and e.get('word_id') not in idx):
                continue
            try:
                ts = float(e['ts'])
            except (TypeError, ValueError, KeyError):
                continue
            key = (round(ts, 3), e.get('word_id'), e['activity'])
            if key in have:
                continue
            have.add(key)
            c.execute('INSERT INTO v6_events(chat_id,word_id,activity,skill,correct,rt_ms,confidence,hint,self,interval_before,answer,expected,day,ts) '
                      'VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
                      (chat_id, e.get('word_id'), e['activity'], ACTIVITIES[e['activity']][0], int(bool(e.get('correct'))), e.get('rt_ms'), e.get('confidence'),
                       int(e.get('hint') or 0), int(bool(e.get('self'))), e.get('interval_before'), e.get('answer'), e.get('expected'), v6.today(ts), ts))
            n_ev += 1
        for er in (data.get('errors') or [])[:5000]:
            if not isinstance(er, dict) or er.get('category') not in ERROR_CATEGORIES or not re.fullmatch(r'E[0-9a-f]{10}', str(er.get('id') or '')):
                continue
            fix = er.get('fix_days')
            fix = fix if isinstance(fix, str) else json.dumps(fix or [])
            c.execute(f'INSERT OR REPLACE INTO v6_errors(chat_id,{",".join(ERROR_COLS)}) VALUES(?{",?" * len(ERROR_COLS)})',
                      (chat_id,) + tuple(fix if k == 'fix_days' else er.get(k) for k in ERROR_COLS))
        for wid, s, d in [x for x in (data.get('fsrs') or []) if isinstance(x, list) and len(x) == 3 and x[0] in idx]:
            c.execute('INSERT OR REPLACE INTO v6_fsrs(chat_id,word_id,stability,difficulty,updated_at) VALUES(?,?,?,?,?)', (chat_id, wid, s, d, time.time()))
        old_s = {(round(r['ts'], 3), r['text']) for r in c.execute('SELECT ts,text FROM v6_sentences WHERE chat_id=?', (chat_id,))}
        for s in (data.get('sentences') or [])[:2000]:
            if isinstance(s, dict) and s.get('word_id') in idx and s.get('text') and (round(float(s.get('ts') or 0), 3), s['text']) not in old_s:
                v = s.get('verdict')
                c.execute('INSERT INTO v6_sentences(chat_id,word_id,text,corrected,verdict,good,source,ts) VALUES(?,?,?,?,?,?,?,?)',
                          (chat_id, s['word_id'], str(s['text'])[:400], s.get('corrected'), v if isinstance(v, str) or v is None else json.dumps(v, ensure_ascii=False),
                           int(bool(s.get('good'))), s.get('source'), float(s.get('ts') or time.time())))
        c.commit()
    finally:
        c.close()
    for p in (data.get('palaces') or [])[:10]:
        try:
            palace_save(chat_id, p)
        except ValueError:
            pass
    st = data.get('settings')
    if isinstance(st, dict):
        try:
            update_settings(chat_id, st.get('algorithm'), st.get('session_minutes'), st.get('difficulty'))
            if st.get('placement'):
                cur = get_settings(chat_id)
                cur['placement'] = st['placement']
                _save_settings(chat_id, cur)
        except ValueError:
            pass
    return {'events': n_ev}


def weekly_candidates(now=None):
    if not v6.PUSH_ENABLED:
        return []
    now = time.time() if now is None else now
    local = datetime.datetime.fromtimestamp(now + v6.TZ_OFFSET_HOURS * 3600, datetime.timezone.utc)
    if local.weekday() != 6:
        return []
    week = week_start(v6.today(now))
    hm = v6.local_hhmm(now)
    c = _conn()
    try:
        rows = c.execute('SELECT p.chat_id FROM v6_push p WHERE p.enabled=1 AND p.hhmm<=? AND NOT EXISTS '
                         "(SELECT 1 FROM v6_weekly w WHERE w.chat_id=p.chat_id AND w.week=? AND json_extract(w.data,'$.sent_at') IS NOT NULL)",
                         (hm, week)).fetchall()
    finally:
        c.close()
    return [r['chat_id'] for r in rows if v6.allowed(r['chat_id'])]


def mark_weekly_sent(chat_id, rep, now=None):
    now = time.time() if now is None else now
    rep = dict(rep, sent_at=now)
    c = _conn()
    try:
        c.execute('INSERT INTO v6_weekly(chat_id,week,data,created_at) VALUES(?,?,?,?) ON CONFLICT(chat_id,week) DO UPDATE SET data=excluded.data',
                  (chat_id, rep['week'], json.dumps(rep, ensure_ascii=False), now))
        c.commit()
    finally:
        c.close()
