#!/usr/bin/env python3
import json
import os
import re
import sys
import time
import types
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
BOT = APP / 'bot'
sys.path[:0] = [str(BOT), str(APP / 'pyshims')]
sys.modules.setdefault('appbridge', types.ModuleType('appbridge'))
for k in [k for k in os.environ if k.startswith('GEMINI_MODEL_PIN_')]:
    os.environ.pop(k)
os.chdir(BOT)
from system import config, model_registry as reg, ai

results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('  ✓ ' if ok else '  ✗ ') + msg)


def M(mid, methods=('generateContent',), out=65536, thinking=None):
    d = {'name': 'models/' + mid, 'supportedGenerationMethods': list(methods), 'outputTokenLimit': out, 'inputTokenLimit': 1048576}
    if thinking is not None:
        d['thinking'] = thinking
    return d


CATALOG = [
    M('gemini-4-hydrogen', ('generateContent', 'countTokens'), 65536, True),
    M('gemini-4-argon', ('generateContent',), 32768, True),
    M('gemini-3.8-flash', ('generateContent', 'bidiGenerateContent'), 65536, True),
    M('gemini-3.6-flash', ('generateContent',)),
    M('gemini-3.5-flash-lite', ('generateContent',), 8192, False),
    M('gemini-3.1-flash-lite', ('generateContent',), 8192, False),
    M('gemini-3.5-flash', ('generateContent',)),
    M('gemini-3.9-flash-preview', ('generateContent',)),
    M('gemini-3.8-flash-tts', ('generateContent',)),
    M('gemini-3.8-flash-lite-tts', ('generateContent',)),
    M('gemini-3.1-flash-tts-preview', ('generateContent',)),
    M('gemini-3.8-live', ('bidiGenerateContent',)),
    M('gemini-3.8-live-extended-thinking', ('bidiGenerateContent',)),
    M('gemini-3.5-transcribe', ('generateContent',)),
    M('gemini-3.5-transcribe-live', ('bidiGenerateContent',)),
    M('gemini-3.5-live-translate-preview', ('bidiGenerateContent',)),
    M('gemini-nano-banana-2.1', ('generateContent',)),
    M('gemini-embedding-2', ('embedContent', 'batchEmbedContents')),
    M('gemini-3.7-robotics-er', ('generateContent',)),
    M('gemini-3.8-no-method', ()),
    M('imagen-5.0', ('predict',)),
]


class Resp:
    def __init__(self, status, body):
        self.status_code, self._b = status, body
        self.text = json.dumps(body)

    def json(self):
        return self._b


class Net:
    def __init__(self, catalog, search_answer=None, offline=False):
        self.catalog = {m['name'].split('/')[-1]: m for m in catalog}
        self.search_answer = search_answer
        self.offline = offline
        self.calls = []

    def get(self, url, params=None, headers=None, timeout=None):
        self.calls.append(('GET', url))
        if self.offline:
            raise ConnectionError('offline')
        if url.rstrip('/').endswith('/models'):
            items = list(self.catalog.values())
            tok = (params or {}).get('pageToken')
            if not tok:
                return Resp(200, {'models': items[:10], 'nextPageToken': 'p2'})
            return Resp(200, {'models': items[10:]})
        mid = url.rsplit('/', 1)[-1]
        if mid in self.catalog:
            return Resp(200, self.catalog[mid])
        if mid in getattr(self, 'hidden', {}):
            return Resp(200, self.hidden[mid])
        return Resp(404, {'error': {'code': 404, 'message': f'models/{mid} is not found'}})

    def post(self, url, headers=None, json=None, timeout=None):
        self.calls.append(('POST', url, (json or {}).get('model')))
        if self.offline:
            raise ConnectionError('offline')
        if url.endswith('/interactions'):
            if self.search_answer is None:
                return Resp(429, {'error': {'code': 429, 'message': 'quota'}})
            return Resp(200, {'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': self.search_answer}]}]})
        return Resp(500, {})


SAVED = {}
reg.set_persistence(load=lambda: SAVED.get('state'), save=lambda st: SAVED.__setitem__('state', json.loads(json.dumps(st))))


def fresh(net):
    reg.reset_state()
    reg._requests = lambda: net
    return net


KEYS = ['AIzaFAKEKEY_ONE_123456789', 'AIzaFAKEKEY_TWO_123456789']

by = {m['name'].split('/')[-1]: reg.classify(m) for m in CATALOG}
check(by['gemini-4-hydrogen'] == {'text'}, f'phân loại: gemini-4-hydrogen → text ({by["gemini-4-hydrogen"]})')
check(by['gemini-3.8-flash-tts'] == {'tts'}, 'phân loại: *-tts → tts (không lọt vào text)')
check(by['gemini-3.8-live'] == {'live'}, 'phân loại: bidiGenerateContent → live')
check(by['gemini-3.5-transcribe'] == {'transcribe'} and by['gemini-3.5-transcribe-live'] == {'transcribe_live'}, 'phân loại: transcribe / transcribe_live')
check(by['gemini-3.5-live-translate-preview'] == {'live_translate'}, 'phân loại: live translate')
check(by['gemini-nano-banana-2.1'] == {'image'}, 'phân loại: ảnh')
check(by['gemini-embedding-2'] == {'embedding'}, 'phân loại: embedding (embedContent)')
check(by['gemini-3.7-robotics-er'] == set(), 'phân loại: robotics bị loại khỏi text')
check(by['gemini-3.8-no-method'] == set() and by['imagen-5.0'] == set(), 'phân loại: thiếu method / không phải gemini-* → không thuộc loại nào')
check('text' in by['gemini-3.8-flash'] and 'live' in by['gemini-3.8-flash'], 'phân loại: model text có bidi cũng được tính cho live (theo API)')

r = reg.rank(['gemini-3.8-flash', 'gemini-4-argon', 'gemini-3.6-flash', 'gemini-4-hydrogen', 'gemini-4-carbon', 'gemini-3.8-flash-preview'])
check(r[:2] == ['gemini-4-hydrogen', 'gemini-4-argon'], f'xếp hạng: thế hệ 4 trước, hydrogen > argon theo family_rank → {r}')
check(r.index('gemini-4-carbon') == 2, 'xếp hạng: họ lạ cùng thế hệ (carbon) sau họ đã biết, nhưng trước thế hệ 3')
check(r.index('gemini-3.8-flash') < r.index('gemini-3.8-flash-preview') < r.index('gemini-3.6-flash'), 'xếp hạng: ổn định > preview, 3.8 > 3.6')
check(reg.version_key('gemini-4-hydrogen')[:2] == (4, 0), 'gemini-4-hydrogen được hiểu là major 4')

net = fresh(Net(CATALOG, offline=True))
reg.refresh(KEYS)
check(reg.summary()['source'] == 'seed', 'offline lần đầu: nguồn = danh sách dự phòng models.json')
check(reg.pick('text', 'newest')[0] == 'gemini-4-hydrogen', f'offline: text newest từ seeds → {reg.pick("text", "newest")[:3]}')
check(reg.pick('text', 'lite', today='2026-12-05')[0] == 'gemini-3.5-flash-lite', 'offline: text lite từ seeds → lite mới nhất')
check(all(c[0] == 'GET' for c in net.calls), 'offline: không gửi request nào ngoài ListModels')

net = fresh(Net(CATALOG, search_answer=json.dumps({'text': ['gemini-4-hydrogen', 'gemini-9-fabricated'], 'tts': ['gemini-3.8-flash-tts'],
                                                  'live': ['gemini-3.8-live']})))
reg.refresh(KEYS, now=1_000_000)
gets = [c for c in net.calls if c[0] == 'GET']
posts = [c for c in net.calls if c[0] == 'POST']
check(reg.summary()['source'] == 'network', 'ListModels thành công: nguồn = network')
check(len(posts) == 1 and posts[0][1].endswith('/interactions'), f'Search: đúng 1 request văn bản cho TẤT CẢ loại ({len(posts)})')
check(posts[0][2] == 'gemini-3.5-flash-lite', f'Search dùng model text rẻ nhất (lite) → {posts[0][2]}')
check(not any('tts' in str(c[2] or '') or ':generateContent' in c[1] for c in posts), 'dò model KHÔNG gọi TTS / generateContent')
check('gemini-9-fabricated' not in reg.pick('text', 'newest'), 'Search trả ID bịa → bị loại vì models.get 404')
check(any(c[1].endswith('/gemini-9-fabricated') for c in gets), 'ID Search chưa có trong catalog được models.get kiểm tra')
check(len([c for c in gets if c[1].endswith('/models')]) == 4, 'ListModels phân trang cho từng key (2 key × 2 trang)')
text_new = reg.pick('text', 'newest', today='2026-12-05')
check(text_new[:3] == ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.9-flash-preview'], f'text newest: mới nhất trước → {text_new[:4]}')
check('gemini-3.5-flash' not in text_new, 'model đã chuyển hướng (3.5-flash → 3.6-flash) bị bỏ')
check('gemini-3.7-robotics-er' not in text_new and 'gemini-3.8-flash-tts' not in text_new, 'text không lẫn robotics/tts')
lite = reg.pick('text', 'lite', today='2026-12-05')
check(lite[:2] == ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'] and lite[2] == 'gemini-4-hydrogen',
      f'lite: lite cũ hơn đứng trước model không-lite mới hơn, hết lite mới tới newest → {lite[:4]}')
tts_before = reg.pick('tts', 'newest', today='2026-12-17')
tts_after = reg.pick('tts', 'newest', today='2026-12-18')
check('gemini-3.1-flash-tts-preview' in tts_before and 'gemini-3.1-flash-tts-preview' not in tts_after, 'TTS cũ: còn tới 17/12, từ 18/12/2026 không còn được chọn')
check(reg.pick('tts', 'lite', today='2026-12-18')[0] == 'gemini-3.8-flash-lite-tts', 'TTS câu ngắn (lite) → gemini-3.8-flash-lite-tts')
check(reg.pick('live', 'newest')[0] in ('gemini-3.8-live', 'gemini-3.8-live-extended-thinking', 'gemini-3.8-flash'), f'live → {reg.pick("live")[:3]}')
check(reg.pick('transcribe')[0] == 'gemini-3.5-transcribe' and reg.pick('live_translate')[0] == 'gemini-3.5-live-translate-preview', 'transcribe / live_translate có model')
check(reg.classify(M('gemini-4-live-translate', ('bidiGenerateContent',))) == {'live_translate'}
      and reg.rank(['gemini-3.5-live-translate-preview', 'gemini-4-live-translate'])[0] == 'gemini-4-live-translate',
      'live_translate: gemini-4-live-translate (Stable) xếp trước 3.5 preview')
check(reg.load_config()['seeds']['live_translate'][0] == 'gemini-4-live-translate', 'seeds live_translate: Gemini 4 Live Translate đứng đầu (dự phòng offline)')
check(reg.output_limit('gemini-3.5-flash-lite') == 8192 and reg.supports_thinking('gemini-4-hydrogen') is True, 'lưu khả năng model: outputTokenLimit, thinking')

n0 = len([c for c in net.calls if c[0] == 'POST'])
reg.refresh(KEYS, force=True, now=1_000_000 + 3600)
reg.refresh(KEYS, force=True, now=1_000_000 + 12 * 3600)
n1 = len([c for c in net.calls if c[0] == 'POST'])
check(n1 == n0, f'Search không chạy lại trong 24 giờ (dù làm mới bắt buộc 2 lần) → {n1 - n0} request')
reg.refresh(KEYS, force=True, now=1_000_000 + 24 * 3600 + 1)
check(len([c for c in net.calls if c[0] == 'POST']) == n1 + 1, 'Search chạy lại sau 24 giờ')
net.search_answer = None
before = len([c for c in net.calls if c[0] == 'POST'])
reg.refresh(KEYS, force=True, now=1_000_000 + 48 * 3600 + 2)
reg.refresh(KEYS, force=True, now=1_000_000 + 48 * 3600 + 60)
check(len([c for c in net.calls if c[0] == 'POST']) == before + 1, 'Search lỗi/hết quota → bỏ qua, không thử lại')

calls = len(net.calls)
reg.refresh(KEYS, now=1_000_000 + 48 * 3600 + 120)
check(len(net.calls) == calls, 'trong TTL 12 giờ: refresh không gửi request (dùng cache)')

net.catalog.pop('gemini-4-hydrogen')
reg.refresh(KEYS, force=True, now=1_000_000 + 49 * 3600)
check('gemini-4-hydrogen' not in reg.pick('text', 'newest'), 'model biến mất khỏi catalog → không được chọn')
check(any(s['from'] == 'gemini-4-hydrogen' for s in reg.summary()['switches']), 'ghi nhận app đã tự chuyển model (hiện ở Cá nhân)')
reg.report('gemini-4-argon', False, 404, 'models/gemini-4-argon is not found')
check(reg.pick('text', 'newest')[0] != 'gemini-4-argon', '404 lúc gọi → đánh dấu không khả dụng, tự lùi model kế')
reg.report('gemini-3.9-flash-preview', False, 400, 'Invalid argument')
check(reg.pick('text', 'newest')[-1] == 'gemini-3.9-flash-preview', 'model mới lỗi 400 lần đầu (thử việc) → xuống cuối danh sách')
reg.refresh(KEYS, force=True, now=1_000_000 + 50 * 3600)
check(reg.pick('text', 'newest')[0] == 'gemini-3.9-flash-preview', 'thử việc chỉ tới lần làm mới sau')

saved = SAVED.get('state')
reg.reset_state()
reg._requests = lambda: Net([], offline=True)
check(reg.load_cache() and reg.summary()['source'] == 'cache', 'mở lại app: nạp ngay bản cache (không chặn boot)')
reg.refresh(KEYS, now=1_000_000 + 80 * 3600)
check(reg.summary()['source'] == 'cache' and reg.pick('text', 'newest')[0] == 'gemini-4-argon' and 'gemini-4-hydrogen' not in reg.pick('text', 'newest'),
      'offline sau khi có cache → dùng cache (model đã biến mất vẫn không được chọn)')

os.environ['GEMINI_MODEL_PIN_TEXT'] = 'gemini-3.6-flash'
check(reg.pick('text', 'lite')[0] == 'gemini-3.6-flash', 'GEMINI_MODEL_PIN_TEXT ghim cứng model khi gỡ lỗi')
os.environ.pop('GEMINI_MODEL_PIN_TEXT')
os.environ['GEMINI_TEXT_MODELS'] = 'gemini-0.1-fake,gemini-3.6-flash'
check('gemini-0.1-fake' not in reg.pick('text', 'newest'), 'GEMINI_TEXT_MODELS chỉ là gợi ý: ID không được Models API xác nhận bị bỏ')
os.environ.pop('GEMINI_TEXT_MODELS')

net = fresh(Net(CATALOG, search_answer='{}'))
reg.refresh(KEYS, now=2_000_000)
config.GEMINI_KEYS[:] = ['AIzaFAKEKEY_ONE_123456789']
config.GEMINI_THINKING_LEVEL = 'low'
sent = []


def fake_post(url, headers=None, json=None, timeout=None):
    model = url.split('/models/')[1].split(':')[0]
    sent.append((model, __import__('json').loads(__import__('json').dumps(json))))
    if model == 'gemini-3.5-flash-lite':
        return Resp(404, {'error': {'code': 404, 'message': f'models/{model} is not found'}})
    if model == 'gemini-3.1-flash-lite':
        return Resp(200, {'candidates': [{'content': {'parts': [{'text': 'OK lite'}]}, 'finishReason': 'STOP'}]})
    if 'thinkingConfig' in (json.get('generationConfig') or {}):
        return Resp(400, {'error': {'code': 400, 'message': 'Unknown name "thinkingConfig": Cannot find field.'}})
    return Resp(200, {'candidates': [{'content': {'parts': [{'text': 'OK ' + model}]}, 'finishReason': 'STOP'}]})


ai.requests.post = fake_post
out = ai.generate('hello')
check(out == 'OK lite' and [s[0] for s in sent] == ['gemini-3.5-flash-lite', 'gemini-3.1-flash-lite'],
      f'ai.generate (hồ sơ lite mặc định): 404 → lùi model kế ngay trong yêu cầu → {[s[0] for s in sent]}')
check(reg.is_unavailable('gemini-3.5-flash-lite'), 'ai.py báo 404 về registry → model bị đánh dấu không khả dụng')
sent.clear()
out = ai.generate('hello', profile='newest')
check(out == 'OK gemini-4-hydrogen' and len(sent) == 2 and 'thinkingConfig' in sent[0][1]['generationConfig']
      and 'thinkingConfig' not in sent[1][1]['generationConfig'], '400 thinkingConfig → gửi lại đúng 1 lần không có trường đó')
sent.clear()
ai.generate('hello again', profile='newest')
check(len(sent) == 1 and 'thinkingConfig' not in sent[0][1]['generationConfig'], 'ghi nhớ theo model: lần sau không gửi thinkingConfig')
p = ai.build_payload('x', 'gemini-3.1-flash-lite', json_mode=True)
check(p['generationConfig']['maxOutputTokens'] == 8192 and 'thinkingConfig' not in p['generationConfig'],
      'kẹp maxOutputTokens ≤ outputTokenLimit; không gửi thinkingConfig cho model khai báo không hỗ trợ')
config.GEMINI_THINKING_LEVEL = ''

reg.apply_to_config(config)
check(config.GEMINI_TEXT_MODELS[0] == reg.pick('text')[0] and config.GEMINI_TRANSCRIBE_MODEL == 'gemini-3.5-transcribe',
      'apply_to_config: danh sách cấu hình cũ dùng chung lựa chọn của registry')

NO_FREE_MSG = ('HTTP 429: You exceeded your current quota. * Quota exceeded for metric: generativelanguage.googleapis.com/'
               'generate_content_free_tier_requests, limit: 0, model: gemini-4-hydrogen')
RATE_MSG = 'HTTP 429: Quota exceeded for metric: generate_content_free_tier_requests, limit: 20, model: gemini-4-hydrogen. Please retry in 31s'
check(reg.is_no_free_error(429, NO_FREE_MSG) and reg.is_no_free_error(0, NO_FREE_MSG), 'nhận ra lỗi "không có gói miễn phí" (429, limit: 0)')
check(not reg.is_no_free_error(429, RATE_MSG) and not reg.is_no_free_error(429, 'Resource has been exhausted') and not reg.is_no_free_error(500, NO_FREE_MSG),
      'vượt giới hạn thường (limit: 20), 429 trống, lỗi 5xx KHÔNG bị coi là không có gói miễn phí')
check(reg.is_no_free_error(400, 'Imagen API is only accessible to billed users at this time.'), 'nhận ra lỗi cần billing (400/403)')

SAVED.clear()
net = fresh(Net(CATALOG, search_answer='{}'))
reg.refresh(KEYS, now=3_000_000)
before_nf = reg.pick('text', 'newest')
check(before_nf[0] == 'gemini-4-hydrogen', f'trước khi biết: text newest bắt đầu bằng model mới nhất → {before_nf[:3]}')
reg.report('gemini-4-hydrogen', False, 429, NO_FREE_MSG)
after_nf = reg.pick('text', 'newest')
check(reg.is_not_free('gemini-4-hydrogen') and 'gemini-4-hydrogen' not in after_nf, f'model không miễn phí bị loại khỏi danh sách chọn → {after_nf[:3]}')
check(after_nf[0] == 'gemini-4-argon', 'lùi đúng sang model miễn phí mới nhất kế tiếp (không nhảy xuống model cũ)')
check(not reg.is_unavailable('gemini-4-hydrogen'), 'không nhầm "không miễn phí" với "không tồn tại" (không đánh dấu 404)')
reg.report('gemini-4-argon', False, 429, RATE_MSG)
check(reg.pick('text', 'newest')[0] == 'gemini-4-argon' and not reg.is_not_free('gemini-4-argon'), '429 thường không làm mất model khỏi danh sách')
reg.report('gemini-3.8-flash-tts', False, 429, NO_FREE_MSG.replace('gemini-4-hydrogen', 'gemini-3.8-flash-tts'))
check(reg.pick('tts', 'newest', today='2026-12-05')[0] == 'gemini-3.8-flash-lite-tts', f'TTS: model mới nhất không miễn phí → dùng TTS miễn phí kế tiếp → {reg.pick("tts", "newest", today="2026-12-05")[:3]}')
check('gemini-4-hydrogen' in reg.summary()['not_free'], 'summary() liệt kê model không miễn phí')
check(any(sw.get('from') == 'gemini-4-hydrogen' for sw in reg.summary()['switches']), 'ghi nhận app đã tự chuyển model (lý do không miễn phí)')

state = SAVED.get('state') or {}
check('gemini-4-hydrogen' in (state.get('not_free') or {}), 'ghi nhớ model không miễn phí vào cache (không dò lại mỗi lần mở app)')
reg.reset_state()
reg._requests = lambda: Net([], offline=True)
reg.load_cache()
check('gemini-4-hydrogen' not in reg.pick('text', 'newest') and reg.pick('text', 'newest')[0] == 'gemini-4-argon', 'mở lại app: vẫn nhớ model không miễn phí')
reg._STATE['not_free']['gemini-4-hydrogen'] = time.time() - reg.NOT_FREE_TTL - 10
check('gemini-4-hydrogen' in reg.pick('text', 'newest'), f'hết hạn ghi nhớ ({reg.NOT_FREE_TTL // 3600} giờ) → dò lại (đề phòng người dùng bật billing)')
reg.report('gemini-4-hydrogen', False, 429, NO_FREE_MSG)
reg.report('gemini-4-hydrogen', True)
check('gemini-4-hydrogen' in reg.pick('text', 'newest') and not reg.is_not_free('gemini-4-hydrogen'), 'gọi thành công → xóa dấu "không miễn phí"')

for mid in [m for m in reg.pick('text', 'newest')]:
    reg.report(mid, False, 429, NO_FREE_MSG)
check(len(reg.pick('text', 'newest')) > 0, 'mọi model đều không miễn phí (key trả phí?) → vẫn trả danh sách để không hỏng hẳn')
reg.refresh(KEYS, force=True, now=3_000_000 + 99 * 3600)
check(reg.pick('text', 'newest')[0] == 'gemini-4-hydrogen' and not reg.summary()['not_free'], 'làm mới bắt buộc (nút làm mới model) xóa ghi nhớ để dò lại')

PAID_ANSWER = json.dumps({'text': ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.8-flash'], 'free': ['gemini-3.8-flash', 'gemini-3.5-flash-lite'], 'paid_only': ['gemini-4-hydrogen']})
net = fresh(Net(CATALOG, search_answer=PAID_ANSWER))
reg.refresh(KEYS, now=4_000_000)
order = reg.pick('text', 'newest')
check(order[0] == 'gemini-4-argon' and order.index('gemini-4-hydrogen') > order.index('gemini-3.8-flash'), f'Search báo trang giá: model "paid_only" xuống sau model chưa rõ/miễn phí → {order[:4]}')
check(order.index('gemini-3.8-flash') < order.index('gemini-3.6-flash'), 'giữ thứ tự mới nhất → cũ hơn trong nhóm miễn phí')
check('gemini-4-hydrogen' in order, 'gợi ý từ Search chưa được kiểm chứng nên chỉ hạ thứ tự, không xóa')
check(len([c for c in net.calls if c[0] == 'POST']) == 1, 'hỏi trang giá dùng chung đúng 1 request Search/24 giờ')
check(not any(c[0] == 'POST' and 'generateContent' in c[1] for c in net.calls), 'dò gói miễn phí không gọi generateContent (không tốn lượt)')
SAVED.clear()
reg.save_cache()
reg.reset_state(); reg.load_cache()
check('gemini-4-hydrogen' in reg._STATE['search_paid'], 'gợi ý free/paid_only từ Search được lưu vào cache')

net = fresh(Net(CATALOG, search_answer='{}'))
reg.refresh(KEYS, now=5_000_000)
cfgp = reg.load_config()['free_tier']['paid_only']
check('gemini-3.1-pro-preview' in cfgp and reg._paid_hint('gemini-3.1-pro-preview') and reg._paid_hint('gemini-3-pro-image') and not reg._paid_hint('gemini-3.5-flash-lite'),
      'models.json free_tier.paid_only (theo trang giá chính thức) hạ model chắc chắn không miễn phí xuống cuối')
check(reg.load_config()['features']['lesson_create']['profile'] == 'newest' and reg.load_config()['features']['lesson_tts']['profile'] == 'newest',
      'tạo bài vẫn dùng hồ sơ newest (mới nhất TRONG các model miễn phí)')

net = fresh(Net(CATALOG, search_answer='{}'))
reg.refresh(KEYS, force=True, now=6_000_000)
config.GEMINI_KEYS[:] = ['AIzaFAKEKEY_ONE_123456789']
config.GEMINI_THINKING_LEVEL = ''
ai._PAIR_COOLDOWN.clear()
ai._KEY_COOLDOWN.clear()
sent2 = []


def fake_post_nofree(url, headers=None, json=None, timeout=None):
    model = url.split('/models/')[1].split(':')[0]
    sent2.append(model)
    if model in ('gemini-4-hydrogen', 'gemini-4-argon'):
        return Resp(429, {'error': {'code': 429, 'message': NO_FREE_MSG.replace('gemini-4-hydrogen', model), 'status': 'RESOURCE_EXHAUSTED'}})
    return Resp(200, {'candidates': [{'content': {'parts': [{'text': 'OK ' + model}]}, 'finishReason': 'STOP'}]})


ai.requests.post = fake_post_nofree
out = ai.generate('lesson', profile='newest')
check(out == 'OK gemini-3.9-flash-preview' and sent2 == ['gemini-4-hydrogen', 'gemini-4-argon', 'gemini-3.9-flash-preview'],
      f'ai.generate: hai model mới nhất không có gói miễn phí không tốn lượt thử → dùng model miễn phí mới nhất kế tiếp → {sent2}')
check(reg.is_not_free('gemini-4-hydrogen') and reg.is_not_free('gemini-4-argon'), 'ai.py báo lỗi không miễn phí về registry')
sent2.clear()
ai.generate('lesson 2', profile='newest')
check(sent2 == ['gemini-3.9-flash-preview'], f'lần sau không gọi lại model không miễn phí → {sent2}')

BUSY_MSG = 'HTTP 503: This model is currently experiencing high demand. Spikes in demand are usually temporary. Please try again later. UNAVAILABLE'
check(reg.is_busy_error(503, '') and reg.is_busy_error(0, BUSY_MSG) and reg.is_busy_error(0, 'Gemini HTTP 503: x'), 'nhận ra lỗi quá tải (503 / high demand)')
check(not reg.is_busy_error(429, RATE_MSG) and not reg.is_busy_error(404, 'not found') and not reg.is_busy_error(400, 'bad request'), '429 thường / 404 / 400 không bị coi là quá tải')
net = fresh(Net(CATALOG, search_answer='{}'))
reg.refresh(KEYS, force=True, now=7_000_000)
top = reg.pick('text', 'newest')
reg.report(top[0], False, 503, BUSY_MSG)
busy_order = reg.pick('text', 'newest')
check(reg.is_busy(top[0]) and busy_order[-1] == top[0] and busy_order[0] == top[1] and set(busy_order) == set(top),
      f'model bị 503 xếp CUỐI (không bị xóa), model mới nhất kế tiếp lên đầu → {busy_order[:2]}…{busy_order[-1]}')
check(not reg.is_unavailable(top[0]) and not reg.is_not_free(top[0]), '503 không bị nhầm với "không tồn tại" hay "không miễn phí"')
reg._BUSY[top[0]] = time.time() - reg.BUSY_TTL - 1
check(reg.pick('text', 'newest')[0] == top[0] and not reg.is_busy(top[0]), f'hết {reg.BUSY_TTL // 60} phút: model mới nhất được thử lại')
reg.report(top[0], False, 0, BUSY_MSG)
reg.report(top[0], True)
check(not reg.is_busy(top[0]) and reg.pick('text', 'newest')[0] == top[0], 'gọi thành công → xóa dấu quá tải')
reg.report(top[0], False, 503, BUSY_MSG)
reg.refresh(KEYS, force=True, now=7_000_000 + 99 * 3600)
check(not reg.is_busy(top[0]), 'làm mới bắt buộc xóa dấu quá tải')
for mid in reg.pick('text', 'newest'):
    reg.report(mid, False, 503, BUSY_MSG)
check(reg.pick('text', 'newest') == top, 'mọi model đều quá tải → vẫn trả đủ danh sách theo thứ tự cũ (không rỗng)')
reg._BUSY.clear()

sent3 = []


def fake_post_busy(url, headers=None, json=None, timeout=None):
    model = url.split('/models/')[1].split(':')[0]
    sent3.append(model)
    if model == top[0]:
        return Resp(503, {'error': {'code': 503, 'message': 'This model is currently experiencing high demand.', 'status': 'UNAVAILABLE'}})
    return Resp(200, {'candidates': [{'content': {'parts': [{'text': 'OK ' + model}]}, 'finishReason': 'STOP'}]})


ai._PAIR_COOLDOWN.clear()
ai._KEY_COOLDOWN.clear()
ai.requests.post = fake_post_busy
out = ai.generate('lesson', profile='newest')
check(out == 'OK ' + top[1] and sent3[0] == top[0] and reg.is_busy(top[0]), f'ai.generate: model mới nhất 503 → dùng model kế tiếp và nhớ là đang quá tải → {sent3}')
sent3.clear()
ai.generate('lesson 2', profile='newest')
check(sent3 == [top[1]], f'lần sau không chờ lại model đang quá tải → {sent3}')
WWW = APP / 'www'
if (WWW / 'index.html').exists():
    allowed = {'models.json', 'webapp/vip.html', 'webapp/vip_lesson_core.js', 'webapp/live_translator.js', 'webapp/live_interpreter.js', 'webapp/exam_core.js'}
    found = set()
    for f in WWW.rglob('*'):
        if f.is_file() and f.suffix in ('.js', '.html', '.json') and 'vendor' not in f.parts:
            if re.search(r'gemini-\d', f.read_text(encoding='utf-8', errors='ignore')):
                found.add(f.relative_to(WWW).as_posix())
    check(found <= allowed, f'www/: tên model Gemini chỉ còn ở fallback có kiểm soát + models.json → {sorted(found)}')
else:
    print('  (bỏ qua kiểm tra www/: chưa build)')

print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
sys.exit(0 if all(results) else 1)
