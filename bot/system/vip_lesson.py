from __future__ import annotations

import hashlib
import json
import re
import secrets
import time
from pathlib import Path
from typing import Any

from system import config, i18n, language, learner, lesson_audio, lesson_factory

ACTIVE = ('PENDING', 'GENERATING', 'VALIDATING', 'GENERATING_IMAGE')
SUBMITTABLE = ('PENDING', 'GENERATING', 'VALIDATING', 'FAILED')
MAX_SUBMIT_ATTEMPTS = 5
DUPLICATE_CLICK_WINDOW = 15.0
DUPLICATE_SIMILARITY = 0.84
MIN_IMAGE_BYTES, MAX_IMAGE_BYTES = 1024, 15 * 1024 * 1024

_SCHEMA_READY_FOR = None
_LAST_CLEANUP = 0.0
_CLEANUP_EVERY = 300.0

_COLUMNS = {
    'topic': "TEXT DEFAULT ''", 'model': "TEXT DEFAULT ''", 'status': "TEXT NOT NULL DEFAULT 'PENDING'",
    'lesson_json': "TEXT DEFAULT ''", 'image_blob': 'BLOB', 'image_mime': "TEXT DEFAULT 'image/png'",
    'delivery_steps_json': "TEXT DEFAULT '[]'", 'delivery_index': 'INTEGER NOT NULL DEFAULT 0',
    'updated_at': 'REAL NOT NULL DEFAULT 0', 'telegram_sent_at': 'REAL', 'error': "TEXT DEFAULT ''",
    'context_json': "TEXT DEFAULT ''",
    'prompt_text': "TEXT DEFAULT ''", 'title': "TEXT DEFAULT ''", 'failed_step': "TEXT DEFAULT ''",
    'attempts': 'INTEGER NOT NULL DEFAULT 0', 'client_request_id': "TEXT DEFAULT ''",
    'image_status': "TEXT DEFAULT 'NONE'", 'image_path': "TEXT DEFAULT ''", 'image_prompt': "TEXT DEFAULT ''",
    'image_error': "TEXT DEFAULT ''", 'warnings_json': "TEXT DEFAULT '[]'",
}


def db():
    global _SCHEMA_READY_FOR
    c = learner.db()
    key = str(learner.DB_PATH)
    if _SCHEMA_READY_FOR != key:
        c.execute("""CREATE TABLE IF NOT EXISTS vip_lesson_jobs(
            job_id TEXT PRIMARY KEY,
            user_id INTEGER NOT NULL,
            level TEXT NOT NULL,
            topic TEXT DEFAULT '',
            model TEXT DEFAULT '',
            status TEXT NOT NULL DEFAULT 'PENDING',
            lesson_json TEXT DEFAULT '',
            image_blob BLOB,
            image_mime TEXT DEFAULT 'image/png',
            delivery_steps_json TEXT DEFAULT '[]',
            delivery_index INTEGER NOT NULL DEFAULT 0,
            created_at REAL NOT NULL,
            updated_at REAL NOT NULL,
            telegram_sent_at REAL,
            error TEXT DEFAULT '',
            context_json TEXT DEFAULT ''
        )""")
        existing = {r[1] for r in c.execute('PRAGMA table_info(vip_lesson_jobs)').fetchall()}
        for name, definition in _COLUMNS.items():
            if name not in existing:
                c.execute(f'ALTER TABLE vip_lesson_jobs ADD COLUMN {name} {definition}')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_user_status ON vip_lesson_jobs(user_id,status,created_at DESC)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_status ON vip_lesson_jobs(status,updated_at)')
        c.execute('CREATE INDEX IF NOT EXISTS idx_vip_lesson_jobs_request ON vip_lesson_jobs(user_id,client_request_id)')
        c.commit()
        _SCHEMA_READY_FOR = key
    return c


def clean_text(value: Any, limit: int = 300) -> str:
    s = re.sub(r'\s+', ' ', str(value or '')).strip()
    s = re.sub(r'AIza[0-9A-Za-z_\-]{8,}', '[API key]', s)
    s = re.sub(r'(?i)(bearer|key|token)([=:\s]+)[0-9A-Za-z_\-\.]{16,}', r'\1\2[hidden]', s)
    return s[:limit]


def _row(c, job_id, user_id):
    r = c.execute('SELECT * FROM vip_lesson_jobs WHERE job_id=? AND user_id=?', (str(job_id), int(user_id))).fetchone()
    return dict(r) if r else None


def get_job(user_id, job_id):
    c = db()
    try:
        return _row(c, job_id, user_id)
    finally:
        c.close()


def update_job(user_id, job_id, **fields):
    if not fields:
        return
    fields['updated_at'] = time.time()
    cols = ','.join(f'{k}=?' for k in fields)
    c = db()
    try:
        c.execute(f'UPDATE vip_lesson_jobs SET {cols} WHERE job_id=? AND user_id=?', (*fields.values(), str(job_id), int(user_id)))
        c.commit()
    finally:
        c.close()


def has_lesson(row) -> bool:
    return bool(row and str(row.get('lesson_json') or '').strip())


def public_job(row) -> dict:
    return {
        'job_id': row['job_id'], 'status': row['status'], 'level': row.get('level') or '', 'topic': row.get('topic') or '',
        'title': row.get('title') or '', 'model': row.get('model') or '', 'created_at': row.get('created_at'),
        'updated_at': row.get('updated_at'), 'error': row.get('error') or '', 'failed_step': row.get('failed_step') or '',
        'attempts': int(row.get('attempts') or 0), 'has_lesson': has_lesson(row),
        'image_status': row.get('image_status') or 'NONE', 'image_error': row.get('image_error') or '',
    }


def recent_lessons(user_id, limit=20):
    c = db()
    try:
        rows = c.execute("SELECT rowid AS id, lesson_json AS content_json, created_at FROM vip_lesson_jobs "
                         "WHERE user_id=? AND lesson_json IS NOT NULL AND lesson_json<>'' ORDER BY created_at DESC LIMIT ?",
                         (int(user_id), int(limit))).fetchall()
        return [dict(r) for r in rows]
    finally:
        c.close()


def list_jobs(user_id, limit=1000):
    c = db()
    try:
        rows = c.execute('SELECT * FROM vip_lesson_jobs WHERE user_id=? ORDER BY created_at DESC LIMIT ?', (int(user_id), int(limit))).fetchall()
        return [public_job(dict(r)) for r in rows]
    finally:
        c.close()


def _prior_keys(prior):
    keys, places = set(), []
    for row in prior:
        try:
            old = json.loads(row.get('content_json') or '{}')
        except Exception:
            continue
        if isinstance(old, dict):
            keys.add((str(old.get('place_id') or ''), str(old.get('situation_id') or '')))
            places.append(str(old.get('place_id') or ''))
    return keys, places


def choose_descriptor(level, topic, prior):
    if topic:
        d = lesson_factory.custom_descriptor(topic, level, unmatched_open=True)
        d['topic'] = topic
        return d
    seen, places = _prior_keys(prior)
    recent_places = set(places[:3])
    best = None
    for _ in range(6):
        d = lesson_factory._descriptor(level)
        key = (str(d.get('place_id')), str(d.get('situation_id')))
        if key not in seen and str(d.get('place_id')) not in recent_places:
            return d
        if best is None or key not in seen:
            best = d
    return best


def build_prompt(d, user_id=None, brief=None, prior=None, personal_block=''):
    ctx = language.language_context()
    d.setdefault('support_lang', ctx['support'])
    memory = lesson_factory._compact_generation_memory(prior or [], max_items=12) if prior else ''
    prompt = lesson_factory._prompt(d, memory, with_intro=False)
    topic = str(d.get('topic') or '').strip() if d.get('category') == 'custom' else ''
    if topic:
        if d.get('open_context'):
            prompt += (f'\n\nLEARNER TOPIC (TOP PRIORITY): {topic}\n'
                       'The learner asked for exactly this topic. The title, place, situation, vocabulary, every sub-situation, '
                       'the grammar examples and the exercises must all be squarely about it. Choose the place and situation '
                       'where this topic really happens.\n')
        else:
            prompt += (f'\n\nLEARNER TOPIC (TOP PRIORITY): {topic}\n'
                       'The learner asked for exactly this topic: vocabulary, sub-situations, grammar examples and exercises must '
                       'all serve it. The PLACE and SITUATION above are the real-world setting in which the topic is practised.\n')
    prompt += ('\n\nIMPORTANT VIP MODE (this section overrides any conflicting instruction above):\n'
               '- This lesson is private to ONE VIP learner. Return only the JSON object: no Markdown, no audio, no image files.\n'
               '- To keep the answer short and fast, return "dialogue": [] (an empty array). The application rebuilds it from '
               'situations[].dialogue; do not write the dialogue lines twice.\n'
               '- "characters" is required: every turn in situations[].dialogue names its character_id, speaker and gender exactly as in "characters".\n'
               '- It must be a genuinely new lesson for this learner. Do not reuse the titles, sub-situations, vocabulary sets or '
               'grammar focus listed under PREVIOUS LESSON MEMORY.\n'
               '- Every listed key must be present and filled in. Keep explanations compact.\n')
    if personal_block:
        prompt += '\n\n' + personal_block + '\n'
    return prompt


def create_job(user_id, level, topic, d, prompt, client_request_id=''):
    now = time.time()
    job_id = f'vip-{int(user_id)}-{secrets.token_urlsafe(18)}'
    c = db()
    try:
        c.execute('INSERT INTO vip_lesson_jobs(job_id,user_id,level,topic,status,created_at,updated_at,context_json,prompt_text,client_request_id) '
                  'VALUES(?,?,?,?,?,?,?,?,?,?)',
                  (job_id, int(user_id), level, topic, 'PENDING', now, now,
                   json.dumps(d, ensure_ascii=False, separators=(',', ':')), prompt, str(client_request_id or '')[:80]))
        c.commit()
    finally:
        c.close()
    return job_id


def find_reusable(user_id, topic, client_request_id='', resume_job_id=''):
    now = time.time()
    c = db()
    try:
        if resume_job_id:
            r = _row(c, resume_job_id, user_id)
            if r and not has_lesson(r) and r['status'] in SUBMITTABLE and str(r.get('prompt_text') or '').strip() \
                    and int(r.get('attempts') or 0) < MAX_SUBMIT_ATTEMPTS:
                return r, 'resumed'
        if client_request_id:
            r = c.execute('SELECT * FROM vip_lesson_jobs WHERE user_id=? AND client_request_id=? ORDER BY created_at DESC LIMIT 1',
                          (int(user_id), str(client_request_id)[:80])).fetchone()
            if r:
                return dict(r), 'same_request'
        r = c.execute("SELECT * FROM vip_lesson_jobs WHERE user_id=? AND status IN ('PENDING','GENERATING') AND topic=? "
                      "AND (lesson_json IS NULL OR lesson_json='') AND prompt_text<>'' AND created_at>=? ORDER BY created_at DESC LIMIT 1",
                      (int(user_id), topic, now - DUPLICATE_CLICK_WINDOW)).fetchone()
        if r:
            return dict(r), 'double_click'
        return None, ''
    finally:
        c.close()


LEVEL_SPEC = {
    'A1': {'situations': 4, 'min_situations': 3, 'turns': (4, 9), 'vocab': (6, 12), 'avg_words': (2, 14), 'vietnamese': True},
    'A2': {'situations': 4, 'min_situations': 3, 'turns': (4, 9), 'vocab': (6, 12), 'avg_words': (3, 18), 'vietnamese': True},
    'B1': {'situations': 5, 'min_situations': 4, 'turns': (5, 10), 'vocab': (7, 12), 'avg_words': (4, 26), 'vietnamese': True},
    'B2': {'situations': 5, 'min_situations': 4, 'turns': (5, 10), 'vocab': (7, 12), 'avg_words': (5, 34), 'vietnamese': False},
    'C1': {'situations': 6, 'min_situations': 4, 'turns': (5, 10), 'vocab': (8, 12), 'avg_words': (6, 45), 'vietnamese': False},
    'C2': {'situations': 6, 'min_situations': 4, 'turns': (5, 10), 'vocab': (8, 12), 'avg_words': (6, 55), 'vietnamese': False},
}
_SKILL_DEFAULT = {'A1': 1, 'A2': 2, 'B1': 3, 'B2': 3, 'C1': 4, 'C2': 5}
MAX_REPAIRED_SECTIONS = 4

REASON_CODES = {
    'not_object', 'missing_title', 'missing_introduction', 'missing_context', 'bad_vocabulary',
    'bad_vocab_item', 'bad_situations', 'bad_situation_dialogue', 'missing_grammar', 'bad_quiz',
    'bad_practice', 'too_hard_for_level', 'too_easy_for_level', 'missing_vietnamese_support', 'too_short',
    'too_many_missing_sections', 'duplicate_of_previous', 'bad_characters',
}


def reason_text(reason: str) -> str:
    code = str(reason or '').split(':', 1)[0]
    return i18n.tr('bot.lesson_web.r_' + (code if code in REASON_CODES else 'other'))


def _s(v) -> str:
    return str(v).strip() if isinstance(v, (str, int, float)) and not isinstance(v, bool) else ''


def _str_list(v, limit=None):
    if isinstance(v, str):
        v = [v]
    out = [_s(x) if not isinstance(x, dict) else x for x in (v if isinstance(v, list) else [])]
    out = [x for x in out if x]
    return out[:limit] if limit else out


def _dict(v):
    return dict(v) if isinstance(v, dict) else {}


def repair_and_validate(data: Any, d: dict[str, Any]) -> tuple[bool, str, dict, list[str]]:
    if not isinstance(data, dict):
        return False, 'not_object', {}, []
    level = str(d.get('level') or 'A2').upper()
    spec = LEVEL_SPEC.get(level, LEVEL_SPEC['A2'])
    repaired: list[str] = []
    data = lesson_factory._normalize_learning_schema(data, level)
    data['level'] = level

    if d.get('open_context'):
        for k in ('place', 'place_category', 'situation', 'situation_context'):
            data[k] = _s(data.get(k))
        if len(data['place']) < 3 or len(data['situation']) < 5:
            return False, 'missing_context', data, repaired
        if not data['place_category']:
            data['place_category'] = 'custom'; repaired.append('place_category')
        if not data['situation_context']:
            data['situation_context'] = data['situation']; repaired.append('situation_context')
        data['situation_label'] = _s(data.get('situation_label'))[:120]
        if not data['situation_label']:
            data.pop('situation_label')
        place_slug = re.sub(r'[^a-z0-9]+', '-', data['place'].lower()).strip('-')[:40] or 'place'
        situation_slug = re.sub(r'[^a-z0-9]+', '-', data['situation'].lower()).strip('-')[:50] or 'situation'
        data['place_id'] = f'open_{hashlib.sha1(data["place"].encode("utf-8")).hexdigest()[:12]}_{place_slug}'
        data['situation_id'] = f'{data["place_id"]}_{hashlib.sha1(data["situation"].encode("utf-8")).hexdigest()[:10]}_{situation_slug}'
    else:
        for k in ('place', 'place_category', 'place_id', 'situation', 'situation_id', 'situation_context'):
            if d.get(k) not in (None, ''):
                data[k] = d[k]
        data.pop('situation_label', None)
    if d.get('topic'):
        data['topic'] = d['topic']
    if d.get('support_lang'):
        data['support_lang'] = d['support_lang']
    data['category'] = _s(data.get('category')) or _s(d.get('category')) or 'roleplay'

    data['title'] = _s(data.get('title'))
    if not data['title']:
        return False, 'missing_title', data, repaired
    for k in ('introduction_vi', 'introduction_en'):
        if k in data:
            data[k] = _s(data[k])

    vocab = []
    for item in data.get('vocabulary') if isinstance(data.get('vocabulary'), list) else []:
        if isinstance(item, dict) and _s(item.get('word')):
            vocab.append(item)
    vocab = vocab[:spec['vocab'][1]]
    if len(vocab) < spec['vocab'][0]:
        return False, f'bad_vocabulary:{len(vocab)}', data, repaired
    for item in vocab:
        if not (_s(item.get('meaning_vi')) or _s(item.get('meaning_en'))) or not _s(item.get('example')):
            return False, 'bad_vocab_item', data, repaired
    if spec['vietnamese'] and sum(1 for v in vocab if _s(v.get('meaning_vi'))) < len(vocab) * 0.8:
        return False, 'missing_vietnamese_support:vocabulary', data, repaired
    data['vocabulary'] = vocab

    situations, flat = [], []
    lo, hi = spec['turns']
    declared = {c['character_id']: c for c in lesson_audio.declared_characters(data) if c['character_id']}
    for sit in data.get('situations') if isinstance(data.get('situations'), list) else []:
        if not isinstance(sit, dict):
            continue
        turns = []
        for t in sit.get('dialogue') if isinstance(sit.get('dialogue'), list) else []:
            if isinstance(t, dict) and lesson_audio.clean_line(t.get('text')):
                cid = _s(t.get('character_id'))
                decl = declared.get(cid) if cid else None
                speaker = _s(t.get('speaker'))
                if decl and decl['name'] and speaker.lower() != decl['name'].lower():
                    speaker = decl['name']
                    if 'speaker' not in repaired:
                        repaired.append('speaker')
                turn = {'speaker': speaker, 'text': lesson_audio.clean_line(t.get('text'))}
                if cid:
                    turn['character_id'] = cid
                gender = lesson_audio.norm_gender(t.get('gender')) or (decl['gender'] if decl else '')
                if gender:
                    turn['gender'] = gender
                for k in ('emotion', 'delivery'):
                    if lesson_audio.cue_text(t.get(k)):
                        turn[k] = lesson_audio.cue_text(t.get(k))
                if 'delivery' not in turn and decl and decl['speaking_style']:
                    turn['delivery'] = lesson_audio.cue_text(decl['speaking_style'])
                turns.append(turn)
        turns = turns[:hi]
        if len(turns) < lo:
            continue
        sit = dict(sit)
        sit['dialogue'] = turns
        sit['title'] = _s(sit.get('title')) or f'Situation {len(situations) + 1}'
        sit['context_vi'], sit['context_en'] = _s(sit.get('context_vi')), _s(sit.get('context_en'))
        situations.append(sit)
    raw_count = len(data.get('situations')) if isinstance(data.get('situations'), list) else 0
    situations = situations[:spec['situations']]
    if len(situations) < spec['min_situations']:
        code = 'bad_situation_dialogue' if raw_count >= spec['min_situations'] else 'bad_situations'
        return False, f'{code}:{len(situations)}/{spec["situations"]}', data, repaired
    if spec['vietnamese'] and sum(1 for s in situations if s['context_vi']) < len(situations) * 0.5:
        return False, 'missing_vietnamese_support:situations', data, repaired
    for sit in situations:
        flat.extend(sit['dialogue'])
    data['situations'] = situations
    registry = lesson_audio.character_registry(data)
    if registry['errors']:
        return False, 'bad_characters:' + ','.join(registry['errors'][:3]), data, repaired
    lesson_audio.apply_character_registry(data, registry)

    words = [len(t['text'].split()) for t in flat]
    avg = sum(words) / max(1, len(words))
    if avg > spec['avg_words'][1]:
        return False, f'too_hard_for_level:{avg:.1f}', data, repaired
    if avg < spec['avg_words'][0]:
        return False, f'too_easy_for_level:{avg:.1f}', data, repaired

    gp = data.get('grammar_point')
    if isinstance(gp, dict):
        if not (_s(gp.get('title')) or _s(gp.get('explanation_vi')) or _s(gp.get('explanation_en'))):
            return False, 'missing_grammar', data, repaired
    elif not _s(gp):
        return False, 'missing_grammar', data, repaired

    quiz = _dict(data.get('quiz'))
    questions = [q for q in (quiz.get('questions') if isinstance(quiz.get('questions'), list) else []) if q]
    if len(questions) < 3:
        return False, f'bad_quiz:{len(questions)}', data, repaired
    quiz['questions'] = questions[:10]
    data['quiz'] = quiz

    practice = [p for p in (data.get('practice') if isinstance(data.get('practice'), list) else []) if p]
    pq = data.get('practice_question')
    if not practice and not pq:
        return False, 'bad_practice', data, repaired
    if not practice:
        practice = [pq]; repaired.append('practice')
    data['practice'] = practice[:8]
    if not pq:
        first = practice[0]
        data['practice_question'] = first if isinstance(first, dict) else {'question': _s(first), 'answer': ''}
        repaired.append('practice_question')

    vocab_words = [_s(v.get('word')) for v in vocab]
    grammar_title = _s(gp.get('title')) if isinstance(gp, dict) else _s(gp)[:80]

    objectives = _str_list(data.get('learning_objectives'), 5)
    if len(objectives) < 3:
        for sit in situations:
            if len(objectives) >= 3:
                break
            objectives.append(f'Handle this situation in English: {sit["title"]}')
        repaired.append('learning_objectives')
    data['learning_objectives'] = [o if isinstance(o, str) else json.dumps(o, ensure_ascii=False) for o in objectives]

    sd, fixed = _dict(data.get('skill_difficulty')), False
    for k in ('vocabulary', 'grammar', 'listening', 'speaking', 'writing'):
        try:
            v = int(sd.get(k))
        except Exception:
            v, fixed = _SKILL_DEFAULT[level], True
        if not 1 <= v <= 5:
            v, fixed = max(1, min(5, v)), True
        sd[k] = v
    data['skill_difficulty'] = sd
    if fixed:
        repaired.append('skill_difficulty')
    try:
        data['estimated_time'] = max(5, min(60, int(data.get('estimated_time') or 20)))
    except Exception:
        data['estimated_time'] = 20

    pron = _dict(data.get('pronunciation'))
    if not _s(pron.get('target')) or not _str_list(pron.get('drill_sentences')):
        pron['target'] = _s(pron.get('target')) or 'Clear word stress in the key phrases'
        pron['drill_sentences'] = _str_list(pron.get('drill_sentences')) or [t['text'] for t in flat[:3]]
        repaired.append('pronunciation')
    data['pronunciation'] = pron

    focus = _dict(data.get('focus'))
    if len(_str_list(focus.get('vocabulary_words'))) < 4 or not _s(focus.get('grammar_topic')) \
            or not _s(focus.get('pronunciation_target')) or not _s(focus.get('communication_goal')):
        if len(_str_list(focus.get('vocabulary_words'))) < 4:
            focus['vocabulary_words'] = vocab_words[:8]
        focus['grammar_topic'] = _s(focus.get('grammar_topic')) or grammar_title or 'Key sentence patterns of this lesson'
        focus['pronunciation_target'] = _s(focus.get('pronunciation_target')) or pron['target']
        focus['communication_goal'] = _s(focus.get('communication_goal')) or data['learning_objectives'][0]
    data['focus'] = focus

    listening = _dict(data.get('listening'))
    if not _s(listening.get('transcript')) or len(_str_list(listening.get('questions'))) < 2:
        if not _s(listening.get('transcript')):
            listening['transcript'] = '\n'.join(f'{t["speaker"]}: {t["text"]}' for t in situations[0]['dialogue'])
        listening['questions'] = _str_list(listening.get('questions'))
        repaired.append('listening')
    data['listening'] = listening

    sp_prompt = data.get('speaking_prompt')
    speaking = _dict(data.get('speaking'))
    prompts = _str_list(speaking.get('prompts'))
    if len(prompts) < 2 or not _s(speaking.get('target_grammar')):
        if len(prompts) < 2:
            extra = [_s(sp_prompt.get('prompt_1')), _s(sp_prompt.get('prompt_2'))] if isinstance(sp_prompt, dict) else [_s(sp_prompt)]
            extra += [f'Role-play this situation: {s["title"]}' for s in situations]
            for x in extra:
                if x and x not in prompts and len(prompts) < 3:
                    prompts.append(x)
            repaired.append('speaking')
        speaking['prompts'] = prompts
        speaking['target_grammar'] = _s(speaking.get('target_grammar')) or focus['grammar_topic']
    data['speaking'] = speaking
    if not sp_prompt:
        data['speaking_prompt'] = {'instruction_vi': _s(speaking.get('instruction_vi')), 'instruction_en': _s(speaking.get('instruction_en')),
                                   'prompt_1': _s(prompts[0]) if prompts else '', 'prompt_2': _s(prompts[1]) if len(prompts) > 1 else ''}

    writing = _dict(data.get('writing'))
    if not _s(writing.get('prompt')):
        writing['prompt'] = f'Write 4-6 sentences about this situation: {data["situation"] or situations[0]["title"]}. Use at least three words from the vocabulary list.'
        repaired.append('writing')
    if len(_str_list(writing.get('requirements'))) < 2:
        writing['requirements'] = _str_list(writing.get('requirements')) + ['Use at least three new words from this lesson.', f'Use the grammar point: {focus["grammar_topic"]}.']
    data['writing'] = writing

    review = _dict(data.get('review'))
    if not _str_list(review.get('quick_review')) or not review.get('next_review_focus'):
        review['quick_review'] = _str_list(review.get('quick_review')) or vocab_words[:6]
        review['next_review_focus'] = review.get('next_review_focus') or [focus['grammar_topic']] + vocab_words[:3]
        repaired.append('review')
    if not isinstance(review.get('spaced_review_days'), list) or not review.get('spaced_review_days'):
        review['spaced_review_days'] = [1, 3, 7, 21]
    data['review'] = review

    assessment = _dict(data.get('assessment'))
    if len(_str_list(assessment.get('success_criteria'))) < 2:
        assessment['success_criteria'] = _str_list(assessment.get('success_criteria')) + data['learning_objectives'][:3]
        repaired.append('assessment')
    if not isinstance(assessment.get('skill_targets'), dict) or not assessment.get('skill_targets'):
        assessment['skill_targets'] = dict(sd)
    data['assessment'] = assessment

    if not _s(data.get('image_scene')):
        data['image_scene'] = f'{situations[0]["title"]} at {data.get("place") or "a realistic everyday place"}: two people talking naturally'
        repaired.append('image_scene')
    if not _s(data.get('lesson_tip')):
        data['lesson_tip'] = ''
    guide = data.get('study_guide_vi')
    if isinstance(guide, dict):
        steps = []
        for st in guide.get('steps') if isinstance(guide.get('steps'), list) else []:
            if isinstance(st, dict) and (_s(st.get('title')) or _s(st.get('action'))):
                steps.append({'title': _s(st.get('title'))[:80], 'action': _s(st.get('action'))[:400]})
            elif isinstance(st, str) and st.strip():
                steps.append({'title': '', 'action': st.strip()[:400]})
        guide = {'approach': _s(guide.get('approach'))[:60], 'hook': _s(guide.get('hook'))[:400], 'steps': steps[:5],
                 'speaking_coach': _s(guide.get('speaking_coach'))[:1200], 'challenge': _s(guide.get('challenge'))[:300]}
        if guide['hook'] or guide['steps'] or guide['speaking_coach']:
            data['study_guide_vi'] = guide
        else:
            data.pop('study_guide_vi', None)
    else:
        data.pop('study_guide_vi', None)
    if 'personal_plan' in data and not isinstance(data.get('personal_plan'), dict):
        data.pop('personal_plan', None)

    counted = [r for r in repaired if r in ('pronunciation', 'listening', 'speaking', 'writing', 'review', 'assessment',
                                            'learning_objectives', 'image_scene', 'practice')]
    if len(counted) > MAX_REPAIRED_SECTIONS:
        return False, 'too_many_missing_sections:' + ','.join(counted), data, repaired

    lesson_audio.attach_audio_script(data)
    if len(json.dumps(data, ensure_ascii=False).split()) < 250:
        return False, 'too_short', data, repaired
    return True, 'ok', data, repaired


def duplicate_of_previous(data, prior) -> float:
    try:
        best, _ = lesson_factory._max_prior_similarity(data, prior or [])
        return float(best)
    except Exception:
        return 0.0


def sniff_image(raw: bytes):
    if not isinstance(raw, (bytes, bytearray)) or len(raw) < 16:
        return None, None
    if raw[:8] == b'\x89PNG\r\n\x1a\n':
        return 'image/png', 'png'
    if raw[:3] == b'\xff\xd8\xff':
        return 'image/jpeg', 'jpg'
    if raw[:4] == b'RIFF' and raw[8:12] == b'WEBP':
        return 'image/webp', 'webp'
    return None, None


def check_image(raw: bytes):
    if not isinstance(raw, (bytes, bytearray)) or not (MIN_IMAGE_BYTES <= len(raw) <= MAX_IMAGE_BYTES):
        raise ValueError(i18n.tr('bot.lesson_web.img_file_size'))
    mime, ext = sniff_image(raw)
    if not mime:
        raise ValueError(i18n.tr('bot.lesson_web.img_not_image'))
    try:
        import io
        from PIL import Image
    except Exception:
        return mime, ext
    try:
        with Image.open(io.BytesIO(bytes(raw))) as im:
            w, h = im.size
            im.verify()
    except Exception:
        raise ValueError(i18n.tr('bot.lesson_web.img_corrupt'))
    if w < 256 or h < 256 or w > 4096 or h > 4096:
        raise ValueError(i18n.tr('bot.lesson_web.img_dims', w=w, h=h))
    return mime, ext


def _root() -> Path:
    return Path(config.VIP_LESSON_DIR)


def save_image(user_id, job_id, raw: bytes, ext: str) -> str:
    folder = _root() / str(int(user_id))
    folder.mkdir(parents=True, exist_ok=True)
    name = hashlib.sha256(str(job_id).encode('utf-8')).hexdigest()[:32]
    path = folder / f'{name}.{ext}'
    tmp = folder / f'{name}.{secrets.token_hex(4)}.tmp'
    tmp.write_bytes(bytes(raw))
    tmp.replace(path)
    for other in folder.glob(f'{name}.*'):
        if other != path and other.suffix != '.tmp':
            try: other.unlink()
            except OSError: pass
    return str(path)


def image_file(row):
    raw = str((row or {}).get('image_path') or '').strip()
    if not raw:
        return None
    try:
        path = Path(raw).resolve()
        base = (_root() / str(int(row['user_id']))).resolve()
    except Exception:
        return None
    if base not in path.parents or not path.is_file():
        return None
    return path


def _remove_image(row):
    path = image_file(row)
    if path:
        try: path.unlink()
        except OSError: pass


def fallback_image_prompt(lesson: dict) -> str:
    scene = _s(lesson.get('image_scene')) or _s(lesson.get('title'))
    place = _s(lesson.get('place'))
    situation = _s(lesson.get('situation'))
    return (f'{scene}. Setting: {place or "a realistic everyday place"}. Situation: {situation or _s(lesson.get("title"))}. '
            'Modern editorial educational photography, natural lighting, friendly people interacting naturally, realistic, '
            'clear simple composition that an English learner can describe. No text, no letters, no logos, no watermark, no UI.')[:2000]


def delete_job(user_id, job_id) -> bool:
    c = db()
    try:
        row = _row(c, job_id, user_id)
        if not row:
            return False
        c.execute('DELETE FROM vip_lesson_jobs WHERE job_id=? AND user_id=?', (str(job_id), int(user_id)))
        c.commit()
    finally:
        c.close()
    _remove_image(row)
    return True


def cleanup(force=False, now=None) -> dict:
    global _LAST_CLEANUP
    now = time.time() if now is None else now
    if not force and now - _LAST_CLEANUP < _CLEANUP_EVERY:
        return {}
    _LAST_CLEANUP = now
    stale = now - config.VIP_LESSON_STALE_MINUTES * 60
    out = {'unstuck': 0, 'deleted': 0}
    c = db()
    try:
        cur = c.execute("UPDATE vip_lesson_jobs SET status='FAILED', error=CASE WHEN error IS NULL OR error='' THEN 'abandoned' ELSE error END, "
                        "failed_step=CASE WHEN failed_step IS NULL OR failed_step='' THEN 'generate' ELSE failed_step END "
                        "WHERE status IN ('PENDING','GENERATING','VALIDATING','GENERATING_IMAGE') AND (lesson_json IS NULL OR lesson_json='') AND updated_at<?", (stale,))
        out['unstuck'] += cur.rowcount
        cur = c.execute("UPDATE vip_lesson_jobs SET status='DONE', image_status=CASE WHEN image_status='READY' THEN 'READY' ELSE 'FAILED' END, "
                        "image_error=CASE WHEN image_status='READY' THEN image_error ELSE 'interrupted' END "
                        "WHERE status IN ('VALIDATING','GENERATING_IMAGE') AND lesson_json<>'' AND updated_at<?", (stale,))
        out['unstuck'] += cur.rowcount
        doomed = c.execute("SELECT * FROM vip_lesson_jobs WHERE (lesson_json IS NULL OR lesson_json='') AND updated_at<?",
                           (now - config.VIP_LESSON_FAILED_KEEP_HOURS * 3600,)).fetchall()
        doomed = [dict(r) for r in doomed]
        if config.VIP_LESSON_KEEP_DAYS > 0:
            doomed += [dict(r) for r in c.execute("SELECT * FROM vip_lesson_jobs WHERE lesson_json<>'' AND created_at<?",
                                                  (now - config.VIP_LESSON_KEEP_DAYS * 86400,)).fetchall()]
        if config.VIP_LESSON_MAX_PER_USER > 0:
            for (uid,) in c.execute("SELECT user_id FROM vip_lesson_jobs WHERE lesson_json<>'' GROUP BY user_id HAVING COUNT(*)>?", (config.VIP_LESSON_MAX_PER_USER,)).fetchall():
                extra = c.execute("SELECT * FROM vip_lesson_jobs WHERE user_id=? AND lesson_json<>'' ORDER BY created_at DESC LIMIT -1 OFFSET ?",
                                  (uid, config.VIP_LESSON_MAX_PER_USER)).fetchall()
                doomed += [dict(r) for r in extra]
        seen = set()
        for row in doomed:
            if row['job_id'] in seen:
                continue
            seen.add(row['job_id'])
            c.execute('DELETE FROM vip_lesson_jobs WHERE job_id=?', (row['job_id'],))
        c.commit()
        out['deleted'] = len(seen)
    finally:
        c.close()
    for row in doomed:
        _remove_image(row)
    if out['unstuck'] or out['deleted']:
        config.logger.info('[VipLesson][Cleanup] unstuck=%d deleted=%d', out['unstuck'], out['deleted'])
    return out
