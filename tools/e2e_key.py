#!/usr/bin/env python3
import sys

from playwright.sync_api import sync_playwright

from e2e_vozneli import OVERFLOW, Run, serve

KEY = 'AQ.TEST_KEY_1234567890abcdefXYZ'
STUDIO = 'https://aistudio.google.com/apikey'
CORS = {'access-control-allow-origin': '*', 'access-control-allow-headers': '*'}
LANGS = ('vi', 'en', 'es', 'fr', 'pt-BR', 'de', 'it', 'ja', 'ko', 'zh-Hans', 'zh-Hant', 'id', 'th', 'tr', 'ru', 'ar', 'hi')


class KeyRun(Run):
    def route(self, route):
        if 'generativelanguage.googleapis.com' in route.request.url:
            return route.fulfill(status=204, headers=CORS) if route.request.method == 'OPTIONS' else route.fulfill(headers=CORS, json={'models': []})
        super().route(route)


def main():
    srv = serve()
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        ctx = browser.new_context(viewport={'width': 360, 'height': 740}, locale='vi-VN')
        run = KeyRun(ctx)
        ctx.add_init_script("""(() => { if (window !== window.top) return;
          if (!localStorage.getItem('__seed')) { localStorage.setItem('__seed', '1'); localStorage.setItem('vz_onboarded', 'true'); localStorage.setItem('vz_lang', JSON.stringify({ v: 1, ui: 'vi', support: 'vi', native: 'vi' })); }
          window.__opened = []; window.open = (u) => { window.__opened.push(String(u)); return null; };
          Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { readText: async () => { const c = localStorage.getItem('__clip') || ''; if (c === 'blocked') throw new Error('blocked'); return c; } } });
        })();""")
        page = run.open()
        run.ready()
        ev = page.evaluate
        clip = lambda text: ev("(t) => localStorage.setItem('__clip', t)", text)
        back = lambda: ev("document.dispatchEvent(new Event('visibilitychange'))")
        kind = lambda: ev("document.getElementById('sheet').hidden ? '' : document.getElementById('sheetCard').dataset.kind")
        saved = lambda: ev("JSON.parse(localStorage.getItem('vz_gemini_keys') || '[]')")
        ev("AppNav.show('tutor')")
        run.until("!!document.querySelector('#tutorKeyWarn .kb-head')")

        clip(KEY)
        back()
        page.wait_for_timeout(2000)
        run.check('chưa bấm Lấy API key thì app không đọc bộ nhớ tạm', saved() == [] and kind() == '')

        clip('xin chào')
        page.click('#tutorKeyWarn .kb-head')
        page.wait_for_timeout(300)
        run.check('hộp báo thiếu key có nút lấy key và nút xem hướng dẫn', page.locator('#tutorKeyWarn .kb-act button').all_inner_texts() == ['Lấy chìa khóa miễn phí', '📖 Xem hướng dẫn chi tiết có hình'], page.locator('#tutorKeyWarn .kb-act button').all_inner_texts())
        run.shot('key-1-banner')

        page.click('#tutorKeyWarn [data-kb=guide]')
        page.wait_for_selector('#g-key[open]')
        page.wait_for_timeout(900)
        run.check('hướng dẫn có năm bước, hình minh họa và báo chưa có key', page.locator('#g-key .gsteps>li').count() == 5 and page.locator('#g-key .gmock').count() == 1 and page.locator('#g-key .gstat.no').count() == 1)
        run.shot('key-2-guide')
        page.locator('#g-key .gmock').scroll_into_view_if_needed()
        page.wait_for_timeout(300)
        run.shot('key-3-guide-picture')
        run.check('hướng dẫn không tràn ngang', not ev(OVERFLOW))

        page.click('#g-key [data-act=getkey] >> nth=0')
        page.wait_for_timeout(500)
        run.check('bấm trong hướng dẫn: mở trang Google và bảng chờ key', kind() == 'keys' and ev('window.__opened') == [STUDIO], ev('window.__opened'))
        run.check('bảng nói rõ đây là chìa khóa mở lớp học với giáo viên AI', 'Chìa khóa mở lớp học với giáo viên AI' in page.inner_text('#sheetCard'))
        run.shot('key-4-sheet')
        back()
        page.wait_for_selector('.ks-msg.hint', timeout=8000)
        run.check('quay lại mà chưa sao chép: nhắc sao chép', 'Chưa thấy chìa khóa' in page.inner_text('.ks-msg') and saved() == [] and page.locator('[data-k=retry]').count() == 1)

        clip(f'key: {KEY} ')
        page.click('[data-k=retry]')
        page.wait_for_selector('.ks-got', timeout=10000)
        run.check('sao chép rồi quay lại: app tự nhận key', saved() == [KEY] and 'App đã nhận được chìa khóa' in page.inner_text('.ks-got') and page.locator('#sheetCard button').count() == 1)
        run.shot('key-5-done')
        page.click('.ks-done-btn')
        page.wait_for_timeout(500)
        run.check('xong thì hết hộp báo thiếu key', kind() == '' and ev("document.getElementById('tutorKeyWarn').hidden"))

        ev("localStorage.removeItem('vz_gemini_keys'); localStorage.setItem('vz_key_wait', String(Date.now()))")
        page.reload()
        run.ready()
        page.wait_for_selector('.ks-got', timeout=20000)
        run.check('app bị đóng khi đang ở trang Google: mở lại vẫn tự nhận', saved() == [KEY])
        page.click('.ks-done-btn')

        ev("localStorage.removeItem('vz_gemini_keys')")
        clip('blocked')
        f = run.go('/webapp/crear', 'crear.html')
        f.wait_for_selector('.app-keyban')
        if not f.is_visible('.app-keyban [data-k=studio]'):
            f.click('.app-keyban .kb-h')
        f.click('.app-keyban [data-k=studio]')
        page.wait_for_timeout(500)
        run.check('trang tạo bài: cùng một nút lấy key', kind() == 'keys' and ev('window.__opened')[-1] == STUDIO)
        back()
        page.wait_for_selector('#ksInput', timeout=8000)
        page.fill('#ksInput', KEY)
        page.click('[data-k=add]')
        page.wait_for_selector('.ks-got', timeout=10000)
        run.check('máy không cho đọc bộ nhớ tạm: vẫn dán tay được', saved() == [KEY])
        page.click('.ks-done-btn')
        page.wait_for_timeout(1500)
        run.close_app()

        ev("localStorage.removeItem('vz_gemini_keys')")
        ev("AppHost.openWebApp('/webapp/speaking')")
        f = page.query_selector('#waFrame').content_frame()
        f.wait_for_selector('.ex-warn', timeout=20000)
        if not f.is_visible('.ex-warn [data-guide]'):
            f.click('.ex-warn [data-fold]')
        f.click('.ex-warn [data-guide]')
        page.wait_for_selector('#g-key[open]')
        run.check('trang luyện nói: nút hướng dẫn mở đúng mục', ev("document.getElementById('webapp').hidden"))

        broken = []
        for lang in LANGS:
            ev('(l) => AppI18n.setLang(l)', lang)
            page.wait_for_timeout(250)
            ev("AppGuide('key')")
            page.wait_for_timeout(350)
            text = ev("document.getElementById('g-key').textContent")
            if ev('AppI18n.ui()') != lang or 'vz.guide' in text or 'Vozneli' not in text or ev(OVERFLOW):
                broken.append(lang)
            if lang == 'ar':
                run.shot('key-6-arabic')
        run.check('hướng dẫn đủ chữ, không tràn ở 17 ngôn ngữ', not broken, broken)
        run.check('không lỗi JavaScript', not run.errors, run.errors[:3])
        browser.close()
    srv.shutdown()
    print(f'E2E API key: {sum(run.results)}/{len(run.results)} đạt')
    sys.exit(0 if all(run.results) else 1)


if __name__ == '__main__':
    main()
