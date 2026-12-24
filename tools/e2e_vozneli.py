#!/usr/bin/env python3
import functools
import http.server
import json
import sys
import tempfile
import threading
import time
import zipfile
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
SHOTS = APP / 'test-shots'
PORT = 8791
BASE = f'http://127.0.0.1:{PORT}/'
DAY = 86400000

INIT = r"""
(() => {
  const now = Date.now.bind(Date), Real = Date;
  const shift = () => Number(localStorage.getItem('__shift') || 0);
  class Shifted extends Real { constructor(...a) { if (a.length) super(...a); else super(now() + shift()); } static now() { return now() + shift(); } }
  window.Date = Shifted;
  Object.defineProperty(navigator, 'onLine', { get: () => false });
  window.__asked = [];
  if (navigator.mediaDevices) navigator.mediaDevices.getUserMedia = (c) => { window.top.__asked.push(c); const mic = localStorage.getItem('__mic'); if (!mic) return Promise.reject(new DOMException('denied', 'NotAllowedError')); const a = new AudioContext(), out = a.createMediaStreamDestination(); if (mic === 'tone') { const o = a.createOscillator(); o.connect(out); o.start(); } window.top.__tracks = out.stream.getTracks(); return Promise.resolve(out.stream); };
  const mode = localStorage.getItem('__speech');
  delete window.SpeechRecognition; delete window.webkitSpeechRecognition;
  if (mode) window.SpeechRecognition = class {
    start() { window.top.__asked.push('speech'); window.top.__heardLang = this.lang; const said = JSON.parse(localStorage.getItem('__said') || '{}'); setTimeout(() => {
      if (said.error) this.onerror && this.onerror({ error: said.error });
      else this.onresult && this.onresult({ results: [said.alts ? said.alts.map((x) => ({ transcript: x })) : [{ transcript: said.text, confidence: said.confidence }]] });
      this.onend && this.onend(); }, 30); }
    stop() { this.onend && this.onend(); } abort() {}
  };
  const spoken = []; let speaking = null; window.__overlap = 0; window.__spoken = spoken;
  const synth = { getVoices: () => [{ lang: 'es-MX', name: 'mx' }, { lang: 'es-ES', name: 'es' }], speak(u) { if (speaking) window.__overlap++; speaking = u; spoken.push([u.text, u.lang]); setTimeout(() => { if (speaking === u) { speaking = null; u.onend && u.onend(); } }, 400); }, cancel() { speaking = null; } };
  window.SpeechSynthesisUtterance = class { constructor(text) { this.text = text; } };
  Object.defineProperty(window, 'speechSynthesis', { configurable: true, get: () => synth });
})();
"""


def serve():
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass
    H.extensions_map.update({'.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'})
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=str(WWW)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


class Run:
    def __init__(self, ctx):
        self.ctx, self.results, self.external, self.errors = ctx, [], [], []
        self.shift = 0
        self.slow = 0
        ctx.route('**/*', self.route)
        ctx.add_init_script(INIT)

    def route(self, route):
        url = route.request.url
        if '/worker.js' in url and self.shift:
            late = '{const n=Date.now.bind(Date);const R=Date;self.Date=class extends R{constructor(...a){a.length?super(...a):super(n()+%d)}static now(){return n()+%d}}}' % (self.shift, self.shift)
            route.fulfill(content_type='text/javascript', body=late + (WWW / 'worker.js').read_text(encoding='utf-8'))
        elif url.startswith((BASE, 'blob:', 'data:')):
            if self.slow and 'practica.html' in url:
                time.sleep(self.slow / 1000)
            route.continue_()
        else:
            self.external.append(url)
            route.abort()

    def check(self, name, ok, detail=''):
        self.results.append(bool(ok))
        print(('✓ ' if ok else '✗ ') + name + (f' · {detail}' if detail and not ok else ''), flush=True)

    def open(self):
        self.page = p = self.ctx.new_page()
        p.on('pageerror', lambda e: self.errors.append(str(e)))
        p.on('console', lambda m: self.errors.append(m.text) if m.type == 'error' and 'ERR_FAILED' not in m.text else None)
        p.goto(BASE)
        return p

    def until(self, expr, timeout=20000):
        end = time.time() + timeout / 1000
        while not self.page.evaluate(expr):
            if time.time() > end:
                self.shot('timeout')
                raise TimeoutError(expr[:90] + ' | ' + ' | '.join(self.errors[-4:]))
            self.page.wait_for_timeout(150)

    def ready(self):
        self.until("document.getElementById('boot').hidden && (!document.getElementById('sheet').hidden || localStorage.getItem('vz_onboarded') === 'true')", timeout=120000)

    def frame(self, path):
        end = time.time() + 20
        while time.time() < end:
            for f in self.page.frames:
                if path in f.url:
                    try:
                        if f.evaluate("document.readyState === 'complete' && !!document.getElementById('view') && document.getElementById('view').children.length > 0"):
                            return f
                    except Exception:
                        pass
            self.page.wait_for_timeout(100)
        raise TimeoutError('không mở được ' + path)

    def go(self, link, path):
        self.page.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); }", link)
        return self.frame(path)

    def close_app(self):
        for _ in range(8):
            if self.page.evaluate("document.getElementById('webapp').hidden"):
                return
            self.page.evaluate("document.getElementById('waClose').click()")
            self.page.wait_for_timeout(300)
        raise RuntimeError('không đóng được trang')

    def api(self, method, url, body=None):
        if self.page.evaluate("document.getElementById('webapp').hidden"):
            self.go('/webapp/grammar', 'grammar.html')
            out = self.api(method, url, body)
            self.close_app()
            return out
        return self.page.evaluate("async ([m, u, b]) => { const f = [...document.querySelectorAll('iframe')].find((x) => x.contentWindow); const r = await f.contentWindow.fetch(u, { method: m, headers: { 'Content-Type': 'application/json' }, body: b ? JSON.stringify(b) : undefined }); return r.json(); }", [method, url, body])

    def shot(self, name):
        SHOTS.mkdir(exist_ok=True)
        self.page.screenshot(path=str(SHOTS / f'{name}.png'))


ANSWERS = {
    'order_coffee': 'Quiero un café, por favor', 'order_juice': 'Quiero un jugo, por favor', 'order_any': 'Quiero un té, por favor', 'order_tea_bakery': 'Quiero un té, por favor',
    'order_water_station': 'Quiero un agua, por favor', 'ask_card_cafe': '¿Puedo pagar con tarjeta?', 'ask_card_bookshop': '¿Puedo pagar con tarjeta?',
}


def visible(frame):
    return frame.evaluate("document.body.innerText")


def solve(run, f, scope, wrong=None):
    card = f.locator(f'{scope} .vz-card').last
    item = card.get_attribute('data-item')
    data = f.evaluate("(id) => { const x = ES_CONTENT.bank.items[id]; return { mode: x.mode, correct: x.correct, model: x.model && x.model[AppI18n.targetLocale()], answers: x.answers }; }", item)
    if data['mode'] == 'choice':
        card.locator(f".vz-opt[data-i=\"{data['correct']}\"]").click()
    else:
        text = (data['answers'] or [None])[0] or data['model'].split(' / ')[0]
        card.locator('.vz-input').fill(wrong or text)
        card.locator('[data-a=check]').click()
    f.wait_for_timeout(300)
    return item


def onboarding(run):
    p = run.page
    run.check('Màn đầu có 3 bước, giao diện nhận theo máy', p.locator('#sheetCard .ob-dots i').count() == 3 and p.evaluate('AppI18n.ui()') == 'en')
    p.click('[data-ob-ui=vi]')
    p.wait_for_timeout(300)
    run.check('Chọn Tiếng Việt đổi ngay giao diện và ngôn ngữ giải thích', p.evaluate('AppI18n.ui() + AppI18n.support()') == 'vivi' and 'Tiếp' in p.inner_text('#oGo'))
    p.click('[data-ob-sup=es]')
    p.wait_for_timeout(200)
    run.check('Chọn được giải thích hoàn toàn bằng Español', p.evaluate('AppI18n.support()') == 'es')
    p.click('[data-ob-sup=vi]')
    p.click('#oGo')
    text = p.inner_text('#sheetCard')
    run.check('Bước vùng có câu mẫu Mexico và Tây Ban Nha', 'jugo de naranja' in text and 'zumo de naranja' in text)
    p.click('[data-region=es-MX]')
    p.click('#oGo')
    run.check('Nút Back lùi về bước trước, không thoát app', p.evaluate('__appHardwareBack()') == 'onboarding' and p.locator('[data-region]').count() == 2)
    p.click('#oGo')
    p.fill('#oName', 'Lan')
    run.shot('01-onboarding')
    run.check('Chưa xin micro hay camera ở màn đầu', p.evaluate('__asked.length') == 0)
    p.click('#oGo')


def lesson(run):
    f = run.frame('leccion.html')
    run.check('Bài đầu tiên mở ngay, không cần key và không cần mạng', 'cà phê' in visible(f).lower())
    run.check('Trạng thái âm thanh đúng thật: chưa có bản thu', 'chưa có bản thu' in f.inner_text('#audioState'))
    run.shot('02-lesson-intro')
    f.click('[data-open=dialogue]')
    f.wait_for_timeout(900)
    run.check('Trang hội thoại theo Mexico', '¿Qué le sirvo?' in f.inner_text('#lv-s-dialogue') and 'ochenta pesos' in f.inner_text('#lv-s-dialogue'))
    f.locator('#lv-s-dialogue .ln').first.click()
    run.check('Chạm câu hiện nghĩa tiếng Việt', 'Anh dùng gì ạ?' in f.inner_text('#lv-s-dialogue'))
    says = f.locator('#lv-s-dialogue .vz-say')
    says.nth(0).click()
    says.nth(1).click()
    f.wait_for_timeout(100)
    run.check('Bấm hai câu liên tiếp không phát chồng', f.evaluate('__overlap') == 0 and len(f.evaluate('__spoken')) == 2)
    run.shot('03-dialogue')
    before = f.evaluate('LessonView.current()')
    f.evaluate("document.getElementById('lvNext').click()")
    f.wait_for_timeout(900)
    run.check('Sang trang thì dừng tiếng', before == 'dialogue' and f.locator('.vz-say.on').count() == 0)
    f.evaluate("document.getElementById('lvNext').click()")
    f.wait_for_timeout(900)
    for act in ('c1', 'c2'):
        solve(run, f, f'[data-act={act}]')
    run.shot('04-choice')
    f.evaluate("document.getElementById('lvNext').click()")
    f.wait_for_timeout(900)
    item = solve(run, f, '[data-act=w1]', wrong='Quiero una café, por favor')
    text = f.inner_text('[data-act=w1]')
    run.check('Trả lời sai có lý do tiếng Việt và cách sửa', item == 'order_coffee' and 'un café' in text and f.locator('[data-act=w1] .vz-fb.bad').count() == 1, text)
    run.shot('05-wrong')
    f.locator('[data-act=w1] .vz-input').fill('Quiero un café, por favor')
    f.locator('[data-act=w1] [data-a=check]').click()
    f.wait_for_timeout(300)
    run.check('Sửa đúng thì hoàn thành câu', f.locator('[data-act=w1] .vz-fb.good').count() == 1)
    f.evaluate("document.getElementById('lvNext').click()")
    f.wait_for_timeout(900)
    f.locator('#turn .vz-input').fill('Quiero un café, por favor')
    f.locator('#turn [data-a=check]').click()
    f.wait_for_timeout(200)
    f.locator('#turn [data-a=next]').click()
    f.wait_for_timeout(200)
    run.check('Nhân vật hỏi ¿Algo más?', '¿Algo más?' in f.inner_text('#rp'))
    f.locator('#turn .vz-input').fill('Sí, un jugo, por favor')
    f.locator('#turn [data-a=check]').click()
    f.wait_for_timeout(300)
    run.shot('06-roleplay')


def reopen(run):
    p = run.page
    p.wait_for_timeout(2500)
    p.close()
    p = run.open()
    run.ready()
    run.check('Mở lại vẫn đúng ngôn ngữ và vùng', p.evaluate("[AppI18n.ui(), AppI18n.support(), AppI18n.targetLocale()].join()") == 'vi,vi,es-MX')
    run.check('Mở lại không hiện màn đầu lần nữa', p.locator('#sheet').is_hidden())


def finish_lesson(run):
    f = run.go('/webapp/leccion?id=es-a1-cafe-001', 'leccion.html')
    f.wait_for_timeout(700)
    run.check('Mở lại đúng trang đang học', f.evaluate('LessonView.current()') == 'speak', f.evaluate('LessonView.current()'))
    state = f.evaluate("JSON.parse(localStorage.getItem('vz_lesson_es-a1-cafe-001'))")
    run.check('Giữ nhánh gọi thêm sau khi đóng app', [x['tag'] for x in state['path']][-1] == 'add' and state['node'] == 'added', json.dumps(state['path']))
    f.locator('#turn .vz-input').fill('No, nada más, gracias')
    f.locator('#turn [data-a=check]').click()
    f.wait_for_timeout(200)
    f.locator('#turn [data-a=next]').click()
    f.wait_for_timeout(200)
    run.check('Kết thúc gọi món thì sang tính tiền', 'ochenta pesos' in f.inner_text('#rp'))
    f.locator('#turn .vz-input').fill('¿Puedo pagar con tarjeta?')
    f.locator('#turn [data-a=check]').click()
    f.wait_for_timeout(200)
    f.locator('#turn [data-a=next]').click()
    f.wait_for_timeout(300)
    run.check('Đi hết nhánh gọi thêm', 'hoàn thành' in f.inner_text('#rp').lower())
    f.evaluate("LessonView.open('practice')")
    f.wait_for_timeout(900)
    for act in ('t1', 't2'):
        solve(run, f, f'[data-act={act}]')
    f.evaluate("LessonView.open('review')")
    f.wait_for_timeout(900)
    run.check('Trang xem lại liệt kê câu từng sai', 'Đã sửa' in f.inner_text('#wrap'), f.inner_text('#wrap'))
    left = f.evaluate('LessonView.pending()')
    for page in [x for x in left if x != 'review']:
        f.evaluate("(p) => LessonView.open(p)", page)
        f.wait_for_timeout(900)
        f.evaluate("document.getElementById('lvNext').click()")
        f.wait_for_timeout(900)
    f.evaluate("LessonView.open('review')")
    f.wait_for_timeout(900)
    f.locator('[data-complete]').click()
    f.wait_for_timeout(600)
    run.check('Hoàn thành bài', f.locator('[data-next]').count() == 1, f.inner_text('#wrap'))
    run.shot('07-complete')
    f.evaluate("LessonView.open('speak')")
    f.wait_for_timeout(900)
    f.locator('#rpAgain').click()
    for text in ('Un café, por favor', 'Nada más, gracias', '¿Puedo pagar con tarjeta?'):
        f.locator('#turn .vz-input').fill(text)
        f.locator('#turn [data-a=check]').click()
        f.wait_for_timeout(300)
        f.locator('#turn [data-a=next]').click()
        f.wait_for_timeout(300)
    tags = [x['tag'] for x in f.evaluate("JSON.parse(localStorage.getItem('vz_lesson_es-a1-cafe-001')).path")]
    run.check('Đi hết nhánh kết thúc ngay', tags[1] == 'finish' and len(tags) == 3, str(tags))
    f.wait_for_timeout(1200)
    r = run.api('GET', '/api/learning/report?days=7')
    run.check('Bài hoàn thành và câu trả lời được ghi nhận', r['activity']['by_module'].get('lesson', 0) > 5, json.dumps(r['activity']['by_module']))
    return f


def next_day(run, days):
    run.shift += days * DAY
    run.page.evaluate("(ms) => localStorage.setItem('__shift', String(Number(localStorage.getItem('__shift') || 0) + ms))", days * DAY)
    run.close_app()
    reopen(run)
    run.go('/webapp/grammar', 'grammar.html')


def reviews(run):
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Đã sửa đúng ở tình huống tiệm bánh nên chưa đến hạn trong ngày', not [x for x in q['items'] if x['item_id'].startswith('error:order')])
    next_day(run, 1)
    p = run.page
    q = run.api('GET', '/api/learning/review?limit=50')
    errs = [x for x in q['items'] if x['item_id'].startswith('error:')]
    run.check('Lỗi vào lịch ôn kèm lý do tiếng Việt', any(x['item_id'] == 'error:order:agreement_gender' for x in errs) and 'tình huống mới' in errs[0]['subtitle'], json.dumps(errs, ensure_ascii=False)[:300])
    run.check('Không có đề xuất bài thi hay tiếng Anh', not any(w in json.dumps(q, ensure_ascii=False).lower() for w in ('ielts', 'sat ', 'thpt', 'tiếng anh', '/webapp/exam')))
    run.close_app()
    p.evaluate("document.querySelector('#tabbar [data-view=home]').click()")
    run.until("!document.getElementById('ctaReview').hidden", timeout=15000)
    run.shot('08-home')
    home = p.inner_text('#vHome')
    run.check('Trang chủ ưu tiên Ôn lỗi, Thử thách nói, Luyện nhanh và không có nút Tiếp tục', all(x in home for x in ('cần ôn', 'Thử thách nói', 'Luyện nhanh')) and 'Tiếp tục' not in home, home)
    p.click('#ctaReview')
    f = run.frame('practica.html')
    first = f.locator('.vz-card').get_attribute('data-item')
    run.check('Ôn lỗi mở đúng mục tiêu, khác câu cũ', first.startswith('order_') and first != 'order_tea_bakery', first)
    run.shot('09-review')
    for _ in range(12):
        if not f.locator('.vz-card').count():
            break
        solve(run, f, '#slot')
        f.locator('[data-a=next]').click()
        f.wait_for_timeout(200)
    f.wait_for_timeout(1200)
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Đúng độc lập ở ngữ cảnh mới thì hẹn ngày khác', not any(x['item_id'] == 'error:order:agreement_gender' for x in q['items']), json.dumps([x['item_id'] for x in q['items']]))
    next_day(run, 1)
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Sau 1 ngày chưa đến hạn bậc 3 ngày', not any(x['item_id'] == 'error:order:agreement_gender' for x in q['items']))
    next_day(run, 2)
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Đủ 3 ngày thì đến hạn trở lại', any(x['item_id'] == 'error:order:agreement_gender' for x in q['items']))
    run.close_app()


def age_case(run):
    f = run.go('/webapp/practica?mode=speak', 'practica.html')
    f.evaluate("(() => { const h = document.getElementById('slot'); h.innerHTML = ''; EsUI.card(h, 'age_self', { module: 'practice', mic: true }); })()")
    f.locator('#slot [data-a=mic]').click()
    f.wait_for_timeout(200)
    run.check('Máy không hỗ trợ tiếng nói: có lối đọc to rồi gõ', 'gõ lại' in f.inner_text('#slot') and f.locator('#slot [data-a=mic]').is_hidden(), f.inner_text('#slot'))
    run.check('Máy không hỗ trợ tiếng nói thì không xin micro', run.page.evaluate('__asked.length') == 0)
    f.locator('#slot .vz-input').fill('Soy veinte años')
    f.locator('#slot [data-a=check]').click()
    f.wait_for_timeout(800)
    run.check('Soy veinte años được chữa thành Tengo veinte años', 'Tengo veinte años' in f.inner_text('#slot'), f.inner_text('#slot'))
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Lỗi nói tuổi nằm trong mục cần ôn', any(x['item_id'] == 'error:age:ser_tener_age' for x in q['items']))
    reopen(run)
    f = run.go('/webapp/practica?mode=review&goal=age', 'practica.html')
    item = f.locator('.vz-card').get_attribute('data-item')
    run.check('Mở lại app rồi thử tuổi của người khác', item in ('age_friend', 'age_brother', 'age_any'), item)
    f.locator('#slot [data-a=hint]').click()
    solve(run, f, '#slot')
    f.wait_for_timeout(800)
    q = run.api('GET', '/api/learning/review?limit=50')
    run.check('Đúng nhờ gợi ý chưa đổi lịch ôn', any(x['item_id'] == 'error:age:ser_tener_age' for x in q['items']))
    run.close_app()


def switch(run):
    p = run.page
    due = run.api('GET', '/api/learning/review?limit=50')
    p.evaluate("document.querySelector('#tabbar [data-view=settings]').click()")
    p.wait_for_selector('#fLang', state='attached')
    p.evaluate("document.getElementById('fLang').click()")
    p.click('#sheetCard [data-lg=en]')
    p.wait_for_timeout(500)
    p.evaluate("document.getElementById('pfRegion').click()")
    p.click('#sheetCard [data-region=es-ES]')
    p.wait_for_timeout(500)
    run.check('Đổi giao diện sang English và vùng sang Tây Ban Nha', p.evaluate("[AppI18n.ui(), AppI18n.support(), AppI18n.targetLocale()].join()") == 'en,vi,es-ES')
    p.evaluate("document.getElementById('pfSupLang').click()")
    p.click('#sheetCard [data-lg=en]')
    p.wait_for_timeout(500)
    after = run.api('GET', '/api/learning/review?limit=50')
    run.check('Đổi ngôn ngữ và vùng giữ nguyên lịch ôn', [x['item_id'] for x in due['items']] == [x['item_id'] for x in after['items']] and 'wrong' in after['items'][0]['subtitle'], after['items'][0]['subtitle'])
    f = run.go('/webapp/leccion?id=es-a1-cafe-001', 'leccion.html')
    f.evaluate("LessonView.open('dialogue')")
    f.wait_for_timeout(900)
    text = f.inner_text('#lv-s-dialogue')
    run.check('Bài học theo Tây Ban Nha, lời dẫn tiếng Anh', '¿Qué le pongo?' in text and 'zumo de naranja' in text and 'Notice how' in text, text[:300])
    run.shot('10-spain-en')
    run.close_app()
    f = run.go('/webapp/grammar#/verbs/ir', 'grammar.html')
    run.check('Bảng động từ vùng Tây Ban Nha có vosotros vais', 'vosotros' in visible(f) and 'vais' in visible(f))
    run.close_app()


def navigation(run):
    p = run.page
    run.check('Đường dẫn bài thi cũ bị từ chối', all(p.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); return document.getElementById('webapp').hidden; }", u) for u in ('/webapp/exam', '/webapp/exam?exam=thpt', '/webapp/exam.html', '/webapp/vip', '/webapp/tu6000/')))
    f = run.go('/webapp/grammar', 'grammar.html')
    f.locator('[data-go="#/topic/es-a1-tener-age"]').click()
    f.wait_for_timeout(200)
    f.locator('[data-go="#/drill/es-a1-tener-age"]').click()
    f.wait_for_timeout(200)
    a = p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(300)
    b = f.evaluate('location.hash')
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(300)
    c = f.evaluate('location.hash')
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(500)
    run.check('Back đi từng bước rồi đóng trang', b == '#/topic/es-a1-tener-age' and c in ('#/', '') and p.locator('#webapp').is_hidden(), f'{a} {b} {c}')
    p.evaluate("document.querySelector('#tabbar [data-view=learn]').click()")
    p.wait_for_timeout(200)
    run.check('Học tập liệt kê ba bài và không có Tiếp tục', p.locator('#learnLessons .exam-card').count() == 3 and 'Continue' not in p.inner_text('#vLearn'))
    run.shot('11-learn')
    p.evaluate("document.querySelector('#tabbar [data-view=progress]').click()")
    run.until("document.querySelector('#pgHub .skbar') || document.querySelector('#pgHub .btn')", timeout=15000)
    run.shot('12-progress')
    run.check('Tiến độ tách ngữ pháp, nghe, phản xạ, chính tả', all(x in p.inner_text('#vProgress') for x in ('Grammar', 'Listening', 'Spoken reply', 'Spelling')), p.inner_text('#vProgress')[:500])


OVERFLOW = "(() => { const w = document.documentElement.clientWidth; return [...document.querySelectorAll('body *')].filter((e) => { const r = e.getBoundingClientRect(); if (!r.width || !r.height || r.right <= w + 1 || r.left >= w) return false; for (let p = e.parentElement; p; p = p.parentElement) { const s = getComputedStyle(p); if (/auto|scroll|hidden|clip/.test(s.overflowX)) return false; } return true; }).slice(0, 3).map((e) => e.className || e.tagName); })()"
RAW = "(() => { const t = document.body.innerText; return (t.match(/\\b(?:vz|app|bot|lv|wp|guide)\\.[a-z_]+(?:\\.[a-z_0-9]+)+/g) || []).slice(0, 5); })()"


def layouts(run, width, zoom):
    p = run.page
    p.set_viewport_size({'width': width, 'height': 740})
    big = f"(() => {{ if ({zoom} === 1) return; const all = [...document.querySelectorAll('body, body *')].filter((e) => e.style); all.forEach((e) => {{ if (e.__z != null) {{ e.style.fontSize = e.__z; }} }}); const size = all.map((e) => parseFloat(getComputedStyle(e).fontSize)); all.forEach((e, i) => {{ if (e.__z == null) e.__z = e.style.fontSize; e.style.setProperty('font-size', size[i] * {zoom} + 'px', 'important'); }}); }})()"
    bad, raw = [], []
    for view in ('home', 'learn', 'progress', 'settings'):
        p.evaluate("(v) => document.querySelector(`#tabbar [data-view=${v}]`).click()", view)
        p.wait_for_timeout(700)
        p.evaluate(big)
        bad += [(view, x) for x in p.evaluate(OVERFLOW)]
        raw += p.evaluate(RAW)
        p.wait_for_timeout(250)
        run.shot(f'w{width}-z{zoom}-{view}')
    for link, path in (('/webapp/leccion?id=es-a1-direcciones-001', 'leccion.html'), ('/webapp/practica?mode=quick', 'practica.html'), ('/webapp/practica?mode=speak', 'practica.html'), ('/webapp/grammar', 'grammar.html'), ('/webapp/grammar#/verbs', 'grammar.html'), ('/webapp/grammar#/contrasts', 'grammar.html'), ('/webapp/grammar#/topic/es-a1-ser-intro', 'grammar.html')):
        f = run.go(link, path)
        f.wait_for_timeout(500)
        f.evaluate(big)
        f.wait_for_timeout(250)
        bad += [(link, x) for x in f.evaluate(OVERFLOW)]
        raw += f.evaluate(RAW)
        run.shot(f'w{width}-z{zoom}-' + link.split('/')[-1].replace('?', '-').replace('#', '-').replace('=', '-'))
        run.close_app()
    run.check(f'Màn {width} px, chữ {int(zoom * 100)}%: không tràn ngang', not bad, str(bad))
    run.check(f'Màn {width} px, chữ {int(zoom * 100)}%: không lộ khóa dịch', not raw, str(raw))
    p.set_viewport_size({'width': 390, 'height': 800})


def speech(run):
    p = run.page
    p.evaluate("localStorage.setItem('__speech', '1')")
    f = run.go('/webapp/practica?mode=speak', 'practica.html')
    f.evaluate("(() => { const h = document.getElementById('slot'); h.innerHTML = ''; EsUI.card(h, 'age_self', { module: 'practice', mic: true }); })()")

    def talk(**said):
        p.evaluate("(s) => localStorage.setItem('__said', JSON.stringify(s))", said)
        f.locator('#slot [data-a=mic]').click()
        f.wait_for_timeout(400)
        return f.inner_text('#slot')
    before = len(f.evaluate("LearningEvents.pending()").__repr__())
    text = talk(text='Soy veinte años', confidence=0.3)
    run.check('Nghe chưa rõ thì mời nói lại, không ghi lỗi', f.locator('#slot .vz-fb.info').count() == 1 and before, text)
    text = talk(error='not-allowed')
    run.check('Từ chối micro vẫn gõ được', f.locator('#slot .vz-input').is_enabled() and f.locator('#slot .vz-fb.info').count() == 1, text)
    text = talk(text='Tengo veinte años', confidence=0.9)
    run.check('Nói đúng được nhận', f.locator('#slot .vz-fb.good').count() == 1, text)
    run.close_app()
    p.evaluate("localStorage.removeItem('__speech')")


def upload(run, path):
    p = run.page
    p.evaluate("document.querySelector('#tabbar [data-view=settings]').click()")
    p.wait_for_timeout(400)
    with p.expect_file_chooser() as fc:
        p.evaluate("document.getElementById('fImport').click()")
    fc.value.set_files(str(path))


def backup(run, pw, tmp):
    p = run.page
    p.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaTEST_KEY_ONLY_ON_THIS_PHONE']))")
    p.evaluate("document.querySelector('#tabbar [data-view=settings]').click()")
    p.wait_for_timeout(500)
    p.evaluate("document.getElementById('fLicenses').click()")
    p.wait_for_selector('#pvBody details')
    p.evaluate("document.querySelector('#pvBody summary').click()")
    text = p.locator('#pvBody').inner_text()
    run.check('Trang giấy phép mở được, có chữ dịch và toàn văn', 'Pyodide' in text and 'Mozilla Public License Version 2.0' in text and 'lic.' not in text and p.locator('#pvBody h2').count() == 4, text[:300])
    p.evaluate("document.querySelector('[data-sheet-close]').click()")
    p.wait_for_timeout(400)
    p.evaluate("document.getElementById('fExport').click()")
    p.wait_for_selector('#bkFull')
    with p.expect_download(timeout=60000) as dl:
        p.click('#bkFull')
    file = Path(tmp) / dl.value.suggested_filename
    dl.value.save_as(str(file))
    raw = file.read_bytes()
    with zipfile.ZipFile(file) as z:
        manifest = json.loads(z.read('manifest.json'))
    run.check('Sao lưu ra tệp .vozbackup của Vozneli, không chứa API key', file.suffix == '.vozbackup' and manifest['productId'] == 'vozneli' and manifest['target'] == 'es' and b'TEST_KEY_ONLY' not in raw, file.name)
    want = sorted(x['item_id'] for x in run.api('GET', '/api/learning/review?limit=50')['items'])
    done = p.evaluate("JSON.parse(localStorage.getItem('vz_lesson_es-a1-cafe-001')).completed > 0")
    ctx = pw.chromium.launch_persistent_context(str(Path(tmp) / 'phone2'), viewport={'width': 390, 'height': 800}, locale='vi-VN', timezone_id='Asia/Ho_Chi_Minh', accept_downloads=True, service_workers='block')
    other = Run(ctx)
    other.shift = run.shift
    other.open()
    other.ready()
    other.page.evaluate("(ms) => { localStorage.setItem('__shift', String(ms)); localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaTEST_KEY_OF_PHONE_TWO'])); }", run.shift)
    other.page.click('#oSkip')
    other.page.wait_for_timeout(800)
    foreign = Path(tmp) / 'other-app.eatbackup'
    with zipfile.ZipFile(file) as src, zipfile.ZipFile(foreign, 'w') as out:
        for n in src.namelist():
            data = src.read(n)
            out.writestr(n, json.dumps({**json.loads(data), 'format': 'eatbackup', 'productId': 'other-app', 'target': 'en'}) if n == 'manifest.json' else data)
    upload(other, foreign)
    other.page.wait_for_timeout(1500)
    run.check('Bản sao lưu của app tiếng Anh bị từ chối, dữ liệu trên máy giữ nguyên', other.page.evaluate("localStorage.getItem('vz_lesson_es-a1-cafe-001')") is None and other.page.is_visible('#toast'), other.page.inner_text('#toast'))
    bad = Path(tmp) / 'broken.vozbackup'
    b = bytearray(raw)
    b[len(b) // 2] ^= 0xFF
    bad.write_bytes(bytes(b))
    upload(other, bad)
    other.page.wait_for_timeout(1500)
    run.check('Tệp hỏng bị từ chối', other.page.evaluate("localStorage.getItem('vz_lesson_es-a1-cafe-001')") is None)
    asked = []
    other.page.on('dialog', lambda d: (asked.append(d.message), d.accept()))
    upload(other, file)
    end = time.time() + 40
    while time.time() < end:
        try:
            if other.page.evaluate("!!localStorage.getItem('vz_lesson_es-a1-cafe-001') && document.getElementById('boot').hidden"):
                break
        except Exception:
            pass
        other.page.wait_for_timeout(300)
    other.page.wait_for_timeout(2500)
    other.ready()
    got = sorted(x['item_id'] for x in other.api('GET', '/api/learning/review?limit=50')['items'])
    run.check('Khôi phục có hỏi trước khi thay dữ liệu', len(asked) == 1, str(asked))
    run.check('Khôi phục trên máy khác: đủ lịch ôn và bài đã học', got == want and done == other.page.evaluate("JSON.parse(localStorage.getItem('vz_lesson_es-a1-cafe-001') || '{}').completed > 0"), f'{got} {want}')
    run.check('Khôi phục không chép hay xóa API key của máy', 'PHONE_TWO' in (other.page.evaluate("localStorage.getItem('vz_gemini_keys')") or '') , other.page.evaluate("localStorage.getItem('vz_gemini_keys')"))
    ctx.close()


def slow_and_rotate(run):
    p = run.page
    run.slow = 1500
    p.evaluate("(u) => { const b = document.createElement('button'); b.dataset.webapp = u; document.getElementById('views').appendChild(b); b.click(); b.remove(); }", '/webapp/practica?mode=quick')
    p.wait_for_timeout(300)
    p.evaluate('__appHardwareBack()')
    p.wait_for_timeout(2500)
    run.check('Back khi trang con tải chậm vẫn về được trang chính', p.locator('#webapp').is_hidden())
    run.slow = 0
    f = run.go('/webapp/leccion?id=es-a1-presentarse-001', 'leccion.html')
    f.evaluate("LessonView.open('write')")
    f.wait_for_timeout(900)
    f.locator('[data-act=w1] .vz-input').fill('Tengo veinte')
    p.set_viewport_size({'width': 800, 'height': 390})
    f.wait_for_timeout(700)
    run.check('Xoay máy giữ trang và chữ đang gõ', f.evaluate('LessonView.current()') == 'write' and f.locator('[data-act=w1] .vz-input').input_value() == 'Tengo veinte')
    run.shot('13-landscape')
    p.set_viewport_size({'width': 390, 'height': 800})
    run.close_app()


def main():
    srv = serve()
    with sync_playwright() as pw, tempfile.TemporaryDirectory() as tmp:
        ctx = pw.chromium.launch_persistent_context(tmp, viewport={'width': 390, 'height': 800}, locale='en-US', timezone_id='Asia/Ho_Chi_Minh', service_workers='block')
        run = Run(ctx)
        ctx.pages[0].close() if len(ctx.pages) > 1 else None
        run.open()
        run.ready()
        onboarding(run)
        lesson(run)
        reopen(run)
        finish_lesson(run)
        reviews(run)
        age_case(run)
        switch(run)
        navigation(run)
        speech(run)
        slow_and_rotate(run)
        backup(run, pw, tmp)
        layouts(run, 360, 1)
        layouts(run, 360, 2)
        run.check('Không có lệnh gọi mạng ra ngoài', not run.external, str(run.external[:5]))
        run.check('Không có lỗi JavaScript', not run.errors, str(run.errors[:5]))
        ctx.close()
    srv.shutdown()
    ok = sum(run.results)
    print(f'\nE2E Vozneli: {ok}/{len(run.results)} đạt')
    sys.exit(0 if ok == len(run.results) else 1)


if __name__ == '__main__':
    main()
