#!/usr/bin/env python3
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8791

STUB_LIVE = """window.__liveStarts = [];
window.LiveTeacherClient = function (o) { this.opts = o; this.active = false; this.state = 'idle'; };
LiveTeacherClient.prototype.start = async function () { window.__liveStarts.push(this.opts.channel); this.active = true; this.state = 'live'; if (this.opts.on && this.opts.on.status) this.opts.on.status('live', ''); };
LiveTeacherClient.prototype.end = async function () { this.active = false; this.state = 'ended'; if (this.opts.on && this.opts.on.status) this.opts.on.status('ended', ''); if (this.opts.on && this.opts.on.ended) this.opts.on.ended({ reason: 'user' }); };
LiveTeacherClient.prototype.stop = LiveTeacherClient.prototype.end;
true;"""


def main():
    srv = e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append(bool(ok))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch()
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), e2e.route_google)
        ctx.add_init_script("window.__ADS_MOCK__ = true; window.__ADS_CFG__ = {bannerDelaySec: 0, firstInterstitialAfterSec: 0, interstitialMinGapSec: 0, rewardLoadWaitSec: 3};"
                            "if (!sessionStorage.getItem('seeded')) { sessionStorage.setItem('seeded', '1'); localStorage.setItem('vz_ads_free_until', String(Date.now() + 7200e3)); }")
        p = ctx.new_page()
        errs = []
        p.on('pageerror', lambda e: errs.append(str(e)))
        p.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        p.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(p)
        p.fill('#oName', 'Chung'); p.click('#oGo')
        p.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        p.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaSyTEST_KEY_1234567890abcdef']))")
        e2e.wait_js(p, 'window.Ads && Ads.ready', 30000)
        p.wait_for_timeout(800)
        ev = p.evaluate
        log = lambda: ev('window.__adsLog || []')
        shows = lambda kind: log().count(kind + ':show')
        sheet_open = lambda: ev("!document.getElementById('sheet').hidden")
        wa_open = lambda: ev("!document.getElementById('webapp').hidden")
        btn = lambda label: p.locator('#sheetCard [data-dlg]', has_text=label)

        def frame():
            el = p.query_selector('#waFrame')
            return el.content_frame() if el else None

        def wait_frame(expr, timeout=25000):
            end = time.time() + timeout / 1000
            while True:
                fr = frame()
                try:
                    if fr and fr.url != 'about:blank' and fr.evaluate('document.readyState') == 'complete' and fr.evaluate(expr):
                        return fr
                except Exception:
                    pass
                if time.time() > end:
                    raise TimeoutError('wait_frame: ' + expr[:80])
                p.wait_for_timeout(200)

        check('Bản cũ có vz_ads_free_until → bị dọn khi mở app, không còn miễn quảng cáo theo giờ', ev("localStorage.getItem('vz_ads_free_until') === null && Ads.adFree() === false"))
        ev("Ads.markBreak('test'); localStorage.setItem('vz_ads_last_inter','0'); localStorage.setItem('vz_ads_last_fs_end','0'); Ads.lastFullscreenEnd = 0; Ads.interReady = true")
        inter0 = shows('interstitial')
        p.click('#tabbar [data-view=tutor]'); p.wait_for_timeout(400)
        tile = p.locator('#vTutor [data-webapp="/webapp/voice"]')
        tile.click()
        fr = wait_frame("typeof unlockAndStart === 'function'")
        check('Bấm Hội thoại Live: mở màn Live ngay, chưa hỏi video thưởng (giống Gặp giáo viên, Phiên dịch)', wa_open() and 'voice.html' in fr.url and not sheet_open() and shows('reward') == 0)
        check('Không chạy quảng cáo xen kẽ khi mở Hội thoại Live', shows('interstitial') == inter0, str(log()[-4:]))
        fr.evaluate(STUB_LIVE)
        fr.click('#start'); p.wait_for_timeout(600)
        check('Bấm Bắt đầu chưa có lượt: hiện hộp thoại video thưởng, chưa bắt đầu phiên', sheet_open() and 'Hội thoại Live' in p.inner_text('#sheetCard') and fr.evaluate('window.__liveStarts.length') == 0)
        btn('Để sau').click(); p.wait_for_timeout(400)
        check('Từ chối xem → không bắt đầu phiên, không phát video', fr.evaluate('window.__liveStarts.length') == 0 and shows('reward') == 0)

        fr.click('#start'); p.wait_for_timeout(500)
        btn('Xem video').click()
        p.wait_for_selector('.mock-ad[data-kind="rewarded"]', timeout=8000)
        p.locator('.mock-ad[data-kind="rewarded"] .mock-skip').click(); p.wait_for_timeout(900)
        check('Đóng video trước khi nhận thưởng → báo chưa nhận được cuộc gọi, không bắt đầu phiên', sheet_open() and 'chưa nhận được cuộc gọi' in p.inner_text('#sheetCard') and fr.evaluate('window.__liveStarts.length') == 0)
        check('… và không cấp ticket', ev("AppPro.tickets.available('voice')") == 0)
        btn('Để sau').click(); p.wait_for_timeout(300)

        ev("window.__ADS_MOCK_REWARD__ = 'nofill'; Ads.rewardReady = false")
        fr.click('#start'); p.wait_for_timeout(500)
        btn('Xem video').click(); p.wait_for_timeout(4500)
        check('Không tải được video → vào học luôn, không báo lỗi', not sheet_open() and fr.evaluate('window.__liveStarts.length') == 1)
        fr.evaluate("client && client.end()"); p.wait_for_timeout(300)
        ev("""(()=>{ const ctx = {}; const req = {method:'POST', url:'/api/vip/teacher/live/setup', bodyText: JSON.stringify({channel:'voice_live'})};
          return AppPro.beforeApi(req, ctx).then((x) => { AppPro.afterApi(req, {status:200, body: new TextEncoder().encode(JSON.stringify({ok:true, session_id:'e2e-v0'}))}, ctx); return !!x; }); })()""")
        fr.evaluate('window.__liveStarts.length = 0')
        ev("window.__ADS_MOCK_REWARD__ = ''")
        fr.click('#start'); p.wait_for_timeout(500)
        btn('Xem video').click()
        p.wait_for_selector('.mock-ad[data-kind="rewarded"]', timeout=8000)
        p.locator('.mock-ad[data-kind="rewarded"]').click(); p.wait_for_timeout(900)
        check('Có video trở lại → xem hết video → nhận thưởng → phiên Hội thoại Live bắt đầu ngay', fr.evaluate('window.__liveStarts.length') == 1 and not sheet_open())
        check('Ticket voice_session được cấp, không lẫn với giáo viên', ev("AppPro.tickets.available('voice')") == 1 and ev("AppPro.tickets.available('teacher')") == 0)
        fr.evaluate("client && client.end()"); p.wait_for_timeout(300)

        ev("""(()=>{ const ctx = {}; const req = {method:'POST', url:'/api/vip/teacher/live/setup', bodyText: JSON.stringify({channel:'voice_live'})};
          return AppPro.beforeApi(req, ctx).then((x) => { AppPro.afterApi(req, {status:200, body: new TextEncoder().encode(JSON.stringify({ok:true, session_id:'e2e-v1'}))}, ctx); return !!x; }); })()""")
        check('Phiên bắt đầu thành công → ticket voice đã dùng', ev("AppPro.tickets.available('voice')") == 0)
        r0 = shows('reward')
        fr.click('#review'); p.wait_for_timeout(600)
        check('Phiên mới (Ôn tập) → phải xem video thưởng mới', sheet_open() and 'Hội thoại Live' in p.inner_text('#sheetCard') and fr.evaluate('window.__liveStarts.length') == 1)
        btn('Xem video').click()
        p.wait_for_selector('.mock-ad[data-kind="rewarded"]', timeout=8000)
        p.locator('.mock-ad[data-kind="rewarded"]').click(); p.wait_for_timeout(900)
        check('Mỗi phiên Hội thoại Live một video thưởng', shows('reward') == r0 + 1 and fr.evaluate('window.__liveStarts.length') == 2)
        fr.evaluate("client && client.end()"); p.wait_for_timeout(300)
        ev("""(()=>{ const ctx = {}; const req = {method:'POST', url:'/api/vip/teacher/live/setup', bodyText: JSON.stringify({channel:'voice_live'})};
          return AppPro.beforeApi(req, ctx).then((x) => { AppPro.afterApi(req, {status:200, body: new TextEncoder().encode(JSON.stringify({ok:true, session_id:'e2e-v2'}))}, ctx); return !!x; }); })()""")
        ev('AppHost.closeWebApp()'); p.wait_for_timeout(500)

        blocked = ev("""(()=>{ const ctx = {}; const req = {method:'POST', url:'/api/vip/teacher/live/setup', bodyText: JSON.stringify({channel:'voice_live'})};
          return AppPro.beforeApi(req, ctx).then((x) => x && x.status); })()""")
        check('Gọi thẳng API mở phiên Hội thoại Live khi chưa xem video → 403 reward_required', blocked == 403, blocked)

        ev("AppHost.openWebApp('/webapp/vip?teacher=1')")
        fr = wait_frame('!!window.TeacherRoom')
        p.wait_for_timeout(600)
        r0 = shows('reward')
        fr.evaluate("TeacherRoom.openGrammar('A1')"); p.wait_for_timeout(500)
        gid = fr.evaluate("(document.querySelector('#trGList [data-gid]') || {dataset:{}}).dataset.gid")
        if gid:
            fr.evaluate("(id) => TeacherRoom.openGrammarTopic(id)", gid); p.wait_for_timeout(400)
        fr.evaluate("TeacherRoom.back(); TeacherRoom.back(); TeacherRoom.back()"); p.wait_for_timeout(300)
        fr.evaluate("TeacherRoom.open()"); p.wait_for_timeout(500)
        tid = fr.evaluate("document.querySelector('#trList .tr-tcard[data-id]').dataset.id")
        fr.evaluate("TeacherRoom.back()"); p.wait_for_timeout(300)
        fr.evaluate("(id) => TeacherRoom.openTopic(id)", tid); p.wait_for_timeout(500)
        check('Mở phòng giáo viên, danh sách tình huống, ngữ pháp, chi tiết bài: không có quảng cáo', bool(gid) and shows('reward') == r0 and not sheet_open() and fr.is_visible('#trDetailStart'), str(gid))
        fr.evaluate(STUB_LIVE)
        fr.click('#trDetailStart'); p.wait_for_timeout(600)
        check('Bấm bắt đầu hội thoại: hiện hộp thoại nhận 1 buổi với giáo viên (ticket Live không dùng thay được)', sheet_open() and 'giáo viên' in p.inner_text('#sheetCard'))
        btn('Để sau').click(); p.wait_for_timeout(400)
        check('Từ chối → vẫn ở chi tiết bài, lựa chọn được giữ nguyên, chưa gọi giáo viên', fr.is_visible('#trDetailStart') and fr.evaluate('window.__liveStarts.length') == 0)
        fr.click('#trDetailStart'); p.wait_for_timeout(500)
        btn('Xem video').click()
        p.wait_for_selector('.mock-ad[data-kind="rewarded"]', timeout=8000)
        p.locator('.mock-ad[data-kind="rewarded"]').click(); p.wait_for_timeout(1200)
        topic = fr.evaluate("(document.getElementById('trCallTopic') || {}).textContent || ''")
        check('Nhận thưởng → bắt đầu đúng bài đã chọn, không bắt chọn lại', fr.evaluate('window.__liveStarts') == ['teacher_live'] and not fr.is_hidden('#trCall') and bool(topic.strip()), topic)
        check('Ticket teacher_session riêng, không ảnh hưởng voice_session', ev("AppPro.tickets.available('teacher')") == 1 and ev("AppPro.tickets.available('voice')") == 0)
        r0 = shows('reward')
        fr.evaluate("teacherLive.end()"); p.wait_for_timeout(300)
        fr.click('#trAgain'); p.wait_for_timeout(600)
        check('Ticket chưa tiêu thụ (setup chưa thành công) → bắt đầu lại không cần xem video', shows('reward') == r0 and not sheet_open() and fr.evaluate('window.__liveStarts.length') == 2)
        ev('AppHost.closeWebApp()'); p.wait_for_timeout(500)

        r0 = shows('reward')
        ev("AppHost.openWebApp('/webapp/translator')")
        fr = wait_frame("!!document.getElementById('mic')")
        p.wait_for_timeout(500)
        check('Mở Phiên dịch Live: chưa có quảng cáo', shows('reward') == r0 and not sheet_open())
        fr.evaluate("window.__trStarts = 0; window.loadConfig = async () => ({ interpreter: {} }); window.proStart = async () => { window.__trStarts++; throw new Error('stub'); }; 0")
        fr.click('#mic'); p.wait_for_timeout(600)
        check('Bấm bắt đầu phiên dịch: hiện hộp thoại nhận 1 lượt Phiên dịch Live', sheet_open() and 'Phiên dịch Live' in p.inner_text('#sheetCard'), p.inner_text('#sheetCard')[:120] if sheet_open() else '')
        btn('Để sau').click(); p.wait_for_timeout(400)
        check('Từ chối → không bắt đầu phiên dịch, nút micro dùng lại được', fr.evaluate('window.__trStarts') == 0 and not fr.evaluate("document.getElementById('mic').classList.contains('busy')"))
        fr.click('#mic'); p.wait_for_timeout(500)
        btn('Xem video').click()
        p.wait_for_selector('.mock-ad[data-kind="rewarded"]', timeout=8000)
        p.locator('.mock-ad[data-kind="rewarded"]').click(); p.wait_for_timeout(1200)
        check('Xem hết video → nhận 1 lượt phiên dịch và bắt đầu ngay', fr.evaluate('window.__trStarts') == 1 and ev("AppPro.tickets.available('interp')") == 1, str(fr.evaluate('window.__trStarts')))
        r0 = shows('reward')
        fr.click('#mic'); p.wait_for_timeout(800)
        check('Lượt chưa dùng (bắt đầu chưa thành công) → thử lại không cần xem video', shows('reward') == r0 and not sheet_open() and fr.evaluate('window.__trStarts') == 2)
        p.click('#waClose'); p.wait_for_timeout(500)

        p.reload()
        p.wait_for_selector('#vHome:not([hidden])', timeout=120000)
        e2e.wait_js(p, 'window.AppPro && AppPro.ready', 30000)
        check('Đóng/mở lại app: ticket chưa dùng vẫn còn', ev("AppPro.tickets.available('teacher')") == 1 and ev("AppPro.tickets.available('interp')") == 1)

        e2e.wait_js(p, 'window.Ads && Ads.ready', 30000)
        q = ev("(() => { const q = AppPro.quota('voice'); return { u: q.unlimited, m: q.mins, l: q.left === Infinity }; })()")
        check('Mặc định: Hội thoại Live không giới hạn số buổi, mỗi buổi 4 phút', q == {'u': True, 'm': 4, 'l': True}, q)
        ev("AppPro.adoptQuota({ start: Date.now(), used: { teacher: 9, voice: 9, interp: 9 }, refunds: 0, lastSeen: Date.now() })")
        r0 = shows('reward')
        p.click('#tabbar [data-view=tutor]'); p.wait_for_timeout(400)
        p.locator('#vTutor [data-webapp="/webapp/voice"]').click()
        fr = wait_frame("typeof unlockAndStart === 'function'")
        fr.evaluate(STUB_LIVE)
        fr.click('#start'); p.wait_for_timeout(800)
        txt = p.inner_text('#sheetCard') if sheet_open() else ''
        check('Dùng nhiều buổi (vượt mức 5 cũ): không mở trang PRO, vẫn chỉ cần xem 1 video; hộp thoại ghi buổi miễn phí tối đa 4 phút', sheet_open() and not ev('AppPro.paywallOpen') and 'tối đa 4 phút' in txt and 'lượt miễn phí của tháng' not in txt and shows('reward') == r0, txt.replace('\n', ' ')[:200])
        btn('Để sau').click(); p.wait_for_timeout(300)
        p.click('#waClose'); p.wait_for_timeout(400)
        p.click('#tabbar [data-view=settings]'); p.wait_for_timeout(500)
        pc = p.inner_text('#fPro') if p.locator('#fPro').count() else ''
        check('Thẻ Nâng cấp PRO ở Cá nhân: "không giới hạn số cuộc gọi, 4 phút/cuộc gọi", PRO không giới hạn thời gian cuộc gọi + bỏ quảng cáo + mở Luyện thi', 'không giới hạn số cuộc gọi' in pc and '4 phút/cuộc gọi' in pc and 'phút/buổi' not in pc and 'không giới hạn thời gian cuộc gọi' in pc and 'Luyện thi' in pc and 'lượt' not in pc, pc.replace('\n', ' ')[:200])
        p.click('#tabbar [data-view=tutor]'); p.wait_for_timeout(400)

        ev("AppPro.devGrant(30)"); p.wait_for_timeout(400)
        r0 = shows('reward')
        p.locator('#vTutor [data-webapp="/webapp/voice"]').click()
        fr = wait_frame("typeof startSession === 'function'")
        fr.evaluate(STUB_LIVE)
        fr.click('#start'); p.wait_for_timeout(600)
        check('PRO: Hội thoại Live bắt đầu ngay, không hộp thoại/quảng cáo', wa_open() and not sheet_open() and shows('reward') == r0 and fr.evaluate('window.__liveStarts.length') == 1)
        check('Không có lỗi JS', not errs, ' | '.join(errs[:3]))
        b.close()
    srv.shutdown()
    print(f'\n{sum(results)}/{len(results)} passed')
    sys.exit(0 if all(results) else 1)


if __name__ == '__main__':
    main()
