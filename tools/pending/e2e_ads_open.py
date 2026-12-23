#!/usr/bin/env python3
import re, sys
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

results = []


def check(name, ok, detail=''):
    results.append(bool(ok)); print(('✅' if ok else '❌'), name, detail)


def main():
    e2e.PORT = 8776
    e2e.serve()
    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.add_init_script("window.__ADS_MOCK__ = true; window.__ADS_CFG__ = {bannerDelaySec: 0};")
        p = ctx.new_page()
        errs = []; p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        p.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(p)
        p.fill('#oName', 'Chung'); p.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST_KEY_1234567890abcdef'); p.click('#oGo')
        p.wait_for_selector('#vHome:not([hidden])', timeout=60000); p.wait_for_timeout(1200)
        log = lambda: p.evaluate('window.__adsLog || []')
        shown = lambda: log().count('appopen:show')
        p.evaluate("Ads.prepareAppOpen()"); p.wait_for_timeout(200)
        away = lambda sec: p.evaluate(f"(async()=>{{Ads._onAppState(false); Ads.awayAt = Date.now() - {sec}*1000; Ads._onAppState(true); await new Promise(r=>setTimeout(r,300));}})()")
        close = lambda: p.locator('.mock-ad[data-kind="appopen"]').click()

        away(600)
        check('Lần mở app đầu tiên (phiên 1): không có quảng cáo mở app', shown() == 0)
        p.evaluate("localStorage.setItem('ads_sessions','2')")
        away(60)
        check('Rời app 1 phút rồi quay lại: không có quảng cáo', shown() == 0)
        away(600)
        check('Rời app 10 phút rồi quay lại: hiện quảng cáo mở app', shown() == 1)
        check('Banner ẩn khi quảng cáo mở app đang hiện', not p.locator('.mock-ad[data-kind="banner"]').is_visible())
        close(); p.wait_for_timeout(300)
        check('Đóng quảng cáo → banner hiện lại', p.locator('.mock-ad[data-kind="banner"]').is_visible())
        p.evaluate("Ads.prepareAppOpen()"); p.wait_for_timeout(200)
        away(600)
        check('Không hiện 2 quảng cáo toàn màn hình sát nhau (cách < 10 phút)', shown() == 1)
        p.evaluate("localStorage.setItem('vz_ads_last_appopen', String(Date.now()-3600e3)); localStorage.setItem('vz_ads_last_fs_end','0'); Ads.lastFullscreenEnd = 0")
        away(600)
        check('Đã có 1 quảng cáo mở app hôm nay: không hiện thêm (tối đa 1 lần/ngày)', shown() == 1)
        p.evaluate("localStorage.removeItem('ads_appopen_day')")
        p.evaluate("Ads.noteExternal()")
        away(600)
        check('Vừa mở trình duyệt (ví dụ lấy API key) rồi quay lại: không có quảng cáo', shown() == 1)
        p.evaluate("Ads.externalAt = 0")
        p.evaluate("window.AppHost.openWebApp('/webapp/translator')"); p.wait_for_timeout(1500)
        away(600)
        check('Đang mở màn hội thoại Live/WebApp: không có quảng cáo', shown() == 1)
        p.click('#waClose'); p.wait_for_timeout(500)
        p.evaluate("window.AppNav.show('lesson')"); p.wait_for_timeout(300)
        away(600)
        check('Đang học (màn bài học): không có quảng cáo mở app', shown() == 1)
        p.click('nav [data-view=home]'); p.wait_for_timeout(300)
        p.evaluate("AppPro.openPaywall({}); AppPro.closePaywall()")
        away(600)
        check('Vừa đóng trang PRO: không hiện quảng cáo mở app ngay sau đó', shown() == 1)
        p.evaluate("Ads.quietUntil = 0")
        p.evaluate("localStorage.setItem('ads_appopen_day', '{}')")
        away(600)
        check('Đủ điều kiện (khác ngày, không vừa xem quảng cáo): mở app hiện lại bình thường', shown() == 2)
        close()
        check('Ô quảng cáo gốc ẩn khi không chạy trên Android (không để ô trống)', p.locator('#nativeSlot').is_hidden())
        p.evaluate("""(async()=>{ window.__nat=[]; window.capacitorStripe={NativeAdFeed:{create:async(o)=>{__nat.push('create:'+o.template+':'+(o.isTesting?'test':o.adId)); const L={};
          return {addListener:(n,f)=>{L[n]=f;}, attach:(k,el)=>{__nat.push('attach:'+k); setTimeout(()=>L.nativeAdLoaded&&L.nativeAdLoaded({}),50);}, detach(){}, pause:async()=>{__nat.push('pause');}, resume:()=>{__nat.push('resume');}, destroy:async()=>{}};}}};
          await Ads.startNative(true); await new Promise(r=>setTimeout(r,200)); })()""")
        nat = lambda: p.evaluate('window.__nat')
        check('Trang chủ: ô quảng cáo gốc hiện, có nhãn "Quảng cáo", mẫu Small', p.locator('#nativeSlot').is_visible() and any(x.startswith('create:small:ca-app-pub-') for x in nat()) and p.locator('#nativeSlot .native-lbl').inner_text() == 'Quảng cáo', str(nat()))
        n0 = len(nat()); p.click('nav [data-view=settings]'); p.wait_for_timeout(300)
        check('Sang tab khác: quảng cáo gốc tạm ẩn', 'pause' in nat()[n0:])
        n0 = len(nat()); p.click('nav [data-view=home]'); p.wait_for_timeout(300)
        check('Về Trang chủ: quảng cáo gốc hiện lại', 'resume' in nat()[n0:])
        n0 = len(nat()); p.evaluate("window.AppHost.openWebApp('/webapp/taobai')"); p.wait_for_timeout(800)
        check('Mở màn học (WebApp) đè lên: quảng cáo gốc tạm ẩn', 'pause' in nat()[n0:])
        p.click('#waClose'); p.wait_for_timeout(500)
        check('Không có lỗi JS', not errs, str(errs[:2]))
        b.close()
    print(f'\n{sum(results)}/{len(results)} kiểm tra đạt')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
