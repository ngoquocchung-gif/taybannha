#!/usr/bin/env python3
import io
import json
import math
import re
import struct
import sys
import wave
from pathlib import Path

APP = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(APP / 'bot'))
from system import lesson_audio
from playwright.sync_api import sync_playwright

WEB = APP / 'bot' / 'webapp'
ORIGIN = 'http://app.test'
LESSON = {
    'title': 'Ordering coffee', 'level': 'A2', 'introduction_vi': 'Hôm nay bạn học gọi cà phê lịch sự.',
    'situations': [
        {'title': 'Counter', 'context_vi': 'Bạn đứng ở quầy gọi món.', 'dialogue': [
            {'speaker': 'Barista', 'text': 'Hi, what can I get you today?'}, {'speaker': 'You', 'text': 'A small latte, please.'}]},
        {'title': 'Paying', 'context_vi': 'Bạn trả tiền.', 'dialogue': [
            {'speaker': 'Barista', 'text': 'That will be four dollars.'}, {'speaker': 'You', 'text': 'Here you are, thank you.'}]},
    ],
    'vocabulary': [{'word': 'latte', 'meaning_vi': 'cà phê sữa'}, {'word': 'small', 'meaning_vi': 'nhỏ'}],
}
SCRIPT = lesson_audio.prepare_main_script(LESSON, {'level': 'A2'})
SEGS = SCRIPT['segments']


def make_words():
    words, t = [], 300
    for seg in SEGS:
        for w in seg['text'].split():
            words.append({'type': 'word_info', 'text': w, 'start_offset': f'{t / 1000:.3f}s', 'end_offset': f'{(t + 280) / 1000:.3f}s'})
            t += 320
        t += 500
    return words, t


WORDS, END_MS = make_words()


def wav_bytes(ms):
    n = int(24000 * ms / 1000)
    bio = io.BytesIO()
    w = wave.open(bio, 'wb')
    w.setnchannels(1); w.setsampwidth(2); w.setframerate(24000)
    w.writeframes(b''.join(struct.pack('<h', int(math.sin(i / 8) * 8000)) for i in range(n)))
    w.close()
    return bio.getvalue()


WAV = wav_bytes(END_MS + 1000)
STATE = {'timeline77': lesson_audio.pending_timeline(SCRIPT, END_MS + 1000), 'posts': [], 'tts': 0, 'interactions': 0, 'uploads': 0, 'gets': []}
CORS = {'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Headers': '*', 'Access-Control-Allow-Methods': '*',
        'Access-Control-Expose-Headers': 'x-goog-upload-url, X-Goog-Upload-URL'}


def jresp(route, data, status=200, headers=None):
    route.fulfill(status=status, content_type='application/json', body=json.dumps(data, ensure_ascii=False), headers=dict(CORS, **(headers or {})))


VI = json.loads((APP / 'bot' / 'i18n' / 'vi' / 'app.json').read_text(encoding='utf-8'))
I18N_STUB = ('<script>window.AppI18n={t:(k,v)=>String(' + json.dumps(VI, ensure_ascii=False).replace('</', '<\\/') +
             '[k]||k).replace(/\\{(\\w+)\\}/g,(m,n)=>v&&n in v?v[n]:m),apply(){},fmt:{date:(d)=>d.toLocaleDateString("vi-VN")}};</script>')


def route_app(route):
    req = route.request
    path = req.url[len(ORIGIN):].split('?')[0]
    if path == '/webapp/hoc-homnay':
        return route.fulfill(status=200, content_type='text/html; charset=utf-8', body=(WEB / 'hoc_homnay.html').read_text().replace('<head>', '<head>' + I18N_STUB, 1))
    if path == '/webapp/vip-lesson-core.js':
        return route.fulfill(status=200, content_type='text/javascript', body=(WEB / 'vip_lesson_core.js').read_text())
    if path == '/webapp/lesson-view.css':
        return route.fulfill(status=200, content_type='text/css', body=(WEB / 'lesson_view.css').read_text())
    if path == '/favicon.ico':
        return route.fulfill(status=204, body='')
    if path == '/webapp/lesson-view.js':
        return route.fulfill(status=200, content_type='text/javascript', body=(WEB / 'lesson_view.js').read_text())
    if path == '/webapp/community_lib.js':
        return route.fulfill(status=200, content_type='text/javascript', body=(WEB / 'community_lib.js').read_text())
    if path == '/api/vip/lesson/library':
        items = [{'id': 77, 'level': 'A2', 'title': 'Ordering coffee', 'category': 'roleplay'}, {'id': 50, 'level': 'A2', 'title': 'Old lesson', 'category': 'roleplay'}]
        return jresp(route, {'ok': True, 'items': items, 'total': 2, 'page': 1, 'pages': 1})
    if path == '/api/vip/lesson/config':
        return jresp(route, {'ok': True, 'models': ['gemini-3.5-flash-lite'], 'tts_models': ['gemini-3.8-flash-tts'], 'tts_voices': ['Kore'], 'limits': {}})
    m = re.match(r'^/api/vip/lesson/library/(\d+)$', path)
    if m:
        lid = int(m.group(1))
        STATE['gets'].append(lid)
        base = f'/api/vip/lesson/library/{lid}/asset'
        if lid == 77:
            return jresp(route, {'ok': True, 'lesson': LESSON, 'image_url': base + '/image', 'source': 'warehouse', 'lesson_id': 77,
                                 'audio_main_url': base + '/audio_main', 'audio_timeline': STATE['timeline77'], 'audio_duration_ms': END_MS + 1000,
                                 'audio_format': 'wav'})
        return jresp(route, {'ok': True, 'lesson': dict(LESSON, title='Old lesson', study_guide_vi=None), 'image_url': base + '/image',
                             'source': 'warehouse', 'lesson_id': 50, 'audio_en_url': base + '/audio_en', 'audio_vi_url': base + '/audio_vi'})
    if re.match(r'^/api/vip/lesson/library/\d+/asset/image$', path):
        return route.fulfill(status=200, content_type='image/png', body=(APP / 'src' / 'assets' / 'ai-tutor-logo.png').read_bytes())
    if re.match(r'^/api/vip/lesson/library/\d+/asset/audio_(main|en|vi)$', path):
        return route.fulfill(status=200, content_type='audio/wav', body=WAV)
    m = re.match(r'^/api/lesson/(\d+)/timeline$', path)
    if m and req.method == 'POST':
        body = req.post_data_json
        STATE['posts'].append((int(m.group(1)), body))
        STATE['timeline77'] = body['timeline']
        return jresp(route, {'ok': True})
    STATE.setdefault('missing', []).append(path)
    return route.fulfill(status=404, body='{}')


def route_google(route):
    req = route.request
    url = req.url
    if req.method == 'OPTIONS':
        return route.fulfill(status=204, headers=CORS)
    if ':generateContent' in url:
        body = req.post_data_json or {}
        if 'AUDIO' in json.dumps(body.get('generationConfig') or {}):
            STATE['tts'] += 1
        return jresp(route, {'error': {'message': 'not mocked'}}, 500)
    if url.endswith('/upload/v1beta/files'):
        STATE['uploads'] += 1
        return jresp(route, {}, headers={'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload-session/u1'})
    if url.endswith('/upload-session/u1'):
        return jresp(route, {'file': {'name': 'files/abc', 'uri': 'https://generativelanguage.googleapis.com/v1beta/files/abc', 'state': 'ACTIVE'}})
    if url.endswith('/v1beta/interactions'):
        STATE['interactions'] += 1
        return jresp(route, {'id': 'i1', 'status': 'completed', 'steps': [{'type': 'model_output', 'content': [{'type': 'text', 'text': 'x', 'annotations': WORDS}]}]})
    if req.method == 'DELETE':
        return jresp(route, {})
    return jresp(route, {}, 404)


results = []


def check(ok, msg):
    results.append(bool(ok))
    print(('✅ ' if ok else '❌ ') + msg)


def main():
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860})
        ctx.add_init_script("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaSyTEST_KEY_1234567890abcdef']));")
        ctx.route(re.compile(r'^http://app\.test/.*'), route_app)
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route_google)
        page = ctx.new_page()
        errs = []
        page.on('console', lambda m: m.type == 'error' and errs.append(m.text[:300]))
        page.on('pageerror', lambda e: errs.append(str(e)[:300]))
        page.goto(ORIGIN + '/webapp/hoc-homnay')
        page.wait_for_function("typeof openWarehouseLesson === 'function' && window.LessonView", timeout=20000)
        page.wait_for_timeout(800)

        page.evaluate("openWarehouseLesson('77')")
        page.wait_for_function("window.LessonView.audioState().segments > 0", timeout=30000)
        page.wait_for_timeout(800)
        st = page.evaluate("window.LessonView.audioState()")
        check(st['mode'] == 'single' and st['url'].startswith('blob:') and st['segments'] == len(SEGS),
              f"bài kho một file: player một file, timeline {st['segments']}/{len(SEGS)} đoạn")
        check(STATE['tts'] == 0 and STATE['interactions'] == 1 and STATE['uploads'] == 1,
              f"căn thời gian: TTS={STATE['tts']}, Transcribe={STATE['interactions']}, upload={STATE['uploads']}")
        post = STATE['posts'][0][1]['timeline'] if STATE['posts'] else {}
        check(len(STATE['posts']) == 1 and STATE['posts'][0][0] == 77 and post.get('alignment_status') == 'ok' and post.get('transcribe_status') == 'completed'
              and [s['id'] for s in post.get('segments') or []] == [s['id'] for s in SEGS] and post.get('script_segments'),
              f"POST /api/lesson/77/timeline: alignment={post.get('alignment_status')}, {len(post.get('segments') or [])} đoạn, giữ script_segments")
        check('AIza' not in json.dumps(post), 'timeline gửi về không chứa API key')
        hosts = page.evaluate("[...document.querySelectorAll('[data-seg-host],[data-audio-segment-id]')].map(e=>e.dataset.segHost||e.dataset.audioSegmentId)")
        check(all(s['id'] in hosts for s in SEGS if s['id'].startswith(('guide-hook', 'guide-coach', 'guide-challenge', 'dlg-'))),
              'mọi đoạn hướng dẫn/hội thoại trong timeline có chỗ hiển thị tương ứng (study_guide_vi khớp lời đọc)')
        page.screenshot(path=str(APP / 'test-shots' / 'gd7_warehouse_audio.png'), full_page=False) if (APP / 'test-shots').exists() else None

        page.evaluate("openWarehouseLesson('77')")
        page.wait_for_timeout(2500)
        st2 = page.evaluate("window.LessonView.audioState()")
        check(STATE['interactions'] == 1 and len(STATE['posts']) == 1 and st2['segments'] == len(SEGS),
              f"mở lại bài: dùng timeline đã lưu (Transcribe vẫn {STATE['interactions']}, POST vẫn {len(STATE['posts'])})")

        page.evaluate("openWarehouseLesson('50')")
        page.wait_for_timeout(2500)
        legacy = page.evaluate("[!!document.getElementById('lvAudio-vi') || !!document.querySelector('[id^=lvAudio]'), window.LessonView.audioState().mode]")
        check(STATE['interactions'] == 1 and len(STATE['posts']) == 1 and legacy[1] != 'single',
              f"bài kho cũ (audio_vi/audio_en): giữ player hai file (mode={legacy[1]}), không căn/không lưu timeline")
        check(not errs, 'không có lỗi console' + (': ' + ' | '.join(errs[:3]) + ' ' + str(STATE.get('missing')) if errs else ''))
        b.close()
    print(f'\n{sum(results)} passed, {len(results) - sum(results)} failed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
