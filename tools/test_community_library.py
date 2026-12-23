#!/usr/bin/env python3
import asyncio
import base64
import json
import re
import os
import shutil
import subprocess
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='community_'))
sys.dont_write_bytecode = True
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))

import logging
logging.disable(logging.CRITICAL)
from system import config, learner

learner.DB_PATH = TMP / 'test.db'
learner._DB_INITIALIZED = False
config.GEMINI_KEYS = []
learner.init_db()

from system import community_library as cl, community_web as cw, vocab6000_l10n as l10n

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


class Req:
    def __init__(self, body=None, query=None):
        self._b = body
        self.query = query or {}
        self.content_length = len(json.dumps(body)) if body is not None else None

    async def json(self):
        return self._b if self._b is not None else {}


def call(handler, body=None, query=None):
    r = asyncio.run(handler(Req(body, query)))
    body = r.body if isinstance(r.body, str) else r.body.decode('utf-8')
    return r.status, json.loads(body)


def row(ref):
    c = learner.db()
    try:
        r = c.execute('SELECT * FROM community_items WHERE local_ref=?', (ref,)).fetchone()
        return dict(r) if r else None
    finally:
        c.close()


def lesson(title='Ordering coffee at a busy cafe', extra=''):
    return {
        'title': title, 'level': 'A2', 'category': 'daily', 'situation': 'Ordering a drink',
        'introduction_en': f'Today you will learn how to order coffee politely at a busy cafe {extra}.',
        'introduction_vi': 'Hôm nay bạn học cách gọi cà phê lịch sự ở quán đông khách.',
        'vocabulary': [{'word': w, 'meaning_vi': f'nghĩa của {w}', 'example': f'Could I have a {w} please, with some milk on the side?'} for w in ('latte', 'receipt', 'takeaway', 'counter')],
        'situations': [{'title': 'At the counter', 'context_vi': 'Bạn đứng ở quầy và gọi món.', 'context_en': 'You stand at the counter.',
                        'dialogue': [{'speaker': 'Barista', 'text': 'Hi there, what can I get for you today?'}, {'speaker': 'Guest', 'text': 'I would like a large latte to take away, please.'}]}],
        'grammar_point': {'title': 'Would like', 'explanation_vi': 'Dùng "would like" để gọi món lịch sự.', 'examples': ['I would like a latte.']},
        'study_guide_vi': {'intro': 'Nghe hội thoại trước.', 'steps': ['Đọc từ mới.', 'Luyện nói theo.']},
        'quiz': [{'question': 'Which is more polite?', 'options': ['I want coffee.', 'I would like a coffee, please.'], 'answer': 'B', 'explanation_vi': 'Câu B lịch sự hơn.'}],
        'image_path': '/data/lesson_assets/9/lesson.jpg', 'audio_timeline': {'x': 1}, 'user_answers': ['A'], 'score': 80, 'feedback': 'Good job Minh',
        'voice_profile': {'male_voice_id': 'Puck'}, 'support_lang': 'vi', '_cache': 1,
    }


print('== Route và tiện ích ==')
app = types.SimpleNamespace(router=types.SimpleNamespace(routes=[]))
app.router.add_get = lambda p, h: app.router.routes.append(('GET', p, h))
app.router.add_post = lambda p, h: app.router.routes.append(('POST', p, h))
cw.add_routes(app)
paths = {(m, p) for m, p, _ in app.router.routes}
for m, p in [('GET', '/api/community/state'), ('GET', '/api/community/outbox'), ('POST', '/api/community/outbox/result'),
             ('GET', '/api/community/audio_outbox'), ('POST', '/api/community/audio_outbox/result'),
             ('POST', '/api/community/enqueue'), ('POST', '/api/community/retry'), ('POST', '/api/community/downloaded'), ('GET', '/api/community/items'),
             ('POST', '/api/community/check'), ('POST', '/api/community/vocab/import')]:
    check((m, p) in paths, f'route {m} {p}')
check(('POST', '/api/community/consent') not in paths and ('POST', '/api/community/localize') not in paths, 'không còn API hỏi đồng ý và API dịch bài sang ngôn ngữ khác')
c = learner.db()
cols = {r[1] for r in c.execute('PRAGMA table_info(shared_lessons)').fetchall()}
tables = {r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
c.close()
check({'cloud_master_id', 'cloud_sync_status', 'content_version', 'library_locale', 'asset_manifest_version'} <= cols, 'shared_lessons có thêm cột đồng bộ cộng đồng (migration không xóa cột cũ)')
check({'community_items', 'community_meta'} <= tables, 'bảng community_items / community_meta được tạo')
learner._DB_INITIALIZED = False
learner.init_db()
check(True, 'init_db chạy lại an toàn (migration idempotent)')

print('== Tách nội dung học / phần giải thích, quyền riêng tư ==')
doc = cl.strip_personal(lesson())
check(not ({'image_path', 'audio_timeline', 'user_answers', 'score', 'feedback', 'voice_profile', 'support_lang', '_cache'} & set(doc)),
      'strip_personal bỏ đường dẫn ảnh/audio, câu trả lời, điểm, nhận xét, voice profile, khóa nội bộ')
sp = cl.support_paths(doc)
check('introduction_vi' in sp and 'vocabulary.0.meaning_vi' in sp and 'study_guide_vi.steps.1' in sp and 'quiz.0.explanation_vi' in sp,
      f'support_paths lấy mọi chuỗi giải thích, kể cả object study_guide_vi ({len(sp)} chuỗi)')
check(not any(k.endswith(('introduction_en', 'example', 'text', 'question')) for k in sp), 'support_paths không đụng nội dung tiếng Anh cần học')
eng = cl.learning_text(doc)
check('would like a large latte' in eng and 'Hôm nay' not in eng, 'learning_text chỉ gồm nội dung tiếng Anh')
check(cl.private_hits('mail me at minh.nguyen@gmail.com') == ['email'] and cl.private_hits('write to anna@example.com') == [],
      'private_hits: bắt email thật, bỏ qua email ví dụ @example.com')
check(cl.private_hits('key AIza' + 'x' * 30) == ['api_key'] and cl.private_hits('sk-' + 'a' * 24) == ['api_key'], 'private_hits: bắt API key Gemini / OpenAI')
check(cl.private_hits('Hello Minh, good job', names=['Minh']) == ['personal_reference'] and cl.private_hits('Hello Minh', names=['Mi']) == [],
      'private_hits: bắt tên người học, bỏ qua tên quá ngắn')
check(cl.content_hash({'b': 1, 'a': [1, 2]}) == cl.content_hash({'a': [1, 2], 'b': 1}), 'content_hash ổn định theo thứ tự khóa')

print('== master_payload ==')
pl, why = cl.master_payload('lesson', lesson(), 'a2', 'vi')
check(pl and why == '' and pl['cefr'] == 'A2' and pl['source_support_lang'] == 'vi' and pl['learning_lang'] == 'es' and 'score' not in pl['source_content'],
      'bài hợp lệ → payload master (CEFR chuẩn hóa, support_lang, learning_lang=es, đã lọc dữ liệu cá nhân)')
check(cl.master_payload('lesson', lesson(), 'Z9', 'vi')[1] == 'cefr' and cl.master_payload('exam', lesson(), 'A1', 'vi')[1] == 'cefr',
      'CEFR sai hoặc IELTS/SAT ở A1 → không đủ điều kiện')
check(cl.master_payload('lesson', lesson(), 'A2', 'xx-zz')[1] == 'support_lang' and cl.master_payload('chat', lesson(), 'A2', 'vi')[1] == 'content_type',
      'ngôn ngữ giải thích hoặc loại nội dung không hỗ trợ → từ chối')
check(cl.master_payload('lesson', {'title': 'Hi', 'introduction_en': 'Hello there.'}, 'A1', 'vi')[1] == 'too_short', 'bài quá ngắn → too_short')
no_intro = lesson()
no_intro.pop('introduction_en'); no_intro.pop('introduction_vi')
no_intro['situation_context'] = 'You are ordering a drink at the counter.'
pl_ni, why_ni = cl.master_payload('lesson', no_intro, 'A2', 'vi')
check(pl_ni and why_ni == '' and pl_ni['summary'] == 'You are ordering a drink at the counter.' and pl_ni['quality_score'] >= cl.MIN_QUALITY,
      'bài VIP mới không còn phần giới thiệu: vẫn đủ điều kiện, mô tả lấy từ bối cảnh tình huống')
leak = lesson()
leak['introduction_vi'] = 'Liên hệ minh.nguyen@gmail.com để hỏi bài.'
leak['situations'][0]['dialogue'][0]['text'] = 'Please email ranger.station@nationalpark.gov or info@example.com today.'
pl_mail, why_mail = cl.master_payload('lesson', leak, 'A2', 'vi')
blob_mail = json.dumps(pl_mail, ensure_ascii=False) if pl_mail else ''
check(pl_mail and why_mail == '' and 'gmail.com' not in blob_mail and 'nationalpark.gov' not in blob_mail and 'contact@example.com' in blob_mail and 'info@example.com' in blob_mail,
      'email trong bài được thay bằng email mẫu (giữ email @example.com), bài vẫn chia sẻ được')
check(cl.master_payload('lesson', lesson(), 'A2', 'vi', names=['Barista'])[1] == 'private:personal_reference', 'bài chứa tên người học → không chia sẻ')
big = lesson()
big['vocabulary'] = [{'word': f'w{i}', 'meaning_vi': 'x' * 400, 'example': 'An example sentence for the word.'} for i in range(800)]
check(cl.master_payload('lesson', big, 'A2', 'vi')[1] == 'too_large', 'bài vượt kích thước → too_large')

print('== Simhash Python = Worker JS ==')
texts = ['I would like a large latte to take away please', 'Could you tell me the way to the station', '', 'one']
node = r'''import { simhash, hamming, canonical } from %s;
const t = JSON.parse(process.argv[1]);
console.log(JSON.stringify({ s: t.map(simhash), h: hamming(simhash(t[0]), simhash(t[1])), c: canonical({ b: 1, a: [1, 'é'] }) }));''' % json.dumps((APP / 'tools' / 'community-library-worker' / 'src' / 'util.js').as_uri())
try:
    out = json.loads(subprocess.run(['node', '--input-type=module', '-e', node, json.dumps(texts)], capture_output=True, text=True, timeout=60).stdout)
    check(out['s'] == [cl.simhash(t) for t in texts], 'simhash 64-bit giống hệt giữa Python và Worker')
    check(out['h'] == cl.hamming(cl.simhash(texts[0]), cl.simhash(texts[1])), 'hamming giống nhau')
    check(out['c'] == cl.canonical({'b': 1, 'a': [1, 'é']}), 'canonical JSON giống nhau (hash nội dung khớp server)')
except Exception as exc:
    check(False, f'không chạy được node để so simhash: {exc}')
a = cl.simhash('I would like a large latte to take away please')
b = cl.simhash('I would like a large latte to take away, please!')
check(cl.hamming(a, b) <= 3 and cl.hamming(a, cl.simhash('The weather in London is cold and rainy in winter')) > 3, 'simhash: câu gần giống → khoảng cách nhỏ; câu khác → lớn')

print('== Luôn chia sẻ (không hỏi đồng ý), hàng chờ local-first ==')
check(cl.consent() == 'granted' and not hasattr(cl, 'set_consent'), 'luôn chia sẻ: không còn bước hỏi/tắt chia sẻ')
c = learner.db()
c.execute("INSERT INTO community_items(local_ref,kind,content_type,cefr,support_lang,title,content_hash,payload_json,origin,cloud_sync_status,created_at,updated_at) VALUES('vip:old_local','master','lesson','A2','vi','Old','h-old','{}','created','local_only',1,1)")
c.execute("DELETE FROM community_meta WHERE key='always_share_v1'")
c.commit()
c.close()
cl._SCHEMA_READY = False
check(row('vip:old_local') is not None and cl.get_meta('always_share_v1') == '1' and row('vip:old_local')['cloud_sync_status'] == 'sync_pending',
      'bài cũ "Chỉ trên máy" (do trước đây chưa đồng ý) tự chuyển sang chờ đồng bộ một lần')
c = learner.db()
c.execute("DELETE FROM community_items WHERE local_ref='vip:old_local'")
c.commit()
c.close()
r1 = cl.offer('vip:job1', 'lesson', lesson(), 'A2', 'vi')
check(r1['ok'] and r1['status'] == 'sync_pending' and [x['local_ref'] for x in cl.due()] == ['vip:job1'], 'bài AI mới vào thẳng hàng chờ đồng bộ')
r_bad = cl.offer('vip:job_bad', 'lesson', {'title': 'Hi'}, 'A2', 'vi')
check(not r_bad['ok'] and row('vip:job_bad')['cloud_sync_status'] == 'not_eligible', 'bài không đủ điều kiện → not_eligible, không gửi')
r2 = cl.offer('vip:job2', 'lesson', lesson('Paying the bill at a restaurant', 'and then pay the bill'), 'B1', 'vi')
check(r2['status'] == 'sync_pending' and len(cl.due()) == 2, 'bài thứ hai cũng vào hàng chờ')
check(cl.offer('vip:job2', 'lesson', lesson(), 'B1', 'vi')['id'] == r2['id'], 'gửi lại cùng local_ref không tạo bản trùng')
fr = cl.offer('vip:job_fr', 'lesson', lesson('Commander un café à Paris', 'in Paris'), 'A2', 'fr')
check(fr['ok'] and row('vip:job_fr')['support_lang'] == 'fr' and json.loads(row('vip:job_fr')['payload_json'])['source_support_lang'] == 'fr',
      'bài tạo bằng tiếng Pháp được gắn nhãn fr (vào thư viện tiếng Pháp, không dịch)')
c = learner.db()
c.execute("DELETE FROM community_items WHERE local_ref='vip:job_fr'")
c.commit()
c.close()

print('== Tên mặc định "Bạn"/"You" không làm bài thành Riêng tư ==')
learner.set_user_identity(1, display_name='Bạn')
learner.set_user_identity(2, display_name='You')
check('Bạn' not in cl.names_to_hide() and 'You' not in cl.names_to_hide() and {'bạn', 'you', 'あなた', 'kamu'} <= cl.placeholder_names(),
      'tên mặc định theo ngôn ngữ giao diện (Bạn, You, あなた…) không bị coi là tên người học')
greet = lesson('Asking for directions at the bus shelter', 'near the bus shelter')
greet['introduction_vi'] = 'Chào bạn! Sau bài học này, bạn sẽ tự tin hỏi đường.'
greet['personal_plan'] = {'objective': 'Ôn từ hay sai', 'recall_items': ['receipt']}
r_g = cl.offer('vip:greet', 'lesson', greet, 'A1', 'vi')
check(r_g['ok'] and 'personal_plan' not in row('vip:greet')['payload_json'], 'bài "Chào bạn!" chia sẻ được, kế hoạch cá nhân (personal_plan) bị bỏ')
learner.set_user_identity(3, display_name='Trungkien')
greet2 = dict(greet, title='Hello Trungkien at the bus shelter')
check(cl.offer('vip:greet2', 'lesson', greet2, 'A1', 'vi')['status'] == 'not_eligible', 'tên thật của người học trong bài vẫn bị chặn')
c = learner.db()
c.execute("DELETE FROM community_items WHERE local_ref IN ('vip:greet','vip:greet2')")
c.execute("UPDATE users SET display_name=NULL")
c.commit()
c.close()

print('== Kiểm tra lại bài "Riêng tư" ==')
named = lesson('Meeting Barista Tom at the cafe', 'with Tom')
old_learner = cl.names_to_hide
cl.names_to_hide = lambda: ['Barista']
r_n = cl.offer('vip:named2', 'lesson', named, 'A2', 'vi')
check(r_n['status'] == 'not_eligible' and 'personal_reference' in row('vip:named2')['last_error'], 'bài có tên người học → not_eligible, lưu lý do')
cl.names_to_hide = lambda: []
r_n2 = cl.offer('vip:named2', 'lesson', named, 'A2', 'vi')
check(r_n2['ok'] and row('vip:named2')['cloud_sync_status'] == 'sync_pending' and not row('vip:named2')['last_error'], 'Kiểm tra lại khi bài đã hợp lệ → vào hàng chờ, không còn lý do cũ')
cl.names_to_hide = old_learner
cl.mark_not_eligible('vip:named2', 'lesson', 'too_short')
check(row('vip:named2')['cloud_sync_status'] == 'sync_pending', 'mark_not_eligible không ghi đè mục đang chờ đồng bộ')
c = learner.db()
c.execute("DELETE FROM community_items WHERE local_ref='vip:named2'")
c.commit()
c.close()

print('== Kết quả đồng bộ, backoff, không retry vô hạn ==')
now = 1_800_000_000.0
item = row('vip:job1')
out = cl.record_result(item['id'], {'ok': True, 'master_lesson_id': 'master_a2_daily_000001', 'content_version': 1}, now)
check(out['cloud_sync_status'] == 'published' and out['cloud_master_id'] == 'master_a2_daily_000001', 'publish ok → published + lưu master_lesson_id')
twin = cl.enqueue('practice:twin', dict(cl.master_payload('lesson', lesson(), 'A2', 'vi')[0]))
check(twin['cloud_sync_status'] == 'duplicate' and twin['cloud_master_id'] == 'master_a2_daily_000001', 'nội dung trùng hash bài đã publish → dùng lại master, không gửi lại')
j2 = row('vip:job2')['id']
out = cl.record_result(j2, {'ok': False, 'error': 'network_error'}, now)
check(out['cloud_sync_status'] == 'sync_pending' and out['next_retry_at'] == now + 60 and cl.due(now=now) == [], 'lỗi mạng → thử lại sau 60 giây (backoff), chưa đến hạn')
for i in range(cl.MAX_ATTEMPTS - 1):
    out = cl.record_result(j2, {'ok': False, 'error': 'internal'}, now)
check(out['cloud_sync_status'] == 'failed' and out['attempts'] == cl.MAX_ATTEMPTS, f'sau {cl.MAX_ATTEMPTS} lần lỗi → failed, dừng thử lại')
check(cl.retry('vip:job2')['attempts'] == 0, 'người dùng bấm Đồng bộ lại → đặt lại số lần thử')
check(cl.retry('vip:not_here') is None, 'đồng bộ lại mục không tồn tại → None')
check(cl.record_result(j2, {'ok': False, 'error': 'rate_limited'}, now)['next_retry_at'] == now + 3600, 'rate_limited → chờ 1 giờ')
check(cl.record_result(j2, {'ok': False, 'error': 'daily_limit'}, now)['next_retry_at'] > now, 'daily_limit → chờ sang ngày mới (UTC)')
check(cl.record_result(j2, {'ok': False, 'error': 'paused'}, now)['next_retry_at'] == now + 6 * 3600, 'thư viện tạm dừng → chờ 6 giờ')
q = cl.record_result(j2, {'ok': False, 'error': 'level_quota_full'}, now)
check(q['cloud_sync_status'] == 'quota_full' and q['next_retry_at'] == 0 and cl.due(now=now + 10 ** 7) == [], 'hết quota → quota_full, KHÔNG thử lại')
r3 = cl.offer('vip:job3', 'lesson', lesson('Booking a hotel room by phone', 'when you call a hotel'), 'B1', 'vi')
rej = cl.record_result(r3['id'], {'ok': False, 'error': 'invalid_content', 'reason': 'quality'}, now)
check(rej['cloud_sync_status'] == 'rejected' and 'quality' in rej['last_error'], 'server từ chối nội dung → rejected, không thử lại')
r4 = cl.offer('vip:job4', 'lesson', lesson('Buying a train ticket', 'at the station ticket office'), 'B1', 'vi')
check(cl.record_result(r4['id'], {'ok': False, 'error': 'duplicate', 'master_lesson_id': 'master_b1_daily_000002'})['cloud_sync_status'] == 'duplicate',
      'server báo trùng → duplicate (đã có trong thư viện)')
summ = cl.summary()
check(summ.get('published') == 1 and summ.get('not_eligible') == 1, f'summary đếm theo trạng thái ({summ})')

print('== Bài kho chung (shared_lessons) ==')
c = learner.db()
c.execute("INSERT INTO shared_lessons(id,level,title,content_json,content_hash,status,created_at,published_at) VALUES(77,'A2','Ordering coffee',?,'h77','published',1,1)",
          (json.dumps(lesson('Ordering coffee in the morning', 'before work')),))
c.commit()
c.close()
res = cl.offer_shared_lesson(learner.get_shared_lesson(77))
sh = learner.get_shared_lesson(77)
check(res['ok'] and sh.get('cloud_sync_status') == 'sync_pending', 'bài kho chung được đưa vào hàng chờ và ghi trạng thái vào shared_lessons')
cl.record_result(row('shared:77')['id'], {'ok': True, 'master_lesson_id': 'master_a2_daily_000009'})
check(learner.get_shared_lesson(77).get('cloud_master_id') == 'master_a2_daily_000009', 'publish xong → shared_lessons.cloud_master_id được cập nhật')

print('== Bài luyện tập ==')
quiz = {'id': 'q1', 'title': 'Daily routines quiz', 'questions': [{'question': f'Question {i}: which verb fits the daily routine sentence here?', 'options': ['go', 'goes', 'going'], 'answer': 'B',
                                                                   'explanation': 'Ngôi thứ ba số ít thêm -es.'} for i in range(6)], 'user_answers': ['A'] * 6, 'score': 3}
dq = cl.practice_doc('quiz', quiz)
check(all('explanation_vi' in x and 'explanation' not in x for x in dq['questions']) and 'user_answers' not in dq and 'score' not in dq,
      'quiz: giải thích thành explanation_vi (để bản địa hóa), không mang câu trả lời/điểm của người học')
wr = {'id': 'w1', 'title': 'Email to a friend', 'prompt_en': 'Write an email to a friend about your last holiday by the sea, with at least three details.',
      'prompt_vi': 'Viết email kể về kỳ nghỉ.', 'requirements': ['Use the past simple for finished actions', 'Write between 80 and 100 words', 'Finish with a friendly question'],
      'grammar_focus': 'past simple', 'essay': 'My name is Minh and I live at 12 Le Loi', 'feedback': 'ok'}
dw = cl.practice_doc('writing', wr)
check('essay' not in dw and 'feedback' not in dw and dw['prompt_en'].startswith('Write an email'), 'writing: chỉ chia sẻ đề bài AI, không gửi bài viết và nhận xét của người học')
res = cl.offer_practice('writing', wr, 'B1', 'vi')
check(res['ok'] and row('practice:writing:w1')['content_type'] == 'writing', 'offer_practice writing vào hàng chờ')
check(cl.offer_practice('quiz', quiz, 'A2', 'vi')['ok'], 'offer_practice quiz vào hàng chờ')

print('== Từ vựng 6000 ==')
n = cl.offer_vocab('ja', 3, {'w1': {'meaning': 'りんご', 'example': 'I eat an apple.'}, 't:temp': {'meaning': 'x'}, 'w2': {'meaning': ''}, 'w3': {'meaning': 'a@gmail.com'}})
check(n == 1 and row('vocab:ja:w1:3')['kind'] == 'vocab', 'offer_vocab: chỉ từ có nghĩa hợp lệ, bỏ từ tạm và dữ liệu cá nhân')
ids = list(l10n.v6.index())[:2] if hasattr(l10n, 'v6') else []
if ids:
    ver = l10n.version()
    got = l10n.import_entries('ja', {ids[0]: {'version': ver, 'content': {'meaning': 'テスト', 'other': ['試験'], 'example': 'This is a test.'}},
                                     ids[1]: {'version': 'old', 'content': {'meaning': '古い'}}, 'not_a_word': {'version': ver, 'content': {'meaning': 'x'}}})
    check(got == 1, 'import_entries: chỉ nhận từ có trong danh sách 6000 và đúng phiên bản')
    try:
        l10n.import_entries('xx-yy', {})
        check(False, 'import_entries từ chối ngôn ngữ không hỗ trợ')
    except ValueError:
        check(True, 'import_entries từ chối ngôn ngữ không hỗ trợ')

print('== Luyện nghe: thư viện theo ngôn ngữ, bài nghe + audio lên cộng đồng ==')
TR = ' '.join(['Good morning everyone, this is the city tour bus and we leave at nine from the main square near the old clock tower.'] * 3)
QS = [{'question': f'Question {i} about the tour?', 'options': ['At nine', 'At ten', 'At noon', 'At one'], 'answer': 'A', 'explanation': 'Người nói nói chín giờ.'} for i in range(4)]
VOC = [{'word': 'tour', 'meaning': 'chuyến tham quan'}]
lv_vi, created = learner.create_listening_lesson('A2', 'City tour', 'travel', 'On a bus', TR, QS, VOC, '', 'Kore', 42.0, support_lang='vi')
lv_ja, _ = learner.create_listening_lesson('A2', 'City tour JA', 'travel', 'On a bus', TR + ' Thanks.', QS, VOC, '', 'Kore', 42.0, support_lang='ja')
old, _ = learner.create_listening_lesson('A2', 'Old lesson', 'travel', 'On a bus', TR + ' Bye.', QS, VOC)
check(created and lv_vi['support_lang'] == 'vi' and lv_ja['support_lang'] == 'ja' and old['support_lang'] == '', 'bài nghe lưu nhãn ngôn ngữ giải thích')
check(learner.assign_listening_support('vi') == 1 and learner.get_listening_lesson(old['id'])['support_lang'] == 'vi', 'bài nghe cũ chưa có nhãn được gán ngôn ngữ hiện tại (một lần)')
seen_vi = {learner.claim_unseen_listening_lesson(990, 'A2', 'vi')['id'] for _ in range(6)}
check(seen_vi <= {lv_vi['id'], old['id']} and learner.claim_unseen_listening_lesson(990, 'A2', 'ja')['id'] == lv_ja['id'],
      'bài chưa nghe trên máy chỉ lấy đúng ngôn ngữ (vi không lấy bài ja)')
check(learner.find_similar_listening_lesson('A2', 'City tour JA', 'travel', 'On a bus', TR + ' Thanks.', QS, VOC, support_lang='vi')['id'] != lv_ja['id'],
      'kiểm tra trùng chỉ so với bài cùng ngôn ngữ')
mp3 = b'ID3' + bytes(4000)
apath = TMP / 'listen_vi.mp3'
apath.write_bytes(mp3)
learner.update_listening_lesson_audio(lv_vi['id'], str(apath), 'Kore', 42.0)
res = cl.offer_practice('listening', dict(lv_vi, questions=QS, vocabulary=VOC, id=f"L{lv_vi['id']}"), 'A2', 'vi')
ref = f"practice:listening:L{lv_vi['id']}"
check(res['ok'] and row(ref)['content_type'] == 'listening' and row(ref)['cloud_sync_status'] == 'sync_pending', 'bài nghe AI vào hàng chờ đưa lên cộng đồng')
check(cl.audio_due() == [], 'chưa có master trên cộng đồng → chưa gửi audio')
cl.record_result(row(ref)['id'], {'ok': True, 'master_lesson_id': 'master_a2_listening_000010'})
check(learner.get_listening_lesson(lv_vi['id'])['cloud_master_id'] == 'master_a2_listening_000010' and learner.listening_cloud_ids('vi') == ['master_a2_listening_000010'] and learner.listening_cloud_ids('ja') == [],
      'publish xong → bài nghe trên máy nhớ id cộng đồng (để không lấy lại bài đã luyện), tách theo ngôn ngữ')
due_a = cl.audio_due()
check(len(due_a) == 1 and due_a[0]['master_id'] == 'master_a2_listening_000010' and due_a[0]['locale'] == 'vi' and due_a[0]['mime'] == 'audio/mpeg'
      and base64.b64decode(due_a[0]['data']) == mp3 and len(due_a[0]['script_hash']) == 64 and due_a[0]['duration_ms'] == 42000,
      'audio bài nghe (mp3) vào hàng chờ gửi lên thư viện của đúng ngôn ngữ')
au = cl.record_audio_result(due_a[0]['id'], {'ok': False, 'error': 'network_error'}, 1_800_000_000.0)
check(au['audio_status'] == '' and au['audio_next_retry'] == 1_800_000_060.0 and cl.audio_due(now=1_800_000_000.0) == [], 'lỗi mạng khi gửi audio → thử lại sau (backoff)')
for _ in range(8):
    au = cl.record_audio_result(due_a[0]['id'], {'ok': False, 'error': 'rate_limited'}, 1_900_000_000.0)
check(au['audio_status'] == '' and au['audio_next_retry'] == 1_900_003_600.0, 'máy chủ giới hạn tốc độ → hẹn gửi lại sau 1 giờ, không bao giờ bị đánh dấu thất bại')
au = cl.record_audio_result(due_a[0]['id'], {'ok': False, 'error': 'pending_review'}, 1_900_000_000.0)
check(au['audio_status'] == '' and au['audio_next_retry'] > 1_900_000_000.0, 'bài đang chờ duyệt → thử lại sau, không từ chối vĩnh viễn')
au = cl.record_audio_result(due_a[0]['id'], {'ok': False, 'error': 'not_found'}, 1_900_000_000.0)
check(au['audio_status'] == '', 'not_found lần đầu → thử lại sau')
au = cl.record_audio_result(due_a[0]['id'], {'ok': True, 'audio_id': 'au_123'})
check(au['audio_status'] == 'published' and au['audio_id'] == 'au_123' and cl.audio_due(now=2_000_000_000.0) == [], 'gửi audio xong → không gửi lại')
check(cl.record_audio_result(due_a[0]['id'], {'ok': False, 'error': 'locale_quota_full'})['audio_status'] == 'quota_full', 'ngăn ngôn ngữ đầy → quota_full, không thử lại')
wav = b'RIFF' + bytes(4) + b'WAVE' + bytes(4000)
check(cl.audio_mime(mp3) == 'audio/mpeg' and cl.audio_mime(wav) == 'audio/wav' and cl.audio_mime(b'junk' * 10) == '', 'nhận đúng định dạng audio: mp3, wav (điện thoại không có ffmpeg nên file .mp3 thực ra là WAV)')
dl, _ = learner.create_listening_lesson('A2', 'From cloud', 'travel', 'On a bus', TR + ' Cloud.', QS, VOC, '', '', None, support_lang='vi', cloud_master_id='master_a2_listening_000077')
d1 = cl.record_listening_download(dl['id'], 'master_a2_listening_000077', 'vi', 'A2', 'From cloud', '')
check(d1['origin'] == 'downloaded' and d1['audio_status'] == '' and cl.audio_due() == [], 'bài tải từ cộng đồng chưa có audio, chưa tạo giọng → chờ')
p2 = TMP / 'cloud.mp3'
p2.write_bytes(mp3)
learner.update_listening_lesson_audio(dl['id'], str(p2), 'Puck', 30.0)
due_b = cl.audio_due()
check([x['master_id'] for x in due_b] == ['master_a2_listening_000077'], 'máy tạo giọng đọc cho bài cộng đồng thiếu audio → góp audio lên')
learner.update_listening_lesson_audio(dl['id'], str(p2), 'Puck', 30.0)
p2.write_bytes(wav)
due_w = cl.audio_due()
check(len(due_w) == 1 and due_w[0]['mime'] == 'audio/wav' and base64.b64decode(due_w[0]['data']) == wav, 'bài nghe có file audio là WAV (đặt tên .mp3 trên điện thoại) vẫn vào hàng chờ gửi, mime audio/wav')
p2.write_bytes(mp3)
d2 = cl.record_listening_download(lv_ja['id'], 'master_a2_listening_000088', 'ja', 'A2', 'JA', 'au_9')
check(d2['audio_status'] == 'published', 'bài tải về đã có audio → không gửi lại')
check(call(cw.audio_outbox_api, query={'limit': '9'})[1]['items'][0]['master_id'] == 'master_a2_listening_000077', 'GET audio_outbox')
st, js = call(cw.audio_result_api, {'id': due_b[0]['id'], 'result': {'ok': False, 'error': 'duplicate', 'audio': {'audio_id': 'au_dup'}}})
check(st == 200 and js['item']['audio_status'] == 'published' and js['item']['audio_id'] == 'au_dup', 'POST audio_outbox/result: audio đã có trên cộng đồng → coi như xong')
check(call(cw.audio_result_api, {'id': 999999, 'result': {}})[0] == 404, 'audio_outbox/result id lạ → 404')
learner.create_listening_lesson('B1', 'Never shared', 'work', 'Office', TR + ' Office.', QS, VOC, '', '', None, support_lang='vi')
cl.set_meta('listening_backfill_v1', '')
n_back = cl.offer_existing_listening()
check(n_back >= 1 and cl.offer_existing_listening() == 0, 'bài nghe cũ chưa từng chia sẻ được đưa lên cộng đồng một lần')

print('== API Python ==')
st, js = call(cw.state_api)
check(st == 200 and js['consent'] == 'granted' and 'lesson' in js['content_types'], 'GET state')
check(call(cw.enqueue_api, {'local_ref': '../etc', 'content_type': 'lesson', 'content': lesson(), 'cefr': 'A2'})[0] == 400, 'enqueue local_ref lạ → 400')
st, js = call(cw.enqueue_api, {'local_ref': 'vip:api1', 'content_type': 'lesson', 'content': lesson('Asking the way to the museum', 'in a new city'), 'cefr': 'A2', 'support_lang': 'vi'})
check(st == 200 and js['status'] == 'sync_pending' and js['eligible'] is True, 'enqueue hợp lệ')
st, js = call(cw.enqueue_api, {'local_ref': 'vip:api_short', 'content_type': 'lesson', 'content': {'title': 'Hi'}, 'cefr': 'A2', 'support_lang': 'vi'})
check(st == 200 and js['eligible'] is False and js['status'] == 'not_eligible' and js['reason'] == 'too_short', 'enqueue bài không đủ điều kiện → 200 kèm lý do (app hiện được lý do)')
st, js = call(cw.outbox_api, query={'limit': '50'})
check(st == 200 and any(x['local_ref'] == 'vip:api1' for x in js['items']) and all('payload' in x for x in js['items']), 'outbox trả các mục đến hạn kèm payload')
api1 = row('vip:api1')['id']
st, js = call(cw.outbox_result_api, {'id': api1, 'result': {'ok': True, 'master_lesson_id': 'master_a2_travel_000003'}})
check(st == 200 and js['item']['cloud_sync_status'] == 'published' and 'payload' not in js['item'], 'outbox/result cập nhật trạng thái')
check(call(cw.outbox_result_api, {'id': 999999, 'result': {}})[0] == 404, 'outbox/result id lạ → 404')
check(call(cw.downloaded_api, {'master_lesson_id': 'evil/../x'})[0] == 400, 'downloaded master id lạ → 400')
st, js = call(cw.downloaded_api, {'master_lesson_id': 'master_b1_work_000004', 'locale': 'ja', 'title': 'Meeting', 'content_version': 2, 'cefr': 'B1'})
check(st == 200 and js['item']['origin'] == 'downloaded' and js['item']['library_locale'] == 'ja', 'downloaded ghi bài tải từ thư viện')
st, js = call(cw.items_api, query={'origin': 'downloaded'})
check(st == 200 and [x['cloud_master_id'] for x in js['items'] if x['content_type'] == 'lesson'] == ['master_b1_work_000004'] and all(x['origin'] == 'downloaded' for x in js['items']), 'items lọc bài đã tải')
st, js = call(cw.check_api, {'content_type': 'lesson', 'content': lesson(), 'cefr': 'A2', 'support_lang': 'vi'})
check(st == 200 and js['eligible'] is True, 'check: bài đủ điều kiện')
check(call(cw.retry_api, {'local_ref': 'vip:nothing'})[0] == 404, 'retry mục lạ → 404')

print('== Build: cấu hình, CSP, chính sách quyền riêng tư ==')
import importlib.util
spec = importlib.util.spec_from_file_location('build_mod', APP / 'tools' / 'build.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)
build.WWW = TMP / 'www'
build.WWW.mkdir()
build.render_privacy = lambda *a, **k: ''
build.log = lambda *a, **k: None
build.FEATURES = dict(build.FEATURES, community=True)
for url, want in (('https://lib.example.com/', 'https://lib.example.com'), ('http://lib.example.com', ''), ('', '')):
    os.environ['COMMUNITY_LIBRARY_URL'] = url
    build.write_app_config('t')
    got = json.loads((build.WWW / 'app.config.json').read_text(encoding='utf-8')).get('community', {}).get('url')
    check(got == want, f'COMMUNITY_LIBRARY_URL={url!r} → community.url={got!r}')
os.environ.pop('COMMUNITY_LIBRARY_URL', None)
cfg_text = (build.WWW / 'app.config.json').read_text(encoding='utf-8')
check('INSTALL_SALT' not in cfg_text and 'ADMIN_TOKEN' not in cfg_text and 'CF_API_TOKEN' not in cfg_text, 'app.config.json không chứa secret của Worker')
html = "<meta content=\"connect-src 'self' https://*.workers.dev\">"
check("connect-src 'self' https://lib.example.com" in build.csp_allow_quota(html, 'https://lib.example.com') and build.csp_allow_quota(html, 'https://x.workers.dev') == html,
      'CSP thêm tên miền riêng của Worker, *.workers.dev đã có sẵn')
spec.loader.exec_module(build)
pv_on = build.render_privacy('Dev', 'dev@example.com', {}, {'url': 'https://lib.example.com'})
pv_off = build.render_privacy('Dev', 'dev@example.com', {}, {})
vi = json.loads((APP / 'bot' / 'i18n' / 'vi' / 'app.json').read_text(encoding='utf-8'))
en = json.loads((APP / 'bot' / 'i18n' / 'en' / 'app.json').read_text(encoding='utf-8'))
check('priv.lib_name' in pv_on and 'priv.community_note' in pv_on and 'priv.server' in pv_on and 'priv.noserver' not in pv_on, 'chính sách trong app có dòng thư viện cộng đồng khi bật')
check('luôn' in vi['priv.lib_data'] and 'always' in en['priv.lib_data'] and 'tắt chia sẻ' not in vi['priv.lib_data'] and 'bản dịch' not in vi['priv.lib_data'] and 'theo ngôn ngữ' in vi['priv.lib_use'],
      'chính sách nói rõ: luôn chia sẻ nội dung AI, lưu theo từng ngôn ngữ, không còn tùy chọn tắt')
check('priv.lib_name' not in pv_off and 'priv.noserver' in pv_off, 'không bật thư viện → chính sách giữ nguyên')
used = set(re.findall(r'data-i18n(?:-html)?="([^"]+)"', build.render_privacy('Dev', 'dev@example.com', {'rcKey': 'x', 'quotaUrl': 'https://q'}, {'url': 'https://lib.example.com'})))
check(used and not (used - set(vi)) and not (used - set(en)), 'mọi khóa trong trang quyền riêng tư đều có bản dịch')
build.FEATURES = dict(build.FEATURES, community=False)
os.environ['COMMUNITY_LIBRARY_URL'] = 'https://lib.example.com'
build.WWW = TMP / 'www'
build.write_app_config('t')
check(json.loads((build.WWW / 'app.config.json').read_text(encoding='utf-8'))['community']['url'] == '', 'bản nội bộ tắt thư viện cộng đồng: có biến môi trường vẫn không đưa địa chỉ vào app')
os.environ.pop('COMMUNITY_LIBRARY_URL', None)

print('== Tạo ảnh cho bài tải từ thư viện ==')
import random
import struct
import zlib
from system import image as image_service


def _png(w=320, h=300):
    rows = b''.join(b'\x00' + bytes(random.randrange(256) for _ in range(w * 3)) for _ in range(h))
    def chunk(t, d):
        return struct.pack('>I', len(d)) + t + d + struct.pack('>I', zlib.crc32(t + d) & 0xffffffff)
    return b'\x89PNG\r\n\x1a\n' + chunk(b'IHDR', struct.pack('>IIBBBBB', w, h, 8, 2, 0, 0, 0)) + chunk(b'IDAT', zlib.compress(rows)) + chunk(b'IEND', b'')


prompts = []
orig_gen = image_service.generate_image
image_service.generate_image = lambda prompt: (prompts.append(prompt), _png())[1]
st, js = call(cw.image_api, {'lesson': {'title': 'Family chats at the playground', 'image_scene': 'Parents chatting at a playground'}})
check(st == 200 and js['mime'] == 'image/png' and base64.b64decode(js['data'])[:4] == b'\x89PNG' and 'Parents chatting at a playground' in prompts[-1],
      'POST /api/community/image tạo ảnh từ nội dung bài (không cần job trong Python, không tốn lượt Gemini)')
def _boom(prompt):
    raise RuntimeError('HTTP 500 upstream')
image_service.generate_image = _boom
st, js = call(cw.image_api, {'lesson': {'title': 'x'}})
check(st == 502 and js['error'] == 'image_failed' and js.get('message'), 'dịch vụ ảnh lỗi → 502 image_failed kèm thông báo, không treo')
check(call(cw.image_api, {'lesson': 'x'})[0] == 400, 'thiếu nội dung bài → 400')
image_service.generate_image = lambda prompt: _png(64, 64)
st, js = call(cw.image_api, {'lesson': {'title': 'x'}})
check(st == 502 and js['error'] == 'image_failed', 'ảnh sai kích thước → 502 image_failed')
image_service.generate_image = orig_gen

print('== Không có dữ liệu cá nhân trong hàng chờ ==')
c = learner.db()
blob = ' '.join(r[0] or '' for r in c.execute('SELECT payload_json FROM community_items').fetchall())
c.close()
check('Good job Minh' not in blob and 'user_answers' not in blob and 'lesson.jpg' not in blob and 'Le Loi' not in blob and '"score"' not in blob,
      'payload trong hàng chờ không chứa nhận xét, câu trả lời, đường dẫn file, bài viết hay điểm của người học')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
