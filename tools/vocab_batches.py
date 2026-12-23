#!/usr/bin/env python3
import json
import sys
from collections import defaultdict
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'tools')]
import gen_vocab
from system import es_content

LANGS = ('vi', 'en', 'fr', 'pt-BR')
COLUMNS = ('lô', 'nhập', 'trùng', 'loại', 'chưa duyệt', 'chưa dịch', 'dùng')


def region_forms(item):
    value = item['es']
    return list(value.items()) if isinstance(value, dict) else [(loc, value) for loc in gen_vocab.LOCALES]


def untranslated(item):
    rows = [item['gloss'], item['ex'], *([item['note']] if 'note' in item else [])]
    return [lang for lang in LANGS if not all(r.get(lang) for r in rows)]


def raw_count(path, branch):
    n, here = 0, ''
    for line in path.read_text(encoding='utf-8').splitlines():
        if line.startswith('#'):
            here = line[1:].split()[0]
        elif line.strip() and not line.startswith('@') and here == branch:
            n += 1
    return n


def survey(sources=None):
    book = gen_vocab.catalog()
    live = json.loads(gen_vocab.OUT.read_text(encoding='utf-8'))
    days = [i for d in live['days'] for i in d]
    batches, problems, seen, done = [], [], {}, defaultdict(int)
    for path in sources or gen_vocab.sources():
        errors = []
        meta, branches, items = gen_vocab.parse(path, errors)
        es_content.explained(items)
        if not meta.get('source') or not meta.get('rights'):
            problems.append(f'{path.name}: thiếu nguồn hoặc quyền dùng')
        for branch in branches:
            mine = [x for x in items if x['branch'] == branch['id']]
            broken = [e for e in errors if e[0] == branch['id']]
            problems += [f'{path.name}:{n}: {why}' for _, n, why in broken]
            same = 0
            for x in mine:
                keys = {('từ', loc, form.lower()) for loc, form in region_forms(x)} | {('nghĩa', k, x['gloss'][k].lower()) for k in LANGS if x['gloss'].get(k)}
                hits = {seen[k] for k in keys if k in seen}
                spelled = [k for k in keys if k[0] == 'từ' and k in seen]
                if hits:
                    same += 1
                    clash = [k for k in keys if k in seen and (k[0] == 'nghĩa' or len(spelled) == len(gen_vocab.LOCALES))]
                    problems += [f"{path.name}: {x['id']} trùng {k[0]} {k[1]} “{k[2]}”" for k in clash]
                for k in keys:
                    seen.setdefault(k, x['id'])
            missing = [x for x in mine if untranslated(x)]
            problems += [f"{path.name}: {x['id']} thiếu {', '.join(untranslated(x))}" for x in missing]
            active = 0 if broken else len(mine)
            done[meta['id']] += active
            batches.append({'id': f"{meta['id']}/{branch['id']}", 'read': raw_count(path, branch['id']), 'same': same, 'rejected': len(broken),
                            'unreviewed': 0 if live['reviewed'] else len(mine), 'untranslated': len(missing), 'active': active})
    ids = [x['id'] for t in live['topics'] for x in json.loads((gen_vocab.PARTS / f"{t['id']}.json").read_text(encoding='utf-8'))]
    if len(set(ids)) != len(ids) or sorted(ids) != sorted(days):
        problems.append('mỗi mục phải thuộc đúng một ngày')
    if len(ids) != sum(b['active'] for b in batches):
        problems.append('vocab.json chưa khớp bản nguồn, chạy lại tools/gen_vocab.py')
    follow = next(((t, done[t['id']]) for t in book['topics'] if done[t['id']] < book['perTopic']), None)
    return {'target': len(book['topics']) * book['perTopic'], 'active': len(ids), 'days': len(live['days']), 'batches': batches, 'problems': problems,
            'next': follow and {'topic': follow[0]['id'], 'level': follow[0]['level'], 'title': follow[0]['vi'], 'batch': follow[1] // book['perBatch'] + 1}}


def main():
    r = survey()
    rows = [COLUMNS] + [tuple(str(v) for v in b.values()) for b in r['batches']]
    for row in rows:
        print(row[0].ljust(30) + ''.join(c.rjust(12) for c in row[1:]))
    print(f"\nĐang dùng {r['active']} mục trong {r['days']} ngày; đích {r['target']} mục.")
    if r['next']:
        print(f"Lô kế: {r['next']['topic']}, lô {r['next']['batch']} ({r['next']['level']}, {r['next']['title']}).")
    for p in r['problems']:
        print('LỖI', p)
    sys.exit(1 if r['problems'] else 0)


if __name__ == '__main__':
    main()
