#!/usr/bin/env python3
import array
import base64
import http.client
import io
import json
import math
import os
import re
import subprocess
import sys
import time
import wave
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8793
LIB_PORT = e2e.PORT + 1
LIB = 'https://lib.e2e.workers.dev'
RATE = 24000
TOPIC = [r[1] for r in json.loads((e2e.APP / 'bot/webapp/vocab6000/data/index.json').read_text(encoding='utf-8'))['rows'] if r[3] == 'T01']
TTS = []
LIMIT = {'left': 99, 'glue': 0}


def tone(word):
    return 300 + 8 * TOPIC.index(word)


def speech(words):
    out = array.array('h', [0] * int(RATE * 0.3))
    for i, word in enumerate(words):
        n = int(RATE * (0.22 + 0.055 * len(word)))
        step = 2 * math.pi * tone(word) / RATE
        out.extend(int(9000 * math.sin(step * j)) for j in range(n))
        out.extend([0] * int(RATE * (0.65 if i < len(words) - 1 else 0.4)))
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(RATE)
        w.writeframes(out.tobytes())
    return buf.getvalue()


def route_google(route):
    req = route.request
    if '/interactions' in req.url and req.method == 'POST':
        body = req.post_data_json
        item = body['input'][0]['content'][0] if isinstance(body.get('input'), list) else {}
        text = item.get('text', '')
        if '<long pause>' in text:
            if LIMIT['left'] <= 0:
                return route.fulfill(status=429, content_type='application/json', body=json.dumps({'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED', 'message': 'quota exceeded'}}))
            LIMIT['left'] -= 1
            words = [x.strip() for x in text.split('<long pause>')]
            words = [w if w in TOPIC else w[:-1] for w in words]
            style = ((item.get('annotations') or [{}])[0]).get('style', '')
            voice = body['generation_config']['speech_config'][0]['voice']
            TTS.append({'words': words, 'style': style, 'voice': voice})
            if LIMIT['glue'] > 0:
                LIMIT['glue'] -= 1
                words = words[:7] + words[8:]
            return route.fulfill(status=200, content_type='application/json', body=json.dumps({'output_audio': {'type': 'audio', 'mime_type': 'audio/wav', 'data': base64.b64encode(speech(words)).decode()}}))
    if '-tts:' in req.url and LIMIT['left'] <= 0:
        return route.fulfill(status=429, content_type='application/json', body=json.dumps({'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED', 'message': 'quota exceeded'}}))
    return e2e.route_google(route)


def lib(method, path, body=None, headers=None):
    c = http.client.HTTPConnection('127.0.0.1', LIB_PORT, timeout=30)
    c.request(method, path, body=body, headers=headers or {})
    r = c.getresponse()
    return r.status, dict(r.getheaders()), r.read()


def route_lib(route):
    req = route.request
    headers = {k: v for k, v in req.headers.items() if k.lower() not in ('host', 'content-length', 'accept-encoding', 'connection')}
    st, h, data = lib(req.method, req.url[len(LIB):], req.post_data_buffer, headers)
    route.fulfill(status=st, headers={k: v for k, v in h.items() if k.lower() not in ('content-length', 'transfer-encoding', 'connection')}, body=data)


def route_config(route):
    cfg = json.loads((e2e.WWW / 'app.config.json').read_text(encoding='utf-8'))
    cfg['community'] = {'url': LIB}
    route.fulfill(status=200, content_type='application/json', body=json.dumps(cfg))


PITCH = """async (jobs) => {
    const out = [];
    for (const [id, accent] of jobs) {
        const url = await AppWordAudio.clip(id, accent);
        if (!url) { out.push(null); continue; }
        const buf = await new OfflineAudioContext(1, 1, 24000).decodeAudioData(await (await fetch(url)).arrayBuffer());
        const x = buf.getChannelData(0), from = Math.floor(x.length * 0.3), to = Math.floor(x.length * 0.7);
        let n = 0; for (let i = from + 1; i < to; i++) if (x[i - 1] < 0 && x[i] >= 0) n++;
        let edge = 0; for (let i = 0; i < 480; i++) edge = Math.max(edge, Math.abs(x[i]), Math.abs(x[x.length - 1 - i]));
        out.push({ hz: Math.round(n / ((to - from) / 24000)), ms: Math.round(x.length / 24), edge: Math.round(edge * 1000) / 1000 });
    }
    return out;
}"""


def start(ctx, lang_name, key):
    p = ctx.new_page()
    p.errs = []
    p.on('pageerror', lambda e: p.errs.append(str(e)))
    if os.environ.get('E2E_LOG'):
        p.on('console', lambda m: print('   [log]', m.text[:300]))
    p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
    p.wait_for_selector('#boot', state='hidden', timeout=120000)
    e2e.pick_language(p)
    p.fill('#oName', lang_name)
    if key:
        p.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaSyTEST_KEY_1234567890abcdef']))")
    p.click('#oGo')
    p.wait_for_selector('#vHome:not([hidden])', timeout=60000)
    p.wait_for_timeout(800)
    return p


def vocab_frame(p, hash_):
    p.evaluate("(h) => AppHost.openWebApp('/webapp/tu6000/' + h, '6000')", hash_)
    end = time.time() + 40
    while time.time() < end:
        el = p.query_selector('#waFrame')
        fr = el.content_frame() if el else None
        try:
            if fr and 'vocab6000' in fr.url and fr.query_selector('main.view .card, main.view .lcard, main.view .hero'):
                return fr
        except Exception:
            pass
        p.wait_for_timeout(300)
    raise TimeoutError('vocab6000')


SPY = """() => {
    window.__said = []; window.__played = [];
    const synth = window.speechSynthesis;
    synth.speak = (u) => { window.__said.push(u.text); setTimeout(() => u.onend && u.onend({}), 20); };
    const real = HTMLMediaElement.prototype.play;
    HTMLMediaElement.prototype.play = function () { window.__played.push(String(this.src).slice(0, 5)); return real.call(this); };
}"""


def main():
    srv = e2e.serve()
    worker = subprocess.Popen(['node', '--no-warnings', str(e2e.APP / 'tools/community-library-worker/dev_server.mjs'), str(LIB_PORT)], env=dict(os.environ), stdout=subprocess.PIPE, stderr=subprocess.STDOUT)
    worker.stdout.readline()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail if not ok else '')

    def index():
        return json.loads(lib('GET', '/v1/library/wordaudio')[2])['items']

    def new_ctx(b, locale):
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale=locale)
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route_google)
        ctx.route(re.compile(r'^https://lib\.e2e\.workers\.dev/.*'), route_lib)
        ctx.route(re.compile(r'.*/app\.config\.json.*'), route_config)
        return ctx

    try:
        with sync_playwright() as pw:
            b = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
            print('— Máy A (tiếng Việt, có key): bấm "Học từ mới chủ đề này"')
            a = start(new_ctx(b, 'vi-VN'), 'Chung', True)
            fr = vocab_frame(a, '#/topic/T01')
            check('Mở chủ đề chưa có audio: chưa tạo gì, chưa gọi giọng đọc AI', not TTS and fr.query_selector('[data-word-audio]').get_attribute('hidden') is not None, TTS[:1])
            LIMIT['left'] = 0
            fr.evaluate(SPY)
            fr.click('a.btn.pri.big')
            fr.wait_for_selector('.lcard .word', timeout=20000)
            first = fr.inner_text('.lcard .word')
            check('Vào học ngay, không phải chờ tạo audio; từ đầu tiên đọc bằng giọng máy', first == TOPIC[0] and fr.evaluate('__said')[:1] == [TOPIC[0]], [first, fr.evaluate('__said')])
            e2e.wait_js(a, "AppWordAudio.topicState('T01','us').state === 'waiting'", 60000)
            check('Hết lượt giọng đọc AI: vẫn học bình thường bằng giọng máy, không báo lỗi', fr.query_selector('[data-word-audio]').get_attribute('hidden') is not None and not TTS)
            check('Chưa có audio thì chưa gửi gì lên cộng đồng', index() == [])
            LIMIT['left'] = 99
            a.evaluate("AppHost.closeWebApp()")
            a.reload()
            a.wait_for_selector('#boot', state='hidden', timeout=120000)
            a.wait_for_timeout(800)
            fr = vocab_frame(a, '#/learn?set=new&topic=T01')
            t0 = time.time()
            e2e.wait_js(a, "AppWordAudio.topicState('T01','us').state === 'ready'", 120000)
            print(f'   xử lý xong sau {time.time() - t0:.1f} s; bộ nhớ Pyodide', a.evaluate("Math.round((performance.memory || {}).usedJSHeapSize / 1e6)"), 'MB heap JS')
            check('CHỈ MỘT lần gọi giọng đọc AI cho cả 200 từ', [len(x['words']) for x in TTS] == [200] and TTS[0]['words'] == TOPIC, [len(x['words']) for x in TTS])
            check('Yêu cầu đúng giọng Anh-Mỹ, không tạo Anh-Anh', 'American' in TTS[0]['style'], TTS[0]['style'])
            info = a.evaluate("""(async () => {
                const db = await new Promise((r) => { const q = indexedDB.open('vozneli_word_audio'); q.onsuccess = () => r(q.result); });
                const all = (s) => new Promise((r) => { const q = db.transaction(s).objectStore(s).getAll(); q.onsuccess = () => r(q.result); });
                const f = await all('files'), p = await all('parts');
                return { files: f.map((x) => ({ key: x.key, type: x.blob.type, size: x.blob.size, segs: x.segs.length, ids: x.ids.length, sec: Math.round(x.duration_ms / 1000) })), parts: p.length };
            })()""")
            f = info['files'][0] if info['files'] else {}
            print('   file:', f)
            check('Đúng MỘT file audio cho cả 200 từ + 200 mốc thời gian, không còn mảnh tạm', len(info['files']) == 1 and f['segs'] == f['ids'] == 200 and info['parts'] == 0, info)
            check('File nén Ogg Opus gọn (< 1,5 MB)', f.get('type') == 'audio/ogg' and f.get('size', 9e9) < 1500000, f)
            picks = [0, 1, 24, 49, 50, 99, 100, 107, 124, 125, 149, 150, 198, 199]
            pit = a.evaluate(PITCH, [[f'V01{i + 1:03d}', 'us'] for i in picks])
            bad = [(TOPIC[i], tone(TOPIC[i]), r) for i, r in zip(picks, pit) if not r or abs(r['hz'] - tone(TOPIC[i])) > 6 or r['edge'] > 0.25]
            check('Bấm từ nào phát đúng đoạn của từ đó trong file (14 từ rải khắp file)', not bad, bad)
            end = time.time() + 20
            while time.time() < end and not index():
                a.wait_for_timeout(300)
            items = index()
            check('File tự động lên kho dùng chung', len(items) == 1 and items[0]['key'] == f.get('key') and items[0]['size_bytes'] == f.get('size'), items)
            fr.evaluate(SPY)
            fr.evaluate("location.hash = '#/topic/T01'")
            fr.wait_for_selector('.wordrow .say', timeout=20000)
            check('Trang chủ đề báo đã có audio 200 từ', '200' in fr.inner_text('[data-word-audio]'), fr.inner_text('[data-word-audio]'))
            a.screenshot(path=str(e2e.SHOTS / 'v6_topic_audio_ready.png'))
            fr.click('.wordrow .say')
            a.wait_for_timeout(1800)
            check('Nút loa trong danh sách từ phát audio AI, không dùng giọng máy', fr.evaluate('__played') == ['blob:'] and fr.evaluate('__said') == [], [fr.evaluate('__played'), fr.evaluate('__said')])
            check('Máy A không có lỗi JS', not a.errs, ' | '.join(a.errs[:3]))
            a.close()

            print('— Máy B (tiếng Pháp, KHÔNG có key): bấm vào mục từ vựng')
            n_tts = len(TTS)
            c = start(new_ctx(b, 'fr-FR'), 'Marie', False)
            check('Trước khi vào mục từ vựng: chưa tải gì', c.evaluate('AppWordAudio.state().files') == 0)
            fr = vocab_frame(c, '#/dashboard')
            e2e.wait_js(c, 'AppWordAudio.state().files === 1', 20000)
            check('Vào mục từ vựng là tải ngay file có sẵn, chưa cần bấm nút phát âm', c.evaluate("AppWordAudio.has('V01200','us')"))
            pit = c.evaluate(PITCH, [['V01060', 'us'], ['V01200', 'us'], ['V01060', 'uk']])
            check('Máy B phát đúng từ từ file tải về; chưa có file Anh-Anh', abs(pit[0]['hz'] - tone(TOPIC[59])) <= 6 and abs(pit[1]['hz'] - tone(TOPIC[199])) <= 6 and pit[2] is None, pit)
            res = fr.evaluate("""(async () => {
                const { Pron } = await import('./modules/pronunciation.js');
                const said = []; speechSynthesis.speak = (u) => { said.push(u.text); setTimeout(() => u.onend && u.onend({}), 20); };
                const say = async (t, o) => { said.length = 0; const t0 = performance.now(); const ok = await Pron.speakAsync(t, o); return { ok, ms: Math.round(performance.now() - t0), said: said.slice() }; };
                const out = { word: await say('people'), uk: await say('people', { accent: 'uk' }), other: await say('reservation'), sentence: await say('People are nice.'), slow: await say('people', { rate: 0.75 }) };
                const real = AppWebView.wordAudio.clip; AppWebView.wordAudio.clip = () => Promise.reject(new Error('x'));
                out.broken = await say('people'); AppWebView.wordAudio.clip = real;
                return out;
            })()""")
            check('Từ có audio → phát audio AI; tốc độ chậm vẫn phát được', res['word']['ok'] and not res['word']['said'] and res['word']['ms'] > 400 and not res['slow']['said'] and res['slow']['ms'] > res['word']['ms'], res)
            check('Chọn Anh-Anh khi chỉ có Anh-Mỹ, từ của chủ đề chưa có audio, câu ví dụ → giọng máy', res['uk']['said'] == ['people'] and res['other']['said'] == ['reservation'] and res['sentence']['said'] == ['People are nice.'], res)
            check('Audio lỗi → tự chuyển sang giọng máy, không im lặng', res['broken']['said'] == ['people'], res['broken'])
            fr.evaluate("location.hash = '#/learn?set=new&topic=T01'")
            c.wait_for_timeout(1500)
            check('Học chủ đề đã có trên cộng đồng → không tạo lại', len(TTS) == n_tts and len(index()) == 1)
            c.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaSyTEST_KEY_1234567890abcdef'])); window.dispatchEvent(new Event('storage'))")
            c.evaluate("(async () => { const A = AppCommunity.api; const i = A.wordAudioIndex; A.wordAudioIndex = async () => ({ ok: false, error: 'network_error' }); AppWordAudio.learn('T01', 'uk', []); await new Promise((r) => setTimeout(r, 1500)); A.wordAudioIndex = i; })()")
            check('Mất kết nối tới kho chung → không tạo để khỏi tốn lượt trùng', len(TTS) == n_tts, len(TTS) - n_tts)
            LIMIT.update(left=2, glue=1)
            c.evaluate("AppWordAudio.learn('T01', 'uk', [])")
            e2e.wait_js(c, "AppWordAudio.topicState('T01','uk').state === 'waiting'", 60000)
            st = c.evaluate("AppWordAudio.topicState('T01','uk')")
            check('AI đọc sót từ → chia đôi đọc lại; hết lượt giữa chừng → giữ phần đã có', [len(x['words']) for x in TTS[n_tts:]] == [200, 100] and st['done'] == 100, [[len(x['words']) for x in TTS[n_tts:]], st])
            check('Phần đã có phát được ngay', c.evaluate("AppWordAudio.has('V01001','uk') && !AppWordAudio.has('V01150','uk')"))
            LIMIT.update(left=99, glue=0)
            c.evaluate("AppWordAudio.learn('T01', 'uk', [])")
            c.wait_for_timeout(1500)
            c.evaluate("AppWordAudio.learn('T01', 'uk', [])")
            e2e.wait_js(c, "AppWordAudio.topicState('T01','uk').state === 'ready'", 60000)
            check('Lần sau chỉ đọc 100 từ còn thiếu, giọng Anh-Anh', [len(x['words']) for x in TTS[n_tts:]] == [200, 100, 100] and all('British' in x['style'] for x in TTS[n_tts:]))
            pit = c.evaluate(PITCH, [['V01100', 'uk'], ['V01101', 'uk'], ['V01200', 'uk']])
            check('File ghép từ hai phần vẫn phát đúng từng từ', all(abs(r['hz'] - tone(TOPIC[i])) <= 6 for r, i in zip(pit, (99, 100, 199))), pit)
            n_tts = len(TTS)
            c.evaluate('AppHost.closeWebApp()')

            print('— 20 từ mới hằng ngày')
            c.evaluate(SPY)
            c.evaluate("window.AppNav.show('lesson')")
            c.evaluate('window.__answer.show()')
            c.locator('#input').fill('/tuhomnay')
            c.click('#btnSend')
            c.wait_for_selector('#screen button:has-text("🔊")', timeout=60000)
            c.locator('#screen .pacts .pbtn.primary').last.click()
            c.wait_for_timeout(2500)
            c.locator('#screen button', has_text='🔊').last.click()
            c.wait_for_timeout(2500)
            check('Thẻ lật trong gia sư: nút 🔊 phát từ audio chủ đề, không tạo audio riêng, không gửi thêm tin', c.evaluate('__played')[:1] == ['blob:'] and len(TTS) == n_tts and c.locator('#screen .aplayer').count() == 0, [c.evaluate('__played'), c.evaluate('__said')])
            c.evaluate('__played.length = 0; __said.length = 0')
            c.evaluate('window.__answer.show()')
            c.locator('#input').fill('/tuhomnay')
            c.click('#btnSend')
            c.wait_for_timeout(2500)
            c.wait_for_selector('#screen button:has-text("🔊")', timeout=60000)
            c.locator('#screen button', has_text='🔊').last.click()
            c.wait_for_selector('#screen .v6grid button.v6w', timeout=60000)
            c.wait_for_timeout(2600)
            chips = c.locator('#screen .v6grid').last.locator('button.v6w')
            check('"Nghe cả danh sách": 20 từ của hôm nay, tự phát lần lượt từ audio chủ đề, không tạo audio riêng', chips.count() == 20 and len(TTS) == n_tts and len(c.evaluate('__played')) >= 2 and set(c.evaluate('__played')) == {'blob:'} and c.evaluate('__said') == [], [chips.count(), c.evaluate('__played'), c.evaluate('__said')])
            check('Từ đang đọc được tô sáng', c.locator('#screen .v6w.on').count() == 1)
            c.screenshot(path=str(e2e.SHOTS / 'v6_list_audio.png'))
            c.locator('#screen .v6play').last.click()
            c.wait_for_timeout(300)
            c.evaluate('__played.length = 0')
            chips.nth(6).click()
            c.wait_for_timeout(1600)
            check('Bấm một từ trong danh sách → chỉ phát từ đó rồi dừng', c.evaluate('__played') == ['blob:'] and c.locator('#screen .v6w.on').count() == 0, c.evaluate('__played'))
            check('Máy B không có lỗi JS', not c.errs, ' | '.join(c.errs[:3]))
            b.close()
    finally:
        worker.kill()
        srv.shutdown()
    print(f'\n{sum(results)}/{len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
