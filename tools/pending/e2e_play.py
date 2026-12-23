#!/usr/bin/env python3
import sys, re, json
from pathlib import Path
from urllib.parse import parse_qs
sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e, e2e_lesson
from playwright.sync_api import sync_playwright

results = []


def check(ok, msg):
    results.append(bool(ok)); print(('✅' if ok else '❌'), msg)


def main():
    e2e.PORT = 8773
    e2e.serve()
    cfg = json.loads((e2e.WWW if hasattr(e2e, 'WWW') else Path(__file__).resolve().parent.parent / 'www').joinpath('app.config.json').read_text())
    check(cfg.get('reportForm'), f'app.config.json có Google Form nhận báo cáo: {cfg}')
    posts, fail = [], {'on': False}

    def form_route(route):
        if fail['on']:
            return route.abort()
        posts.append(route.request.post_data or '')
        route.fulfill(status=200, body='ok')

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e_lesson.route)
        ctx.route(re.compile(r'https://docs\.google\.com/forms/.*'), form_route)
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000); page.wait_for_timeout(1500)

        page.evaluate("(u)=>window.AppHost.openWebApp(u)", '/webapp/taobai')
        page.wait_for_timeout(3500)
        check(page.is_visible('#waReport'), 'Màn WebApp có nút 🚩 Báo cáo nội dung AI')
        page.click('#waReport'); page.wait_for_selector('.rep', timeout=5000)
        check(page.is_visible('#repSend') and page.locator('.rep-reasons input').count() == 5, 'Hộp báo cáo mở ngay trong app, có 5 lý do')
        page.locator('.rep-reasons input[value=offensive]').check()
        page.fill('#repNote', 'Thử báo cáo AIzaSyLEAKED_KEY_1234567890')
        page.click('#repSend'); page.wait_for_timeout(1500)
        body = parse_qs(posts[-1]).get('entry.' + cfg['reportForm']['entry'].split('.')[-1], [''])[0] if posts else ''
        check(posts and 'Xúc phạm' in body and 'Tạo bài' in body, 'Báo cáo được gửi vào Google Form (có lý do + tên màn)')
        check('AIzaSy' not in posts[-1] if posts else False, 'Báo cáo không chứa API key (đã che)')
        check(page.evaluate("JSON.parse(localStorage.getItem('vz_reports'))[0].sent") is True, 'Báo cáo lưu trên máy, đánh dấu đã gửi')
        page.click('#waClose'); page.wait_for_timeout(500)

        fail['on'] = True
        page.click('nav [data-view=settings]'); page.wait_for_timeout(600)
        check(page.is_visible('#fReport') and page.is_visible('#fPolicy'), 'Cài đặt có mục An toàn & quyền riêng tư (🚩 + chính sách)')
        page.click('#fReport'); page.wait_for_selector('.rep'); page.click('#repSend'); page.wait_for_timeout(1500)
        unsent = page.evaluate("JSON.parse(localStorage.getItem('vz_reports')).filter(r=>!r.sent).length")
        check(unsent == 1 and page.is_visible('#repMail'), 'Mất mạng: báo cáo vẫn được lưu, có nút gửi qua email')
        page.click('#repOk')
        fail['on'] = False; n = len(posts)
        page.evaluate("window.__report.retry()"); page.wait_for_timeout(1500)
        check(len(posts) == n + 1 and page.evaluate("JSON.parse(localStorage.getItem('vz_reports')).every(r=>r.sent)"), 'Có mạng lại: báo cáo được gửi bù')

        page.click('#fPolicy')
        e2e.wait_js(page, "document.querySelectorAll('#pvBody h2').length >= 3", 10000)
        txt = page.inner_text('#sheetCard')
        check('Chính sách quyền riêng tư' in txt and cfg.get('reportEmail', '@') in txt and '__' not in txt and '[EMAIL' not in txt, 'Chính sách mở trong app (bảng trượt), có email liên hệ, không còn chỗ trống')
        check(page.is_hidden('#webapp'), 'Chính sách không mở khung WebApp (không có 🚩)')
        page.wait_for_timeout(400); page.screenshot(path=str(e2e.SHOTS / 'play_privacy.png'))
        page.click('#sheetCard .sh-x')

        check(not errs, f'Không có lỗi JS ({errs[:2]})')
        b.close()
    print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
