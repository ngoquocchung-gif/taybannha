#!/usr/bin/env python3
import array
import asyncio
import io
import json
import logging
import math
import os
import random
import re
import subprocess
import sys
import tempfile
import time
import types
import unicodedata
import wave
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims'), str(APP / 'tools')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(APP / 'bot')
from system import clock, config, i18n, learner
config.logger.setLevel(logging.CRITICAL)
config.GEMINI_KEYS = []
TMP = Path(tempfile.mkdtemp(prefix='words_'))
config.DATA_DIR = TMP
learner.DB_PATH = TMP / 'v.db'
learner._DB_INITIALIZED = False
learner.init_db()
from system import es_content, tts, words, words_audio as wa
import gen_vocab
import vocab_batches

results = []


def check(ok, msg, extra=''):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg, '' if ok else extra)


side = lambda v, loc: v.get(loc, v) if isinstance(v, dict) else v
LOCALES = ('es-MX', 'es-ES')
PLAN = words.plan()
D = {**PLAN, 'items': [x for t in PLAN['topics'] for x in words.topic_items(t['id'])]}
ITEMS = D['items']
by = {x['id']: x for x in ITEMS}
TOTAL, LAST = 6000, 300

print('Kho từ')
check(subprocess.run([sys.executable, str(APP / 'tools' / 'gen_vocab.py'), '--check']).returncode == 0, 'vocab.json khớp bản nguồn')
es_content.load.cache_clear()
words.snapshot(900001), words.state(900001), words.hub(900001, time.time())
opened = es_content.load.cache_info().currsize
words.day_items(11)
check('items' not in PLAN and opened == 1 and es_content.load.cache_info().currsize == 2, 'mở app chỉ đọc mục lục từ vựng; hỏi một ngày chỉ đọc đúng chủ đề của ngày đó', (opened, es_content.load.cache_info()))
check([x['id'] for x in D['items']] == words.order() and all([x['id'] for x in words.topic_items(t['id'])] == [i for b in t['branches'] for i in b['items']] for t in PLAN['topics']), 'tệp từng chủ đề khớp mục lục, đúng thứ tự')
check(D['count'] == len(ITEMS) == len(by) == TOTAL and [len(d) for d in D['days']] == [20] * LAST, f'{TOTAL} mục duy nhất, {LAST} ngày, mỗi ngày 20 mục')
check(sorted(i for d in D['days'] for i in d) == sorted(by) and sorted(i for t in D['topics'] for b in t['branches'] for i in b['items']) == sorted(by), 'kế hoạch và nhánh phủ đủ, không trùng')
check(all(re.fullmatch(r'w-[a-z0-9-]+', i) for i in by), 'ID ổn định theo mục từ')
bad = [x['id'] for x in ITEMS if not all(x['gloss'].get(k) for k in ('vi', 'en', 'es')) or not x['ex']['vi'] or not x['ex']['en']]
check(not bad, 'mục nào cũng có nghĩa vi, en, giải thích es và ví dụ dịch đủ', bad)
bad = []
for x in ITEMS:
    for loc in LOCALES:
        e = side(x['ex']['t'], loc)
        hit = e['es'][e['at'][0]:e['at'][1]]
        forms = [side(x['es'], loc)]
        if 'noun' in x:
            n = side(x['noun'], loc)
            forms = [n['w'], n.get('pl', ''), f"{n['art']} {n['w']}", f"{n.get('plArt')} {n.get('pl')}"]
        if x['pos'] == 'verb':
            forms = (x['verb'].get('present') or ['gusta']) + [side(x['es'], loc)]
        if 'adj' in x:
            forms += [x['adj'].get('f', ''), x['adj']['pl']]
        if hit.lower() not in [f.lower() for f in forms] or not re.search(r'[.?!]$', e['es']) or '*' in e['es'] or '~' in e['es']:
            bad.append((x['id'], hit))
check(not bad, 'chỗ đánh dấu trong ví dụ đúng là mục đang học, ở cả hai vùng', bad)
gl = [(k, x['gloss'][k]) for k in ('vi', 'en', 'fr', 'pt-BR') for x in ITEMS]
dup = {g for g in gl if gl.count(g) > 1}
check(not dup, 'nghĩa không trùng nhau nên trắc nghiệm chỉ có một đáp án', dup)
w = lambda i, loc='es-MX': side(by[i]['noun'], loc)
check(w('w-agua') == {'art': 'el', 'g': 'f', 'w': 'agua', 'pl': 'aguas', 'plArt': 'las'} and 'el agua fría' in by['w-agua']['chunks'] and 'las aguas frías' in by['w-agua']['chunks'], 'el agua fría, las aguas frías')
check(w('w-mano')['g'] == 'f' and w('w-problema')['g'] == 'm' and w('w-mapa')['art'] == w('w-dia')['art'] == 'el', 'la mano, el problema, el mapa, el día')
check(by['w-pedir']['note']['en'].count('preguntar') and by['w-preguntar']['note']['en'].count('pedir') and by['w-pedir']['gloss'] != by['w-preguntar']['gloss'], 'pedir và preguntar giải thích khác nhau')
check(w('w-jugo', 'es-MX')['w'] == 'jugo' and w('w-jugo', 'es-ES')['w'] == 'zumo' and w('w-sala', 'es-MX')['art'] == 'la' and w('w-sala', 'es-ES')['art'] == 'el', 'từ theo vùng: jugo và zumo, la sala và el salón')
check(gen_vocab.syllables('aeropuerto') == ['a', 'e', 'ro', 'puer', 'to'] and gen_vocab.syllables('autobús') == ['au', 'to', 'bús'] and gen_vocab.syllables('día') == ['dí', 'a'] and gen_vocab.syllables('guitarra') == ['gui', 'ta', 'rra'], 'tách âm tiết')
stress = lambda word: gen_vocab.stressed(gen_vocab.syllables(word))
check([stress(x) for x in ('hablo', 'habló', 'papa', 'papá', 'ciudad', 'jóvenes', 'cumpleaños')] == [0, 1, 0, 1, 1, 0, 2], 'trọng âm theo quy tắc và dấu')
check([gen_vocab.plural(x) for x in ('luz', 'habitación', 'autobús', 'café', 'mujer', 'menú', 'examen', 'plan', 'robot', 'blog', 'campeón', 'maíz')] == ['luces', 'habitaciones', 'autobuses', 'cafés', 'mujeres', 'menús', 'exámenes', 'planes', 'robots', 'blogs', 'campeones', 'maíces'], 'số nhiều theo quy tắc')
check(gen_vocab.noun('el chat', 'chats', False)['pl'] == 'chats', 'từ mượn được ghi số nhiều chỉ thêm -s')
refused = 0
try:
    gen_vocab.noun('el chat', 'chatos', False)
except ValueError:
    refused = 1
check(refused, 'số nhiều ghi sai vẫn bị chặn')
check(by['w-trabajador']['adj']['f'] == 'trabajadora' and by['w-innovador']['adj']['f'] == 'innovadora' and 'f' not in by['w-mayor']['adj'], 'tính từ đuôi -dor có dạng giống cái, mayor thì không')
check('stress' not in by['w-software'] and 'stress' not in by['w-influencer'] and not [i for i, x in by.items() if 'adj' in x and isinstance(x['es'], dict)], 'từ gốc Anh đọc khác quy tắc thì không hiện trọng âm; tính từ không trộn hai vùng')
raw = json.dumps({k: v for k, v in D.items() if k != 'count'}, ensure_ascii=False)
check(not re.search(r'"ipa|zipf|"frequency"\s*:|CEFR-J|IELTS|6\.?000', raw, re.I) and D['reviewed'] is False and D['topics'][0]['rights'] and D['topics'][0]['source'], 'không gắn IPA, tần suất hay nhãn chính thức; có nguồn, quyền và trạng thái chưa duyệt')
text = unicodedata.normalize('NFC', raw)
check(text == raw, 'chữ có dấu ở dạng chuẩn')

print('Lô và danh mục 30 chủ đề')
book, report = gen_vocab.catalog(), vocab_batches.survey()
check(len(book['topics']) == len({t['id'] for t in book['topics']}) == 30 and report['target'] == 6000 == 300 * D['perDay'], '30 chủ đề × 200 mục = 300 ngày × 20 mục')
check(not report['problems'] and sum(b['active'] for b in report['batches']) == report['active'] == TOTAL, 'báo cáo lô: không trùng, không thiếu dịch, đủ nguồn và quyền', report['problems'][:5])
check(all(b['read'] == b['active'] == b['unreviewed'] == 20 for b in report['batches']) and report['next'] is None and report['active'] == report['target'], 'mỗi lô 20 mục, ghi đúng số chưa duyệt; đủ danh mục thì không còn lô kế', report['next'])
check(len({b['id'] for t in D['topics'] for b in t['branches']}) == len(report['batches']), 'mã nhánh không trùng giữa các chủ đề')
broken = TMP / 'broken.txt'
good = 'el puerto | noun | harbor | cảng | port | porto | Lugar para barcos. | El *puerto* es grande. | The harbor is big. | Cảng rất lớn. | Le port est grand. | O porto é grande. |'
broken.write_text('@ id=comida-cocina level=A2 icon=🍳\n@ title.vi=Thử\n@ source=x\n@ rights=x\n# uno 🍳 | a | b | c\n' + good + '\n' + good.replace('el puerto', 'puerto') + '\n'
                  + '# dos 🍳 | d | e | f\n' + good.replace('puerto', 'faro').replace('| harbor | cảng | port | porto', '| lighthouse | hải đăng | phare | farol') + '\n' + good.replace('puerto', 'tren'), encoding='utf-8')
sick = vocab_batches.survey(gen_vocab.sources() + [broken])
one, two = sick['batches'][-2:]
check(one['read'] == 2 and one['rejected'] == 1 and one['active'] == 0 and two['active'] == 2 and two['same'] == 1, 'lô lỗi bị cách ly riêng, lô bên cạnh vẫn đọc được', (one, two))
check(any('w-tren trùng từ' in p for p in sick['problems']) and any('broken.txt:7' in p for p in sick['problems']), 'báo đúng dòng sai và từ trùng với lô cũ', sick['problems'])
first = json.loads(json.dumps(D))
first['days'][0][0], first['days'][0][1] = first['days'][0][1], first['days'][0][0]
check(len(gen_vocab.moved(first, D)) == 2 and gen_vocab.moved({'days': D['days'][:10]}, D) == [] and len(gen_vocab.moved(D, {'days': D['days'][:10]})) == TOTAL - 200, 'thêm vào cuối thì được; đổi ngày, đổi ID hay bớt mục đã phát hành thì bị chặn')
opening = [i for day in D['days'][:10] for i in day]
check(opening[:3] == ['w-hola', 'w-buenos-dias', 'w-buenas-tardes'] and opening[-1] == 'w-saber' and [D['days'][n][0] for n in (10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 170, 180, 190, 200, 210, 220, 230, 240, 250, 260, 270, 280, 290)] == ['w-tren', 'w-fresa', 'w-techo', 'w-cara', 'w-abogado', 'w-escuela', 'w-prenda', 'w-pasatiempo', 'w-dispositivo', 'w-sentimiento', 'w-pariente', 'w-euro', 'w-apartamento', 'w-basquetbol', 'w-vaca', 'w-contaminacion', 'w-noticia', 'w-oferta-de-trabajo', 'w-celebracion', 'w-argumento', 'w-sede', 'w-investigador', 'w-sociedad', 'w-obra-maestra', 'w-constitucion', 'w-catedra', 'w-ser-pan-comido', 'w-ironico', 'w-acontecer'], '200 mục đầu giữ nguyên ID và ngày, chủ đề mới nối tiếp từ ngày 11, 21, 31, 41, 51, 61, 71, 81, 91, 101, 111, 121, 131, 141, 151, 161, 171, 181, 191, 201, 211, 221, 231, 241, 251, 261, 271, 281 và 291')
check(by['w-freir']['verb'] == {'end': '-ir', 'present': ['frío', 'fríes', 'fríe', 'freímos', 'freís', 'fríen']} and by['w-freir']['stress'] == {'s': ['fre', 'ír'], 'i': 1}, 'động từ đuôi -ír: freír')
packs = wa.catalog()
check(all([p['ids'] for p in packs[loc]] == D['days'] and len({p['key'] for p in packs[loc]}) == LAST for loc in packs), 'mỗi ngày ở mỗi vùng có đúng một mã gói âm thanh khớp danh sách mục')

print('Lịch ôn')
U = 910001
T0 = clock.day_start('2026-12-01') + 9 * 3600
s = words.session(U, T0)
check(len(s['new']) == 20 and s['new'] == D['days'][0] and s['plan_day'] == 1 and not s['finished'] and s['total'] == TOTAL, 'mặc định 20 mục mới, theo thứ tự ngày')
r = words.answer(U, 'w-hola', 'good', now=T0)
check(r['status'] == 'learning' and r['next_review'] == T0 + 86400 and words.session(U, T0 + 60)['learned_today'] == 1, 'nhớ lần đầu: ôn lại sau 1 ngày')
r = words.answer(U, 'w-hola', 'good', now=T0 + 86400)
r = words.answer(U, 'w-hola', 'good', now=T0 + 7 * 86400)
check(r['interval_days'] == 15.0 and r['status'] == 'review', 'khoảng ôn giãn dần như thuật toán cũ', r)
early = words.answer(U, 'w-hola', 'good', 'quiz', T0 + 7 * 86400 + 60)
check(early['next_review'] == r['next_review'] and early['correct'] == 4, 'kiểm tra sớm mà đúng: không đẩy lịch ôn đi xa')
again = words.answer(U, 'w-hola', 'easy', 'card', T0 + 7 * 86400 + 90)
check(again['next_review'] == r['next_review'] and again['status'] == 'review', 'học lại thẻ khi chưa đến hạn: không bị tính là đã thuộc', again)
W = 910010
words.answer(W, 'w-hola', 'good', now=T0)
words.answer(W, 'w-hola', 'again', now=T0 + 60)
check(words.answer(W, 'w-hola', 'good', now=T0 + 120)['interval_days'] == 1.0, 'vừa quên rồi nhớ lại trong cùng buổi: hẹn ôn ngày mai')
wrong = words.answer(U, 'w-hola', 'again', 'quiz', T0 + 7 * 86400 + 120)
check(wrong['next_review'] == T0 + 7 * 86400 + 720 and wrong['lapses'] == 1, 'sai: ôn lại sau 10 phút')
V, now = 910002, T0
spent = 0
while spent < LAST + 10 and not words.session(V, now)['finished']:
    now = T0 + spent * 86400
    spent += 1
    for i in words.session(V, now)['due']:
        words.answer(V, i, 'good', now=now)
    for i in words.session(V, now)['new']:
        words.answer(V, i, 'easy', now=now)
s = words.session(V, now)
check(s['started'] == TOTAL and s['finished'] and s['new'] == [] and s['plan_day'] == LAST and spent >= LAST, f'học đủ {TOTAL} mục sau {spent} ngày học', (s['started'], spent))
s = words.session(V, now + 86400)
check(s['finished'] and s['new'] == [] and s['quota'] == 0 and len(s['due']) > 0 and s['days'] == LAST, 'học hết kho: không có mục mới, không lỗi, còn lịch ôn')
refused = []
for day in (LAST + 1, LAST + 50, 0):
    try:
        words.day_items(day)
    except ValueError:
        refused.append(day)
check(refused == [LAST + 1, LAST + 50, 0], 'hỏi ngày ngoài kho: từ chối rõ ràng, không trả nhầm ngày', refused)
check(words.streak(V, now) == spent and words.streak(V, now + 2 * 86400) == 0, 'chuỗi ngày học')
check(words.quota(20, 61, 0, None)[0] == 0 and words.quota(20, 41, 0, None)[0] == 10 and words.quota(20, 0, 0, 0.6)[0] == 10 and words.quota(20, 5, 0, 0.9) == (20, ''), 'nhiều từ đến hạn hoặc hay quên thì giảm từ mới')
N = 910003
check(words.settings(N) == {'daily_goal': 20, 'remind': True, 'remind_at': '20:00'} and words.reminder(N) == {'time': '20:00'}, 'mặc định: 20 mục, nhắc lúc 20:00')
words.update_settings(N, daily_goal=10, remind=False, remind_at='07:15')
check(words.settings(N) == {'daily_goal': 10, 'remind': False, 'remind_at': '07:15'} and words.reminder(N) is None and len(words.session(N, T0)['new']) == 10, 'đổi mục tiêu và tắt nhắc được giữ lại')
bad = []
for kw in ({'daily_goal': 7}, {'daily_goal': '10'}, {'remind_at': '25:99'}):
    try:
        words.update_settings(N, **kw)
        bad.append(kw)
    except ValueError:
        pass
check(not bad, 'từ chối cài đặt lạ', bad)
check(words.favorite(N, 'w-agua', True)['favorite'] and words.session(N, T0)['started'] == 0, 'đánh dấu không tính là đã học')

print('Gói giọng đọc')
cat = wa.catalog()
keys = [d['key'] for loc in LOCALES for d in cat[loc]]
check(len(keys) == len(set(keys)) == 2 * LAST and all(wa.KEY_RE.match(k) and wa.parse_key(k) for k in keys), 'mỗi ngày mỗi vùng một khóa riêng')
check(all(wa.KEY_RE.match(keys[0].replace('d01', d)) for d in ('d99', 'd100', 'd300')) and '{2,3}' in (APP / 'src' / 'word_audio.js').read_text(encoding='utf-8'), 'mã gói âm thanh dùng được tới ngày 300 ở cả hai phía')
k1 = cat['es-MX'][0]['key']
i18n.set_locale('en', 'en', '', 'es-MX')
wa.key_for.cache_clear()
same = wa.catalog()['es-MX'][0]['key']
i18n.set_locale('vi', 'vi', '', 'es-MX')
check(same == k1, 'đổi ngôn ngữ giải thích không đổi khóa')
check(cat['es-MX'][0]['key'] != cat['es-ES'][0]['key'] and wa.parse_key(k1[:-1] + ('0' if k1[-1] != '0' else '1')) is None and wa.parse_key('t01us' + '0' * 12) is None, 'đổi vùng là khóa khác; khóa sai và khóa US/UK cũ bị từ chối')
req = wa.part_request(cat['es-ES'][2]['key'], 0, 20)
check('el zumo.' in req['args'][0] and req['args'][0].count('<long pause>') == 19 and req['args'][1] == 'es-ES' and '¿cómo estás?.' not in wa.part_request(k1, 0, 20)['args'][0], 'một yêu cầu chứa đủ 20 mục, đúng từ của vùng')
check('Mexican' in tts.spoken_style('es-MX', wa.STYLE) and 'Castilian' in tts.spoken_style('es-ES', wa.STYLE), 'yêu cầu giọng đúng vùng')
bad = []
for args in [(k1, 0, 21), (k1, -1, 5), (k1, 0, 0), ('d11-es-MX-Kore-000000000000', 0, 5), (None, 0, 5), (k1, '0', 5)]:
    try:
        wa.part_request(*args)
        bad.append(args)
    except ValueError:
        pass
check(not bad, 'từ chối khóa lạ và đoạn ngoài gói', bad)

RATE = 24000


def speech(texts, gap_ms=650, seed=7, inner_ms=90, stretch=1.0):
    rnd = random.Random(seed)
    out, truth = [0] * int(RATE * 0.3), []
    for i, t in enumerate(texts):
        dur, start = (0.2 + 0.05 * len(t)) * stretch, len(out)
        for k, part in enumerate(t.split(' ')):
            if k:
                out += [rnd.randint(-40, 40) for _ in range(int(RATE * inner_ms / 1000))]
            n = int(RATE * dur * max(1, len(part)) / max(1, len(t.replace(' ', ''))))
            out += [int(9000 * math.sin(j / 7.0) * (0.6 + 0.4 * rnd.random())) for j in range(n)]
        truth.append((start * 1000 // RATE, len(out) * 1000 // RATE))
        if i < len(texts) - 1:
            out += [rnd.randint(-30, 30) for _ in range(int(RATE * gap_ms / 1000))]
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as f:
        f.setnchannels(1)
        f.setsampwidth(2)
        f.setframerate(RATE)
        f.writeframes(array.array('h', out + [0] * int(RATE * 0.4)).tobytes())
    return buf.getvalue(), truth


def exact(texts, **kw):
    data, truth = speech(texts, **kw)
    built = wa.split_words(data, texts)
    if not built or len(built[1]) != len(texts):
        return False
    pad = (wa.PAD_START_WIN + wa.PAD_END_WIN) * 20
    return all(abs((e - s) - (b - a) - pad) <= 40 for (s, e), (a, b) in zip(built[1], truth))


sets = {f'ngày {n}, {loc}': [wa.text_of(x, loc) for x in words.day_items(n)] for n in range(1, 11) for loc in LOCALES}
missed = [k for k, t in sets.items() if not exact(t)]
check(not missed, '20 gói: tách đúng từng mục đầu, giữa, cuối (âm thanh tổng hợp)', missed)
check(exact(['sí', 'no', 'té', 'ir', 'ver']) and exact(['hola', 'hola', 'hola']) and exact(['papa', 'papá', 'hablo', 'habló', 'el', 'él']), 'từ rất ngắn, từ lặp, từ chỉ khác trọng âm')
check(exact(['a la derecha', 'sí', 'me llamo', '¿cómo estás?']), 'cụm nhiều từ đứng cạnh từ một âm tiết')
data, _ = speech(sets['ngày 1, es-MX'][:-1])
check(wa.split_words(data, sets['ngày 1, es-MX']) is None, 'giọng đọc bỏ sót một mục: không nhận, không đoán')
check(wa.split_words(speech(['a la derecha', 'sí'], gap_ms=100, inner_ms=95)[0], ['a la derecha', 'sí']) is None and wa.split_words(b'xx', ['a']) is None, 'không rõ ranh giới: không nhận')

print('API')
from aiohttp import web
from system import live_webapp, words_web
live_webapp._current_user = words_web._current_user = lambda request: {'id': 910009}


class Req:
    def __init__(self, method='GET', body=None):
        self.method, self.body = method, body
        self.content_length = None

    async def json(self):
        return self.body


async def _body(request, limit=0):
    return request.body


words_web._json_body = _body
call = lambda fn, body=None: asyncio.run(words_web._guard(fn)(Req('POST' if body is not None else 'GET', body)))
read = lambda r: json.loads(r.text if isinstance(getattr(r, 'text', None), str) else r.body)
st = read(call(words_web.state))
check(st['ok'] and st['session']['total'] == TOTAL and st['settings']['daily_goal'] == 20, 'đọc trạng thái')
a = read(call(words_web.answer, {'word_id': 'w-agua', 'grade': 'good', 'mode': 'card'}))
check(a['record']['reviews'] == 1 and a['session']['learned_today'] == 1, 'lưu kết quả và trả lịch mới')
check(call(words_web.answer, {'word_id': 'V01001', 'grade': 'good'}).status == 400 and call(words_web.settings, {'daily_goal': 999}).status == 400, 'dữ liệu lạ trả 400')
calls = []


def fake(text, lang, style=None, voice=None):
    calls.append((text, lang, voice))
    return speech(wa.part_request(k1, 0, 20)['texts'])[0], voice


tts.synthesize = fake
r = call(words_web.audio_part, {'key': k1, 'start': 0, 'count': 20})
head = json.loads(r.headers['X-Word-Audio'])
check(len(calls) == 1 and head['ids'] == D['days'][0] and len(head['segs']) == 20 and bytes(r.body[:4]) == b'RIFF', 'một lượt tạo ra trọn gói có mốc từng mục')
tts.synthesize = lambda *a, **k: (speech(['uno', 'dos'])[0], 'Kore')
check(read(call(words_web.audio_part, {'key': k1, 'start': 0, 'count': 20}))['state'] == 'unsplit', 'không tách được thì báo rõ')


def out(*a, **k):
    raise tts.TTSExhaustedError('x')


tts.synthesize = out
check(read(call(words_web.audio_part, {'key': k1, 'start': 0, 'count': 20})) == {'ok': True, 'state': 'exhausted'}, 'hết lượt: báo dừng, không lộ lỗi kỹ thuật')

print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
