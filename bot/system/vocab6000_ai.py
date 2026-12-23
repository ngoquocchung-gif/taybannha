import json
import os
import random
import re
import threading
import time
import uuid

from system import config, i18n, language
from system import vocab6000 as v6
from system import vocab6000_smart as smart
from system.i18n import tr, ltr

AI_ENABLED = (os.getenv('VOCAB6000_SMART_AI', 'on') or 'on').strip().lower() not in ('0', 'false', 'off', 'no')
PER_HOUR = {'sentence': int(os.getenv('VOCAB6000_SENTENCE_PER_HOUR', '40') or 40), 'chat': int(os.getenv('VOCAB6000_CHAT_TURNS_PER_HOUR', '60') or 60),
            'pron': int(os.getenv('VOCAB6000_PRON_PER_HOUR', '30') or 30),
            'l10n': int(os.getenv('VOCAB6000_L10N_PER_HOUR', '120') or 120)}
MAX_AUDIO_BYTES = 1_600_000
MAX_TURNS = 30
CHAT_MODES = {
    'beginner': 'Beginner conversation: very short, simple sentences (A1–A2), slow pace, everyday topics.',
    'daily': 'Daily conversation about routines, family, hobbies and plans.',
    'travel': 'Travel conversation: airport, hotel, directions, sightseeing.',
    'restaurant': 'Restaurant role-play: the AI is a waiter, the learner is a customer.',
    'shopping': 'Shopping role-play: the AI is a shop assistant, the learner is a customer.',
    'workplace': 'Workplace conversation with a friendly colleague: tasks, meetings, schedules.',
    'business': 'Business conversation: meetings, negotiation, emails, presentations (B1–C1).',
    'free': 'Free conversation on any topic the learner chooses.',
    'interview': 'Job interview practice: the AI is the interviewer and asks typical interview questions one at a time.',
    'roleplay': 'Role-play situation chosen by the learner (the learner describes it in the first message).',
}
MODE_TOPIC = {'travel': 'T09', 'restaurant': 'T11', 'shopping': 'T07', 'workplace': 'T14', 'business': 'T14'}
HELP_RE = re.compile(r"^\s*(\?|help|hint|gợi ý|goi y|giúp|giup|không biết|khong biet|i don't know)\b", re.I)
_RATE, _LOCK = {}, threading.Lock()


class Unavailable(Exception):
    pass


class RateLimited(Exception):
    pass


class QuotaExceeded(Exception):
    pass


def available():
    return AI_ENABLED and bool(getattr(config, 'GEMINI_KEYS', None))


def _rate(kind, chat_id):
    now = time.time()
    with _LOCK:
        q = [t for t in _RATE.get((kind, chat_id), []) if now - t < 3600]
        if len(q) >= PER_HOUR[kind]:
            _RATE[(kind, chat_id)] = q
            raise RateLimited(tr('bot.vocab6000_ai.da_dung_het_luot_gio_cho', PER_HOUR=PER_HOUR[kind]))
        q.append(now)
        _RATE[(kind, chat_id)] = q


def _call_json(chat_id, prompt, generate=None, audio=None, mime=None):
    from system import quota
    token = quota.set_chat_id(chat_id)
    try:
        if generate is not None:
            return generate(prompt)
        from system import ai
        if audio is not None:
            return ai.generate_json_audio(prompt, audio, mime)
        return ai.generate_json(prompt, max_output_tokens=4096)
    except RuntimeError as exc:
        if 'AI_QUOTA_EXCEEDED' in str(exc):
            raise QuotaExceeded(tr('bot.vocab6000_ai.ban_da_dung_het_luot_ai')) from exc
        raise
    finally:
        quota.reset(token)


def word_forms(word):
    w = word.lower()
    if ' ' in w:
        return {w}
    out = set(v6._forms(w))
    irregular = smart_irregular().get(w)
    if irregular:
        out |= irregular
    return out


def smart_irregular():
    return {'be': {'is', 'am', 'are', 'was', 'were', 'been', 'being'}, 'have': {'has', 'had', 'having'}, 'do': {'does', 'did', 'done', 'doing'},
            'go': {'goes', 'went', 'gone'}, 'make': {'made'}, 'take': {'took', 'taken'}, 'see': {'saw', 'seen'}, 'come': {'came'}, 'get': {'got', 'gotten'},
            'give': {'gave', 'given'}, 'know': {'knew', 'known'}, 'think': {'thought'}, 'tell': {'told'}, 'say': {'said'}, 'find': {'found'},
            'buy': {'bought'}, 'bring': {'brought'}, 'teach': {'taught'}, 'catch': {'caught'}, 'feel': {'felt'}, 'leave': {'left'}, 'keep': {'kept'},
            'sleep': {'slept'}, 'meet': {'met'}, 'pay': {'paid'}, 'sell': {'sold'}, 'send': {'sent'}, 'spend': {'spent'}, 'build': {'built'},
            'write': {'wrote', 'written'}, 'speak': {'spoke', 'spoken'}, 'break': {'broke', 'broken'}, 'choose': {'chose', 'chosen'},
            'drive': {'drove', 'driven'}, 'eat': {'ate', 'eaten'}, 'fall': {'fell', 'fallen'}, 'forget': {'forgot', 'forgotten'}, 'begin': {'began', 'begun'},
            'drink': {'drank', 'drunk'}, 'swim': {'swam', 'swum'}, 'sing': {'sang', 'sung'}, 'run': {'ran'}, 'win': {'won'}, 'lose': {'lost'},
            'understand': {'understood'}, 'stand': {'stood'}, 'sit': {'sat'}, 'hold': {'held'}, 'lend': {'lent'}, 'steal': {'stole', 'stolen'},
            'rise': {'rose', 'risen'}, 'wear': {'wore', 'worn'}, 'fly': {'flew', 'flown'}, 'grow': {'grew', 'grown'}, 'draw': {'drew', 'drawn'}}


def _tokens(text):
    return re.findall(r"[a-z]+(?:'[a-z]+)?", str(text or '').lower())


def contains_word(text, word):
    low = ' '.join(_tokens(text))
    if ' ' in word.strip():
        parts = _tokens(word)
        if not parts:
            return False
        pat = r'\b' + r'\w*\s+(?:\w+\s+){0,2}?'.join(re.escape(p) for p in parts) + r'\w*'
        return re.search(pat, low) is not None
    toks = set(_tokens(text))
    return bool(toks & word_forms(word))


def _str(x, n=400):
    return str(x or '').strip()[:n]


def _bool(x):
    if isinstance(x, bool):
        return x
    return str(x).strip().lower() in ('true', 'yes', '1')


def _errors_list(raw, limit=6):
    out = []
    for e in (raw if isinstance(raw, list) else [])[:limit]:
        if not isinstance(e, dict):
            continue
        typ = _str(e.get('type'), 20).lower()
        typ = typ if typ in ('grammar', 'vocabulary', 'structure', 'communication') else 'grammar'
        wrong, right = _str(e.get('wrong'), 200), _str(e.get('right') or e.get('correct'), 200)
        if wrong and right and wrong.lower() != right.lower():
            out.append({'type': typ, 'wrong': wrong, 'right': right, 'explain_vi': _str(e.get('explain_vi') or e.get('explanation_vi'), 300)})
    return out


def validate_sentence_verdict(raw):
    if not isinstance(raw, dict):
        raise ValueError('verdict must be an object')
    nat = raw.get('natural')
    try:
        nat = max(1, min(5, int(round(float(nat)))))
    except (TypeError, ValueError):
        raise ValueError('natural must be 1-5')
    v = {'grammar_ok': _bool(raw.get('grammar_ok')), 'meaning_ok': _bool(raw.get('meaning_ok')), 'context_ok': _bool(raw.get('context_ok', True)),
         'natural': nat, 'corrected': _str(raw.get('corrected'), 400), 'explanation_vi': _str(raw.get('explanation_vi'), 600),
         'better': [_str(x, 300) for x in (raw.get('better') or [])[:3] if _str(x)], 'errors': _errors_list(raw.get('errors'))}
    if 'answers_question' in raw:
        v['answers_question'] = _bool(raw.get('answers_question'))
    if not v['explanation_vi']:
        raise ValueError('missing explanation')
    return v


ELABORATE = [
    ('relation', ltr('bot.vocab6000_ai.tu_lien_quan_den_tu_nao')),
    ('contrast', ltr('bot.vocab6000_ai.tu_khac_nhu_the_nao_viet')),
    ('when', ltr('bot.vocab6000_ai.khi_nao_ban_se_dung_tu')),
    ('life', ltr('bot.vocab6000_ai.ban_co_the_dung_de_noi')),
]


def elaboration_questions(word_id):
    w = v6.word(word_id)
    if not w:
        raise ValueError('unknown word')
    rel = smart._smart('relations.json')['rel'].get(word_id, [])
    conf = next((t for k, t, *_ in rel if k == 'confusable'), None) or next((t for k, t, *_ in rel if k == 'synonym'), None)
    related = [v6.word(t)['word'] for k, t, *_ in rel[:6]]
    out = []
    for key, tpl in ELABORATE:
        if key == 'contrast' and not conf:
            continue
        out.append({'id': key, 'question_vi': tpl.format(w=w['word'], o=v6.word(conf)['word'] if conf else ''), 'related': related})
    return out


def _sentence_prompt(w, text, mode, question):
    task = (f'The learner answered this elaboration question: "{question}". Judge whether the answer addresses the question '
            '(field answers_question) and evaluate the English.') if mode == 'elaborate' else 'The learner wrote their own example sentence.'
    ctx = language.language_context()
    return f'''{language.prompt_block(ctx=ctx, areas=('grammar', 'vocabulary'), limit=2)}

You are a careful Spanish teacher for {language.learner_phrase(ctx)}.
Target word: "{w['word']}" ({', '.join(w.get('part_of_speech') or [])}, CEFR {w['cefr']}), reference meaning in Vietnamese: "{w['meaning_vi']}".
{task}
Learner text: """{text}"""
Evaluate strictly but kindly. Do not invent errors. Keep the learner's idea when correcting.
Return JSON with keys:
grammar_ok (bool), meaning_ok (bool: the target word is used with the meaning above), context_ok (bool: sensible real-life context),
natural (integer 1-5: how natural it sounds to a native speaker), corrected (the corrected text, or the same text if correct),
explanation_vi (2-3 short sentences in {ctx['support_name_en']} explaining the result), better (up to 2 more natural versions),
errors (list of objects: type one of grammar|vocabulary|structure, wrong, right, explain_vi){', answers_question (bool)' if mode == 'elaborate' else ''}.'''


def check_sentence(chat_id, word_id, text, mode='example', question=None, generate=None, now=None):
    w = v6.word(word_id)
    if not w:
        raise ValueError('unknown word')
    text = re.sub(r'\s+', ' ', str(text or '')).strip()
    if not 3 <= len(text) <= 300 or not re.search(r'[A-Za-z]{2,}', text):
        raise ValueError(tr('bot.vocab6000_ai.cau_can_tu_3_den_300'))
    has = contains_word(text, w['word'])
    if mode == 'example' and not has:
        return {'ai': False, 'contains': False, 'message_vi': tr('bot.vocab6000_ai.cau_chua_co_tu_hoac_dang', word=w["word"])}
    if not available() and generate is None:
        from system import vocab6000_l10n as l10n
        sid = smart.save_sentence(chat_id, word_id, text, None, False, 'unverified', now)
        lang = i18n.support()
        meaning = l10n.meaning(w, lang)
        checklist = [tr('bot.vocab6000_ai.cau_co_chu_ngu_va_dong', _lang=lang),
                     tr('bot.vocab6000_ai.tu_co_dung_nghia_khong', _lang=lang, word=w['word'], meaning_vi=meaning) if meaning else None,
                     tr('bot.vocab6000_ai.dong_tu_da_chia_dung_thi', _lang=lang), tr('bot.vocab6000_ai.doc_to_cau_nghe_co_tu', _lang=lang)]
        return {'ai': False, 'contains': has, 'saved_id': sid,
                'message_vi': tr('bot.vocab6000_ai.may_chu_chua_bat_ai_nen'),
                'checklist_vi': [x for x in checklist if x],
                'model': w.get('example_en')}
    _rate('sentence', chat_id)
    for _ in range(2):
        try:
            verdict = validate_sentence_verdict(_call_json(chat_id, _sentence_prompt(w, text, mode, question), generate))
            break
        except (RateLimited, Unavailable, QuotaExceeded):
            raise
        except Exception as exc:
            config.logger.warning('[Vocab6000AI] bad reply: %s', str(exc)[:200])
    else:
        raise Unavailable(tr('bot.vocab6000_ai.ai_khong_tra_loi_hop_le_2'))
    good = verdict['grammar_ok'] and verdict['meaning_ok'] and verdict['context_ok'] and verdict['natural'] >= 4 and has
    if mode == 'elaborate' and verdict.get('answers_question') is False:
        good = False
    sid = smart.save_sentence(chat_id, word_id, text, verdict, good, 'ai', now)
    if has:
        smart.record(chat_id, [{'word_id': word_id, 'activity': 'sentence', 'correct': good}], now)
    err_ids = [_log_language_error(chat_id, e, word_id, now) for e in verdict['errors']]
    return {'ai': True, 'contains': has, 'good': good, 'verdict': verdict, 'saved_id': sid, 'error_ids': err_ids}


def _log_language_error(chat_id, e, word_id=None, now=None):
    from system import error_taxonomy
    cat = {'grammar': 'grammar', 'vocabulary': 'vocabulary', 'structure': 'structure', 'communication': 'communication'}[e['type']]
    pattern = error_taxonomy.classify(label=e.get('explain_vi', ''), wrong=e['wrong'], corrected=e['right'], error_type=e['type']) if cat == 'grammar' else None
    return smart.add_language_error(chat_id, cat, e['wrong'], e['right'], e.get('explain_vi') or '', pattern, word_id if cat == 'vocabulary' else None, now)


def _level_label(chat_id):
    lv = smart.level_for(smart.events(chat_id, time.time() - 14 * 86400), time.time(), smart.get_settings(chat_id)['difficulty'])
    skip = smart.skip_levels(chat_id)
    cefr = {0: 'A1', 1: 'A2', 2: 'B1', 3: 'B2', 4: 'C1', 5: 'C1'}[len(skip)]
    return lv, cefr


def pick_targets(chat_id, mode, topic_id=None, n=6):
    prog = v6.progress_rows(chat_id)
    m = smart.mastery_from(smart.events(chat_id), prog)
    topic = topic_id or MODE_TOPIC.get(mode)
    idx = v6.index()
    learned = [w for w, s in m.items() if smart.STATES.index(s['state']) >= 2]
    pref = [w for w in learned if m[w]['state'] in ('RECALLED', 'PRODUCTIVE')]
    ranked = list(dict.fromkeys(pref + learned))
    pool = [w for w in ranked if not topic or idx[w]['topic_id'] == topic]
    extra = [w for w in v6.plan()['order'] if w not in m and (not topic or idx[w]['topic_id'] == topic)]
    if len(pool) < n:
        pool += [w for w in ranked if w not in pool]
    if len(pool) < n:
        pool += extra[:n - len(pool)]
    rng = random.Random(f'{chat_id}-{time.time() // 3600}')
    picks = rng.sample(pool, min(n, len(pool)))
    return [p for p in picks if ' ' not in idx[p]['word'] or len(idx[p]['word']) < 25]


def _chat_prompt(sess, user_text, help_req):
    idx = v6.index()
    targets = ', '.join(idx[t]['word'] for t in sess['targets'])
    guided = sess['guided']
    hist = '\n'.join(f"{'Learner' if t['role'] == 'user' else 'Partner'}: {t['text']}" for t in sess['turns'][-12:])
    ctx = language.language_context()
    name = ctx['support_name_en']
    return f'''{language.prompt_block(ctx=ctx, areas=('grammar', 'vocabulary'), limit=2)}

You are an English conversation partner for {language.learner_phrase(ctx)}. Situation: {CHAT_MODES[sess['mode']]}
Learner level about {sess['level']}. Mode: {'GUIDED (give short vocabulary/phrase suggestions)' if guided else 'FREE SPEAKING (no ready-made answers)'}.
Target words to encourage naturally: {targets}.
Rules: stay in role; reply in 1-3 short sentences and end with ONE question; never write the learner's answer for them; adapt difficulty to the learner;
if the learner makes a meaningful mistake, list it in corrections with a simple {name} explanation and set retry=true when the mistake blocks meaning;
{f'the learner asked for help: give a hint in {name} and 2-3 useful phrases, but not a full answer;' if help_req else f'give hint_vi only if the learner seems stuck or writes {name};'}
encourage English even if the learner uses {name}.
Conversation so far:
{hist or '(start)'}
Learner: {user_text}
Return JSON: reply (English), corrections (list of {{type: grammar|vocabulary|structure|communication, wrong, right, explain_vi}}), retry (bool),
hint_vi (string or null), suggestions (list of up to 3 short English phrases{'' if guided or help_req else ', empty unless the learner is stuck'}),
difficulty (one of same|up|down).'''


def _open_line(sess):
    idx = v6.index()
    first = {'beginner': "Hi! I'm your English partner. What's your name?", 'daily': 'Hi! How was your day today?',
             'travel': 'Hello! Welcome to the airport information desk. Where are you travelling to today?',
             'restaurant': 'Good evening! Welcome to our restaurant. Do you have a reservation?', 'shopping': 'Hi there! Can I help you find something today?',
             'workplace': 'Morning! Have you got a minute to talk about this week’s tasks?', 'business': 'Good morning. Shall we start with a quick update on the project?',
             'free': 'Hi! What would you like to talk about today?', 'interview': 'Good morning, and thank you for coming. Could you start by telling me a little about yourself?',
             'roleplay': 'Hi! Describe the situation you want to practise, and I will play the other person.'}
    return first[sess['mode']], [idx[t]['word'] for t in sess['targets']]


def _load_chat(chat_id, sid):
    c = smart._conn()
    try:
        r = c.execute('SELECT * FROM v6_chat WHERE id=? AND chat_id=?', (sid, chat_id)).fetchone()
    finally:
        c.close()
    if not r:
        raise ValueError('unknown conversation')
    return {'id': r['id'], 'mode': r['mode'], 'guided': bool(r['guided']), 'level': r['level'], 'targets': json.loads(r['targets']),
            'turns': json.loads(r['turns']), 'status': r['status'], 'report': json.loads(r['report']) if r['report'] else None, 'started': r['started']}


def _save_chat(chat_id, sess, now):
    c = smart._conn()
    try:
        c.execute('INSERT INTO v6_chat(id,chat_id,mode,guided,level,targets,turns,report,status,started,ended) VALUES(?,?,?,?,?,?,?,?,?,?,?) '
                  'ON CONFLICT(id) DO UPDATE SET turns=excluded.turns, report=excluded.report, status=excluded.status, ended=excluded.ended, level=excluded.level',
                  (sess['id'], chat_id, sess['mode'], int(sess['guided']), sess['level'], json.dumps(sess['targets']), json.dumps(sess['turns'], ensure_ascii=False),
                   json.dumps(sess['report'], ensure_ascii=False) if sess.get('report') else None, sess['status'], sess.get('started') or now,
                   now if sess['status'] == 'done' else None))
        c.commit()
    finally:
        c.close()


def chat_start(chat_id, mode, guided=True, topic_id=None, now=None):
    now = time.time() if now is None else now
    if mode not in CHAT_MODES:
        raise ValueError('bad mode')
    _, cefr = _level_label(chat_id)
    sess = {'id': uuid.uuid4().hex[:16], 'mode': mode, 'guided': bool(guided), 'level': 'A2' if mode == 'beginner' else cefr,
            'targets': pick_targets(chat_id, mode, topic_id), 'turns': [], 'status': 'active', 'started': now}
    line, tw = _open_line(sess)
    sess['turns'].append({'role': 'ai', 'text': line, 'ts': now})
    _save_chat(chat_id, sess, now)
    return {'id': sess['id'], 'mode': mode, 'guided': sess['guided'], 'level': sess['level'], 'targets': [{'word_id': t, 'word': w} for t, w in zip(sess['targets'], tw)],
            'reply': line, 'ai': available()}


def _used_words(text, ids):
    return [w for w in ids if contains_word(text, v6.index()[w]['word'])]


def _novel_words(text, exclude):
    idx = v6.index()
    toks = set(_tokens(text))
    found = []
    for t in toks:
        wid = smart._text_index().get(t)
        if wid and wid not in exclude and idx[wid]['cefr'] != 'A1':
            found.append(wid)
    return found


def validate_turn(raw):
    if not isinstance(raw, dict) or not _str(raw.get('reply')):
        raise ValueError('reply missing')
    diff = _str(raw.get('difficulty'), 10).lower()
    return {'reply': _str(raw.get('reply'), 600), 'corrections': _errors_list(raw.get('corrections'), 4), 'retry': _bool(raw.get('retry', False)),
            'hint_vi': _str(raw.get('hint_vi'), 300) or None, 'suggestions': [_str(x, 120) for x in (raw.get('suggestions') or [])[:3] if _str(x)],
            'difficulty': diff if diff in ('same', 'up', 'down') else 'same'}


def chat_turn(chat_id, sid, text, generate=None, now=None):
    now = time.time() if now is None else now
    sess = _load_chat(chat_id, sid)
    if sess['status'] != 'active':
        raise ValueError('conversation already finished')
    text = re.sub(r'\s+', ' ', str(text or '')).strip()
    if not 1 <= len(text) <= 500:
        raise ValueError(tr('bot.vocab6000_ai.tin_nhan_can_tu_1_den'))
    if sum(1 for t in sess['turns'] if t['role'] == 'user') >= MAX_TURNS:
        raise ValueError(tr('bot.vocab6000_ai.moi_cuoc_hoi_thoai_toi_da', MAX_TURNS=MAX_TURNS))
    if not available() and generate is None:
        raise Unavailable(tr('bot.vocab6000_ai.may_chu_chua_bat_ai_hoi'))
    _rate('chat', chat_id)
    help_req = bool(HELP_RE.search(text))
    for _ in range(2):
        try:
            res = validate_turn(_call_json(chat_id, _chat_prompt(sess, text, help_req), generate))
            break
        except (RateLimited, Unavailable, QuotaExceeded):
            raise
        except Exception as exc:
            config.logger.warning('[Vocab6000AI] bad reply: %s', str(exc)[:200])
    else:
        raise Unavailable(tr('bot.vocab6000_ai.ai_khong_tra_loi_hop_le_2'))
    wrong_text = ' '.join(c['wrong'] for c in res['corrections'])
    used = [w for w in _used_words(text, sess['targets']) if not contains_word(wrong_text, v6.index()[w]['word'])]
    novel = [w for w in _novel_words(text, set(sess['targets'])) if not contains_word(wrong_text, v6.index()[w]['word'])]
    sess['turns'].append({'role': 'user', 'text': text, 'ts': now, 'used': used, 'novel': novel, 'help': help_req})
    sess['turns'].append({'role': 'ai', 'text': res['reply'], 'ts': now, 'corrections': res['corrections'], 'retry': res['retry'], 'hint_vi': res['hint_vi'],
                          'suggestions': res['suggestions']})
    if res['difficulty'] == 'up' and sess['level'] in ('A1', 'A2', 'B1', 'B2'):
        sess['level'] = {'A1': 'A2', 'A2': 'B1', 'B1': 'B2', 'B2': 'C1'}[sess['level']]
    elif res['difficulty'] == 'down' and sess['level'] in ('A2', 'B1', 'B2', 'C1'):
        sess['level'] = {'A2': 'A1', 'B1': 'A2', 'B2': 'B1', 'C1': 'B2'}[sess['level']]
    _save_chat(chat_id, sess, now)
    if used:
        smart.record(chat_id, [{'word_id': w, 'activity': 'chat_use', 'correct': True} for w in used], now)
    for e in res['corrections']:
        _log_language_error(chat_id, e, None, now)
    return dict(res, used=[{'word_id': w, 'word': v6.index()[w]['word']} for w in used], level=sess['level'])


def _report_prompt(sess):
    convo = '\n'.join(f"{'Learner' if t['role'] == 'user' else 'Partner'}: {t['text']}" for t in sess['turns'][-40:])
    ctx = language.language_context()
    name = ctx['support_name_en']
    return f'''{language.prompt_block(ctx=ctx, areas=('grammar',), limit=2)}

Evaluate the learner's English in this conversation ({CHAT_MODES[sess['mode']]}).
{convo}
Return JSON: naturalness (integer 1-5), communication (integer 1-5: how well the learner got the message across), summary_vi (2-3 sentences in {name}),
tips_vi (list of up to 3 concrete improvement tips in {name}), better_phrases (list of up to 4 natural English phrases the learner could use next time).'''


def chat_end(chat_id, sid, generate=None, now=None):
    now = time.time() if now is None else now
    sess = _load_chat(chat_id, sid)
    if sess['status'] == 'done':
        return sess['report']
    idx = v6.index()
    user_turns = [t for t in sess['turns'] if t['role'] == 'user']
    used = sorted({w for t in user_turns for w in t.get('used', [])})
    novel = sorted({w for t in user_turns for w in t.get('novel', [])})
    corrections = [c for t in sess['turns'] if t['role'] == 'ai' for c in t.get('corrections', [])]
    grammar = [c for c in corrections if c['type'] in ('grammar', 'structure')]
    vocab = [c for c in corrections if c['type'] == 'vocabulary']
    rating = None
    if user_turns and (available() or generate is not None):
        try:
            raw = _call_json(chat_id, _report_prompt(sess), generate)
            rating = {'naturalness': max(1, min(5, int(raw.get('naturalness')))), 'communication': max(1, min(5, int(raw.get('communication')))),
                      'summary_vi': _str(raw.get('summary_vi'), 600), 'tips_vi': [_str(x, 200) for x in (raw.get('tips_vi') or [])[:3]],
                      'better_phrases': [_str(x, 120) for x in (raw.get('better_phrases') or [])[:4]]}
        except Exception as exc:
            config.logger.info('[Vocab6000] chat report AI failed: %s', exc)
    unused = [t for t in sess['targets'] if t not in used]
    report = {'turns': len(user_turns), 'vocab_used': [{'word_id': w, 'word': idx[w]['word']} for w in used],
              'vocab_to_use': [{'word_id': w, 'word': idx[w]['word'], 'meaning_vi': idx[w]['meaning_vi']} for w in unused],
              'novel_words': novel, 'grammar_errors': grammar[:10], 'word_errors': vocab[:10], 'rating': rating,
              'next_practice': ([{'type': 'sentence', 'word_id': w} for w in unused[:3]] + [{'type': 'errors'}] if corrections else [{'type': 'sentence', 'word_id': w} for w in unused[:3]]),
              'rating_note_vi': None if rating else tr('bot.vocab6000_ai.khong_co_danh_gia_do_tu')}
    sess['report'], sess['status'] = report, 'done'
    _save_chat(chat_id, sess, now)
    return report


def chat_history(chat_id, limit=20):
    c = smart._conn()
    try:
        rows = c.execute('SELECT id,mode,guided,level,status,started,ended,report FROM v6_chat WHERE chat_id=? ORDER BY started DESC LIMIT ?', (chat_id, limit)).fetchall()
    finally:
        c.close()
    return [{'id': r['id'], 'mode': r['mode'], 'guided': bool(r['guided']), 'level': r['level'], 'status': r['status'], 'started': r['started'],
             'ended': r['ended'], 'report': json.loads(r['report']) if r['report'] else None} for r in rows]


def match_ratio(target, heard):
    a, b = _tokens(target), _tokens(heard)
    if not a:
        return 0.0, []
    m = [[0] * (len(b) + 1) for _ in range(len(a) + 1)]
    for i in range(len(a) - 1, -1, -1):
        for j in range(len(b) - 1, -1, -1):
            m[i][j] = m[i + 1][j + 1] + 1 if a[i] == b[j] else max(m[i + 1][j], m[i][j + 1])
    i = j = 0
    hit = set()
    while i < len(a) and j < len(b):
        if a[i] == b[j]:
            hit.add(i)
            i += 1
            j += 1
        elif m[i + 1][j] >= m[i][j + 1]:
            i += 1
        else:
            j += 1
    return smart._r(len(hit) / len(a), 3), [{'word': a[k], 'heard': k in hit} for k in range(len(a))]


def _pron_prompt(target, accent):
    ctx = language.language_context()
    name = ctx['support_name_en']
    return f'''{language.prompt_block(ctx=ctx, areas=('pronunciation',), limit=3)}

You will hear a learner of English reading this target text aloud ({'British' if accent == 'uk' else 'American'} English model):
"{target}"
1) Transcribe exactly what you hear in "heard" (do not correct it toward the target).
2) List only pronunciation problems you can actually hear (wrong sound, missing final consonant, wrong word stress), each with the sound or word and a short {name} tip.
If the audio is silent, noisy or not English, set "heard" to "" and issues to [].
Return JSON: heard (string), issues (list of {{target: word or /sound/, issue_vi, tip_vi}}), overall_vi (one short {name} sentence).'''


def _wav_ok(data):
    return len(data) > 44 and data[:4] == b'RIFF' and data[8:12] == b'WAVE'


def evaluate_pronunciation(chat_id, target, audio, accent='uk', word_id=None, generate=None, now=None):
    now = time.time() if now is None else now
    target = re.sub(r'\s+', ' ', str(target or '')).strip()
    if not 1 <= len(target) <= 200:
        raise ValueError('target text must be 1-200 characters')
    if word_id is not None and word_id not in v6.index():
        raise ValueError('unknown word')
    if not isinstance(audio, (bytes, bytearray)) or not audio or len(audio) > MAX_AUDIO_BYTES or not _wav_ok(audio):
        raise ValueError(tr('bot.vocab6000_ai.ban_ghi_phai_la_file_wav'))
    if not available() and generate is None:
        raise Unavailable(tr('bot.vocab6000_ai.may_chu_chua_bat_ai_nghe'))
    _rate('pron', chat_id)
    raw = _call_json(chat_id, _pron_prompt(target, accent), generate, bytes(audio), 'audio/wav')
    if not isinstance(raw, dict):
        raise Unavailable(tr('bot.vocab6000_ai.ai_khong_tra_loi_hop_le_2'))
    heard = _str(raw.get('heard'), 300)
    ratio, words = match_ratio(target, heard)
    issues = []
    for it in (raw.get('issues') if isinstance(raw.get('issues'), list) else [])[:6]:
        if isinstance(it, dict) and _str(it.get('issue_vi')):
            issues.append({'target': _str(it.get('target'), 40), 'issue_vi': _str(it.get('issue_vi'), 200), 'tip_vi': _str(it.get('tip_vi'), 200)})
    ok = ratio >= 0.9 and not issues if word_id else ratio >= 0.9
    if word_id:
        smart.record(chat_id, [{'word_id': word_id, 'activity': 'pron_say', 'correct': ok, 'answer': heard, 'expected': target}], now)
    return {'heard': heard, 'match_ratio': ratio, 'words': words, 'issues': issues, 'overall_vi': _str(raw.get('overall_vi'), 200), 'ok': ok,
            'disclaimer_vi': tr('bot.vocab6000_ai.ket_qua_do_mo_hinh_ai')}
