#!/usr/bin/env python3
import base64
import io
import json
import math
import re
import struct
import sys
import tempfile
import time
import wave

from playwright.sync_api import sync_playwright

from e2e_vozneli import APP, OVERFLOW, RAW, Run, serve

FIX = json.loads((APP / 'tools' / 'fixtures' / 'ai_lesson.json').read_text(encoding='utf-8'))
KEY = 'AIzaE2E_ONLY_00000000000000'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}


def fill(value, lang):
    if isinstance(value, dict):
        return {k: fill(v, lang) for k, v in value.items()}
    if isinstance(value, list):
        return [fill(v, lang) for v in value]
    if value == '@@':
        return lang
    return FIX['texts'][lang][value[1:]] if isinstance(value, str) and value.startswith('@') else value


def speech(parts):
    words, at = [], 300
    for part in parts:
        for w in part['text'].split():
            words.append({'type': 'word_info', 'text': w, 'start_offset': f'{at / 1000}s', 'end_offset': f'{(at + 160) / 1000}s'})
            at += 190
        at += 500
    out = io.BytesIO()
    with wave.open(out, 'wb') as f:
        f.setnchannels(1), f.setsampwidth(2), f.setframerate(24000)
        f.writeframes(b''.join(struct.pack('<h', int(6000 * math.sin(i / 9))) for i in range(24 * at)))
    return base64.b64encode(out.getvalue()).decode(), words


class AiRun(Run):
    def __init__(self, ctx):
        self.mode, self.asked, self.prompts, self.late = 'good', [], [], []
        self.tts, self.heard, self.listen_ok = 0, [], True
        super().__init__(ctx)

    def route(self, route):
        req = route.request
        if 'generativelanguage.googleapis.com' not in req.url:
            return super().route(route)
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS)
        if req.url.endswith('/upload/v1beta/files'):
            return route.fulfill(headers={**CORS, 'access-control-expose-headers': '*', 'x-goog-upload-url': 'https://generativelanguage.googleapis.com/upload/x'}, json={})
        if req.url.endswith('/upload/x'):
            return route.fulfill(headers=CORS, json={'file': {'name': 'files/a', 'uri': 'https://x/files/a', 'state': 'ACTIVE'}})
        if req.url.endswith('/interactions'):
            if not self.listen_ok:
                return route.fulfill(status=500, headers=CORS, json={'error': {'message': 'boom'}})
            return route.fulfill(headers=CORS, json={'id': 'i', 'status': 'completed', 'steps': [{'content': [{'type': 'text', 'text': '', 'annotations': self.heard}]}]})
        if ':generateContent' not in req.url:
            return route.fulfill(status=503, headers=CORS, body='{}')
        if '-tts' in req.url:
            self.tts += 1
            data, self.heard = speech(json.loads(req.post_data)['contents'][0]['parts'])
            return route.fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'inlineData': {'mimeType': 'audio/wav', 'data': data}}]}}]})
        prompt = json.loads(req.post_data)['contents'][0]['parts'][0]['text']
        self.asked.append(req.url)
        self.prompts.append(prompt)
        if self.mode == 'offline':
            return route.abort()
        if self.mode == 'slow':
            self.late.append(route)
            return None
        if self.mode == 'quota':
            return route.fulfill(status=429, headers=CORS, json={'error': {'message': 'Quota exceeded, limit: 20'}})
        if '"texts" has exactly the same keys' in prompt:
            rows, lang = json.loads(prompt.split('LESSON:\n')[1].split('\n\nReturn exactly')[0]), re.search(r'support: "([\w-]+)"', prompt)[1]
            back = {v: k for k, v in FIX['texts']['vi'].items()}
            text = json.dumps({'schemaVersion': 1, 'lessonId': re.search(r'lessonId: "([\w-]+)"', prompt)[1], 'support': lang, 'texts': {k: FIX['texts'][lang][back[v['current']]] for k, v in rows.items()}}, ensure_ascii=False)
        else:
            draft = fill(FIX['draft'], re.search(r'"support": "([\w-]+)", "level"', prompt)[1])
            if self.mode == 'english':
                draft['scenes'][0]['turns'][1]['targetText'] = 'They are twenty pesos and this is the best price for you.'
            text = json.dumps(draft, ensure_ascii=False)
            if self.mode == 'cut':
                text = text[:1500]
        return route.fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': text}]}}]})

    def wait(self, f, expr, timeout=25):
        end = time.time() + timeout
        while not f.evaluate(expr):
            if time.time() > end:
                self.shot('ai-timeout')
                raise TimeoutError(expr + ' | ' + f.evaluate('document.body.innerText')[:600] + ' | ' + ' | '.join(self.errors[-3:]))
            self.page.wait_for_timeout(120)

    def files(self):
        return self.page.evaluate("indexedDB.databases().then((all) => !all.some((d) => d.name === 'vozneli_lesson_files') ? [] : new Promise((ok) => { const r = indexedDB.open('vozneli_lesson_files'); r.onsuccess = () => { const d = r.result; if (!d.objectStoreNames.contains('lessons')) { d.close(); ok([]); return; } const q = d.transaction('lessons').objectStore('lessons').getAll(); q.onsuccess = () => { d.close(); ok(q.result.map((x) => ({ id: x.lessonId, supports: x.supports, print: x.fingerprint }))); }; }; }))")


def answer(f, scope, text):
    card = f.locator(f'{scope} .vz-card').last
    card.locator('.vz-input').fill(text)
    card.locator('[data-a=check]').click()
    f.wait_for_timeout(300)


def create(run, topic=''):
    f = run.go('/webapp/crear', 'crear.html')
    f.fill('#topic', topic)
    f.click('#form [type=submit]')
    return f


def failures(run):
    p = run.page
    f = create(run, 'chợ')
    run.check('Chưa có key: nói rõ cần key, không gọi AI', f.locator('[role=alert]').count() == 1 and f.locator('#keys').count() == 1 and not run.asked)
    run.shot('ai-1-no-key')
    run.close_app()
    f = run.go('/webapp/leccion?id=es-a1-cafe-001', 'leccion.html')
    run.check('Bài có sẵn vẫn mở khi chưa có key', f.locator('.vz-chat').count() > 0)
    run.close_app()
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    for mode, note in (('english', 'thoại lẫn tiếng Anh'), ('cut', 'câu trả lời dở dang')):
        run.mode, before = mode, len(run.asked)
        f = create(run, 'chợ ' + mode)
        run.wait(f, "!!document.querySelector('[role=alert]')")
        run.check(f'AI trả {note}: báo dễ hiểu, không lưu, chỉ một lượt AI', len(run.asked) == before + 1 and run.files() == [], f"{len(run.asked) - before} {f.inner_text('[role=alert]')}")
        if mode == 'english':
            run.shot('ai-2-rejected')
        run.check(f'Lỗi {note} không lộ thông tin kỹ thuật', not re.search(r'JSON|HTTP|model|not_|gemini', f.inner_text('[role=alert]'), re.I), f.inner_text('[role=alert]'))
        run.close_app()
    run.mode = 'quota'
    f = create(run, 'chợ quota')
    run.wait(f, "!!document.querySelector('[role=alert]')")
    run.check('Hết lượt AI: báo và cho thử lại', f.locator('#resume').count() == 1 and run.files() == [])
    run.close_app()
    run.mode = 'slow'
    f = create(run, 'chợ slow')
    run.wait(f, "!!document.querySelector('#st-generate.run')")
    run.shot('ai-3-working')
    p.evaluate('__appHardwareBack()')
    run.wait(f, "!!document.querySelector('[role=alert]')")
    run.check('Back khi đang tạo: hủy và ở lại trang tạo bài', 'hủy' in f.inner_text('[role=alert]') and p.evaluate("!document.getElementById('webapp').hidden"), f.inner_text('[role=alert]'))
    p.wait_for_timeout(500)
    try:
        run.late.pop().fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'text': json.dumps(fill(FIX['draft'], 'vi'))}]}}]})
    except Exception:
        run.late.clear()
    p.wait_for_timeout(800)
    run.check('Kết quả về muộn sau khi hủy không tự thành bài', run.files() == [])
    run.close_app()


def make(run):
    p = run.page
    run.mode, before = 'good', len(run.asked)
    p.evaluate("document.querySelector('#tabbar [data-view=learn]').click()")
    p.wait_for_timeout(400)
    run.check('Học tập có lối tạo bài và bài đã tạo', p.locator('#vLearn .ai-tile[data-webapp*=leccion], #vLearn .ai-tile[data-webapp*=crear]').count() == 2)
    run.shot('ai-4-learn')
    p.locator('#vLearn .ai-tile.accent').click()
    f = run.frame('crear.html')
    ideas = f.locator('[data-idea]').count()
    f.click('[data-level=B1]')
    more = f.locator('[data-idea]').count()
    f.click('[data-level=A1]')
    f.click('[data-idea=market]')
    run.check('Gợi ý theo trình độ, chạm là điền chủ đề', ideas == 6 and more >= ideas and f.input_value('#topic') == 'Mua trái cây ở chợ', f'{ideas} {more}')
    run.shot('ai-5-form')
    f.evaluate("(() => { const b = document.querySelector('#form [type=submit]'); b.click(); b.click(); })()")
    run.wait(f, "!!document.querySelector('#open')")
    made = run.files()
    run.check('Bấm hai lần chỉ tạo một bài, một lượt AI', len(made) == 1 and len(run.asked) == before + 1, f'{made} {len(run.asked) - before}')
    run.check('Lời nhắc gửi AI: vùng Mexico, giải thích tiếng Việt, không có key', 'es-MX' in run.prompts[-1] and '"support": "vi"' in run.prompts[-1] and KEY not in run.prompts[-1])
    run.shot('ai-6-done')
    f.click('#open')
    return made[0]['id']


def study(run, lesson_id):
    f = run.frame('leccion.html')
    f.wait_for_timeout(500)
    text = f.evaluate("document.getElementById('view').textContent")
    run.check('Bài mở bằng đúng trình học, có lời giảng tiếng Việt', 'Mua trái cây ở chợ' in text and 'Cuestan veinte pesos el kilo.' in text and 'để ý câu khách dùng' in text)
    f.evaluate("LessonView.open('dialogue')")
    f.wait_for_timeout(900)
    f.click('#meaning')
    run.shot('ai-7-dialogue')
    for i, right in enumerate((0, 1, 2)):
        f.evaluate("LessonView.open('quiz')")
        f.locator(f'[data-act=c{i + 1}] .vz-opt[data-i="{right}"]').click()
        f.wait_for_timeout(300)
    f.evaluate("LessonView.open('write')")
    f.wait_for_timeout(700)
    slot = '[data-act=w1]'
    answer(f, slot, 'Cuestan los mangos')
    answer(f, slot, 'Los mangos, el precio')
    run.check('Câu khác mẫu: không phán sai, cho xem mẫu', f.locator(f'{slot} .vz-fb.info').count() == 1 and f.locator(f'{slot} [data-a=model]').count() == 1, f.inner_text(slot))
    f.locator(f'{slot} [data-a=model]').click()
    f.wait_for_timeout(200)
    run.shot('ai-8-selfcheck')
    f.locator(f'{slot} [data-a=same]').click()
    f.wait_for_timeout(300)
    run.check('Tự so với mẫu rồi đi tiếp được', f.locator(f'{slot} .vz-card.ok').count() == 1)
    f.evaluate("LessonView.open('speak')")
    f.wait_for_timeout(600)
    answer(f, '#turn', 'me da dos kilos por favor')
    f.locator('#turn [data-a=next]').click()
    f.wait_for_timeout(300)
    answer(f, '#turn', 'Nada mas, gracias')
    run.check('Đóng vai vẫn chỉ ra dấu còn thiếu', 'más' in f.inner_text('#turn .vz-fb'), f.inner_text('#turn'))
    answer(f, '#turn', 'Nada más, gracias')
    f.locator('#turn [data-a=next]').click()
    f.evaluate("LessonView.open('practice')")
    f.wait_for_timeout(600)
    answer(f, '[data-act=t1]', '¿Cuánto cuesta el pan?')
    f.evaluate("LessonView.open('review')")
    f.wait_for_timeout(600)
    f.evaluate("LessonView.pending()")
    for page in ('intro', 'dialogue', 'vocab', 'review'):
        f.evaluate('(x) => LessonView.open(x)', page)
        f.wait_for_timeout(500)
    f.locator('[data-complete]').click()
    f.wait_for_timeout(500)
    run.check('Học xong bài AI', f.evaluate("(id) => JSON.parse(localStorage.getItem('vz_lesson_' + id)).completed > 0", lesson_id), f.evaluate('JSON.stringify(LessonView.pending())'))
    run.close_app()


def reopen(run, lesson_id):
    run.page.close()
    run.mode, before = 'offline', len(run.asked)
    run.open()
    run.ready()
    run.page.evaluate("localStorage.removeItem('vz_gemini_keys')")
    f = run.go('/webapp/leccion?id=' + lesson_id, 'leccion.html')
    run.check('Mở lại không mạng, không key: bài và tiến độ còn nguyên', 'Mua trái cây ở chợ' in f.evaluate("document.getElementById('view').textContent") and len(run.asked) == before)
    run.close_app()
    f = run.go('/webapp/leccion', 'leccion.html')
    run.check('Danh sách có bài bạn tạo và ba bài có sẵn', f.locator('.vz-row').count() == 4 and f.locator('.vz-del').count() == 1)
    run.shot('ai-9-list')
    run.close_app()


def voice(run, lesson_id):
    p = run.page
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    f = run.go('/webapp/leccion?id=' + lesson_id, 'leccion.html')
    f.evaluate("LessonView.open('intro')")
    f.wait_for_timeout(500)
    f.locator('[data-audio]').click()
    f = run.frame('crear.html')
    run.shot('ai-11-audio-ask')
    run.listen_ok = False
    f.click('#go')
    run.wait(f, "!!document.querySelector('[role=alert]')", 40)
    run.check('Tạo được giọng nhưng chưa tìm được câu: tệp vẫn giữ, nói rõ', run.tts == 1 and 'đã được lưu' in f.inner_text('[role=alert]'), f'{run.tts} ' + f.inner_text('[role=alert]'))
    run.listen_ok = True
    f.click('#go')
    f = run.frame('leccion.html')
    f.wait_for_timeout(700)
    run.check('Tìm lại câu không tạo giọng lần hai', run.tts == 1)
    f.evaluate("LessonView.open('dialogue')")
    f.wait_for_timeout(700)
    p.evaluate("window.__spoken.length = 0")
    lines = f.locator('[data-line]')
    run.check('Mọi câu thoại nghe riêng được', lines.count() == 9, str(lines.count()))
    run.shot('ai-12-player')
    f.evaluate("window.__seen = []; new MutationObserver(() => { const n = document.querySelector('.vz-bub.now'); __seen.push(n ? n.dataset.seg : ''); }).observe(document.getElementById('view'), { subtree: true, attributes: true, attributeFilter: ['class'] })")
    lines.nth(0).click()
    f.wait_for_timeout(250)
    first = f.evaluate("document.querySelector('.vz-bub.now')?.dataset.seg")
    lines.nth(4).click()
    f.wait_for_timeout(250)
    second = f.evaluate("[...document.querySelectorAll('.vz-bub.now')].map((x) => x.dataset.seg).join()")
    run.wait(f, "!document.querySelector('.vz-bub.now')", 8)
    run.check('Đổi câu nhanh: chỉ câu sau phát, tự dừng cuối câu', first == 's1t1' and second == 's2t2', f'{first} {second}')
    f.wait_for_timeout(600)
    run.check('Dừng rồi không chạy tiếp sang câu kế', not f.evaluate("document.querySelector('.vz-bub.now')") and set(f.evaluate('__seen')) <= {'', 's1t1', 's2t2'}, str(f.evaluate('__seen')))
    f.locator('[data-replay]').click()
    f.wait_for_timeout(3800)
    run.check('Nghe cả bài: câu đang đọc được đánh dấu', bool(f.evaluate("document.querySelector('.vz-bub.now')")) and 'Dừng' in f.inner_text('[data-play]'), f.inner_text('[data-play]'))
    f.evaluate("LessonView.open('vocab')")
    f.wait_for_timeout(700)
    run.check('Vuốt sang trang khác thì dừng', not f.evaluate("document.querySelector('.vz-bub.now')") and 'Nghe' in f.evaluate("document.querySelector('[data-play]').textContent"))
    run.check('Nút nghe trong bài không dùng giọng của máy', p.evaluate('window.__spoken.length') == 0 and f.evaluate('window.__spoken.length') == 0)
    run.close_app()
    run.page.close()
    run.mode = 'offline'
    run.open()
    run.ready()
    f = run.go('/webapp/leccion?id=' + lesson_id, 'leccion.html')
    run.check('Mở lại không mạng vẫn có giọng đọc của bài', f.locator('[data-line]').count() == 9 and run.tts == 1)
    run.close_app()


def localize(run, lesson_id):
    p = run.page
    old = run.files()[0]
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    p.evaluate("AppI18n.setSupport('en')")
    p.wait_for_timeout(500)
    f = run.go('/webapp/leccion?id=' + lesson_id, 'leccion.html')
    f.evaluate("LessonView.open('intro')")
    f.wait_for_timeout(500)
    run.check('Đổi lời giải thích: bài cũ vẫn mở và mời viết lại', f.locator('[data-localize]').count() == 1)
    run.shot('ai-10-other-support')
    f.locator('[data-localize]').click()
    f = run.frame('crear.html')
    before = len(run.asked)
    run.mode = 'offline'
    f.click('#go')
    run.wait(f, "!!document.querySelector('[role=alert]')")
    run.check('Viết lại lỗi mạng: bài đang có không đổi', run.files()[0] == old)
    run.mode, before = 'good', len(run.asked)
    f.click('#go')
    f = run.frame('leccion.html')
    f.wait_for_timeout(500)
    now = run.files()[0]
    text = f.evaluate("document.getElementById('view').textContent")
    run.check('Lời giải thích mới bằng tiếng Anh, thoại giữ nguyên, một lượt AI', now['supports'] == ['vi', 'en'] and now['print'] == old['print'] and 'Notice the phrase' in text and 'Cuestan veinte pesos el kilo.' in text and len(run.asked) == before + 1, f'{now} {len(run.asked) - before}')
    run.check('Tiến độ bài không mất khi đổi lời giải thích', f.evaluate("(id) => JSON.parse(localStorage.getItem('vz_lesson_' + id)).completed > 0", lesson_id))
    run.close_app()
    p.evaluate("AppI18n.setSupport('vi')")


def layout(run):
    p = run.page
    p.set_viewport_size({'width': 360, 'height': 740})
    bad, raw = [], []
    for link, path in (('/webapp/crear', 'crear.html'), ('/webapp/leccion', 'leccion.html')):
        f = run.go(link, path)
        for size in (16, 32):
            f.evaluate('(n) => document.documentElement.style.setProperty("--vz-fs", n + "px")', size)
            f.wait_for_timeout(300)
            bad += [(link, size, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.shot('ai-w360-' + path.split('.')[0])
        run.close_app()
    run.check('Trang tạo bài và danh sách vừa màn 360 px, chữ lớn', not bad and not raw, f'{bad} {raw}')


def remove(run, lesson_id):
    p = run.page
    f = run.go('/webapp/leccion', 'leccion.html')
    f.locator('.vz-del').click()
    p.wait_for_timeout(500)
    asked = p.evaluate("document.body.innerText").count('không lấy lại được')
    p.evaluate("[...document.querySelectorAll('button')].filter((b) => b.offsetParent && b.closest('[role=dialog],[role=alertdialog],.dlg,.sheet')).pop().click()")
    p.wait_for_timeout(800)
    run.check('Xóa bài có hỏi lại, xóa xong hết khỏi máy', asked == 1 and run.files() == [] and p.evaluate("(id) => localStorage.getItem('vz_lesson_' + id)", lesson_id) is None, f'{asked} {run.files()}')
    run.close_app()


def main():
    srv = serve()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block')
        run = AiRun(ctx)
        run.open()
        run.ready()
        run.page.evaluate("AppI18n.setSupport('vi')")
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1500)
        failures(run)
        lesson_id = make(run)
        study(run, lesson_id)
        reopen(run, lesson_id)
        voice(run, lesson_id)
        localize(run, lesson_id)
        layout(run)
        remove(run, lesson_id)
        run.check('Ngoài Google Gemini không gọi máy chủ nào', not run.external, str(run.external[:5]))
        noise = [e for e in run.errors if not re.search('429|500|503', e)]
        run.check('Không có lỗi JavaScript', not noise, str(noise[:5]))
        ctx.close()
    srv.shutdown()
    print(f'\nE2E bài AI: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
