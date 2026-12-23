#!/usr/bin/env python3
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright


def main():
    srv = e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, permissions=['microphone'], locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.add_init_script("window.__ADS_MOCK__ = true; window.__ADS_CFG__ = {bannerDelaySec: 0, firstInterstitialAfterSec: 0, interstitialMinGapSec: 60};")
        p = ctx.new_page()
        p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        p.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(p)
        p.fill('#oName', 'Chung'); p.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); p.click('#oGo')
        p.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        p.wait_for_timeout(1500)
        log = lambda: p.evaluate('window.__adsLog || []')
        pad = lambda: p.evaluate("getComputedStyle(document.body).paddingBottom")
        mock = lambda kind: p.locator(f'.mock-ad[data-kind="{kind}"]')

        check('Xin đồng ý (UMP) rồi mới khởi tạo AdMob', any(x.startswith('init:') for x in log()), str(log()[:2]))
        check('Banner hiện dưới khung chat, khung chat được đẩy lên', mock('banner').is_visible() and pad().startswith('56'), pad())
        p.evaluate("window.AppNav.show('lesson')"); p.evaluate('window.__answer.show()'); p.click('#input'); p.wait_for_timeout(300)
        check('Ẩn banner khi đang gõ phím', not mock('banner').is_visible())
        p.click('.appbar-title'); p.wait_for_timeout(600)
        check('Hiện lại banner khi thôi gõ', mock('banner').is_visible())

        p.evaluate("window.AppNav.show('lesson')"); p.evaluate('window.__answer.show()'); p.fill('#input', '/listening'); p.click('#btnSend')
        p.locator('#screen button', has_text='Bài nghe mới').last.click()
        p.wait_for_selector('text=At the bakery', timeout=90000)
        p.locator('#screen button', has_text='Bắt đầu câu hỏi').last.click()
        for i in range(4):
            p.wait_for_selector(f'text=CÂU {i + 1}/4', timeout=30000)
            p.locator('#screen .choice').first.click()
            p.wait_for_timeout(700)
        p.wait_for_selector('text=HOÀN THÀNH BÀI NGHE', timeout=30000)
        check('Không có quảng cáo toàn màn hình khi đang trả lời câu hỏi', 'interstitial:show' not in log())
        check('Đang xem kết quả: chưa hiện quảng cáo (cho người học đọc nhận xét)', not mock('interstitial').count())
        p.locator('#screen button', has_text='Thống kê nghe').last.click()
        p.wait_for_selector('.mock-ad[data-kind="interstitial"]', timeout=10000)
        check('Bấm chuyển sang việc tiếp theo → quảng cáo xen kẽ hiện ở điểm dừng', True)
        check('Banner ẩn trong lúc quảng cáo toàn màn hình', not mock('banner').is_visible())
        mock('interstitial').click()
        p.wait_for_selector('text=THỐNG KÊ LUYỆN NGHE', timeout=30000)
        check('Đóng quảng cáo → hành động người học bấm vẫn được thực hiện', True)

        p.evaluate("window.AppNav.show('lesson')"); p.evaluate('window.__answer.show()'); p.fill('#input', '/writing'); p.click('#btnSend')
        p.locator('#screen button', has_text='Email').last.click()
        p.wait_for_selector('text=Writing task', timeout=60000)
        p.evaluate("window.AppNav.show('lesson')"); p.evaluate('window.__answer.show()'); p.fill('#input', 'Hi Tom, I want invite you to dinner on Saturday at my house.'); p.click('#btnSend')
        p.wait_for_selector('text=KẾT QUẢ BÀI VIẾT', timeout=60000)
        p.locator('#screen button', has_text='Thống kê').last.click()
        p.wait_for_timeout(1500)
        check('Giới hạn khoảng cách: không hiện 2 quảng cáo xen kẽ liền nhau', log().count('interstitial:show') == 1)

        p.evaluate("AppHost.openWebApp('https://localhost/webapp/tu6000/')"); p.wait_for_timeout(1500)
        check('Mở WebApp (Mindmap/Live/Phiên dịch): ẩn banner', not mock('banner').is_visible())
        p.click('#waClose'); p.wait_for_timeout(800)
        check('Đóng WebApp: banner trở lại', mock('banner').is_visible())

        p.click('#tabbar [data-view=settings]'); p.wait_for_timeout(500)
        check('Cá nhân → Quảng cáo: không còn nút xem video để tắt quảng cáo 2 giờ', p.locator('#fAdFree').count() == 0 and not p.evaluate("typeof Ads.watchForAdFree === 'function'"))
        check('Cá nhân → Quảng cáo: giải thích video thưởng đổi lấy 1 buổi Gặp giáo viên / Hội thoại Live', 'Hội thoại Live' in p.inner_text('#settingsBody'))
        check('Người dùng FREE không còn trạng thái miễn quảng cáo theo giờ', p.evaluate("Ads.adFree() === false && localStorage.getItem('vz_ads_free_until') === null"))
        p.screenshot(path=str(e2e.SHOTS / '07_ads.png'))
        b.close()
    srv.shutdown()
    print(f'\n{sum(results)}/{len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
