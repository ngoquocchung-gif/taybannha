#!/usr/bin/env python3
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8783


def main():
    e2e.serve()
    results = []
    slow = {'on': False}

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail, flush=True)

    def google(route):
        if slow['on'] and ':generateContent' in route.request.url:
            time.sleep(2.5)
        return e2e.route_google(route)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(locale='vi-VN', viewport={'width': 400, 'height': 860})
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), google)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e.stack or e)[:400]))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung')
        page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef')
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        e2e.wait_js(page, 'typeof window.__appHardwareBack === "function"', timeout=60000)
        page.evaluate('AppPro.devGrant(1)')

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
                    raise TimeoutError('wait_frame: ' + expr[:90])
                page.wait_for_timeout(150)

        def tap(attr, value):
            page.evaluate("""([k, v]) => { const b = document.createElement('button'); b.dataset[k] = v; b.innerHTML = '<b>x</b>';
              document.querySelector('#views > .view:not([hidden])').appendChild(b); b.click(); b.remove(); }""", [attr, value])

        def open_webapp(url, ready):
            tap('webapp', url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)
            return wait_frame(ready)

        def back(wait=450):
            r = page.evaluate('window.__appHardwareBack()')
            page.wait_for_timeout(wait)
            return r

        view = lambda: page.evaluate('window.AppNav.view')
        is_open = lambda: page.evaluate("!document.getElementById('webapp').hidden")
        idle = lambda: e2e.wait_js(page, 'window.AppNav.view === "lesson" && !window.__chat.awaiting && !!document.querySelector("#screen .pscreen, #screen .perr")', timeout=60000)
        head = lambda: page.evaluate("(document.querySelector('#screen .pscreen.focus') || {}).innerText || ''")[:60]
        nav_btn = lambda label: page.locator('#screen button', has_text=label).last.click()

        def sheet_with(sel, timeout=8000):
            try:
                page.wait_for_selector('#sheet:not([hidden]) ' + sel, timeout=timeout)
                return True
            except Exception:
                return False

        def close_sheet():
            page.evaluate("document.getElementById('sheet').hidden || window.__appHardwareBack()")
            page.wait_for_timeout(200)

        def vocab(k):
            tap('vhub', '1')
            page.wait_for_selector('#sheetCard [data-vh]', timeout=10000)
            page.click(f'#sheetCard [data-vh="{k}"]')

        vocab('list')
        idle()
        check('Từ vựng → Từ hôm nay mở bài', view() == 'lesson', head().replace('\n', ' '))
        page.click('#btnBack')
        check('‹ ở Từ hôm nay → về bảng Từ vựng (không ra màn hình chính)', sheet_with('[data-vh="list"]') and view() == 'home')
        close_sheet()
        page.click('#tabbar [data-view=learn]')
        vocab('list')
        idle()
        back()
        check('Back của điện thoại ở Từ hôm nay → bảng Từ vựng, vẫn ở tab Học tập', sheet_with('[data-vh="list"]') and view() == 'learn')
        page.click('#sheetCard [data-vh="tutor"]')
        idle()
        menu = head()
        nav_btn('Lộ trình 6000 từ')
        page.wait_for_timeout(300)
        idle()
        plan = head()
        check('Dùng từ cùng gia sư → Lộ trình 6000 từ', plan != menu, plan.replace('\n', ' '))
        page.click('#btnBack')
        page.wait_for_timeout(500)
        check('‹ → về menu Từ vựng của gia sư', view() == 'lesson' and head() == menu, head().replace('\n', ' '))
        nav_btn('Lộ trình 6000 từ')
        page.wait_for_timeout(300)
        idle()
        nav_btn('Menu từ vựng')
        page.wait_for_timeout(300)
        idle()
        check('Nút "Menu từ vựng" trong bài về đúng menu', head() == menu)
        nav_btn('Quay lại')
        check('Nút "Quay lại" ở menu → về bảng Từ vựng, không đi vòng lại', sheet_with('[data-vh="tutor"]') and view() == 'learn')
        close_sheet()
        vocab('mindmap')
        wait_frame("!!document.querySelector('.bottom, .nav, nav')")
        page.click('#waMore')
        page.click('[data-wa="close"]')
        check('⋮ → Đóng trang ở Mindmap → về bảng Từ vựng', sheet_with('[data-vh="mindmap"]') and not is_open())
        close_sheet()

        page.click('#tabbar [data-view=progress]')
        page.wait_for_selector('#progressBody [data-lp="plan"]', timeout=30000)
        page.click('#progressBody [data-lp="plan"]')
        page.wait_for_selector('#sheetCard [data-lpt="start"]', timeout=20000)
        n = page.locator('#sheetCard [data-lpt="start"]').count()
        okp = []
        for i in range(n):
            page.locator('#sheetCard [data-lpt="start"]').nth(i).click()
            page.wait_for_timeout(900)
            where = 'web' if is_open() else view()
            for _ in range(6):
                if page.locator('#sheet:not([hidden]) [data-lpt]').count():
                    break
                back(700)
            okp.append((where, sheet_with('[data-lpt]') and not is_open() and view() == 'progress'))
        check('Kế hoạch hôm nay: mở từng hoạt động rồi Back → về lại bảng kế hoạch', n and all(x[1] for x in okp), str(okp))
        close_sheet()
        page.click('#progressBody [data-lp="review"]')
        sheet_with('#lrClose')
        if page.locator('#sheetCard [data-lri]').count():
            page.locator('#sheetCard [data-lri]').first.click()
            page.wait_for_timeout(900)
            back(700)
            check('Ôn tập tổng hợp → một mục → Back → về lại bảng ôn tập', sheet_with('#lrClose') and view() == 'progress')
        close_sheet()

        for v in ('home', 'learn', 'tutor', 'progress', 'learn'):
            page.click(f'#tabbar [data-view={v}]')
        seen = []
        for _ in range(4):
            back(250)
            seen.append(view())
        check('Các tab: Back đi ngược từng tab đã xem, cuối cùng là Trang chủ', seen == ['progress', 'tutor', 'home', 'home'], str(seen))

        page.click('#tabbar [data-view=learn]')
        e2e.open_library(page)
        page.fill('#libSearch', 'từ')
        page.wait_for_timeout(500)
        page.evaluate("document.getElementById('vLibrary').scrollTop = 120")
        top = page.evaluate("document.getElementById('vLibrary').scrollTop")
        page.locator('#libList .li').nth(1).click()
        page.wait_for_timeout(400)
        page.click('#btnBack')
        page.wait_for_timeout(500)
        check('Kho bài → mở bài → ‹ → về Kho bài, giữ ô tìm và chỗ đang cuộn', view() == 'library' and page.input_value('#libSearch') == 'từ' and page.evaluate("document.getElementById('vLibrary').scrollTop") == top, str(top))
        page.fill('#libSearch', '')
        back()
        check('Back tiếp → Học tập', view() == 'learn')

        page.click('#tabbar [data-view=settings]')
        page.click('#setTabs [data-slide="sHelp"]')
        page.wait_for_timeout(700)
        page.click('#fKeyGuide')
        page.wait_for_timeout(900)
        gtop = page.evaluate("document.getElementById('vGuide').scrollTop")
        page.evaluate("document.querySelector('#guideBody [data-act=\"cmd:/help\"]').click()")
        idle()
        went = head()
        back(700)
        check('Hướng dẫn → Danh sách lệnh hiện bài của gia sư, không nhảy về Trang chủ', 'hướng dẫn' in went.lower(), went.replace('\n', ' '))
        check('Back → về Hướng dẫn, đúng mục đang đọc', view() == 'guide' and not is_open() and page.evaluate("document.getElementById('g-key').open") and abs(page.evaluate("document.getElementById('vGuide').scrollTop") - gtop) < 5)
        page.evaluate("document.querySelector('#guideBody [data-act^=\"cf\"]').click()")
        page.wait_for_timeout(900)
        check('Hướng dẫn → Nhập Cloudflare mở Cá nhân › Dịch vụ AI', view() == 'settings' and page.evaluate("document.querySelector('#setTabs .on').dataset.slide") == 'sAi')
        back(700)
        at_guide = view() == 'guide'
        back(700)
        check('Back → Hướng dẫn → Back → Cá nhân, đúng tab Trợ giúp', at_guide and view() == 'settings' and page.evaluate("document.querySelector('#setTabs .on').dataset.slide") == 'sHelp')

        page.click('#tabbar [data-view=tutor]')
        fr = open_webapp('/webapp/exam', "!!document.querySelector('[data-go=\"#/ielts\"]')")
        fr.click('[data-go="#/ielts"]')
        fr.wait_for_selector('[data-go="#/history/ielts"]', timeout=5000)
        fr.click('[data-go="#/history/ielts"]')
        page.wait_for_timeout(300)
        steps = []
        for _ in range(3):
            page.click('#waClose')
            page.wait_for_timeout(500)
            steps.append(frame().evaluate('location.hash') if is_open() else 'closed')
        check('Nút ‹ của khung lùi từng màn: Lịch sử → IELTS → Luyện thi → đóng', steps[0] == '#/ielts' and steps[1] in ('#/', '') and steps[2] == 'closed' and view() == 'tutor', str(steps))
        fr = open_webapp('/webapp/exam', "!!document.querySelector('[data-go=\"#/ielts\"]')")
        fr.evaluate("""async () => { const A = { id: 'rv1', exam: 'sat', kind: 'sat_drill', title: 'Đề thử', sections: [], modules: [], result: { sections: {}, byDomain: {}, bySkill: {} } };
          EX.history.add({ id: 'rv1', exam: 'sat', kind: 'sat_drill', title: 'Đề thử', at: Date.now(), detail: '' });
          await EX.reviews.put({ id: 'rv1', at: Date.now(), attempt: A, summary: {} }); }""")
        fr.evaluate("location.hash = '#/history/all'")
        page.wait_for_timeout(300)
        fr.click('[data-rev="rv1"]')
        page.wait_for_timeout(500)
        on_rv = fr.evaluate('location.hash')
        back()
        check('Xem lại bài thi mở từ Lịch sử → Back → về Lịch sử (không nhảy sang trang khác)', on_rv == '#/review/rv1' and fr.evaluate('location.hash') == '#/history/all', on_rv + ' → ' + fr.evaluate('location.hash'))
        while is_open():
            back()
        fr = open_webapp('/webapp/exam?exam=ielts', "location.hash === '#/ielts'")
        slow['on'] = True
        fr.evaluate("EX.start('ielts', { kind: 'reading', module: 'academic', scope: 'part', part: 1, timed: true })")
        fr.wait_for_selector('[data-cancel]', timeout=5000)
        fr.click('[data-cancel]')
        page.wait_for_timeout(500)
        check('Hủy khi đang tạo đề → về lại trang IELTS (trước đây kẹt ở màn chờ)', fr.evaluate("!document.querySelector('[data-cancel]') && !!document.querySelector('[data-go=\"#/history/ielts\"]')"))
        slow['on'] = False
        back()
        check('Trang mở thẳng vào IELTS → Back → đóng trang, về Gia sư AI', not is_open() and view() == 'tutor')

        fr = open_webapp('/webapp/grammar', '!!window.TEACHER_GRAMMAR')
        tid = fr.evaluate('window.TEACHER_GRAMMAR.topics[2].id')
        fr.click('#gView [data-chat]')
        idle()
        check('Ngữ pháp → Hỏi gia sư mở bài của gia sư', view() == 'lesson' and not is_open())
        back()
        wait_frame('!!window.TEACHER_GRAMMAR')
        check('Back → về lại trang Ngữ pháp', is_open())
        back()
        check('Back → đóng trang, về Gia sư AI', not is_open() and view() == 'tutor')
        open_webapp('/webapp/grammar?topic=' + tid, "location.hash.startsWith('#/t/')")
        back()
        check('Bài ngữ pháp mở thẳng → Back → về chỗ đã mở', not is_open() and view() == 'tutor')

        fr = open_webapp('/webapp/speaking', "!!document.getElementById('exTitle')")
        fr.evaluate("location.href = '/webapp/api-key.html?back=' + encodeURIComponent('/webapp/speaking.html') + '&from=x'")
        fr = wait_frame("!!document.getElementById('fullGuide')")
        fr.evaluate("document.getElementById('fullGuide').click()")
        page.wait_for_timeout(500)
        g = view() == 'guide' and not is_open()
        back()
        fr = wait_frame("!!document.getElementById('fullGuide')")
        k = is_open() and '/api-key' in fr.url
        back(900)
        fr = wait_frame("!!document.getElementById('exTitle')")
        check('API Key → Hướng dẫn đầy đủ → Back → API Key → Back → Luyện nói', g and k and '/speaking' in fr.url, fr.url[-60:])
        back()

        page.evaluate("AppPro.devGrant(0)")
        page.evaluate("AppPro.openPaywall({ feature: 'exam', reason: 'locked' })")
        page.click('[data-pw="terms"]')
        page.wait_for_selector('#webapp:not([hidden])')
        wait_frame('document.body.innerText.length > 100')
        back()
        check('Gói PRO → Điều khoản → Back → về lại bảng gói PRO', page.evaluate('AppPro.paywallOpen') and not is_open())
        back()
        page.evaluate('AppPro.devGrant(1)')

        page.click('#tabbar [data-view=home]')
        page.evaluate("window.__chat.command('/writing')")
        idle()
        first = head()
        slow['on'] = True
        page.locator('#screen .pscreen.focus button').first.click()
        page.wait_for_timeout(500)
        busy = page.evaluate('window.__chat.awaiting')
        back()
        still = view() == 'lesson' and head() == first and not page.evaluate('window.__chat.awaiting')
        back()
        at_home = view() == 'home'
        page.wait_for_timeout(6000)
        slow['on'] = False
        e2e.wait_js(page, '!window.__chat.jobs.length', timeout=60000)
        page.wait_for_timeout(300)
        check('Rời bài khi gia sư đang soạn: không bị kéo lại, bài mới nằm ở Trang chủ', busy and still and at_home and view() == 'home' and page.locator('#inbox .it').count() >= 1, f'{busy} {still} {at_home} {view()}')
        page.locator('#inbox .it').first.click()
        page.wait_for_timeout(400)
        opened = view() == 'lesson'
        page.click('#btnBack')
        page.wait_for_timeout(400)
        check('Mở bài vừa nhận từ Trang chủ rồi ‹ → Trang chủ', opened and view() == 'home')

        page.evaluate("window.__chat.command('/tumoi')")
        idle()
        page.evaluate("""async () => { const n = 16000 * 20, b = new Uint8Array(44 + n * 2), v = new DataView(b.buffer), w = (o, s) => [...s].forEach((c, i) => { b[o + i] = c.charCodeAt(0); });
          w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVEfmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true); v.setUint32(24, 16000, true); v.setUint32(28, 32000, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
          const C = window.__chat; C.fromBot({ op: 'send', msg: { id: 990001, kind: 'audio', caption: '', mime: 'audio/wav', date: Date.now() / 1000 }, bytes: b }); await C.flow; }""")
        page.evaluate("""() => { const p = HTMLMediaElement.prototype.play; window.__els = []; HTMLMediaElement.prototype.play = function () { window.__els.push(this); return p.call(this); }; }""")
        page.locator('#screen .aplayer .pb').last.click()
        page.wait_for_timeout(600)
        playing = page.evaluate('window.__els.some((a) => !a.paused)')
        page.click('#btnBack')
        page.wait_for_timeout(300)
        check('Rời bài khi đang nghe → tiếng dừng theo', playing and page.evaluate('window.__els.every((a) => a.paused)'), str(playing))

        open_webapp('/webapp/speaking', "!!document.getElementById('exTitle')")
        page.evaluate("window.__chat.command('/tumoi')")
        idle()
        seen_lesson = not is_open() and page.is_visible('#vLesson')
        back()
        fr = wait_frame("!!document.getElementById('exTitle')")
        check('Bấm thông báo khi đang mở trang khác: thấy bài ngay, Back → về trang đang mở', seen_lesson and '/speaking' in fr.url)
        back()

        fr = open_webapp('/webapp/career_english', "!!(window.CE && CE.openLesson && document.querySelector('#exView [data-add], [data-add]'))")
        fr.evaluate("""() => { const real = CE.api; window.__posts = [];
          const p = { id: 'p1', industry: 'custom', industry_name: 'x', role: 'x', cefr_now: 'A2', cefr_target: 'B1' };
          CE.api = async (m, u, b) => { if (m === 'POST') window.__posts.push(u);
            if (u === '/home') return { courses: [{ id: 'c1', status: 'ready', title: 'Khóa thử', percent: 0, done: 0, total: 3, next_lesson: 'l1', profile: p }], profiles: [], due_terms: 0 };
            if (u.startsWith('/lessons/')) return { state: 'generating' };
            if (u === '/profiles') return p;
            if (u === '/profiles/p1/test') return { id: 't1', test: { vocabulary: [], grammar: [], reading: { title: '', text: '', questions: [] }, listening: { script: '', questions: [] }, speaking: { prompt: '' }, writing: { prompt: '' } } };
            if (u === '/tests/t1/submit') return { cefr: 'A2', declared: 'A2', sections: { vocabulary: 50 }, productive: {} };
            return real(m, u, b); }; CE.home(); }""")
        fr.click('[data-cont="c1"]')
        fr.wait_for_selector('[data-b]', timeout=5000)
        back()
        at_home = fr.evaluate('PX.cur')
        fr.click('[data-add]')
        fr.click('[data-ind="custom"]')
        fr.fill('#ceCustom', 'Thợ điện')
        fr.click('#ceCustomGo')
        fr.click('#ceTest')
        fr.click('#ceSubmit')
        fr.wait_for_selector('#ceUse', timeout=5000)
        back()
        check('Career: bài mở từ trang chính → Back → trang chính; Back ở kết quả kiểm tra không tự tạo khóa học', at_home == 'home' and fr.evaluate('PX.cur') == 'home' and not fr.evaluate("window.__posts.some((u) => u.endsWith('/course'))"), at_home)
        while is_open():
            back()

        fr = open_webapp('/webapp/translator', "typeof setRunning === 'function'")
        fr.evaluate('it = { finishing: false, publicStats: () => ({}) }')
        back()
        asked = is_open() and sheet_with('[data-dlg]')
        page.locator('#sheetCard [data-dlg]').first.click()
        page.wait_for_timeout(200)
        check('Phiên dịch đang chạy: Back hỏi kết thúc, không đóng ngang', asked and is_open())
        fr.evaluate('it = null')
        back()

        check('Không có lỗi JS', not errs, ' | '.join(errs[:3]))
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} đạt')
    print(json.dumps([n for n, x in results if not x], ensure_ascii=False))
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
