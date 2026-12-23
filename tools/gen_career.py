#!/usr/bin/env python3
import json
import re
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
OUT = APP / 'bot' / 'content' / 'es' / 'career.json'
FIELDS = {
    'hotel': ('🏨', 'Khách sạn', 'Hotel', 'Hotel'),
    'restaurante': ('🍽️', 'Nhà hàng', 'Restaurant', 'Restaurante'),
    'clientes': ('🎧', 'Chăm sóc khách hàng', 'Customer service', 'Atención al cliente'),
}
LANGS = ('vi', 'en', 'es')
CASE_CUE = {'vi': 'Xin lỗi trước. Sau đó nhắc lại vấn đề của khách và đề xuất một cách giải quyết. Dùng usted.', 'en': 'Apologise first. Then repeat the problem and suggest a solution. Use usted.', 'es': 'Primero discúlpate. Después repite el problema y ofrece una solución. Usa usted.'}
SIZES = {'goal': 3, 'char': 5, 'scene': 3, 'guide': 3, 'word': 3, 'choice': 9, 'open': 8, 'usted': 8, 'transfer': 8, 'role': 3, 'step': 10, 'close': 2, 'case': 5, 'model': 1, 'need': 2}


def tri(cells):
    return dict(zip(LANGS, cells))


def patterns(text):
    out = []
    for raw in text.split(';;'):
        p = re.sub(r'(\w+)\[(\w+)\]', r'(\1|\1\2)', ' '.join(raw.split()))
        if p.count('(') != p.count(')') or p.count('[') != p.count(']') or re.search(r'[¿?¡!.,;:A-ZÁÉÍÓÚÑ]|\w[(\[]|[)\]]\w', p):
            raise ValueError(f'mẫu câu sai: {p}')
        out.append({'p': p})
    return out


def item(ident, cells):
    return {'id': ident, 'mode': 'open', 'selfCheck': True, 'register': 'usted', 'prompt': tri(cells[:3]), 'accept': patterns(cells[3]), 'model': cells[4], 'cue': tri(cells[5:8])}


def build(text):
    lessons, cur = {}, None
    for no, line in enumerate(text.splitlines(), 1):
        if not line.strip() or line.startswith('#'):
            continue
        if line.startswith('@ '):
            ident, field, level, icon, *title = [x.strip() for x in line[2:].split(' | ')]
            cur = {'schemaVersion': 1, 'lessonId': ident, 'revision': 1, 'origin': 'work', 'order': len(lessons) + 1, 'field': field, 'target': 'es', 'level': level, 'icon': icon, 'locales': ['es-MX', 'es-ES'], 'title': tri(title), 'goal': {},
                   'characters': [{'characterId': 'n', 'name': 'Lily', 'gender': 'female', 'role': 'guide', 'style': 'warm'}], 'scenes': [], 'segments': [], 'glossary': [], 'items': {}, 'activities': [], 'roleplay': {'start': 'n1', 'nodes': {}}, 'topics': [],
                   'audio': {'state': 'pending', 'file': None, 'timeline': []}}
            if field not in FIELDS or len(title) != 3 or ident in lessons:
                raise ValueError(f'dòng {no}: tiêu đề')
            lessons[ident] = cur
            continue
        kind, *cells = [x.strip() for x in line.split(' | ')]
        size = SIZES.get(kind, 3)
        if len(cells) != size or not all(cells):
            raise ValueError(f'dòng {no}: {kind} cần {size} ô, có {len(cells)}')
        if kind == 'goal':
            cur['goal'] = tri(cells)
        elif kind == 'char':
            cur['characters'].append(dict(zip(('characterId', 'name', 'gender', 'role', 'style'), cells)))
        elif kind == 'scene':
            cur['scenes'].append({'id': f"s{len(cur['scenes']) + 1}", 'title': tri(cells), 'segmentIds': []})
        elif kind in ('guide', 'a', 'b'):
            scene = cur['scenes'][-1]
            seg = f"{scene['id']}t{len(scene['segmentIds'])}" if kind != 'guide' else f"{scene['id']}-guide"
            scene['segmentIds'].append(seg)
            cur['segments'].append({'id': seg, 'characterId': 'n', 'kind': 'guide', 'text': dict(zip(LANGS, cells))} if kind == 'guide' else {'id': seg, 'characterId': kind, 'kind': 'dialogue', 'text': cells[0], 'gloss': dict(zip(LANGS, cells[1:]))})
        elif kind == 'word':
            cur['glossary'].append({'id': f"w{len(cur['glossary']) + 1}", 'text': cells[0], 'gloss': dict(zip(LANGS, cells[1:]))})
        elif kind in ('choice', 'open', 'usted', 'transfer'):
            ident = f"{kind[0]}{sum(a['type'] == kind for a in cur['activities']) + 1}"
            if kind == 'choice':
                spot = (len(lessons) + len(cur['activities'])) % 3
                wrong = cells[4:6]
                cur['items'][ident] = {'id': ident, 'mode': 'choice', 'prompt': tri(cells[:3]), 'choices': wrong[:spot] + [cells[3]] + wrong[spot:], 'correct': spot, 'why': tri(cells[6:9])}
            else:
                cur['items'][ident] = item(ident, cells)
            cur['activities'].append({'id': ident, 'type': kind, 'item': ident})
        elif kind == 'role':
            cur['roleplay']['title'] = tri(cells)
        elif kind == 'step':
            n = len(cur['roleplay']['nodes']) + 1
            cur['items'][f'r{n}'] = item(f'r{n}', cells[2:])
            cur['roleplay']['nodes'][f'n{n}'] = {'character': cells[0], 'say': cells[1], 'item': f'r{n}', 'next': f'n{n + 1}'}
        elif kind == 'close':
            nodes = cur['roleplay']['nodes']
            nodes[f'n{len(nodes)}']['next'] = 'end'
            nodes['end'] = {'character': cells[0], 'say': cells[1], 'end': True}
        elif kind == 'case':
            cur['case'] = {'character': cells[0], 'say': cells[1], 'item': 'case'}
            cur['items']['case'] = {'id': 'case', 'mode': 'reply', 'selfCheck': True, 'register': 'usted', 'prompt': tri(cells[2:]), 'need': {}, 'model': '', 'cue': CASE_CUE}
        elif kind == 'model':
            cur['items']['case']['model'] = cells[0]
        elif kind == 'need':
            cur['items']['case']['need'][cells[0]] = [x.strip() for x in cells[1].split(' ; ')]
    fields = [{'id': k, 'icon': v[0], 'name': tri(v[1:]), 'lessons': [i for i, x in lessons.items() if x['field'] == k]} for k, v in FIELDS.items()]
    return {'schemaVersion': 1, 'version': 1, 'reviewed': False, 'source': 'Vozneli tự soạn 12/2026. Chưa có người bản ngữ duyệt.', 'rights': 'Vozneli', 'fields': fields, 'lessons': lessons}


def main():
    data = build((APP / 'tools' / 'career_src' / 'a2_trabajo.txt').read_text(encoding='utf-8'))
    text = json.dumps(data, ensure_ascii=False, indent=1) + '\n'
    if '--check' in sys.argv:
        sys.exit(0 if OUT.read_text(encoding='utf-8') == text else 'career.json lệch bản nguồn: chạy python3 tools/gen_career.py')
    OUT.write_text(text, encoding='utf-8')
    print(f"career.json: {len(data['lessons'])} tình huống, {sum(len(x['items']) for x in data['lessons'].values())} câu luyện")


if __name__ == '__main__':
    main()
