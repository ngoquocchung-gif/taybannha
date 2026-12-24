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
KINDS, books, untold = {'g': 'gloss', 'e': 'ex', 'n': 'note'}, {}, set()
for t in es_content.load('vocab')['topics']:
    items = es_content.load(f"vocab/{t['id']}")
    untold |= {id(x['fem']) for x in items if 'fem' in x}
    for p in (es_content.ROOT / 'l10n' / 'vocab').glob(f"*/{t['id']}.json"):
        words = json.loads(p.read_text(encoding='utf-8'))
        books.setdefault(p.parent.name, set()).add(t['id'])
        for x in items:
            for k, field in KINDS.items():
                if k in words.get(x['id'], {}):
                    x[field][p.parent.name] = words[x['id']][k]
    rows['vocab'] += walk(items)
rows['lessons'] = list(walk(es_content.lessons()))
print('Độ phủ từng ngôn ngữ (giao diện | trợ giảng Python | dữ liệu học | giọng của máy)')
OVER = {p.stem: json.loads(p.read_text(encoding='utf-8')) for p in sorted((es_content.ROOT / 'l10n').glob('*.json'))}
told = lambda x, code: x.get(code) or OVER.get(code, {}).get(f"{x['en']}||{x['vi']}") or OVER.get(code, {}).get(x['en'])
base = {ns: catalog('vi', ns) for ns in ('app', 'bot')}
for info in REG['locales']:
    code = info['code']
    share = lambda have, total: f'{100 * have // max(1, total):3d}%'
    data = [x for r in rows.values() for x in r]
    cat = {ns: catalog(code, ns) for ns in ('app', 'bot')}
    if code in LANGS or info['status'] == 'full':
        print(f"  {code:8} {share(len(cat['app'].keys() & base['app'].keys()), len(base['app']))} | {share(len(cat['bot'].keys() & base['bot'].keys()), len(base['bot']))} | {share(sum(bool(told(x, code)) or (code in books and id(x) in untold) for x in data), len(data))} | {info.get('voice') or 'chưa rõ'}{'' if code in REG['uiReleased'] else '  (chưa mở)'}")
print('Dữ liệu học')
for name, data in rows.items():
    miss = [(c, x['en'][:50]) for x in data for c in LANGS if c != 'es' and not (c in books and id(x) in untold) and not str(x.get(c) or '').strip()]
    check(not miss, f'{name}: {len(data)} mục có đủ lời giải thích', miss[:4])
marks = lambda s: sorted(re.findall(r'\{\w+\}|_{3}', s))
ALL = [c for c in dict.fromkeys([*LANGS, *OVER]) if c != 'es']
bad = [(c, x['en'][:60]) for r in rows.values() for x in r for c in ALL if told(x, c) and marks(told(x, c)) != marks(x['en'])]
check(not bad, 'ô trống và biến giữ nguyên trong mọi bản', bad[:4])
used = {k for r in rows.values() for x in r for k in (x['en'], f"{x['en']}||{x['vi']}")}
waiting = [(c, n, x['en'][:50]) for n, r in rows.items() if n != 'vocab' for x in r for c in OVER if not told(x, c)]
check(not waiting, 'mọi ngôn ngữ đã dịch bài học đều đủ câu, kể cả ngôn ngữ chưa mở', waiting[:4])
check(set(es_content.overlays()) <= set(LANGS), 'app chỉ nạp bản dịch bài học của ngôn ngữ đã mở')
idle = [(c, k) for c, words in OVER.items() for k in words if k not in used]
check(not idle, 'không còn bản dịch thừa', idle[:4])
parts = [(c, t, x['id']) for c, ready in books.items() for t in ready for x in es_content.load(f'vocab/{t}') if not all(x[f].get(c) for f in KINDS.values() if f in x)]
check(not parts, f"từ vựng theo ngôn ngữ: chủ đề nào đã dịch thì đủ nghĩa, câu, ghi chú ({len(next(iter(books.values()), ()))}/30 chủ đề)", parts[:4])
print('Lỗi thường gặp theo tiếng mẹ đẻ chỉ là gợi ý')
for code, want in (('en', 'gustar'), ('vi', 'gender'), ('pt-BR', 'embarazada'), ('fr', 'pronoun')):
    p = language.l1_profile(code)
    check(want in json.dumps(p, ensure_ascii=False).lower(), f'{code}: hồ sơ có điểm cần để ý ({want})')
check(not (language.l1_profile('de') or {}).get('grammar'), 'ngôn ngữ chưa có hồ sơ thì không đoán lỗi')
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
