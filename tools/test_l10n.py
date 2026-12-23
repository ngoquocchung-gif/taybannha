#!/usr/bin/env python3
import json
import os
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
os.chdir(APP / 'bot')
from system import es_content, language  # noqa: E402

REG = json.loads((APP / 'bot/i18n/registry.json').read_text(encoding='utf-8'))
LANGS, NAMES = REG['supportReleased'], ('grammar', 'verbs', 'grading', 'bank', 'sounds', 'ideas', 'topics', 'vocab', 'career', 'course')
passed = failed = 0


def check(ok, name, extra=''):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(('  ✓ ' if ok else '  ✗ ') + name + ('' if ok else f'  → {extra}'))


def walk(value):
    if isinstance(value, dict):
        if isinstance(value.get('en'), str) and isinstance(value.get('vi'), str):
            yield value
        else:
            for v in value.values():
                yield from walk(v)
    elif isinstance(value, list):
        for v in value:
            yield from walk(v)


def catalog(code, ns):
    p = APP / 'bot/i18n' / code / f'{ns}.json'
    return json.loads(p.read_text(encoding='utf-8')) if p.exists() else {}


rows = {n: list(walk(es_content.load(n))) for n in NAMES if (es_content.ROOT / f'{n}.json').exists()}
rows['vocab'] += [x for t in es_content.load('vocab')['topics'] for x in walk(es_content.load(f"vocab/{t['id']}"))]
rows['lessons'] = list(walk(es_content.lessons()))
print('Độ phủ từng ngôn ngữ (giao diện | trợ giảng Python | dữ liệu học | giọng của máy)')
base = {ns: catalog('vi', ns) for ns in ('app', 'bot')}
for info in REG['locales']:
    code = info['code']
    share = lambda have, total: f'{100 * have // max(1, total):3d}%'
    data = [x for r in rows.values() for x in r]
    cat = {ns: catalog(code, ns) for ns in ('app', 'bot')}
    if code in LANGS or info['status'] == 'full':
        print(f"  {code:8} {share(len(cat['app'].keys() & base['app'].keys()), len(base['app']))} | {share(len(cat['bot'].keys() & base['bot'].keys()), len(base['bot']))} | {share(sum(bool(x.get(code)) for x in data), len(data))} | {info.get('voice') or 'chưa rõ'}{'' if code in REG['uiReleased'] else '  (chưa mở)'}")
print('Dữ liệu học')
for name, data in rows.items():
    miss = [(c, x['en'][:50]) for x in data for c in LANGS if c != 'es' and not str(x.get(c) or '').strip()]
    check(not miss, f'{name}: {len(data)} mục có đủ lời giải thích', miss[:4])
marks = lambda s: sorted(re.findall(r'\{\w+\}|_{3}', s))
bad = [(c, x['en'][:60]) for r in rows.values() for x in r for c in LANGS if c in x and c != 'es' and marks(x[c]) != marks(x['en'])]
check(not bad, 'ô trống và biến giữ nguyên trong mọi bản', bad[:4])
used = {k for r in rows.values() for x in r for k in (x['en'], f"{x['en']}||{x['vi']}")}
idle = [(c, k) for c, words in es_content.overlays().items() for k in words if k not in used]
check(not idle, 'không còn bản dịch thừa', idle[:4])
print('Lỗi thường gặp theo tiếng mẹ đẻ chỉ là gợi ý')
for code, want in (('en', 'gustar'), ('vi', 'gender'), ('pt-BR', 'embarazada'), ('fr', 'pronoun')):
    p = language.l1_profile(code)
    check(want in json.dumps(p, ensure_ascii=False).lower(), f'{code}: hồ sơ có điểm cần để ý ({want})')
check(not (language.l1_profile('de') or {}).get('grammar'), 'ngôn ngữ chưa có hồ sơ thì không đoán lỗi')
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
