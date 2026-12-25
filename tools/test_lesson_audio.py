#!/usr/bin/env python3
import copy
import json
import os
import subprocess
import sys
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(APP / 'bot')
from system import es_content, lesson_audio as la, lesson_factory as lf

results = []


def check(ok, msg, detail=None):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg + ('' if ok or detail is None else f'  → {detail}'))


LOCAL = {x['lessonId']: x for x in es_content.lessons()}
CAFE = LOCAL['es-a1-cafe-001']
FIX = json.loads((APP / 'tools' / 'fixtures' / 'ai_lesson.json').read_text(encoding='utf-8'))


def ai(lang):
    def walk(v):
        if isinstance(v, dict):
            return {k: walk(x) for k, x in v.items()}
        if isinstance(v, list):
            return [walk(x) for x in v]
        return lang if v == '@@' else FIX['texts'][lang][v[1:]] if isinstance(v, str) and v.startswith('@') else v
    spec = {'level': 'A1', 'target': 'es', 'targetLocale': 'es-MX', 'support': lang, 'mode': 'support', 'idea': '', 'icon': ''}
    return lf.validate(walk(FIX['draft']), spec, 'ai-x')[2]


def change(lesson, fn):
    out = copy.deepcopy(lesson)
    fn(out)
    return out


noted = change(CAFE, lambda x: x['segments'][1].update(text='Hola [sonríe] *pausa* <b>Ana</b>'))
nobody = change(CAFE, lambda x: x['segments'][2].update(characterId='zz'))
nogender = change(CAFE, lambda x: x['characters'][1].update(gender=''))
long = change(CAFE, lambda x: x['segments'][2].update(text='muy largo ' * 1200))
cases = [(CAFE, 'vi', 'es-MX'), (CAFE, 'en', 'es-ES'), (CAFE, 'es', 'es-MX'), (CAFE, 'pl', 'es-MX'), *((x, 'vi', 'es-MX') for x in LOCAL.values()),
         *((ai(x), x, 'es-MX') for x in ('vi', 'en', 'fr', 'pt-BR', 'es')), (CAFE, 'de', 'es-MX'), (CAFE, 'zh-Hant', 'es-MX'), (noted, 'vi', 'es-MX'), (nobody, 'vi', 'es-MX'), (nogender, 'vi', 'es-MX'), (long, 'vi', 'es-MX')]
js = json.loads(subprocess.run(['node', str(APP / 'tools' / 'lesson_script_cli.mjs')], input=json.dumps(cases), capture_output=True, text=True, check=True).stdout)
py = [la.build_main_script(*c) for c in cases]
same = [a == b['script'] and la.estimate_tokens(a) == b['tokens'] and la.preflight(a) == b['why'] for a, b in zip(py, js)]
check(all(same), f'JS và Python ra cùng kịch bản, thứ tự, ngôn ngữ, kênh, mã kiểm ở {len(cases)} ca', [i for i, x in enumerate(same) if not x])

s = py[0]
people = {x['characterId'] for x in s['segments']}
check(len(s['segments']) == 12 and len(people - {'n'}) == 6 and 'n' in people and {x['channel'] for x in s['segments']} == {'F', 'M'}, 'quán cà phê: 12 đoạn, 6 vai, một người dẫn, 2 kênh')
check(all(len({x['channel'] for x in s['segments'] if x['characterId'] == p}) == 1 for p in people), 'mỗi nhân vật giữ một kênh suốt bài')
check([x['id'] for x in s['segments']] == [i for sc in CAFE['scenes'] for i in sc['segmentIds']] and [x['kind'] for x in s['segments']][::4] == ['guide'] * 3, 'lời dẫn đứng trước hội thoại của từng cảnh')
check({x['lang'] for x in s['segments'] if x['kind'] == 'guide'} == {'vi-VN'} and {x['lang'] for x in s['segments'] if x['kind'] != 'guide'} == {'es-MX'}, 'lời dẫn đọc giọng Việt, thoại đọc giọng Mexico')
check('zumo' in str(py[1]['segments']) and {x['lang'] for x in py[1]['segments']} == {'en-US', 'es-ES'}, 'vùng Tây Ban Nha dùng đúng câu và giọng của vùng')
check({x['lang'] for x in py[2]['segments']} == {'es-MX'} and {x['lang'] for x in py[3]['segments'] if x['kind'] == 'guide'} == {'en-US'}, 'giải thích bằng tiếng Tây Ban Nha; thiếu bản dịch thì đọc bản tiếng Anh bằng giọng Anh')
check([{x['lang'] for x in py[cases.index((CAFE, c, 'es-MX'))]['segments'] if x['kind'] == 'guide'} for c in ('de', 'zh-Hant')] == [{'de-DE'}, {'zh-TW'}], 'lời dẫn tiếng Đức và tiếng Trung phồn thể đọc đúng giọng của tiếng đó')
marked = py[cases.index((noted, 'vi', 'es-MX'))]['segments'][1]
check(marked['text'] == 'Hola Ana .'.replace(' .', '.') and marked['style'] not in marked['text'], 'chỉ dẫn diễn xuất không lọt vào lời đọc', marked['text'])
check(la.preflight(py[-3]) == 'bad_script:speaker:s1-l3' and la.preflight(py[-2]).startswith('bad_script:gender'), 'thiếu người nói hay giới tính bị chặn trước khi tạo giọng')
check(la.preflight(py[-1]) == 'too_long' and len(py[-1]['segments']) == 12, 'quá dài: báo trước khi gửi, không tự cắt hay chia lượt')
check(len({x['hash'] for x in py[:3]}) == 3 and la.build_main_script(CAFE, 'vi', 'es-MX')['hash'] == py[0]['hash'] and marked and py[-4]['hash'] != py[0]['hash'], 'mã kịch bản đổi khi lời, vùng hay ngôn ngữ dẫn đổi')
check(all(not any(ch in c['style'] for ch in 'ạảãàáăắằẳẵặâấầẩẫậđêếềểễệôốồổỗộơớờởỡợưứừửữự') for x in LOCAL.values() for c in x['characters']), 'mô tả kiểu đọc không lẫn tiếng Việt')

print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
