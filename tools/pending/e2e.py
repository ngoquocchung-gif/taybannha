#!/usr/bin/env python3
import base64
import functools
import http.server
import io
import json
import re
import struct
import sys
import threading
import time
import wave
from pathlib import Path

from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
PORT = 8765
SHOTS = APP / 'test-shots'
SHOTS.mkdir(exist_ok=True)
CALLS = []


def pick_language(page):
    page.wait_for_selector('#lgGo, #oName', timeout=60000)
    if page.query_selector('#lgGo'):
        page.click('#sheetCard [data-lg="%s"]' % page.evaluate('AppI18n.device()'))
        page.click('#lgGo')


def open_library(page):
    page.evaluate("(() => { let b = document.getElementById('tmpOpenLibrary'); if (!b) { b = document.createElement('button'); b.id = 'tmpOpenLibrary'; b.dataset.view = 'library'; document.getElementById('vLearn').appendChild(b); } b.click(); })()")


def serve():
    class H(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *a):
            pass

        def end_headers(self):
            self.send_header('Cache-Control', 'no-store')
            super().end_headers()
    H.extensions_map.update({'.wasm': 'application/wasm', '.js': 'text/javascript', '.mjs': 'text/javascript'})
    srv = http.server.ThreadingHTTPServer(('127.0.0.1', PORT), functools.partial(H, directory=str(WWW)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    return srv


def wait_js(page, expr, timeout=60000):
    end = time.time() + timeout / 1000
    while True:
        if page.evaluate(expr):
            return
        if time.time() > end:
            raise TimeoutError('wait_js hết giờ: ' + expr[:80])
        page.wait_for_timeout(250)


def wav_bytes(seconds=0.6, rate=24000):
    bio = io.BytesIO()
    with wave.open(bio, 'wb') as w:
        w.setnchannels(1); w.setsampwidth(2); w.setframerate(rate)
        import math
        w.writeframes(b''.join(struct.pack('<h', int(3000 * math.sin(i / 8))) for i in range(int(seconds * rate))))
    return bio.getvalue()


def text_reply(obj):
    txt = obj if isinstance(obj, str) else json.dumps(obj, ensure_ascii=False)
    return {'candidates': [{'content': {'parts': [{'text': txt}], 'role': 'model'}, 'finishReason': 'STOP'}]}


import itertools
_SEQ = {}


def _n(kind):
    _SEQ.setdefault(kind, itertools.count())
    return next(_SEQ[kind])


WORDS = [('reservation', 'sự đặt chỗ'), ('itinerary', 'lịch trình'), ('receipt', 'hóa đơn'), ('deadline', 'hạn chót'), ('colleague', 'đồng nghiệp'),
         ('neighbor', 'hàng xóm'), ('discount', 'giảm giá'), ('luggage', 'hành lý'), ('appointment', 'cuộc hẹn'), ('invoice', 'hóa đơn bán hàng'),
         ('refund', 'hoàn tiền'), ('commute', 'đi làm'), ('budget', 'ngân sách'), ('recipe', 'công thức nấu ăn'), ('weather', 'thời tiết')]


def fake_gemini(prompt):
    p = prompt
    if 'vocabulary learning set' in p:
        i = _n('vocab')
        return text_reply({'candidates': [{'word': w, 'meaning_vi': vi, 'pronunciation_hint': '/ˈtest/', 'example': f'I need a {w} today.', 'mini_quiz': f'Use "{w}" in a sentence.'}
                                          for w, vi in (WORDS[(i + k) % len(WORDS)] for k in range(3))] if i else
                           [{'word': 'reservation', 'meaning_vi': 'sự đặt chỗ', 'pronunciation_hint': '/ˌrezəˈveɪʃn/', 'example': 'I have a reservation for two.', 'mini_quiz': 'What do you need before visiting a busy restaurant?'}]})
    if 'grammar learning material' in p:
        i = _n('grammar')
        if i:
            return text_reply({'candidates': [{'topic_key': f'grammar topic {i}-{k}', 'title': f'Chủ điểm {i}-{k}', 'explanation': 'Giải thích ngắn.', 'structure': 'S + V', 'examples': 'I go.\nShe goes.', 'common_mistake': 'She go → She goes', 'quiz': 'He ___ (go) to school.'} for k in range(3)]})
        return text_reply({'candidates': [{'topic_key': 'present perfect for experience', 'title': 'Present perfect – kinh nghiệm', 'explanation': 'Dùng để nói trải nghiệm.', 'structure': 'have/has + V3', 'examples': 'I have been to Hanoi.\nShe has tried pho.', 'common_mistake': 'I have went → I have gone', 'quiz': 'Have you ever ___ (see) snow?'}]})
    if 'multiple-choice questions' in p:
        qs = [{'question': f'Question {i}: choose the correct word', 'options': ['go', 'goes', 'went', 'gone'], 'answer': i % 4, 'explanation': 'Giải thích.'} for i in range(24)]
        return text_reply(qs)
    if 'listening comprehension lesson' in p:
        i = _n('listen')
        return text_reply({'title': 'At the bakery' + (f' {i}' if i else ''), 'topic': 'shopping', 'situation': 'buying bread',
                           'transcript': 'Good morning. I would like two loaves of brown bread and one croissant please. How much is that? That is five dollars. Here you are. Thank you, have a nice day. You too, see you tomorrow morning.',
                           'questions': [{'question': f'Q{i}?', 'options': ['A1', 'B1', 'C1', 'D1'], 'answer': 'ABCD'[i], 'explanation': 'Vì...'} for i in range(4)],
                           'vocabulary': [{'word': 'loaf', 'meaning': 'ổ bánh'}]})
    if 'writing challenge' in p:
        i = _n('writing')
        return text_reply({'title': 'Email to a friend' + (f' {i}' if i else ''), 'prompt_en': 'Write an email inviting a friend to dinner.', 'prompt_vi': 'Viết email mời bạn ăn tối.', 'requirements': ['60-80 words'], 'vocabulary': ['invite'], 'grammar_focus': 'would like'})
    if 'writing coach' in p:
        return text_reply({'corrected': 'I would like to invite you.', 'natural_version': "I'd love to invite you.", 'grammar_feedback': 'Tốt.', 'vocabulary_feedback': 'Ổn.', 'structure_feedback': 'Rõ.', 'style_feedback': 'Thân thiện.', 'spelling_feedback': 'Không lỗi.', 'strengths': 'Rõ ràng', 'improvements': 'Thêm chi tiết', 'model_answer': 'Hi Tom, ...', 'next_task': 'Viết lại', 'score_10': 7.5})
    if 'speaking challenge' in p:
        i = _n('speak')
        topics = [('Weekend plans', 'Tell me about your plans for this weekend.'), ('Favourite food', 'Describe a dish you love and explain how it is cooked.'),
                  ('Dream job', 'What job would you like to have in ten years and why?'), ('A trip', 'Talk about the best trip you have ever taken.'),
                  ('Morning routine', 'Explain what you usually do before nine o’clock in the morning.'), ('Hometown', 'Describe your hometown to a foreign visitor.')]
        t, q = topics[i % len(topics)]
        return text_reply({'title': t, 'a_prompt_en': q, 'prompt_vi': 'Kể về kế hoạch cuối tuần.', 'followups': ['Who with?'], 'vocabulary': ['plan'], 'grammar_focus': 'going to'})
    if 'speaking coach' in p:
        return text_reply({'transcript': 'I go to beach yesterday', 'corrected': 'I went to the beach yesterday', 'natural_version': 'I went to the beach yesterday.', 'grammar_feedback': 'Dùng quá khứ.', 'vocabulary_feedback': 'Ổn', 'pronunciation_feedback': 'Rõ', 'fluency_feedback': 'Khá', 'encouragement': 'Tốt lắm!', 'retry_sentence': 'I went to the beach yesterday.', 'score_10': 6, 'cefr_estimate': 'A2', 'mistakes': [{'learner_said': 'I go to beach yesterday', 'corrected': 'I went to the beach yesterday', 'error_type': 'tense', 'pattern': 'past simple', 'explanation': 'Quá khứ', 'impact': 'noticeable'}], 'pronunciation_issues': []})
    if 'sentence' in p.lower() and 'verdict' in p.lower():
        return text_reply({'grammar_ok': True, 'meaning_ok': True, 'naturalness': 4, 'context_ok': True, 'corrected': '', 'better': '', 'errors': [], 'feedback_vi': 'Tốt'})
    return text_reply({'ok': True, 'text': 'Hello!'})


def route_google(route):
    req = route.request
    url = req.url
    CALLS.append(url.split('?')[0].split('/')[-1])
    try:
        body = req.post_data_json if req.method == 'POST' else None
    except Exception:
        body = None
    if 'api-revision' in {k.lower() for k in (req.headers or {})}:
        return route.abort('failed')
    if ':generateContent' in url and '-tts:' in url:
        pcm = wav_bytes()[44:]
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'candidates': [{'content': {'parts': [{'inlineData': {'mimeType': 'audio/L16;codec=pcm;rate=24000', 'data': base64.b64encode(pcm).decode()}}]}}]}))
    if '/interactions' in url:
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'output_audio': {'data': base64.b64encode(wav_bytes()).decode()}}))
    if ':generateContent' in url:
        prompt = ''
        try:
            prompt = '\n'.join(pp.get('text', '') for pp in body['contents'][0]['parts'])
        except Exception:
            pass
        return route.fulfill(status=200, content_type='application/json', body=json.dumps(fake_gemini(prompt)))
    if '/models' in url:
        return route.fulfill(status=200, content_type='application/json', body=json.dumps({'models': [{'name': 'models/' + m} for m in ('gemini-3.8-flash-lite-tts', 'gemini-3.8-flash-tts', 'gemini-3.1-flash-tts-preview', 'gemini-3.5-flash-lite')]}))
    return route.fulfill(status=404, body='{}')


def main():
    srv = serve()
    errors = []
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok), detail))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        browser = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'])
        ctx = browser.new_context(locale='vi-VN', viewport={'width': 400, 'height': 860}, permissions=['microphone'])
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route_google)
        page = ctx.new_page()
        page.on('pageerror', lambda e: errors.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errors.append('console: ' + m.text))
        t0 = time.time()
        page.goto(f'http://127.0.0.1:{PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        check('Khởi động runtime Python', True, f'{time.time() - t0:.1f}s')
        pick_language(page)
        page.wait_for_selector('#oName', timeout=10000)
        page.fill('#oName', 'Chung')
        page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef')
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_timeout(1500)
        check('Onboarding → Trang chủ chào đúng tên', 'Chung' in page.inner_text('#hello'), page.inner_text('#hello'))
        page.screenshot(path=str(SHOTS / '01_home.png'))

        def last_bot_text():
            return page.locator('#screen .pscreen').last.inner_text()

        def tile(label, wait_text=None, timeout=60000):
            page.click('#tabbar [data-view=home]')
            page.locator('#vHome .tile', has_text=label).first.click()
            if page.locator('#sheetCard [data-vh=tutor]').count():
                page.click('#sheetCard [data-vh=tutor]')
            if wait_text:
                page.wait_for_selector(f'text={wait_text}', timeout=timeout)

        def tap(label, wait_text=None, timeout=60000):
            label = re.sub(r'^[^\w]+', '', label)
            page.locator('#screen button', has_text=label).last.click()
            if wait_text:
                page.wait_for_selector(f'text={wait_text}', timeout=timeout)

        tile('Từ vựng', 'Học từ mới')
        tap('📚 Học từ mới', 'reservation')
        check('Từ vựng: Gemini tạo từ mới và lưu kho', page.locator('#screen .pscreen', has_text='reservation').count() >= 1)
        tap('🔊 Nghe phát âm')
        page.wait_for_selector('#screen .aplayer', timeout=60000)
        check('TTS Gemini → tin audio trong chat', page.locator('#screen .aplayer').count() >= 1)
        page.screenshot(path=str(SHOTS / '02_vocab.png'))

        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('/grammar')
        page.click('#btnSend')
        page.wait_for_selector('text=CHỦ ĐIỂM MỚI', timeout=60000)
        check('Ngữ pháp /grammar', 'Present perfect' in page.content())

        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('/quiz')
        page.click('#btnSend')
        page.wait_for_selector('text=QUIZ', timeout=60000)
        page.locator('#screen .choice', has_text='go').first.click()
        page.wait_for_selector('text=Điểm hiện tại', timeout=30000)
        check('Quiz: trả lời và chấm', True)

        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('/writing')
        page.click('#btnSend')
        tap('📧 Email', 'Writing task')
        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('Hi Tom, I want invite you to dinner on Saturday at my house. We can cook together.')
        page.click('#btnSend')
        page.wait_for_selector('text=KẾT QUẢ BÀI VIẾT', timeout=60000)
        check('Luyện viết: chấm bài', '7.5/10' in page.content())

        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('/listening')
        page.click('#btnSend')
        tap('▶️ Bài nghe mới')
        page.wait_for_selector('text=At the bakery', timeout=90000)
        tap('📝 Bắt đầu câu hỏi', 'CÂU 1/4')
        check('Luyện nghe: bài nghe + câu hỏi', True)
        page.screenshot(path=str(SHOTS / '03_listening.png'))

        page.evaluate("window.AppNav.show('lesson')"); page.evaluate('window.__answer.show()'); page.locator('#input').fill('/tu6000')
        page.click('#btnSend')
        page.wait_for_selector('text=6000 TỪ VỰNG GIAO TIẾP', timeout=30000)
        tap('📨 Từ của hôm nay')
        page.wait_for_timeout(2500)
        check('6000 từ: danh sách từ hôm nay', 'people' in page.inner_text('#screen'))

        page.click('#tabbar [data-view=home]')
        page.evaluate("(u)=>{const b=document.createElement('button');b.dataset.webapp=u;b.innerHTML='<b>x</b>';document.getElementById('vHome').appendChild(b);b.click();b.remove();}", '/webapp/tu6000/')
        page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
        frame = page.frame_locator('#waFrame')
        frame.locator('body').wait_for(timeout=20000)
        page.wait_for_timeout(6000)
        page.screenshot(path=str(SHOTS / '04_mindmap.png'))
        fr = page.frame(url=re.compile(r'vocab6000'))
        mode = fr.evaluate('import("./modules/storage.js").then(m=>m.Store.mode)') if fr else None
        check('Mindmap 6000 từ mở trong app (chế độ đồng bộ với DB trên máy)', mode == 'server', f'mode={mode}')
        fr.wait_for_selector('.hero .btn.go', timeout=20000)
        fr.click('.hero .btn.go')
        fr.wait_for_selector('.gradebar .g-good', timeout=20000)
        page.screenshot(path=str(SHOTS / '04b_learn.png'))
        fr.click('.gradebar .g-good')
        page.wait_for_timeout(2500)
        n = fr.evaluate("import('./modules/storage.js').then(m=>m.Store.api('/api/v6/state')).then(d=>(d.dashboard.daily||[]).reduce((a,x)=>a+(x.new_count||0),0)).catch(e=>'ERR '+e)")
        check('6000 từ: màn Học từ ghi nhận từ mới vào DB trên máy', isinstance(n, int) and n >= 1, f'từ đã ôn trong DB={n}')
        for _ in range(6):
            if page.evaluate("document.getElementById('webapp').hidden"):
                break
            page.click('#waClose'); page.wait_for_timeout(500)

        page.evaluate("AppPro.devGrant(1)")
        page.click('#tabbar [data-view=tutor]')
        page.locator('#vTutor .exam-card[data-webapp="/webapp/exam"]').first.click()
        fr = None
        for _ in range(50):
            fr = page.frame(url=re.compile(r'exam\.html'))
            if fr:
                try:
                    if fr.evaluate("!!document.querySelector('[data-go=\"#/sat\"]')"):
                        break
                except Exception:
                    pass
            page.wait_for_timeout(200)
        page.screenshot(path=str(SHOTS / '05_exam.png'))
        txt = fr.inner_text('body') if fr else ''
        has_both = bool(fr) and fr.evaluate("!!document.querySelector('[data-go=\"#/ielts\"]') && !!document.querySelector('[data-go=\"#/sat\"]')")
        check('Luyện thi IELTS & SAT (exam.html) mở được (tài khoản PRO), có lối vào IELTS và Digital SAT', has_both and 'không thể' not in txt.lower()[:400], txt[:120].replace('\n', ' '))
        page.click('#waClose')
        page.evaluate("AppPro.devGrant(0)")

        page.evaluate("window.AppNav.show('lesson')")
        page.evaluate('window.__answer.show()')
        page.click('#btnMic')
        page.wait_for_selector('#recBar:not([hidden])', timeout=10000)
        page.wait_for_timeout(2500)
        page.click('#recSend')
        page.wait_for_selector('text=SPEAKING FEEDBACK', timeout=90000)
        fb = page.locator('#screen .pscreen', has_text='SPEAKING FEEDBACK').last.inner_text()
        check('Gửi voice → bot chấm nói (transcript, sửa lỗi, điểm)', 'I went to the beach' in fb and '6/10' in fb)
        page.wait_for_timeout(3000)
        page.screenshot(path=str(SHOTS / '05b_voice.png'))

        page.reload()
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        wait_js(page, "document.getElementById('hello').textContent.trim() !== ''", timeout=60000)
        page.screenshot(path=str(SHOTS / '06_home_after.png'))
        page.click('#tabbar [data-view=learn]')
        open_library(page)
        page.wait_for_timeout(500)
        n_items = page.locator('#libList .li').count()
        check('Kho bài: bài cũ còn nguyên sau khi mở lại app', n_items >= 5, f'{n_items} bài')
        page.fill('#libSearch', 'reservation'); page.wait_for_timeout(500)
        check('Kho bài: tìm lại bài cũ', page.locator('#libList .li').count() >= 1)
        page.fill('#libSearch', '')
        page.locator('#libChips button', has_text='Nghe').click(); page.wait_for_timeout(300)
        check('Kho bài: lọc theo kỹ năng', page.locator('#libList .li').count() >= 1)
        page.screenshot(path=str(SHOTS / '07_library.png'))
        page.locator('#libList .li').first.click(); page.wait_for_timeout(500)
        check('Mở lại bài cũ từ kho', page.locator('#vLesson:not([hidden]) .pscreen').count() == 1)
        tile('Từ vựng', 'Học từ mới')
        tap('📊 Kho từ vựng', 'KHO TỪ VỰNG CÁ NHÂN')
        txt = page.locator('#screen .pscreen').last.inner_text()
        check('CSDL SQLite bền vững (kho từ còn từ đã học)', re.search(r'Tổng số\W{0,6}[12]\b', txt) is not None, txt[:60].replace('\n', ' '))
        page.locator('#screen .pnav button').last.click(); page.wait_for_timeout(500)
        prev = page.locator('#screen .pscreen').last.inner_text()
        check('Nút Quay lại của bot về đúng màn trước (menu Từ vựng)', page.is_visible('#vLesson') and 'KHO TỪ VỰNG CÁ NHÂN' not in prev.upper() and 'Học từ mới' in prev, prev[:60].replace('\n', ' '))
        page.click('#tabbar [data-view=home]')
        page.wait_for_selector('#vHome:not([hidden])', timeout=30000)
        page.wait_for_timeout(800)
        page.click('#tabbar [data-view=settings]')
        page.click('#fGuide')
        page.wait_for_selector('#vGuide:not([hidden]) .gsec', timeout=10000)
        n_sec = page.locator('#guideBody .gsec').count()
        n_steps = page.locator('#g-key .gsteps').first.locator(':scope > li').count()
        page.click('#guideBody [data-go=key]'); page.wait_for_timeout(400)
        page.locator('#g-key [data-act=keys]').first.click()
        page.wait_for_selector('#sheet:not([hidden]) #sheetCard[data-kind="keys"]', timeout=10000); page.wait_for_timeout(500)
        kf = True
        native_vi = page.evaluate("AppI18n.native() === 'vi'")
        check('Hướng dẫn sử dụng: 13 mục (+ mục Luyện thi THPT khi ngôn ngữ sử dụng là Tiếng Việt), 5 bước lấy key, mở được bảng nhập key', n_sec == (14 if native_vi else 13) and n_steps == 5 and kf, f'{n_sec} mục, {n_steps} bước, native_vi={native_vi}')
        page.keyboard.press('Escape'); page.wait_for_timeout(300)
        if page.is_visible('#sheet:not([hidden])'):
            page.evaluate("window.__appHardwareBack && window.__appHardwareBack()"); page.wait_for_timeout(400)

        tabs = page.eval_on_selector_all('#tabbar button', 'els => els.map(e => e.dataset.view)')
        shown = []
        for v, vid in [('home', 'vHome'), ('learn', 'vLearn'), ('tutor', 'vTutor'), ('progress', 'vProgress'), ('settings', 'vSettings')]:
            page.click(f'#tabbar [data-view={v}]'); page.wait_for_timeout(400)
            shown.append(page.is_visible(f'#{vid}') and page.locator(f'#tabbar [data-view={v}]').get_attribute('aria-current') == 'page')
        check('Thanh điều hướng 5 khu vực, mỗi tab mở đúng màn', tabs == ['home', 'learn', 'tutor', 'progress', 'settings'] and all(shown), f'{tabs} {shown}')
        page.click('#tabbar [data-view=learn]'); open_library(page); page.wait_for_timeout(300)
        on_learn = page.locator('#tabbar [data-view=learn]').get_attribute('aria-current') == 'page'
        page.click('#btnBack'); page.wait_for_timeout(300)
        check('Màn con (Kho bài) giữ tab Học tập sáng và nút ← quay về Học tập', on_learn and page.is_visible('#vLearn'))
        page.click('#tabbar [data-view=settings]'); page.click('#fGuide'); page.wait_for_timeout(300)
        page.evaluate("window.AppNav.back()"); page.wait_for_timeout(300)
        g_back = page.is_visible('#vSettings')
        page.click('#tabbar [data-view=tutor]'); page.evaluate("window.AppNav.back()"); page.wait_for_timeout(300)
        check('Nút Back (Android): Hướng dẫn → Cá nhân, Gia sư AI → tab đã xem trước đó (Cá nhân)', g_back and page.is_visible('#vSettings'))
        page.click('#tabbar [data-view=progress]')
        page.wait_for_selector('#progressBody .pg-card', timeout=20000)
        ptxt = page.inner_text('#progressBody')
        check('Tiến độ: dữ liệu thật từ CSDL (tổng quan, 7 ngày qua, 6000 từ), không có NaN/undefined',
              'Tổng quan' in ptxt and '7 ngày qua' in ptxt and 'Lộ trình 6000 từ' in ptxt and not re.search(r'NaN|undefined|null', ptxt), ptxt[:80].replace('\n', ' '))
        page.click('#tabbar [data-view=learn]'); open_library(page); page.wait_for_timeout(300)
        n_all = page.locator('#libList .li').count()
        page.locator('#libDays button', has_text='Hôm nay').click(); page.wait_for_timeout(300)
        n_today = page.locator('#libList .li').count()
        check('Kho bài: lọc theo ngày (Hôm nay)', n_today >= 1 and n_today <= n_all, f'{n_today}/{n_all}')
        page.click('#tabbar [data-view=learn]')
        page.locator('#vLearn [data-webapp="/webapp/hoc-homnay?tab=mine"]').click(); page.wait_for_timeout(4000)
        hf = next((f for f in page.frames if 'hoc_homnay' in f.url), None)
        check('Học tập → Bài học của tôi mở đúng tab trong Bài học AI', hf is not None and hf.evaluate("document.querySelector('.tab[data-view=\"mine\"]').classList.contains('active')"))
        page.click('#waClose'); page.wait_for_timeout(400)
        page.click('#tabbar [data-view=home]'); page.wait_for_timeout(1200)
        check('Trang chủ gọn: không còn Việc hôm nay / Lộ trình 6000 từ / chip số liệu / nút kế hoạch, có 4 lối tắt',
              page.locator('#vHome #planList, #vHome #ctaV6, #vHome .statbar, #vHome .hero-stats, #vHome #ctaToday').count() == 0
              and page.locator('#vHome .quick .tile').count() == 4)
        page.screenshot(path=str(SHOTS / '08_home_final.png'))
        browser.close()
    srv.shutdown()
    real_err = [e for e in errors if 'favicon' not in e]
    print('\nGemini calls:', len(CALLS), sorted(set(CALLS)))
    if real_err:
        print('JS errors:', *real_err[:15], sep='\n  ')
    failed = [r for r in results if not r[1]]
    print(f'\n{len(results) - len(failed)}/{len(results)} passed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
