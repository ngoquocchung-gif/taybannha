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
K = lambda n: 'AIzaSyTEST' + str(n) * 30
BAD = 'AIzaSyBADKEY' + 'x' * 30


def route_models(route):
    key = (route.request.headers or {}).get('x-goog-api-key', '')
    if 'BADKEY' in key:
        return route.fulfill(status=400, content_type='application/json',
                             body=json.dumps({'error': {'code': 400, 'message': 'API key not valid. Please pass a valid API key.', 'status': 'INVALID_ARGUMENT',
                                                        'details': [{'reason': 'API_KEY_INVALID'}]}}))
    return e2e.route_google(route)


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route_models)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        page.wait_for_function('typeof window.__appHardwareBack === "function"', timeout=60000)
        e2e.wait_js(page, '!!(window.AppHost && AppHost.build)', 10000)

        kind = lambda: page.evaluate("document.getElementById('sheet').hidden ? '' : document.getElementById('sheetCard').dataset.kind")
        wa_open = lambda: page.evaluate("!document.getElementById('webapp').hidden")
        nkeys = lambda: page.evaluate("JSON.parse(localStorage.getItem('vz_gemini_keys') || '[]').length")
        msg = lambda: (page.inner_text('#sheetCard .ks-msg') if page.query_selector('#sheetCard .ks-msg') else '')

        def wait_msg(cls, timeout=15000):
            page.wait_for_selector(f'#sheetCard .ks-msg.{cls}', timeout=timeout)
            return msg()

        def settings():
            page.click('#tabbar [data-view="settings"]'); page.wait_for_selector('#vSettings:not([hidden]) #fKeys', timeout=10000)

        check('Banner chưa có key mặc định thu gọn, không che nội dung', not page.is_visible('#keyWarn [data-kb="enter"]')
              and page.evaluate("document.getElementById('keyWarn').offsetHeight") < 70)
        page.click('#keyWarn .kb-head'); page.wait_for_timeout(200)
        check('Bấm vào banner → mở rộng và nhớ lựa chọn', page.is_visible('#keyWarn [data-kb="enter"]') and page.evaluate("localStorage.getItem('vz_keyban_open')") == '1')
        for view, ban in (('home', '#keyWarn'), ('learn', '#learnKeyWarn'), ('tutor', '#tutorKeyWarn')):
            page.click(f'#tabbar [data-view="{view}"]'); page.wait_for_selector(f'#v{view.capitalize()}:not([hidden]) {ban}:not([hidden])', timeout=10000)
            check(f'Banner chưa có key ({view}): nút Nhập key, Mở Google AI Studio, Xem video; không còn các bước hướng dẫn',
                  [b.get_attribute('data-kb') for b in page.query_selector_all(f'{ban} [data-kb]')] == ['toggle', 'enter', 'studio', 'video']
                  and not page.query_selector(f'{ban} .kb-steps'), page.inner_text(ban).replace('\n', ' | '))
        page.click('#tabbar [data-view="home"]'); page.wait_for_selector('#keyWarn:not([hidden])', timeout=10000)
        page.click('#keyWarn [data-kb="enter"]'); page.wait_for_timeout(300)
        check('Nút "Nhập API key" mở popup chỉ có ô nhập, không có hướng dẫn dài', kind() == 'keys' and page.is_visible('#sheetCard #ksInput')
              and not page.query_selector('#sheetCard .ks-flow') and not page.query_selector('#sheetCard .ks-help'))
        page.click('#sheetCard .sh-x'); page.wait_for_timeout(300)
        page.evaluate("() => { window.__opened = []; window.__open = window.open; window.open = (u) => { window.__opened.push(String(u)); return null; }; }")
        page.click('#keyWarn [data-kb="studio"]'); page.wait_for_timeout(300)
        check('Nút "Mở Google AI Studio" mở đúng trang lấy key', page.evaluate('window.__opened') == ['https://aistudio.google.com/apikey'], str(page.evaluate('window.__opened')))
        page.evaluate('() => { window.open = window.__open; }')

        settings()
        page.click('#fKeys'); page.wait_for_timeout(300)
        check('Cá nhân → Quản lý API key mở bảng trượt của app (không mở khung WebApp)', kind() == 'keys' and not wa_open())
        check('Bảng có đầu bảng thống nhất (tiêu đề + nút ✕) và ô nhập key', page.is_visible('#sheetCard .sh-head .sh-x') and page.is_visible('#sheetCard #ksInput') and not page.query_selector('#sheetCard .ks-flow')
              and 'Chưa có API key' in page.inner_text('#sheetCard .sh-head h2'))
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_keys_empty.png'))
        page.fill('#ksInput', 'xin chào'); page.press('#ksInput', 'Enter')
        check('Dán chữ không phải key → báo "Chưa thấy API key"', 'Chưa thấy API key' in wait_msg('no') and nkeys() == 0)
        page.fill('#ksInput', BAD); page.press('#ksInput', 'Enter')
        m = wait_msg('no')
        check('Key bị Google từ chối (400) → không lưu, có lý do tiếng Việt', nkeys() == 0 and 'chưa được lưu' in m and 'không đúng' in m, m.replace('\n', ' ')[:90])
        page.fill('#ksInput', K(1)); page.press('#ksInput', 'Enter')
        m = wait_msg('ok')
        check('Key tốt → kiểm tra với Google rồi lưu', nkeys() == 1 and 'Đã nạp 1 key' in page.inner_text('#sheetCard .ks-bar') and 'Xong' in m)
        page.fill('#ksInput', K(1)); page.press('#ksInput', 'Enter')
        check('Dán lại key đã có → báo "đã có trong app"', 'đã có trong app' in wait_msg('ok') and nkeys() == 1)
        page.click('#sheetCard [data-k="del"]'); page.wait_for_timeout(150)
        check('Xóa key: hỏi xác nhận ngay trong bảng (không mở hộp thoại khác)', kind() == 'keys' and page.is_visible('#sheetCard [data-k="del-yes"]'))
        page.click('#sheetCard [data-k="del-yes"]'); page.wait_for_timeout(200)
        check('Xác nhận → key bị xóa', nkeys() == 0)
        page.fill('#ksInput', ' '.join([K(1), K(2), K(3)])); page.press('#ksInput', 'Enter')
        wait_msg('ok')
        check('Dán 3 key một lần → lưu đủ, ô nhập vẫn còn để thêm key', nkeys() == 3 and page.is_visible('#sheetCard .ks-form #ksInput'))
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_keys_full.png'))
        page.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(JSON.parse(localStorage.getItem('vz_gemini_keys')).concat(['" + K(4) + "'])))")
        page.click('#sheetCard [data-k="check"]')
        wait_msg('ok')
        check('Không giới hạn số key: key thứ 4 vẫn được dùng', 'Đã nạp 4 key' in page.inner_text('#sheetCard .ks-bar') and 'Key 4' in page.inner_text('#sheetCard .ks-list'))
        page.click('#sheetCard .ks-key:nth-child(4) [data-k="del"]'); page.click('#sheetCard [data-k="del-yes"]'); page.wait_for_timeout(150)
        r = page.evaluate('window.__appHardwareBack()')
        check('Nút Back của Android đóng bảng API key', r == 'sheet' and kind() == '')
        page.wait_for_timeout(300)
        check('Đóng bảng → mục Dịch vụ AI cập nhật "Đang dùng 3 API key"', 'Đang dùng 3 API key' in page.inner_text('#vSettings .ai-status'))

        page.click('#fPolicy')
        e2e.wait_js(page, "document.querySelectorAll('#pvBody h2').length >= 3", 10000)
        check('Chính sách quyền riêng tư hiện trong bảng trượt (không mở khung WebApp)', kind() == 'privacy' and not wa_open()
              and not page.query_selector('#pvBody script') and page.evaluate("[...document.querySelectorAll('#pvBody h1')].map((h) => h.textContent).join('|')") == '')
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_privacy.png'))
        page.click('#sheetCard .sh-x'); page.wait_for_timeout(200)
        check('Nút ✕ ở đầu bảng đóng bảng', kind() == '')

        page.click('#fV6Set')
        page.wait_for_selector('#v6sBody [data-v6="daily_goal"]', timeout=30000)
        check('Lộ trình 6000 từ mở bảng trượt (không tải trang 6000 từ)', kind() == 'v6set' and not wa_open())
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_v6.png'))
        page.click('#v6sBody [data-v6="daily_goal"][data-val="15"]'); page.wait_for_timeout(700)
        page.click('#v6sBody [data-v6="algorithm"][data-val="fsrs"]'); page.wait_for_timeout(700)
        page.click('#v6sBody [data-v6="rate"][data-val="1.25"]'); page.wait_for_timeout(300)
        page.click('#v6sBody [data-v6="accent"][data-val="uk"]'); page.wait_for_timeout(700)
        page.click('#sheetCard .sh-x'); page.wait_for_timeout(200)
        page.click('#fV6Set'); page.wait_for_selector('#v6sBody [data-v6="daily_goal"]', timeout=30000)
        on = lambda key: page.evaluate(f"(document.querySelector('#v6sBody [data-v6=\"{key}\"].on') || {{}}).dataset?.val")
        check('Mở lại: 15 từ/ngày, FSRS, giọng UK vẫn được chọn (đã lưu qua /api/v6/*)', on('daily_goal') == '15' and on('algorithm') == 'fsrs' and on('accent') == 'uk',
              f"{on('daily_goal')} {on('algorithm')} {on('accent')}")
        check('Tốc độ đọc 1.25× lưu đúng localStorage vz_v6_prefs của trang 6000 từ', page.evaluate("JSON.parse(localStorage.getItem('vz_v6_prefs')||'{}').rate") == 1.25 and on('rate') == '1.25')
        api = page.evaluate("""async () => { const r = await AppHost.apiFetch({ method: 'GET', url: '/api/v6/settings' });
          return JSON.parse(new TextDecoder().decode(r.body instanceof ArrayBuffer ? new Uint8Array(r.body) : r.body)); }""")
        check('Máy chủ trong app nhận đúng (daily_goal 15, accent uk) – trang 6000 từ sẽ đọc giá trị này', api['settings']['daily_goal'] == 15 and api['settings']['accent'] == 'uk')
        page.click('#v6sBody [data-v6go="remind"]'); page.wait_for_selector('#rmBody [data-t]', timeout=30000)
        check('Bảng 6000 từ → "Giờ nhận từ mới mỗi ngày" mở bảng chọn giờ', kind() == 'remind')
        page.click('#rmBody [data-t="21:30"]'); page.wait_for_selector('#rmBody .cfres.ok', timeout=15000)
        check('Chọn 21:30 → bật lịch và báo giờ gửi', '21:30' in page.inner_text('#rmBody .cfres.ok') and page.is_checked('#rmOn'))
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_remind.png'))
        page.click('#rmBody [data-sheet-close]'); page.wait_for_selector('#v6sBody [data-v6go="remind"]', timeout=30000)
        check('Đóng bảng giờ → quay về bảng 6000 từ, dòng giờ hiện "Đang bật · 21:30"', kind() == 'v6set' and 'Đang bật · 21:30' in page.inner_text('#v6sBody [data-v6go="remind"]'))
        page.click('#sheetCard .sh-x'); page.wait_for_timeout(300)
        check('Cá nhân: dòng "Giờ nhận từ mới mỗi ngày" hiện "Đang bật · 21:30"', 'Đang bật · 21:30' in page.inner_text('#fRemind'))
        plan = page.evaluate("Promise.resolve(AppHost.apiFetch({ method: 'GET', url: '/api/v6/settings' })).then((r) => JSON.parse(new TextDecoder().decode(new Uint8Array(r.body))).settings.push)")
        check('Lịch lưu ở bảng v6_push (giống lệnh /lichtu)', plan['enabled'] is True and plan['time'] == '21:30')
        page.click('#fRemind'); page.wait_for_selector('#rmOn', timeout=30000)
        page.click('#rmBody label[for="rmOn"]'); page.wait_for_selector('#rmBody .cfres.hint', timeout=15000)
        check('Tắt công tắc → tắt lịch', not page.is_checked('#rmOn') and 'tắt' in page.inner_text('#rmBody .cfres.hint'))
        page.evaluate('window.__appHardwareBack()'); page.wait_for_timeout(300)
        check('Back đóng bảng giờ mở từ Cá nhân (không mở bảng 6000 từ)', kind() == '' and 'Đang tắt' in page.inner_text('#fRemind'))

        def open_webapp(url):
            page.evaluate("""(u) => { const b = document.createElement('button'); b.dataset.webapp = u; b.innerHTML = '<b>x</b>';
              document.getElementById('vSettings').appendChild(b); b.click(); b.remove(); }""", url)
            page.wait_for_selector('#webapp:not([hidden])', timeout=10000)

        open_webapp('/webapp/grammar'); page.wait_for_timeout(1200)
        title = page.inner_text('#waTitle').strip()
        check('Thanh trên khung WebApp: ‹ (i-back) · tiêu đề · 🚩 (luôn hiện – CH Play) · ⋮, không còn nút ⟳', page.evaluate("document.querySelector('#waClose use').getAttribute('href')") == '#i-back'
              and page.is_visible('#waMore') and page.is_visible('#waReport') and not page.query_selector('#waReload'))
        check('Tiêu đề không còn emoji đầu (giống tiêu đề app)', title == 'Ngữ pháp A1 → C2', title)
        page.screenshot(path=str(e2e.SHOTS / 'webapp_bar.png'))
        page.click('#waMore'); page.wait_for_timeout(200)
        rows = page.evaluate("[...document.querySelectorAll('#sheetCard [data-wa]')].map((x) => x.dataset.wa)")
        check('⋮ mở bảng Tùy chọn: Tải lại · Báo cáo nội dung AI · Đóng trang (nằm trên trang)', kind() == 'wa-more' and rows == ['reload', 'report', 'close'] and wa_open(), str(rows))
        page.click('#sheetCard [data-wa="close"]'); page.wait_for_timeout(400)
        check('Tùy chọn → Đóng trang', not wa_open() and kind() == '')
        open_webapp('/webapp/grammar'); page.wait_for_timeout(1000)
        page.evaluate("document.getElementById('waFrame').contentWindow.location.hash = '#/review'"); page.wait_for_timeout(500)
        page.click('#waClose'); page.wait_for_timeout(500)
        step = wa_open() and page.evaluate("document.getElementById('waFrame').contentWindow.location.hash") in ('', '#/')
        page.click('#waClose'); page.wait_for_timeout(500)
        check('Nút ‹ trên thanh: màn con → danh sách Ngữ pháp → về lại màn của app', step and not wa_open() and page.is_visible('#vSettings'))

        page.evaluate("localStorage.setItem('vz_gemini_keys', '[]')")
        page.evaluate("AppPro.devGrant(1)")
        open_webapp('/webapp/exam')
        end = time.time() + 20
        fr = None
        while time.time() < end:
            el = page.query_selector('#waFrame'); fr = el.content_frame() if el else None
            try:
                if fr and fr.query_selector('.app-keyban [data-k="enter"]'):
                    break
            except Exception:
                pass
            page.wait_for_timeout(200)
        fr.click('.app-keyban [data-k="enter"]'); page.wait_for_timeout(300)
        check('Luyện thi chưa có key: "Nhập API key" mở bảng API key của app trên trang (không rời trang)',
              kind() == 'keys' and wa_open() and '/exam' in fr.url and 'Luyện thi' in page.inner_text('#sheetCard .ks-from'))
        page.fill('#ksInput', K(5)); page.press('#ksInput', 'Enter'); wait_msg('ok')
        check('Nạp key xong nút chính đổi thành "Quay lại Luyện thi"', 'Quay lại Luyện thi' in page.inner_text('#sheetCard .ks-done-btn'))
        page.click('#sheetCard .ks-done-btn'); page.wait_for_timeout(2500)
        el = page.query_selector('#waFrame'); fr = el.content_frame()
        has_ban = fr.evaluate("!!document.querySelector('.app-keyban:not(.ok)')")
        check('Đóng bảng → trang Luyện thi tải lại, hết banner "Chưa có API key"', wa_open() and '/exam' in fr.url and not has_ban)
        page.click('#waClose'); page.wait_for_timeout(400)

        theme = lambda: page.evaluate("document.documentElement.dataset.theme")
        ftheme = lambda: page.query_selector('#waFrame').content_frame().evaluate("document.documentElement.dataset.theme")
        settings()
        check('Cá nhân có mục Giao diện → "Chế độ sáng / tối" (mặc định Tự động theo máy)', page.is_visible('#fTheme') and 'Tự động' in page.inner_text('#fTheme') and theme() == 'light')
        page.click('#fTheme'); page.wait_for_timeout(300)
        check('Bảng chọn chế độ màu: 3 lựa chọn, đang chọn Tự động', kind() == 'theme' and len(page.query_selector_all('#sheetCard [data-theme-opt]')) == 3
              and page.evaluate("document.querySelector('#sheetCard .th-opt.on').dataset.themeOpt") == 'auto')
        page.click('#sheetCard [data-theme-opt="dark"]'); page.wait_for_timeout(300)
        check('Chọn Tối → cả app đổi ngay sang tối và lưu lựa chọn', theme() == 'dark' and page.evaluate("localStorage.getItem('vz_theme')") == '"dark"')
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'sheet_theme_dark.png'))
        page.click('#sheetCard [data-sheet-close]'); page.wait_for_timeout(300)
        check('Dòng ở Cá nhân hiện "Tối"', 'Tối' in page.inner_text('#fTheme'))
        open_webapp('/webapp/vip?teacher=1'); page.wait_for_timeout(2500)
        check('Gặp giáo viên mở theo chế độ tối của app', ftheme() == 'dark')
        page.evaluate("AppHost.setTheme('light')"); page.wait_for_timeout(500)
        bg = page.query_selector('#waFrame').content_frame().evaluate("getComputedStyle(document.body).backgroundColor")
        check('Đổi sang Sáng khi đang mở trang → trang đổi ngay (không tải lại), nền sáng', theme() == 'light' and ftheme() == 'light' and bg == 'rgb(245, 246, 251)', bg)
        page.click('#waClose'); page.wait_for_timeout(300)
        open_webapp('/webapp/tu6000/'); page.wait_for_timeout(3500)
        fr = page.query_selector('#waFrame').content_frame()
        fr.evaluate("AppWebView.theme.set('dark')"); page.wait_for_timeout(500)
        check('Trang 6000 từ đổi chế độ màu → CẢ app đổi theo', theme() == 'dark' and ftheme() == 'dark' and page.evaluate("localStorage.getItem('vz_theme')") == '"dark"')
        fr.evaluate("location.hash = '#/palace'"); page.wait_for_timeout(1200)
        fr.click("button:has-text('Tự tạo')"); page.wait_for_timeout(500)
        rad = fr.evaluate("(() => { const m = document.querySelector('.modal'); if (!m) return ''; const r = m.getBoundingClientRect(); return getComputedStyle(m).borderTopLeftRadius + '|' + Math.round(window.innerHeight - r.bottom); })()")
        check('6000 từ: hộp nhập tên là bảng trượt sát đáy (bo góc trên 28px), không còn prompt() của trình duyệt', rad.startswith('28px|0'), rad)
        fr.fill('.modal input', 'Quê nội'); fr.click('.modal button[type="submit"]'); page.wait_for_timeout(900)
        fr.evaluate("location.hash = '#/palace'"); page.wait_for_timeout(900)
        fr.click("button.btn.sm:has-text('🗑')"); page.wait_for_timeout(400)
        check('Xóa không gian: hỏi bằng bảng trượt của app (nằm trên trang), không phải confirm()', not page.is_hidden('#sheet') and 'Quê nội' in page.inner_text('#sheetCard'))
        page.click('#sheetCard [data-dlg="1"]'); page.wait_for_timeout(800)
        check('Bấm OK → đã xóa', 'Quê nội' not in fr.inner_text('body'))
        page.click('#waClose'); page.wait_for_timeout(300)
        page.evaluate("AppTheme.set('auto')"); page.emulate_media(color_scheme='dark'); page.wait_for_timeout(300)
        check('Tự động: điện thoại chuyển tối → app tự tối', theme() == 'dark')
        page.emulate_media(color_scheme='light'); page.wait_for_timeout(300)
        check('Tự động: điện thoại chuyển sáng → app tự sáng', theme() == 'light')

        bad = [e for e in errs if 'favicon' not in e and 'status of 400' not in e]
        check('Không lỗi JS/CSP', not bad, '; '.join(bad)[:400])
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} kiểm tra đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
