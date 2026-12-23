#!/usr/bin/env python3
import asyncio
import base64
import json
import os
import shutil
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='practice_'))
shutil.copytree(APP / 'bot' / 'system', TMP / 'system', ignore=shutil.ignore_patterns('__pycache__'))
shutil.copytree(APP / 'bot' / 'i18n', TMP / 'i18n')
shutil.copytree(APP / 'bot' / 'content', TMP / 'content')
shutil.copy(APP / 'bot' / 'product.json', TMP / 'product.json')
sys.path[:0] = [str(TMP), str(APP / 'pyshims'), str(APP / 'bot')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.environ.setdefault('REVIEW_TZ_OFFSET', '7')

import logging
logging.disable(logging.CRITICAL)
from system import config, learner, practice_web as pw
from system import i18n as _i18n, language
_i18n.set_locale('vi')
from system import ai, image, tts
from commands import listening as cmd_listening

learner.DB_PATH = TMP / 'test.db'
learner._DB_INITIALIZED = False
learner.init_db()
U = config.LOCAL_USER_ID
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
    return r.status, r.data


def raw(sql, args=()):
    with learner.LOCK:
        c = learner.db()
        try:
            return [dict(x) for x in c.execute(sql, args).fetchall()]
        finally:
            c.close()


WAV = b'RIFF' + b'\x00' * 6000
WAV_B64 = base64.b64encode(WAV).decode()
learner.get_student(U)
learner.update_student(U, level='B1')

print('== Đăng ký route + tiện ích ==')
app = types.SimpleNamespace(router=types.SimpleNamespace(routes=[]))
app.router.add_get = lambda p, h: app.router.routes.append(('GET', p, h))
app.router.add_post = lambda p, h: app.router.routes.append(('POST', p, h))
pw.add_routes(app)
paths = {(m, p) for m, p, _ in app.router.routes}
for m, p in [('GET', '/api/practice/overview'), ('POST', '/api/practice/tts'), ('POST', '/api/practice/speaking/new'), ('POST', '/api/practice/speaking/evaluate'),
             ('POST', '/api/practice/listening/new'), ('POST', '/api/practice/listening/answer'), ('GET', '/api/practice/listening/history'),
             ('GET', '/api/practice/listening/cloud'), ('POST', '/api/practice/listening/import'),
             ('POST', '/api/practice/writing/new'), ('POST', '/api/practice/writing/submit'), ('POST', '/api/practice/quiz/start'), ('POST', '/api/practice/quiz/finish'),
             ('POST', '/api/practice/quiz/progress'), ('GET', '/api/practice/library'), ('POST', '/api/practice/open'), ('GET', '/api/practice/review')]:
    check((m, p) in paths, f'route {m} {p}')
check(pw._clean_level('b2') == 'B2' and pw._clean_level('zz', 'A2') == 'A2', '_clean_level chuẩn hóa / dự phòng')
check('giới hạn' in pw._why(RuntimeError('HTTP 429 quota')) and 'quá tải' in pw._why(RuntimeError('503 overloaded')), '_why: 429 / 503 → câu tiếng Việt')
check('sk-secret' not in pw._why(RuntimeError('key=sk-secret failed')), '_why không lộ nội dung lỗi gốc')
check(all(k in pw.SPEAK_PLAN and k in pw.WRITE_TARGET and k in pw.SPEAK_WPM for k in pw.LEVELS), 'đủ kế hoạch cho 6 trình độ A1–C2')
check(len(pw.PICTURE_SCENES) >= 12 and all(len(s) == 3 and len(s[2]) >= 5 for s in pw.PICTURE_SCENES), f'{len(pw.PICTURE_SCENES)} cảnh mô tả ảnh, mỗi cảnh ≥ 5 từ gợi ý')

print('== Tổng quan ==')
st, d = call(pw.overview_api)
check(st == 200 and d['ok'] and d['profile']['level'] == 'B1', 'overview: hồ sơ + trình độ B1')
check(all(k in d for k in ('speaking', 'listening', 'writing', 'quiz', 'plan')), 'overview: đủ 4 kỹ năng + kế hoạch')
check(d['plan']['speak']['prep'] == pw.SPEAK_PLAN['B1'][0] and d['plan']['write']['min'] == pw.WRITE_TARGET['B1'][0], 'overview: kế hoạch theo trình độ B1')
st, d = call(pw.overview_api, query={'skill': 'writing'})
check(st == 200 and 'writing' in d and 'speaking' not in d, 'overview?skill=writing chỉ trả kỹ năng đó')

print('== Giọng đọc mẫu ==')
tts_calls = []
tts.synthesize_fast = lambda text, lang: (tts_calls.append((text, lang)) or b'RIFFfakewav', 'VoiceX')
st, d = call(pw.tts_api, {'text': '  Hello   there  '})
check(st == 200 and d['audio_data'] and d['mime'] == 'audio/wav', 'tts: trả WAV base64')
call(pw.tts_api, {'text': 'Hello there'})
check(len(tts_calls) == 1, 'tts: cùng câu chỉ gọi dịch vụ một lần (cache)')
_i18n.set_locale('vi', target_locale='es-ES')
call(pw.tts_api, {'text': 'Hello there'})
_i18n.set_locale('vi', target_locale='es-MX')
check([x[1] for x in tts_calls] == ['es-MX', 'es-ES'], 'tts: đổi vùng thì đọc lại bằng giọng vùng mới')
check(tts.spoken_style('es-MX', None) == 'Mexican Spanish accent' and tts.spoken_style('es-ES', 'calm') == 'Castilian Spanish accent from Spain; calm' and tts.spoken_style('vi-VN', None) is None, 'tts: vùng đi vào yêu cầu tạo giọng')
st, d = call(pw.tts_api, {'text': '   '})
check(st == 400 and d['error'] == 'empty' and d['message'], 'tts: câu rỗng → 400 + thông báo')

print('== Luyện nói: Bài nói mới ==')
cands = [{'title': 'Weekend plans', 'a_prompt_en': 'Tell me about your plans for this weekend and explain why you chose them.', 'prompt_vi': 'Kể về kế hoạch cuối tuần.',
          'followups': ['Who will you meet?', 'What if it rains?'], 'vocabulary': ['plan', 'relax', 'weekend'], 'grammar_focus': 'will / going to'},
         {'title': 'A good teacher', 'a_prompt_en': 'Describe a teacher who helped you learn something important and say what made them special.', 'prompt_vi': 'Tả một thầy cô.',
          'followups': ['Do you still see them?'], 'vocabulary': ['patient', 'explain'], 'grammar_focus': 'past simple'}]
state = {'i': 0, 'fail': False}


def fake_json(prompt, timeout=90, profile=None, max_output_tokens=None):
    if state['fail']:
        raise RuntimeError('HTTP 429 quota exceeded key=AIzaSECRET')
    data = cands[state['i'] % len(cands)]
    state['i'] += 1
    return dict(data)


ai.generate_json = fake_json
st, d = call(pw.speaking_new_api, {'kind': 'task'})
check(st == 200 and d['kind'] == 'task' and d['session_id'] and d['challenge']['title'] == 'Weekend plans', 'speaking/new task: tạo đề + phiên')
check(d['challenge']['followups'] == ['Who will you meet?', 'What if it rains?'] and d['challenge']['vocabulary'][0] == 'plan', 'speaking/new: gợi ý + từ vựng giải mã đúng')
check(d['plan']['prep'] == pw.SPEAK_PLAN['B1'][0] and d['wpm']['low'] == pw.SPEAK_WPM['B1'][0], 'speaking/new: thời gian chuẩn bị + tốc độ theo B1')
sid1 = d['session_id']
st, d2 = call(pw.speaking_new_api, {'kind': 'task'})
check(d2['session_id'] != sid1 and d2['challenge']['title'] == 'A good teacher', 'speaking/new: đề thứ hai khác, phiên mới')
check(raw("SELECT COUNT(*) n FROM speaking_sessions WHERE chat_id=? AND status='active'", (U,))[0]['n'] == 1, 'chỉ một phiên nói đang mở')
state['fail'] = True
st, d = call(pw.speaking_new_api, {'kind': 'task'})
check(st == 502 and d['error'] == 'ai_failed' and 'giới hạn' in d['message'] and 'AIzaSECRET' not in json.dumps(d), 'AI hết lượt → 502 + câu tiếng Việt, không lộ key')
state['fail'] = False

print('== Luyện nói: Mô tả hình ảnh ==')
config.CLOUDFLARE_CREDENTIALS = []
st, d = call(pw.speaking_new_api, {'kind': 'picture'})
check(st == 200 and d['kind'] == 'picture' and d['scene_vi'] and len(d['vocab']) >= 5 and len(d['hints']) >= 4, 'picture: cảnh + từ gợi ý + câu mở đầu')
check(d['image_data'] == '' and 'Cloudflare' in d['image_note'], 'picture: chưa có token Cloudflare → ghi chú, không lỗi')
config.CLOUDFLARE_CREDENTIALS = [(1, 'tok', 'acc')]
JPG = b'\xff\xd8\xff\xe0' + b'\x00' * 100
image.lesson_image = lambda content, level: JPG
seen = set()
for _ in range(10):
    st, d = call(pw.speaking_new_api, {'kind': 'picture'})
    seen.add(d['scene_vi'])
check(st == 200 and d['image_mime'] == 'image/jpeg' and base64.b64decode(d['image_data']) == JPG, 'picture: có ảnh → JPEG base64')
check(len(seen) >= 8, f'picture: 10 lượt liên tiếp ra {len(seen)} cảnh khác nhau (không lặp ngay)')


def boom(content, level):
    raise RuntimeError('network down')


image.lesson_image = boom
for stored in (config.DATA_DIR / 'practice_images').glob('speaking_*.bin'):
    stored.unlink()
st, d = call(pw.speaking_new_api, {'kind': 'picture'})
check(st == 200 and d['image_data'] == '' and d['image_note'] and d['scene_vi'], 'picture: vẽ ảnh lỗi → vẫn dùng được bằng mô tả chữ')
check(raw("SELECT mode FROM speaking_sessions WHERE chat_id=? ORDER BY id DESC LIMIT 1", (U,))[0]['mode'] == 'picture', 'phiên mô tả ảnh lưu mode=picture')

print('== Luyện nói: chấm bài ==')
ai.generate_json = fake_json
call(pw.speaking_new_api, {'kind': 'task'})
sess = learner.get_active_speaking_session(U)
fb = {'transcript': 'I go to market yesterday and buy some fruits for my family because they like it', 'corrected': 'I went to the market yesterday and bought some fruit for my family because they like it.',
      'natural_version': 'Yesterday I went to the market to buy fruit for my family.', 'grammar_feedback': 'Dùng quá khứ đơn.', 'vocabulary_feedback': 'Từ vựng ổn.',
      'pronunciation_feedback': 'Rõ ràng.', 'fluency_feedback': 'Khá trôi chảy.', 'encouragement': 'Làm tốt lắm!', 'retry_sentence': 'Yesterday I went to the market.',
      'score_10': 6.5, 'cefr_estimate': 'A2', 'scores': {'grammar': 5, 'vocabulary': 6.5, 'pronunciation': 7, 'fluency': 6, 'task': 7, 'bogus': 9},
      'highlights': ['Kể được đủ ý'], 'next_focus': 'Luyện quá khứ đơn.',
      'mistakes': [{'learner_said': 'I go', 'corrected': 'I went', 'error_type': 'tense', 'pattern': 'past simple', 'explanation': 'Hành động đã xảy ra.', 'impact': 'noticeable'}],
      'pronunciation_issues': [{'word': 'fruits', 'issue': 'thiếu âm cuối', 'tip': 'Đọc rõ /s/', 'confidence': 'high'}]}
sent = {}


def fake_audio(prompt, audio, mime='audio/ogg'):
    sent.update(prompt=prompt, audio=audio, mime=mime)
    return dict(fb)


ai.generate_json_audio = fake_audio
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 14.5, 'session_id': sess['id']})
check(st == 200 and d['ok'] and d['score'] == 6.5 and d['cefr'] == 'A2', 'evaluate: điểm + CEFR')
check(sent['mime'] == 'audio/wav' and sent['audio'].startswith(b'RIFF'), 'evaluate: gửi AI đúng định dạng WAV')
check('Weekend' in sent['prompt'] or 'A good teacher' in sent['prompt'] or 'speaking challenge' in sent['prompt'], 'evaluate: prompt có đề bài đang luyện')
check(set(d['scores']) == {'grammar', 'vocabulary', 'pronunciation', 'fluency', 'task'}, 'evaluate: chỉ giữ 5 tiêu chí hợp lệ (bỏ khóa lạ)')
check(d['words'] == 16 and d['wpm'] == round(16 / 14.5 * 60), f"evaluate: số từ {d['words']}, tốc độ {d['wpm']} từ/phút")
check(d['mistakes'][0]['said'] == 'I go' and d['pron'][0]['word'] == 'fruits' and d['next_focus'] == 'Luyện quá khứ đơn.', 'evaluate: lỗi + phát âm + trọng tâm tiếp theo')
check(raw('SELECT COUNT(*) n FROM speaking_turns WHERE chat_id=?', (U,))[0]['n'] == 1 and learner.speaking_stats(U)['avg_score'] == 6.5, 'evaluate: lưu vào speaking_turns (Tiến độ đọc được)')
check(learner.get_student(U)['speaking'] == 6.5, 'evaluate: cập nhật điểm Nói của người học')
check(d['stats']['turns'] == 1 and d['stats']['best'] == 6.5, 'evaluate: trả thống kê mới')
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 3, 'session_id': sess['id'] + 99})
check(st == 409 and d['error'] == 'session_expired', 'evaluate: sai phiên → 409')
st, d = call(pw.speaking_evaluate_api, {'audio_data': base64.b64encode(b'RIFF1234').decode(), 'session_id': sess['id']})
check(st == 400 and d['error'] == 'no_audio', 'evaluate: bản ghi quá ngắn → 400')
fb['transcript'] = '¡Hola!'
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 1, 'session_id': sess['id']})
check(st == 200 and d['words'] == 1 and d['wpm'] is None, 'evaluate: lời chào một từ vẫn được chấm')
check('cannot score above' not in sent['prompt'] and 'Seseo' in sent['prompt'] and 'yeísmo' in sent['prompt'], 'evaluate: không trừ vì ngắn, không phạt seseo hay yeísmo')
typed = []
ai.generate_json = lambda prompt, *a, **k: typed.append(prompt) or dict(fb, pronunciation_feedback='bịa', fluency_feedback='bịa')
st, d = call(pw.speaking_evaluate_api, {'text': 'Quiero un café, por favor.', 'session_id': sess['id']})
check(st == 200 and d['typed'] and d['transcript'] == 'Quiero un café, por favor.' and not d['pron'] and 'pronunciation' not in d['scores'] and 'fluency' not in d['scores'] and not d['feedback']['pronunciation'],
      'evaluate: bài gõ không có nhận xét hay điểm phát âm')
check('no audio' in typed[0] and 'attached audio' not in typed[0], 'evaluate: lời nhắc bài gõ nói rõ là không có âm thanh')
ai.generate_json = fake_json
TURNS = raw('SELECT COUNT(*) n FROM speaking_turns WHERE chat_id=?', (U,))[0]['n']
fb['transcript'] = '...'
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 3, 'session_id': sess['id']})
check(st == 422 and d['error'] == 'no_speech', 'evaluate: không nghe được lời → 422')
check(raw('SELECT COUNT(*) n FROM speaking_turns WHERE chat_id=?', (U,))[0]['n'] == TURNS, 'evaluate: lượt lỗi không bị lưu')


def audio_fail(prompt, audio, mime='audio/ogg'):
    raise RuntimeError('Gemini audio failed: HTTP 503 overloaded')


ai.generate_json_audio = audio_fail
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 5, 'session_id': sess['id']})
check(st == 502 and 'quá tải' in d['message'], 'evaluate: AI quá tải → 502 + câu tiếng Việt')

print('== Luyện nghe ==')
QS = [{'question': f'Question {i}?', 'options': ['alpha', 'beta', 'gamma', 'delta'], 'answer': 'BCDA'[i], 'explanation': f'Vì {i}.'} for i in range(4)]
VOC = [{'word': 'delay', 'meaning': 'trễ'}]


async def fake_generate(chat_id, level=None):
    aid = learner.create_listening_attempt(chat_id, 0, level or 'B1', 'At the station', 'travel', 'A train is late', 'The train is late again. ' * 10, QS, VOC, 'VoiceY')
    return aid, 'At the station', 'travel', 'A train is late', b'ID3\x03fakemp3'


cmd_listening._generate = fake_generate
st, d = call(pw.listening_new_api, {'level': 'B2'})
check(st == 200 and d['level'] == 'B2' and d['attempt_id'] and d['mime'] == 'audio/mpeg' and d['audio_data'], 'listening/new: bài + âm thanh mp3')
check(len(d['questions']) == 4 and all(set(q) == {'question', 'options'} for q in d['questions']), 'listening/new: câu hỏi KHÔNG kèm đáp án/giải thích')
check('transcript' not in d and 'train is late again' not in json.dumps(d), 'listening/new: chưa lộ bản ghi chữ')
aid = d['attempt_id']
check(learner.get_listening_attempt(aid)['status'] == 'active', 'listening/new: bài chuyển sang active')
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 0, 'answer': 'b'})
check(st == 200 and d['correct'] and d['right'] == 'B' and d['explanation'] == 'Vì 0.' and not d['completed'] and d['next_index'] == 1, 'answer: đúng câu 1 (chữ thường được chấp nhận)')
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 0, 'answer': 'A'})
check(st == 409 and d['error'] == 'out_of_sync', 'answer: gửi lại câu cũ → 409 (không ghi đôi)')
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 1, 'answer': 'A'})
check(st == 200 and not d['correct'] and d['right'] == 'C', 'answer: sai câu 2 → trả đáp án đúng')
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 2, 'answer': 'Z'})
check(st == 400 and d['error'] == 'bad_answer', 'answer: đáp án ngoài A–D → 400')
call(pw.listening_answer_api, {'attempt_id': aid, 'index': 2, 'answer': 'D'})
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 3, 'answer': 'A'})
check(st == 200 and d['completed'] and d['score'] == 75 and d['correct_count'] == 3, 'answer: hoàn thành 3/4 = 75%')
check('train is late again' in d['transcript'] and d['vocabulary'][0]['word'] == 'delay' and d['stats']['completed'] == 1, 'answer: cuối bài mới mở bản ghi chữ + từ vựng + thống kê')
check(raw("SELECT summary FROM sessions WHERE chat_id=? AND mode='listening'", (U,))[0]['summary'].startswith('At the station'), 'answer: lưu phiên listening (Tiến độ)')
check(learner.get_student(U)['listening'] > 0, 'answer: cập nhật điểm Nghe của người học')
st, d = call(pw.listening_answer_api, {'attempt_id': aid, 'index': 3, 'answer': 'A'})
check(st == 409 and d['error'] == 'finished', 'answer: bài đã xong → 409')
other = learner.create_listening_attempt(42, 0, 'A1', 't', 't', 's', 'x ' * 30, QS, VOC, '')
st, d = call(pw.listening_answer_api, {'attempt_id': other, 'index': 0, 'answer': 'A'})
check(st == 404, 'answer: bài của người khác → 404')
st, d = call(pw.listening_answer_api, {'attempt_id': 'abc', 'answer': 'A'})
check(st == 400 and d['error'] == 'bad_attempt', 'answer: mã bài sai → 400')


async def gen_fail(chat_id, level=None):
    raise cmd_listening.ListeningError('API key đã hết lượt tạo giọng đọc (TTS) trong hôm nay.')


cmd_listening._generate = gen_fail
st, d = call(pw.listening_new_api, {})
check(st == 502 and d['error'] == 'generate_failed' and 'giọng đọc' in d['message'], 'listening/new: lỗi TTS → 502 + lời giải thích gốc')
st, d = call(pw.listening_history_api)
check(st == 200 and d['stats']['completed'] == 1 and d['stats']['recent'][0]['title'] == 'At the station', 'listening/history: lịch sử bài đã làm')

print('== Luyện nghe: lấy bài từ thư viện cộng đồng theo ngôn ngữ ==')
from system import i18n, community_library as cl
i18n.STATE['support'] = 'vi'
CT = {'title': 'Tour bus', 'topic': 'travel', 'situation': 'On a city tour', 'transcript': 'Good morning everyone and welcome aboard the city tour bus today. ' * 4,
      'questions': [{'question': f'Q{i}?', 'options': ['alpha', 'beta', 'gamma', 'delta'], 'answer': 'BCDA'[i], 'explanation': f'Vì {i}.'} for i in range(4)],
      'vocabulary': [{'word': 'aboard', 'meaning': 'trên xe'}]}
MP3 = b'ID3' + bytes(5000)
st, d = call(pw.listening_cloud_api, query={'level': 'A2'})
check(st == 200 and d['locale'] == 'vi' and d['level'] == 'A2' and isinstance(d['exclude'], list), 'listening/cloud: trả ngôn ngữ thư viện + danh sách bài đã có trên máy')
st, d = call(pw.listening_import_api, {'level': 'A2', 'master': {'master_lesson_id': 'master_a2_travel_000501', 'cefr': 'A2', 'title': 'Tour bus'}, 'content': CT,
                                        'audio': {'data': base64.b64encode(MP3).decode(), 'mime': 'audio/mpeg', 'audio_id': 'au_501', 'duration_ms': 30000, 'voice': 'Kore'}})
check(st == 200 and d['source'] == 'community' and d['mime'] == 'audio/mpeg' and base64.b64decode(d['audio_data']) == MP3 and len(d['questions']) == 4 and 'transcript' not in d,
      'listening/import: bài cộng đồng + audio mp3 được lưu vào máy và mở để luyện (không tạo lại giọng đọc)')
imp = learner.get_listening_attempt(d['attempt_id'])
les = learner.get_listening_lesson(imp['lesson_id'])
check(imp['status'] == 'active' and les['cloud_master_id'] == 'master_a2_travel_000501' and les['support_lang'] == 'vi@es-MX' and les['audio_path'] and Path(les['audio_path']).read_bytes() == MP3,
      'listening/import: bài lưu trên máy kèm id cộng đồng, nhãn ngôn ngữ, file audio')
st, d = call(pw.listening_cloud_api, query={'level': 'A2'})
check('master_a2_travel_000501' in d['exclude'], 'listening/cloud: bài đã lấy về nằm trong danh sách loại trừ (không lấy trùng lần sau)')
ci = [x for x in cl.items('downloaded') if x['cloud_master_id'] == 'master_a2_travel_000501']
check(ci and ci[0]['audio_status'] == 'published' and ci[0]['local_ref'] == f"practice:listening:L{les['id']}", 'listening/import: ghi nhận bài tải từ cộng đồng, audio đã có → không gửi lại')
tts_calls = []
orig = (cmd_listening._speak, cmd_listening._slow_or_adjust_audio, cmd_listening._to_mp3)


async def fake_speak(text, level):
    tts_calls.append(level)
    return b'RIFF' + bytes(4000), 'Puck'


cmd_listening._speak = fake_speak
cmd_listening._slow_or_adjust_audio = lambda wav, level: wav
cmd_listening._to_mp3 = lambda wav: b'ID3' + bytes(3000)
CT2 = dict(CT, title='Museum guide', transcript='Welcome to the city museum, please follow me to the first room on the left. ' * 4)
st, d = call(pw.listening_import_api, {'level': 'A2', 'master': {'master_lesson_id': 'master_a2_travel_000502', 'title': 'Museum guide'}, 'content': CT2, 'audio': None})
les2 = learner.get_listening_lesson(learner.get_listening_attempt(d['attempt_id'])['lesson_id'])
ci2 = [x for x in cl.items('downloaded') if x['cloud_master_id'] == 'master_a2_travel_000502']
check(st == 200 and tts_calls == ['A2'] and les2['audio_path'] and ci2 and ci2[0]['audio_status'] == '' and [x['master_id'] for x in cl.audio_due()] == ['master_a2_travel_000502'],
      'listening/import: bài cộng đồng chưa có audio → máy tạo giọng đọc rồi góp audio lên thư viện')
cmd_listening._speak, cmd_listening._slow_or_adjust_audio, cmd_listening._to_mp3 = orig
st, d = call(pw.listening_import_api, {'level': 'A2', 'master': {'master_lesson_id': '../x'}, 'content': CT})
check(st == 400, 'listening/import: id cộng đồng sai → 400')
st, d = call(pw.listening_import_api, {'level': 'A2', 'master': {'master_lesson_id': 'master_a2_travel_000503'}, 'content': {'title': 'x', 'transcript': 'too short'}})
check(st == 422, 'listening/import: nội dung hỏng → 422 (app chuyển sang AI tạo bài)')
i18n.STATE['support'] = 'en'
st, d = call(pw.listening_cloud_api, query={'level': 'A2'})
check(st == 200 and d['locale'] == 'en' and 'master_a2_travel_000501' not in d['exclude'], 'đổi ngôn ngữ giải thích → thư viện và danh sách loại trừ riêng của ngôn ngữ đó')
check(learner.claim_unseen_listening_lesson(4242, 'A2', 'vi@es-ES') is None and learner.claim_unseen_listening_lesson(4242, 'A2', 'vi@es-MX') is not None, 'bài nghe trên máy không dùng chung giữa các ngôn ngữ và vùng')
i18n.STATE.pop('support', None)

print('== Luyện viết ==')
wc = {'title': 'A letter to a friend', 'prompt_en': 'Write a short email to a friend about your new job and invite them to visit.', 'prompt_vi': 'Viết email cho bạn.',
      'requirements': ['Greet the friend', 'Describe the job', 'Invite them'], 'vocabulary': ['colleague', 'schedule'], 'grammar_focus': 'present perfect'}
ai.generate_json = lambda prompt, timeout=90, profile=None, max_output_tokens=None: dict(wc)
st, d = call(pw.writing_new_api, {'mode': 'email'})
check(st == 200 and d['mode'] == 'email' and d['mode_label'] == 'Email' and d['level'] == 'B1', 'writing/new: đề email, nhãn tiếng Việt')
check(d['challenge']['requirements'] == wc['requirements'] and d['target'] == {'min': 80, 'max': 130}, 'writing/new: yêu cầu + độ dài khuyến nghị B1')
wid = d['attempt_id']
st, d = call(pw.writing_new_api, {'mode': 'nonsense'})
check(st == 200 and d['mode'] == 'paragraph', 'writing/new: dạng bài lạ → paragraph')
st, d = call(pw.writing_submit_api, {'attempt_id': wid, 'text': ' … '})
check(st == 400 and d['error'] == 'too_short', 'submit: bài quá ngắn → 400')
res = {'corrected': 'Dear Tom, I have a new job at a bank.', 'natural_version': 'Hi Tom, I just started a new job at a bank.', 'grammar_feedback': 'Chú ý thì hiện tại hoàn thành.',
       'vocabulary_feedback': 'Từ vựng tốt.', 'structure_feedback': 'Có mở bài.', 'style_feedback': 'Thân mật.', 'spelling_feedback': 'Đúng chính tả.',
       'strengths': 'Rõ ý.', 'improvements': 'Thêm lời mời.', 'model_answer': 'Hi Tom, ...', 'next_task': 'Viết lại có lời mời.', 'score_10': 6.0, 'cefr_estimate': 'A2',
       'criteria': {'task': 6, 'grammar': 5, 'vocabulary': 7, 'structure': 6, 'spelling': 9, 'weird': 1},
       'errors': [{'wrong': 'I has', 'right': 'I have', 'type': 'grammar', 'why': 'Chủ ngữ I đi với have.'}, {'wrong': 'bank', 'right': 'the bank', 'type': 'grammar', 'why': 'Thiếu mạo từ.'}]}
prompts = []


def fake_write(prompt, timeout=90, profile=None, max_output_tokens=None):
    prompts.append(prompt)
    return dict(res)


ai.generate_json = fake_write
TEXT = 'Dear Tom, I has a new job at bank. It is far from my house but I like my colleagues very much. Please come and visit me next month.'
st, d = call(pw.writing_submit_api, {'attempt_id': wid, 'text': TEXT})
check(st == 200 and d['score'] == 6.0 and d['cefr'] == 'A2' and d['previous'] is None, 'submit: điểm + CEFR')
check(set(d['criteria']) == {'task', 'grammar', 'vocabulary', 'structure', 'spelling'}, 'submit: chỉ giữ 5 tiêu chí hợp lệ')
check(len(d['errors']) == 2 and d['errors'][0]['wrong'] == 'I has' and d['errors'][0]['right'] == 'I have', 'submit: danh sách lỗi sai→đúng')
check(d['words'] == len(TEXT.replace(',', '').replace('.', '').split()), f"submit: đếm từ ({d['words']})")
check('80-130' in prompts[0], 'submit: prompt nêu độ dài khuyến nghị đúng trình độ')
check(learner.writing_stats(U)['completed'] == 1 and learner.get_writing_attempt(wid)['submission'] == TEXT, 'submit: lưu writing_attempts (Tiến độ đọc được)')
check(learner.get_student(U)['writing'] == 6.0, 'submit: cập nhật điểm Viết của người học')
ms = raw("SELECT category,wrong,correct FROM mistakes WHERE chat_id=? AND category LIKE 'writing_%'", (U,))
check(len(ms) == 2 and ms[0]['wrong'] == 'I has' and ms[0]['correct'] == 'I have', 'submit: lưu từng lỗi cụ thể vào sổ lỗi (không lưu cả bài)')
res['score_10'] = 7.5
st, d = call(pw.writing_submit_api, {'attempt_id': wid, 'text': TEXT + ' I hope to see you soon.'})
check(st == 200 and d['previous'] == 6.0 and d['attempt_id'] != wid and d['score'] == 7.5, 'submit: viết lại đề cũ → lượt mới, kèm điểm lần trước')
check('REVISION' in prompts[-1] and '6.0' in prompts[-1], 'submit: prompt biết đây là bản sửa')
check(learner.get_writing_attempt(wid)['score'] == 6.0 and learner.writing_stats(U)['completed'] == 2, 'submit: điểm lần đầu được giữ, thống kê có 2 lượt')
res_bad = ['not', 'a', 'dict']
ai.generate_json = lambda *a, **k: res_bad
st, d = call(pw.writing_submit_api, {'attempt_id': wid, 'text': TEXT})
check(st == 502 and d['error'] == 'ai_failed' and d['message'], 'submit: AI trả sai định dạng → 502')
st, d = call(pw.writing_submit_api, {'attempt_id': 99999, 'text': TEXT})
check(st == 404, 'submit: không có bài → 404')

print('== Kiểm tra (quiz) ==')
batch = [{'question': f'Q{i}: choose the right word', 'options': ['a', 'b', 'c', 'd'], 'answer': i % 4, 'explanation': f'Giải thích {i}'} for i in range(24)]
learner.save_quiz_batch('B1', language.bank_key('grammar'), batch)
ai.generate_json = lambda *a, **k: (_ for _ in ()).throw(AssertionError('không được gọi AI khi kho còn đủ câu'))
st, d = call(pw.quiz_start_api, {'topic': 'grammar', 'count': 10})
check(st == 200 and d['label'] == 'Ngữ pháp' and len(d['questions']) == 10, 'quiz/start: 10 câu từ kho, không gọi AI')
check(len({q['id'] for q in d['questions']}) == 10 and all(isinstance(q['answer'], int) and 0 <= q['answer'] < len(q['options']) for q in d['questions']), 'quiz/start: câu không trùng, đáp án là chỉ số hợp lệ')
st, d = call(pw.quiz_start_api, {'topic': 'unknown', 'count': 3})
check(st == 502 and d['error'] in ('ai_failed', 'empty_bank'), 'quiz/start: kho trống + AI lỗi → lỗi rõ ràng')
mixed = [{'question': f'M{i}: pick one', 'options': ['w', 'x', 'y', 'z'], 'answer': 1, 'explanation': ''} for i in range(24)]
ai.generate_json = lambda *a, **k: mixed
st, d = call(pw.quiz_start_api, {'topic': 'mixed', 'count': 8})
check(st == 200 and len(d['questions']) == 8 and d['label'] == 'Tổng hợp', 'quiz/start: kho trống → xin AI một lô rồi lấy đủ 8 câu')
st, d = call(pw.quiz_finish_api, {'topic': 'grammar', 'total': 10, 'correct': 7})
check(st == 200 and d['score'] == 70 and d['stats']['rounds'] == 1, 'quiz/finish: 7/10 = 70%, thống kê 1 lượt')
check(raw("SELECT summary,score FROM sessions WHERE chat_id=? AND mode='quiz'", (U,))[0]['summary'] == 'Ngữ pháp — 7/10', 'quiz/finish: lưu phiên quiz (Tiến độ)')
st, d = call(pw.quiz_finish_api, {'topic': 'grammar', 'total': 10, 'correct': 99})
check(st == 200 and d['score'] == 100, 'quiz/finish: số đúng vượt tổng bị chặn về tổng')
st, d = call(pw.quiz_finish_api, {'topic': 'grammar', 'total': 'x', 'correct': 1})
check(st == 400 and d['error'] == 'bad_result', 'quiz/finish: dữ liệu sai → 400')


print('== Kho bài: Luyện nói ==')
ai.generate_json = lambda prompt, timeout=90, profile=None, max_output_tokens=None: {
    'title': 'Favourite food', 'a_prompt_en': 'Talk about the food you like most and explain how it is cooked and why you enjoy it.', 'prompt_vi': 'Nói về món ăn yêu thích.',
    'followups': ['Who cooks it?'], 'vocabulary': ['recipe', 'flavour'], 'grammar_focus': 'present simple'}
st, d = call(pw.speaking_new_api, {'kind': 'task'})
tcid, tsid = d['challenge']['id'], d['session_id']
fb['transcript'] = 'My favourite food is pho because the soup is hot and tasty and my mother cooks it every weekend'
ai.generate_json_audio = fake_audio
st, d = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 10, 'session_id': tsid})
check(st == 200 and d['score'] == 6.5, 'chuẩn bị: một bài nói dạng "bài nói mới" đã chấm')
ai.generate_json = lambda *a, **k: (_ for _ in ()).throw(AssertionError('mở lại đề đã lưu không được gọi AI tạo đề'))
done_cid = sess['challenge_id']
st, d = call(pw.library_api, query={'skill': 'speaking'})
check(st == 200 and d['skill'] == 'speaking' and len(d['items']) >= 3, f"library speaking: {len(d['items'])} đề đã tạo")
by = {i['id']: i for i in d['items']}
it = by[tcid]
check(it['state'] == 'done' and it['kind'] == 'task' and it['title'] == 'Favourite food' and it['tries'] == 1 and it['score'] == 6.5 and it['review_id'] == tcid and it['unit'] == '/10',
      'library speaking: đề đã nói → done, điểm cao nhất, xem lại được')
check(by[done_cid]['state'] == 'done' and by[done_cid]['review_id'] == done_cid, 'library speaking: đề mô tả ảnh đã chấm cũng có trong danh sách')
check(any(i['state'] == 'new' and i['review_id'] is None for i in d['items']), 'library speaking: đề chưa nói → new, chưa có kết quả để xem')
check(any(i['kind'] == 'picture' and i['title'] == 'Mô tả hình ảnh' and i['sub'] for i in d['items']), 'library speaking: đề mô tả ảnh có mô tả tiếng Việt')
check(len({i['id'] for i in d['items']}) == len(d['items']), 'library speaking: mỗi đề chỉ một dòng')
st, d = call(pw.open_api, {'skill': 'speaking', 'id': tcid, 'mode': 'redo'})
check(st == 200 and d['kind'] == 'task' and d['challenge']['id'] == tcid and d['challenge']['prompt_en'].startswith('Talk about') and d['challenge']['followups'] == ['Who cooks it?'] and not d['resumed'],
      'open speaking: làm lại đúng đề cũ, không gọi AI')
check(learner.get_active_speaking_session(U)['id'] == d['session_id'] and d['plan']['prep'] == pw.SPEAK_PLAN['B1'][0], 'open speaking: mở phiên mới + kế hoạch thời gian')
st, d2 = call(pw.speaking_evaluate_api, {'audio_data': WAV_B64, 'seconds': 10, 'session_id': d['session_id']})
check(st == 200 and learner.speaking_stats(U)['turns'] >= 3 and raw('SELECT COUNT(*) n FROM speaking_turns WHERE chat_id=? AND challenge_id=?', (U, tcid))[0]['n'] == 2, 'open speaking: nói lại đề cũ được chấm và lưu thêm một lượt cho cùng đề')
st, d = call(pw.open_api, {'skill': 'speaking', 'id': 987654})
check(st == 404 and d['error'] == 'not_found', 'open speaking: đề không tồn tại → 404')
st, d = call(pw.review_api, query={'skill': 'speaking', 'id': tcid})
check(st == 200 and d['kind'] == 'task' and len(d['turns']) == 2 and 'pho' in d['turns'][0]['transcript'] and d['turns'][0]['score'] == 6.5, 'review speaking: các lượt đã nói của đề, mới nhất trước')
check(d['turns'][0]['feedback']['grammar'] == 'Dùng quá khứ đơn.' and d['turns'][0]['retry_sentence'] and d['challenge']['title'] == 'Favourite food', 'review speaking: nhận xét + câu luyện lại + đề bài được giữ')
st, d = call(pw.review_api, query={'skill': 'speaking', 'id': done_cid})
check(st == 200 and d['kind'] == 'picture' and d['scene_vi'] and len(d['vocab']) >= 5 and len(d['turns']) == 3, 'review speaking: bài mô tả ảnh kèm cảnh + từ gợi ý')
new_only = next(i for i in call(pw.library_api, query={'skill': 'speaking'})[1]['items'] if i['state'] == 'new')
st, d = call(pw.review_api, query={'skill': 'speaking', 'id': new_only['id']})
check(st == 404 and d['error'] == 'no_result', 'review speaking: đề chưa nói → 404 (chưa có kết quả)')
config.CLOUDFLARE_CREDENTIALS = [(1, 'tok', 'acc')]
image.lesson_image = lambda content, level: JPG
st, d = call(pw.speaking_new_api, {'kind': 'picture'})
pcid = d['challenge']['id']
check(st == 200 and pcid and (config.DATA_DIR / 'practice_images' / f'speaking_{pcid}.bin').exists(), 'picture: ảnh vừa vẽ được lưu trên máy')
image.lesson_image = boom
st, d = call(pw.open_api, {'skill': 'speaking', 'id': pcid})
check(st == 200 and d['kind'] == 'picture' and base64.b64decode(d['image_data']) == JPG and d['image_note'] == '' and d['scene_vi'] and len(d['vocab']) >= 5, 'open picture: dùng lại ảnh + cảnh đã lưu, không vẽ lại')
check(d['challenge']['id'] == pcid and d['challenge']['prompt_en'].startswith('Describe la imagen'), 'open picture: đúng cảnh của đề cũ')
for n in range(900, 925):
    pw._image_save(n, JPG)
imgs = list((config.DATA_DIR / 'practice_images').glob('speaking_*.bin'))
check(len(imgs) <= pw._MAX_IMAGES, f'picture: chỉ giữ {pw._MAX_IMAGES} ảnh gần nhất ({len(imgs)} file)')
image.lesson_image = lambda content, level: JPG
st, d = call(pw.open_api, {'skill': 'speaking', 'id': pcid})
check(st == 200 and d['image_data'] and (config.DATA_DIR / 'practice_images' / f'speaking_{pcid}.bin').exists(), 'open picture: ảnh bị xóa do vượt giới hạn → vẽ lại và lưu lại')

print('== Kho bài: Luyện nghe ==')
LS, _new = learner.create_listening_lesson('B1', 'The lost wallet', 'daily life', 'Someone finds a wallet', 'I found a wallet near the bus stop. ' * 8, QS, VOC)
LA = learner.create_listening_attempt(U, LS['id'], 'B1', LS['title'], 'daily life', LS['situation'], LS['transcript'], QS, VOC, '')
learner.start_listening_attempt(LA)
call(pw.listening_answer_api, {'attempt_id': LA, 'index': 0, 'answer': 'B'})
call(pw.listening_answer_api, {'attempt_id': LA, 'index': 1, 'answer': 'A'})
audio_calls = []


async def fake_audio_for_lesson(lesson):
    audio_calls.append(lesson['id'])
    return b'ID3\x03lessonmp3'


cmd_listening._ensure_lesson_audio = fake_audio_for_lesson
st, d = call(pw.library_api, query={'skill': 'listening'})
li = next(i for i in d['items'] if i['id'] == LA)
check(st == 200 and li['state'] == 'doing' and li['progress'] == {'i': 2, 'n': 4} and li['review_id'] is None and li['title'] == 'The lost wallet', 'library listening: bài nghe dở → doing, tiến độ 2/4')
st, d = call(pw.open_api, {'skill': 'listening', 'id': LA})
check(st == 200 and d['resumed'] and d['attempt_id'] == LA and d['index'] == 2 and len(d['results']) == 2 and d['audio_data'], 'open listening: tiếp tục đúng câu 3, giữ kết quả 2 câu đã làm')
check(d['results'][0]['correct'] and d['results'][0]['right'] == 'B' and not d['results'][1]['correct'] and d['results'][1]['right'] == 'C' and d['results'][1]['explanation'] == 'Vì 1.', 'open listening: kết quả câu cũ kèm đáp án + giải thích')
check(all(set(q) == {'question', 'options'} for q in d['questions']) and 'answer' not in json.dumps(d['questions']), 'open listening: câu hỏi vẫn không lộ đáp án')
check(learner.get_listening_attempt(LA)['current_index'] == 2, 'open listening: mở lại KHÔNG đặt lại tiến độ về câu 1')
st, d = call(pw.review_api, query={'skill': 'listening', 'id': LA})
check(st == 404 and d['error'] == 'no_result', 'review listening: bài chưa xong → 404')
call(pw.listening_answer_api, {'attempt_id': LA, 'index': 2, 'answer': 'D'})
call(pw.listening_answer_api, {'attempt_id': LA, 'index': 3, 'answer': 'A'})
st, d = call(pw.library_api, query={'skill': 'listening'})
li = next(i for i in d['items'] if i['id'] == LA)
check(li['state'] == 'done' and li['score'] == 75 and li['review_id'] == LA and li['tries'] == 1 and li['progress'] is None, 'library listening: xong → done 75%, xem lại được')
st, d = call(pw.review_api, query={'skill': 'listening', 'id': LA})
check(st == 200 and d['score'] == 75 and d['correct_count'] == 3 and len(d['items']) == 4 and 'wallet' in d['transcript'] and d['vocabulary'][0]['word'] == 'delay', 'review listening: điểm + bản ghi chữ + từ vựng')
check(d['items'][1]['picked'] == 'A' and d['items'][1]['right'] == 'C' and not d['items'][1]['correct'] and d['items'][0]['correct'], 'review listening: từng câu có đáp án đã chọn / đúng / giải thích')
before = raw('SELECT COUNT(*) n FROM listening_lessons')[0]['n']
st, d = call(pw.open_api, {'skill': 'listening', 'id': LA})
check(st == 200 and not d['resumed'] and d['attempt_id'] != LA and d['index'] == 0 and d['results'] == [], 'open listening: bài đã xong → nghe lại từ đầu bằng lượt mới')
check(raw('SELECT COUNT(*) n FROM listening_lessons')[0]['n'] == before and learner.get_listening_attempt(d['attempt_id'])['lesson_id'] == LS['id'], 'open listening: dùng lại bài cũ, không tạo bài nghe mới')
check(learner.get_listening_attempt(d['attempt_id'])['status'] == 'active', 'open listening: lượt mới ở trạng thái đang làm')
st, d = call(pw.library_api, query={'skill': 'listening'})
rows = [i for i in d['items'] if i['title'] == 'The lost wallet']
check(len(rows) == 1 and rows[0]['state'] == 'done' and rows[0]['review_id'] == LA and rows[0]['score'] == 75 and rows[0]['tries'] == 1, 'library listening: một dòng cho một bài; lượt nghe lại chưa làm câu nào vẫn tính là đã xong, giữ điểm cao nhất')
redo_aid = rows[0]['id']
call(pw.listening_answer_api, {'attempt_id': redo_aid, 'index': 0, 'answer': 'B'})
st, d = call(pw.library_api, query={'skill': 'listening'})
rows = [i for i in d['items'] if i['title'] == 'The lost wallet']
check(len(rows) == 1 and rows[0]['state'] == 'doing' and rows[0]['progress'] == {'i': 1, 'n': 4} and rows[0]['review_id'] == LA and rows[0]['score'] == 75, 'library listening: làm dở lượt nghe lại → doing 1/4, vẫn xem lại được lượt trước')
st, d = call(pw.open_api, {'skill': 'listening', 'id': other})
check(st == 404, 'open listening: bài của người khác → 404')
st, d = call(pw.open_api, {'skill': 'listening', 'id': 'x'})
check(st == 400 and d['error'] == 'bad_id', 'open: mã sai → 400')
st, d = call(pw.open_api, {'skill': 'flying', 'id': 1})
check(st == 400 and d['error'] == 'bad_skill', 'open: kỹ năng lạ → 400')

print('== Kho bài: Luyện viết ==')
wc2 = {'title': 'My hometown', 'prompt_en': 'Write a paragraph about your hometown and say what you like most about living there.', 'prompt_vi': 'Viết về quê hương.',
       'requirements': ['Say where it is', 'Give two reasons'], 'vocabulary': ['peaceful', 'neighbour'], 'grammar_focus': 'present simple'}
ai.generate_json = lambda prompt, timeout=90, profile=None, max_output_tokens=None: dict(wc2)
st, d = call(pw.writing_new_api, {'mode': 'paragraph'})
WA = d['attempt_id']
WCID = d['challenge']['id']
st, d = call(pw.library_api, query={'skill': 'writing'})
wi = next(i for i in d['items'] if i['id'] == WA)
check(st == 200 and wi['state'] == 'doing' and wi['review_id'] is None and wi['draft_key'] == f'c{WCID}' and wi['title'] == 'My hometown' and wi['kind'] == 'paragraph', 'library writing: đề mới chưa nộp → doing, có khóa bản nháp theo đề')
ai.generate_json = lambda *a, **k: (_ for _ in ()).throw(AssertionError('mở lại đề viết đã lưu không được gọi AI'))
st, d = call(pw.open_api, {'skill': 'writing', 'id': WA})
check(st == 200 and d['resumed'] and d['attempt_id'] == WA and d['challenge']['id'] == WCID and d['challenge']['requirements'] == wc2['requirements'] and d['target']['min'] == 80, 'open writing: tiếp tục đúng lượt đang viết, đủ yêu cầu + độ dài B1')
HOME_TEXT = 'My hometown is a small village near the sea. I like it because it is peaceful and my neighbours are very kind to everyone.'
res['score_10'] = 6.0
res['criteria'] = {'task': 6, 'grammar': 6, 'vocabulary': 6, 'structure': 6, 'spelling': 6}
ai.generate_json = fake_write
st, d = call(pw.writing_submit_api, {'attempt_id': WA, 'text': HOME_TEXT})
check(st == 200 and d['score'] == 6.0 and d['previous'] is None, 'writing: nộp lần đầu → chưa có điểm lần trước')
st, d = call(pw.library_api, query={'skill': 'writing'})
wi = next(i for i in d['items'] if i['id'] == WA)
check(wi['state'] == 'done' and wi['score'] == 6.0 and wi['review_id'] == WA and wi['tries'] == 1, 'library writing: chấm xong → done 6.0, xem lại được')
st, d = call(pw.review_api, query={'skill': 'writing', 'id': WA})
check(st == 200 and d['text'] == HOME_TEXT and d['score'] == 6.0 and d['mode_label'] == 'Đoạn văn' and d['prompt_vi'] == 'Viết về quê hương.', 'review writing: bài đã nộp + đề bài')
check(d['previous'] is None and d['target'] == {'min': 80, 'max': 130}, 'review writing: lần đầu chưa có điểm trước; có độ dài khuyến nghị')
check(d['corrected'] and d['model_answer'] and d['feedback']['grammar'] and d['strengths'] and d['improvements'] and d['next_task'] and d['words'] >= 20, 'review writing: bản sửa + nhận xét + bài mẫu được giữ')
st, d = call(pw.open_api, {'skill': 'writing', 'id': WA})
WB = d['attempt_id']
check(st == 200 and not d['resumed'] and WB != WA and d['challenge']['id'] == WCID and learner.get_writing_attempt(WB)['status'] == 'started', 'open writing: đề đã chấm → viết lại bằng lượt mới cùng đề')
st, d = call(pw.library_api, query={'skill': 'writing'})
rows = [i for i in d['items'] if i['title'] == 'My hometown']
check(len(rows) == 1 and rows[0]['id'] == WB and rows[0]['state'] == 'done' and rows[0]['score'] == 6.0 and rows[0]['review_id'] == WA, 'library writing: một dòng cho một đề; lượt viết lại chưa nộp vẫn tính đã chấm, giữ điểm cũ + xem lại được')
res['score_10'] = 8.0
st, d = call(pw.writing_submit_api, {'attempt_id': WB, 'text': HOME_TEXT + ' Everyone knows each other.'})
check(st == 200 and d['previous'] == 6.0 and d['score'] == 8.0 and 'REVISION' in prompts[-1], 'writing: viết lại từ Kho bài → so với điểm lần trước của cùng đề')
st, d = call(pw.review_api, query={'skill': 'writing', 'id': WB})
check(st == 200 and [h['score'] for h in d['history']] == [8.0, 6.0] and d['previous'] == 6.0, 'review writing: lịch sử các lần viết của đề + điểm lần trước')
st, d = call(pw.review_api, query={'skill': 'writing', 'id': 99999})
check(st == 404, 'review writing: không có bài → 404')

print('== Kho bài: Kiểm tra ==')
ai.generate_json = lambda *a, **k: (_ for _ in ()).throw(AssertionError('không được gọi AI'))
st, d = call(pw.quiz_start_api, {'topic': 'grammar', 'count': 10})
SID = d['set_id']
QN = d['questions']
check(st == 200 and SID and d['picks'] == [] and d['index'] == 0 and (config.DATA_DIR / 'practice_state' / 'quiz_sets.json').exists(), 'quiz/start: bộ câu được lưu (set_id)')
st, d = call(pw.library_api, query={'skill': 'quiz'})
qi = next(i for i in d['items'] if i['id'] == SID)
check(st == 200 and qi['state'] == 'doing' and qi['progress'] == {'i': 0, 'n': 10} and qi['title'] == 'Ngữ pháp', 'library quiz: bộ mới → doing 0/10')
picks = [q['answer'] for q in QN[:4]]
st, d = call(pw.quiz_progress_api, {'set_id': SID, 'picks': picks})
check(st == 200, 'quiz/progress: lưu 4 câu đã trả lời')
st, d = call(pw.quiz_progress_api, {'set_id': SID, 'picks': [9]})
check(st == 400 and d['error'] == 'bad_picks', 'quiz/progress: lựa chọn ngoài phạm vi → 400')
st, d = call(pw.quiz_progress_api, {'set_id': 424242, 'picks': []})
check(st == 404 and d['error'] == 'not_found', 'quiz/progress: bộ không tồn tại → 404')
st, d = call(pw.open_api, {'skill': 'quiz', 'id': SID})
check(st == 200 and d['resumed'] and d['set_id'] == SID and d['picks'] == picks and d['index'] == 4 and len(d['questions']) == 10, 'open quiz: tiếp tục đúng câu 5 với các lựa chọn đã lưu')
check(raw("SELECT COUNT(*) n FROM sessions WHERE chat_id=? AND mode='quiz'", (U,))[0]['n'] == 2, 'quiz: chưa nộp thì chưa tính vào Tiến độ')
st, d = call(pw.review_api, query={'skill': 'quiz', 'id': SID})
check(st == 404 and d['error'] == 'no_result', 'review quiz: bộ chưa xong → 404')
full = picks + [(q['answer'] + 1) % len(q['options']) for q in QN[4:]]
n_sessions = raw("SELECT COUNT(*) n FROM sessions WHERE chat_id=? AND mode='quiz'", (U,))[0]['n']
st, d = call(pw.quiz_finish_api, {'set_id': SID, 'topic': 'grammar', 'total': 10, 'correct': 10, 'picks': full})
check(st == 200 and d['correct'] == 4 and d['total'] == 10 and d['score'] == 40, 'quiz/finish: điểm tính từ đáp án đã lưu, không tin số "10/10" do trang gửi')
check(raw("SELECT COUNT(*) n FROM sessions WHERE chat_id=? AND mode='quiz'", (U,))[0]['n'] == n_sessions + 1, 'quiz/finish: ghi một lượt vào Tiến độ')
st, d = call(pw.quiz_finish_api, {'set_id': SID, 'topic': 'grammar', 'picks': full})
check(st == 200 and d['correct'] == 4 and raw("SELECT COUNT(*) n FROM sessions WHERE chat_id=? AND mode='quiz'", (U,))[0]['n'] == n_sessions + 1, 'quiz/finish: nộp lại bộ đã đóng không cộng thêm lượt')
st, d = call(pw.review_api, query={'skill': 'quiz', 'id': SID})
check(st == 200 and d['score'] == 40 and d['correct'] == 4 and len(d['questions']) == 10 and d['questions'][0]['pick'] == QN[0]['answer'] and d['questions'][5]['pick'] != QN[5]['answer'], 'review quiz: từng câu có lựa chọn + đáp án + giải thích')
st, d = call(pw.open_api, {'skill': 'quiz', 'id': SID})
SID2 = d['set_id']
check(st == 200 and not d['resumed'] and SID2 != SID and d['picks'] == [] and d['index'] == 0 and [q['question'] for q in d['questions']] == [q['question'] for q in QN], 'open quiz: bộ đã xong → làm lại cùng bộ câu (bộ mới)')
st, d = call(pw.library_api, query={'skill': 'quiz'})
rows = [i for i in d['items'] if i['title'] == 'Ngữ pháp' and i['id'] in (SID, SID2)]
check(len(rows) == 1 and rows[0]['id'] == SID2 and rows[0]['state'] == 'done' and rows[0]['score'] == 40 and rows[0]['review_id'] == SID and rows[0]['tries'] == 1, 'library quiz: lần làm lại gộp một dòng; chưa trả lời câu nào vẫn tính đã xong, giữ điểm cao nhất + xem lại được')
call(pw.quiz_progress_api, {'set_id': SID2, 'picks': [0, 1]})
st, d = call(pw.library_api, query={'skill': 'quiz'})
qi = next(i for i in d['items'] if i['id'] == SID2)
check(qi['state'] == 'doing' and qi['progress'] == {'i': 2, 'n': 10} and qi['review_id'] == SID, 'library quiz: làm dở lượt làm lại → doing 2/10, vẫn xem lại được lượt trước')
st, d = call(pw.quiz_finish_api, {'set_id': 'zz', 'topic': 'grammar'})
check(st == 400 and d['error'] == 'bad_set', 'quiz/finish: set_id sai → 400')
for n in range(30):
    pw._qs_create('vocab', 'Từ vựng', 'B1', QN[:5], None)
    pw._qs_update(pw._qs_load()[0]['id'], [0])
check(len(pw._qs_load()) <= pw._MAX_SETS, f'quiz: chỉ giữ {pw._MAX_SETS} bộ gần nhất ({len(pw._qs_load())})')
empty_before = len([x for x in pw._qs_load() if x['status'] == 'active' and not x['picks']])
pw._qs_create('mixed', 'Tổng hợp', 'B1', QN[:5], None)
pw._qs_create('mixed', 'Tổng hợp', 'B1', QN[:5], None)
check(len([x for x in pw._qs_load() if x['status'] == 'active' and not x['picks']]) == 1, 'quiz: bộ mở ra mà chưa làm câu nào bị thay bằng bộ mới (không tích rác)')
tmp_store = config.DATA_DIR / 'practice_state' / 'quiz_sets.json'
tmp_store.write_text('{hỏng', encoding='utf-8')
check(pw._qs_load() == [], 'quiz: tệp lưu hỏng → coi như trống, không làm sập trang')
st, d = call(pw.library_api, query={'skill': 'quiz'})
check(st == 200 and d['items'] == [], 'library quiz: tệp hỏng → danh sách trống, vẫn 200')
st, d = call(pw.library_api, query={'skill': 'nope'})
check(st == 400 and d['error'] == 'bad_skill', 'library: kỹ năng lạ → 400')

shutil.rmtree(TMP, ignore_errors=True)
bad = results.count(False)
print(f'\n{len(results) - bad}/{len(results)} kiểm tra đạt')
sys.exit(1 if bad else 0)
