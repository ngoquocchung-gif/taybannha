#!/usr/bin/env python3
import re
import sys
import time

from playwright.sync_api import sync_playwright

import e2e

ROOTS = ['home', 'learn', 'tutor', 'progress', 'settings']
SETTINGS_PAGES = ['sProfile', 'sLearn', 'sLook', 'sAi', 'sData', 'sHelp']


def touch(cdp, kind, x=None, y=None):
    pts = [] if x is None else [{'x': x, 'y': y}]
    cdp.send('Input.dispatchTouchEvent', {'type': kind, 'touchPoints': pts})


def swipe(cdp, x0, y0, x1, y1, steps=8, step_ms=16):
    touch(cdp, 'touchStart', x0, y0)
    for i in range(1, steps + 1):
        touch(cdp, 'touchMove', x0 + (x1 - x0) * i / steps, y0 + (y1 - y0) * i / steps)
        time.sleep(step_ms / 1000)
    touch(cdp, 'touchEnd')


def run(page, cdp, check, rtl):
    view = lambda: page.evaluate('window.AppNav.view')
    idx = lambda: page.evaluate("[...document.querySelectorAll('#setTabs [data-slide]')].findIndex(b => b.classList.contains('on'))")
    tag = '[RTL] ' if rtl else ''
    fwd = (80, 400, 320, 400) if rtl else (320, 400, 80, 400)
    back = (320, 400, 80, 400) if rtl else (80, 400, 320, 400)
    flick = (100, 400, 150, 400) if rtl else (300, 400, 250, 400)
    x0 = 100 if rtl else 300
    sgn = 1 if rtl else -1

    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(400)
    swipe(cdp, *back)
    page.wait_for_timeout(400)
    check(tag + 'Trang chủ: vuốt lùi không đi đâu và không kẹt transform', view() == 'home' and page.evaluate("document.getElementById('vHome').style.transform") == '')

    for want in ROOTS[1:]:
        if want == 'tutor':
            swipe(cdp, *fwd)
            page.wait_for_timeout(700)
            check(tag + 'Học tập trang 1: vuốt tiếp chỉ sang trang Bài học AI, chưa rời tab', view() == 'learn' and abs(page.evaluate("document.getElementById('learnPager').scrollLeft")) > 300)
            on = page.evaluate("[...document.querySelectorAll('#learnTabs [data-slide]')].map(b => b.classList.contains('on'))")
            check(tag + 'Học tập: tab con sáng đúng trang 2', on == [False, True], on)
        swipe(cdp, *fwd)
        page.wait_for_timeout(500)
        tab = page.evaluate("document.querySelector('#tabbar button.on').dataset.view")
        check(tag + f'Vuốt tiếp → {want}, thanh tab dưới sáng đúng mục', view() == want and tab == want, f'{view()} / {tab}')

    names = page.evaluate("[...document.querySelectorAll('#setPager > .spage')].map(s => s.id)")
    check(tag + 'Cá nhân: 6 trang ngang Hồ sơ → Học tập → Giao diện → Dịch vụ AI → Dữ liệu → Trợ giúp', names == SETTINGS_PAGES, names)
    check(tag + 'Cá nhân mở ở trang Hồ sơ', idx() == 0, idx())
    geo = page.evaluate("(() => { const p = document.getElementById('setPager'), v = document.getElementById('vSettings'); return {pw: p.getBoundingClientRect().width, vw: v.getBoundingClientRect().width, left: p.getBoundingClientRect().left}; })()")
    check(tag + 'Cá nhân: khung vuốt tràn hết chiều ngang', abs(geo['pw'] - geo['vw']) < 1 and geo['left'] == 0, geo)

    for want in range(1, 6):
        swipe(cdp, *fwd)
        page.wait_for_timeout(700)
        check(tag + f'Cá nhân: vuốt sang trang {want + 1}/6', view() == 'settings' and idx() == want, (view(), idx()))
    swipe(cdp, *fwd)
    page.wait_for_timeout(500)
    check(tag + 'Cá nhân trang cuối: vuốt tiếp không đi đâu (đây là tab cuối)', view() == 'settings' and idx() == 5)
    for want in range(4, -1, -1):
        swipe(cdp, *back)
        page.wait_for_timeout(700)
        check(tag + f'Cá nhân: vuốt lùi về trang {want + 1}/6', view() == 'settings' and idx() == want, (view(), idx()))
    swipe(cdp, *back)
    page.wait_for_timeout(500)
    check(tag + 'Cá nhân trang đầu: vuốt lùi → Tiến độ', view() == 'progress', view())

    page.evaluate("window.AppNav.show('settings')")
    page.wait_for_timeout(400)
    page.click('#setTabs [data-slide=sAi]')
    page.wait_for_timeout(900)
    r = page.evaluate("(() => { const b = document.getElementById('fKeys').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth + 1; })()")
    check(tag + 'Bấm tab Dịch vụ AI → sang trang 4, nút API key nằm trong khung nhìn', idx() == 3 and r)
    sc = page.evaluate("(() => { const s = document.getElementById('sAi'); return s.scrollHeight > s.clientHeight; })()")
    check(tag + 'Mỗi trang Cá nhân cuộn dọc riêng', sc)
    page.click('#setTabs [data-slide=sHelp]')
    page.wait_for_timeout(900)
    vis = page.evaluate("(() => { const b = document.querySelector('#setTabs [data-slide=sHelp]').getBoundingClientRect(), bar = document.getElementById('setTabs').getBoundingClientRect(); return b.left >= bar.left - 1 && b.right <= bar.right + 1; })()")
    check(tag + 'Tab Trợ giúp được cuộn vào vùng nhìn của thanh tab', idx() == 5 and vis)
    page.evaluate("window.AppNav.show('progress')")
    page.wait_for_timeout(300)
    page.evaluate("window.AppNav.show('settings')")
    page.wait_for_timeout(500)
    check(tag + 'Vào lại Cá nhân → về trang Hồ sơ', idx() == 0, idx())

    page.click('#setTabs [data-slide=sLook]')
    page.wait_for_timeout(800)
    page.click('#fTheme')
    page.wait_for_timeout(500)
    swipe(cdp, *fwd)
    page.wait_for_timeout(450)
    check(tag + 'Đang mở bảng trượt: vuốt không đổi tab', view() == 'settings', view())
    page.evaluate("document.querySelector('#sheet [data-sheet-close]').click()")
    page.wait_for_timeout(600)
    check(tag + 'Đóng bảng Giao diện: Cá nhân vẫn ở trang Giao diện', idx() == 2, idx())
    swipe(cdp, 200, 60, 40, 60, steps=6)
    page.wait_for_timeout(300)
    check(tag + 'Vuốt trên thanh tab chỉ cuộn thanh, không đổi tab/trang', view() == 'settings' and idx() == 2)

    page.evaluate("window.AppHost.cloudflareHelp('settings')")
    page.wait_for_timeout(1500)
    ok = page.evaluate("(() => { const t = document.getElementById('fCfTok').getBoundingClientRect(); return t.left >= 0 && t.right <= innerWidth && t.top >= 0 && t.bottom <= innerHeight; })()")
    check(tag + 'Hướng dẫn Cloudflare từ WebApp mở đúng trang Dịch vụ AI và ô token', view() == 'settings' and idx() == 3 and ok)

    page.evaluate("window.AppNav.show('learn')")
    page.wait_for_timeout(300)
    swipe(cdp, 200, 300, 200, 80, steps=10)
    page.wait_for_timeout(300)
    check(tag + 'Vuốt dọc không đổi tab', view() == 'learn', view())
    swipe(cdp, 260, 500, 160, 400, steps=8)
    page.wait_for_timeout(400)
    check(tag + 'Vuốt chéo 45° không đổi tab', view() == 'learn', view())
    swipe(cdp, 10, 400, 200, 400)
    page.wait_for_timeout(400)
    check(tag + 'Vuốt bắt đầu sát mép trái (cử chỉ Back của hệ thống) bị bỏ qua', view() == 'learn', view())
    swipe(cdp, 390, 400, 200, 400)
    page.wait_for_timeout(400)
    check(tag + 'Vuốt bắt đầu sát mép phải bị bỏ qua', view() == 'learn', view())
    swipe(cdp, x0, 400, x0 + sgn * 20, 400, steps=3)
    page.wait_for_timeout(400)
    check(tag + 'Vuốt quá ngắn không đổi tab', view() == 'learn', view())

    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(300)
    swipe(cdp, *flick, steps=2, step_ms=5)
    page.wait_for_timeout(450)
    check(tag + 'Vuốt nhanh (flick ngắn) vẫn đổi tab', view() == 'learn', view())

    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(300)
    touch(cdp, 'touchStart', x0, 400)
    for i in range(1, 6):
        touch(cdp, 'touchMove', x0 + sgn * 10 * i, 400)
        page.wait_for_timeout(90)
    tf = page.evaluate("document.getElementById('vHome').style.transform")
    touch(cdp, 'touchEnd')
    page.wait_for_timeout(500)
    rest = page.evaluate("document.getElementById('vHome').style.transform + '|' + document.getElementById('vHome').style.opacity + '|' + document.getElementById('vHome').style.transition")
    check(tag + 'Kéo ngắn rồi thả: trang dịch theo ngón tay, hoàn về, không đổi tab, không để lại style', 'translateX' in tf and view() == 'home' and rest == '||', f'{tf!r} {rest!r}')

    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(300)
    page.evaluate("document.body.classList.add('typing')")
    swipe(cdp, *fwd)
    page.wait_for_timeout(400)
    page.evaluate("document.body.classList.remove('typing')")
    check(tag + 'Đang gõ phím: không đổi tab', view() == 'home', view())
    page.evaluate("window.AppNav.show('lesson')")
    page.wait_for_timeout(300)
    swipe(cdp, *fwd)
    page.wait_for_timeout(400)
    check(tag + 'Màn con (Bài học) không đổi tab bằng vuốt', view() == 'lesson', view())
    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(300)


def run_ai_lessons(page, cdp, check, rtl):
    tag = '[RTL] ' if rtl else ''
    frame = lambda: next(f for f in page.frames if 'hoc_homnay' in f.url)
    sgn = -1 if rtl else 1
    names = ['mine', 'create', 'community']

    page.evaluate("AppHost.openWebApp('/webapp/hoc-homnay?tab=mine', 'AI')")
    for _ in range(60):
        if page.evaluate("(() => { const f = document.getElementById('waFrame'); const d = f && f.contentDocument; return !!(d && d.getElementById('hhPager') && d.querySelector('.tab.active')); })()"):
            break
        page.wait_for_timeout(500)
    page.wait_for_timeout(800)
    if rtl:
        frame().evaluate("document.documentElement.dir = 'rtl'")
        page.wait_for_timeout(300)

    def geo():
        return page.evaluate("""(() => {
          const f = document.getElementById('waFrame'), d = f.contentDocument, fr = f.getBoundingClientRect(), p = d.getElementById('hhPager'), r = p.getBoundingClientRect();
          return { x: fr.left + r.left, y: fr.top + r.top, w: r.width, h: r.height };
        })()""")

    def state():
        return frame().evaluate("({ cur: currentView, tab: (document.querySelector('.tab.active') || {}).dataset?.view, left: document.getElementById('hhPager').scrollLeft, w: document.getElementById('hhPager').clientWidth })")

    def at(idx):
        s = state()
        return s['cur'] == names[idx] and s['tab'] == names[idx] and abs(abs(s['left']) - idx * s['w']) < 2

    def go(dx):
        g = geo()
        x0 = g['x'] + g['w'] / 2 - dx / 2
        swipe(cdp, x0, g['y'] + g['h'] * 0.7, x0 + dx, g['y'] + g['h'] * 0.7)
        page.wait_for_timeout(1100)

    fwd, back = -260 * sgn, 260 * sgn

    pages = frame().evaluate("[...document.querySelectorAll('#hhPager > .hpage')].map(s => s.id)")
    check(tag + 'Bài học AI: 3 trang ngang Bài học của tôi → Tạo bài học mới → Cộng đồng', pages == ['view-mine', 'view-create', 'view-community'], pages)
    g = geo()
    check(tag + 'Bài học AI: khung vuốt chiếm trọn chiều ngang màn hình', abs(g['w'] - page.evaluate('window.innerWidth')) < 2, g)
    check(tag + 'Bài học AI: mở bằng ?tab=mine ở trang đầu', at(0), state())

    go(back)
    check(tag + 'Trang đầu: vuốt lùi không đi đâu, không đóng trang', at(0) and page.evaluate("!document.getElementById('webapp').hidden"), state())

    go(fwd)
    check(tag + 'Vuốt: Bài học của tôi → Tạo bài học mới (tab sáng đúng)', at(1), state())
    go(fwd)
    check(tag + 'Vuốt: Tạo bài học mới → Cộng đồng (tab sáng đúng)', at(2), state())
    stack = frame().evaluate("viewStack.join()")
    check(tag + 'Vuốt cũng ghi lịch sử cho nút Back như bấm tab', stack == 'mine,create', stack)
    go(fwd)
    check(tag + 'Trang cuối: vuốt tiếp không đi đâu', at(2), state())
    go(back)
    check(tag + 'Vuốt lùi: Cộng đồng → Tạo bài học mới', at(1), state())
    go(back)
    check(tag + 'Vuốt lùi: Tạo bài học mới → Bài học của tôi', at(0), state())

    for i in (1, 2, 0):
        frame().click(f'.tab[data-view="{names[i]}"]')
        page.wait_for_timeout(900)
        check(tag + f'Bấm tab {names[i]} → cuộn đúng trang, tab sáng đúng', at(i), state())

    frame().evaluate("document.getElementById('lessonLibrary').style.minHeight = '2400px'")
    g = geo()
    swipe(cdp, g['x'] + g['w'] * 0.5, g['y'] + g['h'] * 0.8, g['x'] + g['w'] * 0.5 + 10, g['y'] + g['h'] * 0.2, steps=8)
    page.wait_for_timeout(600)
    top = frame().evaluate("document.getElementById('view-mine').scrollTop")
    check(tag + 'Vuốt dọc: trang cuộn dọc riêng, không đổi trang ngang', top > 100 and at(0), f'{top} {state()}')
    swipe(cdp, g['x'] + g['w'] * 0.5, g['y'] + g['h'] * 0.3, g['x'] + g['w'] * 0.5 + sgn * -20, g['y'] + g['h'] * 0.5, steps=6)
    page.wait_for_timeout(400)
    check(tag + 'Vuốt chéo/ngắn không đổi trang', at(0), state())
    frame().evaluate("document.getElementById('view-mine').scrollTop = 0; document.getElementById('lessonLibrary').style.minHeight = ''")

    frame().click('.tab[data-view="community"]')
    page.wait_for_timeout(900)
    frame().evaluate("showReader('t')")
    page.wait_for_timeout(200)
    check(tag + 'Mở trình đọc bài: danh sách ẩn, trình đọc hiện', frame().evaluate("document.getElementById('shell').classList.contains('hide') && !document.getElementById('lessonCard').classList.contains('hide')"))
    frame().evaluate("document.getElementById('readerBack').click()")
    page.wait_for_timeout(600)
    check(tag + 'Đóng trình đọc → về đúng trang Cộng đồng (không về trang đầu)', at(2) and frame().evaluate("document.getElementById('lessonCard').classList.contains('hide')"), state())
    go(back)
    check(tag + 'Sau khi đóng trình đọc vẫn vuốt được', at(1), state())

    page.click('#waClose')
    page.wait_for_timeout(500)
    page.evaluate("window.AppNav.show('home')")
    page.wait_for_timeout(300)


def main():
    e2e.serve()
    errors, results = [], []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail if not ok else '')

    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        for rtl in (False, True):
            ctx = browser.new_context(viewport={'width': 400, 'height': 860}, has_touch=True, is_mobile=True, locale='vi-VN')
            ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
            page = ctx.new_page()
            page.on('pageerror', lambda e: errors.append(str(e)))
            cdp = ctx.new_cdp_session(page)
            page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
            page.wait_for_selector('#boot', state='hidden', timeout=120000)
            e2e.pick_language(page)
            page.wait_for_selector('#oName', timeout=10000)
            page.fill('#oName', 'Chung')
            page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef')
            page.click('#oGo')
            page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
            page.wait_for_timeout(1500)
            if rtl:
                page.evaluate("document.documentElement.dir = 'rtl'")
                page.wait_for_timeout(300)
            run(page, cdp, check, rtl)
            run_ai_lessons(page, cdp, check, rtl)
            ctx.close()
        browser.close()

    check('Không có lỗi JS', not errors, errors[:3])
    print(f'\n{sum(results)}/{len(results)} đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
