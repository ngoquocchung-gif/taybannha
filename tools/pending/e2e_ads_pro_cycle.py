#!/usr/bin/env python3
import re
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

INIT = """
window.__ADS_MOCK__ = true;
window.__ADS_CFG__ = {bannerDelaySec: 0, firstInterstitialAfterSec: 0, interstitialMinGapSec: 60};
window.__nat = [];
window.capacitorStripe = {NativeAdFeed: {create: async (o) => {
  __nat.push('create'); const L = {};
  return {
    addListener: (n, f) => { L[n] = f; },
    attach: (k, el) => { __nat.push('attach'); setTimeout(() => L.nativeAdLoaded && L.nativeAdLoaded({}), 40); },
    detach() {}, pause: async () => { __nat.push('pause'); }, resume: () => { __nat.push('resume'); },
    destroy: async () => { __nat.push('destroy'); },
  };
}}};
"""


def main():
    srv = e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail if not ok else '')

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.add_init_script(INIT)
        p = ctx.new_page()
        errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        p.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(p)
        p.fill('#oName', 'Chung'); p.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); p.click('#oGo')
        p.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        e2e.wait_js(p, 'window.Ads && Ads.ready', 30000)

        log = lambda: p.evaluate('window.__adsLog || []')
        nat = lambda: p.evaluate('window.__nat')
        ev = lambda js: p.evaluate(js)
        banner = lambda: p.locator('.mock-ad[data-kind="banner"]')
        banner_on = lambda: banner().count() > 0 and banner().first.is_visible()
        view = lambda v: (p.click(f'nav [data-view={v}]'), p.wait_for_timeout(400))

        ev("(async()=>{ Ads.native = true; await Ads.startNative(true); await new Promise(r=>setTimeout(r,250)); })()")
        check('FREE: quảng cáo gốc trên Trang chủ được tạo', nat().count('create') == 1 and p.locator('#nativeSlot').is_visible(), str(nat()))
        check('FREE: Trang chủ có quảng cáo gốc → không hiện banner cùng lúc', not banner_on())
        view('settings')
        check('FREE: sang tab khác → banner hiện, quảng cáo gốc tạm dừng', banner_on() and 'pause' in nat())
        ev("Ads.prepareAppOpen()"); p.wait_for_timeout(200)
        check('FREE: chuẩn bị xen kẽ + mở app', 'interstitial:prepare' in log() and 'appopen:load' in log())

        ev("AppPro.devGrant(30)"); p.wait_for_timeout(400)
        check('FREE → PRO: Ads.premium = true, lưu vz_ads_premium', ev("Ads.premium && localStorage.getItem('vz_ads_premium') === 'true'"))
        check('PRO: banner bị xóa hẳn (removeBanner)', banner().count() == 0)
        check('PRO: quảng cáo gốc bị hủy, ô ẩn', 'destroy' in nat() and p.locator('#nativeSlot').is_hidden())
        check('PRO: không có xen kẽ ở điểm dừng', ev("(async()=>{ Ads.markBreak('quiz'); return await Ads.beforeAction('nav'); })()") is False)
        check('PRO: không có quảng cáo mở app', ev("(()=>{ localStorage.setItem('ads_sessions','5'); return Ads.appOpenOk(3600e3); })()") is False)

        n_show = log().count('banner:show'); n_create = nat().count('create'); mark = len(log())
        ev("AppPro.devGrant(3/86400)")
        p.wait_for_timeout(5200)
        check('PRO hết hạn khi app đang mở → Ads.premium = false (không cần mở lại app)', ev("!AppPro.isPro() && !Ads.premium && localStorage.getItem('vz_ads_premium') === 'false'"))
        check('Banner hiện lại bằng showBanner (không resumeBanner trên banner đã xóa)', banner_on() and log().count('banner:show') == n_show + 1 and 'banner:resume' not in log()[mark:], str(log()[mark:]))
        check('Quảng cáo gốc được tạo lại (1 instance mới)', nat().count('create') == n_create + 1, str(nat()))
        view('home')
        check('Về Trang chủ: quảng cáo gốc hiện, banner nhường chỗ', p.locator('#nativeSlot').is_visible() and not banner_on())
        view('settings')
        ev("Ads.markBreak('quiz'); window.__ia = Ads.beforeAction('nav'); true")
        p.wait_for_selector('.mock-ad[data-kind="interstitial"]', timeout=5000)
        p.locator('.mock-ad[data-kind="interstitial"]').click(); p.wait_for_timeout(500)
        check('Xen kẽ hoạt động lại tại điểm dừng', ev('window.__ia') is True)
        check('Đóng xen kẽ → banner khôi phục', banner_on())
        away = "(async()=>{ Ads.prepareAppOpen(); await new Promise(r=>setTimeout(r,150)); Ads._onAppState(false); Ads.awayAt = Date.now() - 660e3; Ads._onAppState(true); await new Promise(r=>setTimeout(r,400)); })()"
        before = log().count('appopen:show'); ev(away)
        check('Bộ giới hạn toàn màn hình chung: vừa xem xen kẽ → không hiện mở app', log().count('appopen:show') == before)
        ev("localStorage.setItem('vz_ads_last_inter','0'); localStorage.setItem('vz_ads_last_fs_end','0'); Ads.lastFullscreenEnd = 0; localStorage.removeItem('ads_appopen_day')")
        ev(away)
        check('Mở app hoạt động lại khi đủ điều kiện', log().count('appopen:show') == before + 1)
        p.locator('.mock-ad[data-kind="appopen"]').click(); p.wait_for_timeout(400)
        ev(away)
        check('Mở app tối đa 1 lần/ngày', log().count('appopen:show') == before + 1)
        ev("Ads.rewardReady = false; Ads.prepareReward()"); p.wait_for_timeout(200)
        r = ev("(async()=>{ const pr = Ads.showRewarded('voice'); await new Promise(r=>setTimeout(r,200)); document.querySelector('.mock-ad[data-kind=rewarded]').click(); const x = await pr; return x.status === 'rewarded' && AppPro.tickets.grant('voice', x.token); })()")
        p.wait_for_timeout(500)
        check('Video thưởng vẫn hoạt động sau FREE → PRO → FREE: nhận 1 buổi Hội thoại Live, banner khôi phục', r is True and ev("AppPro.tickets.available('voice')") == 1 and banner_on())
        check('Video thưởng không còn tắt quảng cáo theo giờ', ev("Ads.adFree() === false && localStorage.getItem('vz_ads_free_until') === null"))

        ev("AppPro.devGrant(30)"); p.wait_for_timeout(400)
        check('FREE → PRO lần 2: quảng cáo tắt lại', ev('Ads.premium') and banner().count() == 0 and p.locator('#nativeSlot').is_hidden())
        inits = sum(1 for x in log() if x.startswith('init:'))
        check('Cả chu kỳ FREE → PRO → FREE → PRO: AdMob chỉ khởi tạo 1 lần, không trùng listener', inits == 1 and ev("document.querySelectorAll('.mock-ad[data-kind=banner]').length") == 0, str(inits))

        ev("AppPro.devGrant(null)"); p.wait_for_timeout(2500)
        ev("document.dispatchEvent(new Event('visibilitychange'))"); p.wait_for_timeout(300)
        check('PRO không có ngày hết hạn: không bật lại quảng cáo khi còn hiệu lực', ev('AppPro.isPro() && !AppPro.status().expires && Ads.premium') and banner().count() == 0)

        ev("AppPro.devGrant(3/86400)")
        p.wait_for_timeout(5500)
        check('PRO hết hạn → quảng cáo bật lại ngay (không còn thời gian miễn quảng cáo theo giờ)', ev('!Ads.premium && !Ads.adFree()') and banner_on())

        ev("localStorage.setItem('vz_pro_state_v1', JSON.stringify({active:true, plan:'dev', expires: Date.now() - 60000, source:'dev', checkedAt: Date.now() - 3600e3})); localStorage.setItem('vz_ads_premium','true')")
        p.reload()
        p.wait_for_selector('#vHome:not([hidden])', timeout=120000)
        e2e.wait_js(p, 'window.Ads && Ads.started', 60000)
        p.wait_for_timeout(1500)
        check('vz_ads_premium=true từ phiên trước nhưng PRO đã hết hạn trước khi mở app → AdMob vẫn khởi tạo', ev('Ads.ready && !Ads.premium') and any(x.startswith('init:') for x in log()))
        view('settings')
        check('… và banner thực sự hiện', banner_on())
        ev("(async()=>{ Ads.native = true; Ads.activate(); await new Promise(r=>setTimeout(r,300)); })()"); view('home')
        check('… và quảng cáo gốc được tạo trên Trang chủ', 'create' in nat() and p.locator('#nativeSlot').is_visible())

        ev("localStorage.setItem('vz_pro_state_v1', JSON.stringify({active:true, plan:'dev', expires: Date.now() + 30*86400e3, source:'dev', checkedAt: Date.now()})); localStorage.setItem('vz_ads_premium','false')")
        p.reload()
        p.wait_for_selector('#vHome:not([hidden])', timeout=120000)
        e2e.wait_js(p, 'window.Ads && Ads.started', 60000)
        p.wait_for_timeout(1200)
        check('PRO còn hạn mở app: không khởi tạo AdMob, không hỏi đồng ý quảng cáo', ev('Ads.premium && !Ads.ready') and not any(x.startswith('init:') for x in log()))

        check('Không có lỗi JS', not errs, str(errs[:3]))
        b.close()
    srv.shutdown()
    print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
