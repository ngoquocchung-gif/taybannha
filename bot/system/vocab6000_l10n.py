import hashlib
import json
import re
import time

from system import community_library, config, i18n, language, vocab6000 as v6, vocab6000_ai as vai
from system.i18n import tr

SOURCE = 'vi'
BATCH = 20
MAX_TEXT = 600
SCHEMA = '''CREATE TABLE IF NOT EXISTS v6_l10n(
  lang TEXT NOT NULL, item TEXT NOT NULL, version TEXT NOT NULL, data TEXT NOT NULL, created_at REAL NOT NULL,
  PRIMARY KEY(lang, item, version))'''


def lang_of(code=None):
    return (i18n.match(code) if code else None) or i18n.support()


def version():
    return str(v6.topics().get('version') or '1')


def hard_sounds(lang=None):
    notes = language.l1_profile(lang_of(lang)).get('pronunciation') or []
    return sorted({s.replace('g', 'ɡ') for note in notes for s in re.findall(r'/([^/\s]{1,4})/', note)})


def text_item(src):
    return 't:' + hashlib.sha1(src.encode('utf-8')).hexdigest()[:20]


def _conn():
    c = v6._conn()
    c.execute(SCHEMA)
    return c


def _rows(lang, items=None):
    c = _conn()
    try:
        if items is None:
            rows = c.execute('SELECT item, data FROM v6_l10n WHERE lang=? AND version=?', (lang, version())).fetchall()
        else:
            rows = []
            for item in items:
                rows += c.execute('SELECT item, data FROM v6_l10n WHERE lang=? AND version=? AND item=?', (lang, version(), item)).fetchall()
    finally:
        c.close()
    return {r['item']: json.loads(r['data']) for r in rows}


def _store(lang, entries):
    if not entries:
        return
    c = _conn()
    try:
        c.executemany('INSERT OR REPLACE INTO v6_l10n(lang, item, version, data, created_at) VALUES(?,?,?,?,?)',
                      [(lang, item, version(), json.dumps(data, ensure_ascii=False), time.time()) for item, data in entries.items()])
        c.commit()
    finally:
        c.close()


def _split(rows):
    out = {'words': {}, 'texts': {}}
    for item, data in rows.items():
        if item.startswith('t:'):
            out['texts'][data['src']] = data['out']
        else:
            out['words'][item] = data
    return out


def cached(lang=None):
    lang = lang_of(lang)
    return _split({} if lang == SOURCE else _rows(lang))


def clear(lang=None):
    c = _conn()
    try:
        n = c.execute('DELETE FROM v6_l10n WHERE lang=?', (lang_of(lang),)).rowcount
        c.commit()
    finally:
        c.close()
    return n


def meaning(w, lang=None):
    lang = lang_of(lang)
    if lang == SOURCE:
        return w.get('meaning_vi') or ''
    row = _rows(lang, [w['id']]).get(w['id'])
    return row['meaning'] if row else ''


def entry(word_id, lang=None):
    return _rows(lang_of(lang), [word_id]).get(word_id)


def topic_label(topic, lang=None):
    lang = lang_of(lang)
    if lang == SOURCE:
        return topic.get('name_vi') or ''
    row = _rows(lang, [text_item(topic.get('name_vi') or '')]).get(text_item(topic.get('name_vi') or ''))
    return row['out'] if row else str(topic.get('name_en') or '').capitalize()


def _text(value, limit):
    return str(value or '').strip()[:limit] if isinstance(value, str) else ''


def _word_prompt(words, lang):
    items = []
    for w in words:
        topic = v6.topic_name(w['topic_id']) or {}
        items.append({'id': w['id'], 'word': w['word'], 'pos': w.get('part_of_speech') or [], 'cefr': w['cefr'],
                      'topic': topic.get('name_en', ''), 'sense_reference_vi': w.get('meaning_vi') or '',
                      'other_senses_vi': w.get('additional_meanings') or [], 'example_en': w.get('example_en') or ''})
    ctx = dict(language.language_context(), support=lang, support_name_en=i18n.name_of(lang, 'en'),
               support_native=i18n.name_of(lang, 'native'), l1_profile=language.l1_profile(lang))
    name = ctx['support_name_en']
    return f'''{language.prompt_block(ctx=ctx, areas=('vocabulary',), limit=2)}

You write entries of a learner's dictionary of English for {language.learner_phrase(ctx)}.
sense_reference_vi and other_senses_vi are Vietnamese and only tell you which sense is meant; do not copy Vietnamese into your answer.
Items:
{json.dumps(items, ensure_ascii=False)}
Return JSON {{"items": [...]}} with one object per item, keys:
id (unchanged), meaning (short dictionary gloss of the headword in {name}, in that sense, at most 10 words),
other (list of short glosses in {name}, one for each entry of other_senses_vi),
note (one short sentence in {name} about how to use the word or a typical mistake),
example (natural {name} translation of example_en, "" when example_en is empty or {name} is English).
Never translate or respell the headword or the English example. Do not add IPA.'''


def _text_prompt(pairs, lang):
    items = [{'i': i, 'src': src, 'en': en} for i, (src, en) in enumerate(pairs)]
    name = i18n.name_of(lang, 'en')
    return f'''Localize learner-facing texts of an English course into {name} ({i18n.name_of(lang, 'native')}).
Each item has "src" (Vietnamese original) and "en" (the English it translates or names, may be empty).
Write "out" in natural {name} with the meaning of "src". English words, phrases, IPA and anything quoted as an English example stay in English.
Items:
{json.dumps(items, ensure_ascii=False)}
Return JSON {{"items": [{{"i": 0, "out": "..."}}]}} with one object per item.'''


def _ask(chat_id, prompt, generate):
    vai._rate('l10n', chat_id)
    raw = vai._call_json(chat_id, prompt, generate)
    items = raw.get('items') if isinstance(raw, dict) else raw
    if not isinstance(items, list):
        raise ValueError('items missing')
    return [x for x in items if isinstance(x, dict)]


def _gen_words(chat_id, words, lang, generate):
    wanted = {w['id']: w for w in words}
    out = {}
    for it in _ask(chat_id, _word_prompt(words, lang), generate):
        w = wanted.get(it.get('id'))
        gloss = _text(it.get('meaning'), 160)
        if not w or not gloss:
            continue
        other = it.get('other') if isinstance(it.get('other'), list) else []
        out[w['id']] = {'meaning': gloss, 'other': [x for x in (_text(v, 120) for v in other[:len(w.get('additional_meanings') or [])]) if x],
                        'note': _text(it.get('note'), 300), 'example': _text(it.get('example'), 300) if w.get('example_en') else ''}
    return out


def _gen_texts(chat_id, pairs, lang, generate):
    out = {}
    for it in _ask(chat_id, _text_prompt(pairs, lang), generate):
        i, value = it.get('i'), _text(it.get('out'), MAX_TEXT * 2)
        if isinstance(i, int) and 0 <= i < len(pairs) and value:
            out[text_item(pairs[i][0])] = {'src': pairs[i][0], 'out': value}
    return out


def ensure(chat_id, word_ids=(), texts=(), lang=None, generate=None):
    lang = lang_of(lang)
    if lang == SOURCE:
        return {'words': {}, 'texts': {}}
    index = v6.index()
    ids = [i for i in dict.fromkeys(word_ids) if isinstance(i, str) and i in index]
    pairs = {}
    for pair in texts:
        if isinstance(pair, (list, tuple)) and pair and isinstance(pair[0], str) and 0 < len(pair[0]) <= MAX_TEXT:
            pairs[pair[0]] = _text(pair[1], MAX_TEXT) if len(pair) > 1 else ''
    if len(ids) + len(pairs) > BATCH:
        raise ValueError(f'at most {BATCH} items')
    have = _rows(lang, ids + [text_item(s) for s in pairs])
    words = [v6.word(i) for i in ids if i not in have]
    todo = [(s, e) for s, e in pairs.items() if text_item(s) not in have]
    if words or todo:
        if not vai.available() and generate is None:
            raise vai.Unavailable(tr('bot.vocab6000_l10n.ensure.chua_co_ai', lang=i18n.name_of(lang, 'native')))
        try:
            fresh = {}
            if words:
                fresh.update(_gen_words(chat_id, words, lang, generate))
            if todo:
                fresh.update(_gen_texts(chat_id, todo, lang, generate))
        except (vai.RateLimited, vai.QuotaExceeded, vai.Unavailable):
            raise
        except Exception as exc:
            config.logger.warning('[Vocab6000] l10n %s failed: %s', lang, str(exc)[:200])
            raise vai.Unavailable(tr('bot.vocab6000_l10n.ensure.khong_tao_duoc', lang=i18n.name_of(lang, 'native'))) from exc
        _store(lang, fresh)
        have.update(fresh)
        community_library.offer_vocab(lang, version(), {k: v for k, v in fresh.items() if not k.startswith('t:')})
    return _split(have)


def import_entries(lang, items):
    lang = i18n.match(lang) if lang else None
    if not lang or lang == SOURCE or not isinstance(items, dict):
        raise ValueError('lang')
    index = v6.index()
    entries = {}
    for wid, it in list(items.items())[:BATCH * 5]:
        if wid not in index or not isinstance(it, dict) or str(it.get('version') or '') != version():
            continue
        c = it.get('content') if isinstance(it.get('content'), dict) else {}
        gloss = _text(c.get('meaning'), 160)
        if not gloss or community_library.private_hits(' '.join(str(x) for x in c.values())):
            continue
        other = c.get('other') if isinstance(c.get('other'), list) else []
        entries[wid] = {'meaning': gloss, 'other': [x for x in (_text(v, 120) for v in other[:6]) if x], 'note': _text(c.get('note'), 300), 'example': _text(c.get('example'), 300)}
    _store(lang, entries)
    return len(entries)


def try_ensure(chat_id, word_ids=(), lang=None, generate=None):
    ids = list(dict.fromkeys(word_ids))
    try:
        for i in range(0, len(ids), BATCH):
            ensure(chat_id, ids[i:i + BATCH], lang=lang, generate=generate)
    except (vai.RateLimited, vai.QuotaExceeded, vai.Unavailable) as exc:
        return str(exc)
    return ''
