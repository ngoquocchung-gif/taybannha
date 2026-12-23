#!/usr/bin/env python3
import asyncio
import json
import logging
import os
import re
import subprocess
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims'), str(APP / 'tools')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(APP / 'bot')
import gen_career  # noqa: E402
from system import career, career_web, config, learner  # noqa: E402

config.logger.setLevel(logging.CRITICAL)
learner.DB_PATH = Path(tempfile.mkdtemp(prefix='career_')) / 'v.db'
learner._DB_INITIALIZED = False
learner.init_db()
passed = failed = 0


def check(ok, name, extra=''):
    global passed, failed
    passed, failed = passed + bool(ok), failed + (not ok)
    print(('  ✓ ' if ok else '  ✗ ') + name + ('' if ok else f'  → {extra}'))


def grade(jobs):
    data = [{'item': i, 'answer': a, 'locale': loc, 'channel': 'text'} for i, a, loc in jobs]
    out = subprocess.run(['node', str(APP / 'tools' / 'es_grade_cli.cjs')], input=json.dumps(data), capture_output=True, text=True, check=True)
    return [x['result'] for x in json.loads(out.stdout)]


bank = career.bank()
lessons = bank['lessons']
print('Nội dung')
check(gen_career.build((APP / 'tools' / 'career_src' / 'a2_trabajo.txt').read_text(encoding='utf-8')) == json.loads((APP / 'bot/content/es/career.json').read_text(encoding='utf-8')), 'career.json khớp bản nguồn')
check([(f['id'], len(f['lessons'])) for f in bank['fields']] == [('hotel', 3), ('restaurante', 3), ('clientes', 3)], 'ba ngành, mỗi ngành ba tình huống')
kinds = ('choice', 'open', 'usted', 'transfer')
thin = [i for i, x in lessons.items() if any(sum(a['type'] == k for a in x['activities']) < n for k, n in zip(kinds, (2, 2, 2, 1))) or len(x['roleplay']['nodes']) < 4 or not x['case'] or len(x['glossary']) < 6]
check(not thin, 'mỗi tình huống đủ hội thoại, từ, xưng hô, đóng vai, tình huống mới và sự cố', thin)
missing = [(i, k) for i, x in lessons.items() for k, v in {**x['items'], 'title': {'prompt': x['title']}, 'goal': {'prompt': x['goal']}}.items() if any(not v['prompt'].get(lang) for lang in ('vi', 'en', 'es'))]
check(not missing, 'đề và mục tiêu có đủ vi/en/es', missing[:3])
check(all({c['gender'] for c in x['characters'][1:]} == {'male', 'female'} for x in lessons.values()), 'mỗi hội thoại có một giọng nam, một giọng nữ để tạo một tệp audio')
blob = json.dumps(bank, ensure_ascii=False)
check(not re.search(r'IELTS|THPT|[—–]', blob), 'không lẫn nội dung cũ')

print('Chấm câu')
tuteo = json.loads((APP / 'bot/content/es/grading.json').read_text(encoding='utf-8'))['tuteo']
rows = [(f'{i}/{k}', v) for i, x in lessons.items() for k, v in x['items'].items() if v['mode'] != 'choice']
for loc in ('es-MX', 'es-ES'):
    bad = [(n, v['model'], r['verdict'], r.get('marks')) for (n, v), r in zip(rows, grade([(v, v['model'], loc) for _, v in rows])) if r['verdict'] not in ('accept', 'accept_with_region_note')]
    check(not bad, f'{len(rows)} câu mẫu được chấp nhận ở {loc}', bad[:5])
staff = [s['text'] for x in lessons.values() for s in x['segments'] if s['characterId'] == 'a'] + [v['model'] for _, v in rows]
slip = [t for t in staff if set(re.findall(r'\w+', t.lower())) & set(tuteo)]
check(not slip, 'nhân viên và câu mẫu luôn dùng usted', slip[:5])
quoted = [(n, v) for n, v in rows if n.split('/')[1].startswith('u')]
res = grade([(v, re.search('“(.+?)”', v['prompt']['vi']).group(1), 'es-MX') for _, v in quoted])
bad = [(n, r['verdict'], r['errors']) for (n, _), r in zip(quoted, res) if not r['errors'] or r['errors'][0]['code'] != 'formality']
check(not bad, 'chép lại câu dùng tú thì được nhắc đổi sang usted', bad)
it = lessons['work-hotel-checkin']['items']['o2']
r = grade([(it, '¿Me dices tu nombre, por favor?', 'es-MX')])[0]
check(r['intent'] == 'done' and r['errors'][0]['fix'] == 'dices → dice, tu → su', 'đúng ý nhưng xưng tú: ghi nhận ý, chỉ đúng từ cần đổi', r)
case = lessons['work-hotel-cambio']['items']['case']
answers = ['Lo siento mucho, señora. Entiendo que quiere cambiar de habitación. Puedo ofrecerle una más tranquila a las dos.', 'Entiendo que quiere cambiar de habitación. Puedo ofrecerle una más tranquila a las dos.',
           'Lo siento mucho, señora, pero no hay nada libre en este momento.', 'Lo siento mucho. Entiendo que quieres cambiar de habitación. Puedo ofrecerte una más tranquila.', 'Lo siento.']
g = grade([(case, a, 'es-MX') for a in answers])
check(g[0]['verdict'] == 'accept' and all(g[0]['marks'].values()), 'đổi phòng: xin lỗi, usted, xác nhận và đề xuất đủ thì đạt', g[0])
check(g[1]['verdict'] == 'unsure' and [k for k, v in g[1]['marks'].items() if not v] == ['sorry'], 'thiếu lời xin lỗi thì báo đúng phần thiếu', g[1])
check([k for k, v in g[2]['marks'].items() if not v] == ['confirm', 'offer'], 'thiếu xác nhận và phương án thì báo đúng hai phần', g[2])
check(g[3]['errors'][0]['code'] == 'formality' and g[3]['errors'][0]['fix'] == 'quieres → quiere, ofrecerte → ofrecerle', 'xưng tú trong sự cố thì được sửa', g[3])
check(g[4]['verdict'] == 'unsure', 'câu quá ngắn không đạt')


class Req:
    content_length = None

    def __init__(self, method, pro, body=None, query=None):
        self.method, self.headers, self.body, self.query = method, {'x-vz-pro': pro} if pro else {}, body, query or {}

    async def json(self):
        return self.body


ROUTES = {}
router = types.SimpleNamespace(add_get=lambda p, h: ROUTES.__setitem__(('GET', p), h), add_post=lambda p, h: ROUTES.__setitem__(('POST', p), h))
career_web.add_routes(types.SimpleNamespace(router=router))


def call(method, path, pro='1', body=None, **query):
    r = asyncio.run(ROUTES[(method, '/api/career/' + path)](Req(method, pro, body, query)))
    return r.status, json.loads(r.text if isinstance(getattr(r, 'text', None), str) else r.body)


def send(n, lesson, item, ok, source='lesson', pro='1', **more):
    return call('POST', 'attempt', pro, {'attempt_id': f'test:{n}', 'lesson_id': lesson, 'item_id': item, 'source': source, 'answer': 'La entrada es a las tres', 'ok': ok, **more})


print('Quyền và tiến độ')
paid = [(m, p.rsplit('/', 1)[1]) for m, p in ROUTES if not p.endswith('history')]
for who, pro in (('Free', '0'), ('không có quyền gửi kèm', None)):
    codes = [call(m, p, pro, {'lesson_id': 'work-hotel-checkin'} if m == 'POST' else None, id='work-hotel-checkin') for m, p in paid]
    check(len(codes) == 5 and all(s == 402 and d['pro_required'] and 'lesson' not in d and 'items' not in d for s, d in codes), f'{who}: GET và POST đều trả 402, không kèm nội dung', codes)
check(call('GET', 'lesson', id='work-hotel-checkin')[1]['lesson']['title']['vi'] == 'Khách hỏi giờ nhận phòng', 'PRO mở được tình huống hỏi giờ nhận phòng')
check(call('GET', 'lesson', id='../x')[0] == 400, 'mã bài lạ bị từ chối')
send(1, 'work-hotel-checkin', 'o1', False, code='formality', fix='La entrada es a partir de las tres.')
check(send(1, 'work-hotel-checkin', 'o1', False)[1]['saved'] is False, 'gửi lại cùng một câu không ghi hai lần')
send(2, 'work-hotel-checkin', 'o1', True)
s = call('GET', 'state')[1]
check(s['review'] == 1 and s['fields'][0]['lessons'][0]['errors'] == 1, 'câu đã sai vẫn chờ ôn dù sửa được ngay trong bài', s['review'])
rv = call('GET', 'review')[1]['items']
check(len(rv) == 1 and rv[0]['item']['id'] == 'o1', 'phần ôn đưa đúng câu đã sai')
send(3, 'work-hotel-cambio', 'case', False, marks={'sorry': True, 'address': True, 'confirm': False, 'offer': False, 'x': 'y'})
send(4, 'work-hotel-checkin', 'o1', True, source='review')
check([x['item']['id'] for x in call('GET', 'review')[1]['items']] == ['case'], 'ôn đúng thì câu rời danh sách')
call('POST', 'complete', '1', {'lesson_id': 'work-hotel-checkin'})
check(call('GET', 'state')[1]['done'] == 1, 'hoàn thành tình huống được tính vào tiến độ')
check(send(9, 'work-hotel-checkin', 'zzz', True)[0] == 400 and send(9, 'work-hotel-checkin', 'o1', 'yes')[0] == 400 and send(9, 'work-hotel-checkin', 'o1', True, code='zz')[0] == 400, 'dữ liệu sai bị từ chối')
s, h = call('GET', 'history', '0')
check(s == 200 and len(h['items']) == 4 and len(h['done']) == 1 and h['items'][-1]['fix'] and h['items'][1]['marks'] == {'sorry': True, 'address': True, 'confirm': False, 'offer': False}, 'hết hạn vẫn đọc được lịch sử cá nhân', h)
check(send(5, 'work-hotel-checkin', 'o2', True, pro='0')[0] == 402 and call('GET', 'state')[1]['done'] == 1, 'mất quyền rồi có lại: tiến độ còn nguyên')

print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
