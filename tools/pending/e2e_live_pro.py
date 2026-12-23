#!/usr/bin/env python3
import json
import re
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import e2e
from playwright.sync_api import sync_playwright

e2e.PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8786


def main():
    e2e.serve()
    results = []

    def check(name, ok, detail=''):
        results.append((name, bool(ok)))
        print(('✅' if ok else '❌'), name, detail)

    with sync_playwright() as pw:
        b = pw.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 400, 'height': 860}, locale='vi-VN')
        tts_req = []

        def route(r):
            q = r.request
            if ':generateContent' in q.url and '-tts:' in q.url:
                tts_req.append(q.url)
            return e2e.route_google(r)

        ctx.route(re.compile(r'https://generativelanguage\.googleapis\.com/.*'), route)

        def limited_cfg(r):
            resp = r.fetch()
            d = resp.json()
            d.setdefault('pro', {}).update({'freeLimit': 5, 'freeInterp': 2, 'freeSessionMin': 3, 'freeTeacherMin': 3, 'freeInterpMin': 3})
            return r.fulfill(response=resp, body=json.dumps(d))

        ctx.route(re.compile(r'.*/app\.config\.json(\?.*)?$'), limited_cfg)
        print('Chế độ có giới hạn lượt (PRO_FREE_LIMIT=5, PRO_FREE_INTERP=2, 3 phút) – vẫn được hỗ trợ qua cấu hình')
        page = ctx.new_page()
        errs = []
        page.on('pageerror', lambda e: errs.append(str(e)))
        page.on('console', lambda m: m.type == 'error' and errs.append('console: ' + m.text))
        page.goto(f'http://127.0.0.1:{e2e.PORT}/index.html')
        page.wait_for_selector('#boot', state='hidden', timeout=120000)
        e2e.pick_language(page)
        page.wait_for_selector('#oName', timeout=15000)
        page.fill('#oName', 'Chung'); page.evaluate("k => localStorage.setItem('vz_gemini_keys', JSON.stringify([k]))", 'AIzaSyTEST' + '1' * 30); page.click('#oGo')
        page.wait_for_selector('#vHome:not([hidden])', timeout=60000)
        e2e.wait_js(page, '!!(window.AppHost && AppHost.build && window.AppPro)', 20000)
        page.wait_for_timeout(1500)

        def frame():
            el = page.query_selector('#waFrame')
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
                page.wait_for_timeout(200)

        def close_web():
            page.evaluate("AppHost.closeWebApp()"); page.wait_for_timeout(400)

        wa_open = lambda: page.evaluate("!document.getElementById('webapp').hidden")
        wall_open = lambda: page.evaluate("!!window.AppPro && AppPro.paywallOpen")
        shot = lambda n: page.screenshot(path=str(e2e.SHOTS / n))
        page.evaluate("AppPro.devGrant(0); AppPro.devResetQuota()")

        page.evaluate("AppHost.openWebApp('/webapp/voice')")
        fr = wait_frame("!!document.getElementById('tchRow') && document.getElementById('tchRow').children.length > 0")
        page.wait_for_timeout(600)
        info = fr.evaluate("""(() => ({ hint: !!document.getElementById('lvlHint') || !!document.querySelector('.lvl-hint'),
            lv: [...document.querySelectorAll('#lvlSeg button')].map(x => x.textContent.trim()), mix: document.getElementById('lvlMix').textContent,
            head: (document.querySelector('#tchBox .lvl-h') || {}).textContent, row: document.getElementById('tchRow').innerText.replace(/\\s+/g, ' '),
            img: (document.querySelector('#tchRow img') || {}).src || '', loaded: (document.querySelector('#tchRow img') || {}).naturalWidth > 0,
            ava: Math.round(document.querySelector('#tchRow .tch-ava').getBoundingClientRect().width) }))()""")
        check('Hội thoại Live: đoạn mô tả trình độ (vùng khoanh đỏ) đã bỏ, vẫn còn 6 nút A1…C2 + tỉ lệ ngôn ngữ',
              not info['hint'] and info['lv'] == ['A1', 'A2', 'B1', 'B2', 'C1', 'C2'] and info['mix'], str(info['lv']))
        check('Thay vào đó: mục "Giáo viên & giọng đọc" với hàng "Cô Lily · giọng Aoede · Đổi ›" + ảnh Lily (46 px)',
              'Giáo viên' in (info['head'] or '') and 'Cô Lily · giọng Aoede' in info['row'] and 'Đổi' in info['row'] and 'lily_avatar' in info['img'] and info['loaded'] and info['ava'] == 46, info['row'][:100])
        q = fr.evaluate("(() => { const e = document.getElementById('tchQ'); return { hidden: e.hidden, t: e.textContent, pro: e.classList.contains('pro') }; })()")
        check('Dòng giới hạn (bản miễn phí): "mỗi cuộc gọi tối đa 3 phút · còn 5/5 lượt tháng này · PRO không giới hạn"',
              not q['hidden'] and 'tối đa 3 phút' in q['t'] and '5/5' in q['t'] and 'tháng này' in q['t'] and 'PRO không giới hạn' in q['t'] and not q['pro'], q['t'])
        shot('live_teacher_row_light.png')

        fr.click('#tchRow'); page.wait_for_timeout(400)
        st = fr.evaluate("""(() => ({ open: !document.getElementById('tSheet').hidden, who: [...document.querySelectorAll('#tsWho .ts-t b')].map(x => x.textContent),
            on: (document.querySelector('#tsWho .ts-t.on') || {}).dataset?.who, n: document.querySelectorAll('#tsVoices .ts-v').length,
            cur: (document.querySelector('#tsVoices .ts-v.on') || {}).dataset?.voice, play: document.querySelectorAll('#tSheet [data-play], #tSheet .tr-v-play').length,
            tri: document.getElementById('tSheet').innerText.includes('▶'), sub: document.getElementById('tsSub').textContent }))()""")
        check('Chạm hàng giáo viên → bảng trượt: Cô Lily / Thầy Leo, đang chọn Lily, 14 giọng nữ, đang dùng Aoede',
              st['open'] and st['who'] == ['Cô Lily', 'Thầy Leo'] and st['on'] == 'lily' and st['n'] == 14 and st['cur'] == 'Aoede' and 'Cô Lily' in st['sub'], str(st))
        check('Bảng KHÔNG có nút ▶ nghe thử giọng (đã bỏ hẳn)', st['play'] == 0 and not st['tri'])
        shot('live_teacher_sheet_lily_light.png')

        fr.click('#tsVoices [data-voice="Kore"]'); page.wait_for_timeout(250)
        saved = fr.evaluate("JSON.parse(localStorage.getItem('vz_teacher'))")
        row = fr.evaluate("document.getElementById('tchRow').innerText.replace(/\\s+/g, ' ')")
        check('Chọn giọng Kore → lưu ngay (dùng chung với phòng giáo viên) và hàng ghi "giọng Kore"',
              saved == {'t': 'lily', 'v': {'lily': 'Kore'}} and 'giọng Kore' in row and fr.evaluate("document.querySelector('#tsVoices .ts-v.on').dataset.voice") == 'Kore', f'{saved} | {row[:60]}')

        fr.click('#tsWho [data-who="leo"]'); page.wait_for_timeout(300)
        st = fr.evaluate("""(() => ({ on: document.querySelector('#tsWho .ts-t.on').dataset.who, n: document.querySelectorAll('#tsVoices .ts-v').length,
            cur: document.querySelector('#tsVoices .ts-v.on').dataset.voice, names: [...document.querySelectorAll('#tsVoices .ts-v')].map(x => x.dataset.voice),
            img: document.querySelector('#tchRow img').src, row: document.getElementById('tchRow').innerText.replace(/\\s+/g, ' ') }))()""")
        check('Chọn Thầy Leo → 16 giọng nam, mặc định Charon, hàng giáo viên đổi ngay sang Thầy Leo + ảnh Leo',
              st['on'] == 'leo' and st['n'] == 16 and st['cur'] == 'Charon' and 'Aoede' not in st['names'] and 'Puck' in st['names'] and 'Thầy Leo · giọng Charon' in st['row'] and 'leo_avatar' in st['img'], str(st['row'][:70]))
        fr.click('#tsVoices [data-voice="Puck"]'); page.wait_for_timeout(250)
        saved = fr.evaluate("JSON.parse(localStorage.getItem('vz_teacher'))")
        check('Chọn Puck cho Thầy Leo → lưu {t:leo, v:{lily:Kore, leo:Puck}} (nhớ riêng giọng từng giáo viên)', saved == {'t': 'leo', 'v': {'lily': 'Kore', 'leo': 'Puck'}}, str(saved))
        shot('live_teacher_sheet_leo_light.png')
        fr.click('#tSheet .ts-done'); page.wait_for_timeout(300)
        check('Bấm Xong → đóng bảng, hàng ghi "Thầy Leo · giọng Puck"', fr.evaluate("document.getElementById('tSheet').hidden") and 'Thầy Leo · giọng Puck' in fr.evaluate("document.getElementById('tchRow').innerText"))

        fr.click('#tchRow'); page.wait_for_timeout(300)
        r = page.evaluate("window.__appHardwareBack()"); page.wait_for_timeout(400)
        check('Back khi đang mở bảng → chỉ đóng bảng, trang Hội thoại Live vẫn mở', wa_open() and fr.evaluate("document.getElementById('tSheet').hidden"), str(r))

        fr = frame(); fr.evaluate("location.reload()")
        fr = wait_frame("!!document.getElementById('tchRow') && document.getElementById('tchRow').children.length > 0"); page.wait_for_timeout(500)
        fr.click('#tchRow'); page.wait_for_timeout(300)
        names = fr.evaluate("[...document.querySelectorAll('#tsWho .ts-t b')].map(x => x.textContent)")
        check('Tải lại trang khi đang là Thầy Leo: hàng nhớ Leo + Puck, bảng vẫn ghi đủ "Cô Lily" và "Thầy Leo" (không bị đổi chữ)',
              names == ['Cô Lily', 'Thầy Leo'] and 'Thầy Leo · giọng Puck' in fr.evaluate("document.getElementById('tchRow').innerText"), str(names))
        fr.keyboard.press('Escape') if hasattr(fr, 'keyboard') else page.keyboard.press('Escape'); page.wait_for_timeout(300)
        if not fr.evaluate("document.getElementById('tSheet').hidden"):
            fr.click('#tSheet .ts-done'); page.wait_for_timeout(300)

        fr.evaluate("buttons('live')"); page.wait_for_timeout(200)
        lk = fr.evaluate("({ dis: document.getElementById('tchRow').disabled, t: document.getElementById('tchRow').innerText })")
        fr.evaluate("document.getElementById('tchRow').click()"); page.wait_for_timeout(250)
        still = fr.evaluate("document.getElementById('tSheet').hidden")
        fr.evaluate("buttons('ended')"); page.wait_for_timeout(200)
        un = fr.evaluate("!document.getElementById('tchRow').disabled")
        check('Đang trong cuộc gọi: hàng bị khóa ("đổi được sau cuộc gọi"), không mở được bảng; kết thúc buổi → mở lại được', lk['dis'] and 'đổi được sau cuộc gọi' in lk['t'] and still and un, lk['t'][:80].replace('\n', ' '))

        page.evaluate("AppPro.devGrant(1)"); page.wait_for_timeout(400)
        q = fr.evaluate("(() => { const e = document.getElementById('tchQ'); return { hidden: e.hidden, t: e.textContent, pro: e.classList.contains('pro') }; })()")
        check('Tài khoản PRO: dòng giới hạn → "PRO: không giới hạn số cuộc gọi và thời gian mỗi cuộc gọi"', not q['hidden'] and q['pro'] and 'không giới hạn' in q['t'] and 'tối đa' not in q['t'], q['t'])
        page.evaluate("AppPro.devGrant(0)"); page.wait_for_timeout(300)

        page.evaluate("AppTheme.set('dark')"); page.wait_for_timeout(500)
        shot('live_teacher_row_dark.png')
        fr.click('#tchRow'); page.wait_for_timeout(400); shot('live_teacher_sheet_dark.png')
        fr.click('#tSheet .ts-done'); page.wait_for_timeout(200)
        page.evaluate("AppTheme.set('light')"); page.wait_for_timeout(300)
        fr.evaluate("AppWebView.teacher.save('lily', 'Aoede')")
        close_web()

        page.click('#tabbar [data-view=settings]'); page.wait_for_timeout(500)
        pc = page.inner_text('#fPro')
        check('Thẻ "Nâng cấp PRO" ở Cá nhân: hiện lượt còn lại của THÁNG này – giáo viên 5/5, Live 5/5, Phiên dịch 2/2',
              'Tháng này còn' in pc and 'giáo viên 5/5' in pc and 'Live 5/5' in pc and 'Phiên dịch 2/2' in pc, pc.replace('\n', ' ')[:140])
        page.click('#tabbar [data-view=tutor]'); page.wait_for_timeout(600)
        eb = page.evaluate("(() => { const e = document.querySelector('[data-webapp=\"/webapp/exam\"] [data-pro-badge=exam]'); return e && { t: e.innerText, c: e.className, h: e.hidden }; })()")
        tb = page.evaluate("(() => { const e = document.querySelector('[data-webapp=\"/webapp/translator\"] [data-pro-badge=interp]'); return e && { t: e.innerText, h: e.hidden }; })()")
        check('Thẻ Luyện thi IELTS & SAT có nhãn khóa "Chỉ dành cho PRO"; ô Phiên dịch Live có nhãn "Còn 2 lượt miễn phí"',
              eb and not eb['h'] and 'Chỉ dành cho PRO' in eb['t'] and 'out' in eb['c'] and tb and not tb['h'] and 'Còn 2 lượt miễn phí' in tb['t'], f'{eb} {tb}')
        page.locator('[data-webapp="/webapp/exam"]').scroll_into_view_if_needed(); page.wait_for_timeout(300); shot('tutor_exam_locked_badge.png')

        page.click('[data-webapp="/webapp/exam"]'); page.wait_for_timeout(700)
        txt = page.evaluate("document.getElementById('proWall') ? document.getElementById('proWall').innerText : ''")
        check('Không phải PRO: bấm thẻ Luyện thi → KHÔNG mở trang thi, hiện trang PRO "chỉ dành cho gói PRO – không có lượt dùng thử"',
              not wa_open() and wall_open() and 'chỉ dành cho gói PRO' in txt and 'không có lượt dùng thử' in txt and 'Luyện thi IELTS' in txt, txt[:150].replace('\n', ' '))
        shot('exam_locked_paywall.png')
        page.evaluate("AppPro.closePaywall()"); page.wait_for_timeout(300)
        for u in ('/webapp/vip?mode=exam', '/webapp/exam#/sat', '/webapp/exam.html?exam=ielts'):
            page.evaluate("(u) => AppHost.openWebApp(u)", u); page.wait_for_timeout(500)
            ok = (not wa_open()) and wall_open()
            check(f'Mở bằng liên kết/đường khác ({u}) cũng bị chặn → trang PRO', ok)
            page.evaluate("AppPro.closePaywall()"); page.wait_for_timeout(250)
            if wa_open():
                close_web()

        page.evaluate("AppHost.openWebApp('/webapp/voice')"); wait_frame("!!document.getElementById('tchRow')")
        page.evaluate("document.getElementById('waFrame').src = '/webapp/exam.html?x=1'")
        fr = wait_frame("!!document.querySelector('.ex-lock') || !!document.querySelector('[data-go=\"#/sat\"]')")
        lk = fr.evaluate("({ lock: !!document.querySelector('.ex-lock'), hub: !!document.querySelector('[data-go=\"#/sat\"]'), t: (document.querySelector('.ex-lock') || {}).innerText || '' })")
        check('exam.html tải thẳng vào khung khi chưa PRO → tự khóa: màn "chỉ dành cho gói PRO", không có lối vào IELTS/SAT',
              lk['lock'] and not lk['hub'] and 'chỉ dành cho gói PRO' in lk['t'] and 'không có lượt dùng thử' in lk['t'], lk['t'][:120].replace('\n', ' '))
        shot('exam_page_lock.png')
        fr.click('[data-pro-open]'); page.wait_for_timeout(500)
        check('Nút "Xem gói PRO" trên màn khóa → mở trang PRO của app', wall_open())
        page.evaluate("AppPro.closePaywall()"); page.wait_for_timeout(300)
        page.evaluate("AppPro.devGrant(1)")
        fr = wait_frame("!!document.querySelector('[data-go=\"#/sat\"]')", 8000)
        check('Mua PRO xong → trang Luyện thi tự mở khóa, hiện lối vào IELTS và Digital SAT (không cần tải lại)',
              fr.evaluate("!document.querySelector('.ex-lock') && !!document.querySelector('[data-go=\"#/ielts\"]')"))
        close_web()
        page.click('#tabbar [data-view=tutor]'); page.wait_for_timeout(500)
        eb = page.evaluate("document.querySelector('[data-webapp=\"/webapp/exam\"] [data-pro-badge=exam]').innerText")
        page.click('[data-webapp="/webapp/exam"]'); page.wait_for_timeout(1500)
        check('Tài khoản PRO: thẻ Luyện thi có nhãn PRO và mở được trang thi bình thường', 'PRO' in eb and 'Chỉ dành' not in eb and wa_open() and not wall_open(), eb)
        close_web()
        page.evaluate("AppPro.devGrant(0)"); page.wait_for_timeout(300)

        page.evaluate("AppPro.devResetQuota()")
        page.evaluate("AppHost.openWebApp('/webapp/translator')")
        fr = wait_frame("typeof start === 'function' && !!document.getElementById('mic')")
        CALL = "(p) => fetch('/api/vip/translator/' + p[0], { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(p[1]) }).then(async (r) => ({ s: r.status, d: await r.json().catch(() => ({})) }))"
        r1 = fr.evaluate(CALL, ['start', {}])
        used = page.evaluate("AppPro.quota('interp').used")
        check('POST /api/vip/translator/start (Python) → 200 + session_id "tr-…"; vỏ app tính 1 lượt Phiên dịch (1/2)',
              r1['s'] == 200 and r1['d'].get('ok') and str(r1['d'].get('session_id', '')).startswith('tr-') and used == 1, f'{r1} used={used}')
        fr.evaluate(CALL, ['end', {'session_id': r1['d'].get('session_id'), 'learner_turns': 0, 'duration_sec': 3}]); page.wait_for_timeout(300)
        check('Buổi hỏng ngay đầu (3 giây, chưa câu nào) → /end hoàn lượt, về 0/2', page.evaluate("AppPro.quota('interp').used") == 0)
        s1 = fr.evaluate(CALL, ['start', {}]); s2 = fr.evaluate(CALL, ['start', {}])
        s3 = fr.evaluate(CALL, ['start', {}]); page.wait_for_timeout(500)
        check('Lượt 1 và 2 được phép, lượt 3 trong tháng bị chặn (402) kèm lời nhắn "trong tháng" và mở trang PRO',
              s1['s'] == 200 and s2['s'] == 200 and s3['s'] == 402 and 'trong tháng' in str(s3['d'].get('message')) and 'Phiên dịch Live' in str(s3['d'].get('message')) and wall_open(), f"{s1['s']} {s2['s']} {s3['s']} {str(s3['d'].get('message'))[:80]}")
        txt = page.evaluate("document.getElementById('proWall').innerText")
        check('Trang PRO ghi rõ "Bạn đã sử dụng hết 2 lượt phiên dịch Live miễn phí" và có 3 thanh lượt', 'hết 2 lượt phiên dịch Live miễn phí' in txt and page.evaluate("document.querySelectorAll('#proWall .pw-meter').length") == 3, txt[:140].replace('\n', ' '))
        page.evaluate("AppPro.closePaywall()"); page.wait_for_timeout(300)
        fr.evaluate("localStorage.setItem('vz_gemini_keys', JSON.stringify(['AIzaSyTEST' + '1'.repeat(30)]))")
        fr = frame(); fr.evaluate("location.reload()")
        fr = wait_frame("typeof start === 'function' && !!document.getElementById('mic')")
        fr.evaluate("document.getElementById('mic').click()"); page.wait_for_timeout(1500)
        body = fr.inner_text('body')
        check('Nút ▶ của trang Phiên dịch khi hết lượt: hiện "đã dùng hết 2/2 lượt miễn phí Phiên dịch Live trong tháng", không bắt đầu phiên',
              'hết 2/2 lượt miễn phí Phiên dịch Live' in body and fr.evaluate("typeof it === 'undefined' || it === null"), re.sub(r'\s+', ' ', body)[-200:])
        page.evaluate("AppPro.closePaywall()"); page.wait_for_timeout(200)
        page.evaluate("AppPro.devGrant(1)"); page.wait_for_timeout(300)
        p = [fr.evaluate(CALL, ['start', {}])['s'] for _ in range(4)]
        check('Tài khoản PRO: Phiên dịch Live không giới hạn, không trừ lượt', p == [200] * 4 and page.evaluate("AppPro.quota('interp').used") == 2, f'{p}')
        page.evaluate("AppPro.devGrant(0); AppPro.devResetQuota()")
        close_web()

        check('Cả bộ test: 0 yêu cầu TTS', len(tts_req) == 0, f'{len(tts_req)}')
        bad = [e for e in errs if 'favicon' not in e and 'Failed to load resource' not in e]
        check('Không lỗi JS', not bad, '; '.join(bad)[:300])
        b.close()

    ok = sum(1 for _, x in results if x)
    print(f'\n{ok}/{len(results)} kiểm tra đạt')
    sys.exit(0 if ok == len(results) else 1)


if __name__ == '__main__':
    main()
