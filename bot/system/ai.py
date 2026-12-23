import base64
import json
import random
import requests
from system import config, billing, quota, error_taxonomy, language, i18n
from system.plan_driver import drive_sync as _drive_sync

GEMINI_URL = 'https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent'


_UNSUPPORTED_FIELDS = {}
_STRIPPABLE = ('temperature', 'thinkingConfig', 'thinkingLevel', 'responseMimeType', 'cachedContent', 'responseLogprobs', 'logprobs')
_FIELD_ALIASES = {'thinking_config': 'thinkingConfig', 'thinking_level': 'thinkingLevel', 'response_mime_type': 'responseMimeType',
                  'cached_content': 'cachedContent', 'response_logprobs': 'responseLogprobs'}


def _registry():
    try:
        from system import model_registry
        return model_registry
    except Exception:
        return None


def _drop_field(payload, field):
    gen = payload.get('generationConfig') or {}
    if field in ('thinkingConfig', 'thinkingLevel'):
        gen.pop('thinkingConfig', None)
    elif field in ('logprobs', 'responseLogprobs'):
        gen.pop('logprobs', None)
        gen.pop('responseLogprobs', None)
    elif field == 'cachedContent':
        payload.pop('cachedContent', None)
    else:
        gen.pop(field, None)


def _present(payload, field):
    gen = payload.get('generationConfig') or {}
    if field in ('thinkingConfig', 'thinkingLevel'):
        return 'thinkingConfig' in gen
    if field in ('logprobs', 'responseLogprobs'):
        return 'logprobs' in gen or 'responseLogprobs' in gen
    if field == 'cachedContent':
        return 'cachedContent' in payload
    return field in gen


def _field_from_error(text, payload):
    low = str(text or '').lower()
    hits = [field for alias, field in _FIELD_ALIASES.items() if alias in low]
    hits += [field for field in _STRIPPABLE if field.lower() in low]
    if 'thinking' in low:
        hits.append('thinkingConfig')
    for field in hits:
        if _present(payload, field):
            return field
    return None


def build_payload(prompt, model, audio_bytes=None, audio_mime=None, json_mode=False, max_output_tokens=None, thinking_level=None):
    parts = [{'text': prompt}]
    if audio_bytes:
        parts.append({
            'inline_data': {
                'mime_type': audio_mime or 'audio/ogg',
                'data': base64.b64encode(audio_bytes).decode(),
            }
        })
    max_tokens = int(max_output_tokens or (getattr(config, 'GEMINI_JSON_MAX_OUTPUT_TOKENS', 32768) if json_mode else 4096))
    reg = _registry()
    limit = reg.output_limit(model) if reg else None
    if limit:
        max_tokens = min(max_tokens, int(limit))
    gen = {
        'temperature': 0.35 if json_mode else 0.7,
        'maxOutputTokens': max_tokens,
        **({'responseMimeType': 'application/json'} if json_mode else {}),
    }
    if thinking_level is not None:
        level = thinking_level
    else:
        level = getattr(config, 'GEMINI_THINKING_LEVEL', '') or (reg.default_thinking_level() if reg else '')
    if level and str(level).lower() not in ('off', 'none') and reg and reg.supports_thinking(model) is True:
        gen['thinkingConfig'] = {'thinkingLevel': level}
    payload = {'contents': [{'role': 'user', 'parts': parts}], 'generationConfig': gen}
    for field in _UNSUPPORTED_FIELDS.get(model, ()):
        _drop_field(payload, field)
    return payload


def _retry_without_field(model, payload, status, text):
    if status != 400:
        return False
    field = _field_from_error(text, payload)
    if not field:
        return False
    _UNSUPPORTED_FIELDS.setdefault(model, set()).add(field)
    _drop_field(payload, field)
    config.logger.warning('[AI] model=%s không hỗ trợ %s → gửi lại 1 lần không có trường này', model, field)
    return True


def _parse_call_response(status, text, data=None):
    if status >= 400:
        raise RuntimeError(f'Gemini HTTP {status}: {text[:500]}')
    if data is None:
        data = json.loads(text)
    texts = []
    for cand in data.get('candidates', []):
        for part in cand.get('content', {}).get('parts', []):
            if part.get('text') and not part.get('thought'):
                texts.append(part['text'])
    out = '\n'.join(texts).strip()
    if not out:
        raise RuntimeError(i18n.tr('bot.ai.err.empty'))
    finish_reasons = [c.get('finishReason') for c in data.get('candidates', []) if c.get('finishReason')]
    if 'MAX_TOKENS' in finish_reasons:
        raise RuntimeError(i18n.tr('bot.ai.err.truncated'))
    return out


def _call(prompt, model, key, audio_bytes=None, audio_mime=None, timeout=90, json_mode=False, max_output_tokens=None, thinking_level=None):
    payload = build_payload(prompt, model, audio_bytes, audio_mime, json_mode, max_output_tokens, thinking_level)
    r = requests.post(
        GEMINI_URL.format(model=model),
        headers={'x-goog-api-key': key},
        json=payload,
        timeout=timeout,
    )
    if _retry_without_field(model, payload, r.status_code, r.text if r.status_code == 400 else ''):
        r = requests.post(GEMINI_URL.format(model=model), headers={'x-goog-api-key': key}, json=payload, timeout=timeout)
    if r.status_code >= 400:
        return _parse_call_response(r.status_code, r.text)
    return _parse_call_response(r.status_code, '', r.json())


import threading
import time
from contextlib import contextmanager

AI_CONCURRENCY = threading.BoundedSemaphore(getattr(config, 'AI_MAX_CONCURRENT', 20))

@contextmanager
def _ai_slot():
    acquired = AI_CONCURRENCY.acquire(timeout=getattr(config, 'AI_MAX_QUEUE_WAIT', 120))
    if not acquired:
        raise RuntimeError('AI_BUSY_RETRY_LATER')
    try:
        yield
    finally:
        AI_CONCURRENCY.release()

_MODEL_UNAVAILABLE = {}
_MODEL_UNAVAILABLE_LOCK = threading.RLock()
_MODEL_UNAVAILABLE_TTL = 6 * 60 * 60
_PRIORITY_MODELS = ('gemini-3.5-flash-lite', 'gemini-3.1-flash-lite')


def _is_model_unavailable(model):
    now = time.monotonic()
    with _MODEL_UNAVAILABLE_LOCK:
        marked_at = _MODEL_UNAVAILABLE.get(model)
        if marked_at is None:
            return False
        if now - marked_at >= _MODEL_UNAVAILABLE_TTL:
            _MODEL_UNAVAILABLE.pop(model, None)
            return False
        return True


def _mark_model_unavailable(model, reason):
    with _MODEL_UNAVAILABLE_LOCK:
        first = model not in _MODEL_UNAVAILABLE
        _MODEL_UNAVAILABLE[model] = time.monotonic()
    if first:
        config.logger.warning(
            '[AI] Gemini model=%s marked unavailable for %dh | %s',
            model, _MODEL_UNAVAILABLE_TTL // 3600, reason,
        )
    reg = _registry()
    if reg:
        reg.mark_unavailable(model, reason)


def _report(model, ok, exc=None):
    reg = _registry()
    if reg:
        try:
            reg.report(model, ok, 0, str(exc or ''))
        except Exception:
            pass


def _is_no_free_error(exc):
    reg = _registry()
    try:
        return bool(reg and reg.is_no_free_error(0, str(exc)))
    except Exception:
        return False


def _text_models(profile=None):
    reg = _registry()
    if reg:
        try:
            got = reg.pick('text', profile or reg.default_profile('text'))
            if got:
                return got, True
        except Exception as exc:
            config.logger.warning('[AI] model registry lỗi, dùng GEMINI_TEXT_MODELS: %s', exc)
    return list(config.GEMINI_TEXT_MODELS), False


def _is_permanent_model_error(exc):
    msg = str(exc).lower()
    return (
        'http 404' in msg
        or 'not_found' in msg
        or 'not found' in msg
        or 'no longer available' in msg
        or 'model not found' in msg
        or 'does not exist' in msg
    )


def _attempts(models, keys, keep_order=False):
    models = [m for m in dict.fromkeys(models) if not _is_model_unavailable(m)]
    keys = list(dict.fromkeys(keys))
    rng = random.SystemRandom()
    rng.shuffle(keys)

    if keep_order:
        ordered_models = models
    else:
        priority = [m for m in _PRIORITY_MODELS if m in models]
        remaining = [m for m in models if m not in priority]
        rng.shuffle(remaining)
        ordered_models = priority + remaining

    pairs = []
    for model in ordered_models:
        model_keys = list(keys)
        rng.shuffle(model_keys)
        pairs.extend((model, key) for key in model_keys)
    return pairs


_KEY_COOLDOWN = {}
_PAIR_COOLDOWN = {}
_COOLDOWN_LOCK = threading.RLock()
KEY_COOLDOWN_SEC = 60
BAD_KEY_COOLDOWN_SEC = 600


def _now():
    return time.time()


def _is_quota_error(msg):
    m = str(msg).upper()
    return 'HTTP 429' in m or 'RESOURCE_EXHAUSTED' in m


def _is_bad_key_error(msg):
    m = str(msg).upper()
    if 'HTTP 401' in m:
        return True
    if 'HTTP 400' in m or 'HTTP 403' in m:
        return any(t in m for t in ('API_KEY_INVALID', 'API KEY NOT VALID', 'API KEY EXPIRED', 'INVALID API KEY', 'API_KEY_SERVICE_BLOCKED',
                                    'API KEY NOT FOUND', 'PERMISSION_DENIED: API KEY', 'API KEY WAS REPORTED', 'API_KEY_'))
    return False


def _retry_after(msg, default=KEY_COOLDOWN_SEC):
    import re
    m = re.search(r'retry in ([0-9.]+)\s*s', str(msg), re.I) or re.search(r'retryDelay"?\s*[:=]\s*"?([0-9.]+)s', str(msg))
    try:
        return max(15.0, min(600.0, float(m.group(1)))) if m else float(default)
    except Exception:
        return float(default)


def _quota_names_model(msg, model):
    low = str(msg).lower()
    return 'permodel' in low or (model and model.lower() in low)


def _cooling(model, key, now=None):
    now = now or _now()
    with _COOLDOWN_LOCK:
        return _KEY_COOLDOWN.get(key, 0) > now or _PAIR_COOLDOWN.get((model, key), 0) > now


def _max_attempts(n_keys):
    raw = str(getattr(config, 'GEMINI_MAX_ATTEMPTS', '') or __import__('os').getenv('GEMINI_MAX_ATTEMPTS', '') or '').strip()
    try:
        if raw:
            return max(1, int(raw))
    except ValueError:
        pass
    return max(1, min(max(1, n_keys) * 2, 6))


def _attempt_loop(attempts, label='Gemini', on_503='skip', fail_message='Gemini thất bại', feature='text'):
    last = None
    skipped = set()
    bad_keys = set()
    cap = _max_attempts(len({k for _m, k in attempts}))
    counted = 0
    cooled = 0
    for model, key in attempts:
        if model in skipped or key in bad_keys or _is_model_unavailable(model):
            continue
        if _cooling(model, key):
            cooled += 1
            continue
        if counted >= cap:
            config.logger.warning('[AI] %s dừng sau %d lần thử (trần GEMINI_MAX_ATTEMPTS=%d)', label, counted, cap)
            break
        kind, value = yield model, key
        if kind == 'ok':
            config.logger.info('[AI] %s OK model=%s key=...%s', label, model, key[-4:])
            _report(model, True)
            _usage(feature, model, True)
            return value
        exc = value
        last = exc
        _report(model, False, exc)
        _usage(feature, model, False)
        if _is_no_free_error(exc):
            skipped.add(model)
            config.logger.warning('[AI] %s model=%s không có gói miễn phí cho key này → chuyển model miễn phí khác', label, model)
            continue
        if _is_permanent_model_error(exc):
            _mark_model_unavailable(model, str(exc).replace('\n', ' ')[:300])
            skipped.add(model)
            continue
        counted += 1
        msg = str(exc)
        if _is_quota_error(msg):
            until = _now() + _retry_after(msg)
            with _COOLDOWN_LOCK:
                if _quota_names_model(msg, model):
                    _PAIR_COOLDOWN[(model, key)] = until
                    scope = 'cặp model/key'
                else:
                    _KEY_COOLDOWN[key] = until
                    bad_keys.add(key)
                    scope = 'key'
            config.logger.warning('[AI] %s 429 model=%s key=...%s → nghỉ %s %.0f s', label, model, key[-4:], scope, until - _now())
            continue
        if _is_bad_key_error(msg):
            bad_keys.add(key)
            with _COOLDOWN_LOCK:
                _KEY_COOLDOWN[key] = _now() + BAD_KEY_COOLDOWN_SEC
            config.logger.warning('[AI] %s key=...%s bị từ chối (key sai/hết hạn) → bỏ key này', label, key[-4:])
            continue
        if 'HTTP 503' in msg and ('HIGH_DEMAND' in msg.upper() or 'high demand' in msg.lower() or 'UNAVAILABLE' in msg.upper()):
            if on_503 == 'mark':
                _mark_model_unavailable(model, msg[:300])
            else:
                skipped.add(model)
                config.logger.warning('[AI] %s model=%s marked temporarily unavailable (503 HIGH_DEMAND); skip remaining keys for this model', label, model)
                continue
        config.logger.warning('[AI] %s fail model=%s key=...%s: %s', label, model, key[-4:], str(exc)[:300])
    if last is None and cooled:
        raise RuntimeError(i18n.tr('bot.ai.err.quota'))
    raise last or RuntimeError(fail_message)


def _usage(feature, model, ok):
    try:
        from system import ai_usage
        ai_usage.record(feature, model, ok)
    except Exception:
        pass


def _text_plan(profile=None, label='Gemini'):
    if not config.GEMINI_KEYS:
        raise RuntimeError(i18n.tr('bot.ai.err.no_key'))
    models, ordered = _text_models(profile)
    attempts = _attempts(models, config.GEMINI_KEYS, keep_order=ordered)
    config.logger.info(
        '[AI] %s pool: %d key(s) x %d model(s) = %d attempts | first=%s',
        label, len(config.GEMINI_KEYS), len(models), len(attempts), models[0] if models else '-',
    )
    return attempts


def generate(prompt, timeout=90, _quota_reserved=False, profile=None, max_output_tokens=None):
    attempts = _text_plan(profile, 'Gemini')
    chat_id = quota.get_chat_id()
    reservation = None if _quota_reserved else billing.reserve_ai(chat_id)

    def call(model, key):
        with _ai_slot():
            return _call(prompt, model, key, timeout=timeout, max_output_tokens=max_output_tokens)
    try:
        return _drive_sync(_attempt_loop(attempts, 'Gemini', fail_message='Gemini thất bại', feature='text'), call)
    except Exception:
        if reservation: billing.refund_ai(reservation)
        raise

def generate_json(prompt, timeout=90, profile=None, max_output_tokens=None):
    chat_id = quota.get_chat_id()
    reservation = billing.reserve_ai(chat_id)
    raw = None
    try:
        try:
            raw = _generate_json_native(prompt + JSON_ONLY_NATIVE, timeout, profile=profile, max_output_tokens=max_output_tokens)
        except Exception:
            raw = generate(prompt + JSON_ONLY_TEXT, timeout, _quota_reserved=True, profile=profile, max_output_tokens=max_output_tokens)
        return _parse_json_reply(raw)
    except Exception:
        billing.refund_ai(reservation)
        raise


JSON_ONLY_NATIVE = "\n\nReturn exactly one valid JSON object, no Markdown."
JSON_ONLY_TEXT = "\n\nReturn valid JSON only, no Markdown."


def _parse_json_reply(raw):
    raw = raw.strip().removeprefix('```json').removesuffix('```').strip()
    try:
        parsed = json.loads(raw)
    except Exception as exc:
        a = raw.find('{'); b = raw.rfind('}')
        if a >= 0 and b > a:
            try:
                parsed = json.loads(raw[a:b + 1])
            except Exception:
                a = raw.find('['); b = raw.rfind(']')
                if a >= 0 and b > a:
                    parsed = json.loads(raw[a:b + 1])
                else:
                    raise exc
        else:
            a = raw.find('['); b = raw.rfind(']')
            if a >= 0 and b > a:
                parsed = json.loads(raw[a:b + 1])
            else:
                raise exc
    if isinstance(parsed, list) and len(parsed) == 1 and isinstance(parsed[0], dict):
        return parsed[0]
    return parsed

def _generate_json_native(prompt, timeout=90, profile=None, max_output_tokens=None):
    attempts = _text_plan(profile, 'Gemini JSON')

    def call(model, key):
        with _ai_slot():
            return _call(prompt, model, key, timeout=timeout, json_mode=True, max_output_tokens=max_output_tokens)
    return _drive_sync(_attempt_loop(attempts, 'Gemini JSON', fail_message='Gemini JSON thất bại', feature='json'), call)


_FEEDBACK_SCHEMA = (
    'Return JSON with exactly these keys: transcript, corrected, natural_version, grammar_feedback, vocabulary_feedback, '
    'pronunciation_feedback, fluency_feedback, encouragement, retry_sentence, score_10, cefr_estimate, mistakes, pronunciation_issues.\n'
    '- score_10: overall speaking quality from 0 to 10. cefr_estimate: a cautious CEFR estimate (A1-C2) of the speaking in this '
    'answer, or "" if the answer is too short to judge.\n'
    '- mistakes: array (max 3) with only the meaningful errors, each {"learner_said": the exact words from the transcript, '
    '"corrected": the corrected words, "error_type": one of grammar|tense|article|preposition|word_choice|collocation|'
    'sentence_structure|word_order|unnatural_expression|l1_interference|other (l1_interference = carried over from the learner\'s '
    'first language), "pattern": a short stable English label for the underlying issue, "explanation": one short sentence in the '
    'feedback language, "impact": blocks_meaning|noticeable|minor}. [] if none. '
    'Acceptable informal spoken Spanish is not an error.\n'
    '- pronunciation_issues: array (max 2) of clear intelligibility problems actually heard in the audio, each {"word": the word, '
    '"type": final_consonant|consonant_cluster|vowel|consonant|word_stress|sentence_stress|intonation|connected_speech|other, '
    '"issue": what you heard, "tip": how to fix it (mouth or tongue position if useful), "confidence": low|medium|high}. '
    'Do not include accent differences that do not hurt intelligibility, possible transcription errors or acceptable alternative '
    'pronunciations. [] if none or if the audio is not clear enough.'
)


def transcribe_and_feedback(audio_bytes, language_instruction=None, learner_context=''):
    return generate_json_audio(_feedback_prompt(language_instruction, learner_context), audio_bytes)


def _feedback_prompt(language_instruction=None, learner_context='', typed=''):
    policy = language_instruction or language.feedback_prompt({})
    source = (f'The learner could not record and typed the answer instead: {json.dumps(typed, ensure_ascii=False)}. Use it as the transcript. There is no '
              'audio: say nothing about pronunciation, fluency or sounds, and leave those fields empty. ' if typed else
              'The attached audio is the learner speaking Spanish. First transcribe what the learner said as accurately as possible. ')
    prompt = (f'You are a Spanish speaking coach for {language.learner_phrase()}. ' + source + 'Assess grammar, vocabulary, fluency and pronunciation '
              'conservatively; do not claim exact phoneme errors unless the audio supports the observation. If the audio quality is '
              'insufficient for pronunciation analysis, say so briefly. Distinguish a real pronunciation problem from a likely '
              'transcription error, an accent difference, a grammatical error and an acceptable alternative pronunciation; prioritise '
              'intelligibility, not accent. Seseo, yeísmo and every other natural Spanish accent are correct. '
              + _FEEDBACK_SCHEMA + ' '
              + 'For "pattern" use one of these canonical labels exactly when it fits, otherwise a short new English label: '
              + error_taxonomy.prompt_list() + '. '
              + (str(learner_context).strip() + ' ' if learner_context else '')
              + policy + ' Do not translate every Spanish sentence. Correct only meaningful errors and keep corrected Spanish examples in Spanish.')
    return prompt


def _parse_json_object(raw):
    cleaned = (raw or '').strip()
    if cleaned.startswith('```'):
        cleaned = cleaned.removeprefix('```json').removeprefix('```').strip()
        if cleaned.endswith('```'):
            cleaned = cleaned[:-3].strip()
    try:
        value = json.loads(cleaned)
        if isinstance(value, dict):
            return value
    except Exception:
        pass

    decoder = json.JSONDecoder()
    for i, ch in enumerate(cleaned):
        if ch != '{':
            continue
        try:
            value, _end = decoder.raw_decode(cleaned[i:])
            if isinstance(value, dict):
                return value
        except Exception:
            continue
    raise ValueError('Gemini returned invalid speaking feedback JSON')


def _audio_plan():
    if not config.GEMINI_KEYS:
        raise RuntimeError('No Gemini key')
    picked, ordered = _text_models('lite')
    if ordered:
        models = [m for m in picked if not _is_model_unavailable(m)][:2] or picked[:2]
    else:
        models = [m for m in _PRIORITY_MODELS if m in config.GEMINI_TEXT_MODELS]
        models += [m for m in config.GEMINI_TEXT_MODELS if m not in models]
        models = [m for m in models if not _is_model_unavailable(m)][:2]
        if not models:
            models = list(config.GEMINI_TEXT_MODELS)[:2]
    keys = list(dict.fromkeys(config.GEMINI_KEYS))
    random.SystemRandom().shuffle(keys)
    return [(m, k) for m in models for k in keys[:2]]


AUDIO_TIMEOUT = 25
AUDIO_MAX_TOKENS = 4096


def generate_json_audio(prompt, audio_bytes, audio_mime='audio/ogg'):
    attempts = _audio_plan()

    def call(model, key):
        raw = _call(prompt + JSON_ONLY_NATIVE, model, key, audio_bytes, audio_mime or 'audio/ogg', timeout=AUDIO_TIMEOUT, json_mode=True,
                    max_output_tokens=AUDIO_MAX_TOKENS)
        return _parse_json_object(raw)
    return _drive_sync(_attempt_loop(attempts, 'Gemini audio', on_503='mark', fail_message='Gemini audio failed', feature='speaking_audio'), call)


def generate_conversation(prompt, history=None, timeout=90, profile=None):
    return generate(_conversation_prompt(prompt, history), timeout, profile=profile)


def _conversation_prompt(prompt, history=None):
    history = list(history or [])[-12:]
    context_lines = []
    for item in history:
        role = 'Learner' if item.get('role') == 'user' else 'Tutor'
        context_lines.append(f'{role}: {item.get("content", "")}')
    context = '\n'.join(context_lines)
    full_prompt = f'''{prompt}

Recent conversation context:
{context or '(new conversation)'}

Return exactly these three sections:
REPLY:
A natural conversational reply. Keep it appropriate for the learner's level.
CORRECTION:
Only include a correction if the learner made a meaningful Spanish mistake. Otherwise write NONE.
NEXT:
One short natural question or invitation that keeps the conversation going. Do not turn it into a grammar exercise unless useful.'''
    return full_prompt
