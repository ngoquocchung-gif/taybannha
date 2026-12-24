#!/usr/bin/env python3
import array
import base64
import io
import json
import math
import re
import sys
import tempfile
import wave

from playwright.sync_api import sync_playwright

from e2e_vozneli import DAY, OVERFLOW, RAW, Run, serve

KEY = 'AIzaWORDS_ONLY_00000000000'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
VI = re.compile('[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỷỹỵ]', re.I)


def speech(text):
    rate, out = 24000, [0] * 7200
    texts = [t.strip().rstrip('.') for t in text.split('<long pause>')]
    for i, t in enumerate(texts):
        for k, part in enumerate(t.split(' ')):
            out += [0] * (2100 if k else 0)
            out += [int(8000 * math.sin(j / 7)) for j in range(int(rate * (0.2 + 0.05 * len(part))))]
        out += [0] * 15600
    buf = io.BytesIO()
    with wave.open(buf, 'wb') as f:
        f.setnchannels(1), f.setsampwidth(2), f.setframerate(rate)
        f.writeframes(array.array('h', out).tobytes())
    return base64.b64encode(buf.getvalue()).decode()


def count(text):
    return re.search(r'(\d+)(?:/| of )5200', text).group(1)


class WordRun(Run):
    def __init__(self, ctx):
        super().__init__(ctx)
        self.spoken, self.limit = [], False

    def route(self, route):
        req = route.request
        if 'generativelanguage.googleapis.com' not in req.url:
            return super().route(route)
        if req.method == 'OPTIONS':
            return route.fulfill(status=204, headers=CORS)
        if ':generateContent' not in req.url or '-tts' not in req.url:
            return route.fulfill(status=503, headers=CORS, body='{}')
        text = json.loads(req.post_data)['contents'][0]['parts'][0]['text']
        self.spoken.append(text)
        if self.limit:
            return route.fulfill(status=429, headers=CORS, json={'error': {'code': 429, 'status': 'RESOURCE_EXHAUSTED', 'message': 'quota'}})
        return route.fulfill(headers=CORS, json={'candidates': [{'finishReason': 'STOP', 'content': {'parts': [{'inlineData': {'mimeType': 'audio/wav', 'data': speech(text)}}]}}]})

    def words(self, query=''):
        f = self.go('/webapp/palabras' + query, 'palabras.html')
        self.wait(f, "!!document.querySelector('.vz-start, .vz-note, .vz-card, #card, #map, #goal') && !document.querySelector('[role=status]')?.textContent.includes('…')")
        return f

    def wait(self, f, expr, timeout=25):
        for _ in range(timeout * 10):
            if f.evaluate(expr):
                return
            self.page.wait_for_timeout(100)
        self.shot('words-timeout')
        raise TimeoutError(expr + ' | ' + f.evaluate('document.body.innerText')[:400] + ' | ' + ' | '.join(self.errors[-3:]))

    def back(self):
        self.page.evaluate("document.getElementById('waClose').click()")
        self.page.wait_for_timeout(350)


def learn(run):
    p = run.page
    p.evaluate("document.querySelector('#tabbar [data-view=learn]').click()")
    p.wait_for_timeout(300)
    run.check('Học tập có mục Từ vựng, không nhắc 6.000 từ', p.evaluate("!!document.querySelector('#vLearn [data-webapp^=\"/webapp/palabras\"]') && !/6[.,]?000/.test(document.body.innerText)"))
    f = run.words()
    run.shot('w-1-home')
    text = f.locator('#view').inner_text()
    run.check('Trang chính: 5200 mục, 26 chủ đề, 260 ngày, 20 mục mới', '5200' in text and f.locator('.pw-topic').count() == 26 and f.locator('[data-day]').count() == 260 and f.locator('[data-day]:visible').count() == 10 and '20' in f.locator('[data-a=learn]').inner_text(), text[:200])
    f.locator('[data-a=settings]').click()
    run.shot('w-2-settings')
    f.locator('#goal').select_option('5')
    p.wait_for_timeout(600)
    run.back()
    run.wait(f, "document.querySelector('[data-a=learn]')?.textContent.includes('5')")
    f.locator('[data-a=learn]').click()
    seen = []
    for i in range(5):
        run.wait(f, "!!document.querySelector('[data-a=flip]')")
        seen.append(f.locator('#card h1').inner_text())
        if i == 1:
            run.shot('w-3-card')
        f.locator('[data-a=flip]').click()
        if i == 1:
            run.shot('w-4-card-back')
        f.locator('[data-grade=good]').click()
        p.wait_for_timeout(250)
    run.wait(f, "!!document.querySelector('.vz-end')")
    run.check('Học đủ 5 thẻ của hôm nay', len(set(seen)) == 5 and '5' in f.locator('.vz-end h1').inner_text(), seen)
    f.locator('[data-a=home]').click()
    run.wait(f, "!document.querySelector('[data-a=learn]')")
    run.check('Đủ mục tiêu thì không mời học thêm, tiến độ 5/5200', '5/5200' in f.locator('.pw-top').inner_text(), f.locator('.pw-top').inner_text())
    run.close_app()
    run.shift = DAY + 60000
    p.evaluate("(n) => localStorage.setItem('__shift', n)", run.shift)
    p.reload()
    run.ready()
    run.until("!document.getElementById('onboard') || true")
    f = run.words('?go=review')
    run.check('Ngày hôm sau mở thẳng 5 mục cần ôn, không mất tiến độ', '/5' in f.locator('.vz-bar').inner_text(), f.locator('.vz-bar').inner_text())
    f.locator('[data-a=flip]').click()
    f.locator('[data-grade=again]').click()
    p.wait_for_timeout(300)
    run.check('Quên thì gặp lại ngay trong lượt', '/6' in f.locator('.vz-bar').inner_text())
    run.close_app()


def look(run):
    p = run.page
    f = run.words()
    f.locator('[data-a=find]').click()
    f.locator('#q').fill('autobus')
    top = f.locator('#hits li').first.inner_text()
    f.locator('#q').fill('nước')
    run.check('Tìm không dấu và theo nghĩa', 'autobús' in top and 'agua' in f.locator('#hits li').first.inner_text(), top)
    f.locator('#hits [data-word=w-agua]').click()
    text = f.locator('#view').inner_text()
    run.shot('w-5-word')
    run.check('Chi tiết: el agua, las aguas, giống cái, có lưu ý', all(x in text for x in ('el agua', 'las aguas', 'el agua fría')), text)
    f.locator('[data-a=fav]').click()
    p.wait_for_timeout(300)
    run.back()
    run.check('Quay lại đúng ô tìm và từ khóa', f.locator('#q').input_value() == 'nước')
    run.back()
    f.locator('[data-a=map]').click()
    p.wait_for_timeout(300)
    run.shot('w-6-map')
    run.check('Sơ đồ có 10 nhánh', f.locator('#map [data-node^="b:"], #map [data-id^="b:"]').count() == 10, f.locator('#map').inner_html()[:500])
    f.locator('.pw-topics [data-topic=viajes]').click()
    p.wait_for_timeout(300)
    run.shot('w-6-map-viajes')
    run.check('Đổi chủ đề trên sơ đồ', '200' in f.locator('#map').inner_text() and f.locator('.pw-topics [aria-pressed=true]').get_attribute('data-topic') == 'viajes')
    run.back()
    f.locator('[data-a=test]').click()
    kinds = []
    for i in range(30):
        if f.locator('.vz-end').count():
            break
        kinds.append(f.locator('#q').get_attribute('data-kind'))
        if i in (0, 1):
            run.shot(f'w-7-quiz-{i}')
        if f.locator('.vz-opt').count():
            f.locator('.vz-opt').first.click()
        else:
            f.locator('#typed').fill('xx')
            f.locator('[data-a=check]').click()
        run.wait(f, "!!document.querySelector('[data-a=next]')")
        p.wait_for_timeout(150)
        f.locator('[data-a=next]').click()
        if i > 12:
            break
    run.check('Kiểm tra có nhiều dạng câu', len(set(kinds)) >= 4, kinds)
    run.shot('w-8-quiz')
    run.close_app()


def parts(run):
    p = run.page
    asked, held, mode = [], [], {'at': 'ok'}

    def gate(route):
        asked.append(re.search(r'palabras_([a-z-]+)\.json', route.request.url).group(1))
        if mode['at'] == 'broken':
            return route.abort()
        if mode['at'] == 'hold':
            return held.append(route)
        return run.route(route)

    p.route(re.compile(r'/webapp/palabras_[a-z-]+\.json'), gate)
    f = run.words()
    first = list(asked)
    f.locator('.pw-topic[data-topic=viajes] summary').click()
    f.locator('[data-day="11"]').click()
    run.wait(f, "document.querySelectorAll('.pw-list li').length === 20")
    run.check('Trang chính không nạp chủ đề nào, mở một ngày chỉ nạp chủ đề của ngày đó', first == [] and asked == ['viajes'], (first, asked))
    run.back()
    mode['at'] = 'broken'
    f.locator('.pw-topic[data-topic=comida-cocina] summary').click()
    f.locator('[data-day="21"]').click()
    run.wait(f, "!!document.querySelector('[data-a=again_open]')")
    mode['at'] = 'ok'
    f.locator('[data-a=again_open]').click()
    run.wait(f, "document.querySelectorAll('.pw-list li').length === 20")
    run.check('Nạp chủ đề hỏng thì báo và thử lại được', 'w-fresa' in f.locator('#view').inner_html())
    run.back()
    mode['at'] = 'hold'
    f.locator('.pw-topic[data-topic=casa-hogar] summary').click()
    f.locator('[data-day="31"]').click()
    run.wait(f, "document.querySelector('[role=status]')?.textContent.includes('…')")
    run.back()
    mode['at'] = 'ok'
    for route in held:
        run.route(route)
    p.wait_for_timeout(600)
    run.check('Bấm quay lại khi đang nạp: dữ liệu về muộn không kéo người học đi chỗ khác', f.locator('.pw-topic').count() == len(f.evaluate('VOCAB.topics')) and not f.locator('.pw-list').count())
    f.locator('[data-a=find]').click()
    f.locator('#q').fill('ajedrez')
    run.wait(f, "!!document.querySelector('#hits [data-word=w-ajedrez]')")
    run.check('Tìm từ ở chủ đề chưa mở vẫn thấy, mỗi chủ đề chỉ nạp một lần', sorted(set(asked)) == sorted(f.evaluate('VOCAB.topics.map((x) => x.id)')) and len(asked) == len(set(asked)) + 1, asked)
    p.unroute(re.compile(r'/webapp/palabras_[a-z-]+\.json'))
    run.close_app()


def sound(run):
    p = run.page
    f = run.words()
    f.locator('[data-day="2"]').click()
    f.locator('#listen').click()
    p.wait_for_timeout(700)
    run.check('Chưa có gói giọng: đọc bằng giọng máy, đúng vùng', f.locator('.pw-list li.on').count() == 1 and f.evaluate('window.__spoken')[-1][1] == 'es-MX')
    f.locator('#listen').click()
    f.locator('[data-a=make]').click()
    run.wait(f, "!!document.querySelector('[data-a=keys]')")
    run.check('Chưa có API key: báo rõ và có nút thêm key', not run.spoken)
    run.close_app()
    p.evaluate("(k) => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", KEY)
    p.reload()
    run.ready()
    f = run.words()
    f.locator('[data-day="2"]').click()
    run.wait(f, "!!document.querySelector('[data-a=make]')")
    f.evaluate("const b = document.querySelector('[data-a=make]'); b.click(); b.click();")
    p.wait_for_timeout(200)
    run.shot('w-9-making')
    run.wait(f, "!document.querySelector('[data-a=make]') && document.getElementById('listen') && window.parent.AppWordAudio.state(2, 'es-MX') === 'ready'")
    run.shot('w-10-ready')
    run.check('Tạo giọng: một lượt cho cả 20 mục dù bấm hai lần', len(run.spoken) == 1 and run.spoken[0].count('<long pause>') == 19, len(run.spoken))
    before = len(f.evaluate('window.__spoken'))
    f.locator('.pw-list [data-hear]').nth(3).click()
    p.wait_for_timeout(900)
    run.check('Nghe từng từ bằng gói vừa tạo, không gọi giọng máy', len(f.evaluate('window.__spoken')) == before)
    f.locator('#listen').click()
    p.wait_for_timeout(1500)
    run.check('Nghe liền cả ngày có đánh dấu từ đang đọc', f.locator('.pw-list li.on').count() == 1)
    f.locator('#listen').click()
    run.close_app()
    p.reload()
    run.ready()
    f = run.words()
    f.locator('[data-day="2"]').click()
    run.wait(f, "window.parent.AppWordAudio.state(2, 'es-MX') === 'ready'")
    run.check('Mở lại app: gói giọng vẫn còn, không tạo lại', len(run.spoken) == 1 and not f.locator('[data-a=make]').count())
    run.back()
    f.locator('[data-day="3"]').click()
    run.limit = True
    f.locator('[data-a=make]').click()
    run.wait(f, "!!document.querySelector('[data-a=make]') && document.querySelector('#pack [role=status]').textContent.includes(':')")
    n = len(run.spoken)
    f.locator('[data-a=make]').click()
    p.wait_for_timeout(500)
    run.shot('w-11-429')
    run.check('Google báo hết lượt: tạm dừng, bấm lại không gửi thêm', len(run.spoken) == n and not re.search('429|quota|Gemini', f.locator('#pack').inner_text()), f.locator('#pack').inner_text())
    run.limit = False
    run.close_app()


def languages(run):
    p = run.page
    key = p.evaluate("AppWordAudio.pack(2, 'es-MX').key")
    f = run.words()
    p.wait_for_timeout(1500)
    had = count(f.locator('.pw-top').inner_text())
    run.close_app()
    p.evaluate("AppI18n.setLang('en')")
    p.evaluate("AppI18n.setSupport('en')")
    p.wait_for_timeout(500)
    f = run.words()
    text = f.locator('#view').inner_text()
    f.locator('[data-day="2"]').click()
    text += f.locator('#view').inner_text()
    run.shot('w-12-en')
    run.check('Giao diện và giải thích tiếng Anh: không sót tiếng Việt, tiến độ giữ nguyên', not VI.search(text) and count(text) == had, (text[:80], VI.findall(text)[:5]))
    run.check('Đổi ngôn ngữ giải thích vẫn dùng gói giọng cũ', p.evaluate("AppWordAudio.pack(2, 'es-MX').key") == key)
    run.close_app()
    p.evaluate("AppI18n.setTargetLocale('es-ES')")
    p.wait_for_timeout(400)
    f = run.words('?word=w-jugo')
    run.wait(f, "document.querySelector('h1').textContent.includes('zumo')")
    text = f.locator('#view').inner_text()
    run.check('Vùng Tây Ban Nha: el zumo, có ghi cách nói ở Mexico', 'zumo' in text and 'jugo' in text)
    run.check('Đổi vùng không dùng lẫn gói giọng', p.evaluate("AppWordAudio.state(2, 'es-ES')") == 'none')
    run.close_app()


def layout(run):
    p, bad, raw = run.page, [], []
    p.set_viewport_size({'width': 360, 'height': 740})
    big = "document.querySelectorAll('body *').forEach((e) => { const s = parseFloat(getComputedStyle(e).fontSize); e.dataset.fs = s; }); document.querySelectorAll('[data-fs]').forEach((e) => e.style.setProperty('font-size', e.dataset.fs * 1.6 + 'px', 'important'))"
    for name, steps in {'home': [], 'day': ['[data-day="5"]'], 'map': ['[data-a=map]'], 'settings': ['[data-a=settings]'], 'test': ['[data-a=test]'], 'cards': ['[data-day="6"]', '[data-a=cards]', '[data-a=flip]']}.items():
        f = run.words()
        for s in steps:
            f.locator(s).click()
        f.evaluate(big)
        f.wait_for_timeout(200)
        bad += [(name, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.shot('w-big-' + name)
        run.close_app()
    run.check('Màn 360 px, chữ lớn: không tràn, không lộ khóa dịch', not bad and not raw, f'{bad} {raw}')


def main():
    srv = serve()
    with tempfile.TemporaryDirectory() as tmp, sync_playwright() as pw:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', service_workers='block', args=['--autoplay-policy=no-user-gesture-required'])
        run = WordRun(ctx)
        ctx.on('response', lambda r: run.errors.append(r.url) if r.status == 404 else None)
        run.open()
        run.ready()
        run.page.evaluate("AppI18n.setSupport('vi')")
        run.page.click('#oSkip')
        run.page.wait_for_timeout(1500)
        for part in (learn, look, parts, sound, languages, layout):
            part(run)
        run.check('Ngoài Google Gemini không gọi máy chủ nào', not run.external, str(run.external[:5]))
        noise = [e for e in run.errors if '503' not in e and '429' not in e]
        run.check('Không có lỗi JavaScript', not noise, str(noise[:5]))
        ctx.close()
    srv.shutdown()
    print(f'\nE2E từ vựng: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
