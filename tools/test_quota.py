#!/usr/bin/env python3
import json
import os
import sqlite3
import sys
import tempfile
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BOT = APP / 'bot'
sys.path[:0] = [str(BOT), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
for k in [k for k in os.environ if k.startswith('GEMINI_MODEL_PIN_') or k in ('GEMINI_MAX_ATTEMPTS', 'GEMINI_THINKING_LEVEL')]:
    os.environ.pop(k)
os.chdir(BOT)
from system import config, model_registry as reg, ai, learner, ai_usage
from system import i18n as _i18n
_i18n.set_locale('vi')

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


class Resp:
    def __init__(self, status, data):
        self.status_code = status
        self._d = data
        self.text = json.dumps(data, ensure_ascii=False)

    def json(self):
        return self._d


OK = lambda m: Resp(200, {'candidates': [{'content': {'parts': [{'text': '{"ok": "%s"}' % m}]}, 'finishReason': 'STOP'}]})
sent = []
RULE = {'fn': None}


def fake_post(url, headers=None, json=None, timeout=None):
    model = url.split('/models/')[1].split(':')[0]
    key = (headers or {}).get('x-goog-api-key')
    sent.append((model, key, __import__('json').loads(__import__('json').dumps(json))))
    return RULE['fn'](model, key, json)


def reset(keys):
    sent.clear()
    ai._KEY_COOLDOWN.clear(); ai._PAIR_COOLDOWN.clear(); ai._MODEL_UNAVAILABLE.clear(); ai._UNSUPPORTED_FIELDS.clear()
    reg.reset_state()
    config.GEMINI_KEYS[:] = keys


ai.requests.post = fake_post
reg.set_persistence(None) if hasattr(reg, 'set_persistence') else None
KEYS3 = ['AIzaKEY_A_0000000000000001', 'AIzaKEY_B_0000000000000002', 'AIzaKEY_C_0000000000000003']

reset(KEYS3)
RULE['fn'] = lambda m, k, j: Resp(429, {'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED', 'message': 'Resource has been exhausted (e.g. check quota).'}})
try:
    ai.generate('xin chào')
    err = ''
except Exception as e:
    err = str(e)
per_key = {k: sum(1 for s in sent if s[1] == k) for k in KEYS3}
check(len(sent) <= len(KEYS3) and all(v <= 1 for v in per_key.values()) and 'HTTP 429' in err,
      f'429 mọi key → {len(sent)} request ≤ {len(KEYS3)} key (mỗi key ≤ 1 lần), lỗi "{err[:40]}"')
sent.clear()
try:
    ai.generate('lần nữa')
    err2 = ''
except Exception as e:
    err2 = str(e)
check(len(sent) == 0 and 'tạm nghỉ' in err2 and 'HTTP 429' in err2, f'gọi lại ngay → 0 request (key đang nghỉ), báo "{err2[:60]}"')

reset(KEYS3[:1])


def rule_model_quota(m, k, j):
    if m == ai._text_models()[0][0]:
        return Resp(429, {'error': {'code': 429, 'message': f'You exceeded your current quota. Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, model: {m}. Please retry in 39.4s.'}})
    return OK(m)


RULE['fn'] = rule_model_quota
out = ai.generate('hi')
first = ai._text_models()[0][0]
check(len(sent) == 2 and sent[0][0] == first and sent[1][0] != first and sent[1][1] == sent[0][1] and (first, KEYS3[0]) in ai._PAIR_COOLDOWN,
      f'429 nêu tên model → cùng key thử model kế ({sent[0][0]} → {sent[1][0]}), chỉ cặp đó nghỉ')
check(38 <= ai._PAIR_COOLDOWN[(first, KEYS3[0])] - ai._now() <= 41, 'thời gian nghỉ lấy theo "Please retry in 39.4s"')

reset(KEYS3[:2])
BAD = KEYS3[0]
RULE['fn'] = lambda m, k, j: (Resp(400, {'error': {'code': 400, 'status': 'INVALID_ARGUMENT', 'message': 'API key not valid. Please pass a valid API key.', 'details': [{'reason': 'API_KEY_INVALID'}]}})
                              if k == BAD else OK(m))
for _ in range(40):
    ai.generate('test key')
    if any(s[1] == BAD for s in sent):
        break
for _ in range(10):
    ai.generate('test key sau')
bad_uses = sum(1 for s in sent if s[1] == BAD)
check(bad_uses == 1 and BAD in ai._KEY_COOLDOWN, f'key sai → chỉ dùng đúng 1 lần ({bad_uses}) rồi bỏ; 10 yêu cầu sau chỉ dùng key tốt')

KEYS5 = [f'AIzaKEY_{i}_00000000000000{i}' for i in range(5)]
reset(KEYS5)
RULE['fn'] = lambda m, k, j: Resp(500, {'error': {'code': 500, 'message': 'Internal error'}})
try:
    ai.generate('x')
except Exception:
    pass
check(len(sent) == 6, f'mọi lần 500 → dừng ở trần mặc định min(5×2, 6) = 6 request (thực tế {len(sent)})')
reset(KEYS5)
os.environ['GEMINI_MAX_ATTEMPTS'] = '2'
try:
    ai.generate('x')
except Exception:
    pass
os.environ.pop('GEMINI_MAX_ATTEMPTS')
check(len(sent) == 2, f'GEMINI_MAX_ATTEMPTS=2 → {len(sent)} request')

reset(KEYS3[:1])
order = ai._text_models('newest')[0]
dead = set(order[:3])
RULE['fn'] = lambda m, k, j: Resp(404, {'error': {'code': 404, 'message': f'models/{m} is not found'}}) if m in dead else OK(m)
out = ai.generate('x', profile='newest')
check(out.endswith(order[3] + '"}') and len(sent) == 4, f'3 model 404 rồi model thứ 4 trả lời ({" → ".join(s[0] for s in sent)}) dù trần là 2')

reset(KEYS3[:1])
p3 = ai.build_payload('x', 'gemini-3.8-flash')
p25 = ai.build_payload('x', 'gemini-2.5-flash')
check((p3['generationConfig'].get('thinkingConfig') or {}).get('thinkingLevel') == 'low' and 'thinkingConfig' not in p25['generationConfig'],
      'thinkingLevel mặc định "low" cho gemini-3.x; không gửi cho gemini-2.5 (không khớp mẫu)')
os.environ['GEMINI_THINKING_LEVEL'] = 'off'
check('thinkingConfig' not in ai.build_payload('x', 'gemini-3.8-flash')['generationConfig'], 'GEMINI_THINKING_LEVEL=off → tắt')
os.environ.pop('GEMINI_THINKING_LEVEL')
RULE['fn'] = lambda m, k, j: (Resp(400, {'error': {'code': 400, 'message': 'Invalid JSON payload received. Unknown name "thinkingConfig" at generation_config: Cannot find field.'}})
                              if 'thinkingConfig' in (j.get('generationConfig') or {}) else OK(m))
ai.generate('x', profile='newest')
check(len(sent) == 2 and 'thinkingConfig' in sent[0][2]['generationConfig'] and 'thinkingConfig' not in sent[1][2]['generationConfig'] and sent[0][1] == sent[1][1],
      f'400 thinkingConfig → gửi lại đúng 1 lần cùng model/key ({len(sent)} request)')
sent.clear()
ai.generate('y', profile='newest')
check(len(sent) == 1 and 'thinkingConfig' not in sent[0][2]['generationConfig'], 'lần sau không gửi thinkingConfig cho model đó nữa')

reset(KEYS3[:1])
RULE['fn'] = lambda m, k, j: OK(m)
ai.generate_json_audio('chấm bài nói', b'RIFF0000WAVEfmt ', 'audio/wav')
check(sent and sent[-1][2]['generationConfig']['maxOutputTokens'] <= 4096, f'chấm bài nói: maxOutputTokens = {sent[-1][2]["generationConfig"]["maxOutputTokens"]} (≤ 4096)')
src_w = (BOT / 'commands' / 'writing.py').read_text(encoding='utf-8')
src_s = (BOT / 'commands' / 'speaking.py').read_text(encoding='utf-8')
src_v = (BOT / 'system' / 'vocab6000_ai.py').read_text(encoding='utf-8')
check('ai.generate_json,prompt,75,None,4096' in src_w and 'ai.generate_json, prompt, 75, None, 4096' in src_s and 'max_output_tokens=4096' in src_v,
      'đề viết/nói và chấm câu 6000 từ truyền trần 4096 token; chấm bài viết dài giữ mặc định')

tmp = Path(tempfile.mkdtemp()) / 'usage.db'
sqlite3.connect(str(tmp)).close()
learner.DB_PATH = tmp
ai_usage._SCHEMA_READY = False
reset(KEYS3[:2])
RULE['fn'] = lambda m, k, j: Resp(500, {'error': {'code': 500, 'message': 'x'}}) if k == KEYS3[0] else OK(m)
calls = 0
while calls < 4 or (ai_usage.summary(7)['fail'] < 1 and calls < 40):
    ai.generate('nội dung bí mật của người học')
    calls += 1
summ = ai_usage.summary(7)
c = sqlite3.connect(str(tmp))
dump = '\n'.join(c.iterdump())
c.close()
check(summ['ok'] == calls and summ['fail'] >= 1 and all(r['feature'] == 'text' for r in summ['rows']), f"app_ai_usage đếm đúng: {summ['ok']}/{calls} ok, {summ['fail']} lỗi theo tính năng/model")
check('nội dung bí mật' not in dump and not any(k in dump for k in KEYS3) and 'CREATE TABLE app_ai_usage' in dump.replace('IF NOT EXISTS ', ''),
      'bảng chỉ chứa số đếm: không có prompt, không có API key')
learner.DB_PATH = Path('/nonexistent/vozneli.db')
ai_usage.record('text', 'm', True)
check(not Path('/nonexistent').exists(), 'chưa có CSDL → không tạo file mới chỉ để đếm')

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
