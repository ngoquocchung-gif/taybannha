#!/usr/bin/env python3
import json
import random
import re
import subprocess
import sys
import unicodedata
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))

from system import es_grader

G = es_grader.default()
passed = failed = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


def job(item, answer, locale='es-MX', channel='text', confidence=None):
    return {'item': item, 'answer': answer, 'locale': locale, 'channel': channel, 'confidence': confidence}


def run_py(jobs):
    out = []
    for j in jobs:
        r = G.grade(j['item'], j['answer'], j['locale'], j['channel'], j['confidence'])
        out.append({'result': r, 'feedback': [G.feedback(r, lang, 'X') for lang in ('vi', 'en', 'es')]})
    return out


def run_js(jobs):
    p = subprocess.run(['node', str(APP / 'tools/es_grade_cli.cjs')], input=json.dumps(jobs, ensure_ascii=False), capture_output=True, text=True)
    if p.returncode:
        raise SystemExit(p.stderr)
    return json.loads(p.stdout)


CASE_ITEM = {'ES01': 'age_self', 'ES02': 'age_self', 'ES03': 'bored_now', 'ES04': 'event_meeting', 'ES05': 'like_books', 'ES06': 'cold_water', 'ES07': 'spell_year',
             'ES08': 'spell_yes', 'ES09': 'spell_he', 'ES10': 'conj_hablar_el_past', 'ES11': 'spell_cafe', 'ES12': 'spell_penguin', 'ES13': 'order_juice',
             'ES14': 'group_coffee', 'ES15': 'conj_querer_vosotros', 'ES16': 'gift_for_you', 'ES17': 'conj_venir_wish', 'ES18': 'was_no_context', 'ES19': 'sound_r_rr', 'ES20': 'conj_ir_habit'}
cases = json.loads((APP / 'tools/fixtures/grading_cases.json').read_text(encoding='utf-8'))
print('20 ca chuẩn trong grading_cases.json')
jobs = [job(CASE_ITEM[c['id']], c['answer'], c['locale'], 'speech' if c['mode'] == 'speech' else 'text') for c in cases]
py, js = run_py(jobs), run_js(jobs)
for c, a, b in zip(cases, py, js):
    check(a['result']['verdict'] == b['result']['verdict'] == c['expected'], f"{c['id']} {c['answer']!r} → {c['expected']}", f"py {a['result']['verdict']} js {b['result']['verdict']}")

print('8 ca chuyển ngữ cảnh trong transfer.json')
T_ITEM = {'T01': 'order_juice', 'T02': 'order_juice', 'T03': 'order_coffee', 'T04': 'bored_now', 'T05': 'boring_person', 'T06': 'more_tea', 'T07': 'more_or_finish', 'T08': 'more_or_finish'}
WANT = {'T01': ('done', 'ok', 'jugo', None, ''), 'T02': ('done', 'ok', 'zumo', None, ''), 'T03': ('done', 'issue', None, 'agreement_gender', ''),
        'T04': ('missed', 'issue', None, 'estar_ser_state', ''), 'T05': ('done', 'ok', None, None, ''), 'T06': ('done', 'issue', None, 'accent_mark', ''),
        'T07': ('done', 'ok', None, None, 'finish'), 'T08': ('done', 'ok', None, None, 'add')}
cases = json.loads((APP / 'tools/fixtures/transfer.json').read_text(encoding='utf-8'))
jobs = [job(T_ITEM[c['id']], c['answer'], c['locale']) for c in cases]
for c, a, b in zip(cases, run_py(jobs), run_js(jobs)):
    r = a['result']
    got = (r['intent'], r['form'], (r['region'] or {}).get('suggest'), r['errors'][0]['code'] if r['errors'] else None, r['tag'])
    check(got == WANT[c['id']] and a == b, f"{c['id']} {c['answer']!r}: {c['expected']}", got)

print('Câu chưa có trong bộ ca (không học thuộc đáp án)')
MORE = [
    ('age_self', 'Yo tengo 20 años', 'accept', None), ('age_self', 'tengo veinte anos', 'different_word', 'enye'), ('age_self', 'Yo tiene veinte años', 'wrong_person', 'verb_person'),
    ('age_friend', 'Lucía es veinticinco años', 'correct_usage', 'ser_tener_age'), ('age_friend', 'Ella tiene 25 años.', 'accept', None),
    ('order_coffee', 'Hola, buenas tardes. ¿Me pone un café con leche, por favor?', 'accept', None), ('order_coffee', 'un cafe por favor', 'accent_required', 'accent_mark'),
    ('order_coffee', 'Quiero un cafés', 'correct_agreement', 'agreement_number'), ('order_tea_bakery', 'Quisiera una té, por favor', 'correct_agreement', 'agreement_gender'),
    ('like_dogs', 'A mí me gusta los perros', 'correct_agreement', 'gustar_number'), ('like_dogs', 'Me encantan los perros', 'accept', None),
    ('cold_water', 'La agua está fría', 'correct_agreement', 'agreement_gender'), ('cold_water', 'El agua está frío', 'correct_agreement', 'agreement_gender'),
    ('red_a_problem', 'Tengo una problema', 'correct_agreement', 'agreement_gender'), ('tired_now', 'Soy cansada', 'meaning_shift', 'estar_ser_state'),
    ('boring_person', 'Estoy aburrido', 'meaning_shift', 'ser_estar_trait'), ('event_party', 'La fiesta está en casa de Ana', 'correct_usage', 'ser_event_place'),
    ('where_pharmacy', '¿Dónde es la farmacia?', 'correct_usage', 'estar_location'), ('where_pharmacy', 'Perdone, ¿dónde está la farmacia?', 'accept', None),
    ('where_pharmacy', 'donde esta la farmacia', 'accent_required', 'accent_mark'), ('exist_atm', '¿Dónde está un cajero?', 'correct_usage', 'hay_estar'),
    ('exist_atm', '¿Hay un cajero automático por aquí?', 'accept', None), ('intro_name', 'Hola, me llamo Nguyễn Lan', 'accept', None), ('intro_name', 'me llamo es Lan', 'accept', None),
    ('origin_self', 'Estoy de Vietnam', 'correct_usage', 'ser_origin'), ('group_coffee', '¿Queréis café?', 'accept', None), ('more_or_finish', 'No, gracias', 'accept', None),
    ('more_or_finish', 'Sí, un zumo de naranja, por favor', 'accept_with_region_note', None), ('conj_querer_vosotros', 'vosotros queréis', 'accept', None),
    ('conj_querer_vosotros', 'quereis', 'accent_required', 'accent_mark'), ('conj_venir_wish', 'vienes', 'wrong_form', 'verb_tense'), ('spell_year', 'AÑO', 'accept', None),
    ('order_coffee', 'I would like a coffee', 'unsure', None), ('intro_name', 'Me llamo es Lan', 'correct_usage', 'llamarse_form'), ('intro_name', 'Hola, soy Lan', 'accept', None),
    ('age_any', 'Tengo hambre', 'unsure', None), ('age_any', 'Tengo cuarenta y dos años', 'accept', None), ('age_any', 'Soy treinta años', 'correct_usage', 'ser_tener_age'), ('order_coffee', '   ', 'empty', None), ('ch_tener_age', '0', 'wrong_choice', 'wrong_choice'),
]
MORE = [m for m in MORE if m[1] != 'me llamo es Lan']
jobs = [job(i, a) for i, a, _, _ in MORE]
for (item, answer, verdict, code), a, b in zip(MORE, run_py(jobs), run_js(jobs)):
    r = a['result']
    check(r['verdict'] == verdict and (r['errors'][0]['code'] if r['errors'] else None) == code and a == b, f'{item}: {answer!r} → {verdict}', f"{r['verdict']} {r['errors']}")

print('Kênh nói')
r = G.grade('order_coffee', 'quiero un cafe', channel='speech', confidence=0.9)
check(r['verdict'] == 'accept' and not r['errors'], 'bản chép lời thiếu dấu không bị tính lỗi chính tả')
r = G.grade('age_self', 'soy veinte años', channel='speech', confidence=0.3)
check(r['verdict'] == 'low_confidence' and r['retry'] and not r['record'], 'độ tin cậy thấp: cho thử lại, không ghi lỗi')
check(all(not G.grade(i, a)['record'] for i, a in (('was_no_context', 'era'), ('sound_r_rr', 'pero'), ('order_coffee', 'xyz'))), 'chưa đủ dữ kiện hoặc chưa chắc thì không ghi lỗi')

print('Ngân hàng câu')
jobs = []
for item in G.items.values():
    if item['mode'] in ('open', 'spelling', 'conjugation'):
        for loc in ('es-MX', 'es-ES'):
            for m in item['model'][loc].split(' / '):
                jobs.append(job(item['id'], m, loc))
bad = [f"{j['item']}: {j['answer']}" for j, a in zip(jobs, run_py(jobs)) if a['result']['verdict'] != 'accept']
check(not bad, f'{len(jobs)} câu mẫu đều được chấp nhận ở đúng vùng, không kèm nhắc vùng', bad)
bad = []
for item in G.items.values():
    for e in item.get('errors') or []:
        if e['code'] not in G.d['errors']:
            bad.append(e['code'])
    if item['goal'] not in G.goals or any(not item['prompt'].get(x) for x in ('vi', 'en', 'es')):
        bad.append(item['id'])
check(not bad, 'mọi mã lỗi, mục tiêu và đề bài vi/en/es đều đủ', bad)
check(all(all(e['message'].get(x) for x in ('vi', 'en', 'es')) for e in G.d['errors'].values()), 'phản hồi của mọi mã lỗi có đủ ba ngôn ngữ')
codes = json.dumps(sorted(G.d['errors'])) + json.dumps(G.d['errors'], ensure_ascii=False)
check(not re.search(r'third[- ]person|-s\b|-ed\b|English', codes), 'không có mã hay phản hồi kiểu ngữ pháp tiếng Anh')

print('JS và Python cho cùng kết quả trên câu biến đổi ngẫu nhiên')
rnd = random.Random(20261223)
words = sorted({w for s in G.d['slots'].values() for x in s for w in x.split()} | set(G.d['articles']) | set(G.forms))
jobs = []
for item in G.items.values():
    if item['mode'] in ('choice', 'phoneme'):
        continue
    for m in item['model']['es-MX'].split(' / '):
        for _ in range(30):
            t = m.split()
            for _ in range(rnd.randint(1, 3)):
                k, op = rnd.randrange(len(t)), rnd.randrange(5)
                if op == 0:
                    t[k] = rnd.choice(words)
                elif op == 1:
                    t.insert(k, rnd.choice(words))
                elif op == 2 and len(t) > 1:
                    t.pop(k)
                elif op == 3:
                    t[k] = es_grader.fold_all(t[k])
                else:
                    t[k] = unicodedata.normalize('NFD', t[k]).upper()
            jobs.append(job(item['id'], ' '.join(t), rnd.choice(['es-MX', 'es-ES']), rnd.choice(['text', 'text', 'speech']), rnd.choice([None, 0.4, 0.9])))
diff = [(j, a['result'], b['result']) for j, a, b in zip(jobs, run_py(jobs), run_js(jobs)) if a != b]
check(not diff, f'{len(jobs)} câu: verdict, mã lỗi, gợi ý sửa và phản hồi trùng nhau', diff[:2])

check(G._agreement('no me gusta trabajar los sábados')[1] == [] and G._agreement('me gusta los perros')[1][0]['code'] == 'gustar_number', 'gusta + động từ + danh từ số nhiều không bị sửa nhầm')
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
