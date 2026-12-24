import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'content' / 'es'


@lru_cache(maxsize=1)
def overlays():
    released = json.loads((ROOT.parent.parent / 'i18n' / 'registry.json').read_text(encoding='utf-8'))['supportReleased']
    return {p.stem: json.loads(p.read_text(encoding='utf-8')) for p in sorted((ROOT / 'l10n').glob('*.json')) if p.stem in released}


def explained(value):
    if isinstance(value, list):
        for v in value:
            explained(v)
    elif isinstance(value, dict):
        en, vi = value.get('en'), value.get('vi')
        if isinstance(en, str) and isinstance(vi, str):
            for lang, words in overlays().items():
                found = words.get(f'{en}||{vi}') or words.get(en)
                if found and lang not in value:
                    value[lang] = found
        else:
            for v in value.values():
                explained(v)
    return value


@lru_cache(maxsize=None)
def load(name):
    return explained(json.loads((ROOT / f'{name}.json').read_text(encoding='utf-8')))


@lru_cache(maxsize=None)
def lessons():
    return sorted((explained(json.loads(p.read_text(encoding='utf-8'))) for p in (ROOT / 'lessons').glob('*.json')), key=lambda x: x['order'])


def topics():
    return load('grammar')['topics']


def text(value, lang):
    value = value or {}
    return value.get(lang) or value.get('en') or value.get('vi') or ''
