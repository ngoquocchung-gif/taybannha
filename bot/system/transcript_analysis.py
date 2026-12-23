from __future__ import annotations

import asyncio
import json
import os
import time

from system import ai, config, error_taxonomy, language, learner, quota, teacher_memory as tm

_MODE = os.getenv('LIVE_TRANSCRIPT_ANALYSIS', 'auto').strip().lower()
KEEP_DAYS = float(os.getenv('LIVE_TRANSCRIPT_KEEP_DAYS', '0') or 0)
MIN_LEARNER_LINES = 2
MAX_LINES = 400
MAX_LINE_CHARS = 1200
MAX_TOTAL_CHARS = 60000
MAX_ATTEMPTS = 3
LOOP_SECONDS = 600
_running: set = set()


def enabled() -> bool:
    if _MODE in {'0', 'off', 'false', 'no'}:
        return False
    if _MODE in {'1', 'on', 'true', 'yes'}:
        return True
    return bool(config.GEMINI_KEYS)


def ensure_schema(c) -> None:
    c.execute('''CREATE TABLE IF NOT EXISTS session_transcripts(
        id INTEGER PRIMARY KEY AUTOINCREMENT, chat_id INTEGER NOT NULL, session_id INTEGER NOT NULL UNIQUE,
        transcript_json TEXT DEFAULT '', chars INTEGER DEFAULT 0, learner_lines INTEGER DEFAULT 0,
        status TEXT NOT NULL DEFAULT 'pending', attempts INTEGER DEFAULT 0, created_at REAL NOT NULL,
        analyzed_at REAL, result_json TEXT DEFAULT '', error TEXT DEFAULT '')''')
    c.execute('CREATE INDEX IF NOT EXISTS idx_session_transcripts_status ON session_transcripts(status, created_at)')


def clean_transcript(raw) -> list:
    if not isinstance(raw, list):
        return []
    out, total = [], 0
    for item in raw[:MAX_LINES]:
        if not isinstance(item, dict):
            continue
        role = str(item.get('r') or '').upper()[:1]
        text = ' '.join(str(item.get('t') or '').split())[:MAX_LINE_CHARS]
        if role not in ('L', 'T') or not text:
            continue
        if total + len(text) > MAX_TOTAL_CHARS:
            break
        total += len(text)
        out.append({'r': role, 't': text})
    return out


def queue(chat_id: int, session_id, transcript) -> str:
    if not enabled():
        return 'off'
    sess = tm.get_session(chat_id, session_id)
    if not sess:
        return 'unknown_session'
    lines = clean_transcript(transcript)
    learner_lines = sum(1 for x in lines if x['r'] == 'L')
    if learner_lines < MIN_LEARNER_LINES:
        return 'too_short'
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            cur = c.execute('INSERT OR IGNORE INTO session_transcripts(chat_id,session_id,transcript_json,chars,learner_lines,status,created_at) '
                            'VALUES(?,?,?,?,?,?,?)', (int(chat_id), int(sess['id']), json.dumps(lines, ensure_ascii=False),
                                                      sum(len(x['t']) for x in lines), learner_lines, 'pending', time.time()))
            c.commit()
            return 'queued' if cur.rowcount == 1 else 'duplicate'
        finally:
            c.close()


def status(chat_id: int, session_id) -> dict:
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            row = c.execute('SELECT status, result_json, error, analyzed_at FROM session_transcripts WHERE chat_id=? AND session_id=?',
                            (int(chat_id), int(session_id or 0))).fetchone()
        finally:
            c.close()
    if not row:
        return {'status': 'none'}
    out = {'status': row['status']}
    if row['status'] == 'failed':
        out['reason'] = 'quota' if row['error'] == 'quota' else 'error'
    if row['result_json']:
        try:
            out['result'] = json.loads(row['result_json'])
        except ValueError:
            pass
    return out


def _session_already(chat_id: int, session_id: int) -> dict:
    with learner.LOCK:
        c = learner.db()
        try:
            mistakes = c.execute('SELECT wrong, correct, pattern_key FROM mistakes WHERE chat_id=? AND session_id=?',
                                 (int(chat_id), int(session_id))).fetchall()
            vocab = c.execute("SELECT DISTINCT target_key FROM learning_events WHERE chat_id=? AND session_id=? AND target_type='vocab'",
                              (int(chat_id), int(session_id))).fetchall()
            events = c.execute("SELECT event, target_key FROM learning_events WHERE chat_id=? AND session_id=? AND target_type IN ('pattern','concept')",
                               (int(chat_id), int(session_id))).fetchall()
        finally:
            c.close()
    return {'mistakes': [dict(r) for r in mistakes], 'vocab': {r['target_key'] for r in vocab},
            'events': {(r['event'], r['target_key']) for r in events}}


def build_prompt(chat_id: int, session_id: int, lines: list) -> str:
    already = _session_already(chat_id, session_id)
    tracked = [m['label'] for m in tm.recurring_mistakes(chat_id, limit=8)]
    transcript = '\n'.join(f"{'TEACHER' if x['r'] == 'T' else 'LEARNER'}: {x['t']}" for x in lines)
    done = '; '.join(f"{m['wrong']} -> {m['correct']}" for m in already['mistakes'][:12]) or 'nothing'
    words = ', '.join(sorted(already['vocab'])[:12]) or 'nothing'
    ctx = language.language_context()
    S = 'simple Spanish' if language.support_is_target(ctx) else ctx['support_name_en']
    return f"""You analyse a finished one-to-one Spanish lesson (live voice) between a TEACHER and a LEARNER whose explanation language is {ctx['support_name_en']}, to update the learner's long-term learning record.
The transcript was produced by automatic speech recognition, so it can contain recognition errors.

Rules:
- Report only mistakes the LEARNER really made and that matter for learning. Prefer mistakes the teacher corrected or recast in the following TEACHER line. Ignore probable speech-recognition errors, fillers, false starts, unfinished sentences and acceptable informal spoken English. Never report anything the TEACHER said.
- "learner_said" must be copied exactly from a single LEARNER line. Do not report pronunciation (there is no audio here).
- "self_corrected" = true only if the learner produced the correct form themselves after a hint.
- vocabulary: only useful words or chunks the TEACHER explicitly taught or explained (max 6), with a short meaning in {S} ("meaning_vi" is a historical key name).
- error_type "l1_interference" = a literal translation or structure carried over from the learner's first language.
- learning_events (max 8): evidence about a grammar point, expression or tracked mistake. event is one of understood, needed_help, self_corrected, used_independently (correct without a hint, same exercise), used_in_new_context (correct without a hint in a new sentence or situation). "learner_sentence" must be copied from a LEARNER line.
- skills (max 4, only with clear evidence): skill one of {', '.join(tm.SKILLS)}; outcome independent|with_hint|struggled|observation; estimated_level A1-C2 or "".
- For "pattern" and learning_events "target" use one of these canonical labels exactly when it fits, otherwise a short English label: {error_taxonomy.prompt_list()}.
- The learner's currently tracked mistakes: {'; '.join(tracked) or 'none'}.
- Already recorded during the lesson (do NOT repeat them): mistakes: {done}; vocabulary: {words}.
- summary: topics_discussed (list), skills_practiced (list of the skill names above), remaining_weaknesses (string), recommended_next_objective (string), did_well (string).
- If nothing meaningful happened, return empty lists.

Return exactly one JSON object:
{{"mistakes":[{{"learner_said":"","corrected":"","error_type":"grammar|tense|article|preposition|word_choice|collocation|sentence_structure|word_order|unnatural_expression|l1_interference|other","pattern":"","explanation":"","impact":"blocks_meaning|noticeable|minor","self_corrected":false}}],
 "vocabulary":[{{"word":"","meaning_vi":"","example":""}}],
 "learning_events":[{{"event":"","target":"","learner_sentence":""}}],
 "skills":[{{"skill":"","outcome":"","estimated_level":"","note":""}}],
 "summary":{{"topics_discussed":[],"skills_practiced":[],"did_well":"","remaining_weaknesses":"","recommended_next_objective":""}}}}

TRANSCRIPT:
{transcript}"""


def _in_lines(fragment, lines, threshold=0.8) -> bool:
    return any(tm.text_from_learner(fragment, line, threshold) for line in lines)


def _phrase_in(phrase, text) -> bool:
    words = ' '.join(tm._words(phrase))
    return bool(words) and f' {words} ' in f' {text} '


def _target_keys(target) -> set:
    keys = {tm._norm(target)}
    entry = error_taxonomy.get(error_taxonomy.classify(target))
    if entry:
        keys.add(tm._norm(entry.label))
    return keys


def _already_logged(already: dict, wrong: str) -> bool:
    for m in already['mistakes']:
        if tm.text_from_learner(wrong, m['wrong'], 0.7) or tm.text_from_learner(m['wrong'], wrong, 0.7):
            return True
    return False


def validate(result, lines: list, already: dict) -> dict:
    result = result if isinstance(result, dict) else {}
    learner_lines = [x['t'] for x in lines if x['r'] == 'L']
    teacher_text = ' '.join(tm._words(' '.join(x['t'] for x in lines if x['r'] == 'T')))
    clean = {'mistakes': [], 'vocabulary': [], 'learning_events': [], 'skills': [], 'summary': None, 'rejected': 0}

    for m in (result.get('mistakes') if isinstance(result.get('mistakes'), list) else [])[:8]:
        if not isinstance(m, dict):
            continue
        wrong, right = tm._clip(m.get('learner_said'), 300), tm._clip(m.get('corrected'), 300)
        if not wrong or not right or not _in_lines(wrong, learner_lines) or _already_logged(already, wrong):
            clean['rejected'] += 1
            continue
        if any(tm._norm(wrong) == tm._norm(x['learner_said']) for x in clean['mistakes']):
            continue
        clean['mistakes'].append({'learner_said': wrong, 'corrected': right, 'error_type': m.get('error_type'),
                                  'pattern': tm._clip(m.get('pattern'), 90), 'explanation': tm._clip(m.get('explanation'), 300),
                                  'impact': m.get('impact'), 'self_corrected': m.get('self_corrected') is True})
    clean['mistakes'] = clean['mistakes'][:6]

    for v in (result.get('vocabulary') if isinstance(result.get('vocabulary'), list) else [])[:10]:
        if not isinstance(v, dict):
            continue
        word = tm._clip(v.get('word'), 80)
        if not word or not _phrase_in(word, teacher_text) or learner._vocab_norm(word) in already['vocab'] \
                or any(learner._vocab_norm(word) == learner._vocab_norm(x['word']) for x in clean['vocabulary']):
            clean['rejected'] += 1
            continue
        clean['vocabulary'].append({'word': word, 'usage': 'taught', 'meaning_vi': tm._clip(v.get('meaning_vi'), 200),
                                    'example': tm._clip(v.get('example'), 240)})
    clean['vocabulary'] = clean['vocabulary'][:6]

    for e in (result.get('learning_events') if isinstance(result.get('learning_events'), list) else [])[:12]:
        if not isinstance(e, dict):
            continue
        event = str(e.get('event') or '').strip()
        target = tm._clip(e.get('target'), 90)
        sentence = tm._clip(e.get('learner_sentence'), 240)
        if event not in ('understood', 'needed_help', 'self_corrected', 'used_independently', 'used_in_new_context') or not target \
                or not sentence or not _in_lines(sentence, learner_lines) \
                or any((event, k) in already['events'] for k in _target_keys(target)) \
                or any(x['event'] == event and _target_keys(x['target']) & _target_keys(target) for x in clean['learning_events']):
            clean['rejected'] += 1
            continue
        clean['learning_events'].append({'event': event, 'target': target, 'sentence': sentence})
    clean['learning_events'] = clean['learning_events'][:8]

    for s in (result.get('skills') if isinstance(result.get('skills'), list) else [])[:4]:
        if isinstance(s, dict) and tm.normalize_skill(s.get('skill')):
            clean['skills'].append({'skill': s.get('skill'), 'outcome': s.get('outcome'), 'estimated_level': s.get('estimated_level'),
                                    'note': tm._clip(s.get('note'), 200)})
    summary = result.get('summary')
    if isinstance(summary, dict) and (summary.get('recommended_next_objective') or summary.get('topics_discussed')):
        clean['summary'] = summary
    return clean


def apply(chat_id: int, session_id: int, clean: dict) -> dict:
    saved = {'mistakes': 0, 'vocabulary': 0, 'learning_events': 0, 'skills': 0, 'summary': False, 'rejected': clean.get('rejected', 0)}
    for m in clean['mistakes']:
        r = tm.log_mistake(chat_id, session_id, learner_said=m['learner_said'], corrected=m['corrected'], error_type=m['error_type'],
                           pattern=m['pattern'], explanation=m['explanation'], impact=m['impact'],
                           self_corrected=m['self_corrected'], source='transcript')
        saved['mistakes'] += 1 if r.get('saved') and not r.get('duplicate') else 0
    if clean['vocabulary']:
        r = tm.record_vocab_usage(chat_id, session_id, clean['vocabulary'], source='transcript')
        saved['vocabulary'] = int(r.get('count') or 0) if r.get('saved') else 0
    for e in clean['learning_events']:
        r = tm.record_learning_event(chat_id, session_id, event=e['event'], target=e['target'], sentence=e['sentence'], source='transcript')
        saved['learning_events'] += 1 if r.get('saved') else 0
    for s in clean['skills']:
        r = tm.record_skill_evidence(chat_id, session_id, skill=s['skill'], outcome=s['outcome'], estimated_level=s['estimated_level'],
                                     note=s['note'], source='transcript')
        saved['skills'] += 1 if r.get('saved') else 0
    sess = tm.get_session(chat_id, session_id) or {}
    if clean['summary'] and not sess.get('summary_json'):
        r = tm.save_session_summary(chat_id, session_id, clean['summary'], source='analysis')
        saved['summary'] = bool(r.get('saved'))
    return saved


def analyze(chat_id: int, session_id: int) -> dict:
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            row = c.execute("SELECT * FROM session_transcripts WHERE chat_id=? AND session_id=? AND status IN ('pending','error')",
                            (int(chat_id), int(session_id))).fetchone()
            if row is None:
                return {'status': 'nothing_to_do'}
            c.execute("UPDATE session_transcripts SET status='running', attempts=attempts+1, analyzed_at=? WHERE id=?",
                      (time.time(), int(row['id'])))
            c.commit()
        finally:
            c.close()
    lines = clean_transcript(json.loads(row['transcript_json'] or '[]'))
    token = quota.set_chat_id(chat_id)
    try:
        already = _session_already(chat_id, session_id)
        result = ai.generate_json(build_prompt(chat_id, session_id, lines), 120)
        saved = apply(chat_id, session_id, validate(result, lines, already))
        status_, error = 'done', ''
    except Exception as exc:
        quota_hit = 'AI_QUOTA_EXCEEDED' in str(exc)
        config.logger.warning('[TranscriptAnalysis] session=%s user=%s failed: %s', session_id, chat_id,
                              'quota exceeded' if quota_hit else str(exc)[:300])
        saved, error = None, 'quota' if quota_hit else str(exc)[:300]
        status_ = 'error' if not quota_hit and int(row['attempts'] or 0) + 1 < MAX_ATTEMPTS else 'failed'
    finally:
        quota.reset(token)
    keep_text = KEEP_DAYS > 0 or status_ == 'error'
    with learner.LOCK:
        c = learner.db()
        try:
            c.execute('UPDATE session_transcripts SET status=?, analyzed_at=?, result_json=?, error=?, transcript_json=? WHERE id=?',
                      (status_, time.time(), json.dumps(saved) if saved else '', error,
                       row['transcript_json'] if keep_text else '', int(row['id'])))
            c.commit()
        finally:
            c.close()
    if saved:
        config.logger.info('[TranscriptAnalysis] session=%s user=%s saved=%s', session_id, chat_id, saved)
    return {'status': status_, 'saved': saved}


async def process_async(chat_id: int, session_id: int) -> None:
    key = (int(chat_id), int(session_id))
    if key in _running:
        return
    _running.add(key)
    try:
        await asyncio.to_thread(analyze, chat_id, session_id)
    except Exception as exc:
        config.logger.warning('[TranscriptAnalysis] background error: %s', exc)
    finally:
        _running.discard(key)


def purge_old_transcripts() -> int:
    if KEEP_DAYS <= 0:
        return 0
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            cur = c.execute("UPDATE session_transcripts SET transcript_json='' WHERE status IN ('done','failed') AND analyzed_at<?",
                            (time.time() - KEEP_DAYS * 86400,))
            c.commit()
            return cur.rowcount
        finally:
            c.close()


def process_pending(limit: int = 3) -> int:
    if not enabled():
        return 0
    with learner.LOCK:
        c = learner.db()
        try:
            ensure_schema(c)
            for r in c.execute("SELECT id, chat_id, session_id FROM session_transcripts WHERE status='running' AND COALESCE(analyzed_at, created_at)<?",
                               (time.time() - 1800,)).fetchall():
                if (int(r['chat_id']), int(r['session_id'])) not in _running:
                    c.execute("UPDATE session_transcripts SET status='error' WHERE id=?", (int(r['id']),))
            c.commit()
            rows = c.execute("SELECT chat_id, session_id FROM session_transcripts WHERE status IN ('pending','error') AND attempts<? "
                             "AND created_at<? ORDER BY created_at LIMIT ?", (MAX_ATTEMPTS, time.time() - 60, int(limit))).fetchall()
        finally:
            c.close()
    done = 0
    for r in rows:
        if (int(r['chat_id']), int(r['session_id'])) in _running:
            continue
        analyze(int(r['chat_id']), int(r['session_id']))
        done += 1
    purge_old_transcripts()
    return done


async def run_loop() -> None:
    while True:
        try:
            await asyncio.to_thread(process_pending)
        except Exception as exc:
            config.logger.warning('[TranscriptAnalysis] loop error: %s', exc)
        await asyncio.sleep(LOOP_SECONDS)
