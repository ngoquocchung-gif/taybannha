#!/usr/bin/env python3
import asyncio, importlib.util, json, sys, tempfile, types
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
tmp = Path(tempfile.mkdtemp())

web = types.ModuleType('aiohttp.web')
class HTTPException(Exception):
    status = 500
    def __init__(self, text=''): super().__init__(text); self.text = text
class HTTPNotFound(HTTPException): status = 404
class HTTPForbidden(HTTPException): status = 403
class Resp(dict): pass
def json_response(data, status=200, **kw): r = Resp(data); r.status = status; return r
web.HTTPException, web.HTTPNotFound, web.HTTPForbidden, web.json_response = HTTPException, HTTPNotFound, HTTPForbidden, json_response
web.FileResponse = lambda path, headers=None: ('file', str(path), headers)
aiohttp = types.ModuleType('aiohttp'); aiohttp.web = web; aiohttp.ClientSession = object; aiohttp.ClientTimeout = object
sys.modules['aiohttp'] = aiohttp; sys.modules['aiohttp.web'] = web

system = types.ModuleType('system'); system.__path__ = []; sys.modules['system'] = system
def stub(name, **attrs):
    m = types.ModuleType('system.' + name); m.__dict__.update(attrs); sys.modules['system.' + name] = m; setattr(system, name, m); return m
import logging
config = stub('config', ROOT=tmp, DATA_DIR=str(tmp), logger=logging.getLogger('t'))
SHARED = {}
SAVED = {}
learner = stub('learner', get_shared_lesson=lambda i: SHARED.get(i), repair_shared_lesson_assets=lambda s: s,
               shared_lesson_assets_ready=lambda s: all(s.get(k) for k in ('image_path', 'audio_en_path', 'audio_vi_path')),
               save_shared_lesson_timeline=lambda i, tl: SAVED.__setitem__(i, tl) or True)
billing = stub('billing', is_vip=lambda uid: True)
for n in ('lesson_factory', 'image', 'teacher', 'live_audio', 'live_teacher', 'vip_lesson', 'voice_catalog', 'teacher_memory', 'transcript_analysis', 'translator_history'):
    stub(n)
stub('i18n', tr=lambda key, **kw: key)

spec = importlib.util.spec_from_file_location('system.live_webapp', ROOT / 'bot' / 'system' / 'live_webapp.py')
lw = importlib.util.module_from_spec(spec); sys.modules['system.live_webapp'] = lw; spec.loader.exec_module(lw)
lw._current_user = lambda request: {'id': 1}

def f(name, data=b'x' * 2000):
    p = tmp / name; p.write_bytes(data); return str(p)

class Req:
    def __init__(self, lesson_id, asset=None, body=None): self.match_info = {'lesson_id': str(lesson_id), 'asset': asset}; self.query = {}; self._body = body
    async def json(self):
        if self._body is None: raise ValueError('no body')
        return self._body

ok = 0
def check(cond, msg):
    global ok
    assert cond, msg
    ok += 1; print('  ✓', msg)

timeline = {'audio_timeline_version': 1, 'audio_duration_ms': 61000, 'segments': [{'id': 'dlg-s1-l1', 'start_ms': 100, 'end_ms': 900, 'timing_status': 'matched'}]}
SHARED[1] = {'status': 'published', 'content': {'title': 'Old'}, 'image_path': f('i1.png'), 'audio_en_path': f('en1.wav'), 'audio_vi_path': f('vi1.wav')}
SHARED[2] = {'status': 'published', 'content': {'title': 'New'}, 'image_path': f('i2.png'), 'audio_main_path': f('main2.wav'), 'audio_timeline': json.dumps(timeline)}
SHARED[3] = {'status': 'published', 'content': {'title': 'Broken'}, 'image_path': f('i3.png')}
SHARED[4] = {'status': 'published', 'content': {'title': 'Outside'}, 'image_path': f('i4.png'), 'audio_main_path': '/etc/hostname'}

d1 = asyncio.run(lw.vip_lesson_library_detail(Req(1)))
check(d1['ok'] and d1['audio_en_url'].endswith('/audio_en') and d1['audio_vi_url'].endswith('/audio_vi') and 'audio_main_url' not in d1, 'bài kho cũ: vẫn trả audio_vi_url/audio_en_url, không có audio_main_url')
d2 = asyncio.run(lw.vip_lesson_library_detail(Req(2)))
check(d2['ok'] and d2['audio_main_url'].endswith('/asset/audio_main'), 'bài kho mới: trả audio_main_url')
check(d2['audio_timeline'] == timeline and d2['audio_duration_ms'] == 61000 and d2['audio_timeline_version'] == 1, 'bài kho mới: trả audio_timeline + duration + version')
check('audio_en_url' not in d2, 'bài mới không có URL cũ giả')
d3 = asyncio.run(lw.vip_lesson_library_detail(Req(3)))
check(getattr(d3, 'status', 200) == 409, 'bài thiếu audio vẫn trả 409 như cũ')
a2 = asyncio.run(lw.vip_lesson_library_asset(Req(2, 'audio_main')))
check(a2[0] == 'file' and a2[1].endswith('main2.wav') and a2[2]['Content-Type'] == 'audio/wav', 'route asset audio_main phục vụ đúng file')
a1 = asyncio.run(lw.vip_lesson_library_asset(Req(1, 'audio_vi')))
check(a1[1].endswith('vi1.wav'), 'route asset audio_vi cũ vẫn hoạt động')
bad = asyncio.run(lw.vip_lesson_library_asset(Req(2, 'secret')))
check(getattr(bad, 'status', 200) == 404, 'asset không hợp lệ -> 404')
d4 = asyncio.run(lw.vip_lesson_library_detail(Req(4)))
check(getattr(d4, 'status', 200) in (403, 409), 'audio_main ngoài DATA_DIR bị chặn')

pending = {'audio_timeline_version': 2, 'audio_script_version': 3, 'transcribe_status': 'pending', 'segments': [], 'script_segments': [{'id': 'guide-intro', 'text': 'Xin chào.'}]}
SHARED[5] = {'status': 'published', 'content': {'title': 'Col'}, 'image_path': f('i5.png'), 'audio_main_path': f('lesson_main.wav'),
             'audio_timeline_json': json.dumps(pending), 'audio_format': 'wav'}
d5 = asyncio.run(lw.vip_lesson_library_detail(Req(5)))
check(d5['ok'] and d5['audio_main_url'].endswith('/audio_main') and d5['audio_timeline']['transcribe_status'] == 'pending'
      and d5['audio_timeline']['script_segments'][0]['id'] == 'guide-intro' and d5['audio_format'] == 'wav',
      'bài kho (cột audio_timeline_json): trả timeline "pending" kèm script_segments + audio_format')
good = {'audio_timeline_version': 2, 'transcribe_status': 'completed', 'alignment_status': 'ok', 'segments': [{'id': 'guide-intro', 'start_ms': 0, 'end_ms': 800}]}
r5 = asyncio.run(lw.lesson_timeline_save(Req(5, body={'timeline': good})))
check(r5['ok'] and SAVED.get(5) == good and r5['alignment_status'] == 'ok', 'POST timeline: lưu timeline WebApp căn cho bài một file')
for label, body in (('thiếu timeline', {}), ('segments sai', {'timeline': {'audio_timeline_version': 2, 'segments': 'x'}}),
                    ('segment thiếu id', {'timeline': {'audio_timeline_version': 2, 'segments': [{'start_ms': 1}]}}),
                    ('thiếu version', {'timeline': {'segments': []}}), ('body không phải JSON', None)):
    SAVED.clear()
    rb = asyncio.run(lw.lesson_timeline_save(Req(5, body=body)))
    check(getattr(rb, 'status', 200) == 400 and not SAVED, f'POST timeline {label} -> 400, không ghi')
r1 = asyncio.run(lw.lesson_timeline_save(Req(1, body={'timeline': good})))
check(getattr(r1, 'status', 200) == 409 and not SAVED, 'POST timeline cho bài cũ hai file -> 409, không ghi')
r9 = asyncio.run(lw.lesson_timeline_save(Req(99, body={'timeline': good})))
check(getattr(r9, 'status', 200) == 404, 'POST timeline bài không tồn tại -> 404')
import inspect
check("app.router.add_post('/api/lesson/{lesson_id}/timeline', lesson_timeline_save)" in inspect.getsource(lw.add_routes), 'route POST /api/lesson/{lesson_id}/timeline đã đăng ký')
print(f'\n{ok} passed, 0 failed')
