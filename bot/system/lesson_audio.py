from __future__ import annotations

import hashlib
import math
import re
from typing import Any

from system import i18n

VERSION = 1
MAX_CHARS = 9000
MAX_TOKENS = 8192
CHANNELS = {'female': 'F', 'male': 'M'}
GUIDE_STYLE = 'calm, warm, unhurried teacher'
LINE_STYLE = 'natural conversation'


def clean_line(text: Any) -> str:
    text = re.sub(r'\[[^\]]*\]|\*[^*]*\*|<[^>]*>', ' ', str(text or ''))
    text = re.sub(r'\s+', ' ', text).strip()
    return text if not text or re.search(r'[.!?…][”"»)]?$', text) else text + '.'


def _regional(value: Any, locale: str) -> str:
    return value if isinstance(value, str) else (value or {}).get(locale) or (value or {}).get('es-ES') or ''


def _spoken(value: dict[str, str], support: str) -> tuple[str, str]:
    lang = next((x for x in (support, 'en', 'vi', *value) if value.get(x)), support)
    return lang, value.get(lang) or ''


def script_hash(segments: list[dict[str, Any]]) -> str:
    body = '\n'.join('|'.join((s['id'], s['channel'], s['lang'], s['text'])) for s in segments)
    return hashlib.sha256(body.encode('utf-8')).hexdigest()[:16]


def build_main_script(lesson: dict[str, Any], support: str, locale: str) -> dict[str, Any]:
    people = {c['characterId']: c for c in lesson.get('characters') or []}
    source = {s['id']: s for s in lesson.get('segments') or []}
    accent = i18n.accent(locale)
    segments, errors = [], []
    for scene in lesson.get('scenes') or []:
        for sid in scene['segmentIds']:
            raw = source.get(sid)
            person = people.get((raw or {}).get('characterId'))
            if not raw or not person:
                errors.append(f'speaker:{sid}')
                continue
            guide = raw['kind'] == 'guide'
            channel = CHANNELS.get(person.get('gender'))
            if not channel:
                errors.append(f'gender:{sid}')
                continue
            spoken, text = _spoken(raw['text'], support) if guide else ('es', _regional(raw['text'], locale))
            text = clean_line(text)
            if not text:
                errors.append(f'text:{sid}')
                continue
            lang = locale if spoken == 'es' else (i18n.info(spoken) or {}).get('voice') or spoken
            style = GUIDE_STYLE if guide else f"{accent}; {person.get('style') or LINE_STYLE}"
            segments.append({'id': sid, 'kind': raw['kind'], 'scene': scene['id'], 'characterId': person['characterId'], 'channel': channel, 'lang': lang, 'text': text,
                             'style': style})
    return {'version': VERSION, 'locale': locale, 'support': support, 'segments': segments, 'errors': errors, 'hash': script_hash(segments)}


def estimate_tokens(script: dict[str, Any]) -> int:
    return sum(math.ceil(len(s['text'].encode('utf-8')) / 3) + math.ceil(len(s['style']) / 4) + 6 for s in script['segments'])


def preflight(script: dict[str, Any]) -> str:
    if script['errors']:
        return 'bad_script:' + script['errors'][0]
    if not script['segments']:
        return 'empty_script'
    if sum(len(s['text']) + 2 for s in script['segments']) > MAX_CHARS or estimate_tokens(script) > MAX_TOKENS:
        return 'too_long'
    return ''
