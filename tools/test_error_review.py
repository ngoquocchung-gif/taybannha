#!/usr/bin/env python3
import json
import shutil
import sys
import tempfile
import types
from datetime import datetime, timedelta, timezone
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='review_'))
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
from system import clock, es_content, es_grader, i18n, learner, learning_hub as hub

learner.DB_PATH = TMP / 'test.db'
learner.init_db()
i18n.set_locale('vi', 'vi', 'vi', 'es-MX')
G = es_grader.default()
passed = failed = 0
VN = 420
START = datetime(2026, 12, 23, 9, 0, tzinfo=timezone(timedelta(hours=7))).timestamp()
serial = 0


def check(ok, msg, extra=''):
    global passed, failed
    passed += bool(ok)
    failed += not ok
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  → {extra}' if not ok and extra != '' else ''))


class at:
    def __init__(self, ts, offset=VN):
        self.ts, self.offset = ts, offset

    def __enter__(self):
        self.token = clock.DEVICE_OFFSET.set(self.offset)
        return self.ts

    def __exit__(self, *_):
        clock.DEVICE_OFFSET.reset(self.token)


def answer(uid, item, text, now, hinted=False, event_id=None, module='practice'):
    global serial
    serial += 1
    r = G.grade(item, text, locale='es-MX')
    ok = r['verdict'] in ('accept', 'accept_with_region_note')
    meta = {'goal': G.items[item]['goal'], 'context': item, 'hinted': hinted, 'mode': 'choice' if G.items[item]['mode'] == 'choice' else 'text', 'locale': 'es-MX', 'support': 'vi', 'verdict': r['verdict']}
    if not ok:
        meta['error_code'] = r['errors'][0]['code']
    ev = {'event_id': event_id or f'{module}:test:{serial}', 'source_module': module, 'activity_type': 'item_answer', 'skill': 'grammar', 'target_type': 'goal',
          'target_key': meta['goal'], 'outcome': 'correct' if ok else 'incorrect', 'occurred_at': now, 'metadata': meta}
    return hub.record_activity(uid, ev, now)


def row(uid, goal='age', code='ser_tener_age'):
    with learner.LOCK:
        c = hub._conn()
        try:
            r = c.execute('SELECT * FROM error_reviews WHERE chat_id=? AND goal=? AND error_code=?', (uid, goal, code)).fetchone()
        finally:
            c.close()
    return dict(r) if r else None


def due(uid, now):
    return [x['item_id'] for x in hub.get_review_queue(uid, now=now)['items'] if x['item_id'].startswith('error:')]


H, D = 3600, 86400
print('Kịch bản tuổi: Soy veinte años')
U = 1
learner.get_student(U)
level = learner.get_student(U)['level']
with at(START) as now:
    answer(U, 'age_self', 'Soy veinte años', now)
    q = hub.get_review_queue(U, now=now)
    item = next(x for x in q['items'] if x['item_id'] == 'error:age:ser_tener_age')
    check(item['deep_link'] == '/webapp/practica?mode=review&goal=age' and item['subtitle'] == 'Bạn vừa nhầm ở phần này' and item['title'] == 'Nói tuổi', 'lỗi vào mục Hôm nay, có lý do và liên kết đúng phần', item)
    check(item['target']['context'] == 'age_self', 'biết câu vừa sai để đổi ngữ cảnh')
    plan = hub.build_daily_plan(U, now=now)
    check(plan['tasks'][0]['task_key'] == 'review:errors', 'bài sửa lỗi đứng đầu kế hoạch hôm nay', [t['task_key'] for t in plan['tasks']])
    answer(U, 'age_self', 'Tengo veinte años', now + 60)
    check(row(U)['stage'] == 0, 'sửa lại đúng câu cũ chưa tăng bậc')
    answer(U, 'age_friend', G.items['age_friend']['model']['es-MX'], now + 120, hinted=True)
    check(row(U)['stage'] == 0 and due(U, now + 130), 'đúng nhờ gợi ý ở câu mới chưa tăng bậc')
    answer(U, 'age_friend', G.items['age_friend']['model']['es-MX'], now + 200)
    r = row(U)
    check(r['stage'] == 1 and r['due_date'] == '2026-12-24' and not due(U, now + 210), 'đúng độc lập với tuổi người khác: bậc 1, hẹn 1 ngày', r)
    answer(U, 'age_brother', G.items['age_brother']['model']['es-MX'], now + 600)
    check(row(U)['stage'] == 1, 'mở lại cùng ngày không tăng thêm bậc')

print('Lịch 1, 3, 7 ngày')
for days, item_id, stage, date in ((1, 'age_brother', 2, '2026-12-27'), (4, 'age_friend', 3, '2027-01-03'), (11, 'age_brother', 4, None)):
    with at(START + days * D) as now:
        check(due(U, now) == ['error:age:ser_tener_age'] and not due(U, now - D), f'sau {days} ngày thì đến hạn, trước đó một ngày thì chưa')
        answer(U, item_id, G.items[item_id]['model']['es-MX'], now)
        r = row(U)
        check(r['stage'] == stage and (r['status'] == 'mastered' if date is None else r['due_date'] == date), f'bậc {stage}' + (f', hẹn {date}' if date else ', đã nắm vững'), r)
with at(START + 12 * D) as now:
    answer(U, 'age_self', 'Soy veinte años', now)
    r = row(U)
    check(r['stage'] == 0 and r['status'] == 'learning' and r['occurrences'] == 2 and due(U, now), 'sai lại sau khi nắm vững: quay về bậc đầu')
    check('2 lần' in hub.get_review_queue(U, now=now)['items'][0]['subtitle'], 'lý do ghi số lần nhầm')
check(learner.get_student(U)['level'] == level, 'trình độ không tự đổi')

print('Múi giờ')
U = 2
learner.get_student(U)
late = datetime(2026, 12, 23, 23, 30, tzinfo=timezone(timedelta(hours=7))).timestamp()
with at(late) as now:
    answer(U, 'age_self', 'Soy veinte años', now)
    answer(U, 'age_friend', G.items['age_friend']['model']['es-MX'], now + 60)
    check(row(U)['due_date'] == '2026-12-24', 'tính ngày theo giờ địa phương')
with at(late + H) as now:
    check(due(U, now), 'qua nửa đêm ở cùng nơi thì đến hạn')
U = 3
learner.get_student(U)
with at(late - 6 * H) as now:
    answer(U, 'age_self', 'Soy veinte años', now)
    answer(U, 'age_friend', G.items['age_friend']['model']['es-MX'], now + 60)
with at(late - 5 * H, 840) as now:
    answer(U, 'age_brother', G.items['age_brother']['model']['es-MX'], now)
    check(row(U)['stage'] == 1, 'bay sang nơi đã qua ngày mới sau một giờ không được tăng hai bậc', row(U))
with at(late + 20 * H, -360) as now:
    check(hub.get_review_queue(U, now=now)['ok'], 'về múi giờ sớm hơn vẫn đọc được lịch ôn')
check(clock.parse_offset('420') == 420 and clock.parse_offset('-360') == -360 and clock.parse_offset('9999') is None and clock.parse_offset('abc') is None and clock.parse_offset(None) is None, 'chỉ nhận độ lệch múi giờ hợp lệ')

print('Gửi trùng, thứ tự và dữ liệu lạ')
U = 4
learner.get_student(U)
with at(START) as now:
    a = answer(U, 'order_coffee', 'Quiero una café', now, event_id='practice:offline:1')
    b = answer(U, 'order_coffee', 'Quiero una café', now, event_id='practice:offline:1')
    r = row(U, 'order', 'agreement_gender')
    check(a['saved'] and b['duplicate'] and r['occurrences'] == 1, 'sự kiện ngoại tuyến gửi hai lần chỉ tính một lần', r)
    answer(U, 'age_self', 'Soy veinte años', now + 5)
    answer(U, 'age_any', 'Soy treinta años', now + 6)
    first = hub.get_review_queue(U, now=now + 10)['items'][0]
    check(first['item_id'].startswith('error:age'), 'lỗi lặp lại được ưu tiên trước', first['item_id'])
    n = len(due(U, now + 10))
    hub.record_activity(U, {'event_id': 'practice:bad:1', 'source_module': 'practice', 'activity_type': 'item_answer', 'skill': 'grammar', 'outcome': 'incorrect', 'metadata': {'goal': 'khong_co', 'error_code': 'x', 'context': 'y'}}, now)
    hub.record_activity(U, {'event_id': 'practice:bad:2', 'source_module': 'practice', 'activity_type': 'item_answer', 'skill': 'grammar', 'outcome': 'incorrect', 'metadata': {'goal': 'age', 'error_code': '3sg_s', 'context': 'age_self'}}, now)
    hub.record_activity(U, {'event_id': 'lesson:view:1', 'source_module': 'lesson', 'activity_type': 'lesson_complete', 'skill': 'general', 'target_type': 'lesson', 'target_key': 'es-a1-cafe-001'}, now)
    check(len(due(U, now + 10)) == n, 'mục tiêu lạ, mã lỗi tiếng Anh và việc xem bài không tạo lỗi')
    keep = due(U, now + 10)
    i18n.set_locale('en', 'en', '', 'es-ES')
    again = hub.get_review_queue(U, now=now + 10)['items']
    check([x['item_id'] for x in again if x['item_id'].startswith('error:')] == keep and 'wrong' in again[0]['subtitle'] and again[0]['title'] != 'Nói tuổi', 'đổi giao diện giữ nguyên lịch, chỉ đổi chữ', again[0])
    i18n.set_locale('vi', 'vi', 'vi', 'es-MX')
    check('Quiero' not in json.dumps(hub.recent_events(U, 60000, 50), ensure_ascii=False), 'câu trả lời không nằm trong dữ liệu sự kiện')

print('Điểm theo kỹ năng và kế hoạch')
s = hub.practice_scores(4, 60000, START + 100)
check(set(s) == {'grammar', 'listening', 'reflex', 'spelling'} and s['grammar']['total'] >= 3 and s['listening']['total'] == 0, 'tách ngữ pháp, nghe, phản xạ, chính tả', s)
U = 5
learner.get_student(U)
with at(START) as now:
    p = hub.build_daily_plan(U, now=now)
    links = [t['deep_link'] for t in p['tasks']]
    check(any(x.startswith('/webapp/leccion?id=es-a1-cafe-001') for x in links) and all(x.startswith(('/webapp/leccion', '/webapp/practica', '/webapp/grammar', '/webapp/palabras')) for x in links), 'kế hoạch chỉ gồm phần đang có trong app', links)
    hub.record_activity(U, {'event_id': 'lesson:es-a1-cafe-001:r1:complete', 'source_module': 'lesson', 'source_ref': 'es-a1-cafe-001:r1', 'activity_type': 'lesson_complete', 'skill': 'general', 'target_type': 'lesson', 'target_key': 'es-a1-cafe-001', 'occurred_at': now + 10}, now + 10)
    p = hub.get_daily_plan(U, hub.local_date(now))
    check([t['status'] for t in p['tasks'] if t['task_key'] == 'new:lesson'] == ['completed'], 'hoàn thành bài thì việc trong kế hoạch xong')
    check(hub._next_lesson(U)['lessonId'] == es_content.lessons()[1]['lessonId'], 'bài gợi ý kế tiếp là bài chưa học')
    with learner.LOCK:
        c = hub._conn()
        c.execute("UPDATE learning_plan_tasks SET deep_link='/webapp/exam?exam=ielts' WHERE task_key<>'new:lesson'")
        c.commit()
        c.close()
    check(all('/webapp/exam' not in t['deep_link'] for t in hub.get_daily_plan(U, hub.local_date(now))['tasks']), 'kế hoạch cũ trỏ tới đề thi không còn hiện')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{passed} passed, {failed} failed')
sys.exit(1 if failed else 0)
