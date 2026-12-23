#!/usr/bin/env python3
import os, sys, types, json
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BOT = APP / 'bot'
sys.path[:0] = [str(BOT), str(APP / 'pyshims')]
sys.modules['appbridge'] = types.ModuleType('appbridge')
import app_runtime as rt

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('✅' if ok else '❌'), msg)


text = ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.5-flash', 'gemini-3.7-flash', 'gemini-3.8-flash',
        'gemini-3.6-flash', 'gemini-flash-lite-latest', 'gemini-flash-latest']
tuned = rt.tune_text_models(text)
check(tuned == ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite', 'gemini-3.8-flash', 'gemini-3.6-flash',
                'gemini-flash-lite-latest', 'gemini-flash-latest'], f'Model văn bản: bỏ 3.5-flash/3.7-flash bị chuyển hướng → {tuned}')
check(rt.tune_text_models(['gemini-3.7-flash']) == ['gemini-3.7-flash'], 'Giữ 3.7-flash nếu danh sách không có 3.8-flash')

tts_list = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts']
before = rt.tune_tts_models(tts_list, today='2026-12-01')
after = rt.tune_tts_models(tts_list, today='2026-12-18')
check(before[:2] == ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'] and set(before[2:]) == set(tts_list[2:]), f'TTS trước 18/12: 3.8 trước, model cũ cuối → {before}')
check(after == ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'], f'TTS từ 18/12: bỏ model cũ → {after}')
check(rt.tune_tts_models(['gemini-2.5-flash-preview-tts'], today='2026-12-20') == ['gemini-2.5-flash-preview-tts'], 'Chỉ còn model cũ thì vẫn giữ (không để danh sách rỗng)')

os.chdir(BOT)
from system import config, tts
config.GEMINI_KEYS[:] = ['AIzaFAKEKEY_ONE_123456789', 'AIzaFAKEKEY_TWO_123456789']
config.GEMINI_TTS_MODELS[:] = list(tts_list)
calls, headers_seen = [], []
mode = {'fail_modern': False, 'cors_interactions': False, 'listed': list(tts_list) + ['gemini-3.9-flash-tts'], 'missing': set()}


class FakeResp:
    def __init__(self, status, body):
        self.status_code, self._b = status, body
        self.text = json.dumps(body)

    def json(self):
        return self._b


def fake_get(url, headers=None, timeout=None):
    return FakeResp(200, {'models': [{'name': 'models/' + m} for m in mode['listed']] + [{'name': 'models/gemini-3.8-flash'}]})


def fake_post(url, headers=None, json=None, timeout=None):
    import base64
    headers_seen.append(dict(headers or {}))
    way = 'interactions' if url.endswith('/interactions') else 'generate'
    model = json['model'] if way == 'interactions' else url.split('/models/')[1].split(':')[0]
    calls.append((model, way))
    if model in mode['missing']:
        return FakeResp(404, {'error': {'code': 404, 'message': f'models/{model} is not found'}})
    if mode['fail_modern'] and '3.8' in model:
        return FakeResp(429, {'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED'}})
    if mode['cors_interactions'] and way == 'interactions':
        raise OSError('Failed to fetch')
    if way == 'interactions':
        return FakeResp(200, {'output_audio': {'data': base64.b64encode(b'RIFF' + b'\0' * 100).decode()}})
    return FakeResp(200, {'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': base64.b64encode(b'\1\0' * 200).decode()}}]}}]})


def reset():
    calls.clear(); tts._KEY_MODEL_QUOTA.clear(); tts._UNAVAILABLE.clear()


tts.requests = types.SimpleNamespace(post=fake_post, get=fake_get)
rt._tune_gemini_models()
firsts = set()
for _ in range(40):
    reset()
    tts.synthesize('Hello there, how are you today?')
    firsts.add(calls[0][0])
check(firsts <= {'gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'} and len(firsts) == 2,
      f'tts.synthesize (40 lần): lần gọi đầu luôn là model 3.8, vẫn chia đều 2 model → {sorted(firsts)}')
check(not any('Api-Revision' in h for h in headers_seen), 'Không gửi header Api-Revision (bị CORS chặn trong WebView → "Failed to fetch")')
avail = tts.discover_tts_models(force=True)
check('gemini-3.9-flash-tts' in avail and 'gemini-3.8-flash' not in avail, f'ListModels: chỉ lấy model TTS, có cả model mới Google vừa thêm → {avail}')
reset()
tts.synthesize_vietnamese('Xin chào bạn')
check(calls and '3.8' in calls[0][0], f'synthesize_vietnamese cũng đi qua thứ tự mới → {calls[:1]}')

reset(); mode['cors_interactions'] = True
wav, _ = tts.synthesize('Style please', style='calm teacher')
check(wav[:4] == b'RIFF' and calls[0][1] == 'interactions' and calls[1] == (calls[0][0], 'generate'),
      f'Cổng interactions lỗi mạng → cùng model chuyển sang generateContent, ra WAV → {calls[:2]}')
mode['cors_interactions'] = False

reset(); mode['fail_modern'] = True
tts.synthesize('Fallback please')
modern = [c for c in calls if '3.8' in c[0]]
check(len(modern) == 4 and '3.8' not in calls[-1][0],
      f'3.8 hết lượt (429): thử đủ 2 model × 2 key rồi sang model khác → {[c[0] for c in calls]}')
calls.clear()
tts.synthesize('Again')
check(all('3.8' not in c[0] for c in calls), f'Cặp key/model vừa 429 được bỏ qua 10 phút, không gọi lại → {[c[0] for c in calls]}')

reset(); config.GEMINI_TTS_MODELS[:] = list(tts_list); mode['missing'] = {'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'}
for m in ('gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts'):
    for k in config.GEMINI_KEYS:
        tts._KEY_MODEL_QUOTA[(k, m)] = tts._now()
tts.synthesize('Rotate to the newest model')
check(calls[-1][0] == 'gemini-3.9-flash-tts' and tts._UNAVAILABLE.keys() >= mode['missing'],
      f'Model cũ bị Google tắt (404) → bỏ qua, xoay tiếp tới model TTS khác Google đang có → {[c[0] for c in calls]}')
mode['fail_modern'] = False; mode['missing'] = set()

reset(); mode['fail_modern'] = True; mode['listed'] = ['gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts']
tts.discover_tts_models(force=True); mode['missing'] = {'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'}
try:
    tts.synthesize('All gone'); ok = False
except tts.TTSExhaustedError as e:
    ok = '429' in str(e)
check(ok, 'Mọi model đều hết lượt / bị tắt → báo TTSExhaustedError có lý do (để màn Luyện nghe hiện đúng nguyên nhân)')

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
