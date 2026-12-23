#!/usr/bin/env python3
import array
import asyncio
import io
import json
import math
import random
import sys
import tempfile
import time
import types
import wave
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
TMP = Path(tempfile.mkdtemp(prefix='v6audio_'))
sys.dont_write_bytecode = True
sys.path[:0] = [str(APP / 'bot'), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))

import logging
logging.disable(logging.CRITICAL)
from system import config, learner

learner.DB_PATH = TMP / 'test.db'
learner._DB_INITIALIZED = False
config.DATA_DIR = TMP / 'data'
config.GEMINI_KEYS = []
learner.init_db()

from system import tts, vocab6000 as v6, vocab6000_audio as la, vocab6000_audio_web as web_api

results = []


def check(ok, msg, extra=''):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg + (f'  [{extra}]' if extra and not ok else ''))


RATE = 24000


def wav_of(samples, rate=RATE):
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(rate)
        w.writeframes(array.array('h', samples).tobytes())
    return buf.getvalue()


def speech(words, gap_ms=650, seed=7, inner_ms=90):
    rnd = random.Random(seed)
    out, truth = [0] * int(RATE * 0.3), []
    for i, word in enumerate(words):
        dur = 0.22 + 0.055 * len(word)
        start = len(out)
        for k, part in enumerate(word.split(' ')):
            if k:
                out += [rnd.randint(-40, 40) for _ in range(int(RATE * inner_ms / 1000))]
            n = int(RATE * dur * max(1, len(part)) / max(1, len(word.replace(' ', ''))))
            out += [int(9000 * math.sin(j / 7.0) * (0.6 + 0.4 * rnd.random())) for j in range(n)]
        truth.append((start * 1000 // RATE, len(out) * 1000 // RATE))
        if i < len(words) - 1:
            out += [rnd.randint(-30, 30) for _ in range(int(RATE * gap_ms / 1000))]
    out += [0] * int(RATE * 0.4)
    return wav_of(out), truth


def loud_at(data, ms):
    frames, (rate, _) = tts.read_pcm(data)
    s = array.array('h')
    s.frombytes(frames)
    i = int(rate * ms / 1000)
    win = s[max(0, i - 120):i + 120]
    return max(abs(x) for x in win) if win else 0


print('== một file cho cả chủ đề 200 từ, dùng chung mọi ngôn ngữ giải thích')
cat = la.catalog()
check(len(cat) == 30 and all(len(t['ids']) == 200 == len(set(t['ids'])) == len(t['words']) for t in cat), '30 chủ đề, mỗi chủ đề đúng 200 từ')
check(len({x for t in cat for x in t['ids']}) == 6000, 'đủ 6000 từ, không từ nào thuộc hai file')
k1 = la.key_for(1, 'us')
check(la.KEY_RE.match(k1) and la.parse_key(k1) == (1, 'us') and k1 == f"t01us{cat[0]['digest']}", 'khóa file = chủ đề + giọng + băm danh sách 200 từ', k1)
check(la.key_for(1, 'uk') != k1 and la.parse_key(la.key_for(1, 'uk')) == (1, 'uk'), 'Anh-Anh và Anh-Mỹ là hai file riêng')
check(la.parse_key(k1[:-1] + ('0' if k1[-1] != '0' else '1')) is None and la.parse_key('t31us' + '0' * 12) is None and la.parse_key('d001us' + '0' * 12) is None, 'khóa sai băm / chủ đề lạ / khóa cũ theo ngày bị từ chối')

print('== một lượt giọng đọc AI cho cả 200 từ')
req = la.part_request(k1, 0, 200)
text, lang, style, voice = req['args']
check(req['ids'] == cat[0]['ids'] and text.count('<long pause>') == 199 and lang == 'en-US' and 'American' in style, 'một yêu cầu chứa đủ 200 từ, ngăn bằng khoảng nghỉ dài, giọng Anh-Mỹ')
check(tts.tts_timeout(text) > 400 and tts.tts_timeout('Hello there') == tts.TTS_TIMEOUT, 'chờ đủ lâu cho audio dài; câu thường giữ thời gian chờ cũ')
uk = la.part_request(la.key_for(1, 'uk'), 150, 50)['args']
check(uk[1] == 'en-GB' and 'British' in uk[2] and uk[3] == voice, 'file Anh-Anh yêu cầu giọng Anh-Anh; một chủ đề luôn dùng cùng một giọng', uk[1:])
bad = []
for args in [(k1, 0, 201), (k1, 190, 20), (k1, -1, 5), (k1, 0, 0), ('t01us000000000000', 0, 50), (None, 0, 5)]:
    try:
        la.part_request(*args)
        bad.append(args)
    except (TypeError, ValueError):
        pass
check(not bad, 'từ chối khóa sai hoặc đoạn ngoài 200 từ', bad)
check(la.speech_text(['Mr.', 'man']) == 'Mr. <long pause> man.', 'từ viết tắt có dấu chấm không bị thêm dấu chấm thứ hai')
styled = tts._generate_request('x', 'gemini-3.8-flash-tts', 'Kore', style)[1]['contents'][0]['parts'][0]
plain = tts._generate_request('x', 'gemini-3.1-flash-tts-preview', 'Kore', style)[1]['contents'][0]['parts'][0]
check(styled.get('speech_metadata') == {'style': style} and 'speech_metadata' not in plain, 'yêu cầu giọng Anh/Mỹ được gửi cả khi dùng đường generateContent')
plan = tts._rotate_plan('x', 'en-US', style, 'TTS', voice='Achernar')
config.GEMINI_KEYS = ['k']
check(next(plan)[2] == 'Achernar', 'giọng cố định của chủ đề được dùng thay vì chọn ngẫu nhiên')
config.GEMINI_KEYS = ['k1', 'k2']
plan = tts._rotate_plan(text, 'en-US', style, 'TTS', voice='Kore')
next(plan)
try:
    plan.send(('err', RuntimeError('TTS request timed out after 500s')))
    lost = False
except tts.TTSExhaustedError:
    lost = True
way = tts._wav_plan('gemini-3.8-flash-tts', 'Kore', text)
next(way)
try:
    way.send(('err', RuntimeError('TTS network error: x')))
    lost = False
except RuntimeError:
    pass
check(lost, 'mất mạng/hết giờ giữa lượt 200 từ → dừng, không tự gửi lại bằng key hay model khác')
config.GEMINI_KEYS = []

print('== căn từng từ trong audio')
words = req['words']
data, truth = speech(words)
t0 = time.time()
built = la.split_words(data, words)
took = time.time() - t0
check(built and len(built[1]) == 200, 'tách đủ 200 từ từ một audio', built and len(built[1]))
out, segs = built
check(all(a[1] <= b[0] for a, b in zip(segs, segs[1:])), 'các mốc nối tiếp, không chồng nhau')
check(all(max(loud_at(out, s + (e - s) * k // 4) for k in (1, 2, 3)) > 2000 for s, e in segs), 'mỗi mốc là tiếng nói của đúng một từ')
check(all(loud_at(out, (a[1] + b[0]) // 2) < 300 and b[0] - a[1] >= la.GAP_MS - 5 for a, b in zip(segs, segs[1:])), 'giữa hai từ là khoảng lặng')
check(all(abs((e - s) - (t[1] - t[0]) - (la.PAD_START_WIN + la.PAD_END_WIN) * 20) <= 40 for (s, e), t in zip(segs, truth)), 'độ dài mỗi mốc khớp từ gốc, kể cả từ ghép như "last name"')
check(took < 6, 'tách 200 từ đủ nhanh', f'{took:.1f}s')
short, _ = speech(words[:20] + words[21:])
check(la.split_words(short, words) is None, 'giọng đọc bỏ sót một từ → không nhận (không để bấm từ này nghe ra từ khác)')
breath, _ = speech(words[:60])
frames, _ = tts.read_pcm(breath)
pcm = array.array('h')
pcm.frombytes(frames)
_, truth60 = speech(words[:60])
for i in range(4, 58, 9):
    mid = int((truth60[i][1] + truth60[i + 1][0]) / 2 * RATE / 1000)
    pcm[mid:mid + 1200] = array.array('h', [int(1500 * math.sin(k / 3.0)) for k in range(1200)])
check(la.split_words(wav_of(pcm), words[:60]) is not None, 'tiếng thở/tiếng động ngắn giữa hai từ không làm hỏng cả audio')
pause_words = ['last name', 'man', 'woman', 'people']
fuzzy, _ = speech(pause_words, gap_ms=420, inner_ms=400)
check(la.split_words(fuzzy, pause_words) is None, 'khoảng nghỉ trong từ ghép dài gần bằng khoảng nghỉ giữa hai từ → không đoán bừa')
check(la.split_words(wav_of([int(8000 * math.sin(j / 5.0)) for j in range(RATE * 8)]), words) is None and la.split_words(b'xx', words) is None, 'audio liền một mạch hoặc không phải WAV → không nhận')

print('== API')


class Req:
    def __init__(self, body=None, match=None):
        self.query = {}
        self._b = body
        self.match_info = match or {}
        self.method = 'GET' if body is None else 'POST'
        self.content_length = len(json.dumps(body)) if body is not None else None

    async def json(self):
        return self._b


def call(fn, **kw):
    r = asyncio.run(fn(Req(**kw)))
    return r.status, json.loads(r.body if isinstance(r.body, str) else r.body.decode())


old = config.DATA_DIR / 'v6_list_audio'
old.mkdir(parents=True)
(old / 'd001us000000000000.wav').write_bytes(b'RIFF')
c = learner.db()
c.executescript('CREATE TABLE v6_list_audio(key TEXT); CREATE TABLE v6_word_clip(word_id TEXT);')
c.commit()
c.close()
st, j = call(web_api.api_catalog)
check(st == 200 and j['accent'] in ('us', 'uk') and j['part'] == 200 and len(j['topics']) == 30 and j['topics'][0]['ids'][0] == cat[0]['ids'][0], 'GET /api/v6/topic_audio/catalog: 30 chủ đề + giọng đang chọn')
c = learner.db()
left = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE name IN ('v6_list_audio','v6_word_clip')")]
c.close()
check(not old.exists() and not left, 'audio 20 từ/ngày kiểu cũ được dọn khỏi máy (không nạp vào bộ nhớ mỗi lần mở app)', left)
calls = []
real = tts.synthesize


def fake_synth(text, lang, style=None, voice=None):
    calls.append((lang, voice))
    return speech([x.strip(' .') for x in text.split('<long pause>')])[0], voice


tts.synthesize = fake_synth
r = asyncio.run(web_api.api_part(Req(body={'key': k1, 'start': 0, 'count': 200})))
j = json.loads(r.headers.get('X-Word-Audio') or '{}')
check(r.status == 200 and j.get('state') == 'done' and j['ids'] == cat[0]['ids'] and len(j['segs']) == 200 and r.body[:4] == b'RIFF' and len(calls) == 1, 'POST /api/v6/topic_audio/part: đúng 1 lượt giọng đọc AI → cả 200 từ đã căn mốc', j.get('state'))
tts.synthesize = lambda *a, **k: (wav_of([0] * RATE), 'Kore')
st, j = call(web_api.api_part, body={'key': k1, 'start': 0, 'count': 200})
check(st == 200 and j['state'] == 'unsplit' and 'wav_b64' not in j, 'không căn được từng từ → báo để app chia nhỏ đoạn')
tts.synthesize = real
st, j = call(web_api.api_part, body={'key': k1, 'start': 0, 'count': 200})
check(st == 200 and j == {'ok': True, 'state': 'exhausted'}, 'hết lượt / chưa có key → báo dừng, không kèm lỗi kỹ thuật', j)
st, j = call(web_api.api_part, body={'key': 'd001us000000000000', 'start': 0, 'count': 200})
check(st == 400, 'khóa lạ → 400')
st, j = call(web_api.api_word, match={'word_id': cat[0]['ids'][0]})
check(st == 200 and j['word'] == 'people' and 'example' in j and j['accent'] in ('us', 'uk'), 'GET /api/v6/topic_audio/word/{id}: từ + câu ví dụ cho nút 🔊 Nghe của thẻ', j)
st, j = call(web_api.api_word, match={'word_id': '../etc'})
check(st == 404, 'từ lạ → 404')

print('== nút "Nghe cả danh sách" trong tin Từ vựng hôm nay')
from commands import vocab6000 as cmd


class Msg:
    def __init__(self):
        self.chat = types.SimpleNamespace(id=config.LOCAL_USER_ID)
        self.sent = []

    async def answer(self, text, **kw):
        self.sent.append({'text': text, **kw})


class Cb:
    def __init__(self, data):
        self.data = data
        self.message = Msg()
        self.alerts = []

    async def answer(self, text=None, show_alert=False, **kw):
        self.alerts.append((text, show_alert))


calls.clear()
tts.synthesize = fake_synth
cb = Cb('v6:listaudio')
asyncio.run(cmd.cb(cb))
today_ids = [w['id'] for w in v6.daily_words(config.LOCAL_USER_ID)['words']]
m = (cb.message.sent[0].get('meta') or {}).get('v6list') if cb.message.sent else {}
check(m and [w['id'] for w in m['words']] == today_ids and m['accent'] in ('us', 'uk') and not any(a[1] for a in cb.alerts), 'gửi danh sách từ hôm nay kèm mã từ để app phát từ audio chủ đề', cb.alerts)
check(not calls, 'không tạo audio riêng cho 20 từ hằng ngày', calls)

print(f'\n{sum(results)}/{len(results)} passed')
sys.exit(0 if all(results) else 1)
