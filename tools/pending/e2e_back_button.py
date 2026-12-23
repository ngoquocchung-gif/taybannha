#!/usr/bin/env python3
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8781


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(locale='vi-VN', viewport={'width': 400, 'height': 860})
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_function('typeof window.__appHardwareBack === "function"', timeout=60000)

        def frame():
            el = page.query_selector('#waFrame')
            return el.content_frame() if el else None

        def wait_frame(expr, timeout=20000):
            end = time.time() + timeout / 1000
            while True:
                fr = frame()
                try:
                    if fr and fr.url != 'about:blank' and fr.evaluate('document.readyState') == 'complete' and fr.evaluate(expr):
                        return fr
                except Exception:
                    pass
                if time.time() > end:
                    raise TimeoutError('wait_frame hết giờ: ' + expr[:90])
                page.wait_for_timeout(150)

        def open_webapp(url, ready):
            page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>';
              document.getElementById('vHome').appendChild(b); b.click(); b.remove(); }""", url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            return wait_frame(ready)

        cdp = ctx.new_cdp_session(page)
        cdp.send('Emulation.setTouchEmulationEnabled', {'enabled': True, 'maxTouchPoints': 1})

        def swipe(x0, x1, y=430, steps=8):
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchStart', 'touchPoints': [{'x': x0, 'y': y}]})
            for i in range(1, steps + 1):
                cdp.send('Input.dispatchTouchEvent', {'type': 'touchMove', 'touchPoints': [{'x': x0 + (x1 - x0) * i / steps, 'y': y}]})
                page.wait_for_timeout(16)
            cdp.send('Input.dispatchTouchEvent', {'type': 'touchEnd', 'touchPoints': []})
            page.wait_for_timeout(900)

        def back(wait=450):
            r = page.evaluate('window.__appHardwareBack()')
            page.wait_for_timeout(wait)
            return r

        is_open = lambda: page.evaluate("!document.getElementById('webapp').hidden")
        title = lambda: page.inner_text('#waTitle').strip()

        page.evaluate("AppPro.devGrant(1)")
        fr = open_webapp('/webapp/exam', "!!document.querySelector('[data-go=\"#/sat\"]')")
        fr.click('[data-go="#/sat"]'); fr.wait_for_selector('#exBack:not([hidden])', timeout=5000)
        check('Luyện thi → Digital SAT', fr.evaluate('location.hash') == '#/sat')
        r = back()
        fr = frame()
        check('Back ở Digital SAT → về "Luyện thi IELTS & SAT" (không đóng trang)', is_open() and fr.evaluate('location.hash') in ('#/', '') and fr.evaluate("document.getElementById('exBack').hidden"), r)
        fr.click('[data-go="#/sat"]'); fr.wait_for_selector('[data-go="#/history/sat"]', timeout=5000)
        fr.click('[data-go="#/history/sat"]'); page.wait_for_timeout(400)
        back()
        check('Back ở Lịch sử SAT → về Digital SAT', frame().evaluate('location.hash') == '#/sat')
        frame().evaluate("EX.sheet('<p>Thử bảng</p>', { title: 'Bảng thử' })"); page.wait_for_timeout(200)
        back()
        check('Back khi đang mở bảng trượt → chỉ đóng bảng, vẫn ở Digital SAT', not frame().evaluate("!!document.getElementById('exSheet')") and frame().evaluate('location.hash') == '#/sat')
        back(); back()
        check('Back ở màn đầu "Luyện thi" → đóng trang, về màn hình chính', not is_open())

        fr = open_webapp('/webapp/grammar', "!!document.querySelector('#gView [data-t], #gView [data-id], #gView .g-topic, #gView button')")
        fr.evaluate("location.hash = '#/t/' + window.TEACHER_GRAMMAR.topics[0].id"); page.wait_for_timeout(500)
        check('Ngữ pháp → mở bài học chủ điểm', frame().evaluate("location.hash.startsWith('#/t/')"))
        back()
        check('Back ở bài học → về danh sách Ngữ pháp', is_open() and not frame().evaluate("location.hash.startsWith('#/t/')"))
        back()
        check('Back ở danh sách Ngữ pháp → đóng trang', not is_open())

        fr = open_webapp('/webapp/vip?teacher=1', '!!(window.TeacherRoom && window.TEACHER_GRAMMAR)')
        page.wait_for_timeout(600)
        fr.click('#trOpenTopics'); fr.wait_for_selector('#trPicker:not([hidden])', timeout=5000)
        fr.click('#trPicker .tr-tcard'); fr.wait_for_selector('#trDetail:not([hidden])', timeout=5000)
        back()
        check('Gặp giáo viên: Back ở thẻ chủ đề → về bảng Chọn chủ đề', frame().evaluate("document.getElementById('trDetail').hidden && !document.getElementById('trPicker').hidden"))
        back()
        check('Back ở bảng Chọn chủ đề → về phòng giáo viên (không đóng trang)', is_open() and frame().evaluate("document.getElementById('trPicker').hidden"))
        frame().click('#teacherNav [data-tab="tutor"]'); page.wait_for_timeout(300)
        back()
        check('Back ở tab "Hỏi gia sư" → quay về tab "Buổi học"', frame().evaluate("document.querySelector('#teacherNav button.active').dataset.tab") == 'teacher')
        frame().evaluate("TeacherRoom.show('lesson')"); page.wait_for_timeout(200)
        back()
        check('Back ở màn Buổi học 1–1 → về trang chính phòng giáo viên', frame().evaluate("!document.getElementById('trHome').classList.contains('hide')"))
        back()
        check('Back ở trang chính phòng giáo viên → đóng trang', not is_open())

        fr = open_webapp('/webapp/vip?teacher=1', '!!window.TeacherRoom')
        fr.evaluate("location.href = '/webapp/api-key.html?back=' + encodeURIComponent('/webapp/vip.html?teacher=1') + '&from=' + encodeURIComponent('Gặp giáo viên')")
        fr = wait_frame("!!document.getElementById('back')")
        back(900)
        fr = wait_frame('!!window.TeacherRoom')
        check('Trang API Key (mở từ khung vàng) → Back về lại Gặp giáo viên', is_open() and '/vip' in fr.url)
        fr.evaluate("location.href = '/webapp/api-key.html?back=' + encodeURIComponent('/webapp/vip.html?teacher=1') + '&from=' + encodeURIComponent('Gặp giáo viên')")
        fr = wait_frame("!!document.getElementById('back')")
        fr.click('#back')
        fr = wait_frame('!!window.TeacherRoom')
        back(600)
        check('Bấm "◀️ Quay lại" của trang API Key rồi Back → đóng trang (không quay vòng về API Key)', not is_open())

        fr = open_webapp('/webapp/hoc-homnay?tab=mine', "!!document.querySelector('.tab[data-view=\"create\"]')")
        page.wait_for_timeout(400)
        fr.click('.tab[data-view="create"]'); page.wait_for_timeout(300)
        back()
        check('Bài học AI: Back ở tab "Tạo bài học mới" → về tab "Bài học của tôi"', frame().evaluate("document.querySelector('.tab[data-view=\"mine\"]').classList.contains('active')"))
        back()
        check('Back ở tab đầu → đóng trang', not is_open())

        fr = open_webapp('/webapp/voice', "!!document.getElementById('lvlSeg')")
        t_voice = title()
        fr.evaluate("location.href = '/webapp/translator.html'")
        fr = wait_frame("!!document.getElementById('setSheet')")
        page.wait_for_timeout(300)
        t_tr = title()
        check('Hội thoại Live → Phiên dịch: tiêu đề đổi theo trang', 'Phiên dịch' in t_tr, f'{t_voice} → {t_tr}')
        fr.click('#more'); page.wait_for_timeout(250)
        fr.evaluate("document.getElementById('histSheet').classList.add('on')"); page.wait_for_timeout(150)
        back()
        check('Phiên dịch: Back đóng bảng Lịch sử trước (bảng Cài đặt vẫn mở)', not frame().evaluate("document.getElementById('histSheet').classList.contains('on')") and frame().evaluate("document.getElementById('setSheet').classList.contains('on')"))
        back()
        check('Back lần nữa đóng bảng Cài đặt, vẫn ở Phiên dịch', not frame().evaluate("document.querySelector('.sheet.on')") and '/translator' in frame().url)
        back(900)
        fr = wait_frame("!!document.getElementById('lvlSeg')")
        check('Back ở Phiên dịch → về Hội thoại Live (không đóng trang), tiêu đề trả lại', is_open() and '/voice' in fr.url and title() == t_voice, title())
        back()
        check('Back ở Hội thoại Live → đóng trang', not is_open())

        fr = open_webapp('/webapp/tu6000/#/dashboard', "!!document.querySelector('.bottom [data-k=\"topics\"]')")
        page.wait_for_timeout(500)
        fr.click('.bottom [data-k="topics"]'); page.wait_for_timeout(500)
        fr.evaluate("location.hash = '#/analytics'"); page.wait_for_timeout(500)
        check('6000 từ: tiêu đề khung đổi theo màn đang xem (Tiến độ)', title() not in ('', 'WebApp', 'Học 6000 từ'), title())
        page.click('#waClose'); page.wait_for_timeout(400)
        h1 = frame().evaluate('location.hash')
        back()
        h2 = frame().evaluate('location.hash')
        check('6000 từ: nút ‹ và nút Back lùi từng màn đã mở (Tiến độ → Chủ đề → Hôm nay)', h1 == '#/topics' and h2 == '#/dashboard' and is_open(), f'{h1} → {h2}')
        back()
        check('Back ở "Hôm nay" (màn đầu) → đóng trang', not is_open())

        def vocab_sheet_open():
            return page.evaluate("!document.getElementById('sheet').hidden && !!document.querySelector('#sheetCard [data-vh]')")
        for key, ready in (('learn', "!!document.querySelector('.lcard, .empty')"), ('topics', "!!document.querySelector('.ttile')"), ('review', "location.hash === '#/review'"), ('mindmap', "!!document.querySelector('.mm-wrap')"), ('more', "!!document.querySelector('.ptile')")):
            page.click('#tabbar [data-view=home]'); page.wait_for_timeout(300)
            page.click('[data-vhub]'); page.wait_for_selector('#sheetCard [data-vh]', timeout=10000)
            page.click(f'#sheetCard [data-vh="{key}"]')
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            wait_frame(ready); page.wait_for_timeout(400)
            back(900)
            check(f'6000 từ mở từ bảng Từ vựng ({key}): Back → đóng trang, về lại bảng Từ vựng', not is_open() and vocab_sheet_open())
            page.evaluate("document.getElementById('vhClose') && document.getElementById('vhClose').click()"); page.wait_for_timeout(300)
        page.click('[data-vhub]'); page.wait_for_selector('#sheetCard [data-vh]', timeout=10000)
        page.click('#sheetCard [data-vh="learn"]'); page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
        wait_frame("!!document.querySelector('.lcard, .empty')"); page.wait_for_timeout(400)
        frame().evaluate("location.hash = '#/dashboard'"); wait_frame("!!document.querySelector('.hero')"); page.wait_for_timeout(500)
        seen = []
        for _ in range(4):
            swipe(330, 90, y=200); seen.append(frame().evaluate('location.hash'))
        check('6000 từ: vuốt sang trái đi lần lượt Hôm nay → Chủ đề → Mindmap → Luyện tập → Tiến độ', seen == ['#/topics', '#/mindmap', '#/more', '#/analytics'], ' → '.join(seen))
        swipe(330, 90, y=200)
        check('Vuốt ở mục cuối (Tiến độ) không đi đâu, vẫn mở trang', frame().evaluate('location.hash') == '#/analytics' and is_open())
        swipe(90, 330, y=200); swipe(90, 330, y=200)
        check('Vuốt sang phải quay lại Luyện tập → Mindmap; tiêu đề khung đổi theo', frame().evaluate('location.hash') == '#/mindmap' and title() == 'Mindmap', title())
        swipe(330, 90, y=560)
        check('Vuốt trên sơ đồ Mindmap không chuyển mục (để kéo sơ đồ)', frame().evaluate('location.hash') == '#/mindmap')
        swipe(90, 330, y=200)
        check('Vuốt phía trên sơ đồ Mindmap sang phải → Chủ đề', frame().evaluate('location.hash') == '#/topics', frame().evaluate('location.hash'))
        swipe(300, 250, y=300)
        check('Kéo ngang ngắn (dưới ngưỡng) không chuyển mục', frame().evaluate('location.hash') == '#/topics')
        frame().evaluate("location.hash = '#/topic/T01'"); page.wait_for_timeout(900)
        swipe(330, 90)
        check('Màn con (một chủ đề) không vuốt sang mục khác', frame().evaluate('location.hash') == '#/topic/T01')
        page.click('#waClose'); page.wait_for_timeout(500)
        while is_open():
            back(500)
        check('Sau khi vuốt qua các mục, Back lùi hết → về bảng Từ vựng', vocab_sheet_open())
        page.evaluate("document.getElementById('vhClose') && document.getElementById('vhClose').click()"); page.wait_for_timeout(300)
        page.click('[data-vhub]'); page.wait_for_selector('#sheetCard [data-vh]', timeout=10000)
        page.click('#sheetCard [data-vh="topics"]'); page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
        fr = wait_frame("!!document.querySelector('.ttile')"); page.wait_for_timeout(300)
        check('30 chủ đề hiển thị dạng lưới ô (30 ô, 2 cột trên điện thoại)', fr.evaluate("document.querySelectorAll('.ttile').length") == 30 and fr.evaluate("getComputedStyle(document.querySelector('.tgrid')).gridTemplateColumns.split(' ').length") == 2)
        fr.click('.ttile'); fr.wait_for_function("location.hash.startsWith('#/topic/')", timeout=5000); page.wait_for_timeout(500)
        fr.click('a[href*="#/learn?set=new&topic="]'); fr.wait_for_function("location.hash.startsWith('#/learn')", timeout=5000); wait_frame("!!document.querySelector('.lcard, .empty')"); page.wait_for_timeout(300)
        frame().click('.lhead .icon-btn') if frame().evaluate("!!document.querySelector('.lhead .icon-btn')") else page.click('#waClose')
        page.wait_for_timeout(600)
        check('Học từ mở từ một chủ đề: nút ✕ thoát về đúng chủ đề đó', is_open() and frame().evaluate("location.hash").startswith('#/topic/'), frame().evaluate('location.hash'))
        page.click('#waClose'); page.wait_for_timeout(500)
        check('‹ ở chủ đề → về 30 chủ đề', is_open() and frame().evaluate("location.hash") == '#/topics')
        page.click('#waClose'); page.wait_for_timeout(900)
        check('‹ ở 30 chủ đề (màn mở đầu) → về bảng Từ vựng', not is_open() and vocab_sheet_open())
        page.evaluate("document.getElementById('vhClose') && document.getElementById('vhClose').click()"); page.wait_for_timeout(300)

        check('Không có lỗi JS/CSP', not errs, ' | '.join(errs[:3]))
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
