#!/usr/bin/env python3
import json
import os
import re
import shutil
import sqlite3
import subprocess
import sys
import tempfile
import time
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='lhub_'))
shutil.copytree(APP / 'bot' / 'system', TMP / 'system', ignore=shutil.ignore_patterns('__pycache__'))
shutil.copytree(APP / 'bot' / 'i18n', TMP / 'i18n')
shutil.copytree(APP / 'bot' / 'content', TMP / 'content')
PRODUCT = json.loads((APP / 'bot' / 'product.json').read_text(encoding='utf-8'))
PRODUCT['features'] = {k: True for k in PRODUCT['features']}
(TMP / 'product.json').write_text(json.dumps(PRODUCT), encoding='utf-8')
sys.path[:0] = [str(TMP), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.environ.setdefault('REVIEW_TZ_OFFSET', '7')

import logging
logging.disable(logging.CRITICAL)
from system import i18n, learner
i18n.set_locale('vi')

DB = TMP / 'test.db'
learner.DB_PATH = DB
U = 1000001
results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


def schema_sql():
    c = sqlite3.connect(DB)
    try:
        return sorted((r[0], r[1] or '') for r in c.execute("SELECT name, sql FROM sqlite_master WHERE name NOT LIKE 'sqlite_%'"))
    finally:
        c.close()


def raw(sql, args=()):
    c = learner.db()
    try:
        r = c.execute(sql, args).fetchall()
        c.commit()
        return [dict(x) for x in r]
    finally:
        c.close()


def reinit():
    from system import teacher_memory, learning_hub, vocab6000
    learner._DB_INITIALIZED = False
    teacher_memory._SCHEMA_READY = False
    learning_hub._SCHEMA_READY = False
    vocab6000._INIT = False
    learner.init_db()
    vocab6000.init_db()


print('\n— Database / migration')
learner.init_db()
from system import learning_hub as hub, vocab6000 as v6, teacher_memory as tm
v6.init_db()
learner.get_student(U)
tables = {r['name'] for r in raw("SELECT name FROM sqlite_master WHERE type='table'")}
NEW = {'learning_activity_events', 'learning_module_state', 'learning_plans', 'learning_plan_tasks', 'learning_plan_settings'}
check(NEW <= tables, 'DB trống: tạo đủ 5 bảng mới của Learning Hub')
check({'learning_events', 'skill_profile', 'students', 'vocab'} <= tables, 'bảng cũ (learning_events, skill_profile, students, vocab) vẫn còn')

now = time.time()
learner.add_vocab(U, 'apple', 'quả táo')
raw('UPDATE vocab SET next_review=? WHERE chat_id=? AND word=?', (now - 3600, U, 'apple'))
raw("INSERT INTO mistakes(chat_id,category,wrong,correct,explanation,created_at) VALUES(?,?,?,?,?,?)", (U, 'grammar', 'he go', 'he goes', 'x', now))
tm.record_skill_evidence(U, None, skill='speaking', outcome='struggled', note='t', source='live', sync_app=False)
for t in NEW:
    raw(f'DROP TABLE {t}')
before = {t: raw(f'SELECT * FROM {t} ORDER BY rowid') for t in ('students', 'vocab', 'mistakes', 'skill_evidence', 'skill_profile', 'learning_events')}
reinit()
after = {t: raw(f'SELECT * FROM {t} ORDER BY rowid') for t in before}
check(NEW <= {r['name'] for r in raw("SELECT name FROM sqlite_master WHERE type='table'")}, 'DB cũ: migration thêm bảng mới thành công')
check(before == after, 'DB cũ: mọi bản ghi cũ (students, vocab, mistakes, skill_evidence, skill_profile, learning_events) giữ nguyên')
s1 = schema_sql()
reinit(); reinit()
check(schema_sql() == s1, 'chạy migration thêm 2 lần: schema giống hệt (không nhân bản bảng/index)')
hub.ensure_schema(); hub.ensure_schema()
check(schema_sql() == s1, 'ensure_schema() gọi nhiều lần không lỗi, không đổi schema')
check(not re.search(r'DROP|ALTER\s+TABLE\s+\w+\s+(RENAME|DROP)|DELETE\s+FROM\s+(students|vocab|v6_|skill_)', hub.SCHEMA, re.I),
      'SCHEMA mới không có lệnh phá hủy (DROP/RENAME/DELETE bảng cũ)')

print('\n— Event ingestion')
E = lambda **k: dict({'event_id': 'grammar:g-a1-be:1001', 'source_module': 'grammar', 'source_ref': 'g-a1-be:1001',
                      'activity_type': 'topic_practice_complete', 'skill': 'grammar', 'target_type': 'grammar_topic',
                      'target_key': 'g-a1-be', 'outcome': 'completed', 'score': 80, 'max_score': 100,
                      'metadata': {'correct_count': 4, 'question_count': 5}, 'occurred_at': int(time.time())}, **k)
r = hub.record_activity(U, E())
check(r['ok'] and r['saved'] and not r['duplicate'], 'payload hợp lệ → lưu thành công')
n0 = raw('SELECT COUNT(*) n FROM learning_activity_events')[0]['n']
r2 = hub.record_activity(U, E())
check(r2['ok'] and r2['duplicate'] and not r2['saved'], 'gửi lại cùng event_id → ok + duplicate')
r3 = hub.record_activity(U, E(event_id='grammar:other-id-1'))
check(r3['duplicate'], 'event_id khác nhưng trùng (source_module, source_ref) → duplicate')
check(raw('SELECT COUNT(*) n FROM learning_activity_events')[0]['n'] == n0 == 1, 'retry/trùng không tăng số bản ghi (vẫn 1)')


def rejects(payload, code, msg):
    try:
        hub.record_activity(U, payload)
        check(False, msg)
    except hub.LearningHubError as e:
        check(e.code == code, f'{msg} → {e.code}')


rejects(E(event_id='x1', source_ref=''), 'invalid_event_id', 'event_id quá ngắn bị từ chối')
rejects(E(event_id='ev-bad-src-1', source_ref='', source_module='hack'), 'invalid_source_module', 'source_module lạ bị từ chối')
rejects(E(event_id='ev-bad-skill-1', source_ref='', skill='cooking'), 'invalid_skill', 'skill lạ bị từ chối')
rejects(E(event_id='ev-bad-out-1', source_ref='', outcome='perfect'), 'invalid_outcome', 'outcome lạ bị từ chối')
rejects(E(event_id='ev-bad-ts-1', source_ref='', occurred_at=int(time.time()) - 90 * 86400), 'invalid_timestamp', 'timestamp quá cũ bị từ chối')
rejects(E(event_id='ev-bad-sc-1', source_ref='', score=120, max_score=100), 'out_of_range', 'score > max_score bị từ chối')
rejects(E(event_id='ev-bad-sc-2', source_ref='', score=5, max_score=None), 'missing_max_score', 'score thiếu thang (max_score) bị từ chối')
rejects(E(event_id='ev-bad-dur-1', source_ref='', duration_seconds=-5), 'out_of_range', 'duration âm bị từ chối')
rejects(E(event_id='ev-bad-num-1', source_ref='', score='abc'), 'invalid_number', 'score không phải số bị từ chối')
rejects(E(event_id='ev-bad-meta-1', source_ref='', metadata=[1, 2]), 'invalid_metadata', 'metadata không phải object bị từ chối')
rejects(E(event_id='ev-bad-meta-2', source_ref='', metadata={k: 'x' * 80 for k in ('title', 'label', 'kind', 'mode', 'domain', 'route', 'step', 'mastery', 'topic_level', 'industry', 'goal', 'error_code', 'context', 'locale', 'support', 'branch', 'verdict', 'timed', 'attempt_no', 'correct', 'total', 'question_count', 'correct_count')}), 'metadata_too_large', 'metadata quá lớn bị từ chối')
r = hub.record_activity(U, E(event_id='ev-meta-strip-1', source_ref='', metadata={'correct_count': 3, 'audio': 'AAAA', 'api_key': 'AIzaXYZ',
                                                                                 'transcript': 'hello', 'token': 't', 'criteria': {'clear': 6.5, 'session_token': 'x'}},
                             chat_id=999, user_id=7))
row = raw("SELECT chat_id, metadata_json FROM learning_activity_events WHERE event_id='ev-meta-strip-1'")[0]
meta = json.loads(row['metadata_json'])
check(row['chat_id'] == U and set(r.get('ignored_fields', [])) == {'chat_id', 'user_id'}, 'client gửi chat_id/user_id giả → bỏ qua, vẫn ghi cho người học cục bộ')
check(meta == {'correct_count': 3, 'criteria': {'clear': 6.5}}, f'metadata chỉ giữ khóa whitelist, bỏ audio/api_key/transcript/token ({meta})')
blob = json.dumps(raw('SELECT * FROM learning_activity_events'))
check('AIza' not in blob and 'AAAA' not in blob and 'hello' not in blob, 'không lưu secret/audio/transcript vào bảng event')
r = hub.record_activity(U, E(event_id='ev-ms-1', source_ref='', occurred_at=int(time.time() * 1000)))
check(abs(raw("SELECT occurred_at t FROM learning_activity_events WHERE event_id='ev-ms-1'")[0]['t'] - time.time()) < 120,
      'occurred_at gửi theo mili giây → tự đổi sang giây')
orig = hub._link_event_to_task
hub._link_event_to_task = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('boom'))
try:
    hub.record_activity(U, E(event_id='ev-rollback-1', source_ref=''))
    check(False, 'lỗi giữa giao dịch phải ném ra')
except RuntimeError:
    check(not raw("SELECT 1 FROM learning_activity_events WHERE event_id='ev-rollback-1'"), 'lỗi giữa giao dịch → rollback, không có bản ghi dở')
finally:
    hub._link_event_to_task = orig

print('\n— Review Center')
raw('INSERT OR REPLACE INTO v6_progress(chat_id,word_id,reviews,next_review,interval_days,updated_at) VALUES(?,?,?,?,?,?)', (U, 'w1', 2, now - 86400 * 2, 1, now))
raw('INSERT OR REPLACE INTO v6_progress(chat_id,word_id,reviews,next_review,interval_days,updated_at) VALUES(?,?,?,?,?,?)', (U, 'w2', 1, now - 60, 1, now))
raw('INSERT OR REPLACE INTO v6_progress(chat_id,word_id,reviews,next_review,interval_days,updated_at) VALUES(?,?,?,?,?,?)', (U, 'w3', 1, now + 86400, 1, now))
hub.save_module_state(U, 'grammar', {'items': [
    {'id': 'g-a1-be', 'title': 'Động từ to be', 'level': 'A1', 'm': 60, 'next': (now - 86400) * 1000, 'last': (now - 3 * 86400) * 1000, 'n': 2},
    {'id': 'g-a2-past', 'title': 'Quá khứ đơn', 'level': 'A2', 'm': 30, 'next': (now + 3 * 86400) * 1000, 'last': now * 1000, 'n': 1},
    {'id': 'BAD ID!', 'm': 10}], 'cfg': {'level': 'A2', 'placed': True}, 'total': 64})
raw("INSERT INTO mistake_patterns(chat_id,pattern_key,label,error_type,occurrences,status,next_review_at,example_wrong,example_correct) "
    "VALUES(?,?,?,?,?,?,?,?,?)", (U, 'th-sound', 'Âm /θ/', 'pronunciation', 4, 'active', now - 100, '', ''))
raw("INSERT INTO lesson_review_queue(chat_id,lesson_id,skill,topic,reason,priority,due_at,status,created_at) VALUES(?,?,?,?,?,?,?,?,?)",
    (U, 0, 'listening', 'x', 'wrong_answer', 50, now - 10, 'due', now - 3600))
srs_before = (raw('SELECT word_id,next_review,interval_days FROM v6_progress ORDER BY word_id'), raw('SELECT word,next_review FROM vocab'),
              raw('SELECT id,next_review_at FROM mistake_patterns'))
q = hub.get_review_queue(U)
ids = [i['item_id'] for i in q['items']]
mods = {i['source_module'] for i in q['items']}
check({'vocab6000', 'grammar', 'review', 'teacher_live', 'lesson'} <= mods, f'gộp item từ nhiều nguồn ({", ".join(sorted(mods))})')
v6i = next(i for i in q['items'] if i['item_id'] == 'vocab6000:due')
check(v6i['count'] == 2, '6000 từ: đếm đúng 2 từ đến hạn (không tính từ chưa tới hạn)')
check('grammar:g-a1-be' in ids and next(i for i in q['items'] if i['item_id'] == 'grammar:g-a2-past')['reason'] == 'weak_area',
      'Ngữ pháp: chủ điểm quá hạn = due, chủ điểm yếu (30%) = weak_area; id sai bị bỏ')
check(len(ids) == len(set(ids)), 'không có item trùng')
LINK_RX = re.compile(r'^(/webapp/(tu6000/#/(review|learn)|grammar(\?topic=[a-z0-9\-]+|#/review)?|practica\?mode=(review|speak|quick)(&(goal|skill)=[a-z_]+)?|leccion\?id=es-[a-z0-9\-]+|vip\?teacher=1)|cmd:/ontap|tile:menu:(speaking|listening|writing|vocab|lesson|grammar|roleplay|quiz))$')
check(all(LINK_RX.match(i['deep_link']) for i in q['items']), 'mọi deep link thuộc danh sách route đã xác minh')
reasons = [i['reason'] for i in q['items']]
first_non_due = next((k for k, r in enumerate(reasons) if r != 'due'), len(reasons))
check(all(r == 'due' for r in reasons[:first_non_due]) and 'due' not in reasons[first_non_due:], 'thứ tự: mọi mục đến hạn đứng trước mục cần cải thiện/đề xuất')
check(q['total_due'] >= 2 + 1 + 1 and q['groups']['due'] >= 3, f"tổng đến hạn = {q['total_due']}, nhóm due/improve/recommended có số liệu")
srs_after = (raw('SELECT word_id,next_review,interval_days FROM v6_progress ORDER BY word_id'), raw('SELECT word,next_review FROM vocab'),
             raw('SELECT id,next_review_at FROM mistake_patterns'))
check(srs_before == srs_after, 'đọc Review Center không đổi lịch SRS/FSRS (v6_progress, vocab, mistake_patterns giữ nguyên)')
bad = list(hub.REVIEW_SOURCES) + [('broken', lambda c, n: 1 / 0)]
q2 = hub.get_review_queue(U, sources=bad)
check(q2['sources']['broken'] == 'error' and 'broken' in q2['errors'] and len(q2['items']) == len(q['items']),
      'một nguồn ném exception → nguồn khác vẫn trả đủ item, lỗi báo đúng nhóm')
check(not hub.get_review_queue(999)['items'], 'người học không có dữ liệu → hàng đợi rỗng (không bịa số)')

print('\n— Study Planner')
p1 = hub.build_daily_plan(U)
p2 = hub.build_daily_plan(U)
check(p1['plan']['id'] == p2['plan']['id'] and [t['id'] for t in p1['tasks']] == [t['id'] for t in p2['tasks']],
      'gọi lại trong ngày → cùng plan, cùng task (idempotent)')
check(raw('SELECT COUNT(*) n FROM learning_plans WHERE chat_id=?', (U,))[0]['n'] == 1, 'một ngày một plan')
keys = [t['task_key'] for t in p1['tasks']]
check(keys[0].startswith('review:') and len(keys) == len(set(keys)) and 3 <= len(keys) <= 4, f'nội dung đến hạn được xếp trước, 3–4 task không trùng ({keys})')
check(all(t['deep_link'] and LINK_RX.match(t['deep_link']) for t in p1['tasks']), 'task có deep link hợp lệ')
for b in hub.PLANNER_MINUTES:
    hub.set_plan_settings(U, {'daily_minutes': b})
    p = hub.build_daily_plan(U)
    used = p['totals']['minutes']
    ok = used <= b + max(2, round(b * 0.1)) and p['totals']['tasks'] <= (3 if b <= 15 else 4 if b <= 30 else 5)
    check(ok, f'budget {b} phút → {used} phút, {p["totals"]["tasks"]} task (trong dung sai, không quá tải)')
hub.set_plan_settings(U, {'daily_minutes': 20})
p = hub.build_daily_plan(U)
t0 = p['tasks'][0]
r = hub.update_task_status(U, t0['id'], 'completed')
check(r['changed'] and r['task']['completed_event_id'] == 'manual', 'người dùng đánh dấu xong → completed (ghi nguồn manual)')
r = hub.update_task_status(U, t0['id'], 'pending')
check(not r['changed'] and r['task']['status'] == 'completed', 'task completed không bị đặt lại về pending')
t1 = p['tasks'][1]
hub.update_task_status(U, t1['id'], 'skipped')
pp = hub.get_daily_plan(U)
check(pp['totals']['completed'] == 1 and pp['totals']['skipped'] == 1, 'skipped không tính là completed')
pr = hub.build_daily_plan(U, force=True)
st = {t['id']: t['status'] for t in pr['tasks']}
check(st.get(t0['id']) == 'completed' and st.get(t1['id']) == 'skipped', 'tạo lại (force) giữ nguyên task completed và skipped')
ks = [t['task_key'] for t in pr['tasks']]
check(len(ks) == len(set(ks)), 'tạo lại không sinh task trùng')
try:
    hub.update_task_status(999, t0['id'], 'skipped')
    check(False, 'không đổi được task của người khác')
except hub.LearningHubError as e:
    check(e.code == 'task_not_found', 'task của người học khác → task_not_found')
U2 = 1000002
learner.get_student(U2)
hub.save_module_state(U2, 'grammar', {'items': [{'id': 'g-b1-pp', 'title': 'Hiện tại hoàn thành', 'level': 'B1', 'm': 70, 'next': (now - 10) * 1000, 'last': (now - 86400) * 1000, 'n': 3}]})
pg = hub.build_daily_plan(U2)
gt = next((t for t in pg['tasks'] if t['task_key'] == 'review:grammar'), None)
check(gt is not None, 'chủ điểm ngữ pháp đến hạn → task "review:grammar"')
r = hub.record_activity(U2, {'event_id': 'grammar:g-b1-pp:review-1', 'source_module': 'grammar', 'activity_type': 'grammar_review_complete',
                             'skill': 'grammar', 'target_type': 'grammar_topic', 'target_key': 'g-b1-pp', 'score': 100, 'max_score': 100})
pg2 = hub.get_daily_plan(U2)
check(r.get('linked_task_id') == gt['id'] and next(t for t in pg2['tasks'] if t['id'] == gt['id'])['status'] == 'completed',
      'event hoàn thành của module → liên kết vào task, task chuyển completed')
U3 = 1000003
learner.get_student(U3)
learner.update_student(U3, goal='Giao tiếp')
p3 = hub.build_daily_plan(U3)
sp = next((t for t in p3['tasks'] if t['deep_link'] == '/webapp/practica?mode=speak'), None)
check(p3['provisional'] and sp is not None, 'chưa có dữ liệu → kế hoạch khởi động tạm thời (có hoạt động theo mục tiêu Giao tiếp)')
check('tạm thời' in p3['plan']['summary'], 'lời giải thích xác định ghi rõ "kế hoạch tạm thời"')
check(not any(t['status'] == 'completed' for t in p3['tasks']), 'mở/tạo kế hoạch không tự đánh dấu hoàn thành')
hub.record_activity(U3, {'event_id': 'practice:u3:speak:1', 'source_module': 'practice', 'activity_type': 'speaking_session_complete', 'skill': 'speaking', 'score': 4, 'max_score': 5, 'occurred_at': time.time() + 1})
hub.build_daily_plan(U3)
check(next(t for t in hub.get_daily_plan(U3)['tasks'] if t['id'] == sp['id'])['status'] == 'completed',
      'làm xong Thử thách nói sau khi lập kế hoạch → task nói completed')
U5, U6 = 1000005, 1000006
for uid, mins in ((U5, 60), (U6, 10)):
    learner.get_student(uid)
    hub.set_plan_settings(uid, {'daily_minutes': mins})
    first = hub.build_daily_plan(uid)
    hub.save_module_state(uid, 'grammar', {'items': [{'id': 'g-a2-past', 'title': 'Quá khứ đơn', 'level': 'A2', 'm': 50, 'next': (now - 60) * 1000, 'last': (now - 86400) * 1000, 'n': 1}]})
    again = hub.build_daily_plan(uid)
    old_ids = {t['id'] for t in first['tasks']}
    if mins == 60:
        check('review:grammar' in again['added'] and old_ids <= {t['id'] for t in again['tasks']} and again['totals']['minutes'] <= 66,
              'kế hoạch 60 phút: mục ngữ pháp mới đến hạn được THÊM vào, task cũ giữ nguyên, vẫn trong dung sai')
    else:
        check(not again['added'] and again['missing_due'] and {t['id'] for t in again['tasks']} == old_ids,
              'kế hoạch 10 phút đã đủ: không tự đổi kế hoạch, trả missing_due để gợi ý "Tạo lại"')
    check(hub.build_daily_plan(uid)['added'] == [], f'gọi lại lần nữa ({mins} phút) không thêm trùng')
src = (APP / 'bot' / 'system' / 'learning_hub.py').read_text(encoding='utf-8')
check(not re.search(r'^\s*(from system import .*\bai\b|import requests|from system\.ai)', src, re.M), 'learning_hub.py không gọi AI/mạng: kế hoạch chạy không cần API key')
check(hub.get_daily_plan(U)['settings']['daily_minutes'] == 20 and raw('SELECT daily_minutes FROM students WHERE chat_id=?', (U,))[0]['daily_minutes'] == 20,
      'cài đặt planner lưu riêng (learning_plan_settings), không ghi đè students.daily_minutes / user_settings.daily_goal')
try:
    hub.set_plan_settings(U, {'daily_minutes': 17})
    check(False, 'daily_minutes lạ phải bị từ chối')
except hub.LearningHubError:
    check(True, 'daily_minutes ngoài 10/15/20/30/45/60 bị từ chối')

print('\n— Overview / báo cáo')
for i in range(3):
    tm.record_skill_evidence(U, None, skill='speaking', outcome='struggled', note='t', source='live', sync_app=False)
ov = hub.get_overview(U)
sk = ov['skills'].get('speaking_fluency')
check(sk and sk['confidence'] == 'low' and sk['score'] is not None and sk['estimated_level'] is None,
      f'kỹ năng có 4 bằng chứng/1 ngày → confidence low, không gán CEFR ({sk and sk["confidence"]})')
check(ov['profile']['assessed_level'] is None and ov['profile']['current_level'] == 'A1', 'assessed_level không lấy từ trình độ tự chọn')
check(ov['profile']['assessments'] and ov['profile']['assessments'][0]['domain'] == 'grammar', 'kết quả kiểm tra ngữ pháp ghi rõ phạm vi (chỉ ngữ pháp)')
check(ov['data_coverage']['grammar'] == 'connected' and ov['activity']['active_days'] >= 1, 'data_coverage + hoạt động 7 ngày có số liệu thật')
check(hub.confidence_for(1, 1) == 'insufficient' and hub.confidence_for(9, 4) == 'high' and hub.confidence_for(5, 2) == 'medium', 'quy tắc confidence đúng ngưỡng')
rp = hub.get_report(U, 30)
check(rp['days'] == 30 and 'plans' in rp and rp['progress'] == [], 'báo cáo tháng: không có 2 mốc evidence cùng thang → không tuyên bố tiến bộ')
check(hub.get_report(U, 7)['activity']['tracked_minutes'] == 0, 'không có dữ liệu thời lượng thật → không suy ra thời gian học')

print('\n— Sao lưu / khôi phục')
counts = {t: raw(f'SELECT COUNT(*) n FROM {t}')[0]['n'] for t in NEW}
bk = TMP / 'backup.db'
src_c = learner.db(); dst = sqlite3.connect(bk); src_c.backup(dst); dst.close(); src_c.close()
learner.DB_PATH = TMP / 'restored.db'
src_c = sqlite3.connect(bk); dst = learner.db(); src_c.backup(dst); dst.commit(); dst.close(); src_c.close()
reinit()
check({t: raw(f'SELECT COUNT(*) n FROM {t}')[0]['n'] for t in NEW} == counts and all(counts.values()) is not None,
      f'sao lưu → khôi phục (+migration lại) giữ nguyên event/plan/task/settings ({counts})')
learner.DB_PATH = DB

print('\n— WebApp: LearningEvents + grammar.js')
js = r"""
const vm = require('vm'); const fs = require('fs');
const store = {}; const calls = []; let mode = 'ok';
const ctx = { console, setTimeout: (f) => 0, JSON, Date, Math, Object, Array, Set, Map, Promise, Number, String, isFinite,
  localStorage: { getItem: (k) => (k in store ? store[k] : null), setItem: (k, v) => { store[k] = String(v); }, removeItem: (k) => { delete store[k]; } },
  fetch: async (url, init) => { calls.push({ url, body: JSON.parse(init.body) }); if (mode === 'offline') throw new Error('net');
    const st = mode === 'bad' ? 400 : mode === 'err' ? 500 : 200; return { status: st, json: async () => ({ ok: st === 200, duplicate: calls.length > 1 }) }; } };
ctx.window = ctx; vm.createContext(ctx);
vm.runInContext(fs.readFileSync('bot/webapp/learning_events.js', 'utf8'), ctx);
const LE = ctx.LearningEvents; const out = {};
(async () => {
  const ev = { event_id: 'grammar:g-a1-be:123', source_module: 'grammar', source_ref: 'g-a1-be:123', activity_type: 'topic_practice_complete', skill: 'grammar', score: 80, max_score: 100, occurred_at: 1796600000000 };
  LE.record(ev); await LE.flush();
  out.once = calls.length === 1 && LE.pending() === 0 && calls[0].body.occurred_at === 1796600000;
  calls.length = 0; mode = 'offline';
  LE.record(Object.assign({}, ev, { event_id: 'grammar:g-a1-be:124', source_ref: 'g-a1-be:124' })); await LE.flush();
  out.pending = LE.pending() === 1;
  LE.record(Object.assign({}, ev, { event_id: 'grammar:g-a1-be:124', source_ref: 'g-a1-be:124' })); await LE.flush();
  out.noDupQueue = LE.pending() === 1;
  mode = 'ok'; calls.length = 0; await LE.flush();
  out.retrySameId = calls.length === 1 && calls[0].body.event_id === 'grammar:g-a1-be:124' && LE.pending() === 0;
  mode = 'bad'; LE.record(Object.assign({}, ev, { event_id: 'grammar:bad-payload-1', source_ref: 'x1' })); await LE.flush();
  out.drop400 = LE.pending() === 0;
  mode = 'err'; LE.record(Object.assign({}, ev, { event_id: 'grammar:retry-max-1', source_ref: 'x2' }));
  for (let i = 0; i < 10; i++) await LE.flush();
  out.maxAttempts = LE.pending() === 0;
  out.invalid = LE.record({ foo: 1 }).ok === false;
  console.log(JSON.stringify(out));
})();
"""
o = subprocess.run(['node', '-e', js], cwd=APP, capture_output=True, text=True, timeout=60)
res = json.loads(o.stdout.strip().splitlines()[-1]) if o.returncode == 0 and o.stdout.strip() else {}
if o.returncode:
    print(o.stderr)
check(res.get('once'), 'LearningEvents.record: gửi đúng một lần, xong thì hết hàng chờ, occurred_at đổi sang giây')
check(res.get('pending') and res.get('noDupQueue'), 'offline: event nằm trong hàng chờ (không nhân đôi khi gọi lại)')
check(res.get('retrySameId'), 'có mạng lại: gửi lại với đúng event_id cũ')
check(res.get('drop400') and res.get('maxAttempts') and res.get('invalid'), '400 → bỏ; lỗi 500 → dừng sau tối đa 8 lần; payload sai → không gửi')
g = (APP / 'bot' / 'webapp' / 'grammar.js').read_text(encoding='utf-8')
fin = g[g.index('Object.entries(score).forEach'):]
check(fin.index('saveTopic(id') < fin.index('LearningEvents.record'), 'grammar.js: gửi event SAU khi lưu vz_grammar_progress_v1')
blob = '\n'.join(p.read_text(encoding='utf-8') for p in (APP / 'bot' / 'system').glob('learning_hub*.py'))
check(not re.search(r'ielts|exam_|thpt|/webapp/exam|\bsat\b', blob, re.I), 'Learning Hub không còn nguồn, liên kết hay loại hoạt động đề thi cũ')
rejects(E(event_id='ev-old-exam-1', source_ref='', source_module='exam_ielts'), 'invalid_source_module', 'sự kiện đề thi cũ bị từ chối')
for page in ('grammar.html', 'practica.html', 'leccion.html'):
    h = (APP / 'bot' / 'webapp' / page).read_text(encoding='utf-8')
    check('<script src="learning_events.js"></script>' in h, f'{page} nạp learning_events.js')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
