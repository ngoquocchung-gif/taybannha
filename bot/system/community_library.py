import copy
import json
import re

from system import i18n, lesson_factory as lf

CORE_KEYS = ('schemaVersion', 'target', 'targetLocale', 'level', 'icon', 'idea', 'title', 'goal', 'characters', 'scenes', 'segments', 'glossary', 'items', 'activities', 'roleplay', 'topics', 'imageScene', 'fingerprint')
LESSON_ID = re.compile(r'^es_(mx|es)_[a-f0-9]{24}$')
MAX_BYTES = 240 * 1024
QUALITY = 80
SLOT = '_'
_PRIVATE = (
    ('email', re.compile(r'[\w.%+-]+@[\w-]+(?:\.[\w-]+)+')),
    ('secret', re.compile(r'AIza[\w\-]{20,}|\b(?:sk-|gsk_)[A-Za-z0-9]{20,}|\b(?:bearer|token|api[_-]?key)\s*[:=]\s*[\w.\-]{16,}|[?&](?:key|token|sig)=[\w.\-]{12,}', re.I)),
    ('phone', re.compile(r'(?<!\d)\+?\d[\d ().-]{8,}\d(?!\d)')),
)


def canonical(value):
    return json.dumps(value, ensure_ascii=False, sort_keys=True, separators=(',', ':'))


def _strings(value):
    if isinstance(value, str):
        return [value]
    items = value.values() if isinstance(value, dict) else value if isinstance(value, list) else ()
    return [s for x in items for s in _strings(x)]


def learner_names(chat_id):
    from system import learner
    with learner.LOCK:
        c = learner.db()
        try:
            rows = c.execute('SELECT display_name AS n FROM users WHERE telegram_id=? UNION SELECT username FROM users WHERE telegram_id=? UNION SELECT p.full_name FROM user_profiles p JOIN users u ON u.id=p.user_id WHERE u.telegram_id=?', (chat_id,) * 3).fetchall()
        finally:
            c.close()
    skip = {str((i18n._catalog(x['code'], 'app') or {}).get('app.app_keys.ban') or '').strip().casefold() for x in i18n.locales()}
    return [n for n in {str(r['n'] or '').strip() for r in rows} if len(n) >= 3 and n.casefold() not in skip]


def private_hit(texts, names=()):
    joined = '\n'.join(texts)
    for code, rx in _PRIVATE:
        if rx.search(joined):
            return code
    return 'name' if any(re.search(r'(?<!\w)' + re.escape(n) + r'(?!\w)', joined, re.I) for n in names) else ''


def _core(lesson):
    out = {k: copy.deepcopy(lesson[k]) for k in CORE_KEYS if k in lesson}
    for name, slot in lf._slots(out).items():
        spanish = slot.get('es') if name in ('title', 'goal') or name.startswith('scene:') else None
        slot.clear()
        slot[SLOT] = ''
        if spanish:
            slot['es'] = spanish
    return out


def pack(lesson, support, names=()):
    if not isinstance(lesson, dict) or lesson.get('origin') != 'ai' or lesson.get('target') != 'es' or lesson.get('schemaVersion') != lf.SCHEMA:
        return None, 'content'
    try:
        if lf.fingerprint(lesson) != lesson.get('fingerprint'):
            return None, 'content'
        texts = {k: v.get(support) for k, v in lf._slots(lesson).items()}
    except (KeyError, TypeError, AttributeError):
        return None, 'content'
    if support not in (lesson.get('supports') or []) or not all(isinstance(v, str) and v.strip() for v in texts.values()):
        return None, 'support'
    lines = lf.dialogue(lesson).split('\n')
    if any(lf.is_foreign_line(x) for x in lines) or not lf.reads_as(lines, 'es'):
        return None, 'not_spanish'
    core = _core(lesson)
    hit = private_hit(_strings(core) + list(texts.values()), names)
    if hit:
        return None, 'private_' + hit
    if len(canonical(core).encode('utf-8')) > MAX_BYTES:
        return None, 'too_large'
    return {'content_type': 'lesson', 'learning_lang': 'es', 'target_locale': core['targetLocale'], 'cefr': core['level'], 'quality_score': QUALITY, 'support': support, 'content': core, 'texts': texts}, ''


def unpack(lesson_id, content, texts, support, version=1):
    if not LESSON_ID.match(str(lesson_id or '')) or not isinstance(content, dict) or not isinstance(texts, dict):
        raise ValueError('content')
    if content.get('target') != 'es' or content.get('targetLocale') not in i18n.registry()['targetLocales'] or content.get('schemaVersion') != lf.SCHEMA or i18n.info(support) is None:
        raise ValueError('content')
    try:
        core = _core(content)
        slots = lf._slots(core)
        if set(slots) != set(texts) or any(lf.is_foreign_line(x) for x in lf.dialogue(core).split('\n')):
            raise ValueError('content')
        for text in _strings(core):
            lf._text(text, 'content', 600, False)
        for name, slot in slots.items():
            slot.pop(SLOT, None)
            slot.setdefault(support, lf._text(texts[name], name, 600))
        if lf.fingerprint(core) != core.get('fingerprint'):
            raise ValueError('content')
    except (KeyError, TypeError, AttributeError, lf.Rejected) as exc:
        raise ValueError('content') from exc
    return {**core, 'lessonId': f'com-{lesson_id}', 'revision': 1, 'origin': 'ai', 'locales': [core['targetLocale']], 'supports': [support],
            'audio': {'state': 'pending', 'file': None, 'timeline': []}, 'community': {'id': lesson_id, 'version': int(version)}}
