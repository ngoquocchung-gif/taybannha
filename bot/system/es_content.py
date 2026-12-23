import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent / 'content' / 'es'


@lru_cache(maxsize=None)
def load(name):
    return json.loads((ROOT / f'{name}.json').read_text(encoding='utf-8'))


@lru_cache(maxsize=None)
def lessons():
    return sorted((json.loads(p.read_text(encoding='utf-8')) for p in (ROOT / 'lessons').glob('*.json')), key=lambda x: x['order'])


def topics():
    return load('grammar')['topics']


def text(value, lang):
    value = value or {}
    return value.get(lang) or value.get('en') or value.get('vi') or ''
