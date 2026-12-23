#!/usr/bin/env python3
import functools
import http.server
import json
import re
import sys
import threading
from pathlib import Path
from urllib.parse import urlparse

import e2e
from playwright.sync_api import sync_playwright

APP = Path(__file__).resolve().parent.parent
WWW = APP / 'www'
PORT = 8779
FAKE_KEY = 'AIzaSyTEST_OFFLINE_KEY_00000000000000'
VI_ONLY = re.compile('[ăđơưạảãấầẩẫậắằẳẵặẹẻẽếềểễệịỉĩọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]', re.I)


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


def offline_ctx(browser, locale):
    ctx = browser.new_context(viewport={'width': 400, 'height': 860}, locale=locale)
    external = []

    def gate(route):
        if urlparse(route.request.url).hostname in ('127.0.0.1', 'localhost'):
            route.continue_()
        else:
            external.append(route.request.url)
            route.abort('internetdisconnected')
    ctx.route('**/*', gate)
    return ctx, external


def main():
    srv = serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    def boot(page, onboard=None):
        page.goto(f'http://127.0.0.1:{PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        if onboard:
            e2e.pick_language(page)
            page.wait_for_selector('#oName', timeout=15000)
            page.fill('#oName', onboard[0])
            if onboard[1]:
                page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", onboard[1])
            page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_timeout(2000)

    with sync_playwright() as pw:
        browser = pw.chromium.launch()

        ctx, ext = offline_ctx(browser, 'de-DE')
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        boot(page, ('Tester', ''))
        home = page.inner_text('#vHome')
        check('Test 8: mở app khi không có Internet, không có API key → vào được trang chủ, <html lang="de">', page.evaluate('document.documentElement.lang') == 'de' and len(home) > 40)
        check('Trang chủ offline không lẫn tiếng Việt, không lộ khóa @@ hay undefined', not VI_ONLY.search(home) and '@@' not in home and 'undefined' not in home, home[:120].replace('\n', ' '))
        page.evaluate("async () => { await AppI18n.setLang('fr'); }")
        page.reload()
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_timeout(1500)
        st = page.evaluate("() => ({ ui: AppI18n.ui(), lang: document.documentElement.lang, onb: !!document.querySelector('#oName') })")
        check('Mở lại offline: locale đã lưu (French) vẫn được dùng, không onboarding lại, không quay về German', st['ui'] == 'fr' and st['lang'] == 'fr' and not st['onb'], json.dumps(st))
        page.click('#tabbar [data-view=settings]')
        page.wait_for_selector('#fExport', timeout=10000)
        settings = page.inner_text('#vSettings')
        check('Cài đặt offline hiện bằng French, không lẫn tiếng Việt', len(settings) > 40 and not VI_ONLY.search(settings), settings[:100].replace('\n', ' '))

        page.evaluate("AppHost.openWebApp('/webapp/tu6000/', '6000')")
        frame = None
        for _ in range(60):
            frame = next((f for f in page.frames if '/webapp/' in f.url and 'vocab6000' in f.url or '/webapp/tu6000' in f.url), None)
            if frame:
                break
            page.wait_for_timeout(500)
        check('Kho 6.000 từ mở được khi offline', frame is not None)
        if frame:
            page.wait_for_timeout(5000)
            body = frame.evaluate("() => document.body.innerText")
            check('Kho 6.000 từ offline (French): có nội dung, không lộ khóa @@/undefined', len(body) > 40 and '@@' not in body and 'undefined' not in body, body[:100].replace('\n', ' '))
        page.evaluate('AppHost.closeWebApp()')
        check('Mọi yêu cầu ra ngoài bị chặn đều được app chịu được (không lỗi JS chưa bắt)', not errs, '; '.join(errs)[:300])
        ctx.close()

        ctx2, ext2 = offline_ctx(browser, 'ar-SA')
        p2 = ctx2.new_page()
        errs2 = []
        p2.on('pageerror', lambda e: errs2.append(str(e)))
        boot(p2, ('Tester', FAKE_KEY))
        check('Offline với máy Ả Rập: giao diện RTL', p2.evaluate('document.documentElement.dir') == 'rtl' and p2.evaluate('document.documentElement.lang') == 'ar')
        p2.click('#tabbar [data-view=tutor]')
        p2.wait_for_timeout(1500)
        tutor = p2.inner_text('#vTutor') if p2.query_selector('#vTutor') else p2.inner_text('body')
        check('Màn Gia sư AI khi offline (có key, ar): hiện bằng tiếng Ả Rập, không lẫn tiếng Việt', not VI_ONLY.search(tutor) and '@@' not in tutor, tutor[-160:].replace('\n', ' '))
        check('Không có lỗi JS chưa bắt khi offline (ar)', not errs2, '; '.join(errs2)[:300])
        ctx2.close()
        browser.close()
    srv.shutdown()
    ok = sum(results)
    print(f'\n{ok}/{len(results)} passed')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
