#!/usr/bin/env python3
import json
import re
import sys
import unicodedata
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
SRC = APP / 'tools' / 'vocab_src'
CATALOG = SRC / 'catalog.json'
OUT = APP / 'bot' / 'content' / 'es' / 'vocab.json'
PARTS = OUT.with_name('vocab')
LOCALES = ('es-MX', 'es-ES')
POS = ('phrase', 'noun', 'adj', 'adv', 'verb')
PER_DAY = 20
STRONG, WEAK, TILDE = 'aeoáéó', 'iuü', 'áéíóú'
VOWEL = STRONG + WEAK + 'íú'
ONSETS = {a + b for a in 'pbcgf' for b in 'rl'} | {'tr', 'dr', 'ch', 'll', 'rr', 'qu', 'gu'}
EXTRA = {'pl', 'f', 'fem', 'ch', 'v', 'n.en', 'n.vi', 'n.fr', 'n.pt', 'hit', 'st'}
TOLD = SRC / 'l10n'
TOLD_OUT = OUT.parent / 'l10n' / 'vocab'
KINDS = {'g': 'gloss', 'e': 'ex', 'n': 'note'}
EXPLAIN = ('vi', 'en', 'fr', 'pt-BR')


def plain(text):
    return ''.join(c for c in unicodedata.normalize('NFD', text.lower()) if unicodedata.category(c) != 'Mn')


def syllables(word):
    w = word.lower()
    units = re.findall(r'qu(?=[eiéí])|gu(?=[eiéí])|ch|ll|rr|.', w)
    groups, i = [], 0
    is_v = lambda u: len(u) == 1 and (u in VOWEL)
    while i < len(units):
        if is_v(units[i]):
            nucleus = [units[i]]
            while i + 1 < len(units) and is_v(units[i + 1]):
                a, b = nucleus[-1], units[i + 1]
                if (a in STRONG and b in STRONG) or a in 'íú' or b in 'íú':
                    break
                nucleus.append(b)
                i += 1
            groups.append(('v', ''.join(nucleus)))
        else:
            groups.append(('c', units[i]))
        i += 1
    out, cur = [], ''
    k = 0
    while k < len(groups):
        kind, text = groups[k]
        if kind == 'v':
            cur += text
            run = []
            j = k + 1
            while j < len(groups) and groups[j][0] == 'c':
                run.append(groups[j][1])
                j += 1
            if j == len(groups):
                cur += ''.join(run)
                out.append(cur)
                return out
            take = len(run)
            if run:
                take = len(run) - (2 if len(run) > 1 and run[-2] + run[-1] in ONSETS else 1)
            cur += ''.join(run[:take])
            out.append(cur)
            cur = ''.join(run[take:])
            k = j
        else:
            cur += text
            k += 1
    if cur:
        out.append(cur)
    return out


def stressed(parts):
    for i, p in enumerate(parts):
        if any(c in TILDE for c in p):
            return i
    if len(parts) == 1:
        return 0
    return len(parts) - (2 if parts[-1][-1] in 'aeiouns' else 1)


def plural(word):
    if word[-1] in 'aeiouáéóú':
        return word + 's'
    if word.endswith('z'):
        return word[:-1] + 'ces'
    if word[-1] in 'bcfgkmptvw':
        return word + 's'
    base, parts = word, syllables(word)
    if word[-1] == 'n' and len(parts) > 1 and not any(c in TILDE for c in word):
        at = len(parts) - 2
        vowel = re.search(r'[aeo]|[iu](?!.*[aeoiu])', parts[at])
        parts[at] = parts[at][:vowel.start()] + 'áéíóú'['aeiou'.index(vowel[0])] + parts[at][vowel.end():]
        base = ''.join(parts)
    if re.search(r'([áéó]|(^|[^aeo])[íú])[ns]$', word):
        base = word[:-2] + plain(word[-2]) + word[-1]
    return base + 'es'


def noun(text, forced, feminine):
    art, word = text.split(' ', 1)
    if art not in ('el', 'la'):
        raise ValueError(f'{text}: thiếu mạo từ')
    if feminine and not re.match(r'h?[aá]', word):
        raise ValueError(f'{text}: el + giống cái chỉ dùng khi bắt đầu bằng a có trọng âm')
    row = {'art': art, 'g': 'f' if art == 'la' or feminine else 'm', 'w': word}
    if forced == '-':
        return row
    guess = plural(word)
    if forced and forced not in (guess, word, word + 's', word + 'es'):
        raise ValueError(f'{text}: số nhiều {forced} khác quy tắc {guess}')
    row['pl'] = forced or guess
    row['plArt'] = 'las' if row['g'] == 'f' else 'los'
    return row


def merge(values):
    return values[0] if len(set(json.dumps(v, ensure_ascii=False) for v in values)) == 1 else dict(zip(LOCALES, values))


def sides(text):
    parts = [x.strip() for x in text.split('~')]
    return parts * 2 if len(parts) == 1 else parts


def example(raw, own_hit):
    out = []
    for k in range(2):
        text = re.sub(r'\[([^\]~]*)~([^\]]*)\]', lambda m: ('*' if own_hit else '') + m.group(k + 1) + ('*' if own_hit else ''), raw)
        if text.count('*') != 2:
            raise ValueError(f'câu ví dụ phải đánh dấu đúng một chỗ: {raw}')
        a, hit, b = text.split('*')
        out.append({'es': a + hit + b, 'at': [len(a), len(a) + len(hit)]})
    return merge(out)


def parse(path, errors=None):
    meta, branches, items = {'title': {}}, [], []
    for n, line in enumerate(path.read_text(encoding='utf-8').splitlines(), 1):
        line = line.strip()
        if not line:
            continue
        if line.startswith('@'):
            body = line[1:].strip()
            if re.match(r'(title|source|rights)', body):
                k, v = body.split('=', 1)
                (meta['title'] if k.startswith('title.') else meta)[k.split('.', 1)[-1]] = v
            else:
                meta.update(p.split('=', 1) for p in body.split())
            continue
        if line.startswith('#'):
            head, *names = [x.strip() for x in line[1:].split('|')]
            slug, icon = head.split(' ', 1)
            branches.append({'id': slug, 'icon': icon, 'name': dict(zip(('vi', 'en', 'es', 'fr', 'pt-BR'), names)), 'items': []})
            continue
        cols = [x.strip() for x in line.split('|')]
        try:
            if len(cols) not in (9, 13):
                raise ValueError(f'có {len(cols)} cột')
            half = (len(cols) - 5) // 2
            es, pos, *gloss, definition, ex = cols[:4 + half]
            told, more = cols[4 + half:-1], cols[-1]
            if pos not in POS or not all(cols[:-1]):
                raise ValueError('thiếu dữ liệu')
            order = ('en', 'vi', 'fr', 'pt-BR')
            gloss, told = dict(zip(order, gloss)), dict(zip(order, told))
            extra = dict(p.split('=', 1) for p in more.split(';') if p)
            if set(extra) - EXTRA:
                raise ValueError(f'trường lạ {set(extra) - EXTRA}')
            items.append(entry(es, pos, gloss, definition, ex, told, extra, branches[-1]['id'], meta))
        except ValueError as exc:
            if errors is None:
                raise SystemExit(f'{path.name}:{n}: {exc}')
            errors.append((branches[-1]['id'], n, str(exc)))
            continue
        branches[-1]['items'].append(items[-1]['id'])
    return meta, branches, items


def known(values):
    return {k: values[k] for k in EXPLAIN if values.get(k)}


def entry(es, pos, gloss, definition, ex, told, extra, branch, meta):
    two = sides(es)
    item = {'id': '', 'pos': pos, 'branch': branch, 'level': meta['level'], 'es': merge(two), 'gloss': {**known(gloss), 'es': definition},
            'ex': {'t': example(ex, extra.get('hit') == '1'), **known(told)}}
    bare = two
    if pos == 'noun':
        forced = sides(extra['pl']) if 'pl' in extra else ['', '']
        rows = [noun(t, forced[k], extra.get('f') == '1') for k, t in enumerate(two)]
        item['noun'] = merge(rows)
        bare = [r['w'] for r in rows]
    if pos == 'adj':
        if two[0] != two[1]:
            raise ValueError(f'{es}: tính từ hai vùng khác nhau thì ghi một từ dùng chung và chú thích')
        forced = extra.get('pl')
        if forced and plain(forced) != plain(plural(two[0])):
            raise ValueError(f'{es}: số nhiều {forced} khác quy tắc')
        item['adj'] = {'pl': forced or plural(two[0])}
        if two[0].endswith('o'):
            item['adj']['f'] = two[0][:-1] + 'a'
        elif re.search(r'[dts]or$', two[0]):
            item['adj']['f'] = two[0] + 'a'
    elif 'pl' in extra and pos != 'noun':
        raise ValueError(f'{es}: chỉ danh từ và tính từ có số nhiều')
    if pos == 'verb':
        ending = plain(re.sub(r'se$', '', two[0]))[-2:]
        if ending not in ('ar', 'er', 'ir'):
            raise ValueError(f'{es}: không phải động từ nguyên thể')
        item['verb'] = {'end': '-' + ending}
        if extra.get('v', '-') != '-':
            forms = extra['v'].split(',')
            if len(forms) != 6:
                raise ValueError(f'{es}: cần 6 dạng')
            item['verb']['present'] = forms
        elif 'v' not in extra:
            raise ValueError(f'{es}: thiếu bảng chia')
    if extra.get('st') != '-' and all(' ' not in b and b[0].isalpha() for b in bare):
        rows = [{'s': syllables(b)} for b in bare]
        for r in rows:
            r['i'] = stressed(r['s'])
        item['stress'] = merge(rows)
    if 'fem' in extra:
        f_es, f_en, f_vi = extra['fem'].split(':')
        item['fem'] = {'es': merge(sides(f_es)), 'en': f_en, 'vi': f_vi}
    if 'ch' in extra:
        item['chunks'] = [x.strip() for x in extra['ch'].split(',')]
    if ('n.en' in extra) != ('n.vi' in extra):
        raise ValueError('ghi chú phải có cả vi và en')
    if 'n.en' in extra:
        item['note'] = known({'vi': extra['n.vi'], 'en': extra['n.en'], 'fr': extra.get('n.fr'), 'pt-BR': extra.get('n.pt')})
    item['id'] = 'w-' + re.sub(r'[^a-z0-9]+', '-', plain(bare[0]).replace('ñ', 'n')).strip('-')
    return item


def catalog():
    return json.loads(CATALOG.read_text(encoding='utf-8'))


def sources():
    rank = {t['id']: i for i, t in enumerate(catalog()['topics'])}
    return sorted(SRC.glob('*.txt'), key=lambda p: rank[re.search(r'^@.*\bid=(\S+)', p.read_text(encoding='utf-8'), re.M).group(1)])


def shelf(data):
    plan = {k: v for k, v in data.items() if k != 'items'}
    rows = {x['id']: x for x in data['items']}
    files = {OUT: plan}
    for t in data['topics']:
        files[PARTS / f"{t['id']}.json"] = [rows[i] for b in t['branches'] for i in b['items']]
    return {p: json.dumps(v, ensure_ascii=False, separators=(',', ':')).replace('{"id":"w-', '\n{"id":"w-') + '\n' for p, v in files.items()}


def translations(data):
    rows, files = {x['id']: x for x in data['items']}, {}
    for t in data['topics']:
        path = TOLD / f"{t['id']}.txt"
        if not path.exists():
            continue
        head, *lines = path.read_text(encoding='utf-8').splitlines()
        langs, books = head[1:].split('|'), {}
        for n, line in enumerate(lines, 2):
            word, kind, *told = line.split('|')
            if len(told) != len(langs) or not all(told) or KINDS.get(kind) not in rows.get(word, {}):
                raise SystemExit(f'{path.name}:{n}: bản dịch không khớp mục từ')
            for lang, text in zip(langs, told):
                books.setdefault(lang, {}).setdefault(word, {})[kind] = text
        for lang, words in books.items():
            files[TOLD_OUT / lang / f"{t['id']}.json"] = json.dumps(words, ensure_ascii=False, separators=(',', ':')).replace('},"w-', '},\n"w-') + '\n'
    return files


def moved(old, new):
    before, after = ([i for day in x['days'] for i in day] for x in (old, new))
    return [a for a, b in zip(before, after + [''] * len(before)) if a != b]


def build():
    topics, items = [], []
    for path in sources():
        meta, branches, rows = parse(path)
        topics.append({**meta, 'branches': [{k: v for k, v in b.items()} for b in branches]})
        items += rows
    taken = {}
    for x in items:
        if x['id'] in taken:
            x['id'] += '-' + x['pos']
        if x['id'] in taken:
            raise SystemExit(f'trùng mục {x["id"]}')
        taken[x['id']] = x
    at = iter(items)
    for t in topics:
        for b in t['branches']:
            b['items'] = [next(at)['id'] for _ in b['items']]
    order = [i for t in topics for b in t['branches'] for i in b['items']]
    return {'schemaVersion': 1, 'version': 1, 'perDay': PER_DAY, 'count': len(items), 'reviewed': False, 'topics': topics,
            'days': [order[i:i + PER_DAY] for i in range(0, len(order), PER_DAY)], 'items': items}


def main():
    data = build()
    files = {**shelf(data), **translations(data)}
    extra = (set(PARTS.glob('*.json')) | set(TOLD_OUT.glob('*/*.json'))) - set(files)
    if '--check' in sys.argv:
        old = [p.name for p, text in files.items() if not p.exists() or p.read_text(encoding='utf-8') != text] + [p.name for p in extra]
        sys.exit(f"cũ: {', '.join(old)}; chạy lại tools/gen_vocab.py" if old else 0)
    shifted = moved(json.loads(OUT.read_text(encoding='utf-8')), data)
    if shifted:
        sys.exit(f'{len(shifted)} mục đã phát hành đổi ngày hoặc đổi ID, bắt đầu từ {shifted[0]}; chỉ được thêm vào cuối')
    PARTS.mkdir(exist_ok=True)
    for p in extra:
        p.unlink()
    for p, text in files.items():
        p.parent.mkdir(parents=True, exist_ok=True)
        p.write_text(text, encoding='utf-8')
    print(f"{data['count']} mục, {len(data['days'])} ngày, {len(data['topics'])} chủ đề, {sum(map(len, files.values())) // 1024} KB")


if __name__ == '__main__':
    main()
