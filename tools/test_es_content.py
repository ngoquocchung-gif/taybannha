#!/usr/bin/env python3
import json
import re
import subprocess
import sys
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))
from system import es_content, es_grader

passed = failed = 0
LOCALES = ('es-MX', 'es-ES')


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


def three(value):
    return isinstance(value, dict) and all(str(value.get(k) or '').strip() for k in ('vi', 'en', 'es'))


G = es_grader.default()
grammar, verbs, grading = es_content.load('grammar'), es_content.load('verbs'), es_content.load('grading')
print('Ngữ pháp')
topics = grammar['topics']
check([t['id'] for t in topics] == ['es-a1-ser-intro', 'es-a1-estar-state', 'es-a1-hay-estar', 'es-a1-tener-age', 'es-a1-gender-number', 'es-a1-querer-order'], 'sáu chủ điểm A1')
for t in topics:
    modes = {G.items[d]['mode'] for d in t['drills']}
    check(three(t['title']) and three(t['goal']) and all(three(x) for x in t['explain']) and len(t['examples']) >= 3 and len(t['mistakes']) >= 2, f"{t['id']}: mục tiêu, giải thích vi/en/es, ví dụ, lỗi")
    check(all(three(m['situation']) and three(m['why']) and m['wrong'] != m['right'] for m in t['mistakes']), f"{t['id']}: lỗi có tình huống và lý do")
    check(len(modes) >= 2 and len(t['drills']) >= 5, f"{t['id']}: ít nhất hai dạng luyện", modes)
text = json.dumps(grammar, ensure_ascii=False).lower()
check('đừng chọn theo “lâu dài” hay “tạm thời”' in text and not re.search(r'ser (is|dùng) (for )?(permanent|cho (những gì )?lâu dài)', text), 'không dạy mẹo ser lâu dài, estar tạm thời')
for c in grammar['contrasts']:
    check(len(c['options']) == 2 and all(three(o['situation']) and three(o['meaning']) for o in c['options']) and c['options'][0]['situation'] != c['options'][1]['situation'], f"{c['id']}: hai câu đều đúng ở hai tình huống riêng")

print('Bảng chia')
V, P = verbs['verbs'], verbs['persons']
WANT = {('ser', 0): 'soy', ('ser', 1): 'eres', ('ser', 2): 'es', ('ser', 4): 'sois', ('ser', 5): 'son', ('querer', 0): 'quiero', ('querer', 3): 'queremos', ('querer', 4): 'queréis', ('tener', 1): 'tienes', ('ir', 4): 'vais', ('ir', 5): 'van', ('estar', 0): 'estoy'}
for (v, i), form in WANT.items():
    check(V[v]['present'][i] == form, f'{P[i]} {form}')
check('usted' in P[2] and 'ustedes' in P[5] and 'usted' not in P[1], 'usted đi với ngôi ba, dù đang nói với người đó')
check(all(len(V[v]['present']) == 6 and all(V[v]['present']) for v in ('ser', 'estar', 'tener', 'ir', 'querer', 'hablar', 'comer', 'vivir')), 'tám động từ có đủ sáu ngôi ở hiện tại')
fui = {u['verb'] for u in G.lookup('fui')['uses']} if hasattr(G, 'lookup') else {v for v in V for f in V[v].values() if isinstance(f, list) and 'fui' in f}
check(fui == {'ser', 'ir'}, 'fui tra ngược ra cả ser và ir', fui)

print('Bài học ngoại tuyến')
lessons = es_content.lessons()
check([x['lessonId'] for x in lessons] == ['es-a1-cafe-001', 'es-a1-presentarse-001', 'es-a1-direcciones-001'], 'ba bài: gọi đồ uống, giới thiệu, hỏi đường')
for x in lessons:
    segs = {s['id']: s for s in x['segments']}
    chars = {c['characterId'] for c in x['characters']}
    listed = [i for s in x['scenes'] for i in s['segmentIds']]
    check(listed == [s['id'] for s in x['segments']] and len(listed) == len(set(listed)) and {s['characterId'] for s in x['segments']} <= chars, f"{x['lessonId']}: cảnh, câu và nhân vật khớp nhau")
    check(all(three(s['text']) if s['kind'] == 'guide' else (all(s['text'][k] for k in LOCALES) and s['gloss']['vi'] and s['gloss']['en']) for s in segs.values()), f"{x['lessonId']}: mỗi câu có hai vùng và nghĩa vi/en")
    check(three(x['title']) and three(x['goal']) and all(three(w['gloss']) for w in x['glossary']) and len(x['glossary']) >= 5, f"{x['lessonId']}: thẻ giải nghĩa")
    kinds = [a['type'] for a in x['activities']]
    items = [a['item'] for a in x['activities']] + [n['item'] for n in x['roleplay']['nodes'].values() if not n.get('end')]
    check({'choice', 'open', 'transfer'} <= set(kinds) and all(i in G.items and not G.items[i].get('locales') for i in items), f"{x['lessonId']}: chọn đáp án, tự viết, tình huống mới")
    nodes, start = x['roleplay']['nodes'], x['roleplay']['start']
    seen, todo = set(), [start]
    while todo:
        n = todo.pop()
        if n in seen:
            continue
        seen.add(n)
        todo += [nodes[n]['next']] if nodes[n].get('next') else list((nodes[n].get('branches') or {}).values())
    tags_ok = all({a.get('tag') for a in G.items[n['item']]['accept']} == set(n['branches']) for n in nodes.values() if n.get('branches'))
    check(seen == set(nodes) and tags_ok and sum(1 for n in nodes.values() if n.get('end')) == 1, f"{x['lessonId']}: đóng vai đi được mọi nhánh và luôn tới điểm kết")
    check(x['audio']['state'] == 'pending' and not x['audio']['file'], f"{x['lessonId']}: trạng thái âm thanh đúng thật")
cafe = lessons[0]['roleplay']['nodes']['more']
check(cafe['say']['es-MX'] == '¿Algo más?' and set(cafe['branches']) == {'add', 'finish'}, 'quán cà phê có nhánh gọi thêm và kết thúc')


def materialize(lesson, locale, lang):
    out = []
    for sc in lesson['scenes']:
        for i in sc['segmentIds']:
            s = next(k for k in lesson['segments'] if k['id'] == i)
            out.append((s['characterId'], s['kind'], s['text'][lang if s['kind'] == 'guide' else locale]))
    return out


kit = json.loads((APP / 'tools' / 'fixtures' / 'A1_cafe.json').read_text(encoding='utf-8'))
want = [(s['characterId'], s['kind'], s['text']) for s in kit['segments']]
check(materialize(lessons[0], 'es-MX', 'vi') == want, 'bài quán cà phê bản Mexico, lời dẫn tiếng Việt trùng mẫu trong bộ Kit', [x for x in zip(materialize(lessons[0], 'es-MX', 'vi'), want) if x[0] != x[1]][:2])
spain = ' '.join(t for _c, k, t in materialize(lessons[0], 'es-ES', 'en') if k == 'dialogue')
check('zumo' in spain and 'euros' in spain and 'jugo' not in spain and 'pesos' not in spain, 'bản Tây Ban Nha dùng zumo và euro')

print('Hai nơi hiển thị dùng chung một nguồn')
script = r"""
const fs=require('fs');const read=(n)=>JSON.parse(fs.readFileSync('bot/content/es/'+n+'.json','utf8'));
global.window={ES_CONTENT:{grammar:read('grammar')},AppI18n:{support:()=>'vi',targetLocale:()=>'es-MX'}};
require(process.cwd()+'/bot/webapp/teacher_grammar.js');console.log(JSON.stringify(window.TEACHER_GRAMMAR));
"""
room = json.loads(subprocess.run(['node', '-e', script], cwd=APP, capture_output=True, text=True, check=True).stdout)
check([t['id'] for t in room['topics']] == [t['id'] for t in topics], 'phòng giáo viên và trang ngữ pháp cùng ID')
check(all([p[0] for p in a['p']] == [e['es'] if isinstance(e['es'], str) else e['es']['es-MX'] for e in b['examples']] for a, b in zip(room['topics'], topics)), 'cùng câu ví dụ')
check(all(t['vi'] and t['d'] and t['f'] and t['g'] and t['p'] and t['m'] for t in room['topics']), 'phòng giáo viên có đủ trường cần dùng')

print('Câu trong ngân hàng')
bad = [k for k, x in G.items.items() if x['goal'] not in G.goals or not three(x['prompt'])]
check(not bad, f'{len(G.items)} câu có mục tiêu và đề vi/en/es', bad)
short = [g for g in G.goals if g not in ('thanks', 'context', 'sound') for loc in LOCALES if sum(1 for k in G.goals[g]['items'] if not G.items[k].get('lessonOnly') and loc in G.items[k].get('locales', LOCALES)) < 2]
check(not short, 'mỗi mục tiêu có ít nhất hai ngữ cảnh ở từng vùng để ôn chuyển ngữ cảnh', short)
blob = json.dumps([grammar, verbs, grading, es_content.load('bank'), lessons], ensure_ascii=False)
check(not re.search(r'IELTS|Engmio|third person|present perfect', blob, re.I), 'nội dung không lẫn bài tiếng Anh')

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
