import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e

APP = Path(__file__).resolve().parent.parent
SHOTS = e2e.SHOTS
passed = failed = 0


def check(name, ok, extra=''):
    global passed, failed
    if ok:
        passed += 1
    else:
        failed += 1
    print(('  ✓ ' if ok else '  ✗ ') + name + (f'  → {extra}' if not ok and extra != '' else ''))


def cat(code):
    return json.loads((APP / 'bot' / 'i18n' / code / 'app.json').read_text(encoding='utf-8'))


STATE = "() => ({ lang: AppI18n.lang(), ui: AppI18n.ui(), support: AppI18n.support(), native: AppI18n.native(), html: document.documentElement.lang, saved: JSON.parse(localStorage.getItem('vz_lang') || 'null') })"


def same(st, code):
    return st['lang'] == st['ui'] == st['support'] == st['native'] == st['html'] == code and st['saved'] == {'lang': code, 'v': 2, 'seen': 1}


def open_look(page):
    page.click('#tabbar [data-view=settings]')
    page.wait_for_selector('#setTabs [data-slide=sLook]', timeout=10000)
    page.click('#setTabs [data-slide=sLook]')
    page.wait_for_timeout(700)


def new_page(browser, locale, errs, init=None):
    ctx = browser.new_context(viewport={'width': 390, 'height': 844}, locale=locale)
    if init:
        ctx.add_init_script(init)
    page = ctx.new_page()
    page.on('pageerror', lambda e: errs.append(str(e)))
    page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
    return ctx, page


def main():
    srv = e2e.serve()
    errs = []
    with sync_playwright() as pw:
        browser = pw.chromium.launch()
        vi, en, ja = cat('vi'), cat('en'), cat('ja')

        ctx, page = new_page(browser, 'en-US', errs)
        page.wait_for_selector('#lgGo', timeout=120000)
        head = page.inner_text('#sheetCard h2')
        check('Lần đầu mở app: hỏi "Choose your language", chưa chọn thì chưa bấm tiếp được', head == en['app.lang.first_title'] and page.is_disabled('#lgGo'), head)
        page.click('#sheetCard [data-lg="vi"]')
        e2e.wait_js(page, "document.querySelector('#sheetCard h2').textContent === %s" % json.dumps(vi['app.lang.first_title']))
        page.screenshot(path=str(SHOTS / 'lang_first.png'))
        page.click('#lgGo')
        page.wait_for_selector('#oName')
        check('Màn chào ghi "Ngôn ngữ sử dụng: Tiếng Việt"', 'Ngôn ngữ sử dụng' in page.inner_text('#oLang') and 'Tiếng Việt' in page.inner_text('#oLang'), page.inner_text('#oLang'))
        page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])')
        page.wait_for_timeout(2500)
        st = page.evaluate(STATE)
        check('Chọn Tiếng Việt lúc cài → giao diện, giải thích, nội dung đều Tiếng Việt', same(st, 'vi'), json.dumps(st))

        open_look(page)
        rows = page.eval_on_selector_all('#sLook .set-row', 'els => els.map(e => e.id)')
        text = page.inner_text('#sLook')
        check('Cá nhân → Giao diện: chỉ một mục ngôn ngữ "Ngôn ngữ sử dụng" + chế độ sáng/tối', rows == ['fLang', 'fTheme'] and 'Ngôn ngữ sử dụng' in text and 'Tiếng Việt' in text, f'{rows} {text!r}')
        page.screenshot(path=str(SHOTS / 'lang_settings.png'))
        page.click('#fLang')
        page.wait_for_selector('#sheetCard[data-kind=lang] .lg-list')
        body = page.inner_text('#sheetCard')
        check('Bấm vào là mở thẳng danh sách, không còn Ngôn ngữ ứng dụng / giải thích / mẹ đẻ',
              page.query_selector('#lgUi, #lgSupport, #lgNative, #lgReset') is None and not any(w in body for w in ('Ngôn ngữ ứng dụng', 'Ngôn ngữ giải thích', 'mẹ đẻ')))
        codes = page.eval_on_selector_all('#sheetCard [data-lg]', 'els => els.map(e => e.dataset.lg)')
        on = page.eval_on_selector_all('#sheetCard [data-lg][aria-checked=true]', 'els => els.map(e => e.dataset.lg)')
        check('Danh sách đủ 40 ngôn ngữ không trùng, đang dùng (vi) đứng đầu và được đánh dấu, kế đến ngôn ngữ của máy (en)', len(codes) == len(set(codes)) == 40 and codes[:2] == ['vi', 'en'] and on == ['vi'], f'{len(codes)} {codes[:3]} {on}')
        page.wait_for_timeout(500)
        page.screenshot(path=str(SHOTS / 'lang_sheet.png'))
        page.fill('#lgQ', 'nhat')
        page.wait_for_timeout(200)
        vis = page.eval_on_selector_all('#sheetCard [data-lg]', 'els => els.filter(e => !e.hidden).map(e => e.dataset.lg)')
        check('Tìm "nhat" → chỉ còn Tiếng Nhật', vis == ['ja'], str(vis))
        page.fill('#lgQ', 'zzzz')
        page.wait_for_timeout(200)
        check('Tìm không thấy → báo không có ngôn ngữ phù hợp', page.is_visible('.lg-empty'))
        page.fill('#lgQ', '')
        page.evaluate('window.__appHardwareBack()')
        page.wait_for_timeout(300)
        check('Nút Back đóng bảng, không đổi ngôn ngữ', page.is_hidden('#sheet') and same(page.evaluate(STATE), 'vi'))

        page.click('#tabbar [data-view=tutor]')
        check('Ngôn ngữ sử dụng Tiếng Việt → có thẻ Luyện thi THPT', page.query_selector('[data-thpt-card]') is not None)
        open_look(page)
        page.click('#fLang')
        page.wait_for_selector('#sheetCard [data-lg="ja"]')
        page.click('#sheetCard [data-lg="ja"]')
        page.wait_for_timeout(1800)
        st = page.evaluate(STATE)
        check('Đổi sang 日本語 → cả ba cùng Tiếng Nhật, lưu một giá trị, bảng tự đóng', same(st, 'ja') and page.is_hidden('#sheet'), json.dumps(st))
        check('Màn Cá nhân vẽ lại bằng tiếng Nhật, vẫn ở trang Giao diện', ja['app.lang.title'] in page.inner_text('#fLang') and '日本語' in page.inner_text('#fLang') and page.get_attribute('#setTabs [data-slide=sLook]', 'aria-selected') == 'true', page.inner_text('#fLang'))
        page.click('#setTabs [data-slide=sProfile]')
        page.wait_for_timeout(500)
        check('Mức hỗ trợ của giáo viên ghi theo ngôn ngữ sử dụng (日本語)', '日本語' in page.inner_text('#pfSupport'), page.inner_text('#pfSupport'))
        page.click('#tabbar [data-view=tutor]')
        page.wait_for_timeout(300)
        check('Đổi sang ngôn ngữ khác → thẻ THPT bị gỡ', page.query_selector('[data-thpt-card]') is None)

        page.evaluate("AppHost.openWebApp('/webapp/quiz', 'Quiz')")
        frame = None
        for _ in range(40):
            frame = next((f for f in page.frames if 'quiz' in f.url), None)
            if frame and frame.evaluate('!!window.AppI18n && !!document.body && document.body.innerText.length > 40'):
                break
            page.wait_for_timeout(250)
        info = frame.evaluate("() => ({ ui: AppI18n.ui(), support: AppI18n.support(), html: document.documentElement.lang })") if frame else {}
        check('Trang WebApp (Kiểm tra) dùng cùng ngôn ngữ', info == {'ui': 'ja', 'support': 'ja', 'html': 'ja'}, str(info))
        page.evaluate('window.__appHardwareBack()')

        page.wait_for_timeout(1500)
        page.reload()
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        page.wait_for_timeout(2500)
        check('Mở lại app → vẫn Tiếng Nhật, không hỏi lại', same(page.evaluate(STATE), 'ja') and page.query_selector('#lgGo') is None)

        for code in ('ar', 'de', 'nl'):
            open_look(page)
            page.click('#fLang')
            page.wait_for_selector(f'#sheetCard [data-lg="{code}"]')
            page.click(f'#sheetCard [data-lg="{code}"]')
            page.wait_for_timeout(1500)
            open_look(page)
            page.click('#fLang')
            page.wait_for_selector('#sheetCard .lg-list')
            over = page.evaluate("() => { const c = document.getElementById('sheetCard'); return [c.scrollWidth - c.clientWidth, document.documentElement.scrollWidth - document.documentElement.clientWidth]; }")
            st = page.evaluate(STATE)
            check(f'{code}: đổi ngôn ngữ, bảng không tràn ngang', same(st, code) and max(over) <= 1, f'{over} {json.dumps(st)}')
            page.wait_for_timeout(500)
            page.screenshot(path=str(SHOTS / f'lang_sheet_{code}.png'))
            page.evaluate('window.__appHardwareBack()')
        ctx.close()

        old = {'ui': 'vi', 'support': 'en', 'native': 'vi', 'v': 1, 'seen': 1}
        init = "if (!localStorage.getItem('__t')) { localStorage.setItem('__t', '1'); localStorage.setItem('vz_onboarded', 'true'); localStorage.setItem('vz_lang', %s); }" % json.dumps(json.dumps(old))
        ctx, page = new_page(browser, 'en-US', errs, init)
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        page.wait_for_timeout(3000)
        st = page.evaluate(STATE)
        check('Người dùng cũ (giao diện vi, giải thích en) → tự gộp thành Tiếng Việt, không hiện hộp hỏi', same(st, 'vi') and page.is_hidden('#sheet'), json.dumps(st))
        ctx.close()

        ctx, page = new_page(browser, 'fr-FR', errs, "if (!localStorage.getItem('__t')) { localStorage.setItem('__t', '1'); localStorage.setItem('vz_onboarded', 'true'); }")
        page.wait_for_selector('#lgMore', timeout=120000)
        page.click('#lgMore')
        page.wait_for_selector('#sheetCard [data-lg="vi"]')
        page.click('#sheetCard [data-lg="vi"]')
        page.wait_for_timeout(1500)
        check('Hộp báo nâng cấp → "Chọn ngôn ngữ khác" → Tiếng Việt cho toàn app', same(page.evaluate(STATE), 'vi') and page.is_hidden('#sheet'), json.dumps(page.evaluate(STATE)))
        ctx.close()
        check('Không có lỗi JS', not errs, ' | '.join(errs)[:400])
        browser.close()
    srv.shutdown()
    print(f'\n{passed} passed, {failed} failed')
    sys.exit(1 if failed else 0)


if __name__ == '__main__':
    main()
