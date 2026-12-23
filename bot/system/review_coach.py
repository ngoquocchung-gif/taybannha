from __future__ import annotations

import html
import os
import re
import time
from datetime import datetime, timedelta, timezone

from system import billing, config, learner, teacher_memory as tm
from system.i18n import tr, ltr

MODE = os.getenv('REVIEW_REMINDERS', 'vip').strip().lower()


def _int_env(name: str, default: int) -> int:
    try:
        return int(float(os.getenv(name, str(default)) or default))
    except ValueError:
        return default


REMINDER_HOUR = max(0, min(23, _int_env('REVIEW_REMINDER_HOUR', 19)))
WINDOW_HOURS = 3
try:
    TZ = timezone(timedelta(hours=float(os.getenv('REVIEW_TZ_OFFSET', '7') or 7)))
except ValueError:
    TZ = timezone(timedelta(hours=7))
MIN_DUE = max(1, _int_env('REVIEW_MIN_DUE', 2))
SESSION_ITEMS = max(1, min(10, _int_env('REVIEW_SESSION_ITEMS', 5)))
LOOP_SECONDS = 900
MAX_SENDS_PER_LOOP = 40
SOURCE = 'telegram_review'
_NOT_TEXT = ('pronunciation', 'word_stress', 'sentence_stress', 'listening_comprehension')
PATTERN_EVENT = {'ok': 'used_independently', 'hint': 'used_with_hint', 'no': 'forgot'}
VOCAB_USAGE = {'ok': 'recalled', 'hint': 'recalled_with_hint', 'no': 'forgot'}


def enabled() -> bool:
    return MODE not in {'0', 'off', 'false', 'no'}


def ensure_schema(c) -> None:
    c.execute('''CREATE TABLE IF NOT EXISTS review_reminders(
        chat_id INTEGER NOT NULL, day TEXT NOT NULL, sent_at REAL NOT NULL, due_count INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'sent', PRIMARY KEY(chat_id, day))''')


def local_now(now: float | None = None) -> datetime:
    return datetime.fromtimestamp(now if now is not None else time.time(), TZ)


def local_day(now: float | None = None) -> str:
    return local_now(now).strftime('%Y-%m-%d')


def _day_start(now: float) -> float:
    d = local_now(now)
    return d.replace(hour=0, minute=0, second=0, microsecond=0).timestamp()


def in_window(now: float | None = None) -> bool:
    return REMINDER_HOUR <= local_now(now).hour < REMINDER_HOUR + WINDOW_HOURS


def _pattern_item(r) -> dict:
    return {'kind': 'm', 'id': int(r['id']), 'label': r['label'] or '', 'wrong': r['example_wrong'] or '',
            'correct': r['example_correct'] or '', 'explanation': r['explanation'] or '',
            'occurrences': int(r['occurrences'] or 0), 'status': r['status'] or 'active'}


def _vocab_item(r) -> dict:
    return {'kind': 'v', 'id': int(r['id']), 'word': r['word'] or '', 'meaning': r['meaning'] or '',
            'example': r['example'] or '', 'knowledge': r['knowledge'] or 'new'}


_PATTERN_SQL = ("SELECT * FROM mistake_patterns WHERE chat_id=? AND next_review_at<=? AND status<>'merged' "
                "AND error_type NOT IN ({}) AND COALESCE(example_wrong,'')<>'' AND COALESCE(example_correct,'')<>'' "
                .format(','.join('?' * len(_NOT_TEXT))))
_VOCAB_SQL = ("SELECT rowid AS id, word, meaning, example, COALESCE(knowledge,'new') AS knowledge FROM vocab "
              "WHERE chat_id=? AND next_review IS NOT NULL AND next_review<=? AND COALESCE(meaning,'')<>'' ")


def due_items(chat_id: int, limit: int = SESSION_ITEMS, now: float | None = None) -> list:
    now = now or time.time()
    tm.ensure_schema()
    with learner.LOCK:
        c = learner.db()
        try:
            mistakes = c.execute(_PATTERN_SQL + "ORDER BY CASE WHEN status='mastered' THEN 1 ELSE 0 END, occurrences DESC, next_review_at LIMIT ?",
                                 (int(chat_id), now, *_NOT_TEXT, int(limit))).fetchall()
            words = c.execute(_VOCAB_SQL + "ORDER BY CASE WHEN status='weak' THEN 0 ELSE 1 END, next_review LIMIT ?",
                              (int(chat_id), now, int(limit))).fetchall()
        finally:
            c.close()
    m, v = [_pattern_item(r) for r in mistakes], [_vocab_item(r) for r in words]
    out = []
    while (m or v) and len(out) < limit:
        if m:
            out.append(m.pop(0))
        if v and len(out) < limit:
            out.append(v.pop(0))
    return out


def due_counts(chat_id: int, now: float | None = None) -> dict:
    now = now or time.time()
    tm.ensure_schema()
    with learner.LOCK:
        c = learner.db()
        try:
            m = c.execute('SELECT COUNT(*) n FROM (' + _PATTERN_SQL + ')', (int(chat_id), now, *_NOT_TEXT)).fetchone()['n']
            v = c.execute('SELECT COUNT(*) n FROM (' + _VOCAB_SQL + ')', (int(chat_id), now)).fetchone()['n']
        finally:
            c.close()
    return {'mistakes': int(m or 0), 'vocabulary': int(v or 0), 'total': int(m or 0) + int(v or 0)}


def get_item(chat_id: int, kind: str, item_id) -> dict | None:
    try:
        iid = int(item_id)
    except (TypeError, ValueError):
        return None
    with learner.LOCK:
        c = learner.db()
        try:
            if kind == 'm':
                r = c.execute("SELECT * FROM mistake_patterns WHERE id=? AND chat_id=? AND status<>'merged'", (iid, int(chat_id))).fetchone()
                return _pattern_item(r) if r else None
            if kind == 'v':
                r = c.execute("SELECT rowid AS id, word, meaning, example, COALESCE(knowledge,'new') AS knowledge FROM vocab "
                              "WHERE rowid=? AND chat_id=?", (iid, int(chat_id))).fetchone()
                return _vocab_item(r) if r else None
        finally:
            c.close()
    return None


def is_due(chat_id: int, kind: str, item_id, now: float | None = None) -> bool:
    now = now or time.time()
    with learner.LOCK:
        c = learner.db()
        try:
            if kind == 'm':
                r = c.execute('SELECT next_review_at t FROM mistake_patterns WHERE id=? AND chat_id=?', (int(item_id), int(chat_id))).fetchone()
            else:
                r = c.execute('SELECT next_review t FROM vocab WHERE rowid=? AND chat_id=?', (int(item_id), int(chat_id))).fetchone()
        finally:
            c.close()
    return bool(r) and r['t'] is not None and float(r['t']) <= now


def record_result(chat_id: int, kind: str, item_id, result: str) -> dict:
    if result not in PATTERN_EVENT:
        return {'saved': False, 'error': 'invalid_result'}
    if kind == 'm':
        out = tm.record_pattern_review(chat_id, item_id, PATTERN_EVENT[result], note='In-app review (self-rated)', source=SOURCE)
        return out
    if kind == 'v':
        item = get_item(chat_id, 'v', item_id)
        if not item:
            return {'saved': False, 'error': 'not_found'}
        if not is_due(chat_id, 'v', item_id):
            return {'saved': False, 'error': 'not_due', 'already_reviewed': True}
        out = tm.record_vocab_usage(chat_id, None, [{'word': item['word'], 'usage': VOCAB_USAGE[result]}], source=SOURCE)
        if out.get('saved'):
            first = (out.get('items') or [{}])[0]
            return {'saved': True, 'next_review': first.get('next_review'), 'knowledge': first.get('knowledge')}
        return out
    return {'saved': False, 'error': 'invalid_kind'}


def _e(value) -> str:
    return html.escape(str(value or ''), quote=False)


def _mask(text: str, word: str) -> str:
    if not word:
        return text
    return re.sub(re.escape(word), '…', text, flags=re.IGNORECASE)


def prompt_text(item: dict, index: int, total: int) -> str:
    head = tr('bot.review_coach.prompt_text.on_tap', index=index, total=total) + '\n\n'
    if item['kind'] == 'm':
        times = (' ' + tr('bot.review_coach.prompt_text.da_gap_lan', occurrences=item["occurrences"])) if item['occurrences'] > 1 else ''
        return (tr('bot.review_coach.prompt_text.loi_can_nho_ban_tung_noi', head=head, label=_e(item["label"]), times=times, wrong=_e(item["wrong"])))
    meaning = _mask(item['meaning'], item['word'])
    n = len(item['word'].split())
    return (tr('bot.review_coach.prompt_text.tu_cum_tieng_anh_nao_co', head=head, meaning=_e(meaning), n=(' ' + tr('bot.review_coach.prompt_text.tu', n=n)) if n > 1 else ''))


def answer_text(item: dict, index: int, total: int) -> str:
    head = tr('bot.review_coach.prompt_text.on_tap', index=index, total=total) + '\n\n'
    if item['kind'] == 'm':
        expl = f'\n💡 {_e(item["explanation"])}' if item['explanation'] else ''
        return (tr('bot.review_coach.answer_text.ban_tung_noi_cau_dung_ban', head=head, wrong=_e(item["wrong"]), correct=_e(item["correct"]), expl=expl))
    example = ('\n' + tr('bot.review_coach.answer_text.vi_du', example=_e(item["example"]))) if item['example'] else ''
    return (tr('bot.review_coach.answer_text.ban_co_tu_nho_ra_truoc', head=head, word=_e(item["word"]), meaning=_e(item["meaning"]), example=example))


RESULT_LABEL = {'ok': ltr('bot.review.rate_kb.tu_lam_dung'), 'hint': ltr('bot.review_coach.review_coach.gan_dung_can_xem_dap_an'), 'no': ltr('bot.grammar.keyboard.chua_nho')}


def result_text(item: dict, index: int, total: int, result: str, saved: dict) -> str:
    body = answer_text(item, index, total).rsplit('\n\n', 1)[0]
    if saved.get('saved'):
        when = saved.get('next_review') or ''
        note = {'ok': tr('bot.review_coach.result_text.tot_lam_khoang_cach_on_se'), 'hint': tr('bot.review_coach.result_text.muc_nay_se_duoc_on_lai'),
                'no': tr('bot.review_coach.result_text.khong_sao_muc_nay_se_quay')}[result]
        line = f'{RESULT_LABEL[result]} · {note}' + (('\n' + tr('bot.review_coach.result_text.lan_on_toi', when=_e(when))) if when else '')
    elif saved.get('already_reviewed'):
        line = tr('bot.review_coach.result_text.muc_nay_da_duoc_on_roi')
    else:
        line = tr('bot.review_coach.result_text.chua_luu_duoc_ket_qua_on')
    return body + '\n\n' + line


def reminder_text(counts: dict, first_name: str = '') -> str:
    parts = []
    if counts.get('mistakes'):
        parts.append(tr('bot.review_coach.reminder_text.loi_ban_hay_gap', mistakes=counts["mistakes"]))
    if counts.get('vocabulary'):
        parts.append(tr('bot.review_coach.reminder_text.tu_cum_tu', vocabulary=counts["vocabulary"]))
    total = int(counts.get('total') or 0)
    minutes = max(1, round(min(total, SESSION_ITEMS) * 0.5))
    hello = (tr('bot.review_coach.reminder_text.chao', first_name=_e(first_name)) + ' ') if first_name else ''
    return (tr('bot.review_coach.reminder_text.den_gio_on_tap_roi_hom', hello=hello, total=total, parts=', '.join(parts), minutes=minutes))


def done_text(reviewed: int) -> str:
    return (tr('bot.review_coach.done_text.xong_phien_on_tap_ban_da', reviewed=reviewed))


EMPTY_TEXT = (ltr('bot.review_coach.review_coach.hien_chua_co_muc_nao_den'))


def settings_note() -> str:
    if not enabled():
        return tr('bot.review_coach.settings_note.bot_khong_tu_gui_nhac_nho')
    who = '' if MODE == 'all' else (' ' + tr('bot.review_coach.settings_note.danh_cho_hoc_vien_vip'))
    return (tr('bot.review_coach.settings_note.khi_bat_neu_co_loi_hoac', who=who, reminder_hour=REMINDER_HOUR, reminder_hour2=(REMINDER_HOUR + WINDOW_HOURS) % 24))


def _settings(chat_id: int) -> dict:
    with learner.LOCK:
        c = learner.db()
        try:
            r = c.execute('SELECT u.status, s.notifications_enabled FROM users u LEFT JOIN user_settings s ON s.user_id=u.id '
                          'WHERE u.telegram_id=?', (int(chat_id),)).fetchone()
        finally:
            c.close()
    if not r:
        return {'status': 'active', 'notifications': True}
    n = r['notifications_enabled']
    return {'status': (r['status'] or 'active').lower(), 'notifications': n is None or int(n) == 1}


def _eligible_user(chat_id: int) -> bool:
    if not config.user_allowed(chat_id):
        return False
    if MODE == 'all':
        return True
    return billing.is_vip(chat_id)


def studied_today(chat_id: int, now: float | None = None) -> bool:
    start = _day_start(now or time.time())
    with learner.LOCK:
        c = learner.db()
        try:
            r1 = c.execute('SELECT 1 FROM learning_events WHERE chat_id=? AND source=? AND created_at>=? LIMIT 1',
                           (int(chat_id), SOURCE, start)).fetchone()
            r2 = c.execute('SELECT 1 FROM teacher_sessions WHERE chat_id=? AND started_at>=? AND learner_turns>=2 LIMIT 1',
                           (int(chat_id), start)).fetchone()
        finally:
            c.close()
    return bool(r1 or r2)


def reminded_today(chat_id: int, now: float | None = None) -> bool:
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            r = c.execute('SELECT 1 FROM review_reminders WHERE chat_id=? AND day=?', (int(chat_id), local_day(now))).fetchone()
        finally:
            c.close()
    return bool(r)


def mark_reminded(chat_id: int, due: int, status: str = 'sent', now: float | None = None) -> None:
    now = now or time.time()
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            c.execute('INSERT OR REPLACE INTO review_reminders(chat_id,day,sent_at,due_count,status) VALUES(?,?,?,?,?)',
                      (int(chat_id), local_day(now), now, int(due), status[:20]))
            c.commit()
        finally:
            c.close()


def candidates(now: float | None = None) -> list:
    now = now or time.time()
    tm.ensure_schema()
    with learner.LOCK:
        c = learner.db()
        try:
            rows = c.execute("SELECT DISTINCT chat_id FROM mistake_patterns WHERE next_review_at<=? AND status<>'merged' "
                             "UNION SELECT DISTINCT chat_id FROM vocab WHERE next_review IS NOT NULL AND next_review<=?",
                             (now, now)).fetchall()
        finally:
            c.close()
    return sorted({int(r['chat_id']) for r in rows if r['chat_id']})


def reminder_plan(chat_id: int, now: float | None = None) -> dict | None:
    now = now or time.time()
    if not enabled() or not in_window(now) or not _eligible_user(chat_id):
        return None
    st = _settings(chat_id)
    if not st['notifications'] or st['status'] in {'blocked', 'suspended', 'deleted'}:
        return None
    if reminded_today(chat_id, now) or studied_today(chat_id, now):
        return None
    counts = due_counts(chat_id, now)
    return counts if counts['total'] >= MIN_DUE else None
