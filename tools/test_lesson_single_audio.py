#!/usr/bin/env python3
import base64
import json
import os
import shutil
import sqlite3
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BOT = APP / 'bot'
sys.path[:0] = [str(BOT), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
os.chdir(BOT)
from system import config, learner, tts, lesson_audio, lesson_factory, model_registry as reg
import logging
config.logger.setLevel(logging.CRITICAL)

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


TMP = Path(tempfile.mkdtemp(prefix='gd7_'))
config.DATA_DIR = TMP / 'data'
config.TEMP_DIR = TMP / 'temp'
config.DATA_DIR.mkdir(parents=True)
config.TEMP_DIR.mkdir(parents=True)
learner.DB_PATH = config.DATA_DIR / 'vozneli.db'
learner._DB_INITIALIZED = False
learner.init_db()
if hasattr(reg, 'set_persistence'):
    reg.set_persistence(None)


def cols(path=None):
    c = sqlite3.connect(str(path or learner.DB_PATH))
    out = {r[1] for r in c.execute('PRAGMA table_info(shared_lessons)')}
    c.close()
    return out


NEW_COLS = {'audio_main_path', 'audio_timeline_json', 'audio_format'}

check(NEW_COLS <= cols() and {'audio_en_path', 'audio_vi_path'} <= cols(), 'DB mới: có 3 cột nullable mới, vẫn giữ audio_en_path/audio_vi_path')
c = learner.db()
try:
    learner._migrate_shared_lessons(c)
    learner._migrate_shared_lessons(c)
    c.commit()
    twice = True
except Exception as e:
    twice = repr(e)
c.close()
check(twice is True, 'migration thêm cột chạy thêm 2 lần không lỗi')

OLD_DB = TMP / 'old.db'
c = sqlite3.connect(str(OLD_DB))
c.execute("CREATE TABLE shared_lessons(id INTEGER PRIMARY KEY AUTOINCREMENT, level TEXT NOT NULL, category TEXT, theme TEXT, title TEXT NOT NULL, content_json TEXT NOT NULL, content_hash TEXT UNIQUE NOT NULL, quality_score REAL DEFAULT 0, status TEXT DEFAULT 'published', created_at REAL NOT NULL, published_at REAL, usage_count INTEGER DEFAULT 0, last_used_at REAL, audio_en_path TEXT, audio_vi_path TEXT, audio_voice TEXT, image_path TEXT, place_id TEXT, place TEXT, place_category TEXT, situation_id TEXT, situation TEXT)")
c.execute("INSERT INTO shared_lessons(level,title,content_json,content_hash,created_at,audio_en_path,audio_vi_path,image_path) VALUES('A2','Old','{}','h-old',1,'/x/en.mp3','/x/vi.mp3','/x/i.jpg')")
c.commit()
c.close()
c = sqlite3.connect(str(OLD_DB))
c.row_factory = sqlite3.Row
learner._migrate_shared_lessons(c)
learner._migrate_shared_lessons(c)
c.commit()
row = dict(c.execute('SELECT * FROM shared_lessons WHERE content_hash=?', ('h-old',)).fetchone())
c.close()
check(NEW_COLS <= cols(OLD_DB) and row['audio_en_path'] == '/x/en.mp3' and row['audio_main_path'] is None,
      'DB cũ: thêm cột (2 lần), dữ liệu cũ giữ nguyên, cột mới NULL')

from system import voice_catalog, vip_lesson

KEYS = ['AIzaKEY_A_0000000000000001', 'AIzaKEY_B_0000000000000002', 'AIzaKEY_C_0000000000000003']
config.GEMINI_KEYS[:] = KEYS
MODELS = {'order': ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']}
tts.tts_model_order = lambda style=None, prefer_fast=False: list(MODELS['order'])
posts = []
gets = []
RULE = {'mode': 'ok'}


class Resp:
    def __init__(self, status, data):
        self.status_code = status
        self._d = data
        self.text = json.dumps(data)

    def json(self):
        return self._d


def wav_b64(seconds=2.0):
    import io
    import wave
    bio = io.BytesIO()
    with wave.open(bio, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(b'\x10\x00' * int(24000 * seconds))
    return base64.b64encode(bio.getvalue()).decode()


AMP = {'male': 4000, 'female': 9000}


def speech_b64(body):
    import io
    import wave
    voice = body['generation_config']['speech_config'][0]['voice']
    amp = AMP['male' if voice in voice_catalog.MULTI_SPEAKER_VOICES['male'] else 'female']
    out = bytearray()
    for item in body['input'][0]['content']:
        for i in range(int(24000 * (0.2 + len(item['text'].replace(' <long pause>', '')) / 14))):
            out += (amp if (i // 25) % 2 else -amp).to_bytes(2, 'little', signed=True)
        out += bytes(int(24000 * 1.6) * 2)
    bio = io.BytesIO()
    with wave.open(bio, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(24000)
        w.writeframes(bytes(out))
    return base64.b64encode(bio.getvalue()).decode()


def clip_levels(wav):
    import array
    import io
    import wave
    with wave.open(io.BytesIO(wav)) as w:
        a = array.array('h', w.readframes(w.getnframes()))
    out, quiet = [], 0
    for i in range(0, len(a), 480):
        peak = max(map(abs, a[i:i + 480]))
        if peak < 500:
            quiet += 1
            continue
        if not out or quiet >= 22:
            out.append(peak)
        quiet = 0
    return out


def voices_sent():
    return [p['body']['generation_config']['speech_config'][0]['voice'] for p in posts]


def fake_post(url, headers=None, json=None, timeout=None):
    posts.append({'url': url, 'key': (headers or {}).get('x-goog-api-key'), 'body': json})
    m = RULE['mode']
    if m == 'timeout':
        raise TimeoutError('read timed out')
    if m == 'empty':
        return Resp(200, {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': 'no audio'}]}]})
    if isinstance(m, int):
        return Resp(m, {'error': {'code': m, 'message': 'Resource has been exhausted (e.g. check quota).' if m == 429 else 'boom'}})
    single = isinstance((json.get('generation_config') or {}).get('speech_config'), list)
    data = speech_b64(json) if single and m != 'mute' else wav_b64()
    return Resp(200, {'steps': [{'type': 'model_output', 'content': [{'type': 'audio', 'mime_type': 'audio/wav', 'data': data}]}]})


VOICE_PAGES = {
    None: {'voices': [{'id': 'Puck', 'display_name': 'Puck', 'gender': 'male', 'type': 'prebuilt', 'language_code': 'en-US'},
                      {'id': 'Charon', 'gender': 'male', 'type': 'prebuilt'},
                      {'id': 'Fenrir', 'gender': 'female', 'type': 'prebuilt'},
                      {'id': 'Kore', 'gender': 'female', 'type': 'prebuilt'},
                      {'id': 'Zephyr', 'gender': '', 'type': 'prebuilt'},
                      {'id': 'NovaExtended', 'gender': 'female', 'type': 'prebuilt'}],
           'next_page_token': 'p2'},
    'p2': {'voices': [{'id': 'Aoede', 'gender': 'female', 'type': 'prebuilt'}, {'id': 'Orus', 'gender': 'male', 'type': 'prebuilt'},
                      {'id': 'voice_custom1', 'gender': 'male', 'type': 'prompted'}]},
}


def fake_get(url, headers=None, timeout=None):
    gets.append(url)
    token = url.split('page_token=')[1] if 'page_token=' in url else None
    return Resp(200, VOICE_PAGES[token])


tts.requests.post = fake_post
voice_catalog.requests.get = fake_get


def reset_tts(mode='ok'):
    posts.clear()
    tts._KEY_MODEL_QUOTA.clear()
    tts._UNAVAILABLE.clear()
    RULE['mode'] = mode


def ch(cid, name, gender, personality='friendly', style='natural pace'):
    return {'character_id': cid, 'name': name, 'gender': gender, 'personality': personality, 'speaking_style': style}


def turn(c, text, emotion='calm', delivery='clear'):
    return {'character_id': c['character_id'], 'speaker': c['name'], 'gender': c['gender'], 'emotion': emotion, 'delivery': delivery, 'text': text}


def lesson_of(pairs, intro='Chào bạn, hôm nay mình học gọi món.'):
    chars = []
    for a, b in pairs:
        for c in (a, b):
            if c not in chars:
                chars.append(c)
    sits = [{'title': f'Scene {i + 1}', 'context_vi': f'Tình huống {i + 1}.', 'dialogue': [turn(a, f'Hello, I am {a["name"]}.'), turn(b, f'Hi {a["name"]}, nice to meet you.'), turn(a, 'Could you help me?')]}
            for i, (a, b) in enumerate(pairs)]
    return {'title': 'T', 'support_lang': 'vi', 'introduction_vi': intro, 'characters': chars, 'situations': sits,
            'dialogue': [dict(t) for s in sits for t in s['dialogue']]}


TOM, ANNA, DAVID = ch('c1', 'Tom', 'male', 'calm, thoughtful', 'measured pace, polite'), ch('c2', 'Anna', 'female', 'warm', 'gentle, warm'), ch('c3', 'David', 'male', 'confident', 'energetic, expressive')
LISA, JAMES, EMMA = ch('c4', 'Lisa', 'female', 'direct', 'confident, direct'), ch('c5', 'James', 'male', 'humorous', 'relaxed, informal'), ch('c6', 'Emma', 'female', 'shy', 'hesitant, slower')
PROFILE = {'male_voice_id': 'Charon', 'female_voice_id': 'Kore', 'male_voice_gender': 'male', 'female_voice_gender': 'female',
           'catalog_version': voice_catalog.CATALOG_VERSION, 'catalog_source': 'registry', 'selected_at': 1}


def channels(script):
    out = {}
    for s in script['segments']:
        if s['type'] == 'dialogue_line':
            out.setdefault(s['speaker'], set()).add(s['channel'])
    return out


print('Test 1 — 6 nhân vật / 3 tình huống')
six = lesson_of([(TOM, ANNA), (DAVID, LISA), (JAMES, EMMA)])
sc6 = lesson_audio.build_main_script(six, 'lily')
plan6 = lesson_audio.voice_plan(sc6, PROFILE)
check(not sc6['character_errors'] and len(sc6['characters']) == 6, 'registry toàn bài: 6 nhân vật, không lỗi')
check(channels(sc6) == {'Tom': {'S1'}, 'David': {'S1'}, 'James': {'S1'}, 'Anna': {'S2'}, 'Lisa': {'S2'}, 'Emma': {'S2'}}, 'nam → S1, nữ → S2 ở mọi tình huống')
check(plan6['mode'] == 'multi' and plan6['voice_identities'] == 2 and [(s['speaker'], s['voice']) for s in plan6['speakers']] == [('S1', 'Charon'), ('S2', 'Kore')],
      'đúng 2 giọng: Tom/David/James = Charon, Anna/Lisa/Emma = Kore')
reset_tts()
wav, info = tts.synthesize_lesson(plan6, 'vi-VN')
check(len(posts) == 2 and voices_sent() == ['Charon', 'Kore'] and wav[:4] == b'RIFF' and info['synthesis_requests'] == 2 and info['voice'] == 'S1=Charon+S2=Kore' and info['voice_split'] == 'ok',
      'mỗi giọng một request một-người-nói → ghép thành một WAV')
check(clip_levels(wav) == [AMP['male' if x['channel'] == 'S1' else 'female'] for x in sc6['segments']], 'mỗi đoạn trong WAV đúng giọng theo giới, đúng thứ tự hội thoại')
reset_tts('mute')
wav_m, info_m = tts.synthesize_lesson(plan6, 'vi-VN')
check(len(posts) == 2 and info_m['voice_split'] == 'fallback' and info_m['synthesis_requests'] == 2 and 'speakers' in posts[1]['body']['generation_config']['speech_config'],
      'không tách được từng câu → đọc chung một lượt 2 giọng, có đánh dấu')

print('Test 2 — cùng giới trong một tình huống')
same = lesson_of([(TOM, DAVID), (ANNA, LISA)])
scs = lesson_audio.build_main_script(same, 'lily')
check(not scs['character_errors'] and channels(scs) == {'Tom': {'S1'}, 'David': {'S1'}, 'Anna': {'S2'}, 'Lisa': {'S2'}}, 'Tom+David dùng S1, Anna+Lisa dùng S2 – không đổi kênh theo cảnh')
plans = lesson_audio.voice_plan(scs, PROFILE)
check(plans['voice_identities'] == 2 and {s['voice'] for s in plans['speakers']} == {'Charon', 'Kore'}, 'không thêm giọng cùng giới thứ hai')

print('Test 3 / 4 — chỉ nam / chỉ nữ')
males = lesson_of([(TOM, DAVID), (JAMES, TOM)])
plm = lesson_audio.voice_plan(lesson_audio.build_main_script(males, 'leo'), PROFILE)
check(plm['mode'] == 'single' and plm['voice'] == 'Charon' and plm['voice_identities'] == 1, 'toàn nam + thầy Leo: một giọng nam duy nhất')
reset_tts()
tts.synthesize_lesson(plm)
bm = posts[0]['body']
check(len(posts) == 1 and bm['generation_config']['speech_config'] == [{'voice': 'Charon'}]
      and all('speaker' not in a for c in bm['input'][0]['content'] for a in c.get('annotations') or []), 'request một giọng: speech_config [{voice}], không có speaker')
fem = lesson_of([(ANNA, LISA), (EMMA, ANNA)])
plf = lesson_audio.voice_plan(lesson_audio.build_main_script(fem, 'lily'), PROFILE)
check(plf['mode'] == 'single' and plf['voice'] == 'Kore' and plf['voice_identities'] == 1, 'toàn nữ + cô Lily: một giọng nữ duy nhất')

print('Test 5 / 6 — cô Lily / thầy Leo dẫn bài')
lily = lesson_audio.build_main_script(six, 'lily')
leo = lesson_audio.build_main_script(six, {'id': 'leo', 'gender': 'female'})
nar = lambda sc: {s['channel'] for s in sc['segments'] if s['type'] != 'dialogue_line'}
check(nar(lily) == {'S2'} and lily['teacher'] == {'id': 'lily', 'gender': 'female'}, 'Lily: mọi lời dẫn/ngữ cảnh dùng S2 (giọng nữ chung)')
check(nar(leo) == {'S1'} and leo['teacher'] == {'id': 'leo', 'gender': 'male'}, 'Leo: lời dẫn dùng S1; giới tính lấy theo cấu hình giáo viên, không theo giá trị truyền sai')
check(lesson_audio.resolve_teacher('xyz') == {'id': 'lily', 'gender': 'female'}, 'giáo viên lạ → mặc định Lily, không ngẫu nhiên')
mixed_leo = lesson_audio.voice_plan(lesson_audio.build_main_script(fem, 'leo'), PROFILE)
check(mixed_leo['mode'] == 'multi' and mixed_leo['voice_identities'] == 2, 'toàn nữ nhưng thầy Leo dẫn: bật thêm giọng nam (đúng 2 giọng)')

print('Test 7 — danh mục giọng Gemini + chọn ngẫu nhiên')
voice_catalog._STATE.update(catalog=None, checked_at=0.0)
gets.clear()
cat = voice_catalog.refresh(force=True)
pools = voice_catalog.eligible(cat)
check(len(gets) == 2 and 'page_token=p2' in gets[1] and 'type=prebuilt' in gets[0] and cat['source'] == 'network', 'ListVoices: lọc type=prebuilt, đọc đủ 2 trang (page_token)')
check(pools == {'male': ['Puck', 'Charon', 'Orus'], 'female': ['Kore', 'Aoede']},
      f'chỉ nhận giọng có giới tính khớp metadata + hỗ trợ multi-speaker (loại Fenrir sai giới, Zephyr thiếu giới, giọng mở rộng/tùy chỉnh) {pools}')
check(json.loads((Path(config.DATA_DIR) / 'voice_catalog.json').read_text())['source'] == 'network', 'lưu cache danh mục')
gets.clear()
voice_catalog.refresh()
check(not gets, 'không gọi ListVoices lại khi cache còn hạn')
voice_catalog.requests.get = lambda *a, **k: (_ for _ in ()).throw(RuntimeError('offline'))
voice_catalog._STATE.update(catalog=None, checked_at=0.0)
check(voice_catalog.refresh(force=True)['source'] == 'network', 'ListVoices lỗi: dùng cache đã xác thực')
voice_catalog.requests.get = fake_get
check(len({(p['male_voice_id'], p['female_voice_id']) for p in [voice_catalog.select_pair(cat) for _ in range(30)]}) > 1, 'chọn ngẫu nhiên: nhiều bài nhận cặp giọng khác nhau')
picks = [voice_catalog.select_pair(cat) for _ in range(30)]
check(all(p['male_voice_id'] in pools['male'] and p['female_voice_id'] in pools['female'] and p['male_voice_gender'] == 'male' for p in picks), 'mọi cặp: nam ∈ pool nam, nữ ∈ pool nữ')
check(not voice_catalog.validate_profile(dict(PROFILE, male_voice_id='Fenrir'), cat) and not voice_catalog.validate_profile(dict(PROFILE, female_voice_id='NovaExtended'), cat)
      and not voice_catalog.validate_profile(dict(PROFILE, male_voice_id='Kore')), 'từ chối giọng sai giới / không hỗ trợ / không có trong danh mục')
try:
    voice_catalog.select_pair({'version': 'x', 'source': 'network', 'voices': [{'id': 'Puck', 'gender': 'male', 'type': 'prebuilt'}]})
    empty_err = None
except voice_catalog.VoiceCatalogError as e:
    empty_err = e
check(empty_err is not None, 'pool nữ rỗng: dừng trước khi tạo audio')
voice_catalog._STATE.update(catalog=None, checked_at=0.0)
(Path(config.DATA_DIR) / 'voice_catalog.json').unlink()
check(voice_catalog.current()['source'] == 'registry' and len(voice_catalog.eligible(voice_catalog.current())['male']) == 16
      and len(voice_catalog.eligible(voice_catalog.current())['female']) == 14, 'không có danh mục mạng: dùng registry 16 nam + 14 nữ đã phân loại')
check(len({(s['speaker'], s['voice']) for s in plan6['speakers']}) == 2 and {t['speaker'] for t in plan6['turns']} == {'S1', 'S2'}, 'trong một bài: mỗi kênh một giọng cố định cho mọi tình huống')

print('Test 9 / 10 — xung đột giới tính, thiếu danh tính')
conflict = lesson_of([(TOM, ANNA), (DAVID, LISA)])
conflict['situations'][1]['dialogue'][0] = dict(conflict['situations'][1]['dialogue'][0], character_id='c1', speaker='Tom', gender='female')
rc = lesson_audio.character_registry(conflict)
check(any(e.startswith('gender_conflict:c1') for e in rc['errors']), f'cùng character_id c1 nam rồi nữ → lỗi gender_conflict ({rc["errors"]})')
sc_conf = lesson_audio.build_main_script(conflict)
reset_tts()
check(lesson_audio.preflight_main_script(sc_conf) != '' and not posts, 'preflight chặn trước TTS (0 request)')
noname = {'title': 'x', 'situations': [{'title': 's', 'dialogue': [{'text': 'Hi.', 'gender': 'male'}, {'speaker': 'Anna', 'text': 'Hello.'}]}]}
rn = lesson_audio.character_registry(noname)
check(any(e.startswith('missing_speaker') for e in rn['errors']) and any(e.startswith('missing_gender:Anna') for e in rn['errors']), f'thiếu tên / thiếu giới tính → lỗi rõ ràng ({rn["errors"]})')
check(lesson_audio.character_registry({'situations': [{'dialogue': [{'speaker': 'Tom', 'gender': 'male', 'text': 'a'}, {'speaker': 'Ann', 'gender': 'female', 'text': 'b'}, {'speaker': 'Bob', 'gender': 'male', 'text': 'c'}]}]})['errors']
      == ['participants:1:3'], 'tình huống có 3 người → lỗi participants')
check(lesson_audio.character_registry({'characters': [TOM], 'situations': [{'dialogue': [turn(TOM, 'a'), {'speaker': 'Stranger', 'gender': 'male', 'text': 'b'}]}]})['errors']
      == ['undeclared_speaker:Stranger', 'participants:1:1'], 'người nói không có trong characters → lỗi')
check(lesson_audio.character_registry({'situations': [{'dialogue': [{'speaker': 'Anna', 'gender': 'male', 'text': 'a'}, {'speaker': 'Tom', 'gender': 'female', 'text': 'b'}]}]})['warnings']
      == ['name_gender_mismatch:Anna', 'name_gender_mismatch:Tom'] and channels(lesson_audio.build_main_script({'situations': [{'dialogue': [{'speaker': 'Anna', 'gender': 'male', 'text': 'a'}, {'speaker': 'Tom', 'gender': 'female', 'text': 'b'}]}]})) == {'Anna': {'S2'}, 'Tom': {'S1'}},
      'tên rõ giới mà gender khai báo ngược → theo tên, có cảnh báo')
swapped = {'characters': [ch('c1', 'Tom', 'female', 'calm', 'soft'), ch('c2', 'Minh Anh', 'female', 'calm', 'soft')], 'situations': [{'dialogue': [{'character_id': 'c1', 'speaker': 'Tom', 'gender': 'female', 'text': 'a'}, {'character_id': 'c2', 'speaker': 'Minh Anh', 'gender': 'female', 'text': 'b'}, {'character_id': 'c1', 'speaker': 'Tom', 'gender': 'female', 'text': 'c'}]}]}
rs = lesson_audio.apply_character_registry(swapped)
check(rs['errors'] == [] and [t['gender'] for t in swapped['situations'][0]['dialogue']] == ['male', 'female', 'male'] and [c['gender'] for c in swapped['characters']] == ['male', 'female'],
      f'bài lưu được sửa gender theo tên rõ giới; tên chung giới giữ nguyên ({rs})')
check(lesson_audio.character_registry({'situations': [{'dialogue': [{'speaker': 'Sam', 'text': 'a'}, {'speaker': 'Kim', 'text': 'b'}]}]})['errors'][:2] == ['missing_gender:Sam', 'missing_gender:Kim'],
      'không đoán giới theo thứ tự lượt nói')
raw_v = {'title': 'Cafe', 'introduction_vi': 'Hôm nay học gọi đồ uống.', 'introduction_en': 'Order a drink.', 'place': 'Cafe', 'situation': 'Ordering a drink', 'situation_context': 'At the counter',
         'characters': [ch('c1', 'Linh', 'female', 'kind', 'soft, friendly'), ch('c2', 'Barista Tom', 'male', 'busy', 'quick, cheerful')],
         'vocabulary': [{'word': w, 'meaning_vi': 'nghĩa', 'example': f'I like {w}.'} for w in ('tea', 'milk', 'cup', 'sugar', 'cake', 'menu')],
         'situations': [{'title': f'S{i}', 'context_vi': 'Ở quầy.', 'dialogue': [
             {'character_id': 'c1' if j % 2 else 'c2', 'speaker': 'Linh' if j % 2 else 'Tom', 'gender': 'F' if j % 2 else '', 'emotion': 'Curious!', 'delivery': 'politely <b>' if j % 2 else '',
              'text': 'Can I have some tea, please? [smiles]'} for j in range(5)]} for i in range(4)]}
ok_v, why_v, data_v, rep_v = vip_lesson.repair_and_validate(json.loads(json.dumps(raw_v)), {'level': 'A1', 'open_context': True})
turns_v = [t for st in data_v.get('situations') or [] for t in st.get('dialogue') or []]
check(why_v != 'not_object' and not why_v.startswith('bad_characters') and len(turns_v) == 20 and all(t['character_id'] in ('c1', 'c2') and t['gender'] == ('female' if t['character_id'] == 'c1' else 'male') for t in turns_v)
      and {t['speaker'] for t in turns_v} == {'Linh', 'Barista Tom'} and 'speaker' in rep_v, 'VIP: sửa có cấu trúc theo characters (tên + giới tính lấy từ character_id), không đoán')
check(all(t['emotion'] == 'curious' and t['delivery'] == ('politely b' if t['character_id'] == 'c1' else 'quick, cheerful') and '[' not in t['text'] for t in turns_v)
      and data_v['dialogue'] == turns_v and [c['character_id'] for c in data_v['characters']] == ['c2', 'c1'],
      'VIP: chuẩn hóa emotion/delivery (thiếu delivery lấy speaking_style), bỏ chỉ dẫn [..], dialogue[] dựng lại khớp situations')
bad_v = json.loads(json.dumps(raw_v))
bad_v.pop('characters')
for st in bad_v['situations']:
    for t in st['dialogue']:
        t.pop('character_id'); t['speaker'] = ''
ok_b, why_b, data_b, _ = vip_lesson.repair_and_validate(bad_v, {'level': 'A1', 'open_context': True})
check(not ok_b and why_b.startswith('bad_characters') and not any(t.get('speaker') in ('A', 'B') for st in data_b.get('situations') or [] for t in st.get('dialogue') or []),
      f'VIP thiếu tên người nói: từ chối (bad_characters), không thay bằng A/B ({why_b[:60]})')
conf_v = json.loads(json.dumps(raw_v))
conf_v['situations'][2]['dialogue'][1]['gender'] = 'male'
ok_c, why_c, _, _ = vip_lesson.repair_and_validate(conf_v, {'level': 'A1', 'open_context': True})
check(not ok_c and 'gender_conflict' in why_c and vip_lesson.reason_text(why_c) == vip_lesson.i18n.tr('bot.lesson_web.r_bad_characters') != vip_lesson.i18n.tr('bot.lesson_web.r_other'), f'VIP xung đột giới tính: từ chối, có lý do riêng ({why_c[:60]})')

def without_intro(extra=None):
    r = json.loads(json.dumps(raw_v))
    r.pop('introduction_vi'); r.pop('introduction_en')
    r.update(extra or {})
    return vip_lesson.repair_and_validate(r, {'level': 'A1', 'open_context': True, 'support_lang': 'fr'})


check(without_intro()[1] != 'missing_introduction' and vip_lesson.repair_and_validate(json.loads(json.dumps(raw_v)), {'level': 'A1', 'open_context': True})[2]['introduction_vi'] == 'Hôm nay học gọi đồ uống.',
      'VIP: thiếu giới thiệu không còn là lý do loại bài; nếu AI có viết thì vẫn giữ')
prompt_i = vip_lesson.build_prompt(vip_lesson.choose_descriptor('A1', '', []))
check('introduction_vi' not in prompt_i and 'introduction_en' not in prompt_i and 'study_guide_vi' not in prompt_i and '"characters" is required' in prompt_i,
      'prompt VIP không còn đòi phần giới thiệu và Lộ trình (không hiển thị, không đọc), vẫn đòi characters')
check('introduction_vi, introduction_en' in lesson_factory._prompt(lesson_factory._descriptor('A1')), 'prompt Kho bài/Telegram giữ nguyên phần giới thiệu')

print('Test 11 — cá tính khác nhau, cùng giọng')
two_m = lesson_of([(TOM, DAVID)])
sc2 = lesson_audio.build_main_script(two_m)
st_tom = {s['style'] for s in sc2['segments'] if s.get('speaker') == 'Tom'}
st_dav = {s['style'] for s in sc2['segments'] if s.get('speaker') == 'David'}
p2 = lesson_audio.voice_plan(sc2, PROFILE)
check(st_tom != st_dav and all('measured pace' in x for x in st_tom) and all('energetic' in x for x in st_dav), f'style theo lượt khác nhau theo speaking_style ({st_tom} / {st_dav})')
check(channels(sc2) == {'Tom': {'S1'}, 'David': {'S1'}} and p2['voice_identities'] == 2, 'cùng kênh S1 (giọng nam chung), không thêm giọng')
check(all('measured' not in s['text'] and 'energetic' not in s['text'] for s in sc2['segments']), 'style không nằm trong lời đọc')

print('Test 12 — payload Interactions nhiều người nói')
reset_tts()
tts.synthesize_lesson(plan6, 'vi-VN')
check(len(posts) == 2 and all(p['url'].endswith('/v1beta/interactions') and p['body']['model'] == 'gemini-3.8-flash-tts' and p['body']['response_format'] == {'type': 'audio'} for p in posts),
      'Interactions API, model 3.8 TTS, response_format audio')
by_voice = [[x for x in sc6['segments'] if x['channel'] == ch_id] for ch_id in ('S1', 'S2')]
items_of = [p['body']['input'][0]['content'] for p in posts]
check(all([i['text'] for i in items] == [x['text'] + (' <long pause>' if n < len(lines) - 1 else '') for n, x in enumerate(lines)] for items, lines in zip(items_of, by_voice)),
      'mỗi request chỉ chứa lời của một giới, đúng thứ tự, ngăn nhau bằng <long pause>')
check(all(i['annotations'] == [{'type': 'speech_metadata', 'style': x['style']}] for items, lines in zip(items_of, by_voice) for i, x in zip(items, lines)),
      'mọi part có speech_metadata {style}, không có speaker')
check([p['body']['generation_config']['speech_config'] for p in posts] == [[{'voice': 'Charon'}], [{'voice': 'Kore'}]], 'mỗi request đúng một giọng')
check(not any(i['text'].startswith(('S1:', 'S2:', '[')) or 'TTS the following' in i['text'] for items in items_of for i in items), 'không có nhãn S1:/S2:, ghi chú đạo diễn hay [..] trong lời đọc')
reset_tts('mute')
tts.synthesize_lesson(plan6, 'vi-VN')
body = posts[1]['body']
items = body['input'][0]['content']
check(len(items) == len(sc6['segments']) and all(i['text'] == x['text'] and i['annotations'][0]['speaker'] == x['channel'] for i, x in zip(items, sc6['segments']))
      and body['generation_config']['speech_config'] == {'speakers': [{'speaker': 'S1', 'voice': 'Charon'}, {'speaker': 'S2', 'voice': 'Kore'}]},
      'lượt đọc chung dự phòng: speech_metadata {speaker, style}, speech_config.speakers đúng 2 giọng S1/S2')
reset_tts()
bad_plan = dict(plan6, turns=plan6['turns'] + [{'text': 'x', 'speaker': '', 'style': ''}])
try:
    tts.synthesize_lesson(bad_plan)
    e12 = None
except tts.TTSOnceError as e:
    e12 = e
check(e12 is not None and not posts, 'lượt chưa gán người nói: từ chối trước khi gửi (0 request)')

print('Test 13 — giải thích tiếng Việt + hội thoại tiếng Anh')
langs = [(s['type'], s['language']) for s in sc6['segments']]
check(langs[0] == ('dialogue_context', 'vi-VN') and ('dialogue_line', 'en-US') in langs, 'giữ ngôn ngữ từng đoạn (vi-VN / en-US), đúng thứ tự')
check(not [t for t, _ in langs if t.startswith('guide')] and not [x for x in sc6['segments'] if x['section_id'] == 'guide'],
      'audio bài mới không còn lời đọc Lộ trình (giới thiệu, các bước, lời dặn, thử thách) – bắt đầu ngay ở Hội thoại')
check('language_code' not in json.dumps(body) and 'languageCode' not in json.dumps(body), 'không ép một language_code chung (model tự nhận ngôn ngữ từng lượt)')

print('Test 14 — HTTP 400 / lỗi / không rõ kết quả')
for mode, label, status in ((400, 'HTTP 400', 'failed'), (500, 'HTTP 500', 'failed'), (429, 'HTTP 429', 'failed'), ('empty', 'audio rỗng', 'failed'), ('timeout', 'timeout', 'unknown')):
    reset_tts(mode)
    try:
        tts.synthesize_lesson(plan6)
        err = None
    except Exception as e:
        err = e
    check(len(posts) == 1 and isinstance(err, tts.TTSOnceError) and err.status == status and err.http_requests == 1,
          f'{label}: đúng 1 request, không lùi về một giọng, không gửi dạng khác, status={status}')
reset_tts(429)
try:
    tts.synthesize_lesson(plan6)
except tts.TTSOnceError:
    pass
RULE['mode'] = 'ok'
posts.clear()
tts.synthesize_lesson(plan6)
check(len(posts) == 2 and all(p['key'] == KEYS[1] for p in posts), 'sau 429: lần tạo lại kế tiếp bỏ qua key vừa hết lượt')
MODELS['order'] = ['gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts']
reset_tts()
try:
    tts.synthesize_lesson(plan6)
    e_old = None
except tts.TTSOnceError as e:
    e_old = e
check(e_old is not None and not posts, 'chỉ có model TTS cũ (không có speech_metadata theo lượt): báo lỗi, 0 request')
MODELS['order'] = ['gemini-3.8-flash-tts', 'gemini-3.8-flash-lite-tts']

print('Test 17 — giới hạn kích thước')
long_l = lesson_of([(TOM, ANNA), (TOM, ANNA)])
long_l['study_guide_vi'] = {'hook': 'Mở đầu. ' * 40, 'steps': [{'title': f'Bước {i}', 'action': 'Làm theo hướng dẫn thật kỹ. ' * 30} for i in range(5)], 'speaking_coach': 'Nói rõ.', 'challenge': 'Thử thách.'}
for i, sit in enumerate(long_l['situations']):
    sit['context_vi'] = f'Bối cảnh {i + 1}. ' + 'Mô tả tình huống thật chi tiết. ' * 40
full_sc = lesson_audio.build_main_script(long_l)
fit = lesson_audio.fit_script(full_sc, max_chars=1500)
kept = [s['type'] for s in fit['segments']]
no_guide = dict(long_l, introduction_vi='', study_guide_vi=None)
check(not [x for x in full_sc['segments'] if x['type'].startswith('guide')] and full_sc['charCount'] == lesson_audio.build_main_script(no_guide)['charCount'],
      f'Lộ trình + lời giới thiệu dài không làm audio dài thêm ({full_sc["charCount"]} ký tự)')
check(full_sc['charCount'] > 1500 and fit['charCount'] <= 1500 and fit['condensed'][:1] == ['ctx-s2'] and kept.count('dialogue_line') == 6,
      f'rút gọn: bỏ lời dẫn bối cảnh từ cuối, giữ đủ hội thoại ({fit["condensed"]})')
huge = lesson_of([(TOM, ANNA)])
huge['situations'][0]['dialogue'][0]['text'] = 'Very long line. ' * 700
hs = lesson_audio.fit_script(lesson_audio.build_main_script(huge))
reset_tts()
reason = lesson_audio.preflight_main_script(hs)
check(reason and hs['charCount'] > lesson_audio.SINGLE_TTS_MAX_CHARS and any(s['text'].startswith('Very long') for s in hs['segments']) and not posts,
      'vượt giới hạn dù đã rút gọn: dừng trước TTS, không cắt hội thoại, không chia nhiều request')
check(lesson_audio.preflight_main_script(lesson_audio.build_main_script(six), max_tokens=50) != '', 'vượt giới hạn token đầu vào (8192 theo tài liệu): chặn trước TTS')

print('Test 18 — đếm request')
before = tts.TTS_STATS['lesson_synthesis_requests']
reset_tts()
tts.synthesize_lesson(plan6)
check(tts.TTS_STATS['lesson_synthesis_requests'] == before + 2 and len(posts) == 2, 'TTS_STATS đếm đúng số request tổng hợp (mỗi giọng 1)')


def lesson(title, level):
    chars = [ch('c1', 'Waiter Tom', 'male', 'polite, busy', 'quick, polite'), ch('c2', 'Guest Anna', 'female', 'curious', 'warm, unhurried')]
    sits = []
    for i in range(3):
        sits.append({'title': f'Scene {i + 1}', 'context_vi': f'Bối cảnh {i + 1} của {title}.', 'context_en': f'Context {i + 1}.',
                     'dialogue': [turn(chars[1 - j % 2], f'{title} line {i + 1}.{j + 1}, could you help me please?') for j in range(6)]})
    flat = [dict(t) for s in sits for t in s['dialogue']]
    return {'title': title, 'level': level, 'introduction_vi': f'Hôm nay học {title}.', 'introduction_en': f'Today: {title}.', 'characters': chars,
            'vocabulary': [{'word': w, 'meaning_vi': 'nghĩa', 'example': f'I use {w}.'} for w in ('menu', 'bill', 'order', 'table')],
            'situations': sits, 'dialogue': flat, 'grammar_point': {'title': 'Would like', 'examples': ['I would like tea.']},
            'practice_question': {'q': 'x'}, 'speaking_prompt': {'prompt_1': 'What do you order?'}, 'image_scene': 'a restaurant', 'lesson_tip': 'Smile.'}


GEN = {'title': 'Ordering food', 'level': 'A1'}


def fake_generate_json(prompt, *a, **k):
    return lesson(GEN['title'], GEN['level'])


def fake_validate(data, d):
    lesson_audio.attach_audio_script(data)
    return True, 90.0, ''


real_validate = lesson_factory._validate
lesson_factory.ai.generate_json = fake_generate_json
lesson_factory._validate = fake_validate
lesson_factory.image.lesson_image = lambda scene, level: b'\xff\xd8' + b'J' * 4000
config.LESSON_FACTORY_PREGENERATE_AUDIO = True
config.LESSON_FACTORY_PREGENERATE_IMAGE = True

print('Kho bài (Pipeline A) — Test 8, 15, 18')
reset_tts()
voice_catalog._STATE.update(checked_at=0.0)
gets.clear()
GEN.update(title='Ordering food', level='A1')
pub = lesson_factory.generate_one('A1', teacher='leo')
check(bool(pub) and len(posts) == 2, f'bài kho mới (A1): cả pipeline gửi đúng 1 request TTS cho mỗi giọng (đếm được {len(posts)})')
row = learner.get_shared_lesson(int(pub['id'])) if pub else {}
main = Path(row.get('audio_main_path') or '/nonexistent')
check(main.name == 'lesson_main.wav' and main.is_file() and main.read_bytes()[:4] == b'RIFF' and not row.get('audio_en_path') and not row.get('audio_vi_path'),
      'bài mới lưu đúng 1 file lesson_main.wav, không có lesson_en.mp3/guide_vi.mp3')
check(not (main.parent / 'lesson_en.mp3').exists() and not (main.parent / 'guide_vi.mp3').exists(), 'thư mục bài mới không có file mp3 cũ')
tl = json.loads(row.get('audio_timeline_json') or '{}')
script = lesson_audio.build_main_script(row.get('content') or {}, 'leo')
check(row.get('audio_format') == 'wav' and tl.get('transcribe_status') == 'pending' and tl.get('audio_script_version') == 3
      and [s['id'] for s in tl.get('script_segments') or []] == [s['id'] for s in script['segments']],
      'audio_format=wav, timeline "pending" kèm script_segments trùng script của bài đã lưu')
sent_items = [i for p in posts for i in p['body'].get('input', [{}])[0].get('content', [])]
check(sorted(i['text'].replace(' <long pause>', '') for i in sent_items) == sorted(s['text'] for s in script['segments']) and isinstance((row.get('content') or {}).get('study_guide_vi'), dict),
      'lời gửi TTS = script (lời dẫn bối cảnh tiếng Việt + hội thoại tiếng Anh), cùng một bản cho TTS và căn thời gian')
vp = tl.get('voice_profile') or {}
spk = dict(zip(('S1', 'S2'), voices_sent()))
check(spk == {'S1': vp.get('male_voice_id'), 'S2': vp.get('female_voice_id')} and vp.get('male_voice_id') in voice_catalog.MULTI_SPEAKER_VOICES['male']
      and vp.get('female_voice_id') in voice_catalog.MULTI_SPEAKER_VOICES['female'] and vp.get('catalog_version') and vp.get('selected_at') and vp.get('tts_model') == 'gemini-3.8-flash-tts',
      f'lưu voice_profile (2 giọng, giới tính, phiên bản danh mục, thời điểm, model) khớp request ({spk})')
tag_of = {s['speaker']: 'S1' if voices_sent()[n] == vp.get('male_voice_id') else 'S2' for n, p in enumerate(posts) for i in p['body']['input'][0]['content']
          for s in script['segments'] if s['text'] == i['text'].replace(' <long pause>', '')}
check(tag_of.get('Waiter Tom') == 'S1' and tag_of.get('Guest Anna') == 'S2' and tag_of.get('Narrator') == 'S1' and 'Teacher' not in tag_of and tl.get('teacher') == {'id': 'leo', 'gender': 'male'},
      'Waiter Tom giọng nam S1, Guest Anna giọng nữ S2, thầy Leo đọc lời dẫn bối cảnh bằng S1 (không còn lời Lộ trình)')
check(tl.get('channel_map') == {'c1': 'S1', 'c2': 'S2'} and [c['character_id'] for c in tl.get('characters') or []] == ['c2', 'c1'] and tl.get('voice_identities') == 2
      and tl.get('tts_synthesis_requests') == 2 and tl.get('tts_status') == 'ok', 'timeline lưu registry nhân vật, bảng kênh, số giọng, số request TTS (tách khỏi transcribe đang "pending")')
check(row.get('audio_voice') == f"S1={vp.get('male_voice_id')}+S2={vp.get('female_voice_id')}", 'audio_voice ghi cặp giọng đã dùng')
check(tl.get('audio_duration_ms', 0) > 1000, f'độ dài audio đọc từ WAV: {tl.get("audio_duration_ms")} ms')
check(learner.shared_lesson_assets_ready(row), 'bài mới (main + ảnh) được coi là đủ asset')

stage_retry = TMP / 'stage_retry'
stage_retry.mkdir()
retry_data = lesson('Retry lesson', 'A2')
lesson_audio.attach_audio_script(retry_data)
reset_tts(500)
try:
    lesson_factory._write_audio_assets(stage_retry, retry_data, 'A2', 'lily')
    first_err = None
except tts.TTSOnceError as e:
    first_err = e
kept_profile = getattr(first_err, 'voice_profile', None)
reset_tts()
meta_r = lesson_factory._write_audio_assets(stage_retry, retry_data, 'A2', 'lily', kept_profile)
check(kept_profile and voices_sent() == [kept_profile['male_voice_id'], kept_profile['female_voice_id']]
      and json.loads(meta_r['audio_timeline_json'])['voice_profile']['selected_at'] == kept_profile['selected_at'], 'thử lại sau lỗi: dùng lại đúng cặp giọng đã chọn')
reset_tts()
lesson_factory._write_audio_assets(stage_retry, retry_data, 'A2', 'lily', {'male_voice_id': 'Kore', 'female_voice_id': 'Puck'})
check(len(posts) == 2 and voices_sent()[0] in voice_catalog.MULTI_SPEAKER_VOICES['male'] and voices_sent()[1] in voice_catalog.MULTI_SPEAKER_VOICES['female'], 'hồ sơ giọng không hợp lệ: chọn cặp mới từ danh mục')

old_bytes = main.read_bytes()
reset_tts(400)
GEN.update(title='Paying the bill', level='B2')
pub2 = lesson_factory.generate_one('B2')
c = learner.db()
n_b2 = c.execute("SELECT COUNT(*) FROM shared_lessons WHERE level='B2'").fetchone()[0]
c.close()
staging_root = Path(config.TEMP_DIR) / 'lesson_factory_staging'
check(pub2 is None and len(posts) == 1 and n_b2 == 0, f'HTTP 400: bỏ bài, KHÔNG thử lại, không lùi về một giọng (tổng {len(posts)} request)')
check(not any(staging_root.iterdir()) if staging_root.exists() else True, 'lỗi TTS: thư mục staging được dọn')
check(main.read_bytes() == old_bytes and learner.get_shared_lesson(int(pub['id']))['audio_main_path'] == str(main), 'audio hợp lệ đã có không bị ghi đè')

print('Kho bài: thiếu ảnh không chặn xuất bản')


def no_image(scene, level):
    raise RuntimeError('image quota')


lesson_factory.image.lesson_image = no_image
reset_tts()
GEN.update(title='Asking for directions', level='A2')
pub3 = lesson_factory.generate_one('A2', teacher='lily')
row3 = learner.get_shared_lesson(int(pub3['id'])) if pub3 else {}
main3 = Path(row3.get('audio_main_path') or '/nonexistent')
check(bool(pub3) and main3.is_file() and not row3.get('image_path') and not (main3.parent / 'lesson.jpg').exists(),
      'tạo ảnh lỗi: bài vẫn được xuất bản với lesson_main.wav, không có ảnh')
check(learner.shared_lesson_assets_ready(row3) and learner.staged_asset_kind(main3.parent) == 'main_noimage', 'bài thiếu ảnh vẫn đủ asset (main_noimage)')
learner.clean_incomplete_shared_lessons()
check(learner.get_shared_lesson(int(pub3['id'])) is not None, 'dọn bài thiếu asset không xóa bài chỉ thiếu ảnh')
c = learner.db()
cl_row = c.execute("SELECT cloud_sync_status, content_type, cefr FROM community_items WHERE local_ref=?", (f"shared:{int(pub3['id'])}",)).fetchone()
c.close()
check(cl_row is not None and cl_row['cloud_sync_status'] == 'sync_pending' and cl_row['cefr'] == 'A2',
      'bài mới tự vào hàng chờ đồng bộ thư viện cộng đồng (luôn chia sẻ, không cần hỏi)')
lesson_factory.image.lesson_image = lambda scene, level: b'\xff\xd8' + b'J' * 4000

print('Validator kho bài (Pipeline A)')


def full_lesson():
    L = lesson('Coffee order', 'A1')
    L['characters'] = [ch('c1', 'Waiter Tom', 'male', 'polite, busy', 'quick, polite'), ch('c2', 'Guest Anna', 'female', 'curious', 'warm, unhurried')]
    L['situations'].append(json.loads(json.dumps(L['situations'][0])))
    L['situations'][3]['title'] = 'Scene 4'
    L['dialogue'] = [dict(t) for s in L['situations'] for t in s['dialogue']]
    L.update(place='Coffee shop', place_category='cafe', place_id='p1', situation='Ordering a coffee to go', situation_id='s1', situation_context='At the counter', category='roleplay',
             learning_objectives=['Order a drink', 'Ask the price', 'Pay politely'], skill_difficulty={k: 2 for k in ('vocabulary', 'grammar', 'listening', 'speaking', 'writing')},
             focus={'vocabulary_words': ['menu', 'bill', 'order', 'table'], 'grammar_topic': 'would like', 'pronunciation_target': '/w/', 'communication_goal': 'Order a drink'},
             pronunciation={'target': '/w/', 'drill_sentences': ['I would like tea.']}, listening={'transcript': 'x ' * 30, 'questions': ['a', 'b', 'c']},
             speaking={'prompts': ['a', 'b', 'c'], 'target_grammar': 'would like'}, writing={'prompt': 'Write.', 'requirements': ['a', 'b']},
             practice=[{'q': i} for i in range(4)], quiz={'questions': [{'q': i} for i in range(5)]}, review={'quick_review': ['menu'], 'next_review_focus': ['bill']},
             assessment={'success_criteria': ['a', 'b', 'c'], 'skill_targets': {'speaking': 2}})
    L['vocabulary'] = [{'word': w, 'meaning_vi': 'nghĩa', 'example': f'I use {w} every day at the coffee shop near my office.'} for w in ('menu', 'bill', 'order', 'table', 'cup', 'tea', 'milk', 'sugar')]
    return L


good = full_lesson()
for st in good['situations']:
    for t in st['dialogue']:
        t['text'] += ' [smiles]'
good['dialogue'] = [dict(t) for s in good['situations'] for t in s['dialogue']]
ok_g, score_g, why_g = real_validate(good, {'level': 'A1', 'open_context': True})
check(ok_g and why_g == 'ok' and good['dialogue'] == [t for s in good['situations'] for t in s['dialogue']] and all('[' not in t['text'] for t in good['dialogue'])
      and [c['voice_channel'] for c in good['characters']] == ['S2', 'S1'], f'validator: bài đúng được nhận, dialogue[] dựng lại từ situations, characters có voice_channel ({why_g})')
vip_in = full_lesson()
vip_in.pop('introduction_vi', None)
vip_in.pop('introduction_en', None)
vip_in.pop('study_guide_vi', None)
ok_vi, why_vi, data_vi, rep_vi = vip_lesson.repair_and_validate(vip_in, {'level': 'A1', 'open_context': True})
check(ok_vi and 'introduction' not in rep_vi and 'introduction_vi' not in data_vi and 'introduction_en' not in data_vi and 'study_guide_vi' not in data_vi,
      f'VIP không có phần giới thiệu và không có Lộ trình vẫn đạt kiểm tra, không bị bổ sung nội dung thừa ({why_vi})')
g2 = full_lesson()
g2['situations'][1]['dialogue'][0]['gender'] = 'male'
g2['situations'][1]['dialogue'][0]['character_id'] = 'c2'
g2['dialogue'] = [dict(t) for s in g2['situations'] for t in s['dialogue']]
check(real_validate(g2, {'level': 'A1', 'open_context': True})[2].startswith('bad_characters:gender_conflict'), 'validator: c2 vừa nữ vừa nam → bad_characters')
g3 = full_lesson()
for t in g3['situations'][0]['dialogue']:
    t.pop('delivery')
check(real_validate(g3, {'level': 'A1', 'open_context': True})[2] == 'missing_emotion_delivery', 'validator: thiếu delivery → từ chối')
g4 = full_lesson()
g4['characters'][0].pop('personality')
check(real_validate(g4, {'level': 'A1', 'open_context': True})[2] == 'bad_characters', 'validator: thiếu personality → từ chối')
prompt_text = lesson_factory._prompt(lesson_factory._descriptor('A1'))
check('Prefer one male and one female' not in prompt_text and 'Their genders may be the same or different' in prompt_text and 'character_id, speaker, gender, emotion, delivery and text' in prompt_text
      and 'personality' in prompt_text, 'prompt: bỏ luật "ưu tiên 1 nam 1 nữ", yêu cầu characters + metadata từng lượt')

legacy_dir = Path(config.DATA_DIR) / 'lesson_assets' / '50'
legacy_dir.mkdir(parents=True)
for n in ('lesson_en.mp3', 'guide_vi.mp3', 'lesson.jpg'):
    (legacy_dir / n).write_bytes(b'x' * 3000)
old_content = dict(lesson('Old lesson', 'A2'), place='Cafe', place_id='p1', situation='Ordering', situation_id='s1')
c = learner.db()
c.execute("""INSERT INTO shared_lessons(id,level,title,content_json,content_hash,status,created_at,published_at,audio_en_path,audio_vi_path,image_path)
             VALUES(50,'A2','Old lesson',?,'hash-old-50','published',1,1,?,?,?)""",
          (json.dumps(old_content), str(legacy_dir / 'lesson_en.mp3'), str(legacy_dir / 'guide_vi.mp3'), str(legacy_dir / 'lesson.jpg')))
c.execute("""INSERT INTO shared_lessons(id,level,title,content_json,content_hash,status,created_at,published_at,image_path)
             VALUES(51,'A2','Broken',?,'hash-broken-51','published',1,1,?)""", (json.dumps(old_content), str(legacy_dir / 'lesson.jpg')))
c.commit()
c.close()
old = learner.get_shared_lesson(50)
check(learner.shared_lesson_assets_ready(old), 'bài cũ hai file (en+vi+ảnh) vẫn đủ asset')
rep = learner.repair_shared_lesson_assets(old)
check(not rep.get('audio_main_path') and rep.get('audio_en_path', '').endswith('lesson_en.mp3'), 'repair bài cũ: giữ en/vi, không tự gán audio chung')
check(not learner.shared_lesson_assets_ready(learner.get_shared_lesson(51)), 'bài thiếu audio (chỉ ảnh) vẫn không đủ asset')

stage_new = TMP / 'stage_new'
stage_new.mkdir()
(stage_new / 'lesson_main.wav').write_bytes(b'R' * 3000)
(stage_new / 'lesson.jpg').write_bytes(b'J' * 3000)
stage_bad = TMP / 'stage_bad'
stage_bad.mkdir()
(stage_bad / 'lesson_en.mp3').write_bytes(b'x' * 3000)
(stage_bad / 'lesson.jpg').write_bytes(b'J' * 3000)
check(lesson_factory._verify_asset_folder(legacy_dir) and lesson_factory._verify_asset_folder(stage_new) and not lesson_factory._verify_asset_folder(stage_bad),
      '_verify_asset_folder: nhận bộ cũ (en+vi+jpg) hoặc bộ mới (main+jpg), từ chối bộ thiếu')
check(learner.staged_asset_kind(legacy_dir) == 'legacy' and learner.staged_asset_kind(stage_new) == 'main', 'staged_asset_kind phân biệt bộ cũ / bộ mới')

learner.clean_incomplete_shared_lessons()
ids = {r['id'] for r in learner.db().execute('SELECT id FROM shared_lessons').fetchall()}
check(int(pub['id']) in ids and 50 in ids and 51 not in ids, 'dọn bài thiếu asset: giữ bài mới (main+ảnh) và bài cũ (en+vi+ảnh), xóa bài thiếu audio')

timeline = {'audio_timeline_version': 2, 'transcribe_status': 'completed', 'alignment_status': 'ok', 'segments': [{'id': 'guide-intro', 'start_ms': 0, 'end_ms': 900}]}
check(learner.save_shared_lesson_timeline(int(pub['id']), timeline) is True
      and json.loads(learner.get_shared_lesson(int(pub['id']))['audio_timeline_json'])['alignment_status'] == 'ok',
      'save_shared_lesson_timeline ghi cột audio_timeline_json của bài một file')
check(learner.save_shared_lesson_timeline(50, timeline) is False and not learner.get_shared_lesson(50).get('audio_timeline_json'),
      'bài cũ (không có audio chung): không ghi timeline')
check(main.is_file() and main.read_bytes()[:4] == b'RIFF', 'lưu timeline không đụng file audio')

os.unlink(str(main.parent / 'lesson_main.wav'))
c = learner.db()
c.execute('UPDATE shared_lessons SET audio_main_path=NULL WHERE id=?', (int(pub['id']),))
c.commit()
c.close()
(main.parent / 'lesson_main.wav').write_bytes(b'R' * 3000)
res = learner.reconcile_factory_inventory_from_filesystem()
check(learner.get_shared_lesson(int(pub['id'])).get('audio_main_path', '').endswith('lesson_main.wav') and int(pub['id']) not in [m['id'] for m in res['missing_assets']],
      'đối chiếu thư mục: nhận lesson_main.wav là đủ audio, ghi lại audio_main_path')

shutil.rmtree(TMP, ignore_errors=True)
print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
sys.exit(0 if all(results) else 1)
